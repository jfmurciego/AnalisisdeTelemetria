import assert from "node:assert/strict";
import test from "node:test";
import type { CarScannerRecord } from "../lib/telemetry/inventory.ts";
import { reconstructTimeline } from "../lib/telemetry/timeline.ts";
import { consumptionBySpeedBin, extractSteadyWindows, windowsToCalibrationSamples } from "../lib/model/steady-windows.ts";

function syntheticRecords(): CarScannerRecord[] {
  const records: CarScannerRecord[] = [];
  // 0–60 s a 100 km/h estable, 60–80 s acelerando a 120, 80–140 s a 120 estable.
  for (let t = 0; t <= 140; t += 0.5) {
    const speed = t < 60 ? 100 : t < 80 ? 100 + (t - 60) : 120;
    const rate = t < 60 ? 5 : t < 80 ? 12 : 7.2;
    records.push({ seconds: t, pid: "Vehicle speed", value: speed, units: "km/h", canonicalField: "speedKph" });
    records.push({ seconds: t + 0.1, pid: "Engine fuel rate", value: rate, units: "L/h", canonicalField: "fuelRateLph" });
  }
  return records;
}

test("extracts only steady windows and leaves grade unknown without a profile", () => {
  const windows = extractSteadyWindows(reconstructTimeline(syntheticRecords()));
  assert.ok(windows.length >= 8);
  for (const w of windows) {
    assert.ok(Math.abs(w.meanSpeedKph - 100) < 1.5 || Math.abs(w.meanSpeedKph - 120) < 1.5, `ventana a ${w.meanSpeedKph}`);
    assert.ok(w.flags.includes("GRADE_UNKNOWN"));
  }
  assert.equal(windowsToCalibrationSamples(windows).length, 0);
  assert.equal(windowsToCalibrationSamples(windows, true).length, windows.length);
});

test("uses the aligned profile grade when provided", () => {
  const windows = extractSteadyWindows(reconstructTimeline(syntheticRecords()), { gradeAtDistance: () => 2 });
  assert.ok(windows.every((w) => w.gradePct === 2 && w.flags.length === 0));
});

test("empirical consumption by speed bin is distance weighted", () => {
  const bins = consumptionBySpeedBin(extractSteadyWindows(reconstructTimeline(syntheticRecords())), 5, 2);
  const at100 = bins.find((b) => b.binStartKph === 100);
  const at120 = bins.find((b) => b.binStartKph === 120);
  assert.ok(at100 && Math.abs(at100.consumptionL100 - 5) < 0.2, `100 → ${at100?.consumptionL100}`);
  assert.ok(at120 && Math.abs(at120.consumptionL100 - 6) < 0.2, `120 → ${at120?.consumptionL100}`);
});
