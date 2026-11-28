import test from 'node:test';
import assert from 'node:assert/strict';

// core.js toca `window` al cargar (sweetalert2 y el CAD): un objeto mínimo basta para leer el mixin.
globalThis.window ??= globalThis;
const nodo = () => ({style: {}, appendChild() {}, setAttribute() {}, classList: {add() {}, remove() {}}, sheet: {insertRule() {}}});
globalThis.document ??= {createElement: nodo, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementsByTagName: () => [nodo()], documentElement: nodo(), head: nodo(), body: nodo()};
globalThis.navigator ??= {userAgent: 'node'};
let mixin = null;
try { ({seismicCoreMixin: mixin} = await import('../../resources/js/cad/mixins/analysis/seismic/core.js')); } catch { mixin = null; }

const espectro = [{T: 0, Sa: 0.2}, {T: 1, Sa: 0.2}, {T: 2, Sa: 0.1}];
const modelo = (casos) => ({
  seismicConfig: {},
  responseSpectrumFunctions: {items: [{id: 'X antiguo', points: espectro}, {id: 'Y antiguo', points: espectro}]},
  responseSpectrumCases: {items: casos},
});

test('an ETABS case with only U1 (DER XX) carries no Y spectrum and says its directions are its own', {skip: !mixin && 'core.js no carga sin DOM'}, () => {
  const casos = [
    {id: 'DER_XX', name: 'DER XX', spectra: {U1: {functionId: 'X antiguo', scaleFactor: 44.145}, UZ: {functionId: 'X antiguo', scaleFactor: 6.54}}},
    {id: 'DER_YY', name: 'DER YY', spectra: {U2: {functionId: 'Y antiguo', scaleFactor: 44.145}}},
  ];
  const ctx = modelo(casos);
  const run = mixin._getSeismicRunCases.call(ctx);
  const xx = run.find((r) => r.id === 'DER_XX'), yy = run.find((r) => r.id === 'DER_YY');
  assert.equal(xx.direction, 'x');
  assert.equal(xx.spectrumY, null);
  assert.equal(xx.direccionesDelCaso, true, 'payload sends spectrum_y: [] so the engine does not copy X into Y');
  assert.equal(yy.direction, 'y');
  assert.equal(yy.spectrumX.length, 0);
  // El diálogo simple (sin casos) sigue usando un espectro para las dos direcciones.
  const simple = mixin._getSeismicRunCases.call({...modelo([]), seismicConfig: {spectrumX: espectro}});
  assert.equal(simple[0].direccionesDelCaso, undefined);
});
