---
name: corregir_estructura
description: Anota una corrección del ingeniero a una decisión de la estructura propuesta (cimentación, tipo o espesor de losa, losa en el último nivel, f'c, estribos, Hz, Df, acero de la cimentación, espesor de los muros de tabiquería…) y rehace las láminas. El agente la aprende para este plano y los parecidos. Úsalo cuando el ingeniero diga que algo de la propuesta o de las láminas es distinto (ej. 'la losa es maciza', 'usa zapatas', 'el aligerado es de 20'). Diámetro o separación del acero (fierro, varilla) de la platea o las zapatas ('cambia el acero a 5/8', 'Ø1/2 @0.20'): decision=aceroCimentacion con el valor tal cual (no para vigas de cimentación, columnas ni losas: su armado sale del diseño). mallaCimentacion es SOLO si se dibuja la malla completa o solo bastones (sí/no), nunca un diámetro. Espesor de los muros de tabiquería o albañilería ('muros de 13 cm', 'de soga', 'de cabeza'): decision=espesorMuro. Agregar columnetas NO es una corrección: usa la herramienta columnetas.
---

# corregir_estructura

Anota una corrección del ingeniero a una decisión de la estructura propuesta (cimentación, tipo o espesor de losa, losa en el último nivel, f'c, estribos, Hz, Df, acero de la cimentación, espesor de los muros de tabiquería…) y rehace las láminas. El agente la aprende para este plano y los parecidos. Úsalo cuando el ingeniero diga que algo de la propuesta o de las láminas es distinto (ej. 'la losa es maciza', 'usa zapatas', 'el aligerado es de 20'). Diámetro o separación del acero (fierro, varilla) de la platea o las zapatas ('cambia el acero a 5/8', 'Ø1/2 @0.20'): decision=aceroCimentacion con el valor tal cual (no para vigas de cimentación, columnas ni losas: su armado sale del diseño). mallaCimentacion es SOLO si se dibuja la malla completa o solo bastones (sí/no), nunca un diámetro. Espesor de los muros de tabiquería o albañilería ('muros de 13 cm', 'de soga', 'de cabeza'): decision=espesorMuro. Agregar columnetas NO es una corrección: usa la herramienta columnetas.


## Parámetros

| Parámetro | Tipo | Descripción |
|---|---|---|
| `decision` | string (cimentacion, cimientoCorrido, hz, df, losa, espesorLosa, losaDeTecho, techoDosAguas, mallaCimentacion, aceroCimentacion, espesorMuro, fcColumnas, fcColumnetas, estribos, columnasComoArquitectura) | Qué decisión corrige |
| `valor` | string | El valor correcto, como lo dijo el ingeniero (ej. 'maciza', '0.20', 'zapatas', 'no') |
| `motivo` | string | Opcional: el motivo, solo si el ingeniero lo dijo |


