import test from 'node:test';
import assert from 'node:assert/strict';
import {parametrosNormaE2k, espectroDeNormaE2k, esEspectroE030} from '../../resources/js/cad/engine/espectroNormaE2k.js';

// Línea real de MODULO 15.e2k (ETABS): espectro de norma, sin puntos T–Sa.
const LINEA = 'FUNCTION "Y antiguo"  FUNCTYPE "SPECTRUM"  DAMPRATIO 0.05  SPECTYPE "PERU NTE E.030 2014"    ZONE ZONE3  CATEGORY A  SOILTYPE S3  IA 1  IP 1  R0 8';
// «X antiguo» del mismo .e2k, que ETABS sí exportó con puntos (mismos parámetros).
const X_ANTIGUO = [[0, 0.1969], [0.5, 0.1969], [1, 0.1969], [1.2, 0.1641], [1.5, 0.1312], [1.7, 0.109], [2, 0.0787], [2.5, 0.0504], [3, 0.035], [4, 0.0197], [5, 0.0126], [8, 0.004922]];

test('an E.030 code spectrum in an ETABS .e2k (parameters, no points) is generated like ETABS draws it', () => {
  assert.equal(esEspectroE030('PERU NTE E.030 2014'), true);
  assert.equal(esEspectroE030('USER'), false);
  const p = parametrosNormaE2k(LINEA);
  assert.deepEqual(p, {zona: 3, categoria: 'A', suelo: 'S3', ia: 1, ip: 1, r0: 8});
  const {points, descripcion} = espectroDeNormaE2k(p);
  assert.match(descripcion, /Z=0\.35, U=1\.5, S=1\.2, TP=1, TL=1\.6, R=8/);
  const sa = (T) => { const i = points.findIndex((q) => q.T >= T); const a = points[i - 1] ?? points[i], b = points[i]; return a.T === b.T ? b.Sa : a.Sa + ((b.Sa - a.Sa) * (T - a.T)) / (b.T - a.T); };
  for (const [T, esperado] of X_ANTIGUO) assert.ok(Math.abs(sa(T) - esperado) <= 0.0006 + 0.01 * esperado, `T=${T}: ${sa(T)} vs ${esperado}`);
  assert.ok(points.some((q) => q.T === 1) && points.some((q) => q.T === 1.6), 'TP y TL exactos en la malla');
  // Sin R0 o con zona/suelo desconocidos no se inventa nada.
  assert.equal(espectroDeNormaE2k({...p, r0: null}), null);
  assert.equal(espectroDeNormaE2k({...p, suelo: 'S9'}), null);
});
