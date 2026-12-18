# ADR-0014: GeoParquet para lotes, PMTiles para el mapa y API opcional

- Estado: propuesta
- Fecha: 2026-12-18

## Contexto

Para toda la red hay unos 13 millones de puntos de perfil por sentido más los planes por coche y referencia. El mapa de la v0.3 carga JSON por vía y sentido. Queremos un sistema barato, reproducible y que se pueda alojar sin servidor.

## Decisión

1. Cada vía y sentido produce GeoParquet (perfil, rasantes, plan fino, acciones) con la versión de código y de fuentes en los metadatos.
2. El mapa se sirve como teselas vectoriales PMTiles en alojamiento estático y se dibuja con MapLibre.
3. Una API de consulta por `(vía, sentido, PK)` o posición es opcional y solo para el navegador; puede leer directamente los Parquet.
4. PostGIS solo se usa durante la conflación y el control de calidad.
5. Los datos generados no se versionan en Git; se archivan por versión (ADR-0015).

## Consecuencias

- Se sustituye Leaflet y los JSON por vía por MapLibre + PMTiles cuando haya más de las 27 vías actuales.
- El pipeline necesita GDAL/DuckDB en local o en CI para producir Parquet y teselas.
