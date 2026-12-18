# 27 autovías de España: dónde compensa bajar la consigna

Fecha: 2026-12-18 · 54 vías-sentido, 15.693 km · Perfiles del importador de carreteras (geometría OSM/Overture, cota MDT25 del IGN, límites OSM, PK provisional; fuera de Git) · Vehículo: híbrido compacto genérico **sin calibrar** · Tramos adaptativos por rasante (celdas de 50 m), banda `[90, 120]` km/h, regeneración sin abono, modelo con codo de alta carga (hipótesis; ver `auditoria-metodologia.md`), nunca por encima del límite · Reproducible con `scripts/batch-analysis.ts --adaptive --min 90 --vehicles generic-compact-hev` y `scripts/national-ranking.ts`.

## Conclusiones

1. **El patrón de las radiales se confirma en toda la red.** Repartir la velocidad por el terreno sin perder tiempo ahorra entre 0 y 0,7 %. Aceptar un 2 % más de tiempo ahorra **2,6–4,2 %**; un 5 %, **6,5–8,9 %**.
2. **Las vías con más bajadas fuertes son las que más premian aflojar**: A-67 hacia Santander, A-8, A-1, A-7, A-44 y A-52 rondan el 4 % con +2 % de tiempo. Las llanas (A-62, A-43, A-5, A-49, A-50) se quedan en 2,6–2,8 %.
3. **El sentido importa tanto como la vía**: a 120 fijo, el consumo va de 5,4 a 6,7 L/100 km. La A-67 cuesta 5,5 L/100 km bajando hacia la costa y 6,6 L/100 km subiendo hacia la meseta.
4. **Cada hora extra al volante ahorra entre 17 y 21 € en combustible con este híbrido**, sea cual sea la vía. Si tu hora vale menos, compensa bajar; si vale más, mantén 120.
5. **Frenada forzada del crucero** (bajadas más pronunciadas que ≈ −3,9 % a 120): la A-52 hacia Vigo (45 km), la A-8 en sentido Galicia → País Vasco (39 km) y la A-6 hacia A Coruña (35 km) son las que más tienen. Es donde un crucero predictivo o un aviso de "deja caer la velocidad antes de la cima" tiene más sentido.

> **Actualización tras la auditoría (2026-12-18).** Con el algoritmo nuevo, aceptar un 2 % más de tiempo ahorra 2,7–8,0 % y un 5 %, 6,6–12,7 % con el híbrido genérico; a igual tiempo, 0–3,4 %. Estas cifras dependen de la hipótesis de pérdida de rendimiento a alta carga, que la primera pasada real del Kia no confirma (ver `auditoria-metodologia.md`). Con el modelo ajustado a esa pasada, el ahorro en la A-6 es mucho menor (≈ 2 % con un 5 % más de tiempo). Las conclusiones de arriba corresponden a la versión anterior.

## Ranking por ahorro con +2 % de tiempo (algoritmo nuevo)

| Vía | Sentido | km | Desnivel m/km | Frenada forzada km | Fijo 120 (L/100 km) | Mismo tiempo | +2 % tiempo | +5 % tiempo | €/h a +2 % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A-11 | creciente | 100 | 12,6 | 8,2 | 7,08 | 2,0 % | 8,0 % | 12,2 % | 53 |
| A-8 | decreciente | 256 | 12,1 | 29,0 | 6,13 | 3,0 % | 7,5 % | 12,7 % | 39 |
| A-67 | creciente | 205 | 7,8 | 20,7 | 5,82 | 3,4 % | 7,3 % | 11,8 % | 38 |
| A-8 | creciente | 487 | 11,4 | 51,6 | 6,13 | 3,0 % | 7,3 % | 12,2 % | 39 |
| A-44 | creciente | 182 | 12,3 | 17,6 | 6,39 | 1,9 % | 6,8 % | 11,3 % | 39 |
| A-44 | decreciente | 182 | 11,8 | 17,8 | 6,35 | 1,4 % | 6,5 % | 11,0 % | 38 |
| A-7 | decreciente | 440 | 9,9 | 31,6 | 6,10 | 2,6 % | 6,5 % | 11,0 % | 35 |
| A-7 | creciente | 441 | 10,5 | 31,4 | 6,25 | 2,5 % | 6,4 % | 10,7 % | 36 |
| A-92 | decreciente | 392 | 10,1 | 31,3 | 6,28 | 1,7 % | 6,2 % | 10,6 % | 35 |
| A-92 | creciente | 392 | 9,8 | 30,4 | 6,18 | 1,8 % | 6,2 % | 10,6 % | 34 |
| A-1 | decreciente | 244 | 11,3 | 26,1 | 6,13 | 0,8 % | 6,1 % | 10,6 % | 33 |
| A-67 | decreciente | 204 | 11,1 | 8,7 | 6,86 | 2,2 % | 6,0 % | 10,1 % | 37 |
| A-52 | decreciente | 306 | 11,5 | 47,4 | 6,17 | 0,9 % | 5,9 % | 10,5 % | 34 |
| A-45 | creciente | 145 | 11,1 | 11,6 | 6,04 | 1,2 % | 5,8 % | 10,4 % | 31 |
| AP-9 | decreciente | 175 | 11,5 | 15,2 | 6,44 | 1,7 % | 5,6 % | 10,5 % | 33 |
| A-6 | creciente | 589 | 8,7 | 42,4 | 6,20 | 1,1 % | 5,5 % | 9,9 % | 32 |
| AP-9 | creciente | 176 | 11,6 | 14,5 | 6,48 | 2,1 % | 5,5 % | 10,3 % | 33 |
| A-2 | creciente | 325 | 8,1 | 26,4 | 6,07 | 0,9 % | 5,4 % | 9,6 % | 30 |
| A-40 | creciente | 130 | 7,2 | 3,5 | 6,55 | 3,2 % | 5,4 % | 9,4 % | 32 |
| A-6 | decreciente | 589 | 9,7 | 37,6 | 6,49 | 0,9 % | 5,3 % | 9,2 % | 31 |
| A-52 | creciente | 307 | 13,9 | 33,1 | 6,94 | 0,7 % | 5,2 % | 10,0 % | 34 |
| A-3 | creciente | 347 | 8,1 | 19,9 | 5,93 | 0,9 % | 5,2 % | 9,5 % | 28 |
| A-2 | decreciente | 326 | 9,4 | 19,3 | 6,48 | 0,7 % | 5,1 % | 9,1 % | 30 |
| A-23 | creciente | 395 | 7,8 | 22,2 | 6,01 | 1,3 % | 5,1 % | 9,6 % | 29 |
| A-30 | creciente | 192 | 10,3 | 9,1 | 6,71 | 0,8 % | 5,0 % | 8,8 % | 30 |
| A-4 | creciente | 517 | 6,2 | 18,6 | 5,96 | 1,0 % | 4,8 % | 9,1 % | 28 |
| A-45 | decreciente | 145 | 11,9 | 9,6 | 6,26 | 0,5 % | 4,8 % | 8,9 % | 27 |
| A-23 | decreciente | 391 | 9,3 | 15,7 | 6,53 | 1,5 % | 4,7 % | 8,7 % | 30 |
| A-30 | decreciente | 192 | 6,7 | 10,1 | 5,47 | 0,4 % | 4,7 % | 9,3 % | 26 |
| A-4 | decreciente | 517 | 7,2 | 19,8 | 6,28 | 1,1 % | 4,7 % | 8,9 % | 28 |
| A-22 | decreciente | 107 | 7,3 | 3,6 | 5,90 | 0,6 % | 4,6 % | 9,2 % | 26 |
| A-49 | decreciente | 133 | 6,0 | 2,5 | 6,24 | 1,6 % | 4,4 % | 8,7 % | 27 |
| A-3 | decreciente | 347 | 9,8 | 13,8 | 6,43 | 0,6 % | 4,4 % | 8,3 % | 27 |
| A-22 | creciente | 107 | 9,8 | 3,5 | 6,68 | 0,9 % | 4,3 % | 8,4 % | 29 |
| AP-68 | creciente | 291 | 6,6 | 5,7 | 6,39 | 1,1 % | 4,2 % | 8,3 % | 25 |
| A-66 | decreciente | 581 | 6,9 | 23,0 | 6,04 | 0,9 % | 4,1 % | 8,2 % | 24 |
| A-31 | decreciente | 240 | 4,6 | 7,8 | 5,70 | 0,7 % | 4,1 % | 8,2 % | 23 |
| A-49 | creciente | 133 | 5,8 | 1,7 | 6,26 | 1,6 % | 4,1 % | 8,3 % | 25 |
| A-66 | creciente | 581 | 8,1 | 11,9 | 6,43 | 0,8 % | 4,0 % | 8,1 % | 25 |
| AP-68 | decreciente | 291 | 6,0 | 7,2 | 6,19 | 1,1 % | 3,9 % | 8,0 % | 23 |
| A-31 | creciente | 240 | 8,1 | 3,0 | 6,81 | 1,1 % | 3,8 % | 7,5 % | 26 |
| A-50 | decreciente | 100 | 4,5 | 3,5 | 5,72 | 0,3 % | 3,7 % | 7,9 % | 20 |
| AP-7 | decreciente | 470 | 5,5 | 5,0 | 5,94 | 0,2 % | 3,6 % | 7,8 % | 20 |
| A-5 | creciente | 375 | 5,7 | 5,9 | 6,06 | 0,2 % | 3,4 % | 7,9 % | 22 |
| A-62 | creciente | 349 | 4,5 | 2,5 | 6,14 | 0,3 % | 3,4 % | 7,5 % | 20 |
| A-50 | creciente | 100 | 7,5 | 0,5 | 6,76 | 0,4 % | 3,4 % | 7,5 % | 23 |
| A-5 | decreciente | 402 | 7,1 | 9,6 | 6,37 | 0,2 % | 3,4 % | 7,3 % | 23 |
| A-62 | decreciente | 349 | 4,7 | 1,4 | 6,25 | 0,3 % | 3,4 % | 7,4 % | 20 |
| AP-7 | creciente | 471 | 6,0 | 2,8 | 6,20 | 0,1 % | 3,1 % | 7,4 % | 19 |
| A-43 | creciente | 174 | 1,8 | 0,3 | 5,97 | 0,0 % | 3,1 % | 7,2 % | 18 |
| A-43 | decreciente | 174 | 3,2 | 0,1 | 6,43 | 0,0 % | 2,7 % | 6,6 % | 19 |
