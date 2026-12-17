/**
 * "Sweet spot" de velocidad estacionaria: consumo, coste del combustible,
 * coste del tiempo y coste total por cada 100 km, en llano o con pendiente fija.
 *
 *   coste_€/100km(v) = precio · L/100km(v) + VdT · 100 / v
 *
 * Además calcula el valor del tiempo de indiferencia entre dos consignas:
 *   VdT* = precio · (L₂ − L₁) / (t₁ − t₂)      (€/h, por 100 km)
 * Si tu hora vale más que VdT*, compensa la consigna rápida.
 */

import { steadyConsumptionL100, STANDARD_ENVIRONMENT, type Environment, type VehiclePhysicsParams } from "../model/vehicle-physics.ts";

export const SWEET_SPOT_VERSION = "0.1.0";

export interface SpeedCostRow {
  speedKph: number;
  consumptionL100: number;
  fuelCostEurPer100Km: number;
  timeMinPer100Km: number;
  timeCostEurPer100Km: number;
  totalCostEurPer100Km: number;
}

export interface SweetSpotResult {
  rows: SpeedCostRow[];
  minConsumption: SpeedCostRow;
  minTotalCost: SpeedCostRow;
  version: string;
}

export function speedCostTable(
  params: VehiclePhysicsParams,
  options: { fuelPriceEurPerL: number; valueOfTimeEurPerH: number; minKph?: number; maxKph?: number; stepKph?: number; gradePct?: number },
  env: Environment = STANDARD_ENVIRONMENT,
): SweetSpotResult {
  const min = options.minKph ?? 60;
  const max = options.maxKph ?? 130;
  const step = options.stepKph ?? 1;
  const rows: SpeedCostRow[] = [];
  for (let v = min; v <= max + 1e-9; v += step) {
    const consumptionL100 = steadyConsumptionL100(params, v, options.gradePct ?? 0, env);
    const fuelCost = consumptionL100 * options.fuelPriceEurPerL;
    const timeH = 100 / v;
    const timeCost = timeH * options.valueOfTimeEurPerH;
    rows.push({ speedKph: v, consumptionL100, fuelCostEurPer100Km: fuelCost, timeMinPer100Km: timeH * 60, timeCostEurPer100Km: timeCost, totalCostEurPer100Km: fuelCost + timeCost });
  }
  const minConsumption = rows.reduce((best, row) => (row.consumptionL100 < best.consumptionL100 ? row : best));
  const minTotalCost = rows.reduce((best, row) => (row.totalCostEurPer100Km < best.totalCostEurPer100Km ? row : best));
  return { rows, minConsumption, minTotalCost, version: SWEET_SPOT_VERSION };
}

/** Valor del tiempo (€/h) a partir del cual compensa ir a `fastKph` en vez de `slowKph`. */
export function breakEvenValueOfTime(params: VehiclePhysicsParams, slowKph: number, fastKph: number, fuelPriceEurPerL: number, gradePct = 0, env: Environment = STANDARD_ENVIRONMENT): number {
  if (fastKph <= slowKph) throw new Error("La velocidad rápida debe superar a la lenta.");
  const extraFuelEur = (steadyConsumptionL100(params, fastKph, gradePct, env) - steadyConsumptionL100(params, slowKph, gradePct, env)) * fuelPriceEurPerL;
  const savedHours = 100 / slowKph - 100 / fastKph;
  return extraFuelEur / savedHours;
}
