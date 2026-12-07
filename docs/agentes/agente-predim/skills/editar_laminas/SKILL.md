---
name: editar_laminas
description: Cambia DIRECTAMENTE lo ya dibujado en las láminas del agente, sin rehacerlas: borrar, mover, copiar (también en serie), girar, escalar, reescribir un texto, cambiar su tamaño, su capa o su color. Elige los elementos por el texto que llevan ('V(0.30x0.60)', 'Z3', 'CORTE 2-2'), por el plano donde están ('cimentación', 'pórtico eje B', 'cuadro de columnas') y/o por lo que el ingeniero seleccionó en el dibujo (seleccion: true para 'esto', 'lo seleccionado', 'lo que marqué'). Úsalo para 'borra ese rótulo', 'mueve el cuadro 2 m a la derecha', 'copia esto 3 veces cada 0.50 m hacia arriba', 'gira el texto 90°', 'agranda el detalle al doble', 'cambia el texto X por Y', 'agranda las letras', 'ponlo en rojo', 'pásalo a la capa E-TEXTO'. Para AGREGAR cotas, notas, llamadas o líneas usa anotar_lamina. Para cambiar la estructura (cimentación, losa, espesores, Hz, Df) usa corregir_estructura o datos_proyecto, que redibujan.
---

# editar_laminas

Cambia DIRECTAMENTE lo ya dibujado en las láminas del agente, sin rehacerlas: borrar, mover, copiar (también en serie), girar, escalar, reescribir un texto, cambiar su tamaño, su capa o su color. Elige los elementos por el texto que llevan ('V(0.30x0.60)', 'Z3', 'CORTE 2-2'), por el plano donde están ('cimentación', 'pórtico eje B', 'cuadro de columnas') y/o por lo que el ingeniero seleccionó en el dibujo (seleccion: true para 'esto', 'lo seleccionado', 'lo que marqué'). Úsalo para 'borra ese rótulo', 'mueve el cuadro 2 m a la derecha', 'copia esto 3 veces cada 0.50 m hacia arriba', 'gira el texto 90°', 'agranda el detalle al doble', 'cambia el texto X por Y', 'agranda las letras', 'ponlo en rojo', 'pásalo a la capa E-TEXTO'. Para AGREGAR cotas, notas, llamadas o líneas usa anotar_lamina. Para cambiar la estructura (cimentación, losa, espesores, Hz, Df) usa corregir_estructura o datos_proyecto, que redibujan.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (borrar, mover, copiar, girar, escalar, reescribir, tamano_texto, capa, color) | Qué hacer |
| `seleccion` | boolean | true: actuar sobre lo que el ingeniero tiene seleccionado en el dibujo |
| `texto` | string | Texto (o parte) que llevan los rótulos a cambiar |
| `exacto` | boolean | true: el texto debe coincidir completo |
| `plano` | string | Parte del título del plano o detalle donde está (ej. 'cimentación', 'losa aligerada techo', 'pórtico eje B') |
| `dx` | number | mover o copiar: metros a la derecha (+) o a la izquierda (−) |
| `dy` | number | mover o copiar: metros hacia arriba (+) o hacia abajo (−) |
| `veces` | integer | copiar: cuántas copias en serie (cada una dx, dy más allá); por defecto 1 |
| `grados` | number | girar: grados, antihorario (+) u horario (−), alrededor del centro de lo elegido |
| `capa` | string | capa: nombre de la capa destino (se crea si no existe) |
| `color` | string | color: rojo, amarillo, verde, cian, azul, magenta, blanco, gris, naranja, 'por capa' o un número ACI 1–255 |
| `nuevo_texto` | string | reescribir: el texto nuevo |
| `factor` | number | tamano_texto o escalar: 1.25 agranda 25 %, 0.8 achica 20 %, 2 al doble |


