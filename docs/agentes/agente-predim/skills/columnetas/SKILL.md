---
name: columnetas
description: Agrega columnetas (elementos de confinamiento de los muros) que la arquitectura no trae, y las dibuja en las láminas. accion=agregar: donde el ingeniero marcó en el dibujo (seleccion: true para 'aquí', 'lo seleccionado') o en un eje entre dos ejes ('en el eje 2 entre A y B', con distancia opcional desde el primero). accion=proponer: el agente marca en rojo, numeradas, las que faltarían en encuentros y extremos de muros; accion=confirmar las agrega (todas o las de 'numeros'). accion=quitar quita agregadas (por numero, o todas) y accion=listar las muestra. Medida: la que diga el ingeniero ('15x25'); si no, la más usada en el plano.
---

# columnetas

Agrega columnetas (elementos de confinamiento de los muros) que la arquitectura no trae, y las dibuja en las láminas. accion=agregar: donde el ingeniero marcó en el dibujo (seleccion: true para 'aquí', 'lo seleccionado') o en un eje entre dos ejes ('en el eje 2 entre A y B', con distancia opcional desde el primero). accion=proponer: el agente marca en rojo, numeradas, las que faltarían en encuentros y extremos de muros; accion=confirmar las agrega (todas o las de 'numeros'). accion=quitar quita agregadas (por numero, o todas) y accion=listar las muestra. Medida: la que diga el ingeniero ('15x25'); si no, la más usada en el plano.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (agregar, proponer, confirmar, quitar, listar) |  |
| `seleccion` | boolean | agregar: en lo que el ingeniero seleccionó en el dibujo |
| `eje` | string | agregar: eje donde va (ej. '2') |
| `entre` | array | agregar: los dos ejes que limitan el tramo (ej. ['A','B']) |
| `distancia` | number | agregar: metros desde el primer eje de 'entre' (por defecto, al medio) |
| `seccion` | string | Medida, ej. '15x25' (cm) o '0.15x0.25' (m) |
| `numeros` | array | confirmar o quitar: números de la lista |


