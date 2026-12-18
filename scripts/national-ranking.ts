/**
 * Ranking nacional a partir de resultados JSON de batch-analysis (un vehículo).
 * Une los tramos .partN de una misma vía y sentido sumando energía y tiempo.
 * Uso: node --experimental-strip-types scripts/national-ranking.ts r1.json r2.json ... > ranking.md
 */
import { readFile } from "node:fs/promises";
import type { RouteVehicleAnalysis } from "../lib/optimizer/batch.ts";

const results: RouteVehicleAnalysis[] = [];
for (const file of process.argv.slice(2)) results.push(...(JSON.parse(await readFile(file, "utf8")) as RouteVehicleAnalysis[]));

interface Agg { road: string; direction: string; km: number; climbM: number; brakingKm: number; baseE: number; baseT: number; strat: Map<string, { e: number; t: number }> }
const byKey = new Map<string, Agg>();
for (const r of results) {
  const match = /^([a-z0-9]+)-(increasing|decreasing)/.exec(r.routeId);
  if (!match) continue;
  const key = `${match[1]}-${match[2]}`;
  const agg = byKey.get(key) ?? { road: match[1].toUpperCase().replace(/^(AP|A)(\d+)/, "$1-$2"), direction: match[2] === "increasing" ? "creciente" : "decreciente", km: 0, climbM: 0, brakingKm: 0, baseE: 0, baseT: 0, strat: new Map() };
  agg.km += r.distanceKm;
  agg.climbM += r.climbM;
  agg.brakingKm += r.forcedBrakingKm;
  agg.baseE += r.baseline.energy;
  agg.baseT += r.baseline.timeS;
  for (const s of r.strategies) {
    const cur = agg.strat.get(s.strategy) ?? { e: 0, t: 0 };
    agg.strat.set(s.strategy, { e: cur.e + s.energy, t: cur.t + s.timeS });
  }
  byKey.set(key, agg);
}
const rows = [...byKey.values()];
const unit = results[0]?.energyUnit ?? "L";
const saving = (a: Agg, s: string) => {
  const x = a.strat.get(s);
  return x ? (100 * (a.baseE - x.e)) / a.baseE : NaN;
};
const eurPerHour = (a: Agg, s: string, price: number) => {
  const x = a.strat.get(s);
  return x && x.t - a.baseT > 1 ? (price * (a.baseE - x.e)) / ((x.t - a.baseT) / 3600) : NaN;
};
const f = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d).replace(".", ",") : "—");
const totalKm = rows.reduce((s, r) => s + r.km, 0);
rows.sort((a, b) => saving(b, "+2 % tiempo") - saving(a, "+2 % tiempo"));
const lines = [
  `| Vía | Sentido | km | Desnivel m/km | Frenada forzada km | Fijo 120 (${unit}/100 km) | Mismo tiempo | +2 % tiempo | +5 % tiempo | €/h a +2 % |`,
  "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...rows.map((r) => `| ${r.road} | ${r.direction} | ${f(r.km, 0)} | ${f(r.climbM / r.km, 1)} | ${f(r.brakingKm)} | ${f((100 * r.baseE) / r.km, 2)} | ${f(saving(r, "mismo tiempo"))} % | ${f(saving(r, "+2 % tiempo"))} % | ${f(saving(r, "+5 % tiempo"))} % | ${f(eurPerHour(r, "+2 % tiempo", 1.55), 0)} |`),
];
console.log(`Vías y sentidos: ${rows.length} · ${f(totalKm, 0)} km analizados · vehículo: ${results[0]?.vehicleLabel}\n`);
console.log(lines.join("\n"));
