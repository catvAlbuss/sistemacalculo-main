---
name: verificar_albanileria
description: Verifica la planta como ALBAÑILERÍA CONFINADA según la E.070 (densidad mínima de muros 19.2b, espesor mínimo 19.1a, separación de columnas de confinamiento 20.1b, control de fisuración 26.2 y resistencia al corte del edificio 26.4) con el sismo de la E.030 (Z, U, S de los datos del proyecto). Marca cada muro en el dibujo y dice qué falta. Úsalo para 'verifica los muros', 'densidad de muros', 'cumple la E.070', 'revisa la albañilería'. unidad: artesanal, industrial (por defecto) o rejilla.
---

# verificar_albanileria

Verifica la planta como ALBAÑILERÍA CONFINADA según la E.070 (densidad mínima de muros 19.2b, espesor mínimo 19.1a, separación de columnas de confinamiento 20.1b, control de fisuración 26.2 y resistencia al corte del edificio 26.4) con el sismo de la E.030 (Z, U, S de los datos del proyecto). Marca cada muro en el dibujo y dice qué falta. Úsalo para 'verifica los muros', 'densidad de muros', 'cumple la E.070', 'revisa la albañilería'. unidad: artesanal, industrial (por defecto) o rejilla.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `unidad` | string (artesanal, industrial, rejilla) | Ladrillo de arcilla (E.070 Tabla 9); por defecto King Kong industrial |
| `niveles` | integer | Número de pisos, si el ingeniero lo dijo |
| `aplicar` | boolean | true: llevar el diseño de columnetas y soleras al cuadro de columnetas y al metrado y rehacer las láminas ('aplica el diseño de muros'); false: volver al criterio del despacho |


