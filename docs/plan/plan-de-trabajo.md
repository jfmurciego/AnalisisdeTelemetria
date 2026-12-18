# Plan de trabajo: optimizador de velocidad consumo / tiempo

Fecha: 2026-12-17 · Estado: en ejecución · Responsable de producto: Jesús

## Objetivo

Para cualquier carretera española con perfil conocido, decir **qué consigna de cruise control poner en cada tramo** según lo que el conductor priorice:

- **Consumo:** mínimo combustible con un tiempo máximo aceptable.
- **Tiempo:** mínimo tiempo dentro de los límites legales.
- **Equilibrio €:** mínimo coste total = combustible × precio + tiempo × valor de tu hora.

Y entregarlo como avisos anticipados por voz ("en 300 m, baja a 112; subida del 5 %") sobre un mapa, con la posibilidad futura de que el propio coche aplique la consigna.

## Qué ya existe (antes de este plan)

| Pieza | Estado |
|---|---|
| Ingesta Car Scanner (formato largo) + catálogo PID Kia | Hecho (0.2.0) |
| Reconstrucción temporal, segmentos, consumo por tramo | Hecho (0.3.0) |
| Línea base privada: 7 sesiones, 103,5 km, 5,78 L/100 km en el tramo largo | Hecho, fuera de Git |
| GPS y energía HV en las sesiones actuales | **No disponible** |
| Pendiente con ventana configurable | Hecho, sin fuente de perfiles |

## Qué añade la primera entrega (esta rama)

1. `lib/model/vehicle-physics.ts`: modelo de carga en carretera (rodadura, pendiente, aerodinámica, energía cinética) + línea de Willans para el combustible + crédito de regeneración híbrida.
2. `lib/model/calibration.ts`: calibra `CdA`, `Crr`, `η` y `P_base` por mínimos cuadrados con muestras estables de telemetría propia.
3. `lib/optimizer/speed-profile.ts`: programación dinámica por tramos de 200 m, en pasos de 1 km/h, con límites legales, aceleración/deceleración de crucero, y tres modos: valor del tiempo, presupuesto de tiempo y frontera de Pareto.
4. `lib/optimizer/sweet-spot.ts`: tabla consumo / € / tiempo por velocidad y valor del tiempo de indiferencia entre dos consignas.
5. `lib/optimizer/cues.ts`: avisos de consigna suavizados, espaciados y redactados para voz.
6. `lib/route/profile-parser.ts` + `scripts/optimize-route.ts`: lectura de perfiles `distance_m;elevation_m;speed_limit_kph` y salida de consola.

### Primeros resultados (modelo genérico, sin calibrar, perfil sintético de puerto de 40 km)

| Estrategia | Combustible neto | Tiempo | Media |
|---|---:|---:|---:|
| Crucero fijo 120 | 2,55 L | 20,2 min | 118,7 km/h |
| Óptimo con +2 % de tiempo | 2,48 L | 20,5 min | 116,9 km/h |
| Óptimo solo consumo (banda 100–120) | 2,08 L | 24,0 min | 100,2 km/h |

Valor del tiempo de indiferencia en llano: **110→120 ≈ 14,5 €/h**, **120→130 ≈ 18,7 €/h** (a 1,55 €/L). Si tu hora vale menos que eso, no compensa subir la consigna. Estas cifras cambiarán al calibrar con el Kia.

Hallazgo de modelo: con una línea de Willans lineal, la energía para subir un puerto no depende de la velocidad; lo que se gana en pendientes es **no frenar en la bajada** (llegar a la cima algo más lento y dejar que la gravedad recupere velocidad) y **no acelerar contra un límite inminente**. El beneficio de "aflojar en la subida" solo aparece si el mapa de rendimiento del motor o la caja (reducciones, régimen alto) lo justifica, y eso hay que medirlo (fase 2).

## Fases

### Fase 1 · Núcleo de optimización ✅ (esta PR)
Modelo físico, calibración, optimizador DP, sweet spot, avisos, pruebas sintéticas.

### Fase 1b · No linealidad y análisis masivo ✅ (2026-12-18)
Willans cuadrático, catálogo de vehículos genéricos y análisis masivo con informe sintético (`docs/analysis/analisis-sintetico.md`).

### Fase 3b · Radiales con perfiles reales ✅ (2026-12-18)
Análisis de A-1 a A-6 en ambos sentidos y avisos de la A-6 con coordenadas (`docs/analysis/radiales.md`). Hallazgo: en turismos, repartir la velocidad por el terreno sin perder tiempo ahorra < 1 %; el ahorro está en la velocidad media.

### Fase 5a · Red nacional ✅ (2026-12-18)
27 autovías en ambos sentidos (15.693 km) con el híbrido genérico: `docs/analysis/autovias-espana.md`.

### Fase 2 · Calibración con el Kia (en cuanto lleguen las pasadas de la A6)
- Extraer muestras estables (|a| < 0,15 m/s², ≥ 40 km/h) de cada sesión → `calibrateWillans`.
- Como no hay GPS, alinear pendiente por **distancia recorrida** contra el perfil de la A6 (correlación cruzada de velocidad/caudal con la pendiente esperada) o pedir que las próximas pasadas registren GPS en Car Scanner.
- Añadir término no lineal: eficiencia en función de la carga (mapa BSFC simplificado), rendimiento del sistema híbrido (motor térmico apagado a baja carga), y modo de la caja.
- Validar con validación cruzada por sesión: error de consumo por tramo < 10 %, intervalo de confianza en la recomendación.
- Entregable: perfil `kia-…-calibrated` con su informe y su incertidumbre.

### Fase 3 · Perfiles de carreteras españolas
- Fuentes abiertas: MDT del IGN/CNIG (5 y 25 m), geometría de OpenStreetMap (incl. `maxspeed`), catálogo de PK de la Red de Carreteras del Estado.
- Pipeline: trazado → muestreo cada 25 m → elevación MDT → suavizado → pendiente por ventana (ADR 0003) → tramos de 200 m.
- Empezar por A6 (Madrid–Villacastín–Adanero: túneles y puerto de Guadarrama), seguir con A1–A5, AP y autovías principales.
- Entregable: catálogo de perfiles `external`, versionado y con fecha de fuente.

### Fase 4 · Coste real y contexto
- Precio del combustible por fecha/estación (API de precios de carburantes del Ministerio).
- Viento y temperatura (densidad del aire, viento de cara) por fecha: el modelo ya admite `Environment`.
- Tráfico: excluir tramos no estables y ajustar la banda de velocidad.

### Fase 5 · Análisis masivo
- Para cada carretera del catálogo y cada perfil de coche: consigna óptima por tramo con VdT 0/10/15/20/30 €/h, frontera de Pareto, ahorro frente a crucero fijo.
- Tabla nacional "dónde compensa bajar": tramos con mayor ahorro por minuto perdido.
- Perfiles genéricos (utilitario gasolina, diésel, SUV, híbrido, eléctrico) además del Kia.

### Fase 6 · Producto: mapa y avisos
- Pestaña "Optimizador" en la app: perfil, curva de velocidad recomendada, deslizador consumo↔tiempo, tabla de avisos.
- Mapa (MapLibre + teselas OSM) coloreado por consigna; exportación GPX/GeoJSON de waypoints.
- Avisos por voz con Web Speech API en el navegador (modo copiloto, sin control del coche).
- Investigación posterior: integración con Android Auto / CarPlay y, a largo plazo, consigna automática al ACC (fuera de alcance mientras no haya autorización y garantías de seguridad; regla 7 de AGENTS.md).

## Trabajo en paralelo propuesto

| Hilo | Alcance | Depende de |
|---|---|---|
| Optimizador (este) | Fases 1, 2 y 5 | — |
| Investigación | Papers, repos y apps de eco-driving / crucero predictivo; parámetros reutilizables | — |
| Perfiles de carreteras | Fase 3, empezando por la A6 | Formato `ProfilePoint` |
| Producto | Fase 6 (UI, mapa, voz) | Fase 1 |

## Riesgos

- **Sin GPS en las sesiones actuales**: la pendiente real de cada muestra no se conoce. Mitigación: alineación por distancia o activar GPS.
- **Modelo lineal**: infravalora el efecto de cambios de marcha y del sistema híbrido. Mitigación: término no lineal en fase 2, siempre con validación cruzada.
- **Seguridad y legalidad**: la banda nunca supera el límite del tramo y los avisos son orientativos. El tráfico real manda.
- **Red del entorno**: algunas fuentes (IGN, OSM) pueden necesitar permiso de red adicional; se documentará cuando ocurra.

## Referencias de partida

- Guzzella & Sciarretta, *Vehicle Propulsion Systems* (línea de Willans, modelo cuasi-estático).
- Hellström et al., "Look-ahead control for heavy trucks to minimize trip time and fuel consumption" (Control Engineering Practice, 2009): programación dinámica sobre perfil de carretera, base del crucero predictivo comercial.
- Sistemas comerciales de crucero predictivo por topografía (camiones y turismos) como referencia funcional.
