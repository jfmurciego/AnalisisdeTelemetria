import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { batteryToFuelL, segmentEnergy } from "../lib/model/vehicle-physics.ts";
import { buildSegments, optimizeSpeedProfile } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";
// @ts-expect-error módulo JavaScript del navegador sin tipos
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

test("same-time plan never takes longer than the fixed setpoint and saves energy; grouping keeps blocks >= 1 km", async () => {
  const segs = (await route()).map((s) => ({ len: s.lengthM, grade: s.gradePct }));
  const p = engine.VEHICLES[0];
  const fixed = engine.evaluate(p, segs, engine.constantSpeeds(segs, 120));
  const plan = engine.sameTimePlan(p, segs, 120);
  const raw = engine.evaluate(p, segs, plan);
  assert.ok(raw.time <= fixed.time + 1e-6);
  assert.ok(raw.energy < fixed.energy);
  const grouped = engine.groupSetpoints(segs, plan);
  for (const b of grouped.blocks.slice(0, -1)) assert.ok(segs.slice(b.from, b.to).reduce((a: number, s: { len: number }) => a + s.len, 0) >= 1000);
  assert.ok(grouped.blocks.some((b: { kph: number }) => b.kph > 120), "la consigna puede superar 120: no se limita");
  const rows = engine.sweep(p, segs, 80, 140);
  assert.equal(engine.sweetSpot(rows, 1.55, 0).kph, 80);
  assert.ok(engine.sweetSpot(rows, 1.55, 15).kph > 80 && engine.sweetSpot(rows, 1.55, 15).kph < 140);
});

test("terrain plan: flat keeps the chosen speed, steep descents let it run, overrides add to the block", () => {
  const p = engine.VEHICLES[0];
  const segs = [
    ...Array.from({ length: 20 }, () => ({ len: 200, grade: 0 })),
    ...Array.from({ length: 20 }, () => ({ len: 200, grade: 5 })),
    ...Array.from({ length: 20 }, () => ({ len: 200, grade: -5 })),
    ...Array.from({ length: 20 }, () => ({ len: 200, grade: 0 })),
  ];
  const plan = engine.terrainPlan(p, segs, 118, 1.55, 15);
  const at = (i: number) => plan.speeds[i];
  assert.equal(at(0), 118);
  assert.ok(at(30) < 118, "subida fuerte: algo más despacio");
  assert.ok(at(50) > 125, "bajada fuerte: dejar correr");
  assert.equal(at(79), 118);
  for (const b of plan.blocks) assert.ok(b.lengthM >= 1000);
  const climb = plan.blocks.find((b: { gradePct: number }) => b.gradePct > 3);
  const tweaked = engine.terrainPlan(p, segs, 118, 1.55, 15, { [climb.from]: 3 });
  assert.equal(tweaked.speeds[30], at(30) + 3);
});
