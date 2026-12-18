// Motor de cálculo del mapa de consignas (JavaScript puro, se ejecuta en el navegador).
// Es un port directo de lib/model/vehicle-physics.ts y del optimizador por programación
// dinámica de lib/optimizer/speed-profile.ts; tests/speed-map-engine.test.ts comprueba
// que ambos dan los mismos números. Versión del motor: ENGINE_VERSION.
//
// Diferencia deliberada con el optimizador del repositorio: aquí la consigna NO se
// limita por el límite legal del tramo. El conductor elige; el límite solo se usa
// para avisar, si lo pide.

export const ENGINE_VERSION = "0.4.0";
const G = 9.80665;
const RHO = 1.2;
const GASOLINE = 32.0e6;
const DIESEL = 35.8e6;
const KWH = 3.6e6;

// Mismos valores que lib/model/vehicle-catalog.ts 0.2.0 (supuestos, con codo de alta
// carga) más el perfil ajustado a las pasadas del usuario (ver tools/speed-map/README.md).
// La regeneración solo se descuenta en el eléctrico (creditRegen): en un híbrido la
// batería es pequeña y en bajadas largas se satura; en la pasada Benavente→Madrid el
// caudal es 0 L/h en bajadas de más del 2 %, sin ahorro adicional que abonar.
export const VEHICLES = [
  { id: "kia-hev-fitted", label: "Tu Kia híbrido (ajustado a tus pasadas)", massKg: 1600, cdaM2: 0.57, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.30, quadraticLossPerW: 3e-6, highLoadKneeW: 40000, highLoadPenalty: 0.3, basePowerW: 3900, regenEfficiency: 0.6, batteryFuelEquivalentLPerKWh: 0.32, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-compact-hev", label: "Híbrido compacto genérico", massKg: 1600, cdaM2: 0.72, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.33, quadraticLossPerW: 3e-6, highLoadKneeW: 35000, highLoadPenalty: 0.3, basePowerW: 2000, regenEfficiency: 0.6, batteryFuelEquivalentLPerKWh: 0.32, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-small-gasoline", label: "Utilitario gasolina genérico", massKg: 1200, cdaM2: 0.64, rotationalInertiaFactor: 0.05, crr: 0.010, marginalEfficiency: 0.3, quadraticLossPerW: 4e-6, highLoadKneeW: 30000, highLoadPenalty: 0.3, basePowerW: 3000, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-compact-diesel", label: "Compacto diésel genérico", massKg: 1450, cdaM2: 0.66, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.37, quadraticLossPerW: 2e-6, highLoadKneeW: 40000, highLoadPenalty: 0.2, basePowerW: 2200, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: DIESEL, energyUnit: "L", price: 1.48 },
  { id: "generic-suv-gasoline", label: "SUV gasolina genérico", massKg: 1750, cdaM2: 0.88, rotationalInertiaFactor: 0.04, crr: 0.011, marginalEfficiency: 0.3, quadraticLossPerW: 3e-6, highLoadKneeW: 40000, highLoadPenalty: 0.3, basePowerW: 3200, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-bev", label: "Eléctrico compacto genérico", massKg: 1900, cdaM2: 0.62, rotationalInertiaFactor: 0.03, crr: 0.009, marginalEfficiency: 0.86, quadraticLossPerW: 1e-6, highLoadKneeW: 60000, highLoadPenalty: 0.1, basePowerW: 600, regenEfficiency: 0.7, batteryFuelEquivalentLPerKWh: 1, fuelLhvJPerL: KWH, energyUnit: "kWh", creditRegen: true, price: 0.45 },
];

/** Energía neta (combustible − crédito de regeneración) y tiempo de un tramo. */
export function segment(p, lengthM, gradePct, kph, entryKph = kph) {
  const v = kph / 3.6;
  const v0 = entryKph / 3.6;
  const t = lengthM / v;
  const theta = Math.atan(gradePct / 100);
  const force = p.massKg * G * p.crr * Math.cos(theta) + p.massKg * G * Math.sin(theta) + 0.5 * RHO * p.cdaM2 * v * v;
  const wheel = force * lengthM + 0.5 * p.massKg * (1 + (p.rotationalInertiaFactor ?? 0)) * (v * v - v0 * v0);
  const pos = Math.max(wheel, 0);
  const neg = Math.max(-wheel, 0);
  const pw = pos / t;
  const knee = p.highLoadKneeW === undefined ? 0 : Math.max(0, pw - p.highLoadKneeW);
  const fuel = (pos / p.marginalEfficiency + (p.quadraticLossPerW ?? 0) * pw * pw * t + ((p.highLoadPenalty ?? 0) * knee * t) / p.marginalEfficiency + p.basePowerW * t) / p.fuelLhvJPerL;
  const regen = neg * p.regenEfficiency;
  return { t, fuel, net: fuel - (regen / 3.6e6) * p.batteryFuelEquivalentLPerKWh };
}

export const constantSpeeds = (segs, kph) => segs.map(() => kph);

/**
 * Programación dinámica: minimiza energía + λ·horas con consignas enteras en
 * [minKph, maxKph] y aceleración/deceleración máximas entre tramos.
 * Las fronteras cobran/abonan la energía cinética como en speed-profile.ts.
 */
export function optimize(p, segs, minKph, maxKph, lambdaPerH, accel = 0.4, decel = 0.5, changePenalty = 0) {
  const grid = [];
  for (let v = minKph; v <= maxKph; v += 1) grid.push(v);
  const s = grid.length;
  const n = segs.length;
  const meff = p.massKg * (1 + (p.rotationalInertiaFactor ?? 0));
  const kin = (kph) => (0.5 * meff * (kph / 3.6) ** 2) / p.marginalEfficiency / p.fuelLhvJPerL;
  const ok = (a, b, len) => {
    const d = (b / 3.6) ** 2 - (a / 3.6) ** 2;
    return d >= 0 ? d <= 2 * accel * len + 1e-9 : -d <= 2 * decel * len + 1e-9;
  };
  let cost = new Float64Array(s);
  const parent = Array.from({ length: n }, () => new Int16Array(s).fill(-1));
  for (let j = 0; j < s; j += 1) {
    const r = segment(p, segs[0].len, segs[0].grade, grid[j]);
    cost[j] = kin(grid[j]) + fuelOf(p, r) + (lambdaPerH * r.t) / 3600;
  }
  for (let i = 1; i < n; i += 1) {
    const next = new Float64Array(s).fill(Infinity);
    for (let j = 0; j < s; j += 1) {
      for (let k = 0; k < s; k += 1) {
        if (!Number.isFinite(cost[k]) || !ok(grid[k], grid[j], segs[i].len)) continue;
        const r = segment(p, segs[i].len, segs[i].grade, grid[j], grid[k]);
        const c = cost[k] + fuelOf(p, r) + (lambdaPerH * r.t) / 3600 + (k === j ? 0 : changePenalty);
        if (c < next[j]) {
          next[j] = c;
          parent[i][j] = k;
        }
      }
    }
    cost = next;
  }
  let best = 0;
  for (let j = 1; j < s; j += 1) if (cost[j] - kin(grid[j]) < cost[best] - kin(grid[best])) best = j;
  const idx = new Array(n);
  idx[n - 1] = best;
  for (let i = n - 1; i > 0; i -= 1) idx[i - 1] = parent[i][idx[i]];
  return idx.map((j) => grid[j]);
}

/** Barrido de consigna fija: energía y tiempo por km/h. */
export function sweep(p, segs, fromKph, toKph) {
  const rows = [];
  for (let v = fromKph; v <= toKph; v += 1) rows.push({ kph: v, ...evaluate(p, segs, constantSpeeds(segs, v)) });
  return rows;
}

/** Sweet spot: consigna fija que minimiza precio·energía + VdT·horas. */
export function sweetSpot(rows, price, vot) {
  return rows.reduce((best, r) => (price * r.energy + (vot * r.time) / 3600 < price * best.energy + (vot * best.time) / 3600 ? r : best));
}

// ---------------------------------------------------------------------------
// Planificador por rasantes (v0.4.0)
//
// 1. Celdas de 50 m (pendiente media de cada celda, del perfil de 25 m).
// 2. Tramos por rasante (port de buildAdaptiveSegments, lib/optimizer/speed-profile.ts):
//    una celda se une al tramo en curso mientras su pendiente no se separe más de
//    `tolerancia` (0,75 puntos) de la media del tramo, el límite no cambie y el tramo
//    no pase de 2 km. Una recta larga es un tramo; cada cambio de rasante abre otro.
// 3. Programación dinámica: una velocidad por tramo de rasante dentro de la banda
//    [V − abajo, V + arriba] (pasos de 1 km/h), con aceleración ≤ 0,4 m/s² y
//    deceleración ≤ 0,5 m/s² entre tramos, entrando y saliendo a V. Coste:
//    Σ combustible + λ · Σ t / 3600 + penalización por cambio de consigna.
//      consumo → mínimo combustible llegando a la misma hora que a V fija
//      tiempo  → mínimo tiempo sin gastar más que a V fija
//      coste   → mínimo precio·E + VdT·t (λ = VdT / precio)
// 4. Consignas: tramos de rasante consecutivos con la misma velocidad forman una
//    consigna (lo que se marca en el crucero).
// El límite legal no recorta la banda (solo se usa para avisar).

const CLASS_EDGES = [-4, -2.5, -1, 1, 2.5, 4];
export const gradeClass = (g) => CLASS_EDGES.filter((e) => g >= e).length - 3;
export const CLASS_LABEL = { "-3": "bajada fuerte", "-2": "bajada", "-1": "bajada suave", 0: "llano", 1: "subida suave", 2: "subida", 3: "subida fuerte" };

/** Tramos por rasante a partir de celdas {len, grade, limit?}. Devuelve {from, to, len, grade} en índices de celda. */
export function rasanteSegments(cells, tolerancePct = 0.75, maxLengthM = 2000) {
  const out = [];
  let cur = null;
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i];
    if (cur && cur.limit === (c.limit ?? null) && Math.abs(c.grade - cur.grade) <= tolerancePct && cur.len + c.len <= maxLengthM) {
      const len = cur.len + c.len;
      cur.grade = (cur.grade * cur.len + c.grade * c.len) / len;
      cur.len = len;
      cur.to = i + 1;
    } else {
      cur = { from: i, to: i + 1, len: c.len, grade: c.grade, limit: c.limit ?? null };
      out.push(cur);
    }
  }
  return out;
}

const fuelOf = (p, r) => (p.creditRegen ? r.net : r.fuel);

function rasanteDp(p, segs, grid, lambda, changePenalty, entry, accel = 0.4, decel = 0.5) {
  const n = segs.length;
  const S = grid.length;
  const ok = (a, b, len) => {
    const d = (b / 3.6) ** 2 - (a / 3.6) ** 2;
    return d >= 0 ? d <= 2 * accel * len + 1e-9 : -d <= 2 * decel * len + 1e-9;
  };
  const step = (i, j, k) => {
    const r = segment(p, segs[i].len, segs[i].grade, grid[j], k < 0 ? entry : grid[k]);
    return fuelOf(p, r) + (lambda * r.t) / 3600;
  };
  let cost = new Float64Array(S).fill(Infinity);
  const parent = Array.from({ length: n }, () => new Int16Array(S).fill(-1));
  for (let j = 0; j < S; j += 1) if (ok(entry, grid[j], segs[0].len)) cost[j] = step(0, j, -1);
  for (let i = 1; i < n; i += 1) {
    const next = new Float64Array(S).fill(Infinity);
    for (let j = 0; j < S; j += 1) {
      let best = Infinity;
      let arg = -1;
      for (let k = 0; k < S; k += 1) {
        if (cost[k] === Infinity || !ok(grid[k], grid[j], segs[i].len)) continue;
        const c = cost[k] + (j === k ? 0 : changePenalty) + step(i, j, k);
        if (c < best) {
          best = c;
          arg = k;
        }
      }
      if (arg >= 0) {
        next[j] = best;
        parent[i][j] = arg;
      }
    }
    cost = next;
  }
  // Se sale a V, igual que se entra: así el plan no puede "ganar" tiempo o energía
  // cinética acabando más rápido o más lento que la velocidad fija.
  const best = grid.indexOf(entry);
  const idx = new Array(n);
  idx[n - 1] = best;
  for (let i = n - 1; i > 0; i -= 1) idx[i - 1] = parent[i][idx[i]];
  return idx.map((j) => grid[j]);
}

/** Velocidad por celda a partir de una velocidad por tramo de rasante. */
export function expand(cells, segs, kphs) {
  const speeds = new Array(cells.length);
  segs.forEach((g, i) => {
    for (let c = g.from; c < g.to; c += 1) speeds[c] = kphs[i];
  });
  return speeds;
}

/** Totales recorriendo celdas {len, grade} con una velocidad por celda (sin crédito de regeneración salvo eléctricos). */
export function evaluate(p, cells, speeds) {
  let energy = 0;
  let time = 0;
  for (let i = 0; i < cells.length; i += 1) {
    const r = segment(p, cells[i].len, cells[i].grade, speeds[i], i ? speeds[i - 1] : speeds[i]);
    energy += fuelOf(p, r);
    time += r.t;
  }
  return { energy, time };
}

/**
 * Plan de consignas. `cells`: [{len, grade, limit?}] de 50 m.
 * opts: {mode, below, above, price, vot, overrides, changePenalty, step, tolerance}
 */
export function blockPlan(p, cells, kph, opts = {}) {
  const mode = opts.mode ?? "consumo";
  const below = opts.below ?? 10;
  const above = opts.above ?? 10;
  const step = opts.step ?? 1;
  const pen = opts.changePenalty ?? 0.0005;
  const grid = [];
  for (let v = kph - below; v <= kph + above; v += step) if (v >= 40) grid.push(v);
  if (!grid.includes(kph)) {
    grid.push(kph);
    grid.sort((a, b) => a - b);
  }
  const segs = rasanteSegments(cells, opts.tolerance ?? 0.75);
  const fixed = evaluate(p, cells, cells.map(() => kph));
  // Cada cambio de velocidad se reparte a lo largo del tramo de rasante (aceleración
  // suave), igual que en la programación dinámica: se evalúa por tramo, no por celda.
  const evalSegs = (k) => {
    let energy = 0;
    let time = 0;
    for (let i = 0; i < segs.length; i += 1) {
      const r = segment(p, segs[i].len, segs[i].grade, k[i], i ? k[i - 1] : kph);
      energy += fuelOf(p, r);
      time += r.t;
    }
    return { energy, time };
  };
  const run = (lambda) => {
    const k = rasanteDp(p, segs, grid, lambda, pen, kph);
    return { k, tot: evalSegs(k) };
  };
  // Se guarda el mejor plan factible de todos los λ probados; la velocidad fija es
  // siempre un candidato, así el plan nunca empeora a la velocidad fija en su criterio.
  const fixedPlan = { k: segs.map(() => kph), tot: evalSegs(segs.map(() => kph)) };
  const seen = [fixedPlan];
  const run0 = run;
  const runT = (lambda) => {
    const r = run0(lambda);
    seen.push(r);
    return r;
  };
  let res;
  if (mode === "coste") {
    const lam = (opts.vot ?? 15) / (opts.price ?? 1.55);
    res = [runT(lam), fixedPlan].reduce((x, y) => (x.tot.energy + (lam * x.tot.time) / 3600 <= y.tot.energy + (lam * y.tot.time) / 3600 ? x : y));
  }
  else if (mode === "consumo") {
    const ok = (r) => r.tot.time <= fixed.time + 0.5;
    let lo = 0;
    let hi = 1;
    let best = runT(hi);
    while (!ok(best) && hi < 1e5) {
      lo = hi;
      hi *= 2;
      best = runT(hi);
    }
    for (let it = 0; it < 14; it += 1) {
      const m = (lo + hi) / 2;
      const r = runT(m);
      if (ok(r)) {
        hi = m;
        best = r;
      } else lo = m;
    }
    res = seen.filter(ok).reduce((x, y) => (y.tot.energy < x.tot.energy ? y : x));
  } else {
    const ok = (r) => r.tot.energy <= fixed.energy + 1e-6;
    let lo = 0;
    let hi = 1;
    while (ok(runT(hi)) && hi < 1e5) {
      lo = hi;
      hi *= 2;
    }
    runT(lo);
    for (let it = 0; it < 14; it += 1) {
      const m = (lo + hi) / 2;
      const r = runT(m);
      if (ok(r)) {
        lo = m;
      } else hi = m;
    }
    res = seen.filter(ok).reduce((x, y) => (y.tot.time < x.tot.time ? y : x));
  }
  // Consignas: tramos de rasante consecutivos con la misma velocidad.
  const groups = [];
  segs.forEach((g, i) => {
    const last = groups[groups.length - 1];
    if (last && last.opt === res.k[i]) {
      last.to = g.to;
      last.segs.push(i);
    }
    else groups.push({ from: g.from, to: g.to, opt: res.k[i], segs: [i] });
  });
  // Una consigna de menos de `minHoldM` (300 m, unos 9 s) no se puede seguir con el
  // crucero: se une a la vecina de velocidad más parecida. El total se recalcula después.
  const minHold = opts.minHoldM ?? 300;
  const glen = (gr) => gr.segs.reduce((a, i) => a + segs[i].len, 0);
  for (;;) {
    let k = -1;
    for (let i = 0; i < groups.length; i += 1) if (glen(groups[i]) < minHold && (k < 0 || glen(groups[i]) < glen(groups[k]))) k = i;
    if (k < 0 || groups.length === 1) break;
    const g = groups[k];
    const l = groups[k - 1];
    const r = groups[k + 1];
    const into = !l ? r : !r ? l : Math.abs(l.opt - g.opt) <= Math.abs(r.opt - g.opt) ? l : r;
    into.from = Math.min(into.from, g.from);
    into.to = Math.max(into.to, g.to);
    into.segs = into === l ? [...l.segs, ...g.segs] : [...g.segs, ...r.segs];
    groups.splice(k, 1);
    for (let i = groups.length - 1; i > 0; i -= 1)
      if (groups[i].opt === groups[i - 1].opt) {
        groups[i - 1].to = groups[i].to;
        groups[i - 1].segs.push(...groups[i].segs);
        groups.splice(i, 1);
      }
  }
  const overrides = opts.overrides ?? {};
  const kphs = segs.map(() => kph);
  for (const gr of groups) for (const i of gr.segs) kphs[i] = Math.max(40, gr.opt + (overrides[gr.from] ?? 0));
  const speeds = expand(cells, segs, kphs);
  const blocks = groups.map((gr) => {
    let e = 0;
    let t = 0;
    let ef = 0;
    let tf = 0;
    let rise = 0;
    let up = 0;
    let down = 0;
    let L = 0;
    let main = null;
    for (const i of gr.segs) {
      const g = segs[i];
      const r = segment(p, g.len, g.grade, kphs[i], i ? kphs[i - 1] : kph);
      const f = segment(p, g.len, g.grade, kph);
      e += fuelOf(p, r);
      t += r.t;
      ef += fuelOf(p, f);
      tf += f.t;
      for (let c = g.from; c < g.to; c += 1) {
        const dz = (cells[c].grade * cells[c].len) / 100;
        rise += dz;
        up += Math.max(0, dz);
        down += Math.max(0, -dz);
      }
      L += g.len;
      if (!main || g.len > main.len) main = g;
    }
    const gradePct = (100 * rise) / L;
    return { from: gr.from, to: gr.to, lengthM: L, gradePct, climbM: up, descentM: down, cls: gradeClass(gradePct), rasantes: gr.segs.length, mainGradePct: main.grade, mainLengthM: main.len, kph: kphs[gr.segs[0]], optimalKph: gr.opt, manual: overrides[gr.from] ?? 0, energy: e, time: t, energyFixed: ef, timeFixed: tf };
  });
  const tot = blocks.reduce((a, b) => ({ energy: a.energy + b.energy, time: a.time + b.time }), { energy: 0, time: 0 });
  return { blocks, speeds, rasantes: segs.length, tot, fixed };
}
