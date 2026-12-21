/**
 * Análisis masivo: para cada (ruta, vehículo) compara el crucero fijo con
 * estrategias optimizadas y resume ahorro, tiempo y € por hora.
 *
 * Métricas por estrategia, frente al crucero fijo a `setKph` (limitado por tramo):
 *   ahorro_%      = 100 · (E_fijo − E_estrategia) / E_fijo        (energía neta, L o kWh)
 *   Δt_%          = 100 · (t_estrategia − t_fijo) / t_fijo
 *   €/h_perdida   = precio · (E_fijo − E_estrategia) / (t_estrategia − t_fijo)
 * El último indica cuánto "te pagan" por cada hora extra: compáralo con tu valor del tiempo.
 */

import type { VehiclePhysicsParams } from "../model/vehicle-physics.ts";
import { neutralGradePct } from "../model/vehicle-physics.ts";
import { constantSpeedPlan, cruiseBand, optimizeSpeedProfile, optimizeWithTimeBudget, type RoadSegment, type SpeedPlan } from "./speed-profile.ts";

export const BATCH_ANALYSIS_VERSION = "0.1.0";

export interface StrategyResult {
  strategy: string;
  energy: number;
  timeS: number;
  averageSpeedKph: number;
  savingPct: number;
  timeDeltaPct: number;
  eurPerHourLost?: number;
}

export interface RouteVehicleAnalysis {
  routeId: string;
  vehicleId: string;
  vehicleLabel: string;
  energyUnit: string;
  distanceKm: number;
  climbM: number;
  forcedBrakingKm: number;
  baseline: StrategyResult;
  strategies: StrategyResult[];
  version: string;
}

export interface BatchOptions {
  setKph?: number;
  /** Banda explícita; si falta, [set − margen, set]. */
  minKph?: number;
  marginKph?: number;
  timeBudgetsPct?: number[];
  valuesOfTimeEurPerH?: number[];
}

function toResult(strategy: string, plan: SpeedPlan, baseline: SpeedPlan | undefined, price: number): StrategyResult {
  const energy = plan.totals.netFuelL;
  if (!baseline) return { strategy, energy, timeS: plan.totals.timeS, averageSpeedKph: plan.totals.averageSpeedKph, savingPct: 0, timeDeltaPct: 0 };
  const saved = baseline.totals.netFuelL - energy;
  const extraS = plan.totals.timeS - baseline.totals.timeS;
  return {
    strategy,
    energy,
    timeS: plan.totals.timeS,
    averageSpeedKph: plan.totals.averageSpeedKph,
    savingPct: (100 * saved) / baseline.totals.netFuelL,
    timeDeltaPct: (100 * extraS) / baseline.totals.timeS,
    eurPerHourLost: extraS > 1 ? (price * saved) / (extraS / 3600) : undefined,
  };
}

export function analyzeRouteVehicle(routeId: string, segments: RoadSegment[], vehicle: VehiclePhysicsParams, price: number, options: BatchOptions = {}): RouteVehicleAnalysis {
  const setKph = options.setKph ?? 120;
  const band = options.minKph === undefined ? cruiseBand(setKph, options.marginKph ?? 8) : { minKph: options.minKph, maxKph: setKph, entrySpeedKph: setKph };
  const neutral = neutralGradePct(vehicle, setKph);
  const baselinePlan = constantSpeedPlan(vehicle, segments, setKph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
  const strategies: StrategyResult[] = [];
  for (const pct of options.timeBudgetsPct ?? [0, 2, 5]) {
    const plan = optimizeWithTimeBudget(vehicle, segments, band, price, baselinePlan.totals.timeS, pct);
    strategies.push(toResult(pct === 0 ? "mismo tiempo" : `+${pct} % tiempo`, plan, baselinePlan, price));
  }
  for (const vot of options.valuesOfTimeEurPerH ?? [0, 15]) {
    const plan = optimizeSpeedProfile(vehicle, segments, band, { fuelPriceEurPerL: price, valueOfTimeEurPerH: vot });
    strategies.push(toResult(`VdT ${vot} €/h`, plan, baselinePlan, price));
  }
  return {
    routeId,
    vehicleId: vehicle.id,
    vehicleLabel: vehicle.label,
    energyUnit: vehicle.energyUnit ?? "L",
    distanceKm: baselinePlan.totals.distanceM / 1000,
    climbM: segments.reduce((sum, s) => sum + Math.max(0, (s.gradePct / 100) * s.lengthM), 0),
    forcedBrakingKm: segments.filter((s) => s.gradePct < neutral).reduce((sum, s) => sum + s.lengthM, 0) / 1000,
    baseline: toResult(`fijo ${setKph}`, baselinePlan, undefined, price),
    strategies,
    version: BATCH_ANALYSIS_VERSION,
  };
}

function fmt(value: number | undefined, digits = 1): string {
  return value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(digits).replace(".", ",");
}

/** Informe Markdown agregado. */
export function renderBatchMarkdown(results: RouteVehicleAnalysis[], title: string): string {
  const lines = [`# ${title}`, "", `Versión de análisis ${BATCH_ANALYSIS_VERSION}. Ahorro de energía neta frente a crucero fijo; "€/h" es lo que ahorras por cada hora extra de viaje.`, ""];
  const routes = [...new Set(results.map((r) => r.routeId))];
  for (const route of routes) {
    const subset = results.filter((r) => r.routeId === route);
    const first = subset[0];
    lines.push(`## ${route}`, "", `${fmt(first.distanceKm)} km · desnivel positivo ${fmt(first.climbM, 0)} m · bajadas con frenada forzada a ${first.baseline.strategy.replace("fijo ", "")} km/h: ${fmt(first.forcedBrakingKm)} km`, "");
    const strategies = first.strategies.map((s) => s.strategy);
    lines.push(`| Vehículo | Fijo | ${strategies.join(" | ")} |`, `|---|---:|${strategies.map(() => "---:").join("|")}|`);
    for (const r of subset) {
      const cells = r.strategies.map((s) => `${fmt(s.savingPct)} % / ${s.timeDeltaPct >= 0 ? "+" : ""}${fmt(s.timeDeltaPct)} % t${s.eurPerHourLost !== undefined ? ` / ${fmt(s.eurPerHourLost)} €/h` : ""}`);
      lines.push(`| ${r.vehicleLabel} | ${fmt(r.baseline.energy, 2)} ${r.energyUnit} | ${cells.join(" | ")} |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
