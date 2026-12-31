// Láminas que se pueden entregar: lo que dice cada detalle es lo que se dibuja y se mide, los títulos caben en su
// sitio y la escala escrita es la real. Piezas sintéticas: no usa planos de clientes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {anchoArial, anchoTexto} from '../../resources/js/ingenieria/laminas/rotulo.js';
import {conEscalaReal, cajaDibujo} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {componerPaqueteLaminas} from '../../resources/js/ingenieria/laminas/componerPaquete.js';
import {contenidoEstandar, detallesEstandar} from '../../resources/js/ingenieria/laminas/detallesEstandar.js';
import {cajaTexto, seEncima, HOLGURA} from '../../resources/js/ingenieria/laminas/cajasTexto.js';
import {
  detalleMuroConcreto, detalleZapata, detallePlatea, detalleIsometricoAligerado, detalleTipicoAligerado,
  detalleRecubrimientos, detalleEmpalmesColumnas, detalleCorreas, especificacionLadrillo,
} from '../../resources/js/ingenieria/laminas/detallesTipicos.js';
import {criteriosMetrado} from '../../resources/js/ingenieria/metrado/metrado.js';
import {CRITERIOS, mallasDeLosa, carasSobrecimiento} from '../../resources/js/ingenieria/criterios/criteriosEstructurales.js';

const textos = (c) => c.primitivas.filter((p) => p.type === 'text');
const dice = (c) => textos(c).map((p) => p.value).join('\n');
const ancla = (p) => p.ancla ?? (p.align === 'izq' ? 4 : p.align === 'der' ? 6 : 5);
const encimados = (c) => {
  const k = textos(c).map((p) => ({v: p.value, c: cajaTexto({dxfTypeName: 'MTEXT', contents: p.value, height: p.h, location: {x: p.at[0], y: p.at[1]}, attachmentPoint: ancla(p), rotation: ((p.rot ?? 0) * Math.PI) / 180})})).filter((q) => q.c);
  const r = [];
  for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) if (seEncima(k[i].c, k[j].c)) r.push([k[i].v, k[j].v]);
  return r;
};

test('el subrayado del título usa el ancho real de la letra Arial', () => {
  assert.ok(Math.abs(anchoArial('0', 1) - 556 / 716) < 0.01);
  assert.equal(anchoArial('Á', 1), anchoArial('A', 1));
  assert.ok(anchoArial('MMMM', 1) > anchoArial('iiii', 1) * 3);
});

test('la escala escrita dentro de un detalle copiado es la que tiene en la lámina', () => {
  const c = {estandar: true, primitivas: [{type: 'text', at: [0, 0], h: 0.1, value: 'ESC: 1/50'}]};
  assert.equal(conEscalaReal(c, 1)[0].value, 'ESC: 1/50');
  assert.equal(conEscalaReal(c, 2)[0].value, 'ESC: 1/25');
  assert.equal(conEscalaReal(c, 1.37)[0].value, 'SIN ESCALA');
});

test('una zapata muy larga no achica los cortes del cimiento', () => {
  const it = (id, w, h) => ({id, tipo: 'corte', nominal: 2, titulado: true, contenido: {titulo: id, primitivas: []}, caja: {x0: 0, y0: 0, x1: w, y1: h}});
  const r = componerPaqueteLaminas({contenidos: [it('corte1', 2, 2), it('corte2', 2, 2), it('detalleZapataZ1', 30, 4)]});
  const e = r.hojas.flatMap((h) => h.lamina.espacios);
  assert.equal(e.find((x) => x.id === 'corte1').escala, 2);
  assert.ok(e.find((x) => x.id === 'detalleZapataZ1').escala < 2);
});

test('muro de concreto: el detalle dice la barra, la separación y las mallas que mide la planilla', () => {
  const MC = CRITERIOS.muroConcreto, c = detalleMuroConcreto({espesor: 0.24, alto: 4.65, base: -1.3, ejes: ['33']});
  assert.match(dice(c), new RegExp(`Ø${MC.barra.replace('/', '\\/')} @${MC.separacion.toFixed(2)} VERTICAL EN LAS DOS CARAS`));
  assert.match(dice(c), /HORIZONTAL EN LAS DOS CARAS/);
  assert.match(dice(c), /4\.65/);
  assert.match(dice(c), /POR VERIFICAR/); // el empuje del terreno sale del EMS
  assert.deepEqual(encimados(c), []);
  const una = detalleMuroConcreto({espesor: 0.15, alto: 2, criterio: {...MC, capas: 1}});
  assert.doesNotMatch(dice(una), /DOS CARAS|dos mallas/);
});

test('mallas de la losa de cimentación: una hasta 15 cm, dos desde 20; en medio, dos y se avisa', () => {
  assert.deepEqual(mallasDeLosa(0.15), {mallas: 1, duda: false});
  assert.deepEqual(mallasDeLosa(0.17), {mallas: 2, duda: true});
  assert.deepEqual(mallasDeLosa(0.2), {mallas: 2, duda: false});
  assert.doesNotMatch(dice(detallePlatea({hz: 0.15, df: 0.5})), /SUPERIOR/);
  assert.match(dice(detallePlatea({hz: 0.6, df: 2})), /SUPERIOR/);
});

test('encofrado del sobrecimiento: dos caras; una solo en los ejes que diga el ingeniero', () => {
  assert.equal(carasSobrecimiento({eje: 'A'}), 2);
  assert.equal(carasSobrecimiento({eje: 'A'}, ['a']), 1);
  assert.equal(carasSobrecimiento({eje: 'B'}, ['A']), 2);
});

test('zapata corrida larga: corte a lo ancho, planta cortada con su largo real y sin textos encimados', () => {
  const c = detalleZapata({hz: 0.7, df: 2, tipo: {tipo: 'Z1', B: 3, L: 32.06, h: 0.7, x: 'Ø5/8" @0.15', y: 'Ø5/8" @0.15', superior: 'Ø5/8" @0.15 en x'}, columna: {b: 0.7, h: 0.5}});
  const k = cajaDibujo(c.primitivas);
  assert.ok(k.y1 - k.y0 < 6, 'no se dibujan los 32 m');
  assert.match(dice(c), /32\.06/);
  assert.match(dice(c), /3\.00/);
  assert.deepEqual(encimados(c), []);
});

test('los detalles generados salen sin textos encimados y con el espesor de la planta', () => {
  const viga = {b: 0.25, h: 0.4, estribo: '3/8"', sup: [{n: 3, barra: '5/8"'}], inf: [{n: 3, barra: '5/8"'}]};
  for (const e of [0.2, 0.25, 0.3]) {
    const iso = detalleIsometricoAligerado(e), tip = detalleTipicoAligerado(e);
    for (const c of [iso, tip]) {
      assert.match(c.titulo, new RegExp(`h=${e.toFixed(2)}`));
      assert.match(dice(c), new RegExp(`0\\.30x0\\.30x${(e - 0.05).toFixed(2)}`)); // ladrillo = losa − 5 cm
      assert.ok(dice(c).includes(CRITERIOS.aligerado.aceroTemperatura));
      assert.deepEqual(encimados(c), [], c.titulo);
    }
  }
  for (const c of [detalleRecubrimientos({viga, losa: 0.2}), detalleEmpalmesColumnas(), especificacionLadrillo(), detalleCorreas({criterio: criteriosMetrado('platea').correas, separacion: 1, pendiente: 0.33, apoyo: 'VIGA'})].filter(Boolean)) assert.deepEqual(encimados(c), [], c.titulo);
});

const linea = (x0, y0, x1, y1, capa = 'A') => ({tipo: 'linea', capa, puntos: [{x: x0, y: y0}, {x: x1, y: y1}]});
const pieza = (clave, extra = [], w = 6, h = 3) => ({
  tipo: 'estandar', titulo: clave, parametros: {clave, factor: 1, caja: {x0: 0, y0: 0, x1: w, y1: h}},
  entidades: [...Array.from({length: 10}, (_, i) => linea(0, 0.8 + i * 0.2, w, 0.8 + i * 0.2)), linea(0, 0.8, 0, 2.6), ...extra],
});
const texto = (x, y, t, alto = 0.1, mas = {}) => ({tipo: 'texto', capa: 'T', centro: {x, y}, alto, texto: t, ancla: 7, ...mas});

test('la escala pegada al título pasa a su renglón y no lo pisa', () => {
  const c = contenidoEstandar(pieza('tabiqueria', [texto(1, 0.5, 'DETALLE TÍPICO PARA REFUERZO DE TABIQUERÍA ESCALA: 1/25', 0.4)]));
  const t = textos(c), titulo = t.find((p) => /^DETALLE/.test(p.value));
  assert.doesNotMatch(titulo.value, /ESCALA/);
  assert.ok(t.some((p) => /^ESCALA: 1\/25$/.test(p.value)));
  assert.deepEqual(encimados(c), []);
});

test('no se copia un detalle con niveles de otro proyecto ni restos de una letra', () => {
  assert.equal(contenidoEstandar(pieza('refuerzo', [texto(1, 0.4, 'N.F.C. = -0.70m')])), null);
  const c = contenidoEstandar(pieza('refuerzo', [texto(1, 0.4, 'DETALLE DEL REFUERZO'), texto(3, 1.5, 'J')]));
  assert.ok(!textos(c).some((p) => p.value === 'J'));
});

test('el aligerado y su isométrico se dibujan con los datos de la planta; sin losa aligerada no van', () => {
  const p = [pieza('aligerado', [texto(1, 0.4, 'DETALLE TIPICO DE ALIGERADO h=0.20m')]), pieza('isometrico', [texto(1, 0.4, 'DETALLE ISOMETRICO H=0.20')])];
  const d = detallesEstandar(p, {espesor: 0.25});
  assert.deepEqual(d.map((x) => x.clave).sort(), ['aligerado', 'isometrico']);
  for (const x of d) assert.match(x.contenido.titulo, /0\.25/);
  assert.equal(detallesEstandar(p, {espesor: 0.25}, {conLosa: false}).length, 0);
  assert.equal(detallesEstandar(p, {espesor: 0.25}, {conAligerada: false}).length, 0);
});

test('la composición reserva el ancho con que la revisión mide el título (no lo parte en renglones)', () => {
  const titulo = 'RECUBRIMIENTOS EN ENCUENTRO VIGA - LOSA ALIGERADA';
  const it = (id, w) => ({id, tipo: 'detalleLosa', nominal: 1, titulado: true, contenido: {titulo, primitivas: []}, caja: {x0: 0, y0: 0, x1: w, y1: 2}});
  const e = componerPaqueteLaminas({contenidos: [it('a', 3), it('b', 3)]}).hojas.flatMap((h) => h.lamina.espacios);
  const [a, b] = ['a', 'b'].map((id) => e.find((x) => x.id === id)).sort((p, q) => p.titulo.x - q.titulo.x);
  if (Math.abs(a.titulo.y - b.titulo.y) < a.titulo.alto) assert.ok(b.titulo.x - a.titulo.x >= anchoTexto(titulo, a.titulo.alto) * HOLGURA, 'el título de al lado empieza donde acaba este');
});

// ---- Techo sin losa: plano de cubierta y pórticos de cubierta metálica
{
  const {planoCubierta, porticoMetalico} = await import('../../resources/js/ingenieria/laminas/planoCubierta.js');
  const {predimensionarEscalera, esEscalera} = await import('../../resources/js/ingenieria/planos/escaleraPlano.js');
  const {faltantesDelRotulo} = await import('../../resources/js/ingenieria/laminas/rotulo.js');
  const col = (x, y) => ({contorno: [{x, y}, {x: x + 0.3, y}, {x: x + 0.3, y: y + 0.3}, {x, y: y + 0.3}]});
  const columnas = [col(0, 0), col(11.7, 0), col(0, 7.7), col(11.7, 7.7)];
  const ejes = [{nombre: 'A', p: {x: 0, y: 0.15}, q: {x: 12, y: 0.15}}, {nombre: '1', p: {x: 0.15, y: 0}, q: {x: 0.15, y: 8}}];
  const base = {h: 0.25, primitivas: [{type: 'line', layer: 'E-VIGUETAS', a: [1, 1], b: [2, 1]}, {type: 'line', layer: 'E-LAMINA', a: [5, 4], b: [6, 4]}, {type: 'line', layer: 'E-VIGAS', a: [0.3, 0.1], b: [11.7, 0.1]}]};

  test('el plano de cubierta lleva las correas de la planilla y nada de la losa', () => {
    const c = planoCubierta({base, columnas, ejes, cumbrera: {a: {x: 0, y: 4}, d: {x: 1, y: 0}}, pendiente: 0.33, correas: {separacion: 1, menosEdificio: 0.3}, alero: 0.6});
    assert.equal(c.titulo, 'PLANO DE CUBIERTA');
    const n = Math.ceil((4 + 0.6) * Math.sqrt(1 + 0.33 ** 2)) + 1; // la misma cuenta de metrado.js
    assert.equal(c.primitivas.filter((p) => p.type === 'text' && p.value.startsWith(`${n} CORREAS`)).length, 2);
    assert.ok(!c.primitivas.some((p) => ['E-VIGUETAS', 'E-LAMINA'].includes(p.layer)));
  });
  test('la cubierta metálica dice que falta diseñarla y no dibuja la viga de concreto de su eje', () => {
    const c = planoCubierta({base, columnas, ejes, metalicos: ['A']});
    assert.ok(c.primitivas.some((p) => p.type === 'text' && /POR DISEÑAR/.test(p.value)));
    // Techo a dos aguas (VINCHOS 7): su pendiente se escribe aunque la estructura no esté diseñada; plano, no.
    const aguas = planoCubierta({base, columnas, ejes, metalicos: ['A'], cumbrera: {a: {x: 0, y: 4}, d: {x: 1, y: 0}}, pendiente: 0.339});
    assert.ok(aguas.primitivas.some((p) => p.type === 'text' && /PTE=34%/.test(p.value)));
    assert.ok(!c.primitivas.some((p) => p.type === 'text' && /PTE/.test(p.value)));
    assert.ok(!c.primitivas.some((p) => p.layer === 'E-VIGAS'));
    const p = porticoMetalico({geometria: {ejes: [{s0: 0, s1: 0.7}, {s0: 24, s1: 24.7}], techo: 8, cumbrera: 12, xCumbrera: 12.35, pendiente: 0.3, viga: {b: 0.3, h: 0.4}},
      contenido: {h: 0.2, primitivas: [{type: 'line', layer: 'E-VIGAS', a: [0, 7.6], b: [12, 11.6]}, {type: 'line', layer: 'E-COLUMNAS', a: [0, 0], b: [0, 8]}]}});
    assert.ok(!p.contenido.primitivas.some((q) => q.layer === 'E-VIGAS') && p.contenido.primitivas.some((q) => q.layer === 'E-COLUMNAS'));
  });
  test('los tramos de escalera vistos mandan cuando ya suben el piso; filas de carpetas no son escalera', () => {
    const t = (n) => ({peldanos: n, huella: 0.3, ancho: 1.7});
    assert.equal(predimensionarEscalera({tramos: [t(5), t(6), t(5)]}, 3.5).nTramos, 3);
    assert.equal(predimensionarEscalera({tramos: [t(6)]}, 3.5).nTramos, 3); // la planta solo muestra uno
    assert.equal(esEscalera({tramos: [t(21), t(18)]}), false);
    assert.equal(esEscalera({tramos: [t(7), t(9)]}), true);
  });
  test('una casilla obligatoria del rótulo sin dato se pide', () => {
    assert.deepEqual(faltantesDelRotulo({entidad: 'X', proyecto: 'Y', ubicacion: '', especialista: 'Z', cip: '1', revisor: 'W'}).map((f) => f.campo), ['ubicacion']);
  });
}

{
  const {postesLivianos, textoLiviana, PREGUNTA_LIVIANA} = await import('../../resources/js/ingenieria/agente/skills/estructuraPlano.js');
  const {notasTecnicas} = await import('../../resources/js/ingenieria/laminas/formatoDespacho.js');
  const {planoCubierta} = await import('../../resources/js/ingenieria/laminas/planoCubierta.js');
  const {cargasTechoLiviano} = await import('../../resources/js/ingenieria/laminas/techoLiviano.js');
  const poste = (b = 0.15, h = b) => ({b, h, eje: 'A/1', x: 0, y: 0});
  test('estructura liviana: solo sin columnas y con cuatro postes iguales menores de 0.25 m', () => {
    assert.deepEqual(postesLivianos({postes: [poste(), poste(), poste(), poste(0.16)]}), {b: 0.15, h: 0.15, supuesta: true});
    assert.equal(postesLivianos({postes: [poste(), poste(), poste()]}), null); // un paño no se cierra
    assert.equal(postesLivianos({postes: [poste(), poste(), poste(), poste(0.2)]}), null); // secciones distintas: puede ser mala lectura
    assert.equal(postesLivianos({postes: [0, 1, 2, 3].map(() => poste(0.25))}), null); // ya es columna (E.060 21.6.1.2)
    assert.equal(postesLivianos({columnas: [{}], postes: [0, 1, 2, 3].map(() => poste())}), null);
    assert.equal(postesLivianos({}), null);
  });
  test('estructura liviana: el chat y las notas no dan por entregado lo que la lámina no lleva', () => {
    const t = textoLiviana({anchoCimiento: 0.4, cimientoCorrido: 17}, {estructuraLiviana: {postes: [poste(), poste()]}});
    assert.match(t, /SUPUESTO/); assert.match(t, /pendientes de dato/);
    assert.doesNotMatch(t, /platea|Hz|pórtico|cuadro de columnas|cumple/i);
    assert.match(PREGUNTA_LIVIANA, /no se puede sellar/); assert.match(PREGUNTA_LIVIANA, /\?/);
    const n = dice(notasTecnicas({cimentacion: 'liviana', df: 2, hz: 0.7, supuestos: ['PENDIENTE DE DATO: material y sección de los postes']}));
    assert.match(n, /SUPUESTOS POR CONFIRMAR/); assert.match(n, /PENDIENTE DE DATO/);
    assert.doesNotMatch(n, /Hz=|Df=|platea|pórticos de concreto/i);
    const nums = [...n.matchAll(/^(\d+)\) /gm)].map((m) => Number(m[1]));
    assert.deepEqual(nums, nums.map((_, i) => i + 1)); // sin saltos en la numeración
  });
  test('sin supuestos no hay bloque de supuestos, y uno largo se parte en renglones', () => {
    assert.doesNotMatch(dice(notasTecnicas({})), /SUPUESTOS/);
    assert.ok(textos(notasTecnicas({supuestos: ['palabra '.repeat(40)]})).every((p) => p.value.length < 130));
  });
  test('cubierta de estructura liviana: correas sí, vigas de concreto no', () => {
    const columnas = [[0, 0], [10, 0], [0, 4], [10, 4]].map(([x, y]) => ({contorno: [{x, y}, {x: x + 0.15, y}, {x: x + 0.15, y: y + 0.15}, {x, y: y + 0.15}]}));
    const ejes = [{nombre: 'A', p: {x: 0, y: 0}, q: {x: 10, y: 0}}];
    const base = {h: 0.2, primitivas: [{type: 'text', layer: 'E-VIGAS', at: [5, -0.6], h: 0.1, value: 'VCH(0.20x0.20)'}]};
    const c = planoCubierta({base, columnas, ejes, metalicos: ['A'], liviana: true, cumbrera: {a: {x: 0, y: 2}, d: {x: 1, y: 0}}, pendiente: 0.3, correas: {separacion: 1, menosEdificio: 0.3}, alero: 0.6});
    assert.match(dice(c), /CORREAS/); assert.doesNotMatch(dice(c), /VCH|METÁLICA/);
  });
  test('techo liviano: carga viva de 30 kg/m² (E.020), y el viento queda por confirmar', () => {
    const q = cargasTechoLiviano({pendiente: 0.3, altura: 4, correas: criteriosMetrado('platea').correas});
    assert.equal(q.detalle.cv, 30); assert.equal(q.detalle.viento.porConfirmar, true);
    assert.ok(q.cm < 0.03 && q.cv < 0.06);
  });
}

test('columna de un eje retirado: termina en su última losa y no toca las demás', async () => {
  const {terminarColumnas} = await import('../../resources/js/ingenieria/laminas/planoCubierta.js');
  const col = (a, b) => ({type: 'pline', layer: 'E-COLUMNAS', points: [[a, 0], [b, 0], [b, 6], [a, 6]]});
  const p = {geometria: {ejes: [{s0: 0, s1: 0.4}, {s0: 5, s1: 5.4}]}, contenido: {primitivas: [col(0, 0.4), col(5, 5.4), {type: 'line', layer: 'E-ACERO', a: [5, 5], b: [5.4, 5]}, {type: 'line', layer: 'E-ACERO', a: [5, 2], b: [5.4, 2]}]}};
  const r = terminarColumnas(p, [[5, 5.4]], 3).contenido.primitivas, alto = (q) => Math.max(...q.points.map((v) => v[1]));
  assert.deepEqual([alto(r[0]), alto(r[1]), r.length], [6, 3, 3]);
  const viga = {type: 'line', layer: 'E-VIGAS', a: [0, 5.6], b: [5.4, 5.6]}, estribo = {type: 'line', layer: 'E-ACERO', a: [3, 5.6], b: [3, 6]};
  const q = terminarColumnas({...p, contenido: {primitivas: [viga, estribo]}}, [[5, 5.4]], 3).contenido.primitivas;
  assert.deepEqual([q.length, q[0].b[0]], [1, 0.4]); // la viga del techo acaba en la columna que sigue
  assert.equal(alto(p.contenido.primitivas[1]), 6); // el modelo del pórtico no cambia
});
