# Perfiles altimétricos y consigna de crucero de autovías españolas

Paquete de datos del proyecto *Análisis de Telemetría*. Este fichero va dentro del ZIP publicado en
Zenodo con el nombre `LEEME.md`.

## Qué contiene

| Carpeta o fichero | Qué es |
|---|---|
| `perfiles/<via>-<sentido>.profile.csv` | Perfil detallado, un punto cada 25 m |
| `perfiles/<via>-<sentido>.profile.json` | El mismo perfil con parámetros, fuentes, cobertura, estructuras y avisos |
| `perfiles/<via>-<sentido>.optimizer.csv` | Versión reducida: distancia, altitud y límite |
| `perfiles/copernicus-glo30/` | Perfiles de las radiales calculados solo con Copernicus GLO-30, para comparar |
| `perfiles/catalog-summary.json`, `perfiles/RESUMEN.md` | Resumen por vía: longitud, cotas, desnivel, pendientes y cobertura |
| `mapa/` | Mapa interactivo y sus datos (si se incluye en esta versión) |
| `SHA256SUMS` | Huellas para comprobar la integridad de cada fichero |
| `LICENCIA-DATOS.md` | Licencia (ODbL 1.0) y atribuciones obligatorias |

`<sentido>` es `increasing` (sentido A, el de la calzada continua más larga o el que parte del origen
del catálogo) o `decreasing` (sentido contrario). Las vías largas importadas por partes tienen ficheros
`.partN-pk<PK>.optimizer.csv`.

## Columnas de `profile.csv`

Separador `;`, decimales con punto. La primera línea, que empieza por `#`, describe versión, fuentes y
parámetros.

| Columna | Unidad | Significado |
|---|---|---|
| `distance_m` | m | Distancia recorrida desde el inicio del perfil |
| `pk_km` | km | Punto kilométrico **provisional** (progresiva, no el PK oficial) |
| `latitude`, `longitude` | grados WGS84 | Posición sobre el eje de la calzada |
| `elevation_m` | m | Altitud de la rasante tras corregir estructuras y suavizar |
| `elevation_raw_m` | m | Altitud del modelo del terreno sin corregir |
| `grade_pct` | % | Pendiente en ventana de 200 m (positiva = subida) |
| `structure` | — | `bridge` o `tunnel` cuando el punto está en una estructura |
| `maxspeed_kph` | km/h | Límite según OpenStreetMap; vacío si no consta |
| `lanes` | — | Carriles según OpenStreetMap; vacío si no consta |
| `flags` | — | Marcas de calidad, separadas por `|` |

Un valor vacío significa **dato ausente**, nunca cero.

### Marcas de calidad (`flags`)

| Marca | Significado |
|---|---|
| `PK_EXTRAPOLATED` | PK fuera de los hitos de referencia, extrapolado |
| `ELEVATION_MISSING` | Sin altitud disponible en ese punto |
| `ELEVATION_STRUCTURE_INTERPOLATED` | Altitud sustituida por la recta entre estribos de viaducto o bocas de túnel |
| `STRUCTURE_UNRESOLVED` | Estructura sin apoyo válido; se conserva el terreno |
| `ELEVATION_GRADE_REPAIRED` | Pendiente superior al 8 % tratada como error y reparada |
| `ELEVATION_GRADE_IMPLAUSIBLE` | Pendiente superior al 8 % que no se pudo reparar |

## Método, en resumen

1. Eje de cada calzada desde OpenStreetMap (Overture Maps, 2026-12-16), sin enlaces ni ramales.
2. Remuestreo cada 25 m.
3. Altitud del MDT25 del IGN por interpolación bilineal; Copernicus GLO-30 donde no hay MDT25.
4. Viaductos y túneles sustituidos por la recta entre extremos (margen de 20 m).
5. Pendientes por encima del 8 % (imposibles en autovía) reparadas y marcadas.
6. Suavizado de 100 m y pendiente en ventana de 200 m.

Descripción completa y reproducible en el repositorio: `docs/domain/road-profiles.md`.

## Limitaciones conocidas

- PK provisional: puede diferir varios kilómetros del PK de los hitos.
- A-8 sentido B solo cubre Bilbao–Asturias; A-11 y A-40 son tramos discontinuos; la A-2 llega hasta
  Zaragoza; la A-5 en sentido A empieza en Navalcarnero.
- Copernicus GLO-30 es un modelo de superficie (incluye vegetación y edificios) de 30 m.
- La consigna de velocidad del mapa agrupa el terreno en bloques de al menos 1 km y está en revisión.

## Privacidad

No contiene telemetría real ni trayectos de ninguna persona.
