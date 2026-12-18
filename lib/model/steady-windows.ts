/**
 * Extracción de ventanas estables de la línea temporal para calibrar el modelo
 * físico y para obtener la curva empírica consumo–velocidad.
 *
 * Una ventana de `windowSeconds` es estable si:
 *  - todos sus fotogramas tienen velocidad y caudal válidos (no se rellenan huecos),
 *  - pertenece a un único segmento de continuidad,
 *  - la velocidad media supera `minSpeedKph`,
 *  - la aceleración ajustada por mínimos cuadrados cumple |a| ≤ `maxAbsAccelerationMs2`,
 *  - el rango de velocidad dentro de la ventana es ≤ `maxSpeedSpreadKph`.
 *
 * La distancia acumulada se integra por trapecios sobre la velocidad. La
 * pendiente solo se rellena si el llamante aporta `gradeAtDistance` (perfil
 * de carretera alineado); si no, queda ausente y la ventana se marca.
 */

import type { ReconstructedTimeline, TimelineFrame } from "../telemetry/timeline.ts";
import type { SteadySample } from "./calibration.ts";

export const STEADY_WINDOWS_VERSION = "0.1.0";

export interface SteadyWindowOptions {
  windowSeconds?: number;
  minSpeedKph?: number;
  maxAbsAccelerationMs2?: number;
  maxSpeedSpreadKph?: number;
  /** Pendiente (%) del perfil alineado en una distancia recorrida desde el inicio del segmento. */
  gradeAtDistance?: (segmentId: string, distanceM: number) => number | undefined;
}

export interface SteadyWindow {
  segmentId: string;
  startSecond: number;
  endSecond: number;
  startDistanceM: number;
  distanceM: number;
  meanSpeedKph: number;
  meanFuelRateLph: number;
  accelerationMs2: number;
  gradePct?: number;
  flags: string[];
}

function slope(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den > 0 ? num / den : 0;
}

export function extractSteadyWindows(timeline: ReconstructedTimeline, options: SteadyWindowOptions = {}): SteadyWindow[] {
  const windowSeconds = options.windowSeconds ?? 10;
  const minSpeed = options.minSpeedKph ?? 40;
  const maxAccel = options.maxAbsAccelerationMs2 ?? 0.15;
  const maxSpread = options.maxSpeedSpreadKph ?? 4;

  const bySegment = new Map<string, TimelineFrame[]>();
  for (const frame of timeline.frames) {
    const list = bySegment.get(frame.segmentId) ?? [];
    list.push(frame);
    bySegment.set(frame.segmentId, list);
  }

  const windows: SteadyWindow[] = [];
  for (const [segmentId, frames] of bySegment) {
    // Distancia acumulada por trapecios; se reinicia (queda indefinida) tras un fotograma sin velocidad.
    const cumulative: (number | undefined)[] = [];
    let distance = 0;
    let valid = true;
    frames.forEach((frame, i) => {
      const v = frame.signals.speedKph?.value;
      if (v === undefined) {
        valid = false;
        cumulative.push(undefined);
        return;
      }
      if (i > 0 && valid) {
        const prev = frames[i - 1].signals.speedKph?.value;
        if (prev !== undefined) distance += ((prev + v) / 2 / 3.6) * (frame.second - frames[i - 1].second);
      }
      valid = true;
      cumulative.push(distance);
    });

    let i = 0;
    while (i < frames.length) {
      const start = frames[i].second;
      let j = i;
      while (j + 1 < frames.length && frames[j + 1].second - start <= windowSeconds + 1e-9) j += 1;
      const slice = frames.slice(i, j + 1);
      const duration = slice[slice.length - 1].second - start;
      const speeds = slice.map((f) => f.signals.speedKph?.value);
      const rates = slice.map((f) => f.signals.fuelRateLph?.value);
      const complete = speeds.every((v) => v !== undefined) && rates.every((v) => v !== undefined) && cumulative[i] !== undefined && cumulative[j] !== undefined;
      if (duration < windowSeconds * 0.9 || !complete) {
        i += 1;
        continue;
      }
      const v = speeds as number[];
      const q = rates as number[];
      const meanSpeedKph = v.reduce((a, b) => a + b, 0) / v.length;
      const accelerationMs2 = slope(slice.map((f) => f.second), v.map((x) => x / 3.6));
      const spread = Math.max(...v) - Math.min(...v);
      if (meanSpeedKph < minSpeed || Math.abs(accelerationMs2) > maxAccel || spread > maxSpread) {
        i += 1;
        continue;
      }
      const startDistanceM = cumulative[i] as number;
      const distanceM = (cumulative[j] as number) - startDistanceM;
      const gradePct = options.gradeAtDistance?.(segmentId, startDistanceM + distanceM / 2);
      windows.push({
        segmentId,
        startSecond: start,
        endSecond: slice[slice.length - 1].second,
        startDistanceM,
        distanceM,
        meanSpeedKph,
        meanFuelRateLph: q.reduce((a, b) => a + b, 0) / q.length,
        accelerationMs2,
        gradePct,
        flags: gradePct === undefined ? ["GRADE_UNKNOWN"] : [],
      });
      i = j; // ventanas contiguas sin solape
    }
  }
  return windows;
}

/** Convierte ventanas en muestras de calibración. Sin pendiente conocida, solo si se acepta suponer llano. */
export function windowsToCalibrationSamples(windows: SteadyWindow[], assumeFlatWhenUnknown = false): SteadySample[] {
  return windows
    .filter((w) => w.gradePct !== undefined || assumeFlatWhenUnknown)
    .map((w) => ({ speedKph: w.meanSpeedKph, gradePct: w.gradePct ?? 0, fuelRateLph: w.meanFuelRateLph, accelerationMs2: w.accelerationMs2 }));
}

export interface SpeedBinStat {
  binStartKph: number;
  binEndKph: number;
  windows: number;
  distanceKm: number;
  /** L/100 km ponderado por distancia: Σ litros / Σ km. */
  consumptionL100: number;
  /** Error típico aproximado entre ventanas, L/100 km. */
  standardErrorL100: number;
}

/** Curva empírica consumo–velocidad a partir de ventanas estables. */
export function consumptionBySpeedBin(windows: SteadyWindow[], binKph = 5, minWindows = 3): SpeedBinStat[] {
  const bins = new Map<number, SteadyWindow[]>();
  for (const w of windows) {
    const key = Math.floor(w.meanSpeedKph / binKph) * binKph;
    bins.set(key, [...(bins.get(key) ?? []), w]);
  }
  return [...bins.entries()]
    .filter(([, list]) => list.length >= minWindows)
    .sort(([a], [b]) => a - b)
    .map(([start, list]) => {
      const litres = list.reduce((sum, w) => sum + (w.meanFuelRateLph * (w.endSecond - w.startSecond)) / 3600, 0);
      const km = list.reduce((sum, w) => sum + w.distanceM / 1000, 0);
      const perWindow = list.map((w) => (w.meanFuelRateLph / w.meanSpeedKph) * 100);
      const mean = perWindow.reduce((a, b) => a + b, 0) / perWindow.length;
      const variance = perWindow.reduce((sum, x) => sum + (x - mean) ** 2, 0) / Math.max(1, perWindow.length - 1);
      return { binStartKph: start, binEndKph: start + binKph, windows: list.length, distanceKm: km, consumptionL100: (litres / km) * 100, standardErrorL100: Math.sqrt(variance / perWindow.length) };
    });
}
