---
name: calcular
description: Cálculo exacto: NUNCA saques cuentas de memoria, usa esto. No cambia el dibujo. tipo: operacion (expresion), viga (b,h,mu[,mu_superior,vu]), capacidad_viga (b,h,n,barra), anclaje (barra: desarrollo, gancho, traslape), losa_maciza (luz,largo,h,cm,cv), vigueta (luz,h,cm,cv). m, t, t·m; cargas t/m².
---

# calcular

Cálculo exacto: NUNCA saques cuentas de memoria, usa esto. No cambia el dibujo. tipo: operacion (expresion), viga (b,h,mu[,mu_superior,vu]), capacidad_viga (b,h,n,barra), anclaje (barra: desarrollo, gancho, traslape), losa_maciza (luz,largo,h,cm,cv), vigueta (luz,h,cm,cv). m, t, t·m; cargas t/m².


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `tipo` | string (operacion, viga, capacidad_viga, anclaje, losa_maciza, vigueta) |  |
| `expresion` | string | ej. '1.4*0.45+1.7*0.2' |
| `b` | number |  |
| `h` | number |  |
| `mu` | number | momento último que tracciona abajo |
| `mu_superior` | number |  |
| `vu` | number |  |
| `n` | integer |  |
| `barra` | string |  |
| `luz` | number |  |
| `largo` | number |  |
| `cm` | number |  |
| `cv` | number |  |
| `fc` | number |  |
| `fy` | number |  |


