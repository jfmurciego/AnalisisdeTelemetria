/**
 * Optimizador de consigna de velocidad por tramos (programación dinámica).
 *
 * Coste del tramo i recorrido a v_i viniendo de v_{i-1}:
 *   C_i = precio_€/L · (litros_i − litros_equivalentes(regen_i)) + VdT_€/h · t_i
 *
 * - `litros_i` sale de `segmentEnergy`, que incluye el cambio de energía cinética,
 *   de modo que ganar velocidad cuesta combustible y perderla en subida es gratis.
 * - VdT (valor del tiempo) = 0 prima consumo puro; VdT alto prima tiempo.
 * - Las transiciones respetan aceleración y deceleración máximas sin freno,
 *   compatibles con un cruise control adaptativo.
 * - Las velocidades se discretizan en pasos enteros de km/h, como el mando del
 *   cruise control.
 */

import {
  batteryToFuelL,
  effectiveMassKg,
  neutralGradePct,
  kphToMs,
  segmentEnergy,
  STANDARD_ENVIRONMENT,
  type Environment,
  type VehiclePhysicsParams,
} from "../model/vehicle-physics.ts";

export const SPEED_OPTIMIZER_VERSION = "0.1.0";

export interface ProfilePoint {
  distanceM: number;
  elevationM: number;
  speedLimitKph?: number;
}

export interface RoadSegment {
  index: number;
  startM: number;
  lengthM: number;
  gradePct: number;
  speedLimitKph?: number;
}

export interface OptimizationObjective {
  fuelPriceEurPerL: number;
  /** Valor del tiempo del conductor, €/h. 0 = solo consumo. */
  valueOfTimeEurPerH: number;
  /**
   * Contabilizar la regeneración como litros ahorrados (por defecto, no).
   * En bajadas largas la batería de un híbrido se satura y el resto se pierde en
   * frenos; abonar toda la regeneración haría "gratis" frenar y quitaría el
   * incentivo a llegar a la bajada más despacio. Solo activar con SOC medido.
   */
  creditRegen?: boolean;
}

export interface SpeedBand {
  minKph: number;
  maxKph: number;
  stepKph?: number;
  maxAccelerationMs2?: number;
  maxDecelerationMs2?: number;
  entrySpeedKph?: number;
  /**
   * true (por defecto): la consigna nunca supera el límite de cada tramo.
   * false: el límite legal se ignora en la optimización (capa física de análisis);
   * los avisos al conductor deben generarse siempre con el límite activado.
   */
  respectLegalLimits?: boolean;
}

export interface SegmentPlan extends RoadSegment {
  speedKph: number;
  timeS: number;
  fuelL: number;
  regenJ: number;
  brakeLossJ: number;
  costEur: number;
}

export interface SpeedPlan {
  segments: SegmentPlan[];
  totals: {
    distanceM: number;
    timeS: number;
    fuelL: number;
    /** Combustible menos los litros equivalentes de la regeneración. */
    netFuelL: number;
    regenJ: number;
    brakeLossJ: number;
    costEur: number;
    consumptionL100: number;
    averageSpeedKph: number;
  };
  objective: OptimizationObjective;
  modelId: string;
  version: string;
}

/**
 * Banda de consigna recomendada para un asistente humano (Hellström et al. 2009,
 * ver docs/research): desde `set − margen` hasta `min(set, límite)`. Nunca por encima del límite.
 */
export function cruiseBand(setKph: number, marginKph = 8, legalLimitKph?: number): SpeedBand {
  const maxKph = Math.min(setKph, legalLimitKph ?? Infinity);
  return { minKph: Math.max(1, maxKph - marginKph), maxKph, entrySpeedKph: maxKph };
}

/** Tramos cuya bajada supera la pendiente neutra a la velocidad dada: el crucero frenará o regenerará. */
export function forcedBrakingSegments(params: VehiclePhysicsParams, segments: RoadSegment[], speedKph: number, env: Environment = STANDARD_ENVIRONMENT): RoadSegment[] {
  const neutral = neutralGradePct(params, speedKph, env);
  return segments.filter((segment) => segment.gradePct < neutral);
}

export interface AdaptiveSegmentOptions {
  /** Celda base, m (50 por defecto; el perfil viene cada 25 m). Ninguna rasante más corta que esto se distingue. */
  cellM?: number;
  /** Diferencia de pendiente (puntos %) que abre un tramo nuevo. */
  gradeTolerancePct?: number;
  maxLengthM?: number;
}

/**
 * Segmentación adaptativa por rasante: celdas de `cellM` (50 m) que se unen
 * mientras la pendiente de la celda no se separe más de `gradeTolerancePct` de la
 * media del tramo en curso y el límite no cambie. Así una recta larga es un solo
 * tramo y cada cambio de rasante abre uno nuevo, en lugar de cortar cada 200 m
 * mezclando subida y bajada en el mismo tramo.
 */
export function buildAdaptiveSegments(points: ProfilePoint[], options: AdaptiveSegmentOptions = {}): RoadSegment[] {
  const cells = buildSegments(points, options.cellM ?? 50);
  const tolerance = options.gradeTolerancePct ?? 0.75;
  const maxLength = options.maxLengthM ?? 2000;
  const merged: RoadSegment[] = [];
  let current: RoadSegment | undefined;
  for (const cell of cells) {
    if (
      current &&
      current.speedLimitKph === cell.speedLimitKph &&
      Math.abs(cell.gradePct - current.gradePct) <= tolerance &&
      current.lengthM + cell.lengthM <= maxLength
    ) {
      const length = current.lengthM + cell.lengthM;
      current = { ...current, gradePct: (current.gradePct * current.lengthM + cell.gradePct * cell.lengthM) / length, lengthM: length };
      merged[merged.length - 1] = current;
    } else {
      current = { ...cell, index: merged.length };
      merged.push(current);
    }
  }
  return merged;
}

/** Remuestrea un perfil longitudinal en tramos de longitud fija con pendiente media. */
export function buildSegments(points: ProfilePoint[], segmentLengthM = 200): RoadSegment[] {
  if (points.length < 2) throw new Error("El perfil necesita al menos dos puntos.");
  if (segmentLengthM < 50) throw new Error("La longitud de tramo debe ser al menos 50 m.");
  const sorted = [...points].sort((a, b) => a.distanceM - b.distanceM);
  const start = sorted[0].distanceM;
  const end = sorted[sorted.length - 1].distanceM;
  const elevationAt = (d: number) => {
    let i = 1;
    while (i < sorted.length - 1 && sorted[i].distanceM < d) i += 1;
    const a = sorted[i - 1];
    const b = sorted[i];
    const span = b.distanceM - a.distanceM;
    return span <= 0 ? a.elevationM : a.elevationM + ((d - a.distanceM) / span) * (b.elevationM - a.elevationM);
  };
  const limitAt = (from: number, to: number) => {
    const limits = sorted.filter((p, i) => p.speedLimitKph !== undefined && (p.distanceM < to && (sorted[i + 1]?.distanceM ?? Infinity) > from)).map((p) => p.speedLimitKph as number);
    return limits.length ? Math.min(...limits) : undefined;
  };
  const segments: RoadSegment[] = [];
  for (let from = start, index = 0; from < end - 1e-6; from += segmentLengthM, index += 1) {
    const to = Math.min(from + segmentLengthM, end);
    const lengthM = to - from;
    if (lengthM < 1) break;
    segments.push({ index, startM: from, lengthM, gradePct: ((elevationAt(to) - elevationAt(from)) / lengthM) * 100, speedLimitKph: limitAt(from, to) });
  }
  return segments;
}

const BELOW_BAND_PENALTY_EUR_PER_KPH = 1000;

function evaluate(params: VehiclePhysicsParams, segment: RoadSegment, speedKph: number, entryKph: number, objective: OptimizationObjective, env: Environment) {
  const energy = segmentEnergy(params, segment.lengthM, segment.gradePct, kphToMs(speedKph), kphToMs(entryKph), env);
  const creditL = objective.creditRegen === true ? batteryToFuelL(params, energy.regenJ) : 0;
  const costEur = objective.fuelPriceEurPerL * (energy.fuelL - creditL) + objective.valueOfTimeEurPerH * (energy.timeS / 3600);
  return { ...energy, costEur };
}

/**
 * Términos de frontera: la energía cinética de entrada se cobra y la de salida se
 * abona al mismo rendimiento marginal, para que el optimizador no "venda" la
 * velocidad al final del perfil ni la "regale" al principio.
 */
function kineticFuelCostEur(params: VehiclePhysicsParams, speedKph: number, objective: OptimizationObjective): number {
  const v = kphToMs(speedKph);
  return (objective.fuelPriceEurPerL * (0.5 * effectiveMassKg(params) * v * v)) / params.marginalEfficiency / params.fuelLhvJPerL;
}

function feasible(fromKph: number, toKph: number, lengthM: number, band: SpeedBand): boolean {
  const v1 = kphToMs(fromKph);
  const v2 = kphToMs(toKph);
  const delta = v2 * v2 - v1 * v1;
  const accel = band.maxAccelerationMs2 ?? 0.4;
  const decel = band.maxDecelerationMs2 ?? 0.5;
  return delta >= 0 ? delta <= 2 * accel * lengthM + 1e-9 : -delta <= 2 * decel * lengthM + 1e-9;
}

function summarize(segments: SegmentPlan[], objective: OptimizationObjective, params: VehiclePhysicsParams): SpeedPlan {
  const totals = segments.reduce(
    (acc, s) => ({ distanceM: acc.distanceM + s.lengthM, timeS: acc.timeS + s.timeS, fuelL: acc.fuelL + s.fuelL, regenJ: acc.regenJ + s.regenJ, brakeLossJ: acc.brakeLossJ + s.brakeLossJ, costEur: acc.costEur + s.costEur }),
    { distanceM: 0, timeS: 0, fuelL: 0, regenJ: 0, brakeLossJ: 0, costEur: 0 },
  );
  return {
    segments,
    totals: { ...totals, netFuelL: totals.fuelL - batteryToFuelL(params, totals.regenJ), consumptionL100: (totals.fuelL / totals.distanceM) * 100_000, averageSpeedKph: (totals.distanceM / totals.timeS) * 3.6 },
    objective,
    modelId: params.id,
    version: SPEED_OPTIMIZER_VERSION,
  };
}

/**
 * Reevalúa con otro modelo un plan ya decidido (mismas consignas por tramo).
 * Sirve para decidir con un modelo convexo (estable para la programación dinámica)
 * y medir el resultado con el modelo que mejor reproduce el consumo real.
 */
export function evaluatePlan(params: VehiclePhysicsParams, plan: SpeedPlan, objective: OptimizationObjective, entrySpeedKph?: number, env: Environment = STANDARD_ENVIRONMENT): SpeedPlan {
  let previous = entrySpeedKph ?? plan.segments[0]?.speedKph ?? 0;
  const planned = plan.segments.map((segment) => {
    const result = evaluate(params, segment, segment.speedKph, previous, objective, env);
    previous = segment.speedKph;
    return { ...segment, timeS: result.timeS, fuelL: result.fuelL, regenJ: result.regenJ, brakeLossJ: result.brakeLossJ, costEur: result.costEur };
  });
  return summarize(planned, objective, params);
}

/** Plan de referencia: consigna fija (limitada por el máximo legal de cada tramo). */
export function constantSpeedPlan(params: VehiclePhysicsParams, segments: RoadSegment[], cruiseKph: number, objective: OptimizationObjective, env: Environment = STANDARD_ENVIRONMENT): SpeedPlan {
  let previous = Math.min(cruiseKph, segments[0]?.speedLimitKph ?? Infinity);
  const planned = segments.map((segment) => {
    const speedKph = Math.min(cruiseKph, segment.speedLimitKph ?? Infinity);
    const result = evaluate(params, segment, speedKph, previous, objective, env);
    previous = speedKph;
    return { ...segment, speedKph, timeS: result.timeS, fuelL: result.fuelL, regenJ: result.regenJ, brakeLossJ: result.brakeLossJ, costEur: result.costEur };
  });
  return summarize(planned, objective, params);
}

export function optimizeSpeedProfile(params: VehiclePhysicsParams, segments: RoadSegment[], band: SpeedBand, objective: OptimizationObjective, env: Environment = STANDARD_ENVIRONMENT): SpeedPlan {
  if (segments.length === 0) throw new Error("No hay tramos que optimizar.");
  if (band.minKph <= 0 || band.maxKph < band.minKph) throw new Error("Banda de velocidad inválida.");
  const step = band.stepKph ?? 1;
  // Si un límite queda por debajo de la banda, la banda se desplaza en ese tramo
  // conservando su anchura: [límite − anchura, límite].
  const width = band.maxKph - band.minKph;
  const range = (segment: RoadSegment) => {
    const legal = band.respectLegalLimits === false ? Infinity : segment.speedLimitKph ?? Infinity;
    const max = Math.min(band.maxKph, legal);
    return { min: Math.max(step, Math.min(band.minKph, max - width)), max };
  };
  const lowest = Math.min(...segments.map((segment) => range(segment).min));
  const grid: number[] = [];
  for (let v = lowest; v <= band.maxKph + 1e-9; v += step) grid.push(Math.round(v * 10) / 10);
  const allowed = (segment: RoadSegment) => grid.map((v) => v <= range(segment).max + 1e-9);
  // Ir por debajo de la banda solo se permite para transiciones (p. ej. salir de un
  // límite inferior sin poder acelerar a tiempo) y con una penalización dominante.
  const penalty = (segment: RoadSegment, v: number) => Math.max(0, range(segment).min - v) * BELOW_BAND_PENALTY_EUR_PER_KPH;

  const n = segments.length;
  const s = grid.length;
  const cost: number[][] = Array.from({ length: n }, () => new Array<number>(s).fill(Infinity));
  const parent: number[][] = Array.from({ length: n }, () => new Array<number>(s).fill(-1));

  // La velocidad de entrada no puede superar el límite del primer tramo.
  const entryKph = band.entrySpeedKph === undefined ? undefined : Math.min(band.entrySpeedKph, range(segments[0]).max);
  const firstAllowed = allowed(segments[0]);
  for (let j = 0; j < s; j += 1) {
    if (!firstAllowed[j]) continue;
    const entry = entryKph ?? grid[j];
    if (!feasible(entry, grid[j], segments[0].lengthM, band)) continue;
    const boundary = band.entrySpeedKph === undefined ? kineticFuelCostEur(params, entry, objective) : 0;
    cost[0][j] = boundary + penalty(segments[0], grid[j]) + evaluate(params, segments[0], grid[j], entry, objective, env).costEur;
  }
  for (let i = 1; i < n; i += 1) {
    const ok = allowed(segments[i]);
    for (let j = 0; j < s; j += 1) {
      if (!ok[j]) continue;
      for (let k = 0; k < s; k += 1) {
        if (!Number.isFinite(cost[i - 1][k])) continue;
        if (!feasible(grid[k], grid[j], segments[i].lengthM, band)) continue;
        const candidate = cost[i - 1][k] + penalty(segments[i], grid[j]) + evaluate(params, segments[i], grid[j], grid[k], objective, env).costEur;
        if (candidate < cost[i][j]) {
          cost[i][j] = candidate;
          parent[i][j] = k;
        }
      }
    }
  }
  let best = -1;
  const terminal = (j: number) => cost[n - 1][j] - kineticFuelCostEur(params, grid[j], objective);
  for (let j = 0; j < s; j += 1) if (Number.isFinite(cost[n - 1][j]) && (best < 0 || terminal(j) < terminal(best))) best = j;
  if (best < 0) throw new Error("No existe un perfil factible con la banda y límites dados.");

  const indices = new Array<number>(n);
  indices[n - 1] = best;
  for (let i = n - 1; i > 0; i -= 1) indices[i - 1] = parent[i][indices[i]];

  const planned = segments.map((segment, i) => {
    const speedKph = grid[indices[i]];
    const entry = i === 0 ? entryKph ?? speedKph : grid[indices[i - 1]];
    const result = evaluate(params, segment, speedKph, entry, objective, env);
    return { ...segment, speedKph, timeS: result.timeS, fuelL: result.fuelL, regenJ: result.regenJ, brakeLossJ: result.brakeLossJ, costEur: result.costEur };
  });
  return summarize(planned, objective, params);
}

/**
 * Minimiza combustible con un presupuesto de tiempo: llegar como mucho
 * `maxExtraTimePct` % más tarde que la referencia. Busca por bisección el valor
 * del tiempo implícito (multiplicador de Lagrange) que cumple el presupuesto.
 */
export function optimizeWithTimeBudget(
  params: VehiclePhysicsParams,
  segments: RoadSegment[],
  band: SpeedBand,
  fuelPriceEurPerL: number,
  referenceTimeS: number,
  maxExtraTimePct: number,
  env: Environment = STANDARD_ENVIRONMENT,
): SpeedPlan & { impliedValueOfTimeEurPerH: number } {
  const budget = referenceTimeS * (1 + maxExtraTimePct / 100);
  const run = (vot: number) => optimizeSpeedProfile(params, segments, band, { fuelPriceEurPerL, valueOfTimeEurPerH: vot }, env);
  const free = run(0);
  if (free.totals.timeS <= budget) return { ...free, impliedValueOfTimeEurPerH: 0 };
  let low = 0;
  let high = 50;
  let plan = run(high);
  while (plan.totals.timeS > budget && high < 5000) {
    low = high;
    high *= 2;
    plan = run(high);
  }
  // Precisión de 0,25 €/h en el valor del tiempo implícito: suficiente para consignas de 1 km/h.
  for (let iteration = 0; iteration < 25 && high - low > 0.25; iteration += 1) {
    const mid = (low + high) / 2;
    const candidate = run(mid);
    if (candidate.totals.timeS <= budget) {
      high = mid;
      plan = candidate;
    } else low = mid;
  }
  return { ...plan, impliedValueOfTimeEurPerH: high };
}

export interface ParetoPoint {
  valueOfTimeEurPerH: number;
  timeS: number;
  fuelL: number;
  averageSpeedKph: number;
  consumptionL100: number;
}

/** Frontera consumo–tiempo barriendo el valor del tiempo. */
export function paretoFrontier(params: VehiclePhysicsParams, segments: RoadSegment[], band: SpeedBand, fuelPriceEurPerL: number, valuesOfTime: number[] = [0, 2, 5, 10, 15, 20, 30, 50, 100], env: Environment = STANDARD_ENVIRONMENT): ParetoPoint[] {
  return valuesOfTime.map((vot) => {
    const plan = optimizeSpeedProfile(params, segments, band, { fuelPriceEurPerL, valueOfTimeEurPerH: vot }, env);
    return { valueOfTimeEurPerH: vot, timeS: plan.totals.timeS, fuelL: plan.totals.fuelL, averageSpeedKph: plan.totals.averageSpeedKph, consumptionL100: plan.totals.consumptionL100 };
  });
}
