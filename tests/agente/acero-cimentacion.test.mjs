// «Del plano de cimentación cambia el acero a 5/8»: antes el agente lo mandaba a la decisión de malla,
// leía «5/8» como «no» y redibujaba la platea IGUAL. Ahora es una decisión propia (aceroCimentacion)
// que llega al dibujo, a la verificación, al cuadro de zapatas y al metrado, y se aprende.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aceroDeTexto, correccionesDeSesion, ESTRUCTURA_SKILLS} from '../../resources/js/ingenieria/agente/skills/estructuraPlano.js';
import {rutaDirecta} from '../../resources/js/ingenieria/agente/agentRunner.js';
import {mallaPedida} from '../../resources/js/ingenieria/diseno/platea.js';
import {disenarZapata} from '../../resources/js/ingenieria/diseno/zapata.js';
import {laminasConPlantilla} from '../../resources/js/ingenieria/laminas/laminasPlantilla.js';
import {metradoEstructuras} from '../../resources/js/ingenieria/metrado/metrado.js';
import {casosDeUso, proponer} from '../../resources/js/ingenieria/aprendizaje/casos.js';

test('el pedido del cliente, tal como lo escribió, va al acero de la cimentación sin pasar por la IA', () => {
  const r = rutaDirecta('DEL PLANO DE CIMENTACION CAMBIA A DE AVERO A 5/8');
  assert.deepEqual(r, {tool: 'corregir_estructura', args: {decision: 'aceroCimentacion', valor: '5/8"'}});
  assert.deepEqual(rutaDirecta('cambia el acero de la platea a 1/2 @ 20 cm').args, {decision: 'aceroCimentacion', valor: '1/2" @0.20'});
  assert.equal(rutaDirecta('en la zapata usa fierro de media').args.valor, '1/2"');
  // El armado de vigas, columnas y losas sale de su diseño: no se toma como acero de la cimentación.
  assert.equal(rutaDirecta('cambia el acero de las columnas a 5/8'), null);
  assert.equal(rutaDirecta('acero de la viga de cimentación 3/4'), null);
});

test('diámetros y separaciones: lo que no es un diámetro comercial no se inventa', () => {
  assert.equal(aceroDeTexto('Ø5/8"'), '5/8"');
  assert.equal(aceroDeTexto('3/4 cada 0.15'), '3/4" @0.15');
  assert.equal(aceroDeTexto('una pulgada'), '1"');
  assert.equal(aceroDeTexto('módulo 1'), null);
  assert.equal(aceroDeTexto('no'), null);
});

test('corregir_estructura ya no apaga la malla con «5/8»: corrige el acero y no se queda callado ante lo que no entiende', async () => {
  const corregir = ESTRUCTURA_SKILLS.find((s) => s.name === 'corregir_estructura');
  const eventos = [];
  const ctx = {memoria: {propuesta: {propuesta: {decisiones: {}}, rasgos: {}}}, registrarAprendizaje: async (e) => eventos.push(e)};
  const r = await corregir.run({decision: 'mallaCimentacion', valor: '5/8'}, ctx);
  assert.equal(r.ok, true);
  assert.deepEqual(ctx.memoria.decisionesSesion.at(-1), {clave: 'aceroCimentacion', valor: '5/8"', porque: null});
  assert.equal(eventos.at(-1).clave, 'aceroCimentacion', 'se registra para aprenderlo');
  assert.ok(!ctx.memoria.decisionesSesion.some((d) => d.clave === 'mallaCimentacion'), 'la malla no se toca');
  const raro = await corregir.run({decision: 'mallaCimentacion', valor: 'quizás'}, ctx);
  assert.equal(raro.ok, false);
  assert.deepEqual(correccionesDeSesion(ctx.memoria.decisionesSesion).aceroCimentacion, {barra: '5/8"'});
});

test('cambiar Ø3/4" @0.15 por Ø5/8" conserva el área: @0.10; si ni a 0.10 alcanza, lo dice', () => {
  const m = mallaPedida({barra: '5/8"'});
  assert.deepEqual([m.barra, m.sep, m.falta], ['5/8"', 0.1, null]);
  assert.ok(1.99 / m.sep >= 2.84 / 0.15);
  assert.ok(mallaPedida({barra: '1/2"'}).falta, 'Ø1/2" @0.10 da menos área que la malla del despacho');
  assert.deepEqual([mallaPedida({barra: '5/8"', sep: 0.2}).sep, mallaPedida(null).barra], [0.2, '3/4"']);
});

test('zapatas con la barra pedida (separación por diseño) y, si no entra, una mayor sin dejar de cumplir', () => {
  const z = {B: 2, L: 2, x0: -1, y0: -1, x1: 1, y1: 1, pd: 30, pl: 12, ps: 0}, col = [{x0: -0.2, y0: -0.2, x1: 0.2, y1: 0.2}];
  const r = disenarZapata(z, col, {h: 0.6, barra: '1/2"'});
  assert.equal(r.x.inferior.barra, '1/2"');
  assert.ok(1.29 / r.x.inferior.sep >= 10.8 - 1e-6, 'cumple el mínimo 0.0018 b h');
  const chica = disenarZapata(z, col, {h: 0.6, barra: '3/8"'});
  assert.equal(chica.otraBarra, true);
  assert.notEqual(chica.x.inferior.barra, '3/8"');
  assert.equal(chica.cumple, r.cumple, 'cambiar de barra no la vuelve «no cumple»');
});

function planta(cimentacion, aceroCimentacion) {
  const columnas = [], ejes = [];
  for (let i = 0; i < 3; i++) {
    ejes.push({nombre: 'ABC'[i], p: {x: i * 5, y: -2}, q: {x: i * 5, y: 12}, inclinado: false}, {nombre: String(i + 1), p: {x: -2, y: i * 5}, q: {x: 12, y: i * 5}, inclinado: false});
    for (let j = 0; j < 3; j++) {
      const x = i * 5, y = j * 5;
      columnas.push({tipo: 'C1', eje: `${'ABC'[i]}/${j + 1}`, x, y, b: 0.4, h: 0.4, area: 0.16, at: 25, forma: 'rectangular', clase: 'columna', nodo: {x, y},
        contorno: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([a, b]) => ({x: x + a, y: y + b}))});
    }
  }
  return laminasConPlantilla({lectura: {columnas, ejes, columnetas: [], titulo: 'PRIMER NIVEL'}, items: [], caja: {x0: -3, y0: -3, x1: 13, y1: 13}, k: 1,
    config: {modo: 'adaptativa', laminas: []}, cimentacion, datos: {}, estructura: {niveles: 2, ...(aceroCimentacion ? {aceroCimentacion} : {})}});
}
const textos = (r) => JSON.stringify(r.primitivas).match(/Ø[^"\\]*(?:\\")?@\d+cm/g) ?? [];

test('platea: la lámina, la verificación y el metrado llevan el acero pedido', () => {
  const antes = planta('platea'), despues = planta('platea', {barra: '5/8"'});
  assert.ok(textos(antes).some((t) => t.includes('3/4')), `antes: ${textos(antes)}`);
  assert.ok(textos(despues).length && textos(despues).every((t) => t.includes('5/8') && t.includes('@10cm')), `después: ${textos(despues)}`);
  assert.deepEqual(despues.modelo.cimentacion.platea.acero, {barra: '5/8"', sep: 0.1});
  assert.ok(despues.avisos.some((a) => /Acero de la platea: Ø5\/8" @0\.10/.test(a)), 'el agente dice qué puso');
  const acero = (r) => metradoEstructuras(r.modelo).partidas.find((p) => /ACERO EN LOSA DE CIMENTACION/.test(p.descripcion ?? p.nombre ?? ''));
  assert.match(JSON.stringify(acero(despues)), /Ø5\/8\\" @0\.10/);
  assert.doesNotMatch(JSON.stringify(acero(despues)), /3\/4/);
});

test('una separación fuera de norma o de obra no se dibuja callada: E.060 9.7.3 y el mínimo del despacho', () => {
  const ancha = planta('platea', {barra: '5/8"', sep: 0.45});
  assert.ok(ancha.avisos.some((a) => /pasa 0\.40 m, el máximo de E\.060 9\.7\.3/.test(a)), ancha.avisos.filter((a) => /Ø5/.test(a)).join(' | '));
  const apretada = planta('platea', {barra: '1"', sep: 0.05});
  assert.ok(apretada.avisos.some((a) => /mínima constructiva del despacho \(0\.10 m\)/.test(a)));
  assert.ok(!planta('platea', {barra: '5/8"'}).avisos.some((a) => /9\.7\.3|mínima constructiva/.test(a)), 'la separación que pone el agente ya cumple');
  const zap = planta('zapatas', {barra: '3/4"', sep: 0.2});
  assert.ok(zap.avisos.some((a) => /no usé la @0\.20 pedida/.test(a)));
});

test('el peralte efectivo usa el diámetro real si es mayor (del lado seguro)', () => {
  const z = {B: 2, L: 2, x0: -1, y0: -1, x1: 1, y1: 1, pd: 30, pl: 12, ps: 0}, col = [{x0: -0.2, y0: -0.2, x1: 0.2, y1: 0.2}];
  assert.ok(Math.abs(disenarZapata(z, col, {h: 0.6, barra: '1"'}).d - (0.6 - 0.075 - 0.0254)) < 1e-9);
  assert.ok(Math.abs(disenarZapata(z, col, {h: 0.6, barra: '1/2"'}).d - (0.6 - 0.075 - 0.016)) < 1e-9, 'con una barra menor no se gana peralte');
});

test('zapatas: el cuadro de zapatas sale con la barra pedida; donde no alcanza, una mayor y se avisa', () => {
  const r = planta('zapatas', {barra: '3/4"'}).modelo.cimentacion;
  assert.ok(r.zapatas.every((z) => z.acero.x.barra === '3/4"' && z.acero.y.barra === '3/4"'), JSON.stringify(r.zapatas.map((z) => z.acero.x)));
  const media = planta('zapatas', {barra: '1/2"'});
  const barras = media.modelo.cimentacion.zapatas.map((z) => z.acero.x.barra);
  assert.ok(barras.includes('1/2"') && barras.every((b) => ['1/2"', '5/8"'].includes(b)), barras.join());
  assert.ok(media.avisos.some((a) => /Ø1\/2", salvo \d+ zapata\(s\).*barra mayor/.test(a)), media.avisos.filter((a) => /Acero/.test(a)).join(' | '));
});

test('lo corregido en un plano se aplica solo al rehacerlo y se sugiere en uno parecido', () => {
  const rasgos = {niveles: 2, ejes: {x: 3, y: 3}, largo: 10, ancho: 10, area: 100, luzLosa: 5, columnas: 9, columnetas: 0, techoLiviano: false, placas: false};
  const casos = casosDeUso([{tipo: 'correccion', clave: 'aceroCimentacion', valor: '5/8"', rasgos, estado: 'aprobado'}]);
  const mismo = proponer(rasgos, casos).decisiones.aceroCimentacion;
  assert.equal(mismo?.valor, '5/8"');
  assert.ok(!mismo.ingeniero, 'en el mismo plano no vuelve a preguntar');
  // Sin casos que lo resuelvan no aparece como pendiente en cada propuesta.
  assert.equal(proponer(rasgos, []).decisiones.aceroCimentacion, undefined);
});
