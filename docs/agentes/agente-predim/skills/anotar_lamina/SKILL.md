---
name: anotar_lamina
description: AGREGA a las láminas del agente lo que pide el ingeniero: una COTA entre dos ejes paralelos ('acota entre A y C en el plano de cimentación') o de lo seleccionado ('acota esto'), una NOTA o texto ('pon la nota «ver detalle 1» junto a B/2'), una LLAMADA con flecha a un cruce o a lo seleccionado ('señala la zapata de A/1 con «Z-1 ver cuadro»') o una LÍNEA entre dos cruces. Busca un hueco libre (no pisa cotas, textos ni burbujas), usa la capa y la letra de las cotas de ese plano, y queda guardado: al rehacer las láminas vuelve a su sitio. accion 'listar' muestra las anotaciones y 'quitar' borra las indicadas. Para mover, borrar o reescribir lo que ya está dibujado usa editar_laminas.
---

# anotar_lamina

AGREGA a las láminas del agente lo que pide el ingeniero: una COTA entre dos ejes paralelos ('acota entre A y C en el plano de cimentación') o de lo seleccionado ('acota esto'), una NOTA o texto ('pon la nota «ver detalle 1» junto a B/2'), una LLAMADA con flecha a un cruce o a lo seleccionado ('señala la zapata de A/1 con «Z-1 ver cuadro»') o una LÍNEA entre dos cruces. Busca un hueco libre (no pisa cotas, textos ni burbujas), usa la capa y la letra de las cotas de ese plano, y queda guardado: al rehacer las láminas vuelve a su sitio. accion 'listar' muestra las anotaciones y 'quitar' borra las indicadas. Para mover, borrar o reescribir lo que ya está dibujado usa editar_laminas.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (agregar, listar, quitar) | agregar (por defecto), listar o quitar |
| `tipo` | string (cota, texto, llamada, linea) | Qué agregar |
| `plano` | string | Parte del título del plano donde va (ej. 'cimentación', 'aligerado', 'cimiento corrido'). Con seleccion no hace falta. |
| `ejes` | array | cota: los dos ejes paralelos (['A','C'] o ['1','4']) |
| `cruces` | array | texto o llamada: un cruce ('B/2'); linea: dos cruces |
| `seleccion` | boolean | true: sobre lo que el ingeniero tiene seleccionado en el dibujo |
| `direccion` | string (horizontal, vertical) | cota de lo seleccionado: qué medida |
| `lado` | string (abajo, arriba, izquierda, derecha) | Dónde va la cota respecto a lo medido |
| `texto` | string | texto o llamada: lo que dice |
| `etiqueta` | string | cota: texto en lugar de la medida (ej. 'VAR.') |
| `numeros` | array | quitar: los números de la lista (vacío = todas) |


