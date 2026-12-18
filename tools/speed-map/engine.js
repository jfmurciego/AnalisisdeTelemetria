// Motor de cálculo del mapa de consignas (JavaScript puro, se ejecuta en el navegador).
// Es un port directo de lib/model/vehicle-physics.ts y del optimizador por programación
// dinámica de lib/optimizer/speed-profile.ts; tests/speed-map-engine.test.ts comprueba
// que ambos dan los mismos números. Versión del motor: ENGINE_VERSION.
//
// Diferencia deliberada con el optimizador del repositorio: aquí la consigna NO se
// limita por el límite legal del tramo. El conductor elige; el límite solo se usa
// para avisar, si lo pide.

export const ENGINE_VERSION = "0.3.0";
const G = 9.80665;
const RHO = 1.2;
const GASOLINE = 32.0e6;
const DIESEL = 35.8e6;
const KWH = 3.6e6;

// Mismos valores que lib/model/vehicle-catalog.ts (supuestos) más el perfil ajustado
// a las pasadas del usuario (ver tools/speed-map/README.md).
export const VEHICLES = [
  { id: "kia-hev-fitted", label: "Tu Kia híbrido (ajustado a tus pasadas)", massKg: 1600, cdaM2: 0.57, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.30, quadraticLossPerW: 3e-6, basePowerW: 3900, regenEfficiency: 0.6, batteryFuelEquivalentLPerKWh: 0.32, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-compact-hev", label: "Híbrido compacto genérico", massKg: 1600, cdaM2: 0.72, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.33, quadraticLossPerW: 3e-6, basePowerW: 2000, regenEfficiency: 0.6, batteryFuelEquivalentLPerKWh: 0.32, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-small-gasoline", label: "Utilitario gasolina genérico", massKg: 1200, cdaM2: 0.64, rotationalInertiaFactor: 0.05, crr: 0.010, marginalEfficiency: 0.3, quadraticLossPerW: 4e-6, basePowerW: 3000, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-compact-diesel", label: "Compacto diésel genérico", massKg: 1450, cdaM2: 0.66, rotationalInertiaFactor: 0.04, crr: 0.009, marginalEfficiency: 0.37, quadraticLossPerW: 2e-6, basePowerW: 2200, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: DIESEL, energyUnit: "L", price: 1.48 },
  { id: "generic-suv-gasoline", label: "SUV gasolina genérico", massKg: 1750, cdaM2: 0.88, rotationalInertiaFactor: 0.04, crr: 0.011, marginalEfficiency: 0.3, quadraticLossPerW: 3e-6, basePowerW: 3200, regenEfficiency: 0, batteryFuelEquivalentLPerKWh: 0, fuelLhvJPerL: GASOLINE, energyUnit: "L", price: 1.55 },
  { id: "generic-bev", label: "Eléctrico compacto genérico", massKg: 1900, cdaM2: 0.62, rotationalInertiaFactor: 0.03, crr: 0.009, marginalEfficiency: 0.86, quadraticLossPerW: 1e-6, basePowerW: 600, regenEfficiency: 0.7, batteryFuelEquivalentLPerKWh: 1, fuelLhvJPerL: KWH, energyUnit: "kWh", price: 0.45 },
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
  const fuel = (pos / p.marginalEfficiency + (p.quadraticLossPerW ?? 0) * pw * pw * t + p.basePowerW * t) / p.fuelLhvJPerL;
  const regen = neg * p.regenEfficiency;
  return { t, fuel, net: fuel - (regen / 3.6e6) * p.batteryFuelEquivalentLPerKWh };
}

/** Totales de recorrer `segs` ({len, grade}) con una consigna por tramo. */
export function evaluate(p, segs, speeds) {
  let energy = 0;
  let time = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const r = segment(p, segs[i].len, segs[i].grade, speeds[i], i ? speeds[i - 1] : speeds[i]);
    energy += r.net;
    time += r.t;
  }
  return { energy, time };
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
    cost[j] = kin(grid[j]) + r.net + (lambdaPerH * r.t) / 3600;
  }
  for (let i = 1; i < n; i += 1) {
    const next = new Float64Array(s).fill(Infinity);
    for (let j = 0; j < s; j += 1) {
      for (let k = 0; k < s; k += 1) {
        if (!Number.isFinite(cost[k]) || !ok(grid[k], grid[j], segs[i].len)) continue;
        const r = segment(p, segs[i].len, segs[i].grade, grid[j], grid[k]);
        const c = cost[k] + r.net + (lambdaPerH * r.t) / 3600 + (k === j ? 0 : changePenalty);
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
// Optimizador por bloques de terreno (v0.3.0)
//
// La variable de decisión es una consigna entera por bloque de terreno (≥ 1 km),
// no por tramo de 200 m: el plan sale ya agrupado y se puede seguir con el crucero.
// Coste de un plan: Σ E_neta + λ · Σ t / 3600 (+ penalización por cambio de consigna).
//   consumo → mínima energía llegando a la misma hora que a velocidad fija V
//   tiempo  → mínimo tiempo gastando lo mismo que a velocidad fija V
//   coste   → mínimo precio·E + VdT·t (λ = VdT / precio), dentro de la banda
// La banda de consigna es [V − abajo, V + arriba]; nunca se recorta por el límite legal.
// La energía cinética de cada cambio se cobra en el primer tramo del bloque.

const CLASS_EDGES = [-4, -2.5, -1, 1, 2.5, 4];
export const gradeClass = (g) => CLASS_EDGES.filter((e) => g >= e).length - 3;
export const CLASS_LABEL = { "-3": "bajada fuerte", "-2": "bajada", "-1": "bajada suave", 0: "llano", 1: "subida suave", 2: "subida", 3: "subida fuerte" };

/** Bloques de terreno con clase de pendiente de 7 niveles (media móvil de 1 km) y longitud mínima. */
export function gradeBlocks(segs, minLenM = 1000) {
  const n = segs.length;
  const cls = segs.map((_, i) => {
    let s = 0;
    let w = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k += 1) {
      s += segs[k].grade * segs[k].len;
      w += segs[k].len;
    }
    return gradeClass(s / w);
  });
  const blocks = [];
  for (let i = 0; i < n; i += 1) {
    const last = blocks[blocks.length - 1];
    if (last && last.cls === cls[i]) last.to = i + 1;
    else blocks.push({ from: i, to: i + 1, cls: cls[i] });
  }
  const len = (b) => {
    let L = 0;
    for (let i = b.from; i < b.to; i += 1) L += segs[i].len;
    return L;
  };
  for (;;) {
    let k = -1;
    for (let i = 0; i < blocks.length; i += 1) if (len(blocks[i]) < minLenM && (k < 0 || len(blocks[i]) < len(blocks[k]))) k = i;
    if (k < 0 || blocks.length === 1) break;
    const b = blocks[k];
    const l = blocks[k - 1];
    const r = blocks[k + 1];
    const into = !l ? r : !r ? l : Math.abs(l.cls - b.cls) <= Math.abs(r.cls - b.cls) ? l : r;
    into.from = Math.min(into.from, b.from);
    into.to = Math.max(into.to, b.to);
    blocks.splice(k, 1);
    for (let i = blocks.length - 1; i > 0; i -= 1) if (blocks[i].cls === blocks[i - 1].cls) {
      blocks[i - 1].to = blocks[i].to;
      blocks.splice(i, 1);
    }
  }
  return blocks.map((b) => {
    let rise = 0;
    let up = 0;
    let L = 0;
    for (let i = b.from; i < b.to; i += 1) {
      const dz = (segs[i].grade * segs[i].len) / 100;
      rise += dz;
      up += Math.max(0, dz);
      L += segs[i].len;
    }
    const gradePct = (100 * rise) / L;
    return { from: b.from, to: b.to, lengthM: L, gradePct, climbM: up, cls: gradeClass(gradePct) };
  });
}

function blockTables(p, segs, blocks, grid) {
  // steady[b][j]: energía y tiempo del bloque a grid[j] sin contar su primer tramo.
  return blocks.map((b) => grid.map((v) => {
    let e = 0;
    let t = 0;
    for (let i = b.from + 1; i < b.to; i += 1) {
      const r = segment(p, segs[i].len, segs[i].grade, v);
      e += r.net;
      t += r.t;
    }
    return { e, t };
  }));
}

function blockDp(p, segs, blocks, grid, tables, lambda, changePenalty, entryIndex) {
  const B = blocks.length;
  const G = grid.length;
  const first = (b, j, k) => segment(p, segs[blocks[b].from].len, segs[blocks[b].from].grade, grid[j], grid[k]);
  let cost = new Float64Array(G);
  const parent = Array.from({ length: B }, () => new Int16Array(G).fill(-1));
  // Se entra al primer bloque a la velocidad de referencia: acelerar o frenar al inicio se paga.
  const entry = entryIndex;
  for (let j = 0; j < G; j += 1) {
    const f = first(0, j, entry);
    cost[j] = f.net + tables[0][j].e + (lambda * (f.t + tables[0][j].t)) / 3600;
  }
  for (let b = 1; b < B; b += 1) {
    const next = new Float64Array(G).fill(Infinity);
    for (let j = 0; j < G; j += 1) {
      const base = tables[b][j].e + (lambda * tables[b][j].t) / 3600;
      for (let k = 0; k < G; k += 1) {
        const f = first(b, j, k);
        const c = cost[k] + base + f.net + (lambda * f.t) / 3600 + (j === k ? 0 : changePenalty);
        if (c < next[j]) {
          next[j] = c;
          parent[b][j] = k;
        }
      }
    }
    cost = next;
  }
  // Y se sale a la velocidad de referencia: acabar más lento no puede "ahorrar" la energía
  // cinética que el trayecto a velocidad fija conserva al final.
  const last = segs[blocks[B - 1].to - 1];
  const exitBase = segment(p, last.len, last.grade, grid[entry], grid[entry]);
  const exit = (j) => {
    const x = segment(p, last.len, last.grade, grid[entry], grid[j]);
    return x.net - exitBase.net + (lambda * (x.t - exitBase.t)) / 3600;
  };
  let best = 0;
  for (let j = 1; j < G; j += 1) if (cost[j] + exit(j) < cost[best] + exit(best)) best = j;
  const idx = new Array(B);
  idx[B - 1] = best;
  for (let b = B - 1; b > 0; b -= 1) idx[b - 1] = parent[b][idx[b]];
  return idx.map((j) => grid[j]);
}

export function expand(segs, blocks, kphs) {
  const speeds = new Array(segs.length);
  blocks.forEach((b, i) => {
    for (let s = b.from; s < b.to; s += 1) speeds[s] = kphs[i];
  });
  return speeds;
}

/**
 * Plan por bloques. opts: { mode: "consumo"|"tiempo"|"coste", below, above, price, vot, overrides, changePenalty }.
 * Devuelve bloques con consigna, energía y tiempo propios, y los totales del plan y de la velocidad fija.
 */
export function blockPlan(p, segs, kph, opts = {}) {
  const mode = opts.mode ?? "consumo";
  const below = opts.below ?? 10;
  const above = opts.above ?? 10;
  const step = opts.step ?? 2;
  const grid = [];
  for (let v = kph - Math.floor(below / step) * step; v <= kph + above; v += step) if (v >= 40) grid.push(v);
  const blocks = gradeBlocks(segs);
  const tables = blockTables(p, segs, blocks, grid);
  const fixed = evaluate(p, segs, constantSpeeds(segs, kph));
  const pen = opts.changePenalty ?? 0;
  const run = (lambda) => {
    const k = blockDp(p, segs, blocks, grid, tables, lambda, pen, grid.indexOf(kph));
    return { k, tot: evaluate(p, segs, expand(segs, blocks, k)) };
  };
  let res;
  if (mode === "coste") res = run(((opts.vot ?? 15) / (opts.price ?? 1.55)));
  else {
    // λ grande → rápido; λ pequeño → ahorro. Bisección sobre el valor que cumple la restricción.
    const ok = mode === "consumo" ? (r) => r.tot.time <= fixed.time + 0.5 : (r) => r.tot.energy <= fixed.energy + 1e-6;
    let lo = 0;
    let hi = 1;
    let best = run(hi);
    if (mode === "consumo") {
      while (!ok(best) && hi < 1e4) {
        lo = hi;
        hi *= 2;
        best = run(hi);
      }
      for (let it = 0; it < 14; it += 1) {
        const m = (lo + hi) / 2;
        const r = run(m);
        if (ok(r)) {
          hi = m;
          best = r;
        } else lo = m;
      }
    } else {
      // tiempo: el mayor λ que aún no gasta más que la velocidad fija.
      best = run(0);
      lo = 0;
      hi = 1;
      while (ok(run(hi)) && hi < 1e4) {
        lo = hi;
        hi *= 2;
      }
      best = run(lo);
      for (let it = 0; it < 14; it += 1) {
        const m = (lo + hi) / 2;
        const r = run(m);
        if (ok(r)) {
          lo = m;
          best = r;
        } else hi = m;
      }
    }
    // Si el óptimo no mejora a la velocidad fija, se queda la velocidad fija.
    res = best;
  }
  const overrides = opts.overrides ?? {};
  const kphs = res.k.map((v, i) => Math.max(40, v + (overrides[blocks[i].from] ?? 0)));
  const speeds = expand(segs, blocks, kphs);
  const detail = blocks.map((b, i) => {
    let e = 0;
    let t = 0;
    let ef = 0;
    let tf = 0;
    for (let s = b.from; s < b.to; s += 1) {
      const r = segment(p, segs[s].len, segs[s].grade, speeds[s], s ? speeds[s - 1] : speeds[s]);
      const f = segment(p, segs[s].len, segs[s].grade, kph);
      e += r.net;
      t += r.t;
      ef += f.net;
      tf += f.t;
    }
    return { ...b, kph: kphs[i], optimalKph: res.k[i], manual: overrides[b.from] ?? 0, energy: e, time: t, energyFixed: ef, timeFixed: tf };
  });
  return { blocks: detail, speeds, tot: evaluate(p, segs, speeds), fixed };
}
