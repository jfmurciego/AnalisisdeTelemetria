# Análisis masivo: primeras conclusiones (perfiles sintéticos)

Fecha: 2026-12-18 · Datos: **sintéticos** (puerto de 40 km de este repo y autovía ficticia XS-6 de 12 km del importador de perfiles, en ambos sentidos) · Vehículos: catálogo genérico `assumed` (`lib/model/vehicle-catalog.ts`) · Reproducible con `scripts/batch-analysis.ts`.

Nada de esto es todavía una cifra del Kia ni de la A6: sirve para ver el orden de magnitud y la forma de las decisiones.

## Lectura rápida

- **A igual tiempo de viaje** solo se gana entre un 0,4 % y un 2 %: es el efecto puro de repartir la velocidad según el terreno (anticipar la cima, no frenar en bajadas, no acelerar contra un límite inminente). Coincide con el orden de magnitud de la literatura de crucero predictivo.
- **Aceptando un 2 % más de tiempo** (unos 25 s en 20 min) el ahorro sube al 4–6 %. Cada hora extra "te paga" entre 18 y 42 €/h según el coche.
- **Aceptando un 5 %** el ahorro llega al 7–13 %, pagado a 14–30 €/h.
- El **diésel** es el que menos paga por ir despacio (combustible más barato y motor más eficiente): para él compensa antes mantener 120. El **SUV gasolina** es el que más paga.
- Regla práctica provisional para un gasolina o híbrido: **si tu hora vale menos de unos 20 €/h, bajar de 120 a ~114 de media compensa**; por encima, mantén 120 y deja que el optimizador solo reparta la velocidad en las pendientes.

## Cómo leer la tabla

Cada celda: ahorro de energía neta / variación de tiempo / € ahorrados por cada hora extra, frente al crucero fijo a 120 km/h (o al límite del tramo si es menor). "VdT" es el valor del tiempo usado como criterio. La consigna nunca supera el límite y se mueve en la banda `[112, 120]`.


## puerto-40km

40,0 km · desnivel positivo 460 m · bajadas con frenada forzada a 120 km/h: 8,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 2,55 L | 0,6 % / +0,1 % t / 73,6 €/h | 4,0 % / +1,9 % t / 24,5 €/h | 8,0 % / +5,0 % t / 18,7 €/h | 8,9 % / +6,0 % t / 17,6 €/h | 6,2 % / +3,6 % t / 20,3 €/h |
| Compacto diésel genérico | 1,97 L | 0,7 % / +0,1 % t / 68,6 €/h | 4,1 % / +1,9 % t / 18,9 €/h | 7,9 % / +5,0 % t / 13,8 €/h | 8,8 % / +5,9 % t / 12,9 €/h | 1,6 % / +0,3 % t / 52,8 €/h |
| SUV gasolina genérico | 3,63 L | 0,6 % / +0,1 % t / 109,7 €/h | 4,0 % / +1,9 % t / 35,3 €/h | 7,9 % / +5,0 % t / 26,5 €/h | 8,9 % / +6,0 % t / 24,7 €/h | 8,6 % / +5,6 % t / 25,7 €/h |
| Híbrido compacto genérico (sin calibrar) | 2,63 L | 0,4 % / +0,1 % t / 55,2 €/h | 3,7 % / +1,8 % t / 23,9 €/h | 7,7 % / +5,0 % t / 18,8 €/h | 9,4 % / +7,0 % t / 16,1 €/h | 7,0 % / +4,4 % t / 19,3 €/h |
| Eléctrico compacto genérico | 8,62 kWh | 0,5 % / +0,1 % t / 56,1 €/h | 3,8 % / +2,0 % t / 21,8 €/h | 7,1 % / +4,9 % t / 16,8 €/h | 8,7 % / +7,1 % t / 14,3 €/h | 2,4 % / +1,0 % t / 28,7 €/h |

## xs6-creciente

12,1 km · desnivel positivo 180 m · bajadas con frenada forzada a 120 km/h: 0,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 0,92 L | 1,1 % / +0,3 % t / 48,1 €/h | 4,2 % / +2,0 % t / 29,4 €/h | 7,6 % / +5,0 % t / 21,0 €/h | 9,4 % / +7,0 % t / 18,4 €/h | 6,8 % / +4,3 % t / 22,1 €/h |
| Compacto diésel genérico | 0,71 L | 1,3 % / +0,3 % t / 41,6 €/h | 4,4 % / +2,0 % t / 22,6 €/h | 7,7 % / +5,0 % t / 15,5 €/h | 9,3 % / +7,0 % t / 13,5 €/h | 1,9 % / +0,3 % t / 56,1 €/h |
| SUV gasolina genérico | 1,30 L | 1,1 % / +0,3 % t / 68,6 €/h | 4,2 % / +1,9 % t / 42,3 €/h | 7,6 % / +5,0 % t / 29,6 €/h | 9,3 % / +7,0 % t / 25,9 €/h | 8,9 % / +6,3 % t / 27,5 €/h |
| Híbrido compacto genérico (sin calibrar) | 0,97 L | 0,8 % / +0,3 % t / 36,7 €/h | 4,0 % / +1,9 % t / 30,2 €/h | 7,2 % / +4,8 % t / 21,7 €/h | 9,1 % / +7,0 % t / 18,9 €/h | 7,7 % / +5,3 % t / 21,2 €/h |
| Eléctrico compacto genérico | 3,26 kWh | 0,8 % / +0,3 % t / 36,1 €/h | 4,0 % / +1,9 % t / 30,0 €/h | 7,0 % / +5,0 % t / 19,9 €/h | 8,4 % / +6,9 % t / 17,3 €/h | 3,3 % / +1,2 % t / 39,2 €/h |

## xs6-decreciente

12,1 km · desnivel positivo 36 m · bajadas con frenada forzada a 120 km/h: 0,0 km

| Vehículo | Fijo | mismo tiempo | +2 % tiempo | +5 % tiempo | VdT 0 €/h | VdT 15 €/h |
|---|---:|---:|---:|---:|---:|---:|
| Utilitario gasolina genérico | 0,55 L | 1,6 % / +0,3 % t / 42,7 €/h | 5,6 % / +2,0 % t / 23,2 €/h | 11,9 % / +5,0 % t / 19,6 €/h | 14,6 % / +6,9 % t / 17,4 €/h | 8,2 % / +3,2 % t / 21,4 €/h |
| Compacto diésel genérico | 0,39 L | 2,0 % / +0,3 % t / 36,9 €/h | 6,2 % / +1,9 % t / 17,9 €/h | 13,0 % / +5,0 % t / 14,5 €/h | 15,4 % / +6,6 % t / 12,9 €/h | 2,0 % / +0,3 % t / 36,9 €/h |
| SUV gasolina genérico | 0,76 L | 1,6 % / +0,3 % t / 60,7 €/h | 5,7 % / +2,0 % t / 32,6 €/h | 11,9 % / +5,0 % t / 27,4 €/h | 14,6 % / +6,8 % t / 24,5 €/h | 13,9 % / +6,0 % t / 26,3 €/h |
| Híbrido compacto genérico (sin calibrar) | 0,52 L | 1,3 % / +0,3 % t / 34,4 €/h | 5,8 % / +2,0 % t / 22,9 €/h | 12,7 % / +5,0 % t / 20,0 €/h | 15,4 % / +7,0 % t / 17,1 €/h | 10,1 % / +3,9 % t / 20,4 €/h |
| Eléctrico compacto genérico | 1,48 kWh | 1,7 % / +0,3 % t / 36,7 €/h | 5,7 % / +1,9 % t / 19,0 €/h | 12,6 % / +4,9 % t / 16,5 €/h | 14,3 % / +6,7 % t / 13,7 €/h | 4,1 % / +1,2 % t / 21,6 €/h |

