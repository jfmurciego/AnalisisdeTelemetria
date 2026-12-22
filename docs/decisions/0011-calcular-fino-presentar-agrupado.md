# ADR-0011: calcular fino, segmentar por rasante y agrupar solo al presentar

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

La v0.3 del mapa de consignas decide una velocidad por bloque de terreno de al menos 1 km, con clases de pendiente sobre una media móvil de 1 km. La auditoría (`docs/audit/auditoria-metodologia-v0.3.md`) muestra que en los primeros 200 km de la A-6 hay un cambio de rasante cada 2,6 km, que uno de cada cinco bloques mezcla subida y bajada y que, con el mismo coche, optimizar a 100 m da cuatro veces más ahorro que por bloques (0,32 % frente a 0,08 %).

## Decisión

1. El optimizador trabaja sobre la malla del perfil (25–50 m) con velocidad a 1 km/h.
2. El perfil se segmenta en **rasantes** (subida, bajada, cima, vaguada, llano) por ajuste lineal por tramos de la cota con tolerancia vertical de 1–2 m. Las rasantes explican las acciones; no limitan el cálculo.
3. La agrupación para el conductor se hace al final y solo fusiona tramos contiguos si la consigna óptima cambia ≤ 2 km/h **y** no hay un cambio de rasante entre ellos. Una rasante nunca queda dentro de un bloque.
4. Se impone un intervalo mínimo entre avisos (por defecto 20 s) en la capa de presentación, no en el optimizador.
5. El perfil fino se publica siempre junto a los avisos, para que cualquiera pueda comprobar la agrupación.

## Consecuencias

- El cálculo crece de unos 3.000 bloques a unos 12.000–24.000 puntos por sentido en la A-6. La programación dinámica sigue siendo de segundos.
- Los avisos dejan de ser "una consigna por bloque" y pasan a ser acciones ligadas a rasantes (ADR-0013).
- Implementado: celdas de 50 m por rasante en la PR 7; detección de rasantes, cimas y vaguadas en `lib/route/rasantes.ts`.
