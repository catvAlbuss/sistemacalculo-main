---
name: cambiar_elemento
description: Cambia la MEDIDA de un elemento puntual de la estructura y redibuja: una viga de un eje (o un tramo: entre A y C; o solo la del techo), una columna o placa (por cruce 'B/3' o por tipo 'C1'), una zapata (por cruce o tipo 'Z2') o las vigas de cimentación. Lo rediseña, actualiza planta, pórtico, cuadros, metrado y modelo, y dice si cumple. Úsalo para 'la viga del eje B es de 30x60', 'la columna B/3 de 40x50', 'agranda la zapata A/1 a 1.80x1.80', 'alarga la placa PL1 a 1.50x1.50'. accion 'quitar' vuelve a lo que propone el agente; 'listar' muestra los cambios hechos.
---

# cambiar_elemento

Cambia la MEDIDA de un elemento puntual de la estructura y redibuja: una viga de un eje (o un tramo: entre A y C; o solo la del techo), una columna o placa (por cruce 'B/3' o por tipo 'C1'), una zapata (por cruce o tipo 'Z2') o las vigas de cimentación. Lo rediseña, actualiza planta, pórtico, cuadros, metrado y modelo, y dice si cumple. Úsalo para 'la viga del eje B es de 30x60', 'la columna B/3 de 40x50', 'agranda la zapata A/1 a 1.80x1.80', 'alarga la placa PL1 a 1.50x1.50'. accion 'quitar' vuelve a lo que propone el agente; 'listar' muestra los cambios hechos.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `accion` | string (cambiar, quitar, listar) | Por defecto, cambiar |
| `elemento` | string (viga, columna, zapata, viga_cimentacion) | Las placas son columna |
| `seccion` | string | Medida nueva como la dijo el ingeniero: '30x60' (cm) o '0.30x0.60' (m). Viga: ancho x peralte. Columna, placa y zapata: en X x en Y de la planta |
| `eje` | string | viga: el eje donde está |
| `entre` | array | viga: los dos ejes que la limitan, si es solo un tramo |
| `planta` | string (techo, entrepiso) | viga: solo si el ingeniero dijo en qué planta |
| `cruces` | array | columna o zapata: cruces de ejes ('B/3') |
| `tipo` | string | columna o zapata: tipo como en la lámina (C1, PL2, Z3), si no dijo el cruce |


