/**
 * Pendiente neutra y zonas de frenada forzada a velocidad constante.
 *
 * Versión: NEUTRAL_GRADE_VERSION.
 *
 * Fórmulas (SI; θ = atan(pendiente)):
 *   F0        = m · g · C_rr                                   [N]
 *   F_aero(v) = ½ · ρ · CdA · (v + v_viento)² · signo           [N]
 *   F_trac    = F0 · cos θ + F_aero(v) + m · g · sin θ          [N]
 *   θ_n(v)    : F_trac(θ_n) = 0  →  bajada en la que la gravedad equilibra la resistencia
 *   E_freno   = Σ max(−F_trac, 0) · Δs                          [J]  energía que el cruise
 *               control debe disipar (fricción o regeneración) para no superar la consigna.
 *   E_margen  = ½ · m · (v_límite² − v_consigna²)               [J]  energía que podría
 *               absorberse dejando subir la velocidad hasta el límite legal.
 *
 * Entradas: perfil `distanceM`/`elevationM` (y `speedLimitKph` opcional), masa, C_rr, CdA,
 * densidad del aire y viento de cara. Los parámetros de vehículo son supuestos salvo que el
 * llamante los haya calibrado.
 *
 * Reglas de datos: un punto con distancia o cota no finita, o un salto de distancia no
 * creciente o mayor que `maxGapM`, corta el perfil. Ninguna zona atraviesa un corte y nada
 * se interpola.
 */

export const NEUTRAL_GRADE_VERSION = "0.1.0";

const GRAVITY = 9.80665;

export interface RoadLoadParams {
  massKg: number;
  crr: number;
  cdaM2: number;
}

export interface AirConditions {
  airDensityKgM3: number;
  /** Viento de cara positivo, m/s. */
  headwindMs: number;
}

export const STANDARD_AIR: AirConditions = { airDensityKgM3: 1.2, headwindMs: 0 };

export interface GradeProfilePoint {
  distanceM: number;
  elevationM: number;
  speedLimitKph?: number;
}

export interface ForcedBrakingOptions {
  vehicle: RoadLoadParams;
  /** Consigna del cruise control; se limita al límite legal del tramo cuando existe. */
  cruiseSpeedKph: number;
  air?: AirConditions;
  /** Ventana centrada para suavizar la pendiente, m. Por defecto 200. */
  gradeWindowM?: number;
  /** Longitud mínima para informar una zona, m. Por defecto 200. */
  minZoneLengthM?: number;
  /** Mayor separación entre puntos aceptada sin cortar el perfil, m. Por defecto 500. */
  maxGapM?: number;
}

export interface ForcedBrakingZone {
  startM: number;
  endM: number;
  lengthM: number;
  elevationDropM: number;
  meanGradePct: number;
  steepestGradePct: number;
  cruiseSpeedKph: number;
  neutralGradePct: number;
  /** Energía a disipar manteniendo la consigna, kJ. */
  brakingEnergyKJ: number;
  /** Energía absorbible subiendo hasta el límite legal (si se conoce), kJ. */
  speedHeadroomKJ?: number;
}

export interface ForcedBrakingResult {
  version: string;
  zones: ForcedBrakingZone[];
  totalBrakingEnergyKJ: number;
  /** Índices de puntos tras los que el perfil se cortó por datos inválidos o huecos. */
  breaks: number[];
  assumptions: string[];
}

function aeroForceN(speedMs: number, vehicle: RoadLoadParams, air: AirConditions): number {
  const relative = speedMs + air.headwindMs;
  return 0.5 * air.airDensityKgM3 * vehicle.cdaM2 * relative * Math.abs(relative);
}

/** Fuerza de tracción necesaria a velocidad constante sobre una pendiente dada, N. */
export function steadyTractiveForceN(
  speedKph: number,
  gradePct: number,
  vehicle: RoadLoadParams,
  air: AirConditions = STANDARD_AIR,
): number {
  const theta = Math.atan(gradePct / 100);
  const weight = vehicle.massKg * GRAVITY;
  return weight * vehicle.crr * Math.cos(theta) + aeroForceN(speedKph / 3.6, vehicle, air) + weight * Math.sin(theta);
}

/**
 * Pendiente neutra (negativa, en %) a una velocidad: bajada en la que la fuerza de tracción
 * necesaria es cero. Más pronunciada que este valor, mantener la velocidad exige frenar.
 */
export function neutralGradePct(speedKph: number, vehicle: RoadLoadParams, air: AirConditions = STANDARD_AIR): number {
  assertVehicle(vehicle);
  if (!(speedKph > 0)) throw new Error("La velocidad debe ser positiva.");
  const weight = vehicle.massKg * GRAVITY;
  const aero = aeroForceN(speedKph / 3.6, vehicle, air);
  // F0·cosθ + aero + W·sinθ = 0 → W·C_rr·cosθ + W·sinθ = −aero.
  // Con R = W·√(1+C_rr²) y φ = atan(C_rr): R·sin(θ+φ) = −aero.
  const r = weight * Math.hypot(1, vehicle.crr);
  const ratio = -aero / r;
  if (ratio < -1) return Number.NEGATIVE_INFINITY;
  const theta = Math.asin(ratio) - Math.atan(vehicle.crr);
  return Math.tan(theta) * 100;
}

function assertVehicle(vehicle: RoadLoadParams): void {
  if (!(vehicle.massKg > 0) || !(vehicle.crr >= 0) || !(vehicle.cdaM2 >= 0)) {
    throw new Error("Parámetros de vehículo inválidos: masa > 0, C_rr ≥ 0 y CdA ≥ 0.");
  }
}

interface Interval {
  startM: number;
  endM: number;
  startElevationM: number;
  endElevationM: number;
  gradePct: number;
  speedLimitKph?: number;
  runId: number;
}

function splitRuns(points: GradeProfilePoint[], maxGapM: number): { runs: GradeProfilePoint[][]; breaks: number[] } {
  const runs: GradeProfilePoint[][] = [];
  const breaks: number[] = [];
  let current: GradeProfilePoint[] = [];
  points.forEach((point, index) => {
    const valid = Number.isFinite(point.distanceM) && Number.isFinite(point.elevationM);
    const previous = current[current.length - 1];
    const continuous =
      valid && previous !== undefined && point.distanceM > previous.distanceM && point.distanceM - previous.distanceM <= maxGapM;
    if (valid && (previous === undefined || continuous)) {
      current.push(point);
      return;
    }
    if (current.length > 0) {
      runs.push(current);
      breaks.push(index - 1);
    }
    current = valid ? [point] : [];
  });
  if (current.length > 0) runs.push(current);
  return { runs, breaks };
}

function smoothedIntervals(run: GradeProfilePoint[], windowM: number, runId: number): Interval[] {
  const intervals: Interval[] = [];
  for (let i = 0; i < run.length - 1; i += 1) {
    const mid = (run[i].distanceM + run[i + 1].distanceM) / 2;
    let before = i;
    let after = i + 1;
    while (before > 0 && mid - run[before].distanceM < windowM / 2) before -= 1;
    while (after < run.length - 1 && run[after].distanceM - mid < windowM / 2) after += 1;
    const span = run[after].distanceM - run[before].distanceM;
    intervals.push({
      startM: run[i].distanceM,
      endM: run[i + 1].distanceM,
      startElevationM: run[i].elevationM,
      endElevationM: run[i + 1].elevationM,
      gradePct: ((run[after].elevationM - run[before].elevationM) / span) * 100,
      speedLimitKph: run[i].speedLimitKph,
      runId,
    });
  }
  return intervals;
}

/**
 * Detecta las bajadas en las que mantener la consigna del cruise control obliga a frenar
 * o regenerar, y cuantifica esa energía.
 */
export function detectForcedBrakingZones(points: GradeProfilePoint[], options: ForcedBrakingOptions): ForcedBrakingResult {
  assertVehicle(options.vehicle);
  if (!(options.cruiseSpeedKph > 0)) throw new Error("La consigna debe ser positiva.");
  const air = options.air ?? STANDARD_AIR;
  const windowM = options.gradeWindowM ?? 200;
  const minZoneLengthM = options.minZoneLengthM ?? 200;
  const maxGapM = options.maxGapM ?? 500;
  if (!(windowM > 0)) throw new Error("La ventana de pendiente debe ser positiva.");

  const { runs, breaks } = splitRuns(points, maxGapM);
  const intervals = runs.flatMap((run, runId) => smoothedIntervals(run, windowM, runId));

  const zones: ForcedBrakingZone[] = [];
  let open: { intervals: Interval[]; brakingJ: number; speedKph: number; limitKph?: number } | undefined;

  const close = () => {
    if (!open) return;
    const first = open.intervals[0];
    const last = open.intervals[open.intervals.length - 1];
    const lengthM = last.endM - first.startM;
    if (lengthM >= minZoneLengthM) {
      const drop = first.startElevationM - last.endElevationM;
      const v = open.speedKph / 3.6;
      const headroom =
        open.limitKph !== undefined && open.limitKph > open.speedKph
          ? 0.5 * options.vehicle.massKg * ((open.limitKph / 3.6) ** 2 - v ** 2)
          : open.limitKph !== undefined
            ? 0
            : undefined;
      zones.push({
        startM: first.startM,
        endM: last.endM,
        lengthM,
        elevationDropM: drop,
        meanGradePct: (-drop / lengthM) * 100,
        steepestGradePct: Math.min(...open.intervals.map((interval) => interval.gradePct)),
        cruiseSpeedKph: open.speedKph,
        neutralGradePct: neutralGradePct(open.speedKph, options.vehicle, air),
        brakingEnergyKJ: open.brakingJ / 1000,
        speedHeadroomKJ: headroom === undefined ? undefined : headroom / 1000,
      });
    }
    open = undefined;
  };

  let total = 0;
  for (const interval of intervals) {
    const limit = interval.speedLimitKph;
    const speedKph = limit !== undefined && limit > 0 ? Math.min(options.cruiseSpeedKph, limit) : options.cruiseSpeedKph;
    const force = steadyTractiveForceN(speedKph, interval.gradePct, options.vehicle, air);
    const surplus = force < 0 ? -force * (interval.endM - interval.startM) : 0;
    total += surplus;
    const contiguous = open !== undefined && open.intervals[open.intervals.length - 1].runId === interval.runId;
    if (surplus > 0) {
      if (!contiguous || open?.speedKph !== speedKph) close();
      if (!open) open = { intervals: [], brakingJ: 0, speedKph, limitKph: limit };
      open.intervals.push(interval);
      open.brakingJ += surplus;
    } else {
      close();
    }
  }
  close();

  return {
    version: NEUTRAL_GRADE_VERSION,
    zones,
    totalBrakingEnergyKJ: total / 1000,
    breaks,
    assumptions: [
      "Velocidad constante igual a min(consigna, límite del tramo).",
      `Pendiente suavizada con ventana centrada de ${windowM} m.`,
      "Parámetros de vehículo no calibrados salvo que el llamante indique lo contrario.",
      "La energía de frenado incluye la parte que un híbrido regenera; su recuperación no se descuenta aquí.",
    ],
  };
}
