import type { Milestone } from "./osm.ts";

/**
 * Puntos kilométricos oficiales de la Información Geográfica de Referencia de Redes de Transporte
 * (IGR-RT) del IGN, servidos por OGC API – Features en `api-features.idee.es`, colección
 * `markerpost` (INSPIRE TN MarkerPost). Licencia CC BY 4.0 "© Instituto Geográfico Nacional".
 *
 * Verificado el 2026-12-18: cada hito trae `localid_vial` (identificador del vial, p. ej.
 * `VIAL_LI600000000081` para la A-6), `numero` (PK entero en km), `sentidopk`
 * (`inDirection` = calzada de PK creciente, `inOppositeDirection`, `bothDirections`) y geometría
 * puntual con cota. Los viales ferroviarios empiezan por `FFCC_` y se descartan.
 */

export const IGN_FEATURES_ENDPOINT = "https://api-features.idee.es";

export interface IgnMarkerPostFeature {
  type: "Feature";
  id?: string;
  properties: {
    localid_vial: string;
    numero: number | null;
    sentidopk?: string | null;
    id_pk?: number;
    localid_tramo?: string;
    tipo_porpk?: number | null;
  };
  geometry: { type: "Point"; coordinates: number[] } | null;
}

export interface IgnFeatureCollection {
  type: "FeatureCollection";
  features: IgnMarkerPostFeature[];
  links?: Array<{ rel: string; href: string }>;
  numberMatched?: number;
}

export function buildMarkerPostUrl(options: { vialId?: string; bbox?: [number, number, number, number]; limit?: number; offset?: number }): string {
  const url = new URL(`${IGN_FEATURES_ENDPOINT}/collections/markerpost/items`);
  url.searchParams.set("f", "json");
  url.searchParams.set("limit", String(options.limit ?? 1000));
  if (options.offset) url.searchParams.set("offset", String(options.offset));
  if (options.vialId) url.searchParams.set("localid_vial", options.vialId);
  if (options.bbox) url.searchParams.set("bbox", options.bbox.map((value) => value.toFixed(6)).join(","));
  return url.toString();
}

function carriageway(sentido: string | null | undefined): Milestone["carriageway"] {
  const value = (sentido ?? "").split("/").pop();
  if (value === "inDirection") return "forward";
  if (value === "inOppositeDirection") return "backward";
  if (value === "bothDirections") return "both";
  return undefined;
}

/** Convierte hitos IGR-RT de carretera en `Milestone`. Descarta ferrocarril y PK nulos. */
export function ignMarkerPostsToMilestones(collection: IgnFeatureCollection, ref?: string): Milestone[] {
  return collection.features.flatMap((feature) => {
    const { properties, geometry } = feature;
    if (!geometry || properties.numero === null || properties.numero === undefined) return [];
    if (!properties.localid_vial?.startsWith("VIAL_")) return [];
    const [longitude, latitude] = geometry.coordinates;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || !Number.isFinite(properties.numero)) return [];
    return [
      {
        nodeId: properties.id_pk ?? Number.NaN,
        latitude,
        longitude,
        pkKm: properties.numero,
        ref: ref ?? properties.localid_vial,
        carriageway: carriageway(properties.sentidopk),
        source: "ign-igr-rt" as const,
      },
    ];
  });
}

/**
 * Viales IGN que acompañan a una carretera: cuenta, en muestras a lo largo de su geometría, los
 * hitos de cada vial a menos de `maxOffsetM`, y devuelve los que aparecen en ≥ `minHits` muestras.
 */
export function rankVials(
  samples: Array<{ center: { latitude: number; longitude: number }; posts: IgnFeatureCollection }>,
  distance: (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => number,
  maxOffsetM = 80,
  minHits = 2,
): Array<{ vialId: string; hits: number }> {
  const hits = new Map<string, number>();
  for (const sample of samples) {
    const seen = new Set<string>();
    for (const feature of sample.posts.features) {
      if (!feature.geometry || !feature.properties.localid_vial?.startsWith("VIAL_")) continue;
      const [longitude, latitude] = feature.geometry.coordinates;
      if (distance({ latitude, longitude }, sample.center) <= maxOffsetM) seen.add(feature.properties.localid_vial);
    }
    for (const vial of seen) hits.set(vial, (hits.get(vial) ?? 0) + 1);
  }
  return [...hits.entries()].filter(([, count]) => count >= minHits).map(([vialId, count]) => ({ vialId, hits: count })).sort((a, b) => b.hits - a.hits);
}
