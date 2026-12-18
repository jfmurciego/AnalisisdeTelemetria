import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION, KIA_HEV_V4, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { GENERIC_COMPACT_HEV } from "../lib/model/vehicle-physics.ts";
import { constantSweep, energyOf, gradeRuleDropKph, planCruise, rasantesFromCells, sweetSpot, type Cell } from "../lib/optimizer/cruise-plan.ts";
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
  test(`hora (${name}): same arrival, no more fuel, below the reference before the descent, faster on it`, () => {
    const plan = planCruise(p, hilly(), 120, { mode: "hora", decisionParams: decide });
    assert.ok(plan.tot.time <= plan.fixed.time + 0.5);
    assert.ok(plan.tot.energy <= plan.fixed.energy + 1e-9);
    // En el Kia (lineal) la subida va igual que el llano anterior: el tiempo ganado en la bajada se gasta donde sea.
    assert.ok(plan.speeds[150] < 120, "subida por debajo de la referencia");
    assert.ok(plan.speeds[350] > 120, "bajada por encima, sin recorte por límite");
    for (const b of plan.blocks) assert.ok(b.lengthM >= 300, "ninguna consigna de menos de 300 m");
    const sum = plan.blocks.reduce((a, b) => a + b.energy, 0);
    assert.ok(Math.abs(sum - plan.tot.energy) < 1e-9, "la suma por consignas cuadra con el total");
    assert.equal(plan.speeds.length, 500);
  });
}

test("flat road: the plan is the fixed speed", () => {
  const plan = planCruise(GENERIC_COMPACT_HEV, run(400, 0), 120, { mode: "hora" });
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

/** 6 km llano, 1,8 km al +4 %, 400 m al −2 %, 6 km llano: la subida de La Mota del Marqués (A-6 creciente, PK 206,6–208,4). */
const motaClimb = (): Cell[] => [...run(120, 0), ...run(36, 4), ...run(8, -2), ...run(120, 0)];

test("linear Willans (Kia v3) is indifferent between slowing on a climb and on the flat; a high-load knee is not", () => {
  const d = KIA_HEV_FITTED_DECISION;
  const marginal = (g: number) => {
    const a = energyOf(d, 1000, g, 120);
    const b = energyOf(d, 1000, g, 121);
    return (b.energy - a.energy) / (a.time - b.time);
  };
  assert.ok(Math.abs(marginal(4) - marginal(0)) < 1e-9, "mismo coste por segundo ganado en llano y al 4 %");
  const kia = planCruise(KIA_HEV_FITTED, motaClimb(), 120, { mode: "hora", decisionParams: d });
  assert.equal(kia.speeds[130], 120, "sin bajada que pague el tiempo, el Kia no baja en la subida");
  const knee = planCruise(GENERIC_COMPACT_HEV, motaClimb(), 120, { mode: "hora" });
  assert.ok(knee.speeds[130] < 120, "con codo de alta carga sí compensa subir más despacio");
  assert.ok(knee.tot.energy < knee.fixed.energy && knee.tot.time <= knee.fixed.time + 0.5);
});

test("the band limits the search: a wider band lets a speed outside the old band win, and bandLimited says so", () => {
  const steep = (): Cell[] => [...run(120, 0), ...run(60, 6), ...run(120, 0)];
  const narrow = planCruise(GENERIC_COMPACT_HEV, steep(), 120, { mode: "coste", fuelPricePerUnit: 1.55, valueOfTimeEurPerH: 0, belowKph: 5, aboveKph: 5 });
  const wide = planCruise(GENERIC_COMPACT_HEV, steep(), 120, { mode: "coste", fuelPricePerUnit: 1.55, valueOfTimeEurPerH: 0, belowKph: 20, aboveKph: 20 });
  assert.ok(Math.min(...wide.speeds) < 115, "gana una velocidad fuera de la banda ±5");
  assert.ok(wide.tot.energy < narrow.tot.energy);
  assert.ok(narrow.blocks.some((b) => b.bandLimited), "la banda estrecha recorta y se marca");
  const flat = planCruise(GENERIC_COMPACT_HEV, run(400, 0), 120, { mode: "hora" });
  assert.ok(flat.blocks.every((b) => !b.bandLimited));
});

test("Kia v4 in coste mode over 60–150 km/h: valuing time less brings the climb down to about 100", () => {
  const opts = { mode: "coste" as const, minKph: 60, maxKph: 150, fuelPricePerUnit: 1.55 };
  const cheap = planCruise(KIA_HEV_V4, motaClimb(), 120, { ...opts, valueOfTimeEurPerH: 10 });
  const dear = planCruise(KIA_HEV_V4, motaClimb(), 120, { ...opts, valueOfTimeEurPerH: 15 });
  assert.ok(cheap.speeds[130] <= 106 && cheap.speeds[130] >= 90, `subida a ${cheap.speeds[130]}`);
  assert.ok(dear.speeds[130] > cheap.speeds[130]);
  assert.ok(cheap.tot.energy < cheap.fixed.energy);
});

test("energySteady: a slower consigna never shows more steady consumption than the reference on a climb", () => {
  const plan = planCruise(KIA_HEV_V4, motaClimb(), 120, { mode: "coste", minKph: 60, maxKph: 150, fuelPricePerUnit: 1.55, valueOfTimeEurPerH: 10 });
  for (const b of plan.blocks) if (b.kph < 120 && b.gradePct > 1) assert.ok(b.energySteady < b.energyFixed);
});

test("consumo: the consigna drops with the grade (default rule 0 / −20 / −30 at 1 / 3 / 5 %), never below 60", () => {
  assert.equal(gradeRuleDropKph(0), 0);
  assert.equal(gradeRuleDropKph(-4), 0);
  assert.equal(gradeRuleDropKph(3), 20);
  assert.equal(gradeRuleDropKph(4), 25);
  assert.equal(gradeRuleDropKph(7), 40);
  const cells = [...run(100, 0), ...run(60, 3), ...run(60, 5), ...run(100, -3), ...run(60, 12)];
  const plan = planCruise(KIA_HEV_V4, cells, 120, { mode: "consumo" });
  assert.deepEqual([plan.speeds[50], plan.speeds[130], plan.speeds[190], plan.speeds[300], plan.speeds[350]], [120, 100, 90, 120, 60]);
  assert.ok(plan.tot.energy < plan.fixed.energy);
  const custom = planCruise(KIA_HEV_V4, cells, 120, { mode: "consumo", gradeRule: [[0, 0], [4, 40]] });
  assert.equal(custom.speeds[130], 90);
});
