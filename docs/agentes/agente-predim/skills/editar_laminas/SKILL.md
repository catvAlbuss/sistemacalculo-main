---
name: editar_laminas
description: Cambia DIRECTAMENTE lo ya dibujado en las láminas del agente, sin rehacerlas: borrar, mover, reescribir un texto o cambiar su tamaño. Elige los elementos por el texto que llevan ('V(0.30x0.60)', 'Z3', 'CORTE 2-2'), por el plano donde están ('cimentación', 'pórtico eje B', 'cuadro de columnas') y/o por lo que el ingeniero seleccionó en el dibujo (seleccion: true para 'esto', 'lo seleccionado', 'lo que marqué'). Úsalo para 'borra ese rótulo', 'mueve el cuadro 2 m a la derecha', 'cambia el texto X por Y', 'agranda las letras'. Para cambiar la estructura (cimentación, losa, espesores, Hz, Df) usa corregir_estructura o datos_proyecto, que redibujan.
---

# editar_laminas

Cambia DIRECTAMENTE lo ya dibujado en las láminas del agente, sin rehacerlas: borrar, mover, reescribir un texto o cambiar su tamaño. Elige los elementos por el texto que llevan ('V(0.30x0.60)', 'Z3', 'CORTE 2-2'), por el plano donde están ('cimentación', 'pórtico eje B', 'cuadro de columnas') y/o por lo que el ingeniero seleccionó en el dibujo (seleccion: true para 'esto', 'lo seleccionado', 'lo que marqué'). Úsalo para 'borra ese rótulo', 'mueve el cuadro 2 m a la derecha', 'cambia el texto X por Y', 'agranda las letras'. Para cambiar la estructura (cimentación, losa, espesores, Hz, Df) usa corregir_estructura o datos_proyecto, que redibujan.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (borrar, mover, reescribir, tamano_texto) | Qué hacer |
| `seleccion` | boolean | true: actuar sobre lo que el ingeniero tiene seleccionado en el dibujo |
| `texto` | string | Texto (o parte) que llevan los rótulos a cambiar |
| `exacto` | boolean | true: el texto debe coincidir completo |
| `plano` | string | Parte del título del plano o detalle donde está (ej. 'cimentación', 'losa aligerada techo', 'pórtico eje B') |
| `dx` | number | mover: metros a la derecha (+) o a la izquierda (−) |
| `dy` | number | mover: metros hacia arriba (+) o hacia abajo (−) |
| `nuevo_texto` | string | reescribir: el texto nuevo |
| `factor` | number | tamano_texto: 1.25 agranda 25 %, 0.8 achica 20 % |


