# Changelog

El formato sigue Keep a Changelog y el proyecto usa Semantic Versioning.

## [Unreleased]

### Added

- Importador de perfiles altimétricos por carretera y sentido (`lib/route/profile/`): OSM (calzadas, viaductos, túneles, límites, hitos PK) + MDT del IGN/CNIG (CoverageJSON y ASCII Grid).
- Referenciación lineal progresiva ↔ PK con filtrado de hitos incoherentes y marcas de extrapolación.
- Corrección explícita de la cota en viaductos y túneles, suavizado sin relleno de huecos y exportación CSV/JSON `road-profile-v0.1.0`.
- CLI `scripts/import-road-profile.ts` y autovía sintética XS-6 con fixtures regenerables.
- Adaptador al CSV del optimizador (`distance_m;elevation_m;speed_limit_kph`).
- Fuentes de respaldo: extractor de Overture Maps y recorte de Copernicus DEM GLO-30.
- PK oficiales del IGN (IGR-RT, `markerpost` de api-features.idee.es) por calzada y sentido: `scripts/ign/fetch-markerposts.ts`, `ignMarkerPostsToMilestones` y la opción `--pk-root` del catálogo.
- Perfiles por secciones para carreteras discontinuas (A-8, A-11 y A-40) y A-8 completa con su tramo AP-8.
- Descarga del MDT del IGN por corredor (`scripts/dem/fetch-idee-corridor.ts`) con la sintaxis `subset=Long(),Lat()` verificada y solape entre teselas.
- Conectores entre tramos sin `ref`, reparación explícita de pendientes implausibles y catálogo de autovías radiales (`scripts/build-road-catalog.ts`).
- Catálogos `other` (126 autovías y autopistas estatales y autonómicas más) y `national` (39 carreteras N-), seleccionables con `roadCatalog()`.
- Reconstrucción del trazado de carreteras sin `ref` en Overture a partir de los PK y la geometría oficial del IGN (`tagWaysAlongMilestones`, `tagWaysAlongReference`, `scripts/ign/fetch-road-links.ts`, `scripts/ign/tag-roads-from-links.ts`).
- Caché compartida de teselas del MDT (`--cache-dir`) y filtro `--ref-pattern` en el extractor de Overture.

### Fixed

- El servicio de hitos del IGN devuelve a veces `NaN` (JSON inválido): se lee como ausente y el hito se descarta.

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
