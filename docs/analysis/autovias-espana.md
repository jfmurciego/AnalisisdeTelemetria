# 27 autovías de España: dónde compensa bajar la consigna

Fecha: 2026-12-18 · 54 vías-sentido, 15.693 km · Perfiles del importador de carreteras (geometría OSM/Overture, cota MDT25 del IGN, límites OSM, PK provisional; fuera de Git) · Vehículo: híbrido compacto genérico **sin calibrar** · Tramos de 500 m, banda `[112, 120]` km/h, nunca por encima del límite · Reproducible con `scripts/batch-analysis.ts --vehicles generic-compact-hev` y `scripts/national-ranking.ts`.

## Conclusiones

1. **El patrón de las radiales se confirma en toda la red.** Repartir la velocidad por el terreno sin perder tiempo ahorra entre 0 y 0,7 %. Aceptar un 2 % más de tiempo ahorra **2,6–4,2 %**; un 5 %, **6,5–8,9 %**.
2. **Las vías con más bajadas fuertes son las que más premian aflojar**: A-67 hacia Santander, A-8, A-1, A-7, A-44 y A-52 rondan el 4 % con +2 % de tiempo. Las llanas (A-62, A-43, A-5, A-49, A-50) se quedan en 2,6–2,8 %.
3. **El sentido importa tanto como la vía**: a 120 fijo, el consumo va de 5,4 a 6,7 L/100 km. La A-67 cuesta 5,5 L/100 km bajando hacia la costa y 6,6 L/100 km subiendo hacia la meseta.
4. **Cada hora extra al volante ahorra entre 17 y 21 € en combustible con este híbrido**, sea cual sea la vía. Si tu hora vale menos, compensa bajar; si vale más, mantén 120.
5. **Frenada forzada del crucero** (bajadas más pronunciadas que ≈ −3,9 % a 120): la A-52 hacia Vigo (45 km), la A-8 en sentido Galicia → País Vasco (39 km) y la A-6 hacia A Coruña (35 km) son las que más tienen. Es donde un crucero predictivo o un aviso de "deja caer la velocidad antes de la cima" tiene más sentido.

## Ranking por ahorro con +2 % de tiempo

| Vía | Sentido | km | Desnivel m/km | Frenada forzada km | Fijo 120 (L/100 km) | Mismo tiempo | +2 % tiempo | +5 % tiempo | €/h a +2 % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A-67 | creciente | 205 | 6,5 | 17,0 | 5,51 | 0,2 % | 4,2 % | 8,9 % | 20 |
| A-8 | decreciente | 256 | 10,3 | 20,5 | 5,75 | 0,3 % | 4,1 % | 8,5 % | 21 |
| A-1 | decreciente | 244 | 10,3 | 21,0 | 5,93 | 0,1 % | 3,9 % | 8,2 % | 21 |
| A-8 | creciente | 487 | 9,9 | 39,0 | 5,78 | 0,2 % | 3,9 % | 8,5 % | 21 |
| A-30 | decreciente | 192 | 5,9 | 6,5 | 5,38 | 0,0 % | 3,7 % | 8,4 % | 19 |
| A-7 | decreciente | 440 | 8,8 | 22,5 | 5,85 | 0,3 % | 3,7 % | 8,3 % | 20 |
| A-7 | creciente | 441 | 9,4 | 23,0 | 6,00 | 0,2 % | 3,7 % | 8,0 % | 20 |
| A-44 | creciente | 182 | 11,0 | 12,0 | 6,06 | 0,1 % | 3,7 % | 8,0 % | 21 |
| A-52 | decreciente | 306 | 10,6 | 44,7 | 5,95 | 0,1 % | 3,6 % | 7,9 % | 20 |
| A-92 | creciente | 392 | 9,0 | 26,5 | 5,95 | 0,1 % | 3,6 % | 8,1 % | 20 |
| A-1 | creciente | 245 | 11,0 | 16,5 | 6,10 | 0,1 % | 3,6 % | 7,9 % | 20 |
| A-92 | decreciente | 392 | 9,3 | 26,0 | 6,03 | 0,0 % | 3,5 % | 7,8 % | 19 |
| A-23 | creciente | 395 | 7,2 | 16,5 | 5,84 | 0,2 % | 3,5 % | 7,5 % | 19 |
| A-31 | decreciente | 240 | 4,0 | 4,5 | 5,63 | 0,2 % | 3,5 % | 7,9 % | 18 |
| A-11 | decreciente | 63 | 5,0 | 3,0 | 5,53 | 0,3 % | 3,5 % | 7,9 % | 20 |
| A-6 | creciente | 589 | 7,8 | 35,0 | 6,02 | 0,2 % | 3,5 % | 7,7 % | 19 |
| A-2 | creciente | 325 | 7,1 | 22,5 | 5,91 | 0,1 % | 3,5 % | 7,9 % | 20 |
| A-44 | decreciente | 182 | 10,5 | 14,0 | 6,07 | 0,1 % | 3,4 % | 7,6 % | 19 |
| A-11 | creciente | 100 | 8,8 | 3,5 | 6,69 | 0,3 % | 3,4 % | 7,3 % | 21 |
| A-45 | decreciente | 145 | 11,3 | 8,5 | 6,14 | 0,0 % | 3,4 % | 7,6 % | 19 |
| A-3 | creciente | 347 | 7,3 | 16,5 | 5,80 | 0,0 % | 3,4 % | 7,8 % | 19 |
| A-4 | creciente | 517 | 5,4 | 12,5 | 5,83 | 0,0 % | 3,4 % | 7,6 % | 19 |
| A-40 | decreciente | 79 | 6,2 | 2,0 | 5,69 | 0,2 % | 3,3 % | 7,8 % | 18 |
| A-2 | decreciente | 326 | 8,7 | 15,5 | 6,31 | 0,0 % | 3,3 % | 7,2 % | 19 |
| AP-9 | decreciente | 175 | 10,3 | 13,0 | 6,19 | 0,4 % | 3,3 % | 7,8 % | 20 |
| AP-7 | decreciente | 470 | 5,0 | 3,0 | 5,90 | 0,0 % | 3,3 % | 7,5 % | 17 |
| A-45 | creciente | 145 | 10,6 | 8,5 | 5,83 | 0,0 % | 3,3 % | 8,0 % | 19 |
| A-40 | creciente | 130 | 6,3 | 3,0 | 6,31 | 0,4 % | 3,3 % | 7,3 % | 19 |
| A-4 | decreciente | 517 | 6,5 | 16,0 | 6,15 | 0,0 % | 3,3 % | 7,2 % | 18 |
| AP-9 | creciente | 176 | 10,6 | 10,0 | 6,23 | 0,7 % | 3,2 % | 7,5 % | 19 |
| A-67 | decreciente | 204 | 10,0 | 6,5 | 6,56 | 0,2 % | 3,2 % | 7,1 % | 20 |
| A-43 | creciente | 174 | 1,6 | 0,0 | 5,97 | 0,0 % | 3,2 % | 7,2 % | 18 |
| A-30 | creciente | 192 | 9,4 | 6,0 | 6,55 | 0,0 % | 3,2 % | 7,0 % | 19 |
| A-22 | decreciente | 107 | 6,4 | 2,5 | 5,79 | 0,1 % | 3,1 % | 7,8 % | 19 |
| A-52 | creciente | 307 | 13,0 | 28,5 | 6,67 | 0,1 % | 3,1 % | 7,0 % | 20 |
| AP-68 | decreciente | 291 | 5,4 | 3,5 | 6,10 | 0,3 % | 3,1 % | 7,2 % | 18 |
| A-23 | decreciente | 391 | 8,7 | 13,0 | 6,35 | 0,2 % | 3,0 % | 7,2 % | 19 |
| A-6 | decreciente | 589 | 8,8 | 27,0 | 6,31 | 0,2 % | 3,0 % | 7,3 % | 20 |
| A-22 | creciente | 107 | 8,9 | 3,0 | 6,55 | 0,1 % | 3,0 % | 6,8 % | 19 |
| A-66 | decreciente | 581 | 6,3 | 19,0 | 5,95 | 0,1 % | 3,0 % | 7,3 % | 18 |
| A-50 | decreciente | 100 | 4,0 | 3,0 | 5,68 | 0,0 % | 3,0 % | 7,9 % | 18 |
| AP-7 | creciente | 471 | 5,5 | 0,5 | 6,17 | 0,1 % | 3,0 % | 7,0 % | 17 |
| A-3 | decreciente | 347 | 9,0 | 10,5 | 6,30 | 0,0 % | 3,0 % | 7,2 % | 18 |
| A-5 | decreciente | 402 | 6,3 | 6,5 | 6,32 | 0,0 % | 2,9 % | 6,8 % | 18 |
| A-66 | creciente | 581 | 7,5 | 9,5 | 6,34 | 0,2 % | 2,9 % | 7,1 % | 18 |
| A-49 | creciente | 133 | 5,3 | 1,5 | 6,15 | 0,1 % | 2,8 % | 6,9 % | 18 |
| A-31 | creciente | 240 | 7,4 | 1,0 | 6,70 | 0,2 % | 2,8 % | 6,5 % | 18 |
| A-5 | creciente | 375 | 5,0 | 4,0 | 6,01 | 0,0 % | 2,8 % | 7,0 % | 18 |
| AP-68 | creciente | 291 | 5,8 | 2,0 | 6,28 | 0,4 % | 2,7 % | 7,1 % | 18 |
| A-62 | creciente | 349 | 4,0 | 1,5 | 6,10 | 0,0 % | 2,7 % | 6,8 % | 18 |
| A-49 | decreciente | 133 | 5,3 | 1,5 | 6,12 | 0,2 % | 2,7 % | 7,2 % | 18 |
| A-62 | decreciente | 349 | 4,3 | 0,5 | 6,20 | 0,0 % | 2,7 % | 6,8 % | 18 |
| A-50 | creciente | 100 | 6,9 | 0,0 | 6,69 | 0,1 % | 2,7 % | 6,7 % | 17 |
| A-43 | decreciente | 174 | 3,0 | 0,0 | 6,42 | 0,0 % | 2,6 % | 7,0 % | 18 |
