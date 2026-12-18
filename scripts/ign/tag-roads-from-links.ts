/**
 * Etiqueta con su `ref` las vías OSM/Overture de cada carretera del catálogo a partir de datos
 * oficiales del IGN y escribe una respuesta tipo Overpass con solo las vías etiquetadas, lista
 * para `build-road-catalog.ts --osm`:
 *  1) PK (`<pk-dir>/<id>.geojson`): camino más corto en la red entre hitos consecutivos.
 *  2) Enlaces IGR-RT (`<links-dir>/<id>.links.geojson`, opcional): vías pegadas a su geometría.
 *
 *   node --experimental-strip-types scripts/ign/tag-roads-from-links.ts \
 *     --osm data/exports/overture/es-trunk-primary.overpass.json --pk-dir data/exports/ign-pk-n \
 *     [--links-dir data/exports/ign-links] --catalog national --out data/exports/overture/es-national-tagged.overpass.json
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  ignMarkerPostsToMilestones,
  roadCatalog,
  tagWaysAlongMilestones,
  tagWaysAlongReference,
  type IgnFeatureCollection,
  type LatLon,
  type OverpassResponse,
  type OverpassWay,
} from "../../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    osm: { type: "string" },
    "links-dir": { type: "string" },
    "pk-dir": { type: "string" },
    catalog: { type: "string", default: "national" },
    only: { type: "string", multiple: true },
    out: { type: "string" },
    "max-offset": { type: "string", default: "25" },
    context: { type: "boolean", default: true },
  },
});
if (!values.osm || !(values["links-dir"] || values["pk-dir"]) || !values.out) {
  console.error("Uso: tag-roads-from-links --osm f.json --pk-dir dir [--links-dir dir] --out f.json [--catalog national]");
  process.exit(64);
}

type Geometry = { type: "LineString"; coordinates: number[][] } | { type: "MultiLineString"; coordinates: number[][][] } | null;

let osm = JSON.parse(await readFile(values.osm, "utf8")) as OverpassResponse;
const tagged = new Set<number>();
for (const road of roadCatalog(values.catalog as string)) {
  if (values.only && !values.only.includes(road.id)) continue;
  const notes: string[] = [];
  if (values["pk-dir"]) {
    const pk = await readFile(join(values["pk-dir"], `${road.id}.geojson`), "utf8").then((text) => JSON.parse(text) as IgnFeatureCollection & { vials?: Array<{ vialId: string; hits: number }> }, () => undefined);
    if (pk) {
      const best = Math.max(0, ...(pk.vials ?? []).map((vial) => vial.hits));
      const vials = new Set((pk.vials ?? []).filter((vial) => vial.hits >= best / 2).map((vial) => vial.vialId));
      const milestones = ignMarkerPostsToMilestones(pk).filter((milestone) => vials.has(milestone.ref ?? ""));
      const result = tagWaysAlongMilestones(osm, milestones, road.refs[0]);
      osm = result.osm;
      notes.push(`PK: ${result.linkedPairs}/${result.pairs} pares enlazados, ${result.matchedWays} vías nuevas`);
    }
  }
  const path = values["links-dir"] ? join(values["links-dir"], `${road.id}.links.geojson`) : undefined;
  const links = path ? await readFile(path, "utf8").then((text) => JSON.parse(text) as { features: Array<{ geometry: Geometry }> }, () => undefined) : undefined;
  if (links) {
    const lines: LatLon[][] = links.features.flatMap(({ geometry }) => {
      if (!geometry) return [];
      const parts = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
      return parts.map((part) => part.filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])).map(([longitude, latitude]) => ({ latitude, longitude })));
    });
    const result = tagWaysAlongReference(osm, lines, road.refs[0], { maxOffsetM: Number(values["max-offset"]) });
    osm = result.osm;
    notes.push(`enlaces: ${result.matchedWays} vías nuevas`);
  }
  for (const element of osm.elements) if (element.type === "way" && (element.tags?.ref ?? "").split(";").includes(road.refs[0])) tagged.add(element.id);
  console.error(`${road.label}: ${notes.join("; ") || "sin datos IGN"}`);
}
// Además de las vías etiquetadas se conserva la red cercana (celdas de 0,01° que tocan), para que
// los conectores del importador puedan cruzar travesías, glorietas y enlaces sin `ref`.
const cell = (p: { lat: number; lon: number }) => `${Math.floor(p.lat / 0.01)}:${Math.floor(p.lon / 0.01)}`;
const touched = new Set<string>();
for (const element of osm.elements) if (element.type === "way" && tagged.has(element.id)) for (const p of (element as OverpassWay).geometry ?? []) if (p) touched.add(cell(p));
const elements = osm.elements.filter(
  (element) => element.type === "way" && (tagged.has(element.id) || (values.context && ((element as OverpassWay).geometry ?? []).some((p) => p && touched.has(cell(p))))),
) as OverpassWay[];
await writeFile(values.out, JSON.stringify({ ...osm, generator: `${osm.generator ?? ""} + IGN IGR-RT roadlink (CC BY 4.0)`, elements }));
console.error(`${elements.length} vías → ${values.out}`);
