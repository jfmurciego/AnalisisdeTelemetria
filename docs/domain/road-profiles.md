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

La colección por defecto es `EL.ElevationGridCoverage_4258_25_PB` (MDT25 peninsular y Baleares, ETRS89
geográficas); `EL.ElevationGridCoverage_4258_5_PB` da 5 m con teselas ~50 veces más pesadas. Verificado el
2026-12-18: el servicio acepta `subset=Long(o:e),Lat(s:n)&f=json` (`bbox=` responde 500) y devuelve nula la
columna oeste y la fila sur de cada recorte, por lo que las teselas se piden con 0,0005° de solape.
`scripts/dem/fetch-idee-corridor.ts` descarga el corredor de una carretera a un directorio reutilizable
(Node necesita `NODE_USE_ENV_PROXY=1` detrás de un proxy).

### PK oficiales: IGN IGR-RT

Los puntos kilométricos oficiales salen de la Información Geográfica de Referencia de Redes de Transporte
del IGN, servida por OGC API – Features (`api-features.idee.es`, colección `markerpost`, CC BY 4.0). Cada
hito trae el vial (`localid_vial`, p. ej. `VIAL_LI600000000081` = A-6), el PK entero (`numero`) y la calzada
(`sentidopk`: `inDirection` = calzada de PK creciente, `inOppositeDirection`, `bothDirections`).
`scripts/ign/fetch-markerposts.ts` identifica los viales pegados a la carretera (muestreo cada 15 km, hitos a
< 80 m) y descarga todos sus hitos paginando. En el perfil de cada sentido solo se usan los hitos de su
calzada (o de ambas). La calibración es la misma que con OSM (mayor subsecuencia coherente); los hitos de
viales secundarios que no encajan se rechazan y se cuentan en `sources.pk.rejected`.

Resultado (2026-12-18): las 27 vías tienen PK oficial en ambos sentidos, con entre 79 y 584 anclas por
perfil. Por ejemplo, la A-6 va del PK 6,0 (Moncloa) al 593,2 (Arteixo).

Las carreteras discontinuas (`sections: true` en el catálogo: A-8, A-11 y A-40) generan, además de la
calzada principal, un perfil por cada sección de ≥ 10 km que no se solape con lo ya cubierto, con nombre
`<id>-<sentido>-pk<inicio>-<fin>`.

### Toda la red de alta capacidad y nacionales

`lib/route/profile/catalog.ts` agrupa las vías en catálogos (`roadCatalog(nombre)`):

- `radial` y `main`: las 27 autovías anteriores.
- `other`: 126 autovías y autopistas más, estatales y autonómicas (`SPANISH_OTHER_MOTORWAY_REFS`), todas
  las que tienen ≥ 10 km de calzada con `ref` en Overture 2026-12-16 (p. ej. AP-2, AP-1, A-15, C-25, AP-36,
  CM-42, M-40, M-50, AG-55, EX-A1). Se perfilan con secciones.
- `national`: 39 carreteras nacionales (N-) cuyo vial IGN se identifica con algún tramo referenciado.

Overture solo conserva el `ref` de las vías que pertenecen a una relación de ruta de OSM, y la mayoría de
las N- no la tienen: su trazado llega incompleto. Para reconstruirlo se usan los datos oficiales del IGN:

1. `scripts/ign/fetch-markerposts.ts` identifica el vial IGN de la carretera y descarga sus PK (en vías
   cortas muestrea más denso: al menos ~8 muestras).
2. `scripts/ign/fetch-road-links.ts` descarga la geometría oficial (`roadlink`) de los tramos con hitos.
3. `scripts/ign/tag-roads-from-links.ts` etiqueta con el `ref` las vías trunk/primary de Overture que
   (a) unen hitos consecutivos por el camino más corto de la red, respetando el sentido único de las
   calzadas separadas y con un rodeo máximo de 1,6 veces la diferencia de PK (`tagWaysAlongMilestones`), o
   (b) discurren a ≤ 25 m de la geometría oficial en al menos el 80 % de su longitud
   (`tagWaysAlongReference`). Conserva además la red cercana sin `ref` para que los conectores crucen
   travesías y glorietas.

Así OSM aporta sentidos, puentes, túneles y límites, y el IGN decide qué vías son la carretera. Las
nacionales se generan con `--max-pk-extrapolation 2`: el perfil se recorta a 2 km más allá de los
hitos que confirman la carretera (de cualquier calzada). En calzada única la cadena de un sentido se
ofrece invertida para el otro, y ninguna cadena se une a otra que repite sus vías (media vuelta en una
glorieta). La
descarga del MDT por corredor acepta `--cache-dir` para no repetir las teselas compartidas entre vías.

### Fuentes alternativas (sin Overpass ni IGN)

| Dato | Fuente | Herramienta | Licencia |
|---|---|---|---|
| Eje, estructuras, límites, `ref` | Overture Maps, tema `transportation` (derivado de OSM), bucket público `overturemaps-us-west-2` | `scripts/overture/extract_roads.py` → JSON con forma Overpass | ODbL 1.0 |
| Cota | Copernicus DEM GLO-30 (ESA), bucket público `copernicus-dem-30m` | `scripts/dem/copernicus_corridor.py` → teselas ASC EPSG:4326 a lo largo de la vía | Copernicus (atribución DLR/Airbus/ESA) |

Overture no publica hitos: el sentido se elige con `startNear` (punto cercano al PK 0) y el PK es la
progresiva desde ese origen (`pk.method = distance-offset`, provisional). GLO-30 es un DSM de 30 m: la
reparación de pendientes implausibles (paso 6 bis) es imprescindible con esta fuente.

`scripts/build-road-catalog.ts` genera ambos sentidos de las autovías de `SPANISH_RADIAL_MOTORWAYS`
(`lib/route/profile/catalog.ts`) y un `catalog-summary.json` con longitud, cotas, desnivel acumulado y
percentiles de pendiente. El sentido decreciente arranca junto al final del creciente y toma su longitud
como PK inicial, de modo que ambos comparten escala kilométrica.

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
3 bis. **Conectores.** Si la carretera queda partida (fusiones o tramos sin `ref`, como la
   incorporación de la AP-6 en Adanero), desde el final de cada cadena se busca por Dijkstra, sobre
   todas las vías `motorway|trunk|primary` y sus enlaces, el camino más corto (≤ 5 km) hasta el inicio
   de otra cadena con rumbo compatible. Cada conector se informa en `warnings`.
4. **Remuestreo.** Paso constante (`stepM`, 25 m por defecto) por distancia haversine acumulada.
5. **Cota.** Interpolación bilineal en el MDT (UTM por series de Krüger, ETRS89≈WGS84). Fuera de
   cobertura o con NODATA la cota queda **ausente** (`ELEVATION_MISSING`), nunca cero.
6. **Estructuras.** El MDT es terreno: bajo un viaducto da el fondo del valle y sobre un túnel la
   montaña. Dentro de cada tramo `bridge`/`tunnel` la cota se sustituye por la recta entre muestras
   válidas situadas a `structureMarginM` (20 m) fuera de la estructura. Las muestras afectadas llevan
   `ELEVATION_STRUCTURE_INTERPOLATED`, conservan `elevationRawM` y la estructura queda listada en
   `coverage.structures`. Si falta un estribo, se conserva el terreno y se marca `STRUCTURE_UNRESOLVED`.
6 bis. **Pendientes implausibles.** Con ventana de 100 m, toda pendiente superior a
   `maxPlausibleGradePct` (8 % por defecto, por encima del máximo de proyecto de una autovía) se trata
   como estructura sin etiquetar o desajuste MDT/eje: el tramo se ensancha 50 m y, si hace falta, hasta
   3 km, y se sustituye por la recta entre apoyos que sí cumple el máximo. Se marca
   `ELEVATION_GRADE_REPAIRED` y se lista en `coverage.gradeRepairs`; si no hay recta válida,
   `ELEVATION_GRADE_IMPLAUSIBLE` y se conserva la cota.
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

## Primeros resultados (Overture 2026-12-16 + MDT25 IGN, respaldo GLO-30)

El MDT25 del IGN y GLO-30 coinciden en la A-6 con diferencia mediana de 0,4–0,6 m (p5–p95 ±2 m). El
desnivel acumulado con el IGN es 1–4 % menor (GLO-30 es un DSM con más ruido). GLO-30 solo rellena las
muestras sin dato del IGN (conectores fuera del corredor descargado).

| Autovía | Creciente | Decreciente | Cota máx. | Contraste |
|---|---|---|---|---|
| A-1 Madrid–Burgos | 244,5 km | 244,0 km | 1 435 m | Somosierra 1 444 m |
| A-2 Madrid–Zaragoza | 325,0 km | 326,3 km | 1 215 m | |
| A-3 Madrid–Valencia | 346,9 km | 346,7 km | 971 m | |
| A-4 Madrid–Cádiz | 517,4 km | 517,4 km | 814 m | Despeñaperros |
| A-5 Madrid–Badajoz | 375,3 km | 401,7 km | 673 m | creciente empieza en Navalcarnero |
| A-6 Madrid–A Coruña | 588,8 km | 589,3 km | 1 307 m | Manzanal ≈1 230 m, Piedrafita ≈1 100 m |

Con `--catalog main` se añaden 21 vías no radiales (`SPANISH_MAIN_MOTORWAYS`): A-7, AP-7, A-8, A-23,
A-31, A-52, A-62, A-66, A-92, A-30, A-43, A-44, A-45, A-49, A-50, A-67, AP-68, AP-9, A-22, A-11 y A-40.
Sin `origin`, el sentido `increasing` es el de la calzada continua más larga. Los desniveles de ambos
sentidos son simétricos (subida de uno ≈ bajada del otro, con diferencias < 3 % en casi todas). La A-8 en
sentido B queda en 256 km por fragmentación de OSM en Asturias y Lugo.

Los perfiles generados están fuera de Git (carpeta compartida del proyecto `perfiles-carreteras/`).
La A-2 se interrumpe en Zaragoza en OSM; la A-5 creciente pierde los primeros ~26 km urbanos
(Madrid–Navalcarnero) porque los tramos con `ref` no conectan en ≤ 5 km.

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
