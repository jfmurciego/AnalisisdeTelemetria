import assert from "node:assert/strict";
import test from "node:test";
import {
  detectForcedBrakingZones,
  neutralGradePct,
  steadyTractiveForceN,
  type GradeProfilePoint,
} from "../lib/analysis/neutral-grade.ts";

const vehicle = { massKg: 1500, crr: 0.01, cdaM2: 0.65 };

/** Perfil sintético: llano 2 km, bajada 6 % 1,5 km, llano 1 km, bajada 2 % 1 km, llano 1 km. */
function syntheticProfile(stepM = 25, speedLimitKph?: number): GradeProfilePoint[] {
  const sections: Array<[number, number]> = [
    [2000, 0],
    [1500, -6],
    [1000, 0],
    [1000, -2],
    [1000, 0],
  ];
  const points: GradeProfilePoint[] = [{ distanceM: 0, elevationM: 1000, speedLimitKph }];
  let distance = 0;
  let elevation = 1000;
  for (const [length, grade] of sections) {
    for (let s = stepM; s <= length; s += stepM) {
      distance += stepM;
      elevation += (grade / 100) * stepM;
      points.push({ distanceM: distance, elevationM: elevation, speedLimitKph });
    }
  }
  return points;
}

test("neutral grade grows with speed and balances the road load", () => {
  const at100 = neutralGradePct(100, vehicle);
  const at120 = neutralGradePct(120, vehicle);
  assert.ok(Math.abs(at120 - -3.94) < 0.05, `θn(120) = ${at120}`);
  assert.ok(Math.abs(at100 - -3.05) < 0.05, `θn(100) = ${at100}`);
  assert.ok(at120 < at100);
  assert.ok(Math.abs(steadyTractiveForceN(120, at120, vehicle)) < 1e-6);
});

test("a headwind steepens the neutral grade", () => {
  const calm = neutralGradePct(120, vehicle);
  const windy = neutralGradePct(120, vehicle, { airDensityKgM3: 1.2, headwindMs: 5 });
  assert.ok(windy < calm);
});

test("flags only descents steeper than the neutral grade and quantifies the braking energy", () => {
  const result = detectForcedBrakingZones(syntheticProfile(), { vehicle, cruiseSpeedKph: 120 });
  assert.equal(result.zones.length, 1);
  const zone = result.zones[0];
  assert.ok(Math.abs(zone.startM - 2000) <= 100, `start ${zone.startM}`);
  assert.ok(Math.abs(zone.endM - 3500) <= 100, `end ${zone.endM}`);
  assert.ok(zone.steepestGradePct <= -5.9);
  // (m·g·0,06 − F0 − ½ρCdA·v²) · 1.500 m ≈ 455 kJ
  assert.ok(Math.abs(zone.brakingEnergyKJ - 455) / 455 < 0.15, `E = ${zone.brakingEnergyKJ}`);
  assert.equal(zone.speedHeadroomKJ, undefined);
  assert.deepEqual(result.breaks, []);
});

test("never bridges invalid points or large gaps", () => {
  const points = syntheticProfile();
  const middle = points.findIndex((point) => point.distanceM === 2750);
  points[middle] = { ...points[middle], elevationM: Number.NaN };
  const result = detectForcedBrakingZones(points, { vehicle, cruiseSpeedKph: 120, minZoneLengthM: 100 });
  assert.equal(result.breaks.length, 1);
  assert.equal(result.zones.length, 2);
  assert.ok(result.zones.every((zone) => zone.endM < 2750 || zone.startM > 2750));
});

test("caps the speed at the legal limit and reports headroom up to it", () => {
  const limited = detectForcedBrakingZones(syntheticProfile(25, 100), { vehicle, cruiseSpeedKph: 120 });
  assert.equal(limited.zones[0].cruiseSpeedKph, 100);
  assert.equal(limited.zones[0].speedHeadroomKJ, 0);
  const below = detectForcedBrakingZones(syntheticProfile(25, 120), { vehicle, cruiseSpeedKph: 110 });
  // ½ · 1500 · ((120/3,6)² − (110/3,6)²) ≈ 133 kJ
  assert.ok(Math.abs((below.zones[0].speedHeadroomKJ ?? 0) - 133.1) < 0.5);
});

test("lower cruise speed raises the braking energy on the same descent", () => {
  const fast = detectForcedBrakingZones(syntheticProfile(), { vehicle, cruiseSpeedKph: 120 });
  const slow = detectForcedBrakingZones(syntheticProfile(), { vehicle, cruiseSpeedKph: 90 });
  assert.ok(slow.totalBrakingEnergyKJ > fast.totalBrakingEnergyKJ);
});

test("rejects invalid vehicle parameters", () => {
  assert.throws(() => neutralGradePct(120, { massKg: 0, crr: 0.01, cdaM2: 0.6 }));
});
