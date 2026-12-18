/**
 * Plan de consignas de crucero por tramo de rasante (núcleo único del mapa y de los scripts).
 *
 * Entradas: celdas de 50 m {lengthM, gradePct, speedLimitKph?}, un perfil de vehículo y una
 * velocidad de referencia V (km/h). Unidades: m, %, km/h, s, litros (o kWh en eléctricos).
 *
 * 1. Tramos por rasante con `buildAdaptiveSegments` (speed-profile.ts): las celdas seguidas con
 *    pendiente dentro de ±tolerancia de la media del tramo, el mismo límite y ≤ 2 km se unen.
 * 2. Programación dinámica por tramo de rasante: una velocidad entera por tramo en
 *    [V − abajo, V + arriba], aceleración ≤ 0,4 m/s² y deceleración ≤ 0,5 m/s², entrando y
 *    saliendo a V. Coste = Σ energía + λ·Σ t/3600 + penalización por cambio. La energía de un
 *    tramo es `segmentEnergy` con la velocidad del tramo anterior como entrada: el cambio de
 *    velocidad se reparte a lo largo del tramo, igual al optimizar que al evaluar.
 *      consumo → solo consumo: V en llano y bajadas; en subidas V menos lo que diga la regla de
 *                pendiente (por defecto 0 hasta el 1 %, −20 al 3 %, −30 al 5 %, sin bajar de 60)
 *      hora    → mínima energía con tiempo ≤ el de V fija (+0,5 s)
 *      tiempo  → mínimo tiempo con energía ≤ la de V fija
 *      coste   → mínimo precio·E + VdT·t, λ = VdT / precio
 *    λ se busca por bisección y se guarda el mejor plan factible de todos los probados, con la
 *    velocidad fija como candidata (por la brecha dual, el último λ no es siempre el mejor).
 * 3. Consignas: tramos seguidos con la misma velocidad; las de menos de 300 m se unen a la
 *    vecina de velocidad más parecida.
 *
 * Se puede decidir con un perfil y evaluar con otro (`decisionParams`): el Kia ajustado apaga
 * el motor sin carga, lo que no es convexo y haría que la programación dinámica alternara
 * acelerar y planear; se decide con su variante convexa y se muestran los litros del ajuste.
 * El límite legal no recorta la banda: solo parte tramos y sirve para avisar.
 *
 * Banda: solo se evalúan velocidades en [V − abajo, V + arriba]. Si la consigna óptima cae en
 * un extremo (`bandLimited`), con una banda más ancha podría ganar otra; el mapa permite ±20.
 *
 * Lectura de las subidas: con un modelo Willans lineal (k₂ = 0, sin codo, como el Kia v3) el
 * coste de ganar un segundo es el mismo en llano que en subida mientras la potencia en rueda es
 * positiva. Entonces la velocidad en una subida es un empate con el llano, no una recomendación
 * de bajar: el ahorro sale de las bajadas, donde la potencia en rueda sería negativa.
 */

import { batteryToFuelL, kphToMs, segmentEnergy, type VehiclePhysicsParams } from "../model/vehicle-physics.ts";
import { buildAdaptiveSegments, type ProfilePoint } from "./speed-profile.ts";

export const CRUISE_PLAN_VERSION = "0.7.0";

export type CruiseMode = "consumo" | "hora" | "tiempo" | "coste";

/** Regla de pendiente por defecto: [pendiente %, km/h a restar de V]; interpolación lineal y la última pendiente se prolonga. */
export const DEFAULT_GRADE_RULE: [number, number][] = [
  [1, 0],
  [3, 20],
  [5, 30],
];

/** Km/h a restar de V en un tramo con pendiente `gradePct` según `rule` (0 en llano y bajadas). */
export function gradeRuleDropKph(gradePct: number, rule: [number, number][] = DEFAULT_GRADE_RULE): number {
  if (gradePct <= rule[0][0]) return rule[0][1];
  for (let i = 1; i < rule.length; i += 1) {
    const [g0, d0] = rule[i - 1];
    const [g1, d1] = rule[i];
    if (gradePct <= g1) return d0 + ((d1 - d0) * (gradePct - g0)) / (g1 - g0);
  }
  const [g0, d0] = rule[rule.length - 2];
  const [g1, d1] = rule[rule.length - 1];
  return d1 + ((d1 - d0) * (gradePct - g1)) / (g1 - g0);
}

export interface Cell {
  lengthM: number;
  gradePct: number;
  speedLimitKph?: number | null;
}

export interface Rasante {
  /** Celdas [from, to). */
  from: number;
  to: number;
  lengthM: number;
  gradePct: number;
  speedLimitKph?: number;
}

export interface CruisePlanOptions {
  mode?: CruiseMode;
  belowKph?: number;
  aboveKph?: number;
  /** Rango absoluto de búsqueda en km/h; si se da, sustituye a la banda alrededor de V. */
  minKph?: number;
  maxKph?: number;
  stepKph?: number;
  fuelPricePerUnit?: number;
  valueOfTimeEurPerH?: number;
  /** Modo consumo: regla de pendiente [pendiente %, km/h a restar]; por defecto DEFAULT_GRADE_RULE. */
  gradeRule?: [number, number][];
  /** Ajuste manual en km/h por consigna, con la celda inicial de la consigna como clave. */
  overrides?: Record<number, number>;
  changePenalty?: number;
  minHoldM?: number;
  gradeTolerancePct?: number;
  maxLengthM?: number;
  decisionParams?: VehiclePhysicsParams;
  rasantes?: Rasante[];
}

export interface CruiseBlock {
  from: number;
  to: number;
  lengthM: number;
  gradePct: number;
  climbM: number;
  descentM: number;
  cls: number;
  rasantes: number;
  mainGradePct: number;
  mainLengthM: number;
  kph: number;
  optimalKph: number;
  manual: number;
  /** La consigna óptima está en un extremo de la banda evaluada: una banda más ancha podría cambiarla. */
  bandLimited: boolean;
  energy: number;
  time: number;
  energyFixed: number;
  timeFixed: number;
  /** Energía a la consigna sin transiciones (cada tramo de rasante a su velocidad, entrando ya a ella). */
  energySteady: number;
}

export interface Totals {
  energy: number;
  time: number;
}

export interface CruisePlan {
  blocks: CruiseBlock[];
  /** Velocidad por celda. */
  speeds: number[];
  rasantes: number;
  tot: Totals;
  fixed: Totals;
  version: string;
}

const CLASS_EDGES = [-4, -2.5, -1, 1, 2.5, 4];
/** Clase de pendiente de −3 (bajada fuerte) a 3 (subida fuerte). */
export const gradeClass = (g: number): number => CLASS_EDGES.filter((e) => g >= e).length - 3;
export const CLASS_LABEL: Record<string, string> = { "-3": "bajada fuerte", "-2": "bajada", "-1": "bajada suave", "0": "llano", "1": "subida suave", "2": "subida", "3": "subida fuerte" };

/** Energía del tramo en la unidad del perfil: litros sin crédito de regeneración; kWh netos en eléctricos. */
export function energyOf(params: VehiclePhysicsParams, lengthM: number, gradePct: number, kph: number, entryKph = kph): Totals {
  const r = segmentEnergy(params, lengthM, gradePct, kphToMs(kph), kphToMs(entryKph));
  const energy = params.energyUnit === "kWh" ? r.fuelL - batteryToFuelL(params, r.regenJ) : r.fuelL;
  return { energy, time: r.timeS };
}

/** Tramos por rasante a partir de celdas de longitud constante, con `buildAdaptiveSegments`. */
export function rasantesFromCells(cells: Cell[], gradeTolerancePct = 0.75, maxLengthM = 2000): Rasante[] {
  if (cells.length === 0) return [];
  const cellM = cells[0].lengthM;
  const points: ProfilePoint[] = [];
  let z = 0;
  cells.forEach((c, i) => {
    points.push({ distanceM: i * cellM, elevationM: z, ...(c.speedLimitKph == null ? {} : { speedLimitKph: c.speedLimitKph }) });
    z += (c.gradePct * c.lengthM) / 100;
  });
  points.push({ distanceM: cells.length * cellM, elevationM: z });
  return buildAdaptiveSegments(points, { cellM, gradeTolerancePct, maxLengthM }).map((s) => {
    const from = Math.round(s.startM / cellM);
    return { from, to: Math.min(cells.length, from + Math.round(s.lengthM / cellM)), lengthM: s.lengthM, gradePct: s.gradePct, ...(s.speedLimitKph === undefined ? {} : { speedLimitKph: s.speedLimitKph }) };
  });
}

function dp(p: VehiclePhysicsParams, segs: Rasante[], grid: number[], lambda: number, penalty: number, entry: number, accel = 0.4, decel = 0.5): number[] {
  const n = segs.length;
  const S = grid.length;
  const ok = (a: number, b: number, len: number) => {
    const d = (b / 3.6) ** 2 - (a / 3.6) ** 2;
    return d >= 0 ? d <= 2 * accel * len + 1e-9 : -d <= 2 * decel * len + 1e-9;
  };
  const step = (i: number, v: number, from: number) => {
    const r = energyOf(p, segs[i].lengthM, segs[i].gradePct, v, from);
    return r.energy + (lambda * r.time) / 3600;
  };
  let cost = new Float64Array(S).fill(Infinity);
  const parent = Array.from({ length: n }, () => new Int16Array(S).fill(-1));
  for (let j = 0; j < S; j += 1) if (ok(entry, grid[j], segs[0].lengthM)) cost[j] = step(0, grid[j], entry);
  for (let i = 1; i < n; i += 1) {
    const next = new Float64Array(S).fill(Infinity);
    for (let j = 0; j < S; j += 1) {
      for (let k = 0; k < S; k += 1) {
        if (cost[k] === Infinity || !ok(grid[k], grid[j], segs[i].lengthM)) continue;
        const c = cost[k] + (j === k ? 0 : penalty) + step(i, grid[j], grid[k]);
        if (c < next[j]) {
          next[j] = c;
          parent[i][j] = k;
        }
      }
    }
    cost = next;
  }
  // Se sale a V, igual que se entra.
  let best = grid.indexOf(entry);
  if (cost[best] === Infinity) best = cost.indexOf(Math.min(...cost));
  const idx = new Array<number>(n);
  idx[n - 1] = best;
  for (let i = n - 1; i > 0; i -= 1) idx[i - 1] = parent[i][idx[i]];
  return idx.map((j) => grid[j]);
}

function evaluateRasantes(p: VehiclePhysicsParams, segs: Rasante[], kphs: number[], entry: number): Totals {
  let energy = 0;
  let time = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const r = energyOf(p, segs[i].lengthM, segs[i].gradePct, kphs[i], i ? kphs[i - 1] : entry);
    energy += r.energy;
    time += r.time;
  }
  return { energy, time };
}

/**
 * Une las consignas de menos de `minHoldM` a la vecina de velocidad más parecida.
 * Devuelve una velocidad por tramo de rasante y los grupos (consignas) resultantes.
 */
function holdGroups(segs: Rasante[], k: number[], minHoldM: number): { k: number[]; groups: { from: number; to: number; opt: number; segs: number[] }[] } {
  const groups: { from: number; to: number; opt: number; segs: number[] }[] = [];
  segs.forEach((g, i) => {
    const last = groups[groups.length - 1];
    if (last && last.opt === k[i]) {
      last.to = g.to;
      last.segs.push(i);
    } else groups.push({ from: g.from, to: g.to, opt: k[i], segs: [i] });
  });
  const glen = (g: { segs: number[] }) => g.segs.reduce((a, i) => a + segs[i].lengthM, 0);
  for (;;) {
    let j = -1;
    for (let i = 0; i < groups.length; i += 1) if (glen(groups[i]) < minHoldM && (j < 0 || glen(groups[i]) < glen(groups[j]))) j = i;
    if (j < 0 || groups.length === 1) break;
    const g = groups[j];
    const l = groups[j - 1];
    const r = groups[j + 1];
    const into = !l ? r : !r ? l : Math.abs(l.opt - g.opt) <= Math.abs(r.opt - g.opt) ? l : r;
    into.from = Math.min(into.from, g.from);
    into.to = Math.max(into.to, g.to);
    into.segs = into === l ? [...l.segs, ...g.segs] : [...g.segs, ...r.segs];
    groups.splice(j, 1);
    for (let i = groups.length - 1; i > 0; i -= 1)
      if (groups[i].opt === groups[i - 1].opt) {
        groups[i - 1].to = groups[i].to;
        groups[i - 1].segs.push(...groups[i].segs);
        groups.splice(i, 1);
      }
  }
  const out = [...k];
  for (const g of groups) for (const i of g.segs) out[i] = g.opt;
  return { k: out, groups };
}

/** Plan de consignas para `cells` a la velocidad de referencia `kph`. */
export function planCruise(params: VehiclePhysicsParams, cells: Cell[], kph: number, options: CruisePlanOptions = {}): CruisePlan {
  const mode = options.mode ?? "consumo";
  const below = options.belowKph ?? 10;
  const above = options.aboveKph ?? 10;
  const stepKph = options.stepKph ?? 1;
  const penalty = options.changePenalty ?? 0.0005;
  const decide = options.decisionParams ?? params;
  const grid: number[] = [];
  const lo = options.minKph ?? kph - below;
  const hi = options.maxKph ?? kph + above;
  for (let v = lo; v <= hi; v += stepKph) if (v >= 40) grid.push(v);
  if (!grid.includes(kph)) {
    grid.push(kph);
    grid.sort((a, b) => a - b);
  }
  const segs = options.rasantes ?? rasantesFromCells(cells, options.gradeTolerancePct, options.maxLengthM);
  const constant = segs.map(() => kph);
  const fixed = evaluateRasantes(params, segs, constant, kph);
  interface Candidate {
    k: number[];
    tot: Totals;
  }
  const seen: Candidate[] = [{ k: constant, tot: fixed }];
  const minHold = options.minHoldM ?? 300;
  // Cada candidato se evalúa ya con las consignas cortas unidas: lo que se elige es lo que se muestra.
  const run = (lambda: number): Candidate => {
    const k = holdGroups(segs, dp(decide, segs, grid, lambda, penalty, kph), minHold).k;
    const c = { k, tot: evaluateRasantes(params, segs, k, kph) };
    seen.push(c);
    return c;
  };
  let res: Candidate;
  if (mode === "coste") {
    const lambda = (options.valueOfTimeEurPerH ?? 15) / (options.fuelPricePerUnit ?? 1.55);
    run(lambda);
    const cost = (c: Candidate) => c.tot.energy + (lambda * c.tot.time) / 3600;
    res = seen.reduce((x, y) => (cost(y) < cost(x) ? y : x));
  } else if (mode === "consumo") {
    // Solo consumo, sin término de tiempo: V en llano y bajadas y menos en subidas según la regla.
    const floor = Math.max(40, options.minKph ?? 60);
    const k = segs.map((g) => Math.max(floor, Math.round(kph - gradeRuleDropKph(g.gradePct, options.gradeRule))));
    const kk = holdGroups(segs, k, minHold).k;
    res = { k: kk, tot: evaluateRasantes(params, segs, kk, kph) };
  } else if (mode === "hora") {
    const ok = (c: Candidate) => c.tot.time <= fixed.time + 0.5;
    let lo = 0;
    let hi = 1;
    while (!ok(run(hi)) && hi < 1e5) {
      lo = hi;
      hi *= 2;
    }
    for (let it = 0; it < 14; it += 1) {
      const m = (lo + hi) / 2;
      if (ok(run(m))) hi = m;
      else lo = m;
    }
    res = seen.filter(ok).reduce((x, y) => (y.tot.energy < x.tot.energy ? y : x));
  } else {
    const ok = (c: Candidate) => c.tot.energy <= fixed.energy + 1e-6;
    let lo = 0;
    let hi = 1;
    while (ok(run(hi)) && hi < 1e5) {
      lo = hi;
      hi *= 2;
    }
    run(lo);
    for (let it = 0; it < 14; it += 1) {
      const m = (lo + hi) / 2;
      if (ok(run(m))) lo = m;
      else hi = m;
    }
    res = seen.filter(ok).reduce((x, y) => (y.tot.time < x.tot.time ? y : x));
  }

  const { groups } = holdGroups(segs, res.k, minHold);
  const overrides = options.overrides ?? {};
  const kphs = segs.map(() => kph);
  for (const g of groups) for (const i of g.segs) kphs[i] = Math.max(40, g.opt + (overrides[g.from] ?? 0));
  const speeds = new Array<number>(cells.length).fill(kph);
  segs.forEach((g, i) => {
    for (let c = g.from; c < g.to; c += 1) speeds[c] = kphs[i];
  });
  const blocks: CruiseBlock[] = groups.map((g) => {
    let energy = 0;
    let time = 0;
    let energyFixed = 0;
    let timeFixed = 0;
    let energySteady = 0;
    let rise = 0;
    let up = 0;
    let down = 0;
    let lengthM = 0;
    let main = segs[g.segs[0]];
    for (const i of g.segs) {
      const s = segs[i];
      const r = energyOf(params, s.lengthM, s.gradePct, kphs[i], i ? kphs[i - 1] : kph);
      const f = energyOf(params, s.lengthM, s.gradePct, kph);
      energy += r.energy;
      time += r.time;
      energyFixed += f.energy;
      energySteady += energyOf(params, s.lengthM, s.gradePct, kphs[i]).energy;
      timeFixed += f.time;
      for (let c = s.from; c < s.to; c += 1) {
        const dz = (cells[c].gradePct * cells[c].lengthM) / 100;
        rise += dz;
        up += Math.max(0, dz);
        down += Math.max(0, -dz);
      }
      lengthM += s.lengthM;
      if (s.lengthM > main.lengthM) main = s;
    }
    const gradePct = (100 * rise) / lengthM;
    return { from: g.from, to: g.to, lengthM, gradePct, climbM: up, descentM: down, cls: gradeClass(gradePct), rasantes: g.segs.length, mainGradePct: main.gradePct, mainLengthM: main.lengthM, kph: kphs[g.segs[0]], optimalKph: g.opt, manual: overrides[g.from] ?? 0, bandLimited: g.opt === grid[0] || g.opt === grid[grid.length - 1], energy, time, energyFixed, timeFixed, energySteady };
  });
  const tot = blocks.reduce((a, b) => ({ energy: a.energy + b.energy, time: a.time + b.time }), { energy: 0, time: 0 });
  return { blocks, speeds, rasantes: segs.length, tot, fixed, version: CRUISE_PLAN_VERSION };
}

/** Energía y tiempo a velocidad fija para cada km/h de `fromKph` a `toKph`. */
export function constantSweep(params: VehiclePhysicsParams, cells: Cell[], fromKph: number, toKph: number): ({ kph: number } & Totals)[] {
  const rows: ({ kph: number } & Totals)[] = [];
  for (let v = fromKph; v <= toKph; v += 1) {
    let energy = 0;
    let time = 0;
    for (const c of cells) {
      const r = energyOf(params, c.lengthM, c.gradePct, v);
      energy += r.energy;
      time += r.time;
    }
    rows.push({ kph: v, energy, time });
  }
  return rows;
}

/** Velocidad fija que minimiza precio·E + VdT·horas. */
export function sweetSpot<T extends { kph: number } & Totals>(rows: T[], price: number, valueOfTimeEurPerH: number): T {
  return rows.reduce((best, r) => (price * r.energy + (valueOfTimeEurPerH * r.time) / 3600 < price * best.energy + (valueOfTimeEurPerH * best.time) / 3600 ? r : best));
}
