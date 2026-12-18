/**
 * Calibración de la línea de Willans con muestras estables de telemetría.
 *
 * Con velocidad v, pendiente θ y caudal de combustible medido q (L/h):
 *   P_comb = q · PCI / 3600
 *          = P_base + (1/η)·P_rueda + k₂·P_rueda²
 *   P_rueda = m·g·Crr·v + ½·ρ·CdA·v³ + m·g·sin θ·v
 *
 * Es lineal en los coeficientes [P_base, m·g·Crr/η, ½·ρ·CdA/η, 1/η] sobre las
 * características [1, v, v³, m·g·sin θ·v]. Se resuelve por mínimos cuadrados.
 * Solo se usan muestras con aceleración baja y potencia en rueda positiva:
 * la línea de Willans no describe frenado ni corte de inyección.
 */

import { GRAVITY, gradeToAngle, type VehiclePhysicsParams } from "./vehicle-physics.ts";

export const CALIBRATION_VERSION = "0.2.0";

export interface SteadySample {
  speedKph: number;
  gradePct: number;
  fuelRateLph: number;
  /** Aceleración longitudinal, m/s². Se descarta la muestra si |a| supera el umbral. */
  accelerationMs2?: number;
}

export interface CalibrationOptions {
  airDensityKgM3?: number;
  maxAbsAccelerationMs2?: number;
  minSpeedKph?: number;
  minFuelRateLph?: number;
  /** Ajustar el término cuadrático k₂ (por defecto, sí cuando la pendiente varía). */
  fitQuadratic?: boolean;
}

export interface CalibrationResult {
  params: VehiclePhysicsParams;
  samplesUsed: number;
  samplesRejected: number;
  rmseLph: number;
  rSquared: number;
  warnings: string[];
  version: string;
}

export function solveLinearSystem(matrix: number[][], vector: number[]): number[] | undefined {
  const n = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-12) return undefined;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col] / a[col][col];
      for (let k = col; k <= n; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  return a.map((row, index) => row[n] / row[index]);
}

export function leastSquares(features: number[][], targets: number[]): number[] | undefined {
  const p = features[0]?.length ?? 0;
  if (features.length < p || p === 0) return undefined;
  // Escalado por columna para estabilizar v³ frente a la constante.
  const scale = Array.from({ length: p }, (_, j) => Math.max(...features.map((row) => Math.abs(row[j]))) || 1);
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  features.forEach((row, i) => {
    for (let j = 0; j < p; j += 1) {
      const xj = row[j] / scale[j];
      xty[j] += xj * targets[i];
      for (let k = 0; k < p; k += 1) xtx[j][k] += xj * (row[k] / scale[k]);
    }
  });
  const solution = solveLinearSystem(xtx, xty);
  return solution?.map((value, j) => value / scale[j]);
}

export function calibrateWillans(samples: SteadySample[], base: VehiclePhysicsParams, options: CalibrationOptions = {}): CalibrationResult {
  const rho = options.airDensityKgM3 ?? 1.2;
  const maxAccel = options.maxAbsAccelerationMs2 ?? 0.15;
  const minSpeed = options.minSpeedKph ?? 40;
  const minFuel = options.minFuelRateLph ?? 0.3;
  const warnings: string[] = [];

  const usable = samples.filter(
    (sample) =>
      Number.isFinite(sample.speedKph) &&
      Number.isFinite(sample.gradePct) &&
      Number.isFinite(sample.fuelRateLph) &&
      sample.speedKph >= minSpeed &&
      sample.fuelRateLph >= minFuel &&
      (sample.accelerationMs2 === undefined || Math.abs(sample.accelerationMs2) <= maxAccel),
  );
  const rejected = samples.length - usable.length;
  if (usable.length < 20) throw new Error(`Calibración insuficiente: ${usable.length} muestras estables (mínimo 20).`);

  const weight = base.massKg * GRAVITY;
  const features = usable.map((sample) => {
    const v = sample.speedKph / 3.6;
    return [1, v, v ** 3, weight * Math.sin(gradeToAngle(sample.gradePct)) * v];
  });
  const targets = usable.map((sample) => (sample.fuelRateLph * base.fuelLhvJPerL) / 3600);
  // Sin variación de pendiente, 1/η no es identificable: se fija η (y k₂) del perfil
  // base y se ajustan solo [P_base, m·g·Crr/η, ½·ρ·CdA/η].
  const gradeVariance = (() => {
    const mean = usable.reduce((sum, s) => sum + s.gradePct, 0) / usable.length;
    return usable.reduce((sum, s) => sum + (s.gradePct - mean) ** 2, 0) / usable.length;
  })();
  const etaFixed = gradeVariance < 0.25;
  if (etaFixed) warnings.push("ETA_FIJADA_SIN_VARIACION_DE_PENDIENTE");
  const fitQuadratic = !etaFixed && (options.fitQuadratic ?? true);
  const baseK = base.quadraticLossPerW ?? 0;

  // El término k₂·P² depende de Crr y CdA, que se estiman: iteración de punto fijo.
  let crrEstimate = base.crr;
  let cdaEstimate = base.cdaM2;
  let quadratic = baseK;
  let coeffs: number[] | undefined;
  let powers: number[] = [];
  for (let iteration = 0; iteration < 20; iteration += 1) {
    powers = usable.map((sample, i) => {
      const v = sample.speedKph / 3.6;
      return Math.max(0, weight * crrEstimate * v + 0.5 * rho * cdaEstimate * v ** 3 + features[i][3]);
    });
    if (etaFixed) {
      const reduced = leastSquares(features.map((row) => row.slice(0, 3)), targets.map((y, i) => y - features[i][3] / base.marginalEfficiency - baseK * powers[i] ** 2));
      coeffs = reduced ? [...reduced, 1 / base.marginalEfficiency, baseK] : undefined;
    } else if (fitQuadratic) {
      coeffs = leastSquares(features.map((row, i) => [...row, powers[i] ** 2]), targets);
    } else {
      const linear = leastSquares(features, targets.map((y, i) => y - baseK * powers[i] ** 2));
      coeffs = linear ? [...linear, baseK] : undefined;
    }
    if (!coeffs || !(coeffs[3] > 0)) break;
    const eta = 1 / coeffs[3];
    const nextCrr = (coeffs[1] * eta) / weight;
    const nextCda = (2 * coeffs[2] * eta) / rho;
    quadratic = coeffs[4];
    const converged = Math.abs(nextCrr - crrEstimate) < 1e-6 && Math.abs(nextCda - cdaEstimate) < 1e-5;
    crrEstimate = nextCrr > 0 ? nextCrr : crrEstimate;
    cdaEstimate = nextCda > 0 ? nextCda : cdaEstimate;
    if (converged) break;
  }
  if (!coeffs) throw new Error("Calibración degenerada: las muestras no cubren velocidades o pendientes distintas.");
  let quadraticLossPerW = quadratic;
  if (!(quadraticLossPerW >= 0 && quadraticLossPerW < 2e-5)) {
    warnings.push("K2_FUERA_DE_RANGO_SE_CONSERVA_BASE");
    quadraticLossPerW = baseK;
  }

  const [basePowerW, rollCoeff, aeroCoeff, inverseEta] = coeffs;
  const speeds = new Set(usable.map((sample) => Math.round(sample.speedKph / 5)));
  const grades = new Set(usable.map((sample) => Math.round(sample.gradePct)));
  if (speeds.size < 3) warnings.push("RANGO_VELOCIDAD_ESTRECHO");
  if (grades.size < 3) warnings.push("RANGO_PENDIENTE_ESTRECHO");

  let marginalEfficiency = 1 / inverseEta;
  if (!etaFixed && (!(inverseEta > 0) || marginalEfficiency > 0.45 || marginalEfficiency < 0.15)) {
    warnings.push("ETA_FUERA_DE_RANGO_FISICO_SE_CONSERVA_BASE");
    marginalEfficiency = base.marginalEfficiency;
  }
  let crr = (rollCoeff * marginalEfficiency) / (base.massKg * GRAVITY);
  if (!(crr > 0.004 && crr < 0.02)) {
    warnings.push("CRR_FUERA_DE_RANGO_SE_CONSERVA_BASE");
    crr = base.crr;
  }
  let cdaM2 = (2 * aeroCoeff * marginalEfficiency) / rho;
  if (!(cdaM2 > 0.3 && cdaM2 < 1.5)) {
    warnings.push("CDA_FUERA_DE_RANGO_SE_CONSERVA_BASE");
    cdaM2 = base.cdaM2;
  }
  const baseInRange = basePowerW > 0 && basePowerW < 10_000;
  const safeBase = baseInRange ? basePowerW : base.basePowerW;
  if (!baseInRange) warnings.push("P_BASE_FUERA_DE_RANGO_SE_CONSERVA_BASE");

  const finalCoeffs = coeffs;
  const predicted = features.map((row, i) => row.reduce((sum, x, j) => sum + x * finalCoeffs[j], 0) + finalCoeffs[4] * powers[i] ** 2);
  const toLph = (watts: number) => (watts * 3600) / base.fuelLhvJPerL;
  const residuals = predicted.map((value, i) => toLph(value) - usable[i].fuelRateLph);
  const mean = usable.reduce((sum, sample) => sum + sample.fuelRateLph, 0) / usable.length;
  const ssRes = residuals.reduce((sum, r) => sum + r * r, 0);
  const ssTot = usable.reduce((sum, sample) => sum + (sample.fuelRateLph - mean) ** 2, 0);

  return {
    params: {
      ...base,
      id: `${base.id}-calibrated`,
      label: `${base.label} · calibrado`,
      basePowerW: safeBase,
      marginalEfficiency,
      crr,
      cdaM2,
      quadraticLossPerW,
      source: "calibrated",
      notes: [...base.notes, `Calibrado con ${usable.length} muestras estables (v${CALIBRATION_VERSION}).`],
    },
    samplesUsed: usable.length,
    samplesRejected: rejected,
    rmseLph: Math.sqrt(ssRes / usable.length),
    rSquared: ssTot > 0 ? 1 - ssRes / ssTot : Number.NaN,
    warnings,
    version: CALIBRATION_VERSION,
  };
}
