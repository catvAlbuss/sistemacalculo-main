// La columna NIVEL no se sale de su celda aunque el edificio tenga muchos pisos (con 9, el rótulo
// «NIVEL» quedaba encima de la escala «1/25» del encabezado).
import test from 'node:test';
import assert from 'node:assert/strict';
import {cuadroColumnas, cuadroVigas} from '../../resources/js/ingenieria/laminas/cuadroColumnas.js';

const columna = {tipo: 'C1', x: 0, y: 0, b: 0.3, h: 0.6, clase: 'columna', contorno: [{x: -0.15, y: -0.3}, {x: 0.15, y: -0.3}, {x: 0.15, y: 0.3}, {x: -0.15, y: 0.3}]};
const cuadros = {
  columnas: (niveles) => cuadroColumnas([columna], {niveles}),
  vigas: (niveles) => cuadroVigas([{tipo: 'V-101', b: 0.3, h: 0.4}], {niveles}),
};

for (const [nombre, hacer] of Object.entries(cuadros)) for (const niveles of [1, 3, 9, 15]) {
  test(`cuadro de ${nombre} con ${niveles} pisos: NIVEL no pisa la escala ni se encima`, () => {
    const t = hacer(niveles).contenido.primitivas.filter((p) => p.type === 'text');
    const y = (p) => p.at[1], h = (p) => p.h;
    const escala = t.find((p) => /^1\/\d+$/.test(p.value));
    const lista = [t.find((p) => p.value === 'NIVEL'), ...t.filter((p) => /^\d+° Piso$/.test(p.value))];
    assert.equal(lista.length, niveles + 1);
    const orden = [escala, ...lista];
    for (let i = 1; i < orden.length; i++) {
      assert.ok(y(orden[i - 1]) - y(orden[i]) >= (h(orden[i - 1]) + h(orden[i])) / 2, `${orden[i - 1].value} / ${orden[i].value}`);
    }
  });
}
