import assert from "node:assert/strict";
import test from "node:test";
import { buildDrivingActions, significantChanges } from "../lib/optimizer/driving-actions.ts";
import { detectBreaks, detectRasantes, simplifyVertical } from "../lib/route/rasantes.ts";

/** Perfil sintético cada 25 m: 3 km llano, 2 km subida al 4 %, 2 km bajada al 4 %, 3 km llano. */
function hill() {
  const pts = [];
  for (let d = 0; d <= 10_000; d += 25) {
    let z = 700;
    if (d > 3000 && d <= 5000) z = 700 + 0.04 * (d - 3000);
    else if (d > 5000 && d <= 7000) z = 780 - 0.04 * (d - 5000);
    pts.push({ distanceM: d, elevationM: z + 0.3 * Math.sin(d / 37) });
  }
  return pts;
}

test("Douglas-Peucker vertical conserva solo los vértices de la rasante", () => {
  const idx = simplifyVertical(hill() as { distanceM: number; elevationM: number }[], 1.5);
  assert.ok(idx.length <= 6, `vértices: ${idx.length}`);
});

test("detecta subida, bajada, cima y vaguadas del perfil", () => {
  const pts = hill();
  const r = detectRasantes(pts);
  assert.deepEqual(
    r.map((x) => x.kind),
    ["llano", "subida", "bajada", "llano"],
  );
  const up = r[1];
  assert.ok(Math.abs(up.gradePct - 4) < 0.3);
  assert.ok(Math.abs(up.startM - 3000) <= 50 && Math.abs(up.endM - 5000) <= 50);
  const b = detectBreaks(r, {}, pts);
  assert.equal(b.length, 1);
  assert.equal(b[0].kind, "cima");
  assert.ok(Math.abs(b[0].atM - 5000) <= 50);
  assert.ok(b[0].elevationM !== null && Math.abs(b[0].elevationM - 780) < 2);
});

test("un hueco de cota separa rasantes y no se interpola", () => {
  const pts = hill().map((p) => (p.distanceM > 4000 && p.distanceM < 4500 ? { ...p, elevationM: null } : p));
  const r = detectRasantes(pts);
  assert.ok(r.every((x) => x.endM <= 4000 || x.startM >= 4500));
});

test("una ondulación menor que la tolerancia no crea rasantes", () => {
  const pts = Array.from({ length: 401 }, (_, i) => ({ distanceM: i * 25, elevationM: 500 + 0.6 * Math.sin(i / 3) }));
  assert.deepEqual(detectRasantes(pts).map((x) => x.kind), ["llano"]);
});

test("cambios cercanos en el mismo sentido se funden y los pequeños se ignoran", () => {
  const plan = [
    { distanceM: 0, kph: 120 },
    { distanceM: 1000, kph: 118 },
    { distanceM: 1200, kph: 114 },
    { distanceM: 1400, kph: 110 },
    { distanceM: 4000, kph: 120 },
  ];
  assert.deepEqual(significantChanges(plan), [
    { atM: 1200, fromKph: 120, toKph: 110 },
    { atM: 4000, fromKph: 110, toKph: 120 },
  ]);
});

test("aflojar antes de la cima, dejar correr en la bajada y recuperar después", () => {
  const pts = hill();
  const r = detectRasantes(pts);
  const b = detectBreaks(r, {}, pts);
  const plan = [
    { distanceM: 0, kph: 120 },
    { distanceM: 4200, kph: 112 },
    { distanceM: 5100, kph: 128 },
    { distanceM: 7600, kph: 120 },
  ];
  const actions = buildDrivingActions(plan, r, b);
  assert.deepEqual(
    actions.map((a) => a.kind),
    ["aflojar", "dejar_correr", "recuperar"],
  );
  assert.match(actions[0].voiceText, /Cima en .*Afloja a 112/);
  assert.match(actions[1].voiceText, /Deja correr hasta 128, sin acelerar/);
  assert.match(actions[2].voiceText, /Fin de la bajada. Vuelve a 120/);
  assert.ok(actions[0].announceAtM <= 4200 - 500);
});

test("volver a subir la consigna tras una subida es recuperar", () => {
  const pts = hill();
  const r = detectRasantes(pts);
  const plan = [
    { distanceM: 0, kph: 120 },
    { distanceM: 3200, kph: 110 },
    { distanceM: 5600, kph: 110 },
    { distanceM: 8000, kph: 120 },
  ];
  const actions = buildDrivingActions(plan, r, detectBreaks(r));
  assert.equal(actions[0].kind, "aflojar");
  assert.equal(actions[actions.length - 1].kind, "recuperar");
});
