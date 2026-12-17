# Perfiles altimétricos de carreteras

Versión: `road-profile-v0.1.0`. Código: `lib/route/profile/`. CLI: `scripts/import-road-profile.ts`.

## Objetivo

Obtener, para una carretera española y un sentido de circulación, una serie ordenada por progresiva con
posición, punto kilométrico (PK), cota de rasante, pendiente y atributos de vía. La salida alimenta el
contrato `RoutePoint` (`lib/domain/types.ts`) que usan el gradiente, el modelo físico y el optimizador.

## Fuentes

| Dato | Fuente | Acceso | Licencia |
|---|---|---|---|
| Eje por calzada, viaductos, túneles, `maxspeed`, `lanes` | OpenStreetMap | Overpass API (`buildOverpassQuery`) | ODbL 1.0, atribución "© OpenStreetMap contributors" |
| Hitos kilométricos | OpenStreetMap `highway=milestone` + `distance` | Misma consulta, radio 80 m | ODbL 1.0 |
| Cota del terreno | IGN MDT05 (LiDAR) | API-Coverages OGC (`api-coverages.idee.es`, CoverageJSON) | CC BY 4.0, "© Instituto Geográfico Nacional" |
| Cota del terreno (offline) | CNIG MDT05/MDT25 por hoja MTN50 | Centro de Descargas; ASC o GeoTIFF → `gdal_translate -of AAIGrid` | CC BY 4.0 |

La colección por defecto es `EL.ElevationGridCoverage_25830_5_PB` (peninsular y Baleares, 5 m, ETRS89/UTM30).
La sintaxis `bbox=` + `f=json` es la de OGC API – Coverages; debe confirmarse en `/openapi` del servicio
antes de una descarga masiva, y `--idee-collection` permite cambiar a una colección de 25 m.

## Procedimiento

1. **Filtrado OSM.** Vías `motorway|trunk|primary` cuyo `ref` (separado por `;`) coincide exactamente
   con alguna referencia pedida. Se excluyen siempre los `*_link`. `XS-6` no captura `XS-60`.
2. **Ensamblado.** Cada vía se orienta según `oneway` (`motorway` implica sentido único; `-1` invierte).
   Las vías se encadenan por nodo compartido eligiendo el menor giro (≤ 60°) y, en extremos sin nodo
   común, por proximidad ≤ 30 m (la unión se registra como aviso). Resultan una o más cadenas por calzada.
3. **PK.** Los hitos se proyectan sobre cada cadena; se descartan los que distan > 60 m, se conserva el
   más cercano entre duplicados y se busca la mayor subsecuencia monótona con ΔPK/Δd ∈ [0,7; 1,4].
   El sentido (`increasing`/`decreasing`) se infiere de esa subsecuencia. Se elige la cadena más larga
   cuyo sentido coincide con el pedido. Entre anclas se interpola; fuera, se extrapola con pendiente
   unitaria y la muestra lleva `PK_EXTRAPOLATED`. Sin hitos, `method = distance-offset` y aviso.
4. **Remuestreo.** Paso constante (`stepM`, 25 m por defecto) por distancia haversine acumulada.
5. **Cota.** Interpolación bilineal en el MDT (UTM por series de Krüger, ETRS89≈WGS84). Fuera de
   cobertura o con NODATA la cota queda **ausente** (`ELEVATION_MISSING`), nunca cero.
6. **Estructuras.** El MDT es terreno: bajo un viaducto da el fondo del valle y sobre un túnel la
   montaña. Dentro de cada tramo `bridge`/`tunnel` la cota se sustituye por la recta entre muestras
   válidas situadas a `structureMarginM` (20 m) fuera de la estructura. Las muestras afectadas llevan
   `ELEVATION_STRUCTURE_INTERPOLATED`, conservan `elevationRawM` y la estructura queda listada en
   `coverage.structures`. Si falta un estribo, se conserva el terreno y se marca `STRUCTURE_UNRESOLVED`.
7. **Suavizado.** Media móvil centrada de `smoothingWindowM` (100 m) dentro de tramos contiguos.
8. **Pendiente.** `calculateWindowedGrade` (ADR-0003) con `gradeWindowM` (200 m) sobre cada tramo
   contiguo de `toRoutePointSegments`. Un hueco de MDT parte el tramo.

## Salida

`RoadProfile` (JSON) con versión, parámetros, fuentes y licencias, longitud, PK inicial y final,
cobertura, estructuras, cadenas alternativas, avisos y muestras. `profileToCsv` produce:

```
# road-profile-v0.1.0; refs=…; direction=…; step_m=…; smoothing_m=…; grade_window_m=…; elevation=…; pk=…; © OpenStreetMap contributors (ODbL-1.0)
distance_m;pk_km;latitude;longitude;elevation_m;elevation_raw_m;grade_pct;structure;maxspeed_kph;lanes;flags
```

Las celdas ausentes van vacías. `toRoutePointSegments` devuelve `RoutePoint[][]` con `gradePct`.

Para el optimizador (`scripts/optimize-route.ts`), el CLI escribe además `<prefijo>.optimizer.csv` con
`distance_m;elevation_m;speed_limit_kph` (adaptador `toOptimizerSegments`); si hay huecos de MDT escribe un
fichero por tramo contiguo (`.partN-pkX.optimizer.csv`) con la distancia relativa al inicio del tramo.

## Uso para la A-6

```bash
node --experimental-strip-types scripts/import-road-profile.ts \
  --ref A-6 --ref AP-6 --direction increasing \
  --fetch-osm --save-osm data/exports/roads/a6.overpass.json \
  --fetch-idee --out data/exports/roads/a6-creciente
# Sentido A Coruña → Madrid reutilizando la respuesta OSM:
node --experimental-strip-types scripts/import-road-profile.ts \
  --ref A-6 --ref AP-6 --direction decreasing \
  --osm data/exports/roads/a6.overpass.json --fetch-idee --out data/exports/roads/a6-decreciente
```

`increasing` es el sentido de PK creciente (salida de Madrid). Se incluye `AP-6` porque el tramo de
peaje Villalba–Adanero lleva esa referencia; si sus hitos usan otra numeración, el calibrador los
rechazará como incoherentes (`sources.pk.rejected`) y ese tramo se interpolará entre anclas A-6.
Revise `warnings` y `alternativeChains`: una carretera fragmentada en OSM produce varias cadenas.

## Limitaciones conocidas

- La rasante en estructuras es una recta: no reproduce acuerdos verticales dentro de viaductos largos.
- Los desmontes y terraplenes que el MDT05 LiDAR no recoge bien (obras posteriores a la captura)
  aparecen como terreno original; el suavizado reduce pero no elimina este sesgo.
- Calzadas separadas a gran distancia (variantes) generan cotas distintas por sentido: es correcto.
- La consulta Overpass de toda España para una autovía larga puede tardar minutos; use `--save-osm`.

## Validación

`tests/road-profile.test.ts` usa la autovía ficticia XS-6 (`tests/helpers/synthetic-road.ts`): terreno
analítico, viaducto sobre un valle de −40 m, túnel bajo una loma de +70 m, tramo con `oneway=-1` y
doble `ref`, ramal y carretera homónima que deben ignorarse, hitos en formatos `104+000` y `106,0`,
un hito imposible y otro de otra carretera. `scripts/generate-road-fixtures.ts` regenera los ficheros
de `tests/fixtures/road/` y la prueba comprueba que coinciden con el generador.
