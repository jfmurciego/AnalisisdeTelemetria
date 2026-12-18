/**
 * Genera los datos del mapa de velocidad óptima (una ruta y sentido por fichero).
 *
 * Uso:
 *   node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> <dir-salida> [a1-increasing ...]
 * Lee <ruta>.optimizer.csv y <ruta>.profile.csv (salida de import-road-profile) y
 * escribe <dir-salida>/<ruta>.json. Los datos generados no se versionan en Git.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { buildSegments } from "../lib/optimizer/speed-profile.ts";
import { buildRouteLayer, type GeoProfilePoint } from "../lib/optimizer/speed-map.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const [inDir, outDir, ...only] = process.argv.slice(2);
if (!inDir || !outDir) {
  console.error("Uso: build-speed-map.ts <dir-perfiles> <dir-salida> [rutas...]");
  process.exit(1);
}
await mkdir(outDir, { recursive: true });
const labels: Record<string, string> = {};
try {
  const catalog = JSON.parse(await readFile(join(inDir, "catalog-summary.json"), "utf8"));
  for (const [id, road] of Object.entries<{ label: string }>(catalog.roads)) labels[id] = road.label;
} catch {
  // Sin catálogo se usa el identificador como etiqueta.
}

function parseGeo(text: string): GeoProfilePoint[] {
  const rows = text.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const header = rows[0].split(";");
  const [di, pi, lai, loi] = ["distance_m", "pk_km", "latitude", "longitude"].map((h) => header.indexOf(h));
  if (di < 0 || lai < 0 || loi < 0) throw new Error("El perfil requiere distance_m, latitude y longitude.");
  return rows.slice(1).map((l) => {
    const c = l.split(";");
    const pk = pi >= 0 && c[pi] !== "" ? Number(c[pi]) : undefined;
    return { distanceM: Number(c[di]), latitude: Number(c[lai]), longitude: Number(c[loi]), pkKm: pk };
  });
}

const routes = only.length ? only : (await readdir(inDir)).filter((f) => f.endsWith(".optimizer.csv")).map((f) => f.replace(".optimizer.csv", "")).sort();
const vehicles = VEHICLE_CATALOG.map((vehicle) => ({ vehicle, price: REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55 }));
for (const id of routes) {
  const started = Date.now();
  const [road, direction] = id.split("-");
  const { points, rejectedRows } = parseRouteProfileCsv(await readFile(join(inDir, `${id}.optimizer.csv`), "utf8"));
  if (rejectedRows.length) console.warn(`${id}: ${rejectedRows.length} filas descartadas`);
  const segments = buildSegments(points, 200);
  const geo = parseGeo(await readFile(join(inDir, `${id}.profile.csv`), "utf8"));
  const layer = buildRouteLayer({ routeId: id, label: labels[road] ?? road.toUpperCase(), direction }, segments, geo, vehicles);
  await writeFile(join(outDir, `${id}.json`), JSON.stringify(layer));
  console.log(`${id}: ${segments.length} tramos, ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
