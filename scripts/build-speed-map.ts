/**
 * Genera los datos del mapa de velocidad óptima (una ruta y sentido por fichero).
 *
 * Uso:
 *   node --experimental-strip-types scripts/build-speed-map.ts <dir-perfiles> <dir-salida> [a1-increasing ...] [--places municipios.json] [--plans]
 * Por defecto solo escribe geometría, pendiente, límite y localidades: el mapa calcula
 * consumo, tiempo y consignas en el navegador. Con --plans añade los planes precalculados.
 * `--places`: JSON [[nombre, lat, lon, población?], ...] (p. ej. centroides municipales de es-atlas con el padrón del INE).
 * Lee <ruta>.optimizer.csv (o sus trozos <ruta>.partN-pk<PK>.optimizer.csv) y
 * <ruta>.profile.csv (salida de import-road-profile) y escribe <dir-salida>/<ruta>.json.
 * Los trozos se recolocan en la distancia del perfil buscando el PK de su nombre;
 * el hueco entre trozos, si lo hay, queda sin tramos (no se interpola).
 * Los datos generados no se versionan en Git.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { buildSegments, type RoadSegment } from "../lib/optimizer/speed-profile.ts";
import { buildRouteLayer, snapPlaces, type GeoProfilePoint } from "../lib/optimizer/speed-map.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  argv.splice(i, value === undefined || value.startsWith("--") ? 1 : 2);
  return value ?? "";
};
const placesPath = flag("--places");
const withPlans = argv.includes("--plans");
const [inDir, outDir, ...only] = argv.filter((a) => a !== "--plans");
const places: [string, number, number, number?][] = placesPath ? JSON.parse(await readFile(placesPath, "utf8")) : [];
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
  const [di, pi, lai, loi, ei] = ["distance_m", "pk_km", "latitude", "longitude", "elevation_m"].map((h) => header.indexOf(h));
  if (di < 0 || lai < 0 || loi < 0) throw new Error("El perfil requiere distance_m, latitude y longitude.");
  return rows.slice(1).map((l) => {
    const c = l.split(";");
    const pk = pi >= 0 && c[pi] !== "" ? Number(c[pi]) : undefined;
    const elevation = ei >= 0 && c[ei] !== "" ? Number(c[ei]) : undefined;
    return { distanceM: Number(c[di]), latitude: Number(c[lai]), longitude: Number(c[loi]), pkKm: pk, elevationM: elevation };
  });
}

const files = (await readdir(inDir)).filter((f) => f.endsWith(".optimizer.csv"));
const routeOf = (f: string) => f.replace(".optimizer.csv", "").replace(/\.part\d+-pk[\d.]+$/, "");
function partOrder(f: string): number {
  return Number(/\.part(\d+)-/.exec(f)?.[1] ?? 0);
}

/** Distancia del perfil cuyo PK es el más cercano al indicado, sin retroceder respecto a `fromM`. */
function distanceAtPk(geo: GeoProfilePoint[], pk: number, fromM: number): number {
  let best: GeoProfilePoint | undefined;
  for (const p of geo) if (p.distanceM >= fromM - 1 && p.pkKm !== undefined && Number.isFinite(p.pkKm) && (!best || Math.abs(p.pkKm - pk) < Math.abs((best.pkKm as number) - pk))) best = p;
  return best?.distanceM ?? fromM;
}

const routes = only.length ? only : [...new Set(files.map(routeOf))].sort();
const vehicles = withPlans ? VEHICLE_CATALOG.map((vehicle) => ({ vehicle, price: REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55 })) : [];
for (const id of routes) {
  const started = Date.now();
  const [road, direction] = id.split("-");
  const geo = parseGeo(await readFile(join(inDir, `${id}.profile.csv`), "utf8"));
  const parts = files.filter((f) => routeOf(f) === id).sort((a, b) => partOrder(a) - partOrder(b));
  const segments: RoadSegment[] = [];
  const grade50: number[] = [];
  for (const part of parts) {
    const { points, rejectedRows } = parseRouteProfileCsv(await readFile(join(inDir, part), "utf8"));
    if (rejectedRows.length) console.warn(`${part}: ${rejectedRows.length} filas descartadas`);
    const pk = /-pk([\d.]+)\.optimizer\.csv$/.exec(part)?.[1];
    const offset = pk === undefined ? 0 : distanceAtPk(geo, Number(pk), segments.length ? segments[segments.length - 1].startM + segments[segments.length - 1].lengthM : 0);
    const cells = buildSegments(points, 50);
    for (const s of buildSegments(points, 200)) {
      segments.push({ ...s, index: segments.length, startM: s.startM + offset });
      // Cuatro celdas de 50 m por tramo de 200 m; si el último es más corto, se repite la última celda.
      const inside = cells.filter((c) => c.startM >= s.startM - 1e-6 && c.startM < s.startM + s.lengthM - 1e-6);
      for (let k = 0; k < 4; k += 1) grade50.push(Math.round((inside[Math.min(k, inside.length - 1)]?.gradePct ?? s.gradePct) * 10) / 10);
    }
  }
  const layer = buildRouteLayer({ routeId: id, label: labels[road] ?? road.toUpperCase(), direction }, segments, geo, vehicles);
  layer.grade50 = grade50;
  if (places.length) layer.places = snapPlaces(layer.lat, layer.lon, places);
  await writeFile(join(outDir, `${id}.json`), JSON.stringify(layer));
  console.log(`${id}: ${segments.length} tramos, ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

// Índice de rutas disponibles en la salida (incluye las generadas en otras ejecuciones).
const index: { id: string; road: string; direction: string; label: string; km: number; bbox: number[] }[] = [];
const sections: { base: string; direction: string; a: number; b: number; road: string; label: string }[] = [];
// Las vías discontinuas van en secciones (<vía>-<sentido>-pk<desde>-<hasta>): cada sección es una vía más del selector.
for (const f of (await readdir(outDir)).filter((f) => /-(increasing|decreasing)(-pk[\d.]+-[\d.]+)?\.json$/.test(f)).sort()) {
  const layer = JSON.parse(await readFile(join(outDir, f), "utf8"));
  const section = /-pk([\d.]+)-([\d.]+)$/.exec(layer.routeId);
  const base = layer.routeId.split("-")[0];
  let road = base;
  let label = layer.label;
  if (section) {
    // La sección del otro sentido que se solapa con esta comparte entrada en el selector.
    const [a, b] = [Number(section[1]), Number(section[2])];
    const twin = sections.find((x) => x.base === base && x.direction !== layer.direction && Math.min(b, x.b) - Math.max(a, x.a) > 0.5 * (b - a));
    road = twin ? twin.road : `${base}-pk${section[1]}-${section[2]}`;
    label = twin ? twin.label : `${layer.label} · PK ${section[1]}–${section[2]}`;
    sections.push({ base, direction: layer.direction, a, b, road, label });
  }
  // Caja [latMín, lonMín, latMáx, lonMáx] para que la app de conducción cargue solo las vías cercanas al GPS.
  const lats = (layer.lat as (number | null)[]).filter((x): x is number => x != null);
  const lons = (layer.lon as (number | null)[]).filter((x): x is number => x != null);
  const bbox = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)].map((x) => Math.round(x * 1e4) / 1e4);
  index.push({ id: layer.routeId, road, direction: layer.direction, label, km: Math.round(layer.grade.length * layer.segmentLengthM / 100) / 10, bbox });
}
await writeFile(join(outDir, "index.json"), JSON.stringify(index));
