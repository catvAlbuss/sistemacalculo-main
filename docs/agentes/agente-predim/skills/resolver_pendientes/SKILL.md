---
name: resolver_pendientes
description: Soluciona las advertencias y errores del estado de uso de las láminas («soluciona las advertencias», «arregla lo que no cumple», «resuelve los pendientes»): aplica lo que la norma resuelve de una sola forma (peralte de vigas, columnetas en muros largos, textos encimados), redibuja, vuelve a verificar y dice qué quedó resuelto; pregunta lo que tiene dos soluciones y pide los datos que faltan. No digas que algo está resuelto si esta herramienta no lo dice.
---

# resolver_pendientes

Soluciona las advertencias y errores del estado de uso de las láminas («soluciona las advertencias», «arregla lo que no cumple», «resuelve los pendientes»): aplica lo que la norma resuelve de una sola forma (peralte de vigas, columnetas en muros largos, textos encimados), redibuja, vuelve a verificar y dice qué quedó resuelto; pregunta lo que tiene dos soluciones y pide los datos que faltan. No digas que algo está resuelto si esta herramienta no lo dice.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (resolver, ver, aplicar, deshacer) | resolver (por defecto); ver: solo lista qué haría; aplicar: el camino que eligió el ingeniero; deshacer: vuelve a antes |
| `elemento` | string | aplicar: la advertencia, tal como sale en el estado de uso |
| `con` | string (acero, seccion) | aplicar: más acero o más sección en las columnas |


