import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { calibrateWillans, type SteadySample } from "../lib/model/calibration.ts";
import { KIA_HEV_V4 } from "../lib/model/vehicle-catalog.ts";
import { GENERIC_COMPACT_HEV, neutralGradePct, segmentEnergy, selectGear, steadyConsumptionL100, steadyFuelRateLph } from "../lib/model/vehicle-physics.ts";
import { buildSpeedCues } from "../lib/optimizer/cues.ts";
import { buildAdaptiveSegments, buildSegments, constantSpeedPlan, evaluatePlan, cruiseBand, forcedBrakingSegments, optimizeSpeedProfile, optimizeWithTimeBudget, paretoFrontier } from "../lib/optimizer/speed-profile.ts";
import { breakEvenValueOfTime, speedCostTable } from "../lib/optimizer/sweet-spot.ts";
import { parseRouteProfileCsv } from "../lib/route/profile-parser.ts";

const vehicle = GENERIC_COMPACT_HEV;
const objective = { fuelPriceEurPerL: 1.55, valueOfTimeEurPerH: 0 };

async function syntheticSegments() {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  return buildSegments(points, 200);
}

test("steady consumption grows with speed and grade within physical ranges", () => {
  const at100 = steadyConsumptionL100(vehicle, 100);
  const at120 = steadyConsumptionL100(vehicle, 120);
  assert.ok(at100 > 3 && at100 < 8, `100 km/h → ${at100}`);
  assert.ok(at120 > at100);
  assert.ok(steadyConsumptionL100(vehicle, 100, 3) > at100);
});

test("downhill beyond equilibrium produces regeneration instead of negative fuel", () => {
  const result = segmentEnergy(vehicle, 1000, -6, 120 / 3.6);
  assert.ok(result.wheelEnergyJ < 0);
  assert.ok(result.regenJ > 0);
  assert.ok(result.fuelL > 0, "el consumo base nunca es negativo");
});

test("calibration recovers the generating parameters from noiseless synthetic samples", () => {
  const truth = { ...vehicle, cdaM2: 0.68, crr: 0.011, marginalEfficiency: 0.3, basePowerW: 2500, quadraticLossPerW: 5e-6, highLoadKneeW: undefined };
  const samples: SteadySample[] = [];
  for (const speedKph of [60, 75, 90, 100, 110, 120, 130]) {
    for (const gradePct of [-1, 0, 1, 2, 3, 4]) samples.push({ speedKph, gradePct, fuelRateLph: steadyFuelRateLph(truth, speedKph, gradePct) });
  }
  const result = calibrateWillans(samples, vehicle);
  assert.ok(Math.abs(result.params.cdaM2 - 0.68) < 0.01);
  assert.ok(Math.abs(result.params.crr - 0.011) < 0.0005);
  assert.ok(Math.abs(result.params.marginalEfficiency - 0.3) < 0.005);
  assert.ok(Math.abs(result.params.basePowerW - 2500) < 50);
  assert.ok(Math.abs((result.params.quadraticLossPerW ?? 0) - 5e-6) < 3e-7);
  assert.ok(result.rSquared > 0.999);
  assert.equal(result.params.source, "calibrated");
});

test("calibration refuses too few stable samples", () => {
  assert.throws(() => calibrateWillans([{ speedKph: 100, gradePct: 0, fuelRateLph: 5 }], vehicle), /insuficiente/);
});

test("optimizer never exceeds band or posted limits", async () => {
  const segments = await syntheticSegments();
  const plan = optimizeSpeedProfile(vehicle, segments, { minKph: 90, maxKph: 120 }, { ...objective, valueOfTimeEurPerH: 20 });
  for (const s of plan.segments) {
    const max = Math.min(120, s.speedLimitKph ?? Infinity);
    // Bajo un límite inferior a la banda, la banda se desplaza conservando su anchura.
    assert.ok(s.speedKph >= Math.min(90, max - 30) && s.speedKph <= max);
  }
});

test("optimal plan costs no more than the constant-speed baseline", async () => {
  const segments = await syntheticSegments();
  const weighted = { ...objective, valueOfTimeEurPerH: 15 };
  const baseline = constantSpeedPlan(vehicle, segments, 120, weighted);
  const plan = optimizeSpeedProfile(vehicle, segments, { minKph: 90, maxKph: 120, entrySpeedKph: 120 }, weighted);
  assert.ok(plan.totals.costEur <= baseline.totals.costEur + 1e-6);
});

test("time budget is respected and saves fuel", async () => {
  const segments = await syntheticSegments();
  const baseline = constantSpeedPlan(vehicle, segments, 120, objective);
  const plan = optimizeWithTimeBudget(vehicle, segments, { minKph: 90, maxKph: 120 }, 1.55, baseline.totals.timeS, 3);
  assert.ok(plan.totals.timeS <= baseline.totals.timeS * 1.03 + 1e-6);
  assert.ok(plan.totals.netFuelL < baseline.totals.netFuelL);
  assert.ok(plan.impliedValueOfTimeEurPerH > 0);
});

test("pareto frontier trades fuel for time monotonically in time", async () => {
  const segments = await syntheticSegments();
  const frontier = paretoFrontier(vehicle, segments, { minKph: 90, maxKph: 120 }, 1.55, [0, 10, 20, 50]);
  for (let i = 1; i < frontier.length; i += 1) assert.ok(frontier[i].timeS <= frontier[i - 1].timeS + 1e-6);
});

test("sweet spot moves up with the value of time", () => {
  const cheap = speedCostTable(vehicle, { fuelPriceEurPerL: 1.55, valueOfTimeEurPerH: 0, minKph: 80, maxKph: 130 });
  const valuable = speedCostTable(vehicle, { fuelPriceEurPerL: 1.55, valueOfTimeEurPerH: 25, minKph: 80, maxKph: 130 });
  assert.equal(cheap.minConsumption.speedKph, 80);
  assert.ok(valuable.minTotalCost.speedKph > cheap.minTotalCost.speedKph);
  const breakEven = breakEvenValueOfTime(vehicle, 110, 120, 1.55);
  assert.ok(breakEven > 0);
});

test("cues are spaced, meaningful and in Spanish", async () => {
  const segments = await syntheticSegments();
  const plan = optimizeSpeedProfile(vehicle, segments, { minKph: 90, maxKph: 120, entrySpeedKph: 120 }, { ...objective, valueOfTimeEurPerH: 16 });
  const cues = buildSpeedCues(plan.segments);
  assert.equal(cues[0].action, "mantener");
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].mandatory) continue; // los avisos por límite no se filtran
    assert.ok(cues[i].changeAtM - cues[i - 1].changeAtM >= 1000);
    assert.ok(cues[i].changeAtM - cues[i].announceAtM > 300, "aviso con antelación de al menos 10 s a velocidad de autovía");
    assert.ok(Math.abs(cues[i].targetKph - cues[i].fromKph) >= 3);
    assert.match(cues[i].voiceText, /(sube|baja) a \d+/);
  }
});

test("profile parser rejects invalid rows without filling them", () => {
  const parsed = parseRouteProfileCsv("distance_m;elevation_m\n0;100\n100;x\n200;104\n");
  assert.equal(parsed.points.length, 2);
  assert.deepEqual(parsed.rejectedRows, [3]);
});

test("neutral grade at 120 km/h matches the literature order of magnitude (~ -3,9 %)", () => {
  const neutral = neutralGradePct(vehicle, 120);
  assert.ok(neutral < -3.5 && neutral > -4.3, `θn = ${neutral}`);
  assert.ok(neutralGradePct(vehicle, 90) > neutral, "a menos velocidad la pendiente neutra es más suave");
});

test("forced braking segments are the steep descents of the synthetic pass", async () => {
  const segments = await syntheticSegments();
  const forced = forcedBrakingSegments(vehicle, segments, 120);
  assert.ok(forced.length > 0);
  assert.ok(forced.every((s) => s.gradePct < -3.5 && s.startM >= 20000 && s.startM < 28000));
});

test("cruise band never exceeds the legal limit", () => {
  assert.deepEqual(cruiseBand(130, 8, 120), { minKph: 112, maxKph: 120, entrySpeedKph: 120 });
});

test("flat-only samples fix η and still fit drag and rolling terms", () => {
  const truth = { ...vehicle, cdaM2: 0.66, crr: 0.01, basePowerW: 1800, highLoadKneeW: undefined };
  const samples: SteadySample[] = [60, 70, 80, 90, 100, 110, 120, 130].flatMap((speedKph) =>
    [0, 0, 0].map(() => ({ speedKph, gradePct: 0, fuelRateLph: steadyFuelRateLph(truth, speedKph) })),
  );
  const result = calibrateWillans(samples, vehicle);
  assert.ok(result.warnings.includes("ETA_FIJADA_SIN_VARIACION_DE_PENDIENTE"));
  assert.equal(result.params.marginalEfficiency, vehicle.marginalEfficiency);
  assert.ok(Math.abs(result.params.cdaM2 - 0.66) < 0.01);
  assert.ok(Math.abs(result.params.crr - 0.01) < 0.0005);
});

test("quadratic Willans term makes the optimizer ease off on climbs", async () => {
  const segments = await syntheticSegments();
  const band = { minKph: 100, maxKph: 120, entrySpeedKph: 120 };
  const climbMean = (k: number) => {
    const plan = optimizeSpeedProfile({ ...vehicle, quadraticLossPerW: k }, segments, band, { ...objective, valueOfTimeEurPerH: 20 });
    const climb = plan.segments.filter((s) => s.startM >= 11000 && s.startM < 17000);
    const flat = plan.segments.filter((s) => s.startM >= 2000 && s.startM < 8000);
    const mean = (list: typeof climb) => list.reduce((sum, s) => sum + s.speedKph, 0) / list.length;
    return mean(flat) - mean(climb);
  };
  assert.ok(climbMean(8e-6) > climbMean(0) + 1, `diferencia llano−subida: lineal ${climbMean(0)}, cuadrático ${climbMean(8e-6)}`);
});

test("cues never leave the announced set speed above a posted limit", async () => {
  const segments = await syntheticSegments();
  const plan = optimizeSpeedProfile(vehicle, segments, { minKph: 112, maxKph: 120, entrySpeedKph: 120 }, { ...objective, valueOfTimeEurPerH: 15 });
  const cues = buildSpeedCues(plan.segments, { minSpacingM: 5000, ecoMinHoldM: 10000 });
  for (const segment of plan.segments) {
    const active = [...cues].reverse().find((c) => c.changeAtM <= segment.startM);
    if (active && segment.speedLimitKph !== undefined) assert.ok(active.targetKph <= segment.speedLimitKph, `km ${segment.startM / 1000}: ${active.targetKph} > ${segment.speedLimitKph}`);
  }
  assert.ok(cues.some((c) => c.mandatory && /límite de 100/.test(c.voiceText)));
});

test("adaptive segmentation follows grade changes instead of fixed cuts", async () => {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const segments = buildAdaptiveSegments(points);
  const climb = segments.filter((s) => s.startM >= 10000 && s.startM < 18000);
  assert.ok(climb.every((s) => Math.abs(s.gradePct - 5) < 0.8), "la subida no se mezcla con el llano");
  assert.ok(segments.length < buildSegments(points, 100).length / 3, "las rectas homogéneas se agrupan");
  assert.ok(segments.some((s) => s.startM === 10000), "el cambio de rasante abre tramo");
});

test("high-load knee makes the optimizer slow down on climbs, legal limit off", async () => {
  const { points } = parseRouteProfileCsv(await readFile(new URL("./fixtures/route-profile.synthetic.csv", import.meta.url), "utf8"));
  const segments = buildAdaptiveSegments(points);
  const band = { minKph: 90, maxKph: 130, entrySpeedKph: 120, respectLegalLimits: false };
  const climbSpeed = (params: typeof vehicle) => {
    const plan = optimizeSpeedProfile(params, segments, band, { ...objective, valueOfTimeEurPerH: 18 });
    const climb = plan.segments.filter((s) => s.startM >= 11000 && s.startM < 17000);
    return climb.reduce((a, s) => a + s.speedKph * s.lengthM, 0) / climb.reduce((a, s) => a + s.lengthM, 0);
  };
  const linear = climbSpeed({ ...vehicle, highLoadKneeW: undefined, quadraticLossPerW: 0 });
  const knee = climbSpeed(vehicle);
  assert.ok(knee < linear - 8, `subida: lineal ${linear.toFixed(1)}, con codo ${knee.toFixed(1)}`);
});

test("legal limits can be switched off only explicitly", async () => {
  const segments = await syntheticSegments();
  const capped = optimizeSpeedProfile(vehicle, segments, { minKph: 90, maxKph: 130 }, { ...objective, valueOfTimeEurPerH: 40 });
  assert.ok(capped.segments.every((s) => s.speedKph <= (s.speedLimitKph ?? 130)));
  const free = optimizeSpeedProfile(vehicle, segments, { minKph: 90, maxKph: 130, respectLegalLimits: false }, { ...objective, valueOfTimeEurPerH: 40 });
  assert.ok(free.segments.some((s) => s.speedKph > 120));
});

test("engine-off hybrids burn nothing with no wheel load and pay distance losses only when running", () => {
  const hybrid = { ...vehicle, engineOffWhenNoLoad: true, distanceFuelJPerM: 800 };
  const coasting = segmentEnergy(hybrid, 1000, -6, 120 / 3.6);
  assert.equal(coasting.fuelL, 0);
  const cruising = segmentEnergy(hybrid, 1000, 0, 120 / 3.6);
  const withoutDistance = segmentEnergy({ ...hybrid, distanceFuelJPerM: 0 }, 1000, 0, 120 / 3.6);
  assert.ok(Math.abs(cruising.fuelL - withoutDistance.fuelL - (800 * 1000) / hybrid.fuelLhvJPerL) < 1e-9);
});

test("evaluatePlan re-measures a decided plan with another model without changing speeds", async () => {
  const segments = await syntheticSegments();
  const decided = optimizeSpeedProfile(vehicle, segments, { minKph: 100, maxKph: 120, entrySpeedKph: 120 }, objective);
  const other = { ...vehicle, cdaM2: 0.8 };
  const measured = evaluatePlan(other, decided, objective, 120);
  assert.deepEqual(measured.segments.map((s) => s.speedKph), decided.segments.map((s) => s.speedKph));
  assert.ok(measured.totals.fuelL > decided.totals.fuelL);
});

test("Kia v4: gear follows the torque observed in the 5-9 pass and a climb costs friction as well as power", () => {
  const e = KIA_HEV_V4.gearedEngine!;
  assert.equal(selectGear(e, 120, 18_000).gear, 0, "llano a 120: 6ª");
  assert.equal(selectGear(e, 120, 33_000).gear, 1, "≈ 3 % a 120: 5ª");
  assert.equal(selectGear(e, 108, 40_000).gear, 2, "rampa fuerte: 4ª");
  const flat = segmentEnergy(KIA_HEV_V4, 1000, 0, 120 / 3.6).fuelL;
  const climb = segmentEnergy(KIA_HEV_V4, 1000, 4, 120 / 3.6).fuelL;
  assert.ok(Math.abs(flat - 0.0583) < 5e-4 && Math.abs(climb - 0.1175) < 5e-4);
  assert.equal(segmentEnergy(KIA_HEV_V4, 1000, -5, 120 / 3.6).fuelL, 0, "motor apagado en bajada fuerte");
});
