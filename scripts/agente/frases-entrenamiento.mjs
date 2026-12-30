// Datos para la red de intención del chat (qué herramienta pide una frase, sin IA externa): frases armadas
// por plantillas, con las formas de hablar de un ingeniero, y pedidos parecidos que SÍ necesitan a la IA.
// Escribe el vocabulario (aprendizaje/vocabularioIntencion.js) y el CSV para entrenador-rust.
//
//   node scripts/agente/frases-entrenamiento.mjs
import {writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {PLANOS} from './planos.mjs';
import {fichas, rasgosDeFrase} from '../../resources/js/ingenieria/agente/intencion.js';

const HAZ = ['genera', 'generame', 'haz', 'hazme', 'dibuja', 'dibujame', 'crea', 'creame', 'arma', 'prepara', 'elabora', 'saca', 'sacame', 'quiero', 'necesito', 'dame', 'puedes generar', 'podrias hacer', 'vamos a hacer', 'procede a dibujar', 'desarrolla', 'hacer', 'dibujar', 'generar', 'quisiera', 'mandame', 'enviame', 'entregame', 'muestrame', 'construye', 'haceme', 'realiza', 'pasame'];
const REHAZ = ['vuelve a hacer', 'vuelve a dibujar', 'regenera', 'rehaz', 'actualiza', 'genera de nuevo', 'redibuja', 'haz otra vez', 'refresca'];
const PLANOS_E = ['los planos', 'el plano', 'las laminas', 'los planos de estructuras', 'el plano estructural', 'las laminas de estructuras', 'la estructura', 'las estructuras', 'el diseño estructural', 'el plano de cimentacion', 'la cimentacion', 'el aligerado', 'la losa aligerada', 'los porticos', 'el plano de vigas', 'el plano de techos', 'todo el expediente', 'los planos completos', 'todas las laminas', 'todos los planos'];
const FIN = ['', '', '', ' por favor', ' porfa', ' de este modulo', ' de esta arquitectura', ' de una vez', ' ya', ' ahora', ' para este proyecto', ' del plano abierto', ' para hoy', ' para manana', ' cuanto antes', ' nomas'];
const CIM = ['', '', '', ' con zapatas', ' con platea', ' con zapatas aisladas', ' con platea de cimentacion'];
const TUYO = ['lo que dibujaste', 'lo que hiciste', 'tus laminas', 'las laminas', 'los planos que generaste', 'tus planos', 'todo lo que creaste', 'los dibujos del agente', 'las laminas generadas', 'tu dibujo'];

// intención → plantillas: cada una es una lista de partes que se combinan.
const PLANTILLAS = {
  plano_estructuras: [[HAZ, [' '], PLANOS_E, CIM, FIN], [REHAZ, [' '], PLANOS_E, FIN], [['genera', 'dibuja', 'haz', 'hazlo', 'generalo', 'dibujalo'], [' '], ['todo', 'nomas', 'todo completo', 'ya', 'los planos ya'], FIN],
    [['empieza', 'comienza', 'arranca', 'inicia', 'procede', 'sigue', 'continua'], [' '], ['con las estructuras', 'con los planos', 'a dibujar', 'a generar', 'con las laminas', 'con el diseño estructural', 'con la estructura'], FIN],
    [['pasa', 'convierte', 'lleva', 'transforma'], [' '], ['la arquitectura', 'este plano', 'el plano', 'esta planta'], [' '], ['a estructuras', 'a planos de estructuras', 'en estructuras', 'en plano estructural'], FIN],
    [['ya puedes', 'puedes', 'ya', 'listo,', 'ok,', 'dale,', 'esta bien,'], [' '], ['generar', 'dibujar', 'genera', 'dibuja', 'dibujar los planos', 'genera las laminas'], FIN]],
  metrar_estructura: [[[...HAZ, 'pasame', 'descarga', 'exporta', 'calcula', 'muestrame', 'enviame'], [' '], ['el metrado', 'los metrados', 'la planilla', 'la planilla de metrados', 'las cantidades', 'el metrado de estructuras', 'el resumen de metrados', 'las partidas', 'la lista de partidas', 'la lista de materiales', 'el computo'], ['', '', ' en excel', ' completo', ' por partidas'], FIN],
    [['cuanto', 'que cantidad de', 'cuantos metros cubicos de', 'cuantos kilos de', 'cuantas toneladas de', 'cuantos m2 de'], [' '], ['concreto', 'acero', 'fierro', 'encofrado', 'ladrillo', 'material', 'cemento'], [' '], ['lleva', 'necesito', 'se necesita', 'sale', 'salen', 'hay', 'entra', 'voy a usar', 'requiere', 'da'], ['', ' en total', ' el modulo', ' la obra', ' la estructura']]],
  revisar_laminas: [[['revisa', 'verifica', 'chequea', 'comprueba', 'repasa', 'dale una revisada a', 'controla'], [' '], ['las laminas', 'los planos', 'lo que dibujaste', 'lo que hiciste', 'tu dibujo', 'el dibujo', 'si esta bien', 'si esta todo bien', 'si hay errores', 'que este bien', 'los planos generados'], FIN],
    [['hay', 'veo', 'encontre', 'salen', 'corrige', 'arregla', 'separa'], [' '], ['textos', 'letras', 'rotulos', 'numeros', 'los textos', 'las letras'], [' '], ['encimados', 'encimadas', 'montados', 'montadas', 'superpuestos', 'uno sobre otro', 'cruzados', 'que se pisan', 'que no se leen']],
    [['los textos', 'las letras', 'los rotulos', 'los numeros'], [' '], ['se enciman', 'se montan', 'se pisan', 'se cruzan', 'estan encimados', 'estan montados', 'no se leen', 'se superponen'], ['', ' en la lamina', ' en el plano']]],
  quitar_laminas: [[['borra', 'elimina', 'quita', 'limpia', 'saca', 'retira', 'suprime'], [' '], TUYO, ['', '', ' del dibujo', ' del plano', ' por favor', ' de aqui']]],
  leer_estructura: [[['que', 'cuales', 'cuantas', 'cuantos'], [' '], ['columnas', 'ejes', 'placas', 'columnas y placas', 'ejes y columnas', 'columnetas'], [' '], ['hay', 'encontraste', 'detectaste', 'leiste', 'ves', 'tiene', 'identificas', 'reconociste'], ['', ' en el plano', ' en la planta']],
    [['muestrame', 'dime', 'lista', 'enumera', 'dame', 'identifica', 'detecta', 'lee', 'reconoce'], [' '], ['las columnas', 'los ejes', 'las placas', 'los ejes y columnas', 'las columnas que hay', 'las columnas que leiste'], ['', ' del plano', ' de la planta']],
    [['lee', 'leeme', 'interpreta', 'vuelve a leer', 'escanea'], [' '], ['el plano', 'la arquitectura', 'la planta', 'el dibujo', 'el dwg'], FIN]],
  vistas_plano: [[['que', 'cuales', 'cuantas', 'cuantos'], [' '], ['plantas', 'vistas', 'niveles', 'plantas y niveles', 'laminas de arquitectura'], [' '], ['hay', 'tiene', 'tiene el archivo', 'tiene el plano', 'encontraste', 'ves', 'trae el dwg', 'hay en el archivo', 'detectaste']],
    [['muestrame', 'dime', 'lista', 'enumera'], [' '], ['las plantas', 'las vistas', 'los niveles', 'las plantas del archivo', 'las vistas del plano']]],
  proponer_estructura: [[['que', 'cual'], [' '], ['propones', 'me propones', 'recomiendas', 'me recomiendas', 'sugieres', 'me sugieres', 'aconsejas', 'conviene', 'me conviene', 'corresponde'], ['', ' aqui', ' para la cimentacion', ' para la losa', ' para este modulo', ' para este plano', ' de estructura', ' como cimentacion', ' como sistema estructural']],
    [['que', 'cual'], [' '], ['estructura', 'cimentacion', 'losa', 'sistema', 'sistema estructural', 'tipo de cimentacion', 'tipo de losa'], [' '], ['conviene', 'me conviene', 'recomiendas', 'propones', 'le toca', 'corresponde', 'usarias', 'pondrias', 'va mejor'], ['', ' aqui', ' en este modulo', ' en este caso']],
    [['proponme', 'recomiendame', 'sugiereme', 'dame', 'haz', 'quiero'], [' '], ['una estructura', 'una propuesta', 'una cimentacion', 'tu propuesta', 'una recomendacion', 'un planteamiento estructural', 'un predimensionamiento'], FIN]],
  estado_proyecto: [[['que', 'y que', 'y ahora que'], [' '], ['sigue', 'hago', 'hago ahora', 'falta', 'nos falta', 'mas falta', 'viene', 'toca', 'toca ahora', 'hacemos', 'hacemos ahora', 'paso sigue'], ['', '', ' ahora', ' despues']],
    [['como', 'en que'], [' '], ['va', 'vamos', 'va el proyecto', 'vamos con el proyecto', 'nos quedamos', 'quedamos', 'esta el proyecto', 'estado esta', 'va el avance', 'va la estructura', 'punto estamos']],
    [['dame', 'dime', 'muestrame', 'quiero ver'], [' '], ['el avance', 'el estado', 'el estado del proyecto', 'un resumen', 'el resumen del proyecto', 'lo que llevas', 'como vamos', 'lo que falta', 'lo pendiente']]],
  charla: [[['hola', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches', 'que tal', 'saludos', 'hey', 'hola que tal', 'como estas'], ['', '', ' ingeniero', ' agente', ' amigo', ' como estas']],
    [['gracias', 'muchas gracias', 'ok gracias', 'perfecto', 'excelente', 'genial', 'muy bien', 'listo gracias', 'te pasaste', 'buen trabajo', 'mil gracias', 'bien hecho'], ['', '', ' amigo', ' por todo', ' ingeniero']],
    [['ayuda', 'ayudame', 'necesito ayuda', 'que puedes hacer', 'que sabes hacer', 'que haces', 'para que sirves', 'como te uso', 'como funcionas', 'como se usa esto', 'como empiezo', 'que comandos tienes', 'que te puedo pedir', 'como funciona esto', 'quien eres', 'por donde empiezo'], ['', '', ' por favor', ' aqui']]],
};
// Lo que se parece pero necesita criterio, valores o una edición puntual: a la IA.
const EL = ['la viga', 'la columna', 'la zapata', 'la losa', 'la escalera', 'el muro', 'la placa', 'la columneta', 'el portico', 'la cisterna', 'el tanque elevado', 'la puerta', 'la ventana', 'el eje', 'la vigueta', 'el parapeto'];
const DONDE = ['', ' del eje c', ' de la sala', ' del segundo piso', ' del fondo', ' de la cocina', ' principal', ' del techo', ' de la cochera', ' en la lamina'];
const IA = [
  [['por que', 'explicame por que', 'como', 'cuando', 'para que'], [' '], ['es tan grande', 'salio tan peraltada', 'pusiste', 'usas', 'lleva', 'cambia', 'va', 'calculas', 'elegiste', 'no cumple', 'es distinta'], [' '], EL, DONDE],
  [['agrega', 'mueve', 'pon', 'coloca', 'quita', 'elimina', 'borra', 'alarga', 'gira', 'cambia', 'corrige', 'sube', 'baja', 'dibuja', 'haz', 'revisa', 'calcula', 'verifica', 'pinta', 'quiero'], [' '], EL, DONDE],
  [['agrega', 'pon', 'escribe', 'cambia', 'corrige', 'dibuja', 'quita', 'borra'], [' '], ['una nota', 'una cota', 'el titulo', 'el nombre del cliente', 'el color de los ejes', 'la escala', 'el texto de la nota', 'una flecha', 'un corte', 'el rotulo', 'el tamaño de letra', 'un detalle', 'el sello'], [' '], ['en la lamina', 'en el plano', 'de la lamina', 'al costado', 'sobre el curado', 'en el corte']],
  [['no', 'todavia no', 'aun no', 'espera, no', 'mejor no'], [' '], ['generes', 'dibujes', 'borres', 'hagas', 'elimines', 'cambies', 'toques', 'quites', 'actualices', 'metres'], [' '], ['nada', 'las laminas', 'los planos', 'el metrado', 'la estructura', 'el plano', 'lo que hiciste']],
  [['que pasa si', 'y si', 'se puede', 'es posible', 'seria mejor', 'cuanto cuesta', 'compara', 'cual es la diferencia entre', 'cumple si', 'me conviene mas'], [' '], ['el suelo es arcilloso', 'aumento un piso', 'quito una columna', 'uso acero en vez de concreto', 'pongo platea o zapatas', 'la luz es mayor', 'hay napa freatica', 'uso ladrillo pandereta', 'el muro es portante', 'bajo el peralte', 'cambio la distribucion', 'construir por etapas', 'uso albañileria confinada']],
  [['redacta', 'escribe', 'traduce', 'busca', 'cuentame', 'dime', 'cual es', 'quien es', 'investiga'], [' '], ['un correo al cliente', 'la memoria descriptiva', 'un informe', 'el clima', 'la capital', 'el presidente', 'una historia', 'el precio del acero', 'un contrato', 'la hora', 'la formula de whitney', 'un chiste', 'la norma de sismo', 'el proveedor mas barato']],
  [['el cliente', 'el arquitecto', 'el ingeniero', 'el dueño', 'la municipalidad'], [' '], ['quiere', 'pide', 'dice que', 'observo', 'no quiere', 'pregunta por'], [' '], ['quitar una columna', 'mas altura', 'otra escalera', 'que la viga no se vea', 'un volado mayor', 'cambiar la cochera', 'los planos con otro formato', 'la estructura mas barata', 'el metrado separado por bloques', 'revisar la cimentacion']],
  [EL, DONDE, [' '], ['esta mal', 'se ve muy cargada', 'estorba', 'no coincide', 'debe ir mas arriba', 'choca con la puerta', 'es muy ancha', 'no se entiende', 'va en otro lado', 'no existe', 'esta torcida', 'falta', 'sobra']],
  [['que opinas de', 'que te parece', 'analiza', 'evalua', 'critica'], [' '], ['esta distribucion', 'esta arquitectura', 'la rigidez', 'el riesgo sismico', 'el voladizo', 'mi planteamiento', 'esta solucion', 'la excentricidad', 'la configuracion en planta']],
  [['que', 'cual'], [' '], ['ladrillo', 'cemento', 'aditivo', 'recubrimiento', 'encofrado', 'resistencia', 'marca', 'altura', 'espesor', 'diametro'], [' '], ['uso', 'conviene', 'recomiendas', 'pongo', 'necesito'], [' para '], ['el aligerado', 'la platea', 'las columnas', 'zona de playa', 'los muros', 'el sotano']],
];

let semilla = 7; const azar = () => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return semilla / 2147483648; };
const uno = (l) => l[Math.floor(azar() * l.length)];
const filas = new Map();
// Cada plantilla aporta según su variedad: la forma más común de pedir algo tiene más ejemplos.
const variedad = (p) => Math.log(p.reduce((a, l) => a * new Set(l).size, 1));
const grupoDe = new Map();
const llenar = (clase, plantillas, total) => plantillas.forEach((p, k) => {
  const cuantas = Math.ceil((total * variedad(p)) / plantillas.reduce((a, q) => a + variedad(q), 0));
  for (let i = 0, puestas = 0; i < cuantas * 6 && puestas < cuantas; i++) {
    const t = p.map(uno).join('').replace(/\s+/g, ' ').trim();
    if (!filas.has(t)) { filas.set(t, clase); grupoDe.set(t, `g${k % 3}`); puestas++; }
  }
});
for (const [c, p] of Object.entries(PLANTILLAS)) llenar(c, p, c === 'plano_estructuras' ? 700 : 320);
llenar('ia', IA, 1500);

const cuenta = new Map();
for (const t of filas.keys()) for (const f of new Set(fichas(t))) cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
const mas = (pares) => [...cuenta].filter(([f, n]) => f.includes('_') === pares && n >= (pares ? 15 : 3)).sort((a, b) => b[1] - a[1]).map(([f]) => f);
// Primero todas las palabras; los pares llenan lo que queda (antes desplazaban a «hola» o «hazme»).
const vocabulario = [...mas(false), ...mas(true)].slice(0, 420).sort();
writeFileSync('resources/js/ingenieria/aprendizaje/vocabularioIntencion.js', `// Generado por scripts/agente/frases-entrenamiento.mjs (no editar).\nexport const VOCABULARIO_INTENCION = ${JSON.stringify(vocabulario)};\n`);
mkdirSync(join(PLANOS, 'modelos'), {recursive: true});
const salida = join(PLANOS, 'modelos', 'intencion.csv');
// Grupo de validación: la plantilla entera queda fuera (formas de hablar no vistas). La medida que vale
// es la prueba ciega: frases-prueba.json y frases-prueba-2.json, que nunca se usan para entrenar.
writeFileSync(salida, `grupo,uso,papel,${vocabulario.map((_, i) => `p${i}`).join(',')},x1,x2,x3\n${[...filas].map(([t, c]) => [grupoDe.get(t), 1, c, ...rasgosDeFrase(t, vocabulario)].join(',')).join('\n')}\n`);
console.log(`${filas.size} frases, ${vocabulario.length} palabras → ${salida}`);
