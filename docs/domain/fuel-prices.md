# Precios de carburantes

Módulo: `lib/context/fuel-prices.ts` · versión `0.1.0` · procedencia: `external`.

## Fuente

Servicio REST público del Ministerio: `https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/` (todas las estaciones) y `.../FiltroProvincia/{IDProvincia}`. Catálogo en datos.gob.es. Respuesta JSON `{ Fecha, ListaEESSPrecio[], Nota, ResultadoConsulta }`.

## Contrato interno

- Precios en €/L con coma decimal → número. Vacío, formato inválido (p. ej. punto decimal) o fuera de [0,3; 5] €/L → ausente y registrado en `rejectedPrices`.
- Coordenadas `Latitud` y `Longitud (WGS84)` con coma decimal; si faltan o son inválidas, la estación se conserva sin coordenadas y no entra en filtros geográficos.
- `sourceTimestamp` conserva la fecha original; `sourceLocalIso` la normaliza sin zona horaria (hora peninsular).

## Funciones

- `parseFuelPriceResponse(json)`: instantánea tipada.
- `summarizePrices(stations, product)`: número de estaciones, mínimo, p10, mediana, media, p90 y máximo.
- `stationsNearRoute(stations, route, corridorKm)`: estaciones a menos de `corridorKm` (haversine) de algún punto de la ruta. La ruta se procesa en local y no sale del navegador.
- `fetchFuelPrices(fetchImpl, filter?)`: descarga explícita con `fetch` inyectado. Nada se descarga automáticamente.

## Uso previsto

`P_f` del modo coste del optimizador: mediana del corredor de la ruta en la fecha del viaje, con p10–p90 como banda de sensibilidad.

## Pendiente

- Confirmar el acceso CORS desde el navegador; si no está permitido, hará falta un paso de descarga en servidor o manual.
- El entorno de desarrollo actual no tiene acceso de red a la fuente; las pruebas usan un fixture sintético con el mismo esquema.
