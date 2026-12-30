//! Entrenador de las redes propias de NovaCad. Sin dependencias, sin internet y sin IA externa.
//!
//! Lee el CSV de scripts/agente/dataset-capas.mjs (proyecto, arquitectura, papel, rasgos…), valida
//! dejando fuera un PROYECTO entero cada vez, entrena con todos y escribe los pesos en un módulo JS
//! que el navegador usa tal cual (resources/js/ingenieria/aprendizaje/redCapas.js).
//!
//!   cargo run --release -- <datos.csv> <salida.js> [carpeta para las redes de validación]
//!
//! Sirve para cualquier red de clasificación con ese CSV (también la de intención del chat). Opciones por
//! variable de entorno: NOMBRE (constante JS, RED_CAPAS), EPOCAS (160) y OCULTAS (12,24,40 a probar).
//!
//! Misma semilla y mismos datos: mismos pesos.
use std::{collections::BTreeMap, env, fs, thread};

fn epocas() -> usize { env::var("EPOCAS").ok().and_then(|v| v.parse().ok()).unwrap_or(160) }
const LOTE: usize = 32;
const REDES: usize = 5;

struct Azar(u64);
impl Azar {
    fn sig(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }
    fn normal(&mut self) -> f64 {
        (-2.0 * self.sig().max(1e-12).ln()).sqrt() * (std::f64::consts::TAU * self.sig()).cos()
    }
}

#[derive(Clone)]
struct Fila { proyecto: String, arq: bool, y: usize, x: Vec<f64> }

/// Red de una capa oculta (tanh) y softmax. Pesos en un solo vector: w1, b1, w2, b2.
#[derive(Clone)]
struct Red { d: usize, h: usize, c: usize, p: Vec<f64> }
impl Red {
    fn nueva(d: usize, h: usize, c: usize, r: &mut Azar) -> Red {
        let n = h * d + h + c * h + c;
        let p = (0..n).map(|i| {
            if i < h * d { r.normal() / (d as f64).sqrt() }
            else if (h * d + h..h * d + h + c * h).contains(&i) { r.normal() / (h as f64).sqrt() }
            else { 0.0 }
        }).collect();
        Red { d, h, c, p }
    }
    fn pasar(&self, x: &[f64], oculta: &mut [f64], sal: &mut [f64]) {
        let (d, h, c) = (self.d, self.h, self.c);
        for j in 0..h {
            let mut s = self.p[h * d + j];
            for i in 0..d { s += self.p[j * d + i] * x[i]; }
            oculta[j] = s.tanh();
        }
        let o = h * d + h;
        for k in 0..c {
            let mut s = self.p[o + c * h + k];
            for j in 0..h { s += self.p[o + k * h + j] * oculta[j]; }
            sal[k] = s;
        }
        let mx = sal.iter().cloned().fold(f64::MIN, f64::max);
        let mut t = 0.0;
        for v in sal.iter_mut() { *v = (*v - mx).exp(); t += *v; }
        for v in sal.iter_mut() { *v /= t; }
    }
}

struct Modelo { media: Vec<f64>, desvio: Vec<f64>, redes: Vec<Red> }

fn normalizar(x: &[f64], m: &[f64], s: &[f64]) -> Vec<f64> {
    x.iter().zip(m.iter().zip(s)).map(|(v, (m, s))| ((v - m) / s).clamp(-4.0, 4.0)).collect()
}

fn entrenar(filas: &[Fila], h: usize, l2: f64, c: usize, semilla: u64) -> Modelo {
    let d = filas[0].x.len();
    let n = filas.len() as f64;
    let media: Vec<f64> = (0..d).map(|i| filas.iter().map(|f| f.x[i]).sum::<f64>() / n).collect();
    let desvio: Vec<f64> = (0..d).map(|i| (filas.iter().map(|f| (f.x[i] - media[i]).powi(2)).sum::<f64>() / n).sqrt().max(1e-3)).collect();
    let xs: Vec<Vec<f64>> = filas.iter().map(|f| normalizar(&f.x, &media, &desvio)).collect();
    // Peso: raíz inversa de la clase y del proyecto (que no mande el que tiene más planos).
    let (mut nc, mut np) = (vec![0.0; c], BTreeMap::<&str, f64>::new());
    for f in filas { nc[f.y] += 1.0; *np.entry(&f.proyecto).or_default() += 1.0; }
    let mut pesos: Vec<f64> = filas.iter().map(|f| (n / nc[f.y]).sqrt() * (n / np[f.proyecto.as_str()]).sqrt() * if f.arq { 1.5 } else { 1.0 }).collect();
    let mp = pesos.iter().sum::<f64>() / n;
    pesos.iter_mut().for_each(|p| *p /= mp);

    let epocas = epocas();
    let redes = thread::scope(|sc| {
        let hilos: Vec<_> = (0..REDES).map(|q| {
            let (xs, pesos) = (&xs, &pesos);
            sc.spawn(move || {
                let mut r = Azar(semilla * 1000 + q as u64 + 1);
                let mut red = Red::nueva(d, h, c, &mut r);
                let np = red.p.len();
                let (mut m, mut v, mut g) = (vec![0.0; np], vec![0.0; np], vec![0.0; np]);
                let (mut oc, mut sal, mut xr, mut dh) = (vec![0.0; h], vec![0.0; c], vec![0.0; d], vec![0.0; h]);
                let mut orden: Vec<usize> = (0..filas.len()).collect();
                let mut t = 0;
                for ep in 0..epocas {
                    let lr = 0.004 * 0.5 * (1.0 + (std::f64::consts::PI * ep as f64 / epocas as f64).cos()) + 1e-5;
                    for i in (1..orden.len()).rev() { let j = (r.sig() * (i + 1) as f64) as usize; orden.swap(i, j); }
                    for lote in orden.chunks(LOTE) {
                        g.iter_mut().for_each(|x| *x = 0.0);
                        for &i in lote {
                            // Ruido y rasgos apagados al azar: que no dependa de una sola señal.
                            for k in 0..d { xr[k] = if r.sig() < 0.1 { 0.0 } else { xs[i][k] + 0.15 * r.normal() }; }
                            red.pasar(&xr, &mut oc, &mut sal);
                            let o = h * d + h;
                            dh.iter_mut().for_each(|x| *x = 0.0);
                            for k in 0..c {
                                let e = (sal[k] - if k == filas[i].y { 1.0 } else { 0.0 }) * pesos[i];
                                g[o + c * h + k] += e;
                                for j in 0..h { g[o + k * h + j] += e * oc[j]; dh[j] += e * red.p[o + k * h + j]; }
                            }
                            for j in 0..h {
                                let e = dh[j] * (1.0 - oc[j] * oc[j]);
                                g[h * d + j] += e;
                                for k in 0..d { g[j * d + k] += e * xr[k]; }
                            }
                        }
                        t += 1;
                        let (c1, c2) = (1.0 - 0.9f64.powi(t), 1.0 - 0.999f64.powi(t));
                        for k in 0..np {
                            let gk = g[k] / lote.len() as f64 + l2 * red.p[k];
                            m[k] = 0.9 * m[k] + 0.1 * gk;
                            v[k] = 0.999 * v[k] + 0.001 * gk * gk;
                            red.p[k] -= lr * (m[k] / c1) / ((v[k] / c2).sqrt() + 1e-8);
                        }
                    }
                }
                red
            })
        }).collect();
        hilos.into_iter().map(|h| h.join().unwrap()).collect()
    });
    Modelo { media, desvio, redes }
}

fn predecir(m: &Modelo, x: &[f64]) -> Vec<f64> {
    let x = normalizar(x, &m.media, &m.desvio);
    let c = m.redes[0].c;
    let mut p = vec![0.0; c];
    for r in &m.redes {
        let (mut o, mut s) = (vec![0.0; r.h], vec![0.0; c]);
        r.pasar(&x, &mut o, &mut s);
        for k in 0..c { p[k] += s[k] / m.redes.len() as f64; }
    }
    p
}

fn lista(v: &[f64], dec: usize) -> String {
    format!("[{}]", v.iter().map(|x| { let s = format!("{:.*}", dec, x); if s.contains('.') { s.trim_end_matches('0').trim_end_matches('.').to_string() } else { s } }).collect::<Vec<_>>().join(","))
}
fn json(m: &Modelo, papeles: &[String], nota: &str) -> String {
    let redes: Vec<String> = m.redes.iter().map(|r| {
        let (d, h, c) = (r.d, r.h, r.c);
        let o = h * d + h;
        let f1: Vec<String> = (0..h).map(|j| lista(&r.p[j * d..(j + 1) * d], 3)).collect();
        let f2: Vec<String> = (0..c).map(|k| lista(&r.p[o + k * h..o + (k + 1) * h], 3)).collect();
        format!("{{\"w1\":[{}],\"b1\":{},\"w2\":[{}],\"b2\":{}}}", f1.join(","), lista(&r.p[h * d..o], 3), f2.join(","), lista(&r.p[o + c * h..], 3))
    }).collect();
    format!("{{\"nota\":\"{}\",\"papeles\":[{}],\"media\":{},\"desvio\":{},\"redes\":[{}]}}", nota,
        papeles.iter().map(|p| format!("\"{p}\"")).collect::<Vec<_>>().join(","), lista(&m.media, 4), lista(&m.desvio, 4), redes.join(","))
}

fn main() {
    let a: Vec<String> = env::args().collect();
    if a.len() < 3 { eprintln!("uso: entrenador-novacad <datos.csv> <salida.js> [carpeta de validación]"); std::process::exit(2); }
    let texto = fs::read_to_string(&a[1]).expect("no se pudo leer el CSV");
    let crudas: Vec<Vec<&str>> = texto.lines().skip(1).filter(|l| !l.is_empty()).map(|l| l.split(',').collect()).collect();
    let mut papeles: Vec<String> = crudas.iter().map(|f| f[2].to_string()).collect();
    papeles.sort(); papeles.dedup();
    let filas: Vec<Fila> = crudas.iter().map(|f| Fila {
        proyecto: f[0].into(), arq: f[1] == "1", y: papeles.iter().position(|p| p == f[2]).unwrap(),
        x: f[3..].iter().map(|v| v.parse().expect("rasgo no numérico")).collect(),
    }).collect();
    let c = papeles.len();
    let mut proyectos: Vec<String> = filas.iter().map(|f| f.proyecto.clone()).collect();
    proyectos.sort(); proyectos.dedup();
    let proyectos: Vec<String> = proyectos.into_iter().filter(|p| filas.iter().filter(|f| &f.proyecto == p).count() >= 50).collect();

    // Validación: cada proyecto con una red que nunca lo vio. Se elige por el promedio entre proyectos.
    let mut mejor = (f64::MIN, 0usize, 0.0f64);
    let pruebas: Vec<(usize, f64)> = match env::var("OCULTAS") {
        Ok(v) => v.split(',').map(|h| (h.parse().expect("OCULTAS"), 1e-3)).collect(),
        _ => vec![(12, 1e-3), (24, 1e-3), (24, 5e-3), (40, 3e-3)],
    };
    for (h, l2) in pruebas {
        let mut linea = String::new();
        let mut suma = 0.0;
        for p in &proyectos {
            let dentro: Vec<Fila> = filas.iter().filter(|f| &f.proyecto != p).cloned().collect();
            let m = entrenar(&dentro, h, l2, c, 7);
            let (mut ok, mut n) = (0.0, 0.0);
            for f in filas.iter().filter(|f| &f.proyecto == p && f.arq) {
                let q = predecir(&m, &f.x);
                let k = (0..c).max_by(|&i, &j| q[i].total_cmp(&q[j])).unwrap();
                n += 1.0; if k == f.y { ok += 1.0; }
            }
            suma += ok / n;
            linea += &format!("  {p} {:.0} %", 100.0 * ok / n);
        }
        let prom = suma / proyectos.len() as f64;
        println!("ocultas {h}, l2 {l2}: acierto en proyecto no visto {:.1} %{linea}", 100.0 * prom);
        if prom > mejor.0 { mejor = (prom, h, l2); }
    }
    let (_, h, l2) = mejor;
    println!("\nElegida: {h} ocultas, l2 {l2}. Por papel (proyecto no visto, solo arquitectura):");
    let mut conf = vec![vec![0usize; c]; c];
    for p in &proyectos {
        let dentro: Vec<Fila> = filas.iter().filter(|f| &f.proyecto != p).cloned().collect();
        let m = entrenar(&dentro, h, l2, c, 7);
        if let Some(dir) = a.get(3) {
            fs::create_dir_all(dir).unwrap();
            fs::write(format!("{dir}/capas-sin-{p}.json"), json(&m, &papeles, &format!("sin {p}"))).unwrap();
        }
        for f in filas.iter().filter(|f| &f.proyecto == p && f.arq) {
            let q = predecir(&m, &f.x);
            conf[f.y][(0..c).max_by(|&i, &j| q[i].total_cmp(&q[j])).unwrap()] += 1;
        }
    }
    for k in 0..c {
        let (n, pred): (usize, usize) = (conf[k].iter().sum(), conf.iter().map(|f| f[k]).sum());
        println!("  {:<11} encuentra {:>3}/{:<3}  acierta {:>3}/{:<3}", papeles[k], conf[k][k], n, conf[k][k], pred);
    }
    let m = entrenar(&filas, h, l2, c, 7);
    let nombre = env::var("NOMBRE").unwrap_or_else(|_| "RED_CAPAS".into());
    let nota = format!("{} ejemplos de {} grupos; {:.0} % de acierto en grupos no vistos", filas.len(), proyectos.len(), 100.0 * mejor.0);
    fs::write(&a[2], format!("// Generado por entrenador-rust (no editar): pesos de la red.\n// {nota}.\nexport const {nombre} = {};\n", json(&m, &papeles, &nota))).unwrap();
    println!("\nPesos en {} ({nota})", a[2]);
}
