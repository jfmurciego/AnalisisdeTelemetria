# Changelog

El formato sigue Keep a Changelog y el proyecto usa Semantic Versioning.

## [Unreleased]

### Added

- Modelo físico de carga en carretera con línea de Willans y crédito de regeneración híbrida (`lib/model/vehicle-physics.ts`).
- Calibración por mínimos cuadrados de `CdA`, `Crr`, `η` y `P_base` con muestras estables (`lib/model/calibration.ts`).
- Optimizador de consigna por tramos con programación dinámica: modos valor del tiempo, presupuesto de tiempo y frontera de Pareto.
- Sweet spot de velocidad estacionaria y valor del tiempo de indiferencia entre consignas.
- Avisos de consigna suavizados y redactados para voz.
- Lector de perfiles `distance_m;elevation_m;speed_limit_kph`, script `scripts/optimize-route.ts` y perfil sintético de puerto.
- Ventanas estables de telemetría para calibración y curva empírica consumo–velocidad por clases de 5 km/h.
- Pendiente neutra, tramos de frenada forzada, banda de consigna `[set − 8, límite]` e inercia rotacional.
- Script local `scripts/calibrate-from-telemetry.ts`: curva empírica y calibración provisional con sesiones privadas, solo agregados.
- Calibración con η fijado cuando no hay variación de pendiente (sesiones sin GPS).
- Panel "Optimizador de consigna" en la app: carga de perfil CSV, modos consumo / equilibrio / tiempo, precio, consigna, perfil y consigna recomendada frente a crucero fijo, avisos con lectura por voz (Web Speech API, local).
- Término cuadrático de Willans (k₂·P²) en el modelo y en la calibración iterativa: subir más despacio pasa a tener valor cuando el motor pierde rendimiento a alta carga.
- Catálogo de vehículos genéricos (utilitario gasolina, diésel, SUV, híbrido, eléctrico en kWh).
- Análisis masivo (`lib/optimizer/batch.ts`, `scripts/batch-analysis.ts`) e informe sintético `docs/analysis/analisis-sintetico.md`.
- `scripts/route-cues.ts`: plan y avisos de una ruta con PK y coordenadas (CSV y GeoJSON), a partir de los perfiles del importador.
- Informe de las radiales A-1 a A-6 (`docs/analysis/radiales.md`).
- Ranking nacional (`scripts/national-ranking.ts`) e informe de 27 autovías (`docs/analysis/autovias-espana.md`); `--vehicles` en el análisis masivo.
- Auditoría de metodología (`docs/analysis/auditoria-metodologia.md`): codo de alta carga en el modelo, tramos adaptativos por rasante (celdas de 100 m), banda amplia, límite legal como capa configurable y avisos detallados.
- Plan de trabajo por fases (`docs/plan/plan-de-trabajo.md`) y ADR 0007.
- Planificador de consigna de crucero por tramo en 27 autovías y autopistas, ambos sentidos (`tools/speed-map/`): selección arriba de vía, sentido, desde, hasta, coche y criterio (consumo, tiempo o coste €); deslizador de velocidad con consumo, tiempo, coste y sweet spot al momento; tramos por cambio de rasante sobre celdas de 50 m y programación dinámica por tramo (núcleo único `lib/optimizer/cruise-plan.ts` v0.5.0, empaquetado para la página con `scripts/build-speed-map-engine.ts`; consignas de al menos 300 m); mapa base claro con ciudades y pueblos, mapa clicable con ficha por punto, perfil de altitud enlazado y modo navegador con avisos por voz. Perfil "Tu Kia" calibrado (catálogo 0.2) por defecto, con aviso fuera del rango medido. Flujo manual de GitHub Pages (`.github/workflows/pages-mapa.yml`, `docs/despliegue-mapa.md`).
- App de conducción instalable (`tools/speed-map/conducir.html`, `sw.js`, `manifest.webmanifest`): GPS en vivo que sitúa en la vía y el sentido, consigna grande, siguiente cambio con distancia, PK oficial y pueblo, avisos por voz de cambios de 2 km/h o más, pantalla siempre encendida, descarga de vías para usar sin conexión y simulación. El índice de capas incluye la caja de cada vía (`bbox`) y las secciones de vías discontinuas.
- `lib/optimizer/speed-map.ts` (v0.1.0) y `scripts/build-speed-map.ts`: capa de mapa por ruta con cota, pendiente fina de 50 m (`grade50`), municipios cercanos con población (`snapPlaces`), barrido de consigna fija y sweet spot del viaje completo.

### Fixed

- La velocidad de entrada se limita al límite del primer tramo (los perfiles reales empiezan en zonas a 80).
- Los avisos por límite de velocidad se emiten siempre, sin filtros de espaciado: la consigna anunciada nunca supera el límite del tramo.

## [0.3.0] - 2026-09-14

### Added

- Reconstrucción temporal con rejilla configurable, procedencia temporal y caducidad por señal.
- Segmentación automática de discontinuidades de adquisición superiores a 30 segundos.
- Cobertura efectiva por señal y métricas trazables por segmento.
- Validación de registros largos antes de calcular métricas.
- Informe web por segmento con distancia, gasolina, consumo y estado eléctrico.
- Pruebas sintéticas de discontinuidad, antigüedad, oscilación de acumuladores y valores imposibles.

### Changed

- Distancia y gasolina usan diferencias de acumuladores entre extremos y reconciliación independiente.
- El catálogo reconoce `Calculated instant fuel rate` y pasa a `0.3.0`.

### Fixed

- Impedida la suma de incrementos positivos en acumuladores oscilantes, que podía multiplicar artificialmente distancia y combustible.

## [0.2.0] - 2026-09-13

### Added

- Ingesta de registros largos Car Scanner sin pérdida de PIDs desconocidos.
- Catálogo Kia versionado con alias, unidades, procedencia y campo canónico.
- Inventario por sesión y puertas de capacidad para gasolina, HV, regeneración y GPS.
- Evidencia agregada y no geográfica de la línea base privada.
- Pruebas sintéticas para campos entrecomillados, filas inválidas y cobertura insuficiente.

## [0.1.0] - 2026-09-11

### Added

- Estructura profesional inicial del repositorio.
- Aplicación web con carga local de CSV Car Scanner.
- Modelo canónico, reglas de calidad y métricas energéticas básicas.
- Pendiente mediante ventana configurable y recomendador provisional.
- Documentación, ADR, fixtures sintéticos y quality gate.
