/**
 * Fuentes abiertas para perfiles viales en España. Solo construyen peticiones: la descarga la hace
 * el CLI (`scripts/import-road-profile.ts`) en la máquina del usuario.
 *
 * | Fuente | Qué aporta | Licencia |
 * |---|---|---|
 * | OpenStreetMap vía Overpass | Eje por calzada, `bridge`/`tunnel`, `maxspeed`, `lanes`, hitos PK | ODbL 1.0 |
 * | IGN API-Coverages (OGC API – Coverages) | MDT 5 m/25 m como CoverageJSON o COG | CC BY 4.0 (scne.es) |
 * | Centro de Descargas CNIG (MDT05/MDT25) | Hojas MTN50 en ASC/GeoTIFF, ETRS89 UTM 29/30/31 | CC BY 4.0 (scne.es) |
 */

export const OVERPASS_DEFAULT_ENDPOINT = "https://overpass-api.de/api/interpreter";
export const IDEE_COVERAGES_ENDPOINT = "https://api-coverages.idee.es";
/** MDT05 peninsular y Baleares (LiDAR 1ª cobertura) en ETRS89/UTM30. */
export const IDEE_DEFAULT_COLLECTION = "EL.ElevationGridCoverage_25830_5_PB";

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
  /** Lon/lat CRS84: [oeste, sur, este, norte]. */
  bbox: [number, number, number, number];
  format?: "json" | "COG";
}

/**
 * Petición OGC API – Coverages (`/collections/{id}/coverage?bbox=…&f=json`). El parámetro `bbox`
 * es el estándar de la especificación; su soporte exacto en el servicio del IGN debe confirmarse
 * en `/openapi` antes de una descarga masiva.
 */
export function buildIdeeCoverageUrl(request: CoverageRequest): string {
  const url = new URL(`${IDEE_COVERAGES_ENDPOINT}/collections/${request.collection ?? IDEE_DEFAULT_COLLECTION}/coverage`);
  url.searchParams.set("bbox", request.bbox.map((value) => value.toFixed(6)).join(","));
  url.searchParams.set("f", request.format ?? "json");
  return url.toString();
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
