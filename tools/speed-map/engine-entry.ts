// Entrada del motor del mapa: reexpone el núcleo único (lib/optimizer/cruise-plan.ts y
// lib/model/*) con la forma que usa la página. `scripts/build-speed-map-engine.ts` lo
// empaqueta en tools/speed-map/engine.js (generado, no versionado).
import { GENERIC_BEV, GENERIC_COMPACT_DIESEL, GENERIC_SMALL_GASOLINE, GENERIC_SUV_GASOLINE, KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION, KIA_HEV_V4, REFERENCE_ENERGY_PRICES } from "../../lib/model/vehicle-catalog.ts";
import { GENERIC_COMPACT_HEV, type VehiclePhysicsParams } from "../../lib/model/vehicle-physics.ts";
import { CLASS_LABEL, CRUISE_PLAN_VERSION, DEFAULT_GRADE_RULE, constantSweep, energyOf, gradeClass, planCruise, rasantesFromCells, sweetSpot, type Cell, type CruiseMode, type Rasante } from "../../lib/optimizer/cruise-plan.ts";

export const ENGINE_VERSION = CRUISE_PLAN_VERSION;
export { CLASS_LABEL, DEFAULT_GRADE_RULE, gradeClass, sweetSpot };

export interface MapVehicle extends VehiclePhysicsParams {
  price: number;
  decision?: VehiclePhysicsParams;
  /** Velocidades medidas en las pasadas; fuera de este rango el perfil extrapola. */
  validKph?: [number, number];
}

const withPrice = (v: VehiclePhysicsParams, extra: Partial<MapVehicle> = {}): MapVehicle => ({ ...v, energyUnit: v.energyUnit ?? "L", price: REFERENCE_ENERGY_PRICES[v.id] ?? 1.55, ...extra });

/** Tu Kia v4 (marchas y régimen, pasada del 5-9) primero: es el coche por defecto. El v3 lineal queda para comparar. */
export const VEHICLES: MapVehicle[] = [
  withPrice(KIA_HEV_V4, { label: "Tu Kia híbrido v4 (marchas y régimen, pasada del 5-9)", validKph: [85, 140] }),
  withPrice(KIA_HEV_FITTED, { label: "Tu Kia híbrido v3 (lineal, para comparar)", decision: KIA_HEV_FITTED_DECISION, validKph: [100, 135] }),
  withPrice(GENERIC_COMPACT_HEV),
  withPrice(GENERIC_SMALL_GASOLINE),
  withPrice(GENERIC_COMPACT_DIESEL),
  withPrice(GENERIC_SUV_GASOLINE),
  withPrice(GENERIC_BEV),
];

interface MapCell {
  len: number;
  grade: number;
}
// El límite legal no interviene en el plan: ni recorta la consigna ni corta tramos.
const toCells = (cells: MapCell[]): Cell[] => cells.map((c) => ({ lengthM: c.len, gradePct: c.grade }));

/** Energía y tiempo de un tramo (para el navegador). */
export function segment(p: MapVehicle, len: number, grade: number, kph: number, entry = kph): { t: number; net: number } {
  const r = energyOf(p, len, grade, kph, entry);
  return { t: r.time, net: r.energy };
}

export function sweep(p: MapVehicle, cells: MapCell[], from: number, to: number) {
  return constantSweep(p, toCells(cells), from, to);
}

// Los tramos de rasante solo dependen del tramo elegido: se guardan para no rehacerlos a cada cambio de velocidad.
let cacheKey = "";
let cacheRasantes: Rasante[] = [];

export function blockPlan(p: MapVehicle, cells: MapCell[], kph: number, opts: { mode?: CruiseMode; below?: number; above?: number; min?: number; max?: number; rule?: [number, number][]; price?: number; vot?: number; overrides?: Record<number, number> } = {}) {
  const cs = toCells(cells);
  let sum = 0;
  for (const c of cs) sum += c.gradePct * 7;
  const key = `${cs.length}|${sum.toFixed(3)}`;
  if (key !== cacheKey) {
    cacheRasantes = rasantesFromCells(cs);
    cacheKey = key;
  }
  return planCruise(p, cs, kph, {
    mode: opts.mode,
    belowKph: opts.below,
    aboveKph: opts.above,
    minKph: opts.min,
    maxKph: opts.max,
    gradeRule: opts.rule,
    fuelPricePerUnit: opts.price,
    valueOfTimeEurPerH: opts.vot,
    overrides: opts.overrides,
    decisionParams: p.decision,
    rasantes: cacheRasantes,
  });
}
