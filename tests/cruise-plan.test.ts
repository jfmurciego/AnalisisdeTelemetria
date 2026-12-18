import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { GENERIC_COMPACT_HEV } from "../lib/model/vehicle-physics.ts";
import { constantSweep, planCruise, rasantesFromCells, sweetSpot, type Cell } from "../lib/optimizer/cruise-plan.ts";
import { buildAdaptiveSegments, buildSegments } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const run = (n: number, gradePct: number): Cell[] => Array.from({ length: n }, () => ({ lengthM: 50, gradePct }));
/** 5 km llano, 5 km al +5 %, 5 km llano, 5 km al −5 %, 5 km llano. */
const hilly = (): Cell[] => [...run(100, 0), ...run(100, 5), ...run(100, 0), ...run(100, -5), ...run(100, 0)];

test("rasantes from 50 m cells are the adaptive segments of the profile", async () => {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const cells = buildSegments(points, 50).map((c) => ({ lengthM: c.lengthM, gradePct: c.gradePct, speedLimitKph: c.speedLimitKph ?? null }));
  const ours = rasantesFromCells(cells);
  const ref = buildAdaptiveSegments(points);
  assert.equal(ours.length, ref.length);
  ours.forEach((g, i) => {
    assert.ok(Math.abs(g.lengthM - ref[i].lengthM) < 1e-6);
    assert.ok(Math.abs(g.gradePct - ref[i].gradePct) < 1e-6);
  });
  assert.equal(ours[ours.length - 1].to, cells.length);
});

test("a 400 m crest is its own rasante", () => {
  const cells = [...run(40, 0), ...run(8, 4), ...run(8, -4), ...run(40, 0)];
  assert.deepEqual(rasantesFromCells(cells).map((g) => [g.from, g.to]), [[0, 40], [40, 48], [48, 56], [56, 96]]);
});

for (const [name, p, decide] of [["generic HEV", GENERIC_COMPACT_HEV, undefined], ["Kia fitted (decides with its convex variant)", KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION]] as const) {
  test(`consumo (${name}): same arrival, no more fuel, slower on the climb, faster on the descent`, () => {
    const plan = planCruise(p, hilly(), 120, { mode: "consumo", decisionParams: decide });
    assert.ok(plan.tot.time <= plan.fixed.time + 0.5);
    assert.ok(plan.tot.energy <= plan.fixed.energy + 1e-9);
    assert.ok(plan.speeds[150] < 120, "subida por debajo de la referencia");
    assert.ok(plan.speeds[350] > 120, "bajada por encima, sin recorte por límite");
    for (const b of plan.blocks) assert.ok(b.lengthM >= 300, "ninguna consigna de menos de 300 m");
    const sum = plan.blocks.reduce((a, b) => a + b.energy, 0);
    assert.ok(Math.abs(sum - plan.tot.energy) < 1e-9, "la suma por consignas cuadra con el total");
    assert.equal(plan.speeds.length, 500);
  });
}

test("flat road: the plan is the fixed speed", () => {
  const plan = planCruise(GENERIC_COMPACT_HEV, run(400, 0), 120, { mode: "consumo" });
  assert.deepEqual([...new Set(plan.speeds)], [120]);
});

test("tiempo never spends more; coste follows the value of time; overrides add", () => {
  const p = VEHICLE_CATALOG[0];
  const fast = planCruise(p, hilly(), 120, { mode: "tiempo" });
  assert.ok(fast.tot.energy <= fast.fixed.energy + 1e-6 && fast.tot.time <= fast.fixed.time + 0.5);
  const cheap = planCruise(p, hilly(), 120, { mode: "coste", fuelPricePerUnit: 1.55, valueOfTimeEurPerH: 0 });
  const dear = planCruise(p, hilly(), 120, { mode: "coste", fuelPricePerUnit: 1.55, valueOfTimeEurPerH: 60 });
  assert.ok(cheap.tot.energy < dear.tot.energy && cheap.tot.time > dear.tot.time);
  const climb = fast.blocks.find((b) => b.gradePct > 3);
  assert.ok(climb);
  const tweaked = planCruise(p, hilly(), 120, { mode: "tiempo", overrides: { [climb.from]: -6 } });
  assert.equal(tweaked.speeds[climb.from], fast.speeds[climb.from] - 6);
});

test("sweep and sweet spot", () => {
  const rows = constantSweep(GENERIC_COMPACT_HEV, hilly(), 80, 150);
  assert.equal(rows.length, 71);
  assert.equal(sweetSpot(rows, 1.55, 0).kph, 80);
  const mid = sweetSpot(rows, 1.55, 15).kph;
  assert.ok(mid > 80 && mid < 150);
});
