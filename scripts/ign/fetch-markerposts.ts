/**
 * Descarga los PK oficiales (IGN IGR-RT, colección `markerpost`) de las carreteras del catálogo.
 * 1) Muestrea la geometría de la vía cada ~`sample-km` y pide los hitos de un bbox pequeño.
 * 2) Identifica los viales IGN cuyos hitos están pegados a la vía (≥ 2 muestras).
 * 3) Descarga todos los hitos de esos viales, paginando, y los guarda en `<out-dir>/<id>.geojson`.
 *
 *   NODE_USE_ENV_PROXY=1 node --experimental-strip-types scripts/ign/fetch-markerposts.ts \
 *     --osm data/exports/overture/es-motorways.overpass.json --out-dir data/exports/ign-pk [--catalog all] [--only a6]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  buildMarkerPostUrl,
  extractRoadWays,
  haversineM,
  rankVials,
  roadCatalog,
  type IgnFeatureCollection,
  type IgnMarkerPostFeature,
  type OverpassResponse,
} from "../../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    osm: { type: "string" },
    "out-dir": { type: "string", default: "data/exports/ign-pk" },
    catalog: { type: "string", default: "all" },
    only: { type: "string", multiple: true },
    "sample-km": { type: "string", default: "15" },
    force: { type: "boolean", default: false },
  },
});
if (!values.osm) {
  console.error("Uso: fetch-markerposts --osm f.json [--out-dir dir] [--catalog radial|main|other|national|all] [--only a6]");
  process.exit(64);
}

async function getJson(url: string): Promise<IgnFeatureCollection> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        // El servicio emite a veces `NaN` (JSON inválido) en propiedades o coordenadas: se trata
        // como nulo y se descartan los hitos sin coordenadas válidas.
        const collection = JSON.parse((await response.text()).replace(/([:[,]\s*)NaN\b/g, "$1null")) as IgnFeatureCollection;
        collection.features = collection.features.filter((feature) => !feature.geometry || feature.geometry.coordinates.slice(0, 2).every((value) => Number.isFinite(value)));
        return collection;
      }
      if (attempt >= 3 || (response.status < 500 && response.status !== 429)) throw new Error(`${url} → HTTP ${response.status}`);
    } catch (error) {
      if (attempt >= 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** attempt));
  }
}

const osm = JSON.parse(await readFile(values.osm, "utf8")) as OverpassResponse;
const catalog = roadCatalog(values.catalog as string);
await mkdir(values["out-dir"] as string, { recursive: true });

for (const road of catalog) {
  if (values.only && !values.only.includes(road.id)) continue;
  const outPath = join(values["out-dir"] as string, `${road.id}.geojson`);
  if (!values.force && (await access(outPath).then(() => true, () => false))) continue;
  const points = extractRoadWays(osm, { refs: road.refs }).flatMap((way) => (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : [])));
  // Muestras espaciadas al menos `sample-km` entre sí (más densas en vías cortas: ≥ ~8 muestras).
  let lengthKm = 0;
  for (const way of extractRoadWays(osm, { refs: road.refs })) {
    const geometry = (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : []));
    for (let i = 1; i < geometry.length; i += 1) lengthKm += haversineM(geometry[i - 1], geometry[i]) / 1000;
  }
  const spacingKm = Math.min(Number(values["sample-km"]), Math.max(1.5, lengthKm / 2 / 8));
  const centers: typeof points = [];
  for (const point of points) if (centers.every((center) => haversineM(center, point) > spacingKm * 1000)) centers.push(point);
  const samples = [];
  for (const center of centers) {
    const d = 0.01;
    samples.push({ center, posts: await getJson(buildMarkerPostUrl({ bbox: [center.longitude - d, center.latitude - d, center.longitude + d, center.latitude + d], limit: 1000 })) });
  }
  // El hito más cercano puede estar a ~1 km del punto muestreado: se mide contra la vía, no contra el centro.
  const nearRoad = samples.map((sample) => ({
    center: sample.center,
    posts: {
      ...sample.posts,
      features: sample.posts.features.filter((feature) => {
        if (!feature.geometry) return false;
        const [longitude, latitude] = feature.geometry.coordinates;
        return points.some((point) => Math.abs(point.latitude - latitude) < 0.002 && Math.abs(point.longitude - longitude) < 0.002 && haversineM(point, { latitude, longitude }) < 80);
      }),
    },
  }));
  const vials = rankVials(nearRoad.map((sample) => ({ ...sample, center: sample.center })), () => 0, Infinity, Math.max(2, Math.floor(centers.length * 0.05)));
  const features: IgnMarkerPostFeature[] = [];
  for (const { vialId } of vials) {
    for (let offset = 0; ; offset += 1000) {
      const page = await getJson(buildMarkerPostUrl({ vialId, offset, limit: 1000 }));
      features.push(...page.features);
      if (page.features.length < 1000) break;
    }
  }
  await writeFile(outPath, JSON.stringify({ type: "FeatureCollection", vials, features }));
  const pks = features.map((feature) => feature.properties.numero ?? 0);
  console.error(`${road.label}: ${centers.length} muestras, viales ${vials.map((v) => `${v.vialId}(${v.hits})`).join(", ")}, ${features.length} hitos, PK ${Math.min(...pks)}–${Math.max(...pks)}`);
}
