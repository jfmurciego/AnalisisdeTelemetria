# Auditoría de la metodología del mapa de consignas v0.3

Fecha: 2026-12-18 · Alcance: motor `tools/speed-map/engine.js` v0.3.0 (rama del mapa de consignas, PR 7), optimizador `lib/optimizer/speed-profile.ts` (PR 4) y perfiles de `perfiles-carreteras/` (PR 6).

Reproducible con:

```bash
node scripts/audit/granularidad.mjs <engine.js v0.3> <a6-increasing.optimizer.csv> 200
```

Todas las cifras son de los primeros 200 km de la A-6 en sentido A Coruña, perfil "Tu Kia (ajustado)", referencia crucero fijo a 120 km/h y **misma hora de llegada** que la referencia.

## Resumen

El mapa es grueso por tres causas que se suman. Ninguna es la física en sí:

1. **Agregamos antes de optimizar.** La v0.3 decide una consigna por bloque de terreno de 1 km como mínimo (media 3,2 km), con pasos de 2 km/h y ±10 km/h. El perfil tiene un cambio de rasante cada 2,6 km, y uno de cada cinco bloques mezcla subida y bajada. Al promediarlas, la pendiente del bloque se acerca a cero y el optimizador "no ve" ni la subida ni la bajada.
2. **El parámetro que decide cuánto variar la velocidad es un supuesto.** La forma de la curva consumo-potencia (término cuadrático k₂ de Willans) es la que premia bajar en subida y soltar en bajada. Está fijada a mano (3·10⁻⁶) y no se ha medido nunca. Con k₂ = 0 lo óptimo es casi velocidad constante; con k₂ diez veces mayor la consigna varía de 100 a 137 km/h.
3. **El modelo del híbrido cobra consumo con el motor apagado.** `P_base` (3,9 kW) se cobra aunque la potencia en rueda sea nula o negativa. Un híbrido apaga el térmico en bajadas y en carga baja, y eso es justo lo que hace rentable "dejar correr".

Tu experiencia (bajar en subidas, aprovechar bajadas) es coherente con un consumo más convexo que el supuesto: cambios de marcha, régimen alto y térmico forzado en subida; motor apagado en bajada. El modelo actual no puede reproducirla porque no mide esas cosas.

## Evidencia

| Configuración | Ahorro, mismo tiempo | Consigna | Desviación típica |
|---|---:|---|---:|
| v0.3: bloques ≥ 1 km, pasos de 2 km/h, ±10 | 0,08 % | 116–126 | 2,0 km/h |
| Fino 100 m, pasos de 1 km/h, 100–140, k₂ = 0 | 0,16 % | 111–130 | 0,9 km/h |
| Fino 100 m, k₂ = 3·10⁻⁶ (el supuesto actual) | 0,32 % | 109–131 | 2,1 km/h |
| Fino 100 m, k₂ = 1·10⁻⁵ | 0,78 % | 101–133 | 3,9 km/h |
| Fino 100 m, k₂ = 3·10⁻⁵ | 2,33 % | 100–137 | 6,5 km/h |
| Fino 100 m, híbrido con motor apagado sin demanda | 0,89 % | 109–132 | 3,3 km/h |

Lectura:

- Con el mismo modelo de coche, **pasar de bloques a 100 m cuadruplica el ahorro** (0,08 → 0,32 %). La agregación previa tira la mayor parte del beneficio del terreno.
- **La convexidad del consumo multiplica el ahorro por siete** dentro del rango plausible (0,32 → 2,33 %). Es el parámetro más sensible del sistema y hoy es una suposición.
- **Modelar bien el híbrido casi triplica el ahorro** (0,32 → 0,89 %) sin tocar nada más.
- Los ahorros del 2–4 % a igualdad de tiempo que publica la literatura de control predictivo en camiones (Hellström et al., 2009) son alcanzables en un turismo solo si su curva de consumo es convexa. Eso hay que medirlo, no suponerlo.

## Hallazgos detallados

| # | Hallazgo | Dónde | Gravedad | Corrección |
|---|---|---|---|---|
| H1 | La consigna se decide por bloque de ≥ 1 km; se pierde cualquier rasante más corta | `gradeBlocks`, `blockPlan` | Alta | Optimizar en malla fina (25–50 m) y agrupar solo al presentar (ADR-0011) |
| H2 | Las clases de pendiente se calculan con media móvil de 1 km: un cambio de rasante de 400 m queda en "llano" | `gradeBlocks` | Alta | Segmentar por puntos de cambio de rasante, no por clases fijas (ADR-0011) |
| H3 | Pasos de consigna de 2 km/h y banda ±10 km/h | `blockPlan` | Media | 1 km/h en el cálculo, banda configurable hasta ±25; redondear solo al avisar |
| H4 | k₂ supuesto; la calibración ajustó η y P_base sin pendiente (no había GPS) | `VEHICLES`, `calibration.ts` | Crítica | Calibrar la curva consumo-potencia con telemetría + GPS alineada al perfil (ADR-0012) |
| H5 | P_base se cobra con el motor apagado | `segment()` | Alta para híbridos y eléctricos | Modelo por estados del tren motriz (térmico encendido/apagado, EV, regeneración) (ADR-0012) |
| H6 | Regeneración con rendimiento fijo, sin límite de potencia ni de estado de carga | `segment()` | Media | Límite de potencia de regeneración y batería finita en el modelo híbrido |
| H7 | Solo existe la acción "pon X km/h"; no hay "levanta el pie 300 m antes de la cima" ni "deja correr hasta X" | `cues.ts`, `blockPlan` | Alta para la utilidad real | Acciones de conducción como salida del optimizador (ADR-0013) |
| H8 | El motor existe dos veces (TypeScript y port en JavaScript) y se mantiene a mano en paralelo | `engine.js` | Media | Un único núcleo compilado para servidor y navegador (ADR-0013) |
| H9 | La cota es el terreno del MDT25 con suavizado de 100 m; el perfil real de la calzada puede diferir en desmontes y terraplenes | `smoothing.ts` | Media | Preferir MDT05/LiDAR y validar con trazas propias (ADR-0010) |
| H10 | Las cifras se presentan sin incertidumbre | Mapa, informes | Media | Cada consigna lleva intervalo y nivel de confianza del modelo de vehículo (ADR-0012) |

## Lo que no está mal

- La física de carga en carretera (rodadura, pendiente, aerodinámica, inercia) es estándar y correcta.
- La programación dinámica con coste de energía cinética y condiciones de frontera es el método adecuado y es exacta en su malla.
- Que el ahorro grande esté en la velocidad media es un resultado robusto, no un artefacto.

## Criterio propio

El sistema debe:

1. **Calcular fino y presentar agrupado.** La agrupación es para el conductor, no para el cálculo.
2. **Agrupar solo lo homogéneo.** Un tramo se fusiona con el siguiente si la consigna óptima no cambia más de 2 km/h y no hay cambio de rasante entre ellos. Una rasante nunca queda dentro de un bloque.
3. **Medir antes de afirmar.** Ninguna consigna de "Tu Kia" se marca como validada hasta que la curva de consumo esté calibrada con pasadas propias con GPS y la predicción acierte el consumo de una pasada que no se usó para calibrar.
4. **Comparar contra la realidad.** Cada pasada nueva sirve para medir el error del modelo por tipo de tramo (llano, subida, bajada, rasante).
