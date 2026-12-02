// Normativa por elemento en E.060, ACI 318 y Eurocódigo 2: solo artículos leídos, cada uno con su
// huella para volver a comprobarlo en el texto, y verificación de medidas sin inventar cumplimientos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CODIGOS, ELEMENTOS, codigoDe, elementoDe, normaDeElemento, comparativo, verificarElemento, textoNorma, citasPorComprobar, resumenNormasPorElemento} from '../../resources/js/ingenieria/criterios/normasPorElemento.js';
import {medidasDelModelo, revisionDelModelo} from '../../resources/js/ingenieria/agente/skills/normas.js';
import {comprobarTodas, comprobarCita, textosDisponibles} from '../../scripts/agente/verificar-citas-norma.mjs';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {SKILLS} from '../../resources/js/ingenieria/agente/skills/index.js';
import {memoriaDelAgente} from '../../resources/js/ingenieria/agente/conocimiento.js';

const punto = (lista, id) => lista.find((p) => p.id === id);

test('cada requisito trae artículo, texto y huella en los tres reglamentos, o dice que no está leído', () => {
  for (const [nombre, e] of Object.entries(ELEMENTOS)) {
    for (const r of e.requisitos) {
      for (const c of Object.keys(CODIGOS)) {
        const n = r.normas[c];
        assert.ok(n, `${nombre}.${r.id} sin entrada para ${c}`);
        if (n.sinLeer) { assert.ok(!n.art && n.sinLeer.length > 20, `${nombre}.${r.id} ${c}`); continue; }
        assert.ok(n.art && n.dice?.length > 30, `${nombre}.${r.id} ${c}: falta artículo o texto`);
        assert.ok(n.prueba?.ancla && n.prueba.frases.length, `${nombre}.${r.id} ${c}: sin huella para comprobarla`);
        assert.match(n.art, c === 'E.060' ? /^E\.060 / : c === 'ACI 318' ? /^ACI 318-14 / : /^EN 1992-1-1 /, 'la cita dice de qué edición sale');
      }
    }
  }
  assert.ok(citasPorComprobar().length >= 45);
});

test('las citas se comprueban contra el texto de las normas', {skip: textosDisponibles() ? false : 'los textos de las normas son privados y no están en esta máquina'}, () => {
  const mal = comprobarTodas().filter((c) => !c.ok);
  assert.deepEqual(mal.map((c) => `${c.art}: ${c.falta.join(' | ')}`), []);
  // La comprobación no es de adorno: una frase que la norma no dice, falla.
  const falsa = {...citasPorComprobar().find((c) => c.art === 'E.060 10.9.1')};
  falsa.prueba = {...falsa.prueba, frases: ['no debe ser menor que 0,02 ni mayor que 0,09']};
  assert.equal(comprobarCita(falsa).ok, false);
});

test('reconoce el reglamento y el elemento como los nombra el ingeniero', () => {
  assert.equal(codigoDe('según el ACI'), 'ACI 318');
  assert.equal(codigoDe('eurocódigo 2'), 'EC2');
  assert.equal(codigoDe('norma peruana'), 'E.060');
  assert.equal(codigoDe('columnas'), null);
  assert.equal(elementoDe('las viguetas del aligerado'), 'losaAligerada');
  assert.equal(elementoDe('losa maciza del baño'), 'losaMaciza');
  assert.equal(elementoDe('placas'), 'muro');
  assert.equal(elementoDe('viga de cimentación'), 'zapata');
  assert.equal(elementoDe('combinaciones de carga'), 'general');
});

test('una columna de 25x25 pasa la E.060 pero no el ACI; lo que no se sabe no se da por cumplido', () => {
  const col = {b: 0.25, h: 0.25};
  assert.equal(punto(verificarElemento('columna', col, 'E.060'), 'dimension').cumple, true);
  const aci = punto(verificarElemento('columna', col, 'ACI 318'), 'dimension');
  assert.equal(aci.cumple, false);
  assert.match(aci.texto, /250 mm < 300 mm/);
  assert.equal(aci.art, 'ACI 318-14 18.7.2.1');
  // Sin cuantía ni estribos no hay veredicto.
  assert.equal(punto(verificarElemento('columna', col, 'E.060'), 'cuantia').cumple, null);
  assert.equal(punto(verificarElemento('columna', {...col, cuantia: 0.07}, 'E.060'), 'cuantia').cumple, false);
  assert.equal(punto(verificarElemento('columna', {...col, cuantia: 0.07}, 'ACI 318'), 'cuantia').cumple, false);
  assert.equal(punto(verificarElemento('columna', {...col, cuantia: 0.03}, 'EC2'), 'cuantia').cumple, true);
  // 0.25 x 1.20 en el Eurocódigo ya es muro.
  assert.match(punto(verificarElemento('columna', {b: 0.25, h: 1.2}, 'EC2'), 'dimension').texto, /muro/);
});

test('vigas, losas, zapatas y muros se revisan con el límite de cada reglamento', () => {
  // Viga 0.20x0.60: E.060 pide 250 mm; el ACI, el menor de 0.3h y 250 mm = 180 mm.
  assert.equal(punto(verificarElemento('viga', {b: 0.2, h: 0.6}, 'E.060'), 'ancho').cumple, false);
  assert.equal(punto(verificarElemento('viga', {b: 0.2, h: 0.6}, 'ACI 318'), 'ancho').cumple, true);
  // Peralte por luz: 6 m con ambos extremos continuos → 6/21 = 0.286 m.
  assert.equal(punto(verificarElemento('viga', {b: 0.25, h: 0.25, luz: 6}, 'E.060'), 'peralte').cumple, false);
  assert.equal(punto(verificarElemento('viga', {b: 0.25, h: 0.5, luz: 6}, 'ACI 318'), 'peralte').cumple, true);
  // Aligerado de 0.20 m: alcanza 4.2 m con ambos extremos continuos y no una luz simple de 4 m.
  assert.equal(punto(verificarElemento('losaAligerada', {espesor: 0.2, luz: 4.2}, 'E.060'), 'espesor').cumple, true);
  assert.equal(punto(verificarElemento('losaAligerada', {espesor: 0.2, luz: 4, apoyo: 'simple'}, 'E.060'), 'espesor').cumple, false);
  assert.equal(punto(verificarElemento('losaAligerada', {anchoVigueta: 0.1, alturaVigueta: 0.2, separacionLibre: 0.3}, 'ACI 318'), 'nervaduras').cumple, true);
  // Acero de temperatura: separación máxima 3t y 400 mm (E.060), 5h y 450 mm (ACI).
  assert.equal(punto(verificarElemento('losaMaciza', {espesor: 0.15, cuantiaTemperatura: 0.0018, separacionTemperatura: 0.45}, 'E.060'), 'temperatura').cumple, false);
  assert.equal(punto(verificarElemento('losaMaciza', {espesor: 0.15, cuantiaTemperatura: 0.0018, separacionTemperatura: 0.45}, 'ACI 318'), 'temperatura').cumple, true);
  // Zapata de 0.35 m: no deja 300 mm sobre el acero inferior (E.060) y sí 150 mm de altura efectiva (ACI).
  assert.equal(punto(verificarElemento('zapata', {hz: 0.35}, 'E.060'), 'peralte').cumple, false);
  assert.equal(punto(verificarElemento('zapata', {hz: 0.35}, 'ACI 318'), 'peralte').cumple, true);
  assert.equal(punto(verificarElemento('zapata', {hz: 0.6}, 'EC2'), 'peralte').cumple, null, 'el Eurocódigo leído no da un canto mínimo');
  // Placa de 0.25 m con una capa: la E.060 pide dos caras desde 200 mm; el ACI, pasados los 250 mm.
  assert.equal(punto(verificarElemento('muro', {t: 0.25, capas: 1}, 'E.060'), 'capas').cumple, false);
  assert.equal(punto(verificarElemento('muro', {t: 0.25, capas: 1}, 'ACI 318'), 'capas').cumple, true);
  assert.equal(punto(verificarElemento('muro', {t: 0.12, altura: 3.2}, 'E.060'), 'espesor').cumple, false);
  assert.equal(punto(verificarElemento('general', {fcMPa: 17.5}, 'E.060'), 'concreto').cumple, false);
});

test('lo que no se leyó se dice, y el ACI y el Eurocódigo llevan su advertencia de edición', () => {
  const ec2 = normaDeElemento('general', 'EC2');
  assert.match(punto(ec2, 'combinaciones').sinLeer, /EN 1990/);
  assert.equal(punto(verificarElemento('general', {fcMPa: 21}, 'EC2'), 'concreto').cumple, null);
  const t = textoNorma('columna');
  assert.match(t, /E\.060 21\.6\.1\.2/);
  assert.match(t, /ACI 318-14 18\.7\.2\.1/);
  assert.match(t, /EN 1992-1-1 9\.5\.2/);
  assert.match(t, /318-19 y 318-25, que no pude leer/);
  assert.match(t, /Anexo Nacional/);
  assert.doesNotMatch(textoNorma('columna', 'E.060'), /ACI|EN 1992/);
  assert.equal(comparativo('viga').length, ELEMENTOS.viga.requisitos.length);
  assert.match(resumenNormasPorElemento(), /norma_elemento/);
  assert.match(memoriaDelAgente(), /Normativa por elemento en tres reglamentos/);
});

test('con láminas dibujadas, la herramienta comprueba las medidas del proyecto', async () => {
  const modelo = {columnas: [{tipo: 'C1', b: 0.25, h: 0.25}, {tipo: 'C1', b: 0.25, h: 0.25}, {tipo: 'PL1', clase: 'placa', b: 0.15, h: 1.2}],
    vigas: [{b: 0.25, h: 0.5}, {b: 0.2, h: 0.6}], losa: {espesor: 0.2}, cimentacion: {tipo: 'zapatas', hz: 0.6}};
  assert.deepEqual(medidasDelModelo(modelo, 'columna').map((x) => x.nombre), ['C1 0.25x0.25']);
  assert.equal(medidasDelModelo(modelo, 'muro')[0].medidas.t, 0.15);
  const rev = revisionDelModelo(modelo, 'viga', ['E.060']);
  assert.equal(rev.noCumple, 1);
  assert.match(rev.lineas.join('\n'), /viga 0\.20x0\.60 · E\.060: NO CUMPLE ancho/);
  const skill = SKILLS.find((s) => s.name === 'norma_elemento');
  const r = await skill.run({elemento: 'columna', norma: 'ACI 318'}, {memoria: {modeloEstructural: modelo}});
  assert.ok(r.ok && r.noCumple === 1);
  assert.match(r.mensaje, /En tu proyecto/);
  assert.match(r.mensaje, /no un diseño con ese reglamento/);
  assert.ok(r.opciones.some((o) => o.args.norma === 'todas'));
  // Sin láminas responde igual con la norma; sin elemento, pregunta cuál.
  const sin = await skill.run({texto: '¿qué pide el eurocódigo para muros?'}, {memoria: {}});
  assert.equal(sin.elemento, 'muro');
  assert.equal(sin.norma, 'EC2');
  assert.equal(sin.comprobados, 0);
  const cual = await skill.run({}, {memoria: {}});
  assert.ok(cual.consulta && cual.opciones.length === Object.keys(ELEMENTOS).length);
  const tres = await skill.run({texto: 'compara las normas para vigas'}, {memoria: {}});
  assert.equal(tres.norma, 'todas');
});

test('el chat lleva la pregunta a la norma por elemento sin IA, y el porqué sigue yendo a justificar', () => {
  assert.equal(rutaDirecta('¿qué dice el ACI para columnas?').tool, 'norma_elemento');
  assert.equal(rutaDirecta('compara las normas para vigas').tool, 'norma_elemento');
  assert.equal(rutaDirecta('¿Qué pide la norma para las zapatas?').tool, 'norma_elemento');
  assert.equal(rutaDirecta('eurocódigo en losas').tool, 'norma_elemento');
  assert.equal(rutaDirecta('¿por qué pusiste platea?').tool, 'justificar');
  assert.equal(rutaDirecta('revisa las láminas contra la norma').tool, 'revisar_norma');
});
