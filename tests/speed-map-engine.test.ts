import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { batteryToFuelL, segmentEnergy } from "../lib/model/vehicle-physics.ts";
import { buildAdaptiveSegments, buildSegments, optimizeSpeedProfile } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";
import * as engine from "../tools/speed-map/engine.js";

async function route() {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  // Sin límites: el motor del mapa no restringe la consigna por el límite legal.
  return buildSegments(points.map((p) => ({ distanceM: p.distanceM, elevationM: p.elevationM })), 200);
}

test("engine vehicles mirror the repository catalog", () => {
  for (const v of VEHICLE_CATALOG) {
    const e = engine.VEHICLES.find((x: { id: string }) => x.id === v.id);
    assert.ok(e, v.id);
    for (const key of ["massKg", "cdaM2", "crr", "marginalEfficiency", "basePowerW", "regenEfficiency", "batteryFuelEquivalentLPerKWh", "fuelLhvJPerL"] as const) assert.equal(e[key], v[key], `${v.id}.${key}`);
  }
});

test("engine segment energy equals vehicle-physics", () => {
  for (const v of VEHICLE_CATALOG) {
    const p = engine.VEHICLES.find((x: { id: string }) => x.id === v.id);
    for (const [grade, kph, entry] of [[0, 120, 120], [3.5, 100, 110], [-5, 110, 100]]) {
      const ts = segmentEnergy(v, 200, grade, kph / 3.6, entry / 3.6);
      const js = engine.segment(p, 200, grade, kph, entry);
      assert.ok(Math.abs(js.t - ts.timeS) < 1e-9);
      assert.ok(Math.abs(js.net - (ts.fuelL - batteryToFuelL(v, ts.regenJ))) < 1e-12);
    }
  }
});

test("engine DP reproduces optimizeSpeedProfile without limits", async () => {
  const segs = await route();
  const v = VEHICLE_CATALOG[1];
  const p = engine.VEHICLES.find((x: { id: string }) => x.id === v.id);
  const ts = optimizeSpeedProfile(v, segs, { minKph: 100, maxKph: 125 }, { fuelPriceEurPerL: 1, valueOfTimeEurPerH: 8 });
  const js = engine.optimize(p, segs.map((s) => ({ len: s.lengthM, grade: s.gradePct })), 100, 125, 8);
  assert.deepEqual(js, ts.segments.map((s) => s.speedKph));
});

function hilly() {
  const run = (n: number, grade: number) => Array.from({ length: n }, () => ({ len: 200, grade }));
  return [...run(25, 0), ...run(25, 5), ...run(25, 0), ...run(25, -5), ...run(25, 0)];
}

test("block plan (consumo): same arrival time, no more energy, slower on the climb and faster on the descent", () => {
  const p = engine.VEHICLES[0];
  const segs = hilly();
  const plan = engine.blockPlan(p, segs, 120, { mode: "consumo" });
  assert.ok(plan.tot.time <= plan.fixed.time + 0.5);
  assert.ok(plan.tot.energy <= plan.fixed.energy + 1e-9);
  assert.ok(plan.speeds[37] < 120, "subida: por debajo de la referencia");
  assert.ok(plan.speeds[87] > 120, "bajada: por encima, sin recorte por límite");
  assert.ok(plan.speeds[plan.speeds.length - 1] >= 118, "no se frena al final para cobrarse la energía cinética");
  for (const b of plan.blocks) assert.ok(b.lengthM >= 300, "ninguna consigna de menos de 300 m");
  const total = plan.blocks.reduce((a: number, b: { energy: number }) => a + b.energy, 0);
  assert.ok(Math.abs(total - plan.tot.energy) < 1e-9, "la suma por bloques cuadra con el total");
});

test("block plan (tiempo) never spends more than the fixed setpoint; coste uses the value of time; overrides add", () => {
  const p = engine.VEHICLES[1];
  const segs = hilly();
  const fast = engine.blockPlan(p, segs, 120, { mode: "tiempo" });
  assert.ok(fast.tot.energy <= fast.fixed.energy + 1e-6);
  assert.ok(fast.tot.time <= fast.fixed.time + 0.5);
  const cheap = engine.blockPlan(p, segs, 120, { mode: "coste", price: 1.55, vot: 0 });
  const dear = engine.blockPlan(p, segs, 120, { mode: "coste", price: 1.55, vot: 60 });
  assert.ok(cheap.tot.energy < dear.tot.energy && cheap.tot.time > dear.tot.time);
  const climb = fast.blocks.find((b: { gradePct: number }) => b.gradePct > 3);
  assert.ok(climb);
  const tweaked = engine.blockPlan(p, segs, 120, { mode: "tiempo", overrides: { [climb.from]: -6 } });
  assert.equal(tweaked.speeds[37], fast.speeds[37] - 6);
});

test("sweep and sweet spot", () => {
  const p = engine.VEHICLES[0];
  const rows = engine.sweep(p, hilly(), 80, 150);
  assert.equal(engine.sweetSpot(rows, 1.55, 0).kph, 80);
  const mid = engine.sweetSpot(rows, 1.55, 15).kph;
  assert.ok(mid > 80 && mid < 150);
  assert.ok(engine.sweetSpot(rows, 1.55, 40).kph > mid);
});

test("rasante segments reproduce buildAdaptiveSegments from 50 m cells", async () => {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const ts = buildAdaptiveSegments(points);
  const cells = buildSegments(points, 50).map((c) => ({ len: c.lengthM, grade: c.gradePct, limit: c.speedLimitKph ?? null }));
  const js = engine.rasanteSegments(cells);
  assert.equal(js.length, ts.length);
  js.forEach((g: { len: number; grade: number }, i: number) => {
    assert.ok(Math.abs(g.len - ts[i].lengthM) < 1e-6);
    assert.ok(Math.abs(g.grade - ts[i].gradePct) < 1e-9);
  });
});

test("a 400 m crest gets its own rasante and its own setpoint is possible", () => {
  const cells = [
    ...Array.from({ length: 40 }, () => ({ len: 50, grade: 0 })),
    ...Array.from({ length: 8 }, () => ({ len: 50, grade: 4 })),
    ...Array.from({ length: 8 }, () => ({ len: 50, grade: -4 })),
    ...Array.from({ length: 40 }, () => ({ len: 50, grade: 0 })),
  ];
  const segs = engine.rasanteSegments(cells);
  assert.deepEqual(segs.map((g: { from: number; to: number }) => [g.from, g.to]), [[0, 40], [40, 48], [48, 56], [56, 96]]);
  const plan = engine.blockPlan(engine.VEHICLES[0], cells, 120, { mode: "consumo" });
  assert.ok(plan.tot.energy <= plan.fixed.energy + 1e-9 && plan.tot.time <= plan.fixed.time + 0.5);
});
