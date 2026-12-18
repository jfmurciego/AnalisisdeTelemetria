/**
 * Fuentes abiertas para perfiles viales en España. Solo construyen peticiones: la descarga la hace
 * el CLI (`scripts/import-road-profile.ts`) en la máquina del usuario.
 *
 * | Fuente | Qué aporta | Licencia |
 * |---|---|---|
 * | OpenStreetMap vía Overpass | Eje por calzada, `bridge`/`tunnel`, `maxspeed`, `lanes`, hitos PK | ODbL 1.0 |
 * | IGN API-Coverages (OGC API – Coverages) | MDT 5 m/25 m como CoverageJSON o COG | CC BY 4.0 (scne.es) |
 * | Overture Maps (AWS) | Respaldo de OSM sin hitos | ODbL 1.0 |
 * | Copernicus DEM GLO-30 (AWS) | Respaldo del MDT, DSM 30 m | Copernicus |
 * | Centro de Descargas CNIG (MDT05/MDT25) | Hojas MTN50 en ASC/GeoTIFF, ETRS89 UTM 29/30/31 | CC BY 4.0 (scne.es) |
 */

export const OVERPASS_DEFAULT_ENDPOINT = "https://overpass-api.de/api/interpreter";
export const IDEE_COVERAGES_ENDPOINT = "https://api-coverages.idee.es";
/**
 * MDT25 peninsular y Baleares en ETRS89 geográficas (derivado del LiDAR). Con paso de muestreo de
 * 25 m es suficiente y cada tesela pesa ~50× menos que la de 5 m (`EL.ElevationGridCoverage_4258_5_PB`).
 */
export const IDEE_DEFAULT_COLLECTION = "EL.ElevationGridCoverage_4258_25_PB";

export interface OverpassQueryOptions {
  refs: string[];
  highways?: string[];
  /** Radio de búsqueda de hitos alrededor de las vías (m). */
  milestoneRadiusM?: number;
  /** Limitar a un área ISO3166-1 (por defecto ES). */
  countryIso?: string;
  /** Alternativa al país: bbox sur,oeste,norte,este. */
  bbox?: [number, number, number, number];
  timeoutS?: number;
}

function escapeRegex(value: string): string {
  // Overpass QL usa escapes estilo C: una barra de regex se escribe doble.
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&");
}

export function buildOverpassQuery(options: OverpassQueryOptions): string {
  const highways = options.highways ?? ["motorway", "trunk", "primary"];
  const refPattern = `(^|;) *(${options.refs.map(escapeRegex).join("|")}) *(;|$)`;
  const scope = options.bbox ? `(${options.bbox.join(",")})` : "(area.country)";
  const area = options.bbox ? "" : `area["ISO3166-1"="${options.countryIso ?? "ES"}"][admin_level=2]->.country;\n`;
  return [
    `[out:json][timeout:${options.timeoutS ?? 300}];`,
    area.trimEnd(),
    `way["highway"~"^(${highways.join("|")})$"]["ref"~"${refPattern}"]${scope}->.road;`,
    `node(around.road:${options.milestoneRadiusM ?? 80})["highway"="milestone"]->.pk;`,
    "(.road;.pk;);",
    "out body geom;",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface CoverageRequest {
  collection?: string;
  /**
   * Margen añadido a cada lado (grados). El servicio devuelve nula la primera columna (oeste) y la
   * última fila (sur) de cada recorte: sin solape, las muestras junto a la costura quedan sin cota.
   */
  padDeg?: number;
  /** Lon/lat CRS84: [oeste, sur, este, norte]. */
  bbox: [number, number, number, number];
  format?: "json" | "COG";
}

/**
 * Petición OGC API – Coverages al IGN. Verificado el 2026-12-18: el servicio (pygeoapi) acepta
 * `subset=Long(oeste:este),Lat(sur:norte)` en las colecciones EPSG:4258 y devuelve CoverageJSON con
 * ejes x/y, CRS84 y `axisNames: ["y","x"]`; `bbox=` responde HTTP 500.
 */
export function buildIdeeCoverageUrl(request: CoverageRequest): string {
  const pad = request.padDeg ?? 0.0005;
  const [west, south, east, north] = [request.bbox[0] - pad, request.bbox[1] - pad, request.bbox[2] + pad, request.bbox[3] + pad].map((value) => value.toFixed(6));
  const collection = request.collection ?? IDEE_DEFAULT_COLLECTION;
  return `${IDEE_COVERAGES_ENDPOINT}/collections/${collection}/coverage?subset=Long(${west}:${east}),Lat(${south}:${north})&f=${request.format ?? "json"}`;
}

/** Teselas lon/lat de `sizeDeg` que cubren los puntos, con margen, para descargar MDT por trozos. */
export function coverageTiles(points: Array<{ latitude: number; longitude: number }>, sizeDeg = 0.02, marginDeg = 0.002): Array<[number, number, number, number]> {
  const keys = new Set<string>();
  for (const point of points) {
    for (const dLat of [-marginDeg, 0, marginDeg]) {
      for (const dLon of [-marginDeg, 0, marginDeg]) {
        keys.add(`${Math.floor((point.longitude + dLon) / sizeDeg)}:${Math.floor((point.latitude + dLat) / sizeDeg)}`);
      }
    }
  }
  return [...keys]
    .map((key) => key.split(":").map(Number))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([x, y]) => [x * sizeDeg, y * sizeDeg, (x + 1) * sizeDeg, (y + 1) * sizeDeg]);
}
