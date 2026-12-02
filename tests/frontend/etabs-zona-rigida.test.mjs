// Zona rígida de nudo (RIGIDZONE del .e2k o el factor asignado): llega al motor como rigidZoneFactor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zonaRigidaDe} from '../../resources/js/cad/mixins/analysis/seismic/columnEndOffsets.js';

test('el factor sale del .e2k o del diálogo solo si se marcó usarlo', () => {
  assert.equal(zonaRigidaDe({rigidZoneFactor: 0.5}), 0.5);
  assert.equal(zonaRigidaDe({rigidZoneFactor: 3}), 1);
  assert.equal(zonaRigidaDe({}), 0);
  assert.equal(zonaRigidaDe({endOffsets: {useRigidZoneFactor: true, iEnd: {rigidZoneFactor: 0.5}, jEnd: {rigidZoneFactor: 0.75}}}), 0.75);
  assert.equal(zonaRigidaDe({endOffsets: {useRigidZoneFactor: false, iEnd: {rigidZoneFactor: 0.5}, jEnd: {rigidZoneFactor: 0.5}}}), 0);
});

test('el importador lee RIGIDZONE y el payload lo envía con los brazos de nudo', () => {
  const imp = readFileSync(new URL('../../resources/js/cad/mixins/io/file-io/e2k-import.js', import.meta.url), 'utf8');
  assert.match(imp, /kvNum\(line, "RIGIDZONE", 0\)/);
  assert.match(imp, /rigidZoneFactor: zonaRigida/);
  const pay = readFileSync(new URL('../../resources/js/cad/mixins/analysis/seismic/payload.js', import.meta.url), 'utf8');
  assert.match(pay, /zonaRigidaDe\(f\) > 0 && endOffsets\.has\(Number\(f\.id\)\) \? \{ rigidZoneFactor: zonaRigidaDe\(f\) \}/);
});
