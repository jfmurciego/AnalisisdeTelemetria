/**
 * Uso: node --experimental-strip-types scripts/batch-analysis.ts [--set 120] [--title "..."] perfil1.csv perfil2.csv ...
 * Ejecuta el análisis masivo para todos los perfiles y vehículos del catálogo e imprime Markdown.
 */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { analyzeRouteVehicle, renderBatchMarkdown, type RouteVehicleAnalysis } from "../lib/optimizer/batch.ts";
import { buildSegments } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const args = process.argv.slice(2);
let setKph = 120;
let title = "Análisis masivo de consignas";
const files: string[] = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--set") setKph = Number(args[++i]);
  else if (args[i] === "--title") title = args[++i];
  else files.push(args[i]);
}
if (files.length === 0) {
  console.error("Indica al menos un perfil CSV.");
  process.exit(1);
}
const results: RouteVehicleAnalysis[] = [];
for (const file of files) {
  const segments = buildSegments(parseRouteProfileCsv(await readFile(file, "utf8")).points, 200);
  const routeId = basename(file).replace(/\.csv$/, "");
  for (const vehicle of VEHICLE_CATALOG) results.push(analyzeRouteVehicle(routeId, segments, vehicle, REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55, { setKph }));
}
console.log(renderBatchMarkdown(results, title));
