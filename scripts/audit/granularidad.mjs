// Auditoría de granularidad del mapa de consignas v0.3 (docs/audit/auditoria-metodologia-v0.3.md).
//
// Uso:
//   node scripts/audit/granularidad.mjs <engine.js de la v0.3> <perfil .optimizer.csv> [km=200]
// El motor v0.3 está en tools/speed-map/engine.js de la rama del mapa de consignas.
// Compara, a igualdad de tiempo de llegada frente a crucero fijo a 120 km/h:
//   1. el plan por bloques v0.3 (≥ 1 km, pasos de 2 km/h, ±10 km/h);
//   2. una programación dinámica fina (100 m, pasos de 1 km/h, 100–140 km/h)
//      con distintos términos cuadráticos de Willans (convexidad del consumo);
//   3. el mismo cálculo fino con un híbrido que apaga el motor cuando no hay demanda.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const [enginePath, profilePath, kmArg] = process.argv.slice(2);
if (!enginePath || !profilePath) {
  console.error("Uso: node scripts/audit/granularidad.mjs <engine.js> <perfil.optimizer.csv> [km]");
  process.exit(1);
}
const E = await import(pathToFileURL(enginePath).href);
const maxM = Number(kmArg ?? 200) * 1000;
const pts = fs
  .readFileSync(profilePath, "utf8")
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith("#") && !l.startsWith("distance"))
  .map((l) => l.split(";").map(Number))
  .filter((r) => Number.isFinite(r[1]) && r[0] <= maxM)
  .map((r) => ({ d: r[0], z: r[1] }));

function zAt(d) {
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].d <= d) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  return a.z + ((d - a.d) / (b.d - a.d || 1)) * (b.z - a.z);
}
function segments(step) {
  const out = [];
  const end = pts[pts.length - 1].d;
  for (let d = pts[0].d; d + step <= end; d += step) out.push({ len: step, grade: ((zAt(d + step) - zAt(d)) / step) * 100 });
  return out;
}

// 1. Cambios de rasante: extremos locales con prominencia ≥ 3 m sobre el perfil de 25 m.
let turns = 0;
let dir = 0;
let ext = pts[0].z;
for (const q of pts) {
  if (dir >= 0) {
    if (q.z > ext) {
      ext = q.z;
      if (dir === 0) dir = 1;
    } else if (ext - q.z >= 3) {
      turns += 1;
      dir = -1;
      ext = q.z;
    }
  } else if (q.z < ext) ext = q.z;
  else if (q.z - ext >= 3) {
    turns += 1;
    dir = 1;
    ext = q.z;
  }
}
const s200 = segments(200);
const blocks = E.gradeBlocks(s200);
const km = (s200.length * 200) / 1000;
let mixed = 0;
for (const b of blocks) {
  let up = 0;
  let down = 0;
  for (let i = b.from; i < b.to; i += 1) {
    const dz = (s200[i].grade * s200[i].len) / 100;
    if (dz > 0) up += dz;
    else down -= dz;
  }
  if (up >= 5 && down >= 5) mixed += 1;
}
console.log(`Tramo: ${km.toFixed(0)} km`);
console.log(`Cambios de rasante (≥ 3 m): ${turns}, uno cada ${((km * 1000) / turns).toFixed(0)} m`);
console.log(`Bloques v0.3: ${blocks.length}, longitud media ${((km * 1000) / blocks.length).toFixed(0)} m; mezclan subida y bajada (≥ 5 m cada una): ${mixed}`);

const p = E.VEHICLES[0];
const stats = (speeds, ref) => {
  const sd = Math.sqrt(speeds.reduce((a, v) => a + (v - ref) ** 2, 0) / speeds.length);
  return `consigna ${Math.min(...speeds)}–${Math.max(...speeds)} km/h, desviación ${sd.toFixed(1)} km/h`;
};

// 2. Plan por bloques v0.3.
const bp = E.blockPlan(p, s200, 120, { mode: "consumo", below: 10, above: 10 });
console.log(`v0.3 bloques: ahorro ${(100 * (1 - bp.tot.energy / bp.fixed.energy)).toFixed(2)} %, ${stats(bp.blocks.map((b) => b.kph), 120)}`);

// 3. Programación dinámica fina a igualdad de tiempo (bisección sobre λ).
const G = 9.80665;
function hevSegment(q, len, grade, kph, entry = kph) {
  const v = kph / 3.6;
  const v0 = entry / 3.6;
  const t = len / v;
  const th = Math.atan(grade / 100);
  const force = q.massKg * G * q.crr * Math.cos(th) + q.massKg * G * Math.sin(th) + 0.5 * 1.2 * q.cdaM2 * v * v;
  const wheel = force * len + 0.5 * q.massKg * (1 + (q.rotationalInertiaFactor ?? 0)) * (v * v - v0 * v0);
  const pos = Math.max(wheel, 0);
  const neg = Math.max(-wheel, 0);
  const pw = pos / t;
  // Motor apagado sin demanda: no se cobra P_base.
  const fuel = pos > 0 ? (pos / q.marginalEfficiency + (q.quadraticLossPerW ?? 0) * pw * pw * t + q.basePowerW * t) / q.fuelLhvJPerL : 0;
  return { t, net: fuel - ((neg * q.regenEfficiency) / 3.6e6) * q.batteryFuelEquivalentLPerKWh };
}
function fineDp(q, segs, seg, lambda, lo, hi) {
  const grid = [];
  for (let v = lo; v <= hi; v += 1) grid.push(v);
  const S = grid.length;
  let cost = grid.map((v) => {
    const r = seg(q, segs[0].len, segs[0].grade, v, 120);
    return r.net + (lambda * r.t) / 3600;
  });
  const parents = [];
  for (let i = 1; i < segs.length; i += 1) {
    const next = new Float64Array(S).fill(Infinity);
    const par = new Int16Array(S);
    for (let j = 0; j < S; j += 1)
      for (let k = 0; k < S; k += 1) {
        const dv = (grid[j] / 3.6) ** 2 - (grid[k] / 3.6) ** 2;
        if (dv > 2 * 0.4 * segs[i].len || -dv > 2 * 0.5 * segs[i].len) continue;
        const r = seg(q, segs[i].len, segs[i].grade, grid[j], grid[k]);
        const c = cost[k] + r.net + (lambda * r.t) / 3600;
        if (c < next[j]) {
          next[j] = c;
          par[j] = k;
        }
      }
    parents.push(par);
    cost = next;
  }
  let b = grid.indexOf(120);
  const idx = [b];
  for (let i = parents.length - 1; i >= 0; i -= 1) {
    b = parents[i][b];
    idx.unshift(b);
  }
  return idx.map((j) => grid[j]);
}
function total(q, segs, seg, speeds) {
  let e = 0;
  let t = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const r = seg(q, segs[i].len, segs[i].grade, speeds[i], i ? speeds[i - 1] : speeds[i]);
    e += r.net;
    t += r.t;
  }
  return { e, t };
}
function sameTime(q, seg, label) {
  const segs = segments(100);
  const fixed = total(q, segs, seg, segs.map(() => 120));
  const run = (l) => {
    const sp = fineDp(q, segs, seg, l, 100, 140);
    return { sp, ...total(q, segs, seg, sp) };
  };
  let lo = 0;
  let hi = 1;
  let best = run(hi);
  while (best.t > fixed.t + 0.5 && hi < 1e4) {
    lo = hi;
    hi *= 2;
    best = run(hi);
  }
  for (let i = 0; i < 10; i += 1) {
    const m = (lo + hi) / 2;
    const r = run(m);
    if (r.t <= fixed.t + 0.5) {
      hi = m;
      best = r;
    } else lo = m;
  }
  console.log(`${label}: ahorro ${(100 * (1 - best.e / fixed.e)).toFixed(2)} %, ${stats(best.sp, 120)}`);
}
const willans = (q, ...a) => E.segment(q, ...a);
for (const k2 of [0, 3e-6, 1e-5, 3e-5]) sameTime({ ...p, quadraticLossPerW: k2 }, willans, `fino 100 m, k₂ = ${k2}`);
sameTime(p, hevSegment, "fino 100 m, híbrido con motor apagado sin demanda");
