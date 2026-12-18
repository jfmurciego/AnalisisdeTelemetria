import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GENERIC_COMPACT_DIESEL } from "../lib/model/vehicle-catalog.ts";
import { buildRouteLayer, segmentIndexAt, constantSpeedSweep, locator, runLengthDecode, runLengthEncode, sweetSpotIndex, tripCostEur } from "../lib/optimizer/speed-map.ts";
import { buildSegments } from "../lib/optimizer/speed-profile.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

async function syntheticRoute() {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const segments = buildSegments(points, 200);
  const end = points[points.length - 1].distanceM;
  // Geometría sintética: recta norte-sur, 1° ≈ 111 km.
  const geo = [0, end].map((d) => ({ distanceM: d, latitude: 40 + d / 111_000, longitude: -3.7, pkKm: d / 1000 }));
  return { segments, geo };
}

test("run-length encoding round-trips and keeps missing values as null", () => {
  const values = [120, 120, 118, undefined, undefined, 120];
  const runs = runLengthEncode(values);
  assert.deepEqual(runs, [[120, 2], [118, 1], [null, 2], [120, 1]]);
  assert.deepEqual(runLengthDecode(runs), [120, 120, 118, null, null, 120]);
});

test("locator interpolates coordinates and PK linearly and clamps at the ends", () => {
  const at = locator([{ distanceM: 0, latitude: 40, longitude: -3, pkKm: 10 }, { distanceM: 1000, latitude: 41, longitude: -4, pkKm: 11 }]);
  assert.deepEqual(at(500), { lat: 40.5, lon: -3.5, pk: 10.5 });
  assert.equal(at(5000).lat, 41);
  assert.equal(at(-10).lat, 40);
});

test("sweet spot moves to higher speeds as the value of time rises", async () => {
  const { segments } = await syntheticRoute();
  const sweep = constantSpeedSweep(GENERIC_COMPACT_DIESEL, segments, [80, 90, 100, 110, 120], 1.48);
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].timeS < sweep[i - 1].timeS, "más consigna, menos tiempo");
    assert.ok(sweep[i].energy > sweep[i - 1].energy, "más consigna, más energía");
  }
  const atZero = sweep[sweetSpotIndex(sweep, 1.48, 0)].key;
  const atHigh = sweep[sweetSpotIndex(sweep, 1.48, 60)].key;
  assert.equal(atZero, 80);
  assert.equal(atHigh, 120);
  assert.ok(Math.abs(tripCostEur({ key: 0, energy: 2, timeS: 3600 }, 1.5, 10) - 13) < 1e-9);
});

test("route layer: speeds never exceed the limit and higher VdT never travels slower", async () => {
  const { segments, geo } = await syntheticRoute();
  const layer = buildRouteLayer({ routeId: "xs", label: "XS", direction: "increasing" }, segments, geo, [{ vehicle: GENERIC_COMPACT_DIESEL, price: 1.48 }], { valuesOfTimeEurPerH: [0, 15, 60] });
  assert.equal(layer.lat.length, segments.length + 1);
  const limits = runLengthDecode(layer.limit);
  const [plans] = layer.vehicles.map((v) => v.plans);
  for (const plan of plans) {
    const speeds = runLengthDecode(plan.speeds);
    assert.equal(speeds.length, segments.length);
    speeds.forEach((v, i) => assert.ok(v !== null && v <= (limits[i] ?? Infinity) && v <= 120));
    assert.ok(plan.cues.length > 0);
  }
  for (let i = 1; i < plans.length; i += 1) {
    assert.ok(plans[i].timeS <= plans[i - 1].timeS);
    assert.ok(plans[i].energy >= plans[i - 1].energy - 1e-6);
  }
  // El plan de consumo no gasta más que la consigna fija a 120.
  assert.ok(plans[0].energy <= layer.vehicles[0].baseline.energy);
});

test("segmentIndexAt finds the containing segment, also across gaps", () => {
  const segs = [{ startM: 0 }, { startM: 200 }, { startM: 5000 }, { startM: 5200 }];
  assert.equal(segmentIndexAt(segs, 0), 0);
  assert.equal(segmentIndexAt(segs, 399), 1);
  assert.equal(segmentIndexAt(segs, 3000), 1);
  assert.equal(segmentIndexAt(segs, 5300), 3);
});
