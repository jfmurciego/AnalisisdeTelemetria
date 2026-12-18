// Motor de cálculo del mapa de consignas (JavaScript puro, se ejecuta en el navegador).
// Es un port directo de lib/model/vehicle-physics.ts y del optimizador por programación
// dinámica de lib/optimizer/speed-profile.ts; tests/speed-map-engine.test.ts comprueba
// que ambos dan los mismos números. Versión del motor: ENGINE_VERSION.
//
// Diferencia deliberada con el optimizador del repositorio: aquí la consigna NO se
// limita por el límite legal del tramo. El conductor elige; el límite solo se usa
// para avisar, si lo pide.

export const ENGINE_VERSION = "0.2.0";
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

/**
 * Consignas por tramo que tardan lo mismo que ir a `kph` fijo, gastando lo mínimo:
 * bisección del valor del tiempo λ (unidades de energía por hora).
 */
export function sameTimePlan(p, segs, kph, below = 12, above = 8) {
  const target = evaluate(p, segs, constantSpeeds(segs, kph)).time;
  const lo = Math.max(30, kph - below);
  const hi = kph + above;
  let a = 0;
  let b = 2;
  let plan = optimize(p, segs, lo, hi, b);
  while (evaluate(p, segs, plan).time > target && b < 400) {
    a = b;
    b *= 2;
    plan = optimize(p, segs, lo, hi, b);
  }
  for (let it = 0; it < 10 && b - a > 0.02; it += 1) {
    const m = (a + b) / 2;
    const cand = optimize(p, segs, lo, hi, m);
    if (evaluate(p, segs, cand).time <= target) {
      b = m;
      plan = cand;
    } else a = m;
  }
  return plan;
}

/**
 * Agrupa consignas en bloques que un conductor puede seguir: mediana móvil,
 * tramos de al menos `minLenM` y cambios de al menos `minChange` km/h.
 * Devuelve bloques {from, to (exclusivo), kph} y la consigna expandida.
 */
export function groupSetpoints(segs, speeds, minLenM = 1000, minChange = 3) {
  const n = speeds.length;
  const half = 2;
  const med = speeds.map((_, i) => {
    const w = speeds.slice(Math.max(0, i - half), Math.min(n, i + half + 1)).sort((x, y) => x - y);
    return w[w.length >> 1];
  });
  let blocks = [];
  for (let i = 0; i < n; i += 1) {
    const last = blocks[blocks.length - 1];
    if (last && Math.abs(med[i] - last.ref) < minChange) last.to = i + 1;
    else blocks.push({ from: i, to: i + 1, ref: med[i] });
  }
  const len = (b) => segs.slice(b.from, b.to).reduce((a, x) => a + x.len, 0);
  // Fusiona bloques cortos con el vecino de consigna más parecida.
  let changed = true;
  while (changed && blocks.length > 1) {
    changed = false;
    let shortest = -1;
    for (let i = 0; i < blocks.length; i += 1) if (len(blocks[i]) < minLenM && (shortest < 0 || len(blocks[i]) < len(blocks[shortest]))) shortest = i;
    if (shortest < 0) break;
    const b = blocks[shortest];
    const left = blocks[shortest - 1];
    const right = blocks[shortest + 1];
    const into = !left ? right : !right ? left : Math.abs(left.ref - b.ref) <= Math.abs(right.ref - b.ref) ? left : right;
    into.from = Math.min(into.from, b.from);
    into.to = Math.max(into.to, b.to);
    blocks.splice(shortest, 1);
    changed = true;
  }
  // Consigna del bloque: media ponderada por longitud del plan, redondeada.
  blocks = blocks.map((b) => {
    let w = 0;
    let sum = 0;
    for (let i = b.from; i < b.to; i += 1) {
      w += segs[i].len;
      sum += speeds[i] * segs[i].len;
    }
    return { from: b.from, to: b.to, kph: Math.round(sum / w) };
  });
  // Une bloques contiguos que hayan quedado con la misma consigna.
  const merged = [];
  for (const b of blocks) {
    const last = merged[merged.length - 1];
    if (last && last.kph === b.kph) last.to = b.to;
    else merged.push({ ...b });
  }
  const expanded = new Array(n);
  for (const b of merged) for (let i = b.from; i < b.to; i += 1) expanded[i] = b.kph;
  return { blocks: merged, speeds: expanded };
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

/** Clase de terreno de una pendiente media (%): bajada fuerte, bajada, llano, subida, subida fuerte. */
export const terrainClass = (g) => (g <= -3.5 ? -2 : g <= -1.5 ? -1 : g < 1.5 ? 0 : g < 3.5 ? 1 : 2);

/** Bloques de terreno homogéneo de al menos `minLenM` (pendiente media móvil de 1 km). */
export function terrainBlocks(segs, minLenM = 1000) {
  const n = segs.length;
  const cls = segs.map((_, i) => {
    let s = 0;
    let w = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k += 1) {
      s += segs[k].grade * segs[k].len;
      w += segs[k].len;
    }
    return terrainClass(s / w);
  });
  const blocks = [];
  for (let i = 0; i < n; i += 1) {
    const last = blocks[blocks.length - 1];
    if (last && last.cls === cls[i]) last.to = i + 1;
    else blocks.push({ from: i, to: i + 1, cls: cls[i] });
  }
  const len = (b) => segs.slice(b.from, b.to).reduce((a, x) => a + x.len, 0);
  while (blocks.length > 1) {
    let k = -1;
    for (let i = 0; i < blocks.length; i += 1) if (len(blocks[i]) < minLenM && (k < 0 || len(blocks[i]) < len(blocks[k]))) k = i;
    if (k < 0) break;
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
    let L = 0;
    for (let i = b.from; i < b.to; i += 1) {
      rise += (segs[i].grade * segs[i].len) / 100;
      L += segs[i].len;
    }
    return { from: b.from, to: b.to, cls: b.cls, lengthM: L, gradePct: (100 * rise) / L };
  });
}

/**
 * Consigna por bloque de terreno alrededor de la velocidad elegida `kph`:
 *   consigna_b = kph + clamp(sweetSpot_b − sweetSpot_llano, −10, +15)
 * donde cada sweet spot minimiza precio·energía + VdT·tiempo a velocidad fija
 * (VdT mínimo de 5 €/h para que el llano no quede en el tope inferior).
 * `overrides` (desplazamientos manuales por índice de inicio de bloque) se suman después.
 */
export function terrainPlan(p, segs, kph, price, vot, overrides = {}) {
  const v = Math.max(vot, 5);
  const ssFlat = sweetSpot(sweep(p, [{ len: 1000, grade: 0 }], 60, 170), price, v).kph;
  const raw = terrainBlocks(segs).map((b) => {
    const ss = sweetSpot(sweep(p, segs.slice(b.from, b.to), 60, 170), price, v).kph;
    // Diferencias de 1 km/h son ruido del modelo: se ignoran.
    const delta = Math.abs(ss - ssFlat) < 2 ? 0 : Math.max(-10, Math.min(15, ss - ssFlat));
    return { ...b, suggestedKph: kph + delta };
  });
  // Une bloques vecinos con la misma consigna sugerida.
  const merged = [];
  for (const b of raw) {
    const last = merged[merged.length - 1];
    if (last && last.suggestedKph === b.suggestedKph) {
      last.gradePct = (last.gradePct * last.lengthM + b.gradePct * b.lengthM) / (last.lengthM + b.lengthM);
      last.lengthM += b.lengthM;
      last.to = b.to;
    } else merged.push({ ...b });
  }
  const blocks = merged.map((b) => {
    const manual = overrides[b.from] ?? 0;
    return { ...b, kph: Math.max(40, b.suggestedKph + manual), manual };
  });
  const speeds = new Array(segs.length);
  for (const b of blocks) for (let i = b.from; i < b.to; i += 1) speeds[i] = b.kph;
  return { blocks, speeds };
}
