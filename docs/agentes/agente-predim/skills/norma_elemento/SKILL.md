---
name: norma_elemento
description: Dice qué exige la norma para un elemento estructural (columna, viga, losa aligerada, losa maciza, zapata o platea, muro o placa, materiales y combinaciones) en la E.060 del Perú, el ACI 318 y el Eurocódigo 2, con el artículo leído en el texto de cada reglamento, y los compara. Si ya hay láminas, comprueba las medidas dibujadas. Úsala cuando pregunten qué pide una norma, por ACI o Eurocódigo, o por diferencias entre reglamentos; no cites artículos de memoria.
---

# norma_elemento

Dice qué exige la norma para un elemento estructural (columna, viga, losa aligerada, losa maciza, zapata o platea, muro o placa, materiales y combinaciones) en la E.060 del Perú, el ACI 318 y el Eurocódigo 2, con el artículo leído en el texto de cada reglamento, y los compara. Si ya hay láminas, comprueba las medidas dibujadas. Úsala cuando pregunten qué pide una norma, por ACI o Eurocódigo, o por diferencias entre reglamentos; no cites artículos de memoria.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `elemento` | string (columna, viga, losaAligerada, losaMaciza, zapata, muro, general) | Elemento estructural |
| `norma` | string (E.060, ACI 318, EC2, todas) | Reglamento; 'todas' compara los tres |
| `texto` | string | La pregunta tal como la hizo el usuario (si no se sabe el elemento o la norma) |


