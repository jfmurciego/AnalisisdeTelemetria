/**
 * Genera el plan de consignas y los avisos de una ruta, con coordenadas si se
 * aporta el perfil detallado (*.profile.csv del importador de carreteras).
 *
 * Uso:
 *   node --experimental-strip-types scripts/route-cues.ts <ruta.optimizer.csv> [--profile ruta.profile.csv]
 *        [--vehicle generic-compact-hev] [--set 120] [--budget 2 | --vot 15] [--out prefijo]
 * Con --out escribe <prefijo>.cues.csv y <prefijo>.cues.geojson (fuera de Git); si no, imprime en consola.
 */
import { readFile, writeFile } from "node:fs/promises";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { buildSpeedCues } from "../lib/optimizer/cues.ts";
import { buildSegments, constantSpeedPlan, cruiseBand, optimizeSpeedProfile, optimizeWithTimeBudget } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = args[0];
const vehicle = VEHICLE_CATALOG.find((v) => v.id === (opt("--vehicle") ?? "generic-compact-hev"));
if (!file || !vehicle) {
  console.error("Uso: route-cues.ts <ruta.optimizer.csv> [--vehicle id] ...");
  process.exit(1);
}
const setKph = Number(opt("--set") ?? 120);
const price = REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55;
const segments = buildSegments(parseRouteProfileCsv(await readFile(file, "utf8")).points, 200);
const band = cruiseBand(setKph, 8);
const baseline = constantSpeedPlan(vehicle, segments, setKph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
const vot = opt("--vot");
const plan = vot !== undefined
  ? optimizeSpeedProfile(vehicle, segments, band, { fuelPriceEurPerL: price, valueOfTimeEurPerH: Number(vot) })
  : optimizeWithTimeBudget(vehicle, segments, band, price, baseline.totals.timeS, Number(opt("--budget") ?? 2));
const cues = buildSpeedCues(plan.segments);

// Coordenadas por interpolación lineal sobre el perfil detallado.
let locate: (m: number) => { lat?: number; lon?: number; pk?: number } = () => ({});
const profilePath = opt("--profile");
if (profilePath) {
  const rows = (await readFile(profilePath, "utf8")).split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const header = rows[0].split(";");
  const [di, pi, lai, loi] = ["distance_m", "pk_km", "latitude", "longitude"].map((h) => header.indexOf(h));
  const pts = rows.slice(1).map((l) => l.split(";").map(Number)).map((c) => ({ d: c[di], pk: c[pi], lat: c[lai], lon: c[loi] }));
  locate = (m) => {
    let lo = 0;
    let hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].d <= m) lo = mid;
      else hi = mid;
    }
    const a = pts[lo];
    const b = pts[hi];
    const f = b.d > a.d ? Math.min(1, Math.max(0, (m - a.d) / (b.d - a.d))) : 0;
    return { lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon), pk: a.pk + f * (b.pk - a.pk) };
  };
}

const unit = vehicle.energyUnit ?? "L";
const summary = `${vehicle.label}: fijo ${setKph} → ${baseline.totals.netFuelL.toFixed(2)} ${unit}, ${(baseline.totals.timeS / 60).toFixed(1)} min · plan → ${plan.totals.netFuelL.toFixed(2)} ${unit} (${((100 * (plan.totals.netFuelL - baseline.totals.netFuelL)) / baseline.totals.netFuelL).toFixed(1)} %), ${(plan.totals.timeS / 60).toFixed(1)} min (${((100 * (plan.totals.timeS - baseline.totals.timeS)) / baseline.totals.timeS).toFixed(1)} %) · ${cues.length} avisos`;
const out = opt("--out");
if (!out) {
  console.log(summary);
  for (const c of cues) console.log(`km ${(c.announceAtM / 1000).toFixed(1)}: ${c.voiceText}`);
} else {
  const csv = ["announce_km;change_km;pk_km;latitude;longitude;from_kph;target_kph;action;reason;voice_text"];
  const features = cues.map((c) => {
    const loc = locate(c.announceAtM);
    csv.push([(c.announceAtM / 1000).toFixed(2), (c.changeAtM / 1000).toFixed(2), loc.pk?.toFixed(2) ?? "", loc.lat?.toFixed(6) ?? "", loc.lon?.toFixed(6) ?? "", c.fromKph, c.targetKph, c.action, c.reason, `"${c.voiceText}"`].join(";"));
    return { type: "Feature", geometry: loc.lat !== undefined ? { type: "Point", coordinates: [loc.lon, loc.lat] } : null, properties: { announceKm: c.announceAtM / 1000, targetKph: c.targetKph, action: c.action, text: c.voiceText } };
  });
  await writeFile(`${out}.cues.csv`, csv.join("\n") + "\n");
  await writeFile(`${out}.cues.geojson`, JSON.stringify({ type: "FeatureCollection", properties: { summary, model: vehicle.id, source: "assumed" }, features }));
  console.log(summary);
}
