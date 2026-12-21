/**
 * Genera el plan de consignas y los avisos de una ruta, con coordenadas si se
 * aporta el perfil detallado (*.profile.csv del importador de carreteras).
 *
 * Uso:
 *   node --experimental-strip-types scripts/route-cues.ts <ruta.optimizer.csv> [--profile ruta.profile.csv]
 *        [--vehicle generic-compact-hev] [--set 120] [--band 90-130] [--budget 2 | --vot 15]
 *        [--legal] [--detail] [--fixed-200] [--decide-with id] [--from-km a] [--to-km b] [--out prefijo]
 * --from-km/--to-km recortan la ruta por la distancia del fichero (km desde su origen), p. ej. para
 *   simular solo La Bañeza–Madrid dentro de la A-6 completa. Los avisos conservan el PK real.
 * --decide-with: decide el plan con otro modelo (p. ej. la envolvente convexa del Kia, estable
 *   para la programación dinámica) y lo mide con --vehicle (el que reproduce el consumo real).
 * Por defecto: tramos adaptativos por rasante y sin límites de velocidad: la referencia y el plan
 * dependen solo de la física. El conductor aplica el límite como hace con el GPS.
 * --legal recorta referencia y plan al límite de cada tramo (capa opcional).
 * --detail usa avisos detallados (2 km/h, 400 m) para revisar el plan.
 * Con --out escribe <prefijo>.cues.csv y <prefijo>.cues.geojson (fuera de Git); si no, imprime en consola.
 */
import { readFile, writeFile } from "node:fs/promises";
import { KIA_PROFILES, REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { buildSpeedCues, DETAILED_CUE_OPTIONS } from "../lib/optimizer/cues.ts";
import { buildAdaptiveSegments, buildSegments, constantSpeedPlan, evaluatePlan, optimizeSpeedProfile, optimizeWithTimeBudget } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = args[0];
const vehicle = [...VEHICLE_CATALOG, ...KIA_PROFILES].find((v) => v.id === (opt("--vehicle") ?? "generic-compact-hev"));
if (!file || !vehicle) {
  console.error("Uso: route-cues.ts <ruta.optimizer.csv> [--vehicle id] ...");
  process.exit(1);
}
const setKph = Number(opt("--set") ?? 120);
const price = REFERENCE_ENERGY_PRICES[vehicle.id] ?? 1.55;
const fromM = Number(opt("--from-km") ?? 0) * 1000;
const toM = opt("--to-km") === undefined ? Infinity : Number(opt("--to-km")) * 1000;
const points = parseRouteProfileCsv(await readFile(file, "utf8"))
  .points.filter((p) => p.distanceM >= fromM && p.distanceM <= toM)
  .map((p) => ({ ...p, distanceM: p.distanceM - fromM }));
if (points.length < 2) {
  console.error("El recorte --from-km/--to-km deja menos de dos puntos.");
  process.exit(1);
}
const routeKm = (points[points.length - 1].distanceM - points[0].distanceM) / 1000;
const legal = args.includes("--legal");
const routePoints = legal ? points : points.map((p) => ({ ...p, speedLimitKph: undefined }));
const segments = args.includes("--fixed-200") ? buildSegments(routePoints, 200) : buildAdaptiveSegments(routePoints);
const [bandMin, bandMax] = (opt("--band") ?? `${setKph - 8}-${setKph}`).split("-").map(Number);
const band = { minKph: bandMin, maxKph: bandMax, entrySpeedKph: setKph, respectLegalLimits: legal };
const decider = [...VEHICLE_CATALOG, ...KIA_PROFILES].find((v) => v.id === (opt("--decide-with") ?? vehicle.id)) ?? vehicle;
const baseline = constantSpeedPlan(vehicle, segments, setKph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
const decideBaseline = constantSpeedPlan(decider, segments, setKph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
const vot = opt("--vot");
const decided = vot !== undefined
  ? optimizeSpeedProfile(decider, segments, band, { fuelPriceEurPerL: price, valueOfTimeEurPerH: Number(vot) })
  : optimizeWithTimeBudget(decider, segments, band, price, decideBaseline.totals.timeS, Number(opt("--budget") ?? 2));
const plan = decider === vehicle ? decided : evaluatePlan(vehicle, decided, { fuelPriceEurPerL: price, valueOfTimeEurPerH: Number(vot ?? 0) }, setKph);
const cues = buildSpeedCues(plan.segments, args.includes("--detail") ? DETAILED_CUE_OPTIONS : {});

// Coordenadas por interpolación lineal sobre el perfil detallado.
let locate: (m: number) => { lat?: number; lon?: number; pk?: number } = () => ({});
const profilePath = opt("--profile");
if (profilePath) {
  const rows = (await readFile(profilePath, "utf8")).split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const header = rows[0].split(";");
  const [di, pi, lai, loi] = ["distance_m", "pk_km", "latitude", "longitude"].map((h) => header.indexOf(h));
  const pts = rows.slice(1).map((l) => l.split(";").map(Number)).map((c) => ({ d: c[di], pk: c[pi], lat: c[lai], lon: c[loi] }));
  locate = (rel) => {
    const m = rel + fromM;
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
const speeds = plan.segments.map((sg) => sg.speedKph);
const summary = `${legal ? "[CON LÍMITES] " : ""}${vehicle.label}${decider === vehicle ? "" : ` (decidido con ${decider.label})`} · ${routeKm.toFixed(1)} km · banda ${bandMin}–${bandMax} · ${segments.length} tramos · consigna ${Math.min(...speeds)}–${Math.max(...speeds)} km/h: fijo ${setKph} → ${baseline.totals.netFuelL.toFixed(2)} ${unit}, ${(baseline.totals.timeS / 60).toFixed(1)} min · plan → ${plan.totals.netFuelL.toFixed(2)} ${unit} (${((100 * (plan.totals.netFuelL - baseline.totals.netFuelL)) / baseline.totals.netFuelL).toFixed(1)} %), ${(plan.totals.timeS / 60).toFixed(1)} min (${((100 * (plan.totals.timeS - baseline.totals.timeS)) / baseline.totals.timeS).toFixed(1)} %) · ${cues.length} avisos`;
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
  const planCsv = ["start_km;length_m;grade_pct;speed_limit_kph;target_kph;latitude;longitude"];
  for (const sg of plan.segments) {
    const loc = locate(sg.startM);
    planCsv.push([(sg.startM / 1000).toFixed(2), sg.lengthM.toFixed(0), sg.gradePct.toFixed(2), sg.speedLimitKph ?? "", sg.speedKph, loc.lat?.toFixed(6) ?? "", loc.lon?.toFixed(6) ?? ""].join(";"));
  }
  await writeFile(`${out}.plan.csv`, planCsv.join("\n") + "\n");
  await writeFile(`${out}.cues.geojson`, JSON.stringify({ type: "FeatureCollection", properties: { summary, model: vehicle.id, source: "assumed" }, features }));
  console.log(summary);
}
