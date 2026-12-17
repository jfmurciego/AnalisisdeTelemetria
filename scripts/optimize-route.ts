/**
 * Uso: node --experimental-strip-types scripts/optimize-route.ts <perfil.csv> [precio €/L] [valor tiempo €/h] [min km/h] [max km/h]
 * Imprime comparación con consigna fija, sweet spot, frontera de Pareto y avisos.
 */
import { readFile } from "node:fs/promises";
import { GENERIC_COMPACT_HEV, neutralGradePct } from "../lib/model/vehicle-physics.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";
import { buildSegments, constantSpeedPlan, forcedBrakingSegments, optimizeSpeedProfile, optimizeWithTimeBudget, paretoFrontier } from "../lib/optimizer/speed-profile.ts";
import { breakEvenValueOfTime, speedCostTable } from "../lib/optimizer/sweet-spot.ts";
import { buildSpeedCues } from "../lib/optimizer/cues.ts";

const [file, priceArg, votArg, minArg, maxArg] = process.argv.slice(2);
if (!file) {
  console.error("Falta el perfil CSV.");
  process.exit(1);
}
const price = Number(priceArg ?? 1.55);
const vot = Number(votArg ?? 0);
const band = { minKph: Number(minArg ?? 100), maxKph: Number(maxArg ?? 120) };
const vehicle = GENERIC_COMPACT_HEV;
const { points, rejectedRows } = parseRouteProfileCsv(await readFile(file, "utf8"));
if (rejectedRows.length) console.warn(`Filas descartadas: ${rejectedRows.join(", ")}`);
const segments = buildSegments(points, 200);
const objective = { fuelPriceEurPerL: price, valueOfTimeEurPerH: vot };
const fmt = (n: number, d = 2) => n.toFixed(d);

const baseline = constantSpeedPlan(vehicle, segments, band.maxKph, objective);
const optimal = optimizeSpeedProfile(vehicle, segments, band, objective);
const budget = optimizeWithTimeBudget(vehicle, segments, band, price, baseline.totals.timeS, 2);

console.log(`Modelo: ${vehicle.label}`);
console.log(`Ruta: ${fmt(baseline.totals.distanceM / 1000, 1)} km, ${segments.length} tramos · precio ${price} €/L · VdT ${vot} €/h`);
for (const [name, plan] of [["Consigna fija " + band.maxKph, baseline], ["Óptimo VdT", optimal], ["Óptimo +2 % tiempo", budget]] as const) {
  console.log(`${name.padEnd(22)} ${fmt(plan.totals.fuelL, 3)} L  ${fmt(plan.totals.consumptionL100)} L/100  ${fmt(plan.totals.timeS / 60, 1)} min  media ${fmt(plan.totals.averageSpeedKph, 1)} km/h  neto ${fmt(plan.totals.netFuelL, 3)} L  coste ${fmt(price * plan.totals.netFuelL + (vot * plan.totals.timeS) / 3600)} €`);
}
console.log(`VdT implícito del presupuesto +2 %: ${fmt(budget.impliedValueOfTimeEurPerH, 1)} €/h`);

const sweet = speedCostTable(vehicle, { fuelPriceEurPerL: price, valueOfTimeEurPerH: vot, minKph: 80, maxKph: 130 });
console.log(`Sweet spot en llano (80–130): mínimo coste a ${sweet.minTotalCost.speedKph} km/h (${fmt(sweet.minTotalCost.consumptionL100)} L/100)`);
console.log(`VdT de indiferencia 110→120: ${fmt(breakEvenValueOfTime(vehicle, 110, 120, price), 1)} €/h · 120→130: ${fmt(breakEvenValueOfTime(vehicle, 120, 130, price), 1)} €/h`);

const forced = forcedBrakingSegments(vehicle, segments, band.maxKph);
console.log(`Pendiente neutra a ${band.maxKph}: ${fmt(neutralGradePct(vehicle, band.maxKph))} % · tramos con frenada forzada: ${fmt((forced.length * 200) / 1000, 1)} km`);

console.log("\nFrontera consumo–tiempo:");
for (const p of paretoFrontier(vehicle, segments, band, price)) console.log(`  VdT ${String(p.valueOfTimeEurPerH).padStart(4)} €/h → ${fmt(p.fuelL, 3)} L, ${fmt(p.timeS / 60, 1)} min, ${fmt(p.averageSpeedKph, 1)} km/h`);

console.log("\nAvisos (plan +2 % tiempo):");
for (const cue of buildSpeedCues(budget.segments)) console.log(`  km ${fmt(cue.announceAtM / 1000, 1)}: ${cue.voiceText}`);
