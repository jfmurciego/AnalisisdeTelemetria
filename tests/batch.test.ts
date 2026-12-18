import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { REFERENCE_ENERGY_PRICES, VEHICLE_CATALOG } from "../lib/model/vehicle-catalog.ts";
import { steadyConsumptionL100 } from "../lib/model/vehicle-physics.ts";
import { analyzeRouteVehicle, renderBatchMarkdown } from "../lib/optimizer/batch.ts";
import { buildSegments } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

test("catalog profiles give plausible highway consumption at 120 km/h", () => {
  for (const vehicle of VEHICLE_CATALOG) {
    const value = steadyConsumptionL100(vehicle, 120);
    if (vehicle.energyUnit === "kWh") assert.ok(value > 14 && value < 26, `${vehicle.id}: ${value}`);
    else assert.ok(value > 4 && value < 10, `${vehicle.id}: ${value}`);
    assert.equal(vehicle.source, "assumed");
  }
});

test("batch analysis: more time budget never saves less energy", async () => {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const segments = buildSegments(points, 400);
  const vehicle = VEHICLE_CATALOG[0];
  const result = analyzeRouteVehicle("sintética", segments, vehicle, REFERENCE_ENERGY_PRICES[vehicle.id], { timeBudgetsPct: [2, 5], valuesOfTimeEurPerH: [15] });
  const [two, five] = result.strategies;
  assert.ok(five.savingPct >= two.savingPct - 1e-9);
  assert.ok(two.timeDeltaPct <= 2 + 1e-6 && five.timeDeltaPct <= 5 + 1e-6);
  assert.ok(two.savingPct > 0);
  const markdown = renderBatchMarkdown([result], "Prueba");
  assert.match(markdown, /## sintética/);
  assert.match(markdown, /\+2 % tiempo/);
});
