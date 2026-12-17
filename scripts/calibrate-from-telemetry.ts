/**
 * Uso local (los CSV reales nunca entran en Git):
 *   node --experimental-strip-types scripts/calibrate-from-telemetry.ts <sesión1.csv> [sesión2.csv ...] [--assume-flat]
 *
 * Para cada sesión: registros largos → calidad → línea temporal → ventanas estables.
 * Después: curva empírica consumo–velocidad agregada y, con --assume-flat, una
 * calibración Willans provisional suponiendo pendiente nula (marcada como tal).
 * Solo imprime agregados; no escribe ficheros ni coordenadas.
 */
import { readFile } from "node:fs/promises";
import { calibrateWillans } from "../lib/model/calibration.ts";
import { consumptionBySpeedBin, extractSteadyWindows, windowsToCalibrationSamples, type SteadyWindow } from "../lib/model/steady-windows.ts";
import { GENERIC_COMPACT_HEV, steadyConsumptionL100 } from "../lib/model/vehicle-physics.ts";
import { parseCarScannerLongRecords } from "../lib/telemetry/inventory.ts";
import { applyLongRecordQuality } from "../lib/telemetry/record-quality.ts";
import { reconstructTimeline } from "../lib/telemetry/timeline.ts";

const args = process.argv.slice(2);
const assumeFlat = args.includes("--assume-flat");
const files = args.filter((a) => !a.startsWith("--"));
if (files.length === 0) {
  console.error("Indica al menos un CSV de Car Scanner (formato largo).");
  process.exit(1);
}

const all: SteadyWindow[] = [];
for (const [index, file] of files.entries()) {
  const quality = applyLongRecordQuality(parseCarScannerLongRecords(await readFile(file, "utf8")));
  const windows = extractSteadyWindows(reconstructTimeline(quality.records));
  all.push(...windows.map((w) => ({ ...w, segmentId: `s${index + 1}-${w.segmentId}` })));
  const km = windows.reduce((sum, w) => sum + w.distanceM, 0) / 1000;
  console.log(`Sesión ${index + 1}: ${windows.length} ventanas estables, ${km.toFixed(1)} km estables, ${quality.rejectedRows} filas rechazadas por calidad`);
}

console.log("\nCurva empírica (ventanas estables, sin corregir pendiente):");
console.log("  km/h      L/100km   ±ET    ventanas  km     modelo genérico");
for (const bin of consumptionBySpeedBin(all)) {
  const model = steadyConsumptionL100(GENERIC_COMPACT_HEV, (bin.binStartKph + bin.binEndKph) / 2);
  console.log(`  ${bin.binStartKph}–${bin.binEndKph}`.padEnd(12) + `${bin.consumptionL100.toFixed(2)}`.padStart(7) + `${bin.standardErrorL100.toFixed(2)}`.padStart(7) + `${bin.windows}`.padStart(9) + `${bin.distanceKm.toFixed(1)}`.padStart(7) + `${model.toFixed(2)}`.padStart(10));
}

if (assumeFlat) {
  try {
    const result = calibrateWillans(windowsToCalibrationSamples(all, true), GENERIC_COMPACT_HEV);
    console.log("\nCalibración PROVISIONAL suponiendo llano (sin GPS no se conoce la pendiente):");
    console.log(`  CdA ${result.params.cdaM2.toFixed(3)} m² · Crr ${result.params.crr.toFixed(4)} · η ${result.params.marginalEfficiency.toFixed(3)} · P_base ${(result.params.basePowerW / 1000).toFixed(2)} kW`);
    console.log(`  R² ${result.rSquared.toFixed(3)} · RMSE ${result.rmseLph.toFixed(2)} L/h · ${result.samplesUsed} ventanas · avisos: ${result.warnings.join(", ") || "ninguno"}`);
  } catch (error) {
    console.log(`\nCalibración no disponible: ${(error as Error).message}`);
  }
}
