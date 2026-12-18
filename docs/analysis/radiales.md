# Radiales A-1 a A-6: cuánto se ahorra ajustando la consigna

Fecha: 2026-12-18 · Perfiles: A-1 a A-6 en ambos sentidos generados por el importador de carreteras (geometría Overture/OSM, cota Copernicus DEM GLO-30, límites OSM; PK provisional). Los perfiles están fuera de Git, en la carpeta compartida del proyecto. Vehículos: catálogo genérico `assumed`. Tramos de 500 m, banda `[112, 120]` km/h, nunca por encima del límite. Reproducible con `scripts/batch-analysis.ts --segment 500`.

## Conclusiones

1. **Repartir la velocidad según el terreno, sin perder tiempo, apenas ahorra en un turismo: 0,0–0,2 %** a 120 km/h, y por debajo del 1 % aunque la consigna base sea 110 o 115 y se permita subir hasta 120 en bajadas. En un turismo manda la aerodinámica, no la masa; el ahorro "gratis" de los camiones (3–4 % en la literatura) no se traslada.
2. **El ahorro real está en la velocidad media**, y es casi igual en todas las radiales y en todos los coches:
   - +2 % de tiempo (≈ 6 min en la A-6 completa): **2,8–4,2 %** menos energía.
   - +5 % de tiempo (≈ 15 min): **6,4–8,5 %**.
   - Consigna mínima de la banda (112): **8,4–10 %**, con +7 % de tiempo.
3. **Cuánto te pagan por la hora extra** depende del coche, no de la carretera: SUV gasolina 22–30 €/h, gasolina e híbrido 16–21 €/h, eléctrico 15–20 €/h, diésel 11–17 €/h. Si tu hora vale menos que eso, compensa bajar; si vale más, mantén 120.
4. **Dónde actúa el terreno**: en bajadas más pronunciadas que la pendiente neutra (≈ −3,9 % a 120) el crucero frena. La A-6 es la radial con más kilómetros así (34,5 km hacia A Coruña, 27,5 km hacia Madrid) y la de mayor desnivel acumulado (4.600–5.200 m).
5. **Para el híbrido en la A-6 Madrid → A Coruña** con +2 % de tiempo: 35,4 → 34,4 L y 80 avisos en 589 km (uno cada 7 km de media, 16 de ellos por límites de velocidad). Sentido contrario: 59 avisos.

## Qué falta para que sean cifras del Kia

- Calibrar el modelo con las pasadas propias (`scripts/calibrate-from-telemetry.ts`).
- Validar la cota: hay tramos con pendiente > 8 % reparados por el importador; el desnivel acumulado puede estar algo inflado por ruido del MDT.
- PK oficial (hitos) para que los avisos sean comprobables en carretera.

## Tabla completa

Cada celda: ahorro de energía neta / variación de tiempo / € ahorrados por hora extra, frente a crucero fijo a 120 km/h (o al límite del tramo).


## a1-increasing

244,5 km · desnivel positivo 2709 m · bajadas con frenada forzada a 120 km/h: 8,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 14,71 L | 0,1 % / +0,1 % t / 9,3 €/h | 3,8 % / +1,9 % t / 20,3 €/h | 8,0 % / +5,0 % t / 16,9 €/h | 9,5 % / +6,8 % t / 14,5 €/h | 5,7 % / +3,2 % t / 18,4 €/h |
| Compacto diésel genérico | 11,16 L | 0,1 % / +0,1 % t / 6,4 €/h | 3,8 % / +1,8 % t / 15,7 €/h | 8,1 % / +5,0 % t / 12,4 €/h | 9,4 % / +6,7 % t / 10,7 €/h | 1,5 % / +0,4 % t / 28,4 €/h |
| SUV gasolina genérico | 20,82 L | 0,1 % / +0,1 % t / 13,4 €/h | 3,6 % / +1,9 % t / 29,0 €/h | 8,0 % / +5,0 % t / 23,8 €/h | 9,4 % / +6,8 % t / 20,4 €/h | 8,3 % / +5,3 % t / 23,4 €/h |
| Híbrido compacto genérico (sin calibrar) | 14,93 L | 0,1 % / +0,1 % t / 12,3 €/h | 3,6 % / +1,9 % t / 19,7 €/h | 7,9 % / +5,0 % t / 16,9 €/h | 9,4 % / +7,2 % t / 14,0 €/h | 6,3 % / +3,8 % t / 17,8 €/h |
| Eléctrico compacto genérico | 48,42 kWh | 0,1 % / +0,1 % t / 11,2 €/h | 3,7 % / +2,0 % t / 18,9 €/h | 7,5 % / +5,0 % t / 15,2 €/h | 8,7 % / +7,0 % t / 12,5 €/h | 2,9 % / +1,4 % t / 20,7 €/h |

## a1-decreasing

244,0 km · desnivel positivo 2519 m · bajadas con frenada forzada a 120 km/h: 13,5 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 14,29 L | 0,1 % / +0,0 % t / 35,3 €/h | 4,0 % / +2,0 % t / 20,8 €/h | 8,1 % / +4,9 % t / 17,3 €/h | 9,9 % / +6,9 % t / 14,9 €/h | 5,9 % / +3,3 % t / 18,7 €/h |
| Compacto diésel genérico | 10,79 L | 0,1 % / +0,0 % t / 37,1 €/h | 4,2 % / +1,9 % t / 16,9 €/h | 8,5 % / +4,9 % t / 12,9 €/h | 10,0 % / +6,7 % t / 11,2 €/h | 1,9 % / +0,5 % t / 31,8 €/h |
| SUV gasolina genérico | 20,20 L | 0,1 % / +0,0 % t / 53,7 €/h | 3,9 % / +1,9 % t / 30,1 €/h | 8,2 % / +4,9 % t / 24,3 €/h | 9,8 % / +6,9 % t / 21,0 €/h | 8,7 % / +5,4 % t / 23,7 €/h |
| Híbrido compacto genérico (sin calibrar) | 14,46 L | 0,1 % / +0,0 % t / 33,6 €/h | 3,9 % / +2,0 % t / 20,6 €/h | 8,2 % / +4,9 % t / 17,4 €/h | 9,8 % / +7,2 % t / 14,3 €/h | 6,6 % / +3,8 % t / 18,3 €/h |
| Eléctrico compacto genérico | 46,44 kWh | 0,1 % / +0,0 % t / 39,8 €/h | 3,9 % / +1,9 % t / 19,9 €/h | 7,9 % / +5,0 % t / 15,6 €/h | 9,2 % / +7,0 % t / 12,8 €/h | 3,1 % / +1,4 % t / 22,1 €/h |

## a2-increasing

325,0 km · desnivel positivo 2300 m · bajadas con frenada forzada a 120 km/h: 13,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 18,96 L | 0,1 % / +0,0 % t / 38,9 €/h | 3,5 % / +1,9 % t / 19,7 €/h | 7,9 % / +5,0 % t / 16,8 €/h | 9,9 % / +7,0 % t / 14,9 €/h | 5,9 % / +3,5 % t / 17,8 €/h |
| Compacto diésel genérico | 14,21 L | 0,1 % / +0,0 % t / 29,6 €/h | 3,5 % / +1,7 % t / 15,2 €/h | 7,9 % / +4,8 % t / 12,3 €/h | 9,8 % / +6,8 % t / 10,9 €/h | 1,1 % / +0,3 % t / 33,5 €/h |
| SUV gasolina genérico | 26,76 L | 0,1 % / +0,0 % t / 55,6 €/h | 3,6 % / +1,9 % t / 27,7 €/h | 7,9 % / +5,0 % t / 23,6 €/h | 9,8 % / +7,0 % t / 20,9 €/h | 9,1 % / +6,0 % t / 22,8 €/h |
| Híbrido compacto genérico (sin calibrar) | 19,21 L | 0,1 % / +0,0 % t / 30,2 €/h | 3,5 % / +1,9 % t / 19,8 €/h | 7,9 % / +4,9 % t / 17,2 €/h | 9,9 % / +7,1 % t / 15,0 €/h | 6,8 % / +4,2 % t / 17,6 €/h |
| Eléctrico compacto genérico | 61,07 kWh | 0,1 % / +0,0 % t / 28,6 €/h | 3,7 % / +2,0 % t / 18,6 €/h | 7,7 % / +5,0 % t / 15,3 €/h | 9,3 % / +6,9 % t / 13,3 €/h | 2,3 % / +1,0 % t / 22,5 €/h |

## a2-decreasing

326,3 km · desnivel positivo 2860 m · bajadas con frenada forzada a 120 km/h: 9,5 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 20,09 L | 0,0 % / +0,0 % t / 16,8 €/h | 3,4 % / +2,0 % t / 19,1 €/h | 7,1 % / +4,7 % t / 16,8 €/h | 9,4 % / +7,0 % t / 14,9 €/h | 5,6 % / +3,5 % t / 17,5 €/h |
| Compacto diésel genérico | 15,16 L | 0,0 % / +0,0 % t / 11,5 €/h | 3,4 % / +1,8 % t / 14,9 €/h | 7,5 % / +4,9 % t / 12,2 €/h | 9,4 % / +6,9 % t / 10,9 €/h | 1,1 % / +0,3 % t / 31,7 €/h |
| SUV gasolina genérico | 28,41 L | 0,0 % / +0,0 % t / 23,7 €/h | 3,2 % / +1,8 % t / 27,6 €/h | 7,2 % / +4,8 % t / 23,5 €/h | 9,3 % / +7,0 % t / 21,0 €/h | 8,7 % / +6,1 % t / 22,6 €/h |
| Híbrido compacto genérico (sin calibrar) | 20,61 L | 0,0 % / +0,0 % t / 17,8 €/h | 3,2 % / +1,9 % t / 19,4 €/h | 7,1 % / +4,8 % t / 17,1 €/h | 9,3 % / +7,1 % t / 14,9 €/h | 6,5 % / +4,3 % t / 17,4 €/h |
| Eléctrico compacto genérico | 66,57 kWh | 0,0 % / +0,0 % t / 15,7 €/h | 3,0 % / +1,8 % t / 18,4 €/h | 6,8 % / +4,8 % t / 15,1 €/h | 8,6 % / +7,0 % t / 13,2 €/h | 2,0 % / +1,0 % t / 21,2 €/h |

## a3-increasing

346,9 km · desnivel positivo 2523 m · bajadas con frenada forzada a 120 km/h: 8,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 19,93 L | 0,0 % / +0,0 % t | 3,4 % / +1,8 % t / 19,5 €/h | 7,8 % / +4,8 % t / 16,7 €/h | 10,0 % / +7,1 % t / 14,5 €/h | 5,8 % / +3,4 % t / 17,6 €/h |
| Compacto diésel genérico | 14,91 L | 0,0 % / +0,0 % t | 3,4 % / +1,7 % t / 15,1 €/h | 7,8 % / +4,7 % t / 12,2 €/h | 10,0 % / +6,9 % t / 10,6 €/h | 1,1 % / +0,3 % t / 33,0 €/h |
| SUV gasolina genérico | 28,12 L | 0,0 % / +0,0 % t | 3,5 % / +1,9 % t / 27,4 €/h | 8,0 % / +5,0 % t / 23,3 €/h | 9,9 % / +7,1 % t / 20,3 €/h | 9,0 % / +5,8 % t / 22,6 €/h |
| Híbrido compacto genérico (sin calibrar) | 20,11 L | 0,0 % / +0,0 % t | 3,4 % / +1,8 % t / 19,4 €/h | 8,1 % / +5,0 % t / 16,9 €/h | 10,0 % / +7,2 % t / 14,5 €/h | 6,8 % / +4,1 % t / 17,4 €/h |
| Eléctrico compacto genérico | 63,72 kWh | 0,0 % / +0,0 % t | 3,7 % / +2,0 % t / 17,7 €/h | 7,7 % / +5,0 % t / 14,9 €/h | 9,4 % / +7,0 % t / 12,7 €/h | 2,2 % / +1,0 % t / 20,6 €/h |

## a3-decreasing

346,7 km · desnivel positivo 3127 m · bajadas con frenada forzada a 120 km/h: 4,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 21,30 L | 0,0 % / +0,0 % t / 2,0 €/h | 3,0 % / +1,9 % t / 17,7 €/h | 7,2 % / +5,0 % t / 16,0 €/h | 9,4 % / +7,3 % t / 14,2 €/h | 5,2 % / +3,5 % t / 16,7 €/h |
| Compacto diésel genérico | 16,04 L | -0,0 % / +0,0 % t / -0,3 €/h | 2,9 % / +1,7 % t / 13,4 €/h | 7,0 % / +4,8 % t / 11,6 €/h | 9,2 % / +7,1 % t / 10,3 €/h | 0,6 % / +0,2 % t / 25,7 €/h |
| SUV gasolina genérico | 30,11 L | 0,0 % / +0,0 % t / 3,2 €/h | 3,0 % / +1,9 % t / 24,8 €/h | 7,1 % / +5,0 % t / 22,4 €/h | 9,2 % / +7,3 % t / 19,9 €/h | 8,3 % / +6,0 % t / 21,8 €/h |
| Híbrido compacto genérico (sin calibrar) | 21,85 L | 0,0 % / +0,0 % t / 2,1 €/h | 2,9 % / +1,8 % t / 18,3 €/h | 7,2 % / +4,9 % t / 16,6 €/h | 9,3 % / +7,3 % t / 14,5 €/h | 6,2 % / +4,2 % t / 16,9 €/h |
| Eléctrico compacto genérico | 70,58 kWh | 0,0 % / +0,0 % t / 1,9 €/h | 2,8 % / +1,7 % t / 17,2 €/h | 6,7 % / +4,9 % t / 14,6 €/h | 8,4 % / +7,1 % t / 12,6 €/h | 1,8 % / +1,0 % t / 19,0 €/h |

## a4-increasing

517,4 km · desnivel positivo 2790 m · bajadas con frenada forzada a 120 km/h: 7,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 29,79 L | 0,0 % / +0,0 % t / 18,1 €/h | 3,5 % / +2,0 % t / 18,4 €/h | 7,9 % / +5,0 % t / 16,2 €/h | 9,9 % / +7,3 % t / 14,1 €/h | 5,4 % / +3,2 % t / 17,2 €/h |
| Compacto diésel genérico | 22,26 L | 0,0 % / +0,0 % t / 12,3 €/h | 3,7 % / +2,0 % t / 13,7 €/h | 7,5 % / +4,7 % t / 11,9 €/h | 10,0 % / +7,2 % t / 10,2 €/h | 0,9 % / +0,2 % t / 29,9 €/h |
| SUV gasolina genérico | 42,02 L | 0,0 % / +0,0 % t / 25,7 €/h | 3,4 % / +1,9 % t / 25,9 €/h | 7,7 % / +4,9 % t / 22,7 €/h | 9,8 % / +7,3 % t / 19,7 €/h | 8,8 % / +5,7 % t / 22,1 €/h |
| Híbrido compacto genérico (sin calibrar) | 30,16 L | 0,0 % / +0,0 % t / 19,4 €/h | 3,4 % / +1,9 % t / 18,6 €/h | 7,6 % / +4,8 % t / 16,7 €/h | 10,0 % / +7,3 % t / 14,3 €/h | 6,5 % / +4,0 % t / 17,1 €/h |
| Eléctrico compacto genérico | 95,62 kWh | 0,0 % / +0,0 % t / 17,5 €/h | 3,1 % / +1,7 % t / 17,4 €/h | 7,4 % / +4,9 % t / 14,6 €/h | 9,3 % / +7,1 % t / 12,5 €/h | 1,7 % / +0,8 % t / 20,8 €/h |

## a4-decreasing

517,4 km · desnivel positivo 3370 m · bajadas con frenada forzada a 120 km/h: 12,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 31,17 L | 0,0 % / +0,0 % t / 17,5 €/h | 3,0 % / +1,7 % t / 18,7 €/h | 7,2 % / +4,7 % t / 16,4 €/h | 9,5 % / +7,2 % t / 14,1 €/h | 5,2 % / +3,3 % t / 17,2 €/h |
| Compacto diésel genérico | 23,48 L | 0,0 % / +0,0 % t / 12,0 €/h | 3,5 % / +2,0 % t / 13,6 €/h | 7,1 % / +4,7 % t / 11,9 €/h | 9,4 % / +7,1 % t / 10,2 €/h | 0,8 % / +0,2 % t / 32,6 €/h |
| SUV gasolina genérico | 44,06 L | 0,0 % / +0,0 % t / 24,6 €/h | 3,4 % / +2,0 % t / 25,8 €/h | 7,4 % / +5,0 % t / 22,8 €/h | 9,4 % / +7,2 % t / 19,7 €/h | 8,3 % / +5,7 % t / 22,2 €/h |
| Híbrido compacto genérico (sin calibrar) | 31,84 L | 0,0 % / +0,0 % t / 18,3 €/h | 3,3 % / +1,9 % t / 18,5 €/h | 7,2 % / +4,7 % t / 16,7 €/h | 9,5 % / +7,3 % t / 14,2 €/h | 6,2 % / +4,0 % t / 17,1 €/h |
| Eléctrico compacto genérico | 102,43 kWh | 0,0 % / +0,0 % t / 16,0 €/h | 2,9 % / +1,8 % t / 17,2 €/h | 6,9 % / +4,9 % t / 14,6 €/h | 8,7 % / +7,2 % t / 12,4 €/h | 1,5 % / +0,8 % t / 20,8 €/h |

## a5-increasing

375,3 km · desnivel positivo 1876 m · bajadas con frenada forzada a 120 km/h: 2,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 22,21 L | 0,0 % / +0,0 % t | 2,8 % / +1,8 % t / 17,1 €/h | 7,2 % / +4,9 % t / 15,9 €/h | 9,9 % / +7,1 % t / 15,2 €/h | 5,6 % / +3,8 % t / 16,3 €/h |
| Compacto diésel genérico | 16,52 L | 0,0 % / +0,0 % t | 2,6 % / +1,6 % t / 12,6 €/h | 6,6 % / +4,4 % t / 11,5 €/h | 9,8 % / +7,1 % t / 10,8 €/h | 0,2 % / +0,0 % t / 39,5 €/h |
| SUV gasolina genérico | 31,30 L | 0,0 % / +0,0 % t | 2,9 % / +1,9 % t / 24,0 €/h | 7,1 % / +4,9 % t / 22,3 €/h | 9,8 % / +7,1 % t / 21,2 €/h | 9,7 % / +7,1 % t / 21,3 €/h |
| Híbrido compacto genérico (sin calibrar) | 22,55 L | 0,0 % / +0,0 % t | 2,8 % / +1,7 % t / 18,1 €/h | 7,0 % / +4,7 % t / 16,7 €/h | 10,0 % / +7,1 % t / 15,7 €/h | 7,1 % / +4,8 % t / 16,6 €/h |
| Eléctrico compacto genérico | 70,92 kWh | 0,0 % / +0,0 % t | 3,0 % / +1,9 % t / 16,3 €/h | 6,8 % / +4,7 % t / 14,6 €/h | 9,4 % / +7,0 % t / 13,6 €/h | 1,3 % / +0,7 % t / 19,1 €/h |

## a5-decreasing

401,7 km · desnivel positivo 2541 m · bajadas con frenada forzada a 120 km/h: 4,5 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 24,83 L | 0,0 % / +0,0 % t | 3,1 % / +1,9 % t / 18,2 €/h | 7,1 % / +4,9 % t / 16,4 €/h | 9,5 % / +7,1 % t / 15,1 €/h | 5,7 % / +3,8 % t / 16,9 €/h |
| Compacto diésel genérico | 18,64 L | 0,0 % / +0,0 % t | 2,9 % / +1,7 % t / 13,4 €/h | 7,1 % / +5,0 % t / 11,7 €/h | 9,4 % / +7,1 % t / 10,8 €/h | 0,5 % / +0,1 % t / 36,2 €/h |
| SUV gasolina genérico | 35,07 L | 0,0 % / +0,0 % t | 3,2 % / +2,0 % t / 25,5 €/h | 7,0 % / +4,9 % t / 22,9 €/h | 9,4 % / +7,1 % t / 21,2 €/h | 9,3 % / +6,8 % t / 21,9 €/h |
| Híbrido compacto genérico (sin calibrar) | 25,39 L | 0,0 % / +0,0 % t | 2,9 % / +1,8 % t / 18,3 €/h | 6,8 % / +4,7 % t / 16,8 €/h | 9,5 % / +7,1 % t / 15,5 €/h | 6,9 % / +4,7 % t / 16,8 €/h |
| Eléctrico compacto genérico | 81,28 kWh | 0,0 % / +0,0 % t | 3,0 % / +2,0 % t / 16,4 €/h | 6,4 % / +4,7 % t / 14,6 €/h | 8,7 % / +7,1 % t / 13,3 €/h | 1,4 % / +0,8 % t / 19,4 €/h |

## a6-increasing

588,8 km · desnivel positivo 4592 m · bajadas con frenada forzada a 120 km/h: 17,5 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 34,87 L | 0,2 % / +0,1 % t / 21,4 €/h | 3,6 % / +2,0 % t / 19,3 €/h | 7,7 % / +4,9 % t / 16,8 €/h | 9,9 % / +7,0 % t / 15,3 €/h | 6,0 % / +3,7 % t / 17,6 €/h |
| Compacto diésel genérico | 26,15 L | 0,2 % / +0,1 % t / 15,4 €/h | 3,6 % / +1,8 % t / 15,0 €/h | 7,5 % / +4,6 % t / 12,4 €/h | 9,8 % / +6,8 % t / 11,2 €/h | 1,3 % / +0,4 % t / 28,4 €/h |
| SUV gasolina genérico | 49,22 L | 0,2 % / +0,1 % t / 30,7 €/h | 3,4 % / +1,9 % t / 27,7 €/h | 7,5 % / +4,8 % t / 23,7 €/h | 9,8 % / +6,9 % t / 21,5 €/h | 9,4 % / +6,3 % t / 22,6 €/h |
| Híbrido compacto genérico (sin calibrar) | 35,43 L | 0,2 % / +0,1 % t / 18,1 €/h | 3,5 % / +2,0 % t / 19,3 €/h | 7,7 % / +5,0 % t / 17,1 €/h | 9,9 % / +7,0 % t / 15,4 €/h | 7,0 % / +4,4 % t / 17,4 €/h |
| Eléctrico compacto genérico | 112,83 kWh | 0,2 % / +0,1 % t / 16,4 €/h | 3,3 % / +1,8 % t / 18,4 €/h | 7,3 % / +4,9 % t / 15,2 €/h | 9,2 % / +6,9 % t / 13,4 €/h | 2,3 % / +1,1 % t / 20,9 €/h |

## a6-decreasing

589,3 km · desnivel positivo 5222 m · bajadas con frenada forzada a 120 km/h: 15,5 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 36,45 L | 0,2 % / +0,1 % t / 27,8 €/h | 3,2 % / +1,8 % t / 19,9 €/h | 7,2 % / +4,7 % t / 17,0 €/h | 9,6 % / +7,0 % t / 15,3 €/h | 6,0 % / +3,8 % t / 17,6 €/h |
| Compacto diésel genérico | 27,48 L | 0,3 % / +0,1 % t / 23,6 €/h | 3,5 % / +1,9 % t / 14,8 €/h | 7,3 % / +4,8 % t / 12,4 €/h | 9,5 % / +6,9 % t / 11,1 €/h | 1,1 % / +0,3 % t / 32,8 €/h |
| SUV gasolina genérico | 51,52 L | 0,2 % / +0,1 % t / 40,1 €/h | 3,3 % / +1,9 % t / 27,7 €/h | 7,4 % / +4,9 % t / 23,7 €/h | 9,5 % / +7,0 % t / 21,3 €/h | 9,2 % / +6,4 % t / 22,6 €/h |
| Híbrido compacto genérico (sin calibrar) | 37,17 L | 0,2 % / +0,1 % t / 23,9 €/h | 3,0 % / +1,8 % t / 19,6 €/h | 7,3 % / +4,8 % t / 17,2 €/h | 9,5 % / +7,2 % t / 15,1 €/h | 6,9 % / +4,6 % t / 17,3 €/h |
| Eléctrico compacto genérico | 119,60 kWh | 0,2 % / +0,1 % t / 24,8 €/h | 3,1 % / +1,8 % t / 18,0 €/h | 6,9 % / +4,8 % t / 15,1 €/h | 8,7 % / +7,1 % t / 13,1 €/h | 2,0 % / +1,1 % t / 20,5 €/h |

