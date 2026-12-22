# ADR-0013: un único núcleo de optimización y acciones de conducción como salida

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

Hoy existen dos implementaciones del mismo cálculo: `lib/optimizer/speed-profile.ts` y su port manual `tools/speed-map/engine.js`, sincronizadas por una prueba. Además la única salida es "pon X km/h", que no recoge lo que un conductor hace de verdad: levantar el pie antes de una cima, dejar correr en una bajada y recuperar después.

## Decisión

1. Un solo núcleo en `lib/` (TypeScript), empaquetado para el navegador con el mismo código. Si el rendimiento lo pide, se migra el bucle de programación dinámica a Rust compilado a WebAssembly sin cambiar la interfaz.
2. El optimizador devuelve el perfil fino de velocidad y, a partir de él, una lista de acciones: `mantener`, `aflojar` (antes de una cima o de un límite), `dejar_correr` (en una bajada, hasta una velocidad), `recuperar` (tras la vaguada). Cada acción lleva PK de aviso, PK de ejecución, velocidad objetivo, rasante asociada y motivo.
3. El límite legal no recorta la consigna (decisión de producto); se muestra como aviso desactivable.
4. Pruebas de propiedades: misma hora en modo consumo, nunca más energía que la referencia, sin frenada forzada si se puede dejar correr, acciones coherentes con la rasante.

## Consecuencias

- Se retira `engine.js` cuando el núcleo empaquetado esté disponible.
- El formato de avisos cambia; el modo navegador se adapta.
- Implementado: núcleo único en la PR 7; acciones de conducción en `lib/optimizer/driving-actions.ts`.
