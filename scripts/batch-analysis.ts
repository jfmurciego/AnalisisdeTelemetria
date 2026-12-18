/**
 * Uso:
 *   node --experimental-strip-types scripts/batch-analysis.ts [--set 120] [--segment 200] [--vehicles id1,id2] [--title "..."] [--json salida.json] perfil1.csv ...
 *   node --experimental-strip-types scripts/batch-analysis.ts --from-json parte1.json parte2.json [--title "..."]
 * Ejecuta el análisis masivo para todos los perfiles y vehículos del catálogo e imprime Markdown.
 * Con --json guarda los resultados para combinarlos después (útil para repartir rutas entre procesos).
 */
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { analyzeRouteVehicle, renderBatchMarkdown, type RouteVehicleAnalysis } from "../lib/optimizer/batch.ts";
import { buildSegments } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const args = process.argv.slice(2);
let setKph = 120;
let segmentM = 200;
let title = "Análisis masivo de consignas";
let jsonOut: string | undefined;
let fromJson = false;
let vehicleIds: string[] | undefined;
const files: string[] = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--set") setKph = Number(args[++i]);
  else if (args[i] === "--segment") segmentM = Number(args[++i]);
  else if (args[i] === "--title") title = args[++i];
  else if (args[i] === "--json") jsonOut = args[++i];
  else if (args[i] === "--from-json") fromJson = true;
  else if (args[i] === "--vehicles") vehicleIds = args[++i].split(",");
  else files.push(args[i]);
}
if (files.length === 0) {
  console.error("Indica al menos un perfil CSV o JSON.");
  process.exit(1);
}
const results: RouteVehicleAnalysis[] = [];
for (const file of files) {
  if (fromJson) {
    results.push(...(JSON.parse(await readFile(file, "utf8")) as RouteVehicleAnalysis[]));
    continue;
  }
  const segments = buildSegments(parseRouteProfileCsv(await readFile(file, "utf8")).points, segmentM);
  const routeId = basename(file).replace(/\.optimizer\.csv$|\.csv$/, "");
  for (const vehicle of VEHICLE_CATALOG.filter((v) => !vehicleIds || vehicleIds.includes(v.id))) {
    results.push(analyzeRouteVehicle(routeId, segments, vehicle, REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55, { setKph }));
    console.error(`${routeId} · ${vehicle.id} listo`);
  }
}
if (jsonOut) await writeFile(jsonOut, JSON.stringify(results));
else console.log(renderBatchMarkdown(results, title));
