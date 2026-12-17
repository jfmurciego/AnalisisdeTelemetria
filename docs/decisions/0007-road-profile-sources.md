# ADR-0007: perfiles viales desde OSM + MDT del IGN

- Estado: aceptada
- Fecha: 2026-12-17

## Contexto

El optimizador necesita la rasante por sentido y por PK de carreteras españolas. No existe un
servicio abierto que entregue directamente el perfil longitudinal oficial por PK.

## Decisión

- Geometría, estructuras, límites y PK desde OpenStreetMap (Overpass), por calzada.
- Cota desde el MDT05 del IGN (API-Coverages o descargas CNIG), muestreada sobre la calzada.
- Viaductos y túneles corregidos de forma explícita y marcada; huecos de MDT ausentes, no rellenados.
- Implementación sin dependencias nuevas (ASCII Grid y CoverageJSON); GeoTIFF se convierte con GDAL.
- Los perfiles reales se generan en local y se guardan en `data/exports/` (fuera de Git).

## Consecuencias

La calidad del PK depende del mapeo de hitos en OSM y se informa por perfil. Las licencias ODbL y
CC BY 4.0 exigen atribución en cualquier producto derivado. Un cambio de reglas incrementa
`ROAD_PROFILE_VERSION`.
