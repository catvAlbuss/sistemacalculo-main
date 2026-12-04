// Memoria de Cálculo: guardado en el navegador (utils/autoguardado.js) y
// sincronización con el servidor (utils/sincronizacion.js).
// En Node no hay IndexedDB: aquí se prueba el texto (localStorage), la fusión
// con versiones nuevas, la decisión servidor/borrador y la subida con un
// servidor falso. Las imágenes en IndexedDB se prueban en el navegador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearAutoguardado, fusionar, ambitoDe } from '../../resources/js/documentos/memoria_calculo/utils/autoguardado.js';
import {
    restaurarTexto, restaurarImagenes, crearSincronizador, casillas, ponerCasilla, huella, huellaValor, PARTES,
} from '../../resources/js/documentos/memoria_calculo/utils/sincronizacion.js';
import { createMemoriaCalculoStore } from '../../resources/js/documentos/memoria_calculo/stores/memoriaCalculoStore.js';

class AlmacenFalso {
    constructor(limite = Infinity) { this.datos = new Map(); this.limite = limite; }
    getItem(k) { return this.datos.has(k) ? this.datos.get(k) : null; }
    setItem(k, v) {
        if (String(v).length > this.limite) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
        this.datos.set(k, String(v));
    }
    removeItem(k) { this.datos.delete(k); }
}

const silencio = async (fn) => {
    const { warn, error, log } = console;
    console.warn = console.error = console.log = () => {};
    try { return await fn(); } finally { Object.assign(console, { warn, error, log }); }
};

const PNG = (c) => `data:image/png;base64,${c.repeat(8)}`;

/** Servidor falso con el mismo contrato que MemoriaCalculoController. */
function servidorFalso({ maximo = 5, memorias = {} } = {}) {
    const llamadas = [];
    let siguiente = 100;
    const db = structuredClone(memorias); // id → { partes, imagenes: {clave: base64} }
    const error = (status, datos) => Object.assign(new Error(datos.message), { status, datos });
    return {
        llamadas, db,
        api: {
            async crear(c) {
                llamadas.push(['crear', c]);
                if (Object.keys(db).length >= maximo) throw error(422, { code: 'limite_memorias', message: 'límite' });
                const id = siguiente++;
                db[id] = { partes: structuredClone(c.partes), imagenes: {}, progreso: c.progreso };
                return { id, lista: Object.keys(db).map((k) => ({ id: Number(k) })) };
            },
            async actualizar(id, c) {
                llamadas.push(['actualizar', id, Object.keys(c.partes)]);
                if (!db[id]) throw error(404, { message: 'no existe' });
                Object.assign(db[id].partes, structuredClone(c.partes));
                if (c.progreso !== undefined) db[id].progreso = c.progreso;
                return { ok: true };
            },
            async imagenes(id) {
                return { imagenes: Object.entries(db[id]?.imagenes || {}).map(([k, base64]) => {
                    const [grupo, i, j] = k.split('|');
                    return { grupo, indice: Number(i), sub: j === '' ? null : Number(j), base64 };
                }) };
            },
            async guardarImagenes(id, c) {
                llamadas.push(['imagenes', id, c.cambios.length]);
                for (const x of c.cambios) {
                    const k = `${x.grupo}|${x.indice}|${x.sub ?? ''}`;
                    if (x.base64) db[id].imagenes[k] = x.base64; else delete db[id].imagenes[k];
                }
                if (c.progreso !== undefined) db[id].progreso = c.progreso;
                return { ok: true };
            },
        },
    };
}

// ── Borrador local ────────────────────────────────────────────────────────────

test('el borrador local sobrevive a una recarga, con sus huellas de sincronización', async () => {
    const almacen = new AlmacenFalso();
    const a = createMemoriaCalculoStore();
    const sync = { partes: { cover: 'h1' }, imagenes: {} };
    const ag = crearAutoguardado({ usuario: 7, ambito: 'nueva', almacen, obtenerSync: () => sync });
    ag.habilitar();
    a.cover.project = 'EDIFICIO 5 PISOS';
    a.sections.generalidades.structuralDetails.usage = 'Piso 1: comercio\nPiso 2: vivienda';
    await ag.guardarTexto(a);

    const b = crearAutoguardado({ usuario: 7, ambito: 'nueva', almacen }).leerTexto();
    assert.equal(b.cover.project, 'EDIFICIO 5 PISOS');
    assert.equal(b.sections.generalidades.structuralDetails.usage, 'Piso 1: comercio\nPiso 2: vivienda');
    assert.deepEqual(b.sync.partes, { cover: 'h1' });
});

test('un borrador de una versión anterior no rompe los campos nuevos', () => {
    const s = createMemoriaCalculoStore();
    const viejo = {
        cover: { project: 'OBRA VIEJA', ubigeo: 'HUANUCO', campoQueYaNoExiste: 1, buildingCategory: 'A' },
        sections: { generalidades: { floors: 3, structuralDetails: null } },
    };
    restaurarTexto(s, { inicial: { id: null }, borrador: viejo });
    assert.equal(s.cover.project, 'OBRA VIEJA');
    assert.equal(s.cover.normaE030, '2026');            // campo nuevo: valor por defecto
    assert.equal(s.cover.ubigeo.department, 'HUANUCO');  // tipo cambiado: se queda el objeto actual
    assert.equal(s.sections.generalidades.floors, 3);
    assert.equal(typeof s.sections.generalidades.structuralDetails, 'object');
    assert.notEqual(s.sections.generalidades.structuralDetails, null);
});

test('cada usuario y cada memoria tiene su propio borrador', async () => {
    const almacen = new AlmacenFalso();
    const guardar = async (usuario, ambito, nombre) => {
        const s = createMemoriaCalculoStore();
        const ag = crearAutoguardado({ usuario, ambito, almacen });
        ag.habilitar();
        s.cover.project = nombre;
        await ag.guardarTexto(s);
    };
    await guardar(1, 'm10', 'U1 M10');
    await guardar(2, 'm10', 'U2 M10');
    await guardar(1, 'cad15', 'U1 CAD15');
    const leer = (usuario, ambito) => crearAutoguardado({ usuario, ambito, almacen }).leerTexto()?.cover.project;
    assert.equal(leer(1, 'm10'), 'U1 M10');
    assert.equal(leer(2, 'm10'), 'U2 M10');
    assert.equal(leer(1, 'cad15'), 'U1 CAD15');
    assert.equal(leer(3, 'm10'), undefined);
    assert.equal(ambitoDe({ id: 4 }), 'm4');
    assert.equal(ambitoDe({ cadModelId: 9 }), 'cad9');
    assert.equal(ambitoDe({}), 'nueva');
});

test('no guarda antes de habilitar, ni después de borrar (no pisa el borrador)', async () => {
    const almacen = new AlmacenFalso();
    const ag = crearAutoguardado({ usuario: 9, ambito: 'm1', almacen });
    const s = createMemoriaCalculoStore();
    await ag.guardarTexto(s);
    assert.equal(almacen.datos.size, 0);
    ag.habilitar();
    await ag.guardarTexto(s);
    assert.equal(almacen.datos.size, 1);
    await silencio(() => ag.borrar());
    await ag.guardarTexto(s);
    assert.equal(almacen.datos.size, 0);
});

test('localStorage lleno o borrador ilegible: no rompe', async () => {
    const lleno = new AlmacenFalso(10);
    const s = createMemoriaCalculoStore();
    const ag = crearAutoguardado({ usuario: 4, ambito: 'm1', almacen: lleno });
    ag.habilitar();
    await silencio(() => ag.guardarTexto(s));
    assert.equal(s.ui.borrador.estado, 'error'); // en Node no hay IndexedDB de respaldo

    const roto = new AlmacenFalso();
    roto.setItem('memoriaCalculo_borrador_v1_5_m1:texto', '{roto');
    assert.equal(await silencio(() => crearAutoguardado({ usuario: 5, ambito: 'm1', almacen: roto }).leerTexto()), null);
});

test('fusionar: objetos clave por clave, arreglos y valores simples se reemplazan', () => {
    const d = { a: 1, o: { x: 1, y: 2 }, arr: [1, 2], n: null, s: 'a' };
    fusionar(d, { a: '5', o: { y: 3 }, arr: [9], n: { z: 1 }, s: null, nuevo: true });
    assert.deepEqual(d, { a: '5', o: { x: 1, y: 3 }, arr: [9], n: { z: 1 }, s: null, nuevo: true });
});

// ── Servidor ⇄ borrador al abrir ──────────────────────────────────────────────

test('al abrir: el servidor manda, salvo lo que el navegador cambió y no alcanzó a subir', () => {
    const s = createMemoriaCalculoStore();
    const servidor = { cover: { project: 'DESDE OTRA PC' }, generalidades: { floors: 6 }, conclusiones: { texto: 'srv' } };
    // Borrador local: cover sin cambios desde la última subida, generalidades editada sin subir
    const coverViejo = { ...createMemoriaCalculoStore().cover, project: 'VIEJO' };
    const genEditada = { ...createMemoriaCalculoStore().sections.generalidades, floors: 9 };
    const borrador = {
        cover: coverViejo,
        sections: { generalidades: genEditada },
        sync: { partes: { cover: huellaValor(coverViejo), generalidades: 'otra-huella' }, imagenes: {} },
    };
    const { sync, restauradoLocal } = restaurarTexto(s, { inicial: { id: 3, partes: servidor }, borrador });
    assert.equal(s.cover.project, 'DESDE OTRA PC');       // limpia en local → servidor
    assert.equal(s.sections.generalidades.floors, 9);     // sucia en local → local
    assert.equal(sync.partes.generalidades, null);        // queda pendiente de subir
    assert.equal(sync.partes.cover, huellaValor(s.cover));
    assert.equal(restauradoLocal, true);
});

test('casillas de imagen: única, arreglo y arreglo de arreglos', () => {
    const s = createMemoriaCalculoStore();
    ponerCasilla(s.previews, 'coverImage', 0, null, PNG('a'));
    ponerCasilla(s.previews, 'losaImages', 1, 2, PNG('b'));
    ponerCasilla(s.previews, 'materialImages', 2, null, PNG('c'));
    assert.equal(s.previews.coverImage, PNG('a'));
    assert.equal(s.previews.losaImages[1][2], PNG('b'));
    assert.equal(s.previews.materialImages[2], PNG('c'));
    assert.deepEqual([...casillas(s.previews).keys()].sort(), ['coverImage|0|', 'losaImages|1|2', 'materialImages|2|']);
    ponerCasilla(s.previews, 'coverImage', 0, null, null);
    assert.equal(casillas(s.previews).has('coverImage|0|'), false);
});

test('imágenes al abrir: las del servidor, más las cambiadas o quitadas en el navegador sin subir', async () => {
    const srv = servidorFalso({ memorias: { 3: { partes: {}, imagenes: {
        'coverImage|0|': PNG('s'), 'materialImages|0|': PNG('m'), 'materialImages|1|': PNG('q'),
    } } } });
    const s = createMemoriaCalculoStore();
    const previewsLocales = { coverImage: PNG('L'), materialImages: [null, PNG('q'), null], floorImages: [PNG('f')] };
    const sync = { imagenes: { 'coverImage|0|': huella(PNG('s')), 'materialImages|0|': huella(PNG('m')), 'materialImages|1|': huella(PNG('q')) } };
    await restaurarImagenes(s, { id: 3, api: srv.api, previewsLocales, sync });
    assert.equal(s.previews.coverImage, PNG('L'));          // cambiada en local
    assert.equal(s.previews.materialImages[0], null);       // quitada en local
    assert.equal(s.previews.materialImages[1], PNG('q'));   // igual en ambos
    assert.equal(s.previews.floorImages[0], PNG('f'));      // nueva en local
    assert.equal(sync.imagenes['coverImage|0|'], huella(PNG('s'))); // huellas = lo del servidor
});

// ── Subida ────────────────────────────────────────────────────────────────────

const esperarSubida = (sinc) => silencio(() => sinc.subir());

test('memoria nueva: no se crea por abrir la página, sí al escribir; luego sube solo lo que cambió', async () => {
    const srv = servidorFalso();
    const s = createMemoriaCalculoStore();
    let creada = null;
    const sinc = crearSincronizador({ store: s, api: srv.api, sync: { partes: {}, imagenes: {} }, alCrear: (r) => { creada = r.id; } });
    await esperarSubida(sinc);
    assert.equal(srv.llamadas.length, 0); // solo abrir: nada

    s.cover.project = 'NUEVA';
    sinc.permitirCrear();
    await esperarSubida(sinc);
    assert.equal(srv.llamadas[0][0], 'crear');
    assert.deepEqual(Object.keys(srv.llamadas[0][1].partes).sort(), [...PARTES].sort());
    assert.equal(creada, 100);
    assert.equal(sinc.id, 100);

    s.sections.conclusiones.texto = 'cambio';
    ponerCasilla(s.previews, 'coverImage', 0, null, PNG('a'));
    await esperarSubida(sinc);
    assert.deepEqual(srv.llamadas[1], ['actualizar', 100, ['conclusiones']]);
    assert.deepEqual(srv.llamadas[2], ['imagenes', 100, 1]);
    assert.equal(s.ui.nube.estado, 'ok');

    await esperarSubida(sinc); // sin cambios: no llama
    assert.equal(srv.llamadas.length, 3);

    ponerCasilla(s.previews, 'coverImage', 0, null, null); // quitar
    await esperarSubida(sinc);
    assert.deepEqual(srv.llamadas[3], ['imagenes', 100, 1]);
    assert.equal(srv.db[100].imagenes['coverImage|0|'], undefined);
});

test('límite de memorias: no se pierde nada, avisa y reintenta al liberar un lugar', async () => {
    const llenas = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, { partes: {}, imagenes: {} }]));
    const srv = servidorFalso({ memorias: llenas });
    const s = createMemoriaCalculoStore();
    const sinc = crearSincronizador({ store: s, api: srv.api, sync: { partes: {}, imagenes: {} } });
    s.cover.project = 'SEXTA';
    sinc.permitirCrear();
    await esperarSubida(sinc);
    assert.equal(s.ui.nube.estado, 'limite');
    assert.equal(sinc.id, null);
    assert.equal(s.cover.project, 'SEXTA');

    delete srv.db[1];
    await esperarSubida(sinc);
    assert.ok(sinc.id);
    assert.equal(s.ui.nube.estado, 'ok');
});

test('imágenes grandes se suben en varios lotes; memoria eliminada en otro lado detiene la subida', async () => {
    const srv = servidorFalso({ memorias: { 7: { partes: {}, imagenes: {} } } });
    const s = createMemoriaCalculoStore();
    const sync = { partes: Object.fromEntries(PARTES.map((p) => [p, huellaValor(p === 'cover' ? s.cover : s.sections[p])])), imagenes: {} };
    const sinc = crearSincronizador({ store: s, api: srv.api, sync, id: 7 });
    const grande = 'data:image/jpeg;base64,' + 'A'.repeat(2 * 1024 * 1024);
    for (let i = 0; i < 4; i++) ponerCasilla(s.previews, 'analisisEstructuralImages', i, null, grande + i);
    await esperarSubida(sinc);
    const lotes = srv.llamadas.filter((l) => l[0] === 'imagenes');
    assert.ok(lotes.length >= 2, `esperaba varios lotes, hubo ${lotes.length}`);
    assert.equal(Object.keys(srv.db[7].imagenes).length, 4);

    delete srv.db[7];
    s.cover.project = 'tras borrar';
    await esperarSubida(sinc);
    assert.equal(s.ui.nube.estado, 'error');
    assert.equal(sinc.detenido, true);
});

test('sin conexión: queda pendiente y avisa (sin perder el cambio)', async () => {
    const s = createMemoriaCalculoStore();
    const api = { actualizar: async () => { throw Object.assign(new Error('Sin conexión'), { status: 0, datos: {} }); } };
    const sync = { partes: Object.fromEntries(PARTES.map((p) => [p, huellaValor(p === 'cover' ? s.cover : s.sections[p])])), imagenes: {} };
    const sinc = crearSincronizador({ store: s, api, sync, id: 1 });
    s.cover.project = 'OFFLINE';
    await esperarSubida(sinc);
    assert.equal(s.ui.nube.estado, 'sin-conexion');
    assert.equal(sinc.hayPendientes(), true);
    sinc.detener();
});

// ── Avance y borrador sin editar ──────────────────────────────────────────────

test('el avance viaja con lo que se sube; si solo cambió el avance se manda solo eso, una vez', async () => {
    const srv = servidorFalso({ memorias: { 7: { partes: {}, imagenes: {} } } });
    const s = createMemoriaCalculoStore();
    const sync = { partes: Object.fromEntries(PARTES.map((p) => [p, huellaValor(p === 'cover' ? s.cover : s.sections[p])])), imagenes: {}, progreso: 20 };
    const sinc = crearSincronizador({ store: s, api: srv.api, sync, id: 7 });

    s.ui.progreso = { porcentaje: 20, listo: true }; // lo mismo que tiene el servidor
    await esperarSubida(sinc);
    assert.equal(srv.llamadas.length, 0);

    s.ui.progreso = { porcentaje: 45, listo: true };
    await esperarSubida(sinc);
    assert.deepEqual(srv.llamadas, [['actualizar', 7, []]]);
    assert.equal(srv.db[7].progreso, 45);
    await esperarSubida(sinc);
    assert.equal(srv.llamadas.length, 1);

    s.cover.project = 'CON TEXTO';
    ponerCasilla(s.previews, 'coverImage', 0, null, PNG('p'));
    s.ui.progreso = { porcentaje: 52, listo: true };
    await esperarSubida(sinc);
    assert.deepEqual(srv.llamadas.slice(1), [['actualizar', 7, ['cover']], ['imagenes', 7, 1]]);
    assert.equal(srv.db[7].progreso, 52);
    assert.equal(sync.progreso, 52);

    s.ui.progreso = { porcentaje: 0, listo: false }; // aún midiendo: no se manda
    await esperarSubida(sinc);
    assert.equal(srv.llamadas.length, 3);
});

test('memoria nueva: el avance va al crearla', async () => {
    const srv = servidorFalso();
    const s = createMemoriaCalculoStore();
    const sinc = crearSincronizador({ store: s, api: srv.api, sync: { partes: {}, imagenes: {} } });
    s.ui.progreso = { porcentaje: 3, listo: true };
    await esperarSubida(sinc);
    assert.equal(srv.llamadas.length, 0); // abrir y medir no crea la memoria
    s.cover.project = 'NUEVA';
    sinc.permitirCrear();
    await esperarSubida(sinc);
    assert.equal(srv.llamadas[0][1].progreso, 3);
    assert.equal(srv.db[100].progreso, 3);
});

test('un borrador que nunca se editó no cuenta como cambios (no crea una memoria en blanco al reabrir)', async () => {
    const almacen = new AlmacenFalso();
    const a = createMemoriaCalculoStore();
    const ag = crearAutoguardado({ usuario: 3, ambito: 'nueva', almacen });
    ag.habilitar();
    await ag.guardarTexto(a); // se guarda al abrir, sin escribir
    const enBlanco = crearAutoguardado({ usuario: 3, ambito: 'nueva', almacen }).leerTexto();
    assert.equal(enBlanco.editado, false);
    assert.equal(restaurarTexto(createMemoriaCalculoStore(), { inicial: { id: null }, borrador: enBlanco }).restauradoLocal, false);

    ag.marcarEditado();
    a.cover.project = 'ESCRITO';
    await ag.guardarTexto(a);
    const escrito = crearAutoguardado({ usuario: 3, ambito: 'nueva', almacen }).leerTexto();
    assert.equal(escrito.editado, true);
    assert.equal(restaurarTexto(createMemoriaCalculoStore(), { inicial: { id: null }, borrador: escrito }).restauradoLocal, true);

    // Borradores de antes de esta marca: se tratan como editados (no se pierde nada).
    const viejo = { ...escrito };
    delete viejo.editado;
    assert.equal(restaurarTexto(createMemoriaCalculoStore(), { inicial: { id: null }, borrador: viejo }).restauradoLocal, true);
});
