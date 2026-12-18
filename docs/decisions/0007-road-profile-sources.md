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

## Addendum 2026-12-18: fuentes de respaldo

Cuando Overpass o el IGN no son accesibles se usan Overture Maps (OSM republicado en AWS) y el
Copernicus DEM GLO-30. Ambas son oficiales y abiertas, pero sin hitos y con un DSM de 30 m: el PK es
provisional y la rasante necesita la reparación de pendientes implausibles. En cuanto haya acceso al
MDT05 del IGN y a Overpass, los perfiles se regeneran con esas fuentes y se comparan.

## Addendum 2026-12-18 (2): el IGN decide qué es la carretera

- El PK de todas las vías sale de los hitos IGR-RT del IGN. En las nacionales (trazado reconstruido)
  el perfil se recorta a 2 km más allá del primer y último hito de cualquiera de las calzadas
  (`--max-pk-extrapolation 2`), porque fuera de ese rango la cadena suele haber salido de la carretera
  por un conector. En autovías no se recorta: la extrapolación cubre tramos sin hitos (rondas,
  accesos urbanos) y queda marcada con `PK_EXTRAPOLATED`.
- Las carreteras cuyo `ref` no llega a Overture (casi todas las N-) se reconstruyen con datos del IGN:
  camino más corto en la red OSM entre hitos consecutivos y vías pegadas a la geometría `roadlink`.
  OSM sigue aportando sentidos, puentes, túneles y límites.
- Una cadena nunca se une a otra que repite sus vías (sería un cambio de sentido en una glorieta). En
  calzada única la cadena inversa se ofrece como candidata del otro sentido.
