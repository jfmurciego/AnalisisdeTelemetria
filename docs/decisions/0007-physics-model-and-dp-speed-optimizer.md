# ADR 0007: modelo físico calibrable y optimizador por programación dinámica

Fecha: 2026-12-17 · Estado: aceptada

## Contexto

Queremos recomendar consignas de cruise control por tramo, en modo consumo, tiempo o coste. Las pasadas comparables (120/125/130 km/h) por sí solas no cubren todas las carreteras ni todas las velocidades.

## Decisión

1. Modelo físico cuasi-estático (rodadura + pendiente + aerodinámica + energía cinética) con línea de Willans, porque es interpretable, tiene cuatro parámetros calibrables por regresión lineal y extrapola a carreteras no recorridas.
2. Optimización por programación dinámica sobre velocidades discretas de 1 km/h, porque es exacta en la rejilla, respeta límites y aceleraciones sin ajustes numéricos y es rápida para cientos de kilómetros.
3. Un único criterio escalar con valor del tiempo (€/h) y un modo de presupuesto de tiempo resuelto por bisección; la frontera de Pareto se obtiene barriendo el valor del tiempo.

## Consecuencias

- Los resultados con el perfil genérico son `assumed`; la confianza solo sube tras calibrar y validar con pasadas propias.
- Efectos no lineales (marchas, híbrido) quedan para una versión posterior con validación cruzada.
- La API es determinista y versionada; el mismo perfil y parámetros producen el mismo plan.
