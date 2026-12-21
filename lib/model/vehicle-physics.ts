/**
 * Modelo físico de carga en carretera y consumo de combustible (Willans).
 *
 * Fórmulas (SI):
 *   F_rodadura = m · g · Crr · cos θ
 *   F_pendiente = m · g · sin θ
 *   F_aero     = ½ · ρ · CdA · (v + v_viento)² · signo
 *   E_rueda    = (F_rodadura + F_pendiente + F_aero) · L + ½ · m·(1+δ) · (v₂² − v₁²)
 *   P_rueda    = max(E_rueda, 0) / t
 *   E_comb     = (P_rueda / η_marginal + k₂ · P_rueda² + c · max(P_rueda − P_codo, 0) / η_marginal + P_base) · t
 *   (Willans cuadrático con "codo" de alta carga: por encima de P_codo la caja
 *    reduce, sube el régimen o el híbrido fuerza el térmico y cada kW extra cuesta
 *    (1 + c) veces más. Solo esta no linealidad hace que subir más despacio ahorre:
 *    con k₂ = 0 y sin codo, el término de pendiente no depende de la velocidad y el
 *    coste de ganar un segundo es el mismo en llano que en subida mientras P_rueda > 0.
 *    En los perfiles genéricos k₂ y el codo son supuestos; en el Kia no se han
 *    observado hasta ≈ 40 kW, así que su ajuste es lineal.)
 *   litros     = E_comb / PCI_volumétrico
 *
 * Cuando E_rueda < 0 el vehículo debe frenar; un híbrido recupera una fracción
 * (`regenEfficiency`) que se contabiliza como crédito de batería, separado del
 * combustible, y solo se convierte a litros equivalentes con un factor declarado.
 *
 * Todos los parámetros por defecto son supuestos (`assumed`) hasta calibrarse
 * con telemetría propia mediante `calibrateWillans`.
 */

export const PHYSICS_MODEL_VERSION = "0.3.0";

export const GRAVITY = 9.80665;
/** Poder calorífico inferior de la gasolina E5 ≈ 32,0 MJ/L. */
export const GASOLINE_LHV_J_PER_L = 32.0e6;
export const DIESEL_LHV_J_PER_L = 35.8e6;
/** Para eléctricos la "unidad de combustible" es 1 kWh de batería. */
export const KWH_J = 3.6e6;

export type ParameterSource = "assumed" | "datasheet" | "calibrated";

export interface VehiclePhysicsParams {
  id: string;
  label: string;
  /** Masa en orden de marcha + ocupantes + carga, kg. */
  massKg: number;
  /** Coeficiente aerodinámico × área frontal, m². */
  cdaM2: number;
  /** Factor de inercia rotacional δ (m_eff = m·(1+δ)); 0,03–0,05 en turismos. */
  rotationalInertiaFactor?: number;
  /** Coeficiente de resistencia a la rodadura, adimensional. */
  crr: number;
  /** Rendimiento marginal depósito→rueda (pendiente de la línea de Willans). */
  marginalEfficiency: number;
  /**
   * Término cuadrático de Willans k₂ (1/W): pérdidas que crecen con el cuadrado
   * de la potencia (régimen alto, reducciones, motor térmico forzado en híbridos).
   * 0 = Willans lineal. Si es > 0, subir más despacio ahorra; con 0 y sin codo, no.
   */
  quadraticLossPerW?: number;
  /** Potencia en rueda a partir de la cual el rendimiento cae (reducción de marcha, régimen alto), W. */
  highLoadKneeW?: number;
  /**
   * Fracción del trabajo gravitatorio que se paga con combustible (1 = todo). En un híbrido la
   * batería cubre parte de las subidas y se recarga en las bajadas, así que el coste efectivo de
   * la pendiente es menor que el del aire o la rodadura. Solo afecta al modelo de Willans.
   */
  gradeWorkFactor?: number;
  /** Sobrecoste relativo de cada W por encima del codo (0,3 = un 30 % más de combustible por W). */
  highLoadPenalty?: number;
  /**
   * Híbridos: el motor térmico se apaga cuando la potencia en rueda es ≤ 0, de modo
   * que `basePowerW` solo se paga con el motor encendido (observado en la pasada real
   * del Kia: caudal 0 L/h con potencia negativa y en bajadas de más del 2 %).
   */
  engineOffWhenNoLoad?: boolean;
  /**
   * Combustible químico por metro con el motor encendido, J/m: pérdidas que crecen
   * con el régimen y por tanto con la velocidad (equivale a un término c·v en L/h).
   */
  distanceFuelJPerM?: number;
  /** Potencia química consumida con independencia de la carga (fricción, auxiliares), W. */
  basePowerW: number;
  /** Fracción de la energía de frenado recuperada en batería (0 si no es híbrido). */
  regenEfficiency: number;
  /** Litros de combustible equivalentes a 1 kWh de batería (≈ 1 / (η_motor·PCI)). */
  batteryFuelEquivalentLPerKWh: number;
  fuelLhvJPerL: number;
  /** Unidad del portador de energía: litros de combustible o kWh de batería (eléctricos). */
  energyUnit?: "L" | "kWh";
  /**
   * Modelo de motor con marchas (sustituye a η_marginal, k₂, codo y P_base si está presente):
   *   marcha = la más larga cuyo par P_rueda/ω no pasa `maxTorqueNm` y cuyo régimen ≥ `minRpm`
   *   P_fricción = FMEP(N)·V_d·N/120, FMEP = a + b·N + c·N² bar (N en miles de rpm)
   *   E_comb = (E_rueda⁺/η_transmisión + P_fricción·t) / η_indicado; 0 si E_rueda ≤ 0 y `engineOffWhenNoLoad`
   * Reducir de marcha sube el régimen y con él la fricción: subir rápido cuesta más de lo
   * que dice la potencia sola.
   */
  gearedEngine?: GearedEngine;
  source: ParameterSource;
  notes: string[];
}

export interface GearedEngine {
  /** km/h por cada 1000 rpm, de la marcha más larga a la más corta. */
  kphPer1000Rpm: number[];
  /** Par máximo antes de reducir (P_rueda/ω del motor), Nm, una por marcha; la última no tiene límite. */
  maxTorqueNm: number[];
  minRpm: number;
  displacementL: number;
  /** Coeficientes a, b, c de FMEP en bar con N en miles de rpm. */
  fmepBar: [number, number, number];
  indicatedEfficiency: number;
  drivetrainEfficiency: number;
}

/** Marcha (índice desde la más larga) y régimen a `kph` con `wheelPowerW` en rueda. */
export function selectGear(e: GearedEngine, kph: number, wheelPowerW: number): { gear: number; rpm: number } {
  const last = e.kphPer1000Rpm.length - 1;
  for (let g = 0; g <= last; g += 1) {
    const rpm = (kph / e.kphPer1000Rpm[g]) * 1000;
    const torque = Math.max(wheelPowerW, 0) / ((rpm * 2 * Math.PI) / 60);
    if ((g === last || torque <= e.maxTorqueNm[g]) && rpm >= e.minRpm) return { gear: g, rpm };
  }
  return { gear: last, rpm: (kph / e.kphPer1000Rpm[last]) * 1000 };
}

/** Potencia de fricción del motor a `rpm`, W. */
export function frictionPowerW(e: GearedEngine, rpm: number): number {
  const n = rpm / 1000;
  const [a, b, c] = e.fmepBar;
  return ((a + b * n + c * n * n) * 1e5 * (e.displacementL / 1000) * rpm) / 120;
}

export interface Environment {
  airDensityKgM3: number;
  /** Viento de cara positivo, m/s. */
  headwindMs: number;
}

export const STANDARD_ENVIRONMENT: Environment = { airDensityKgM3: 1.2, headwindMs: 0 };

/**
 * Perfil genérico de SUV híbrido compacto (clase Kia Niro/Sportage HEV).
 * Valores de orden de magnitud, no del vehículo concreto: deben calibrarse.
 */
export const GENERIC_COMPACT_HEV: VehiclePhysicsParams = {
  id: "generic-compact-hev",
  label: "Híbrido compacto genérico (sin calibrar)",
  massKg: 1600,
  cdaM2: 0.72,
  rotationalInertiaFactor: 0.04,
  crr: 0.009,
  marginalEfficiency: 0.33,
  quadraticLossPerW: 3e-6,
  highLoadKneeW: 35000,
  highLoadPenalty: 0.3,
  basePowerW: 2000,
  regenEfficiency: 0.6,
  batteryFuelEquivalentLPerKWh: 0.32,
  fuelLhvJPerL: GASOLINE_LHV_J_PER_L,
  source: "assumed",
  notes: [
    "Masa con conductor y equipaje ligero.",
    "CdA = Cd 0,29–0,33 × área 2,3–2,5 m².",
    "η marginal y P_base deben sustituirse por los calibrados con pasadas propias.",
    "Codo de alta carga (35 kW, +30 %) supuesto: asistencia eléctrica que luego se recarga con pérdidas y régimen alto. Se calibrará con RPM y caudal en subidas.",
  ],
};

export function kphToMs(kph: number): number {
  return kph / 3.6;
}

export function msToKph(ms: number): number {
  return ms * 3.6;
}

/** Ángulo a partir de pendiente en %. */
export function gradeToAngle(gradePct: number): number {
  return Math.atan(gradePct / 100);
}

export function effectiveMassKg(params: VehiclePhysicsParams): number {
  return params.massKg * (1 + (params.rotationalInertiaFactor ?? 0));
}

/**
 * Pendiente neutra (%, negativa): bajada a la que la gravedad iguala rodadura +
 * aerodinámica a velocidad constante. Más inclinada que esto, el crucero tiene
 * que frenar o regenerar para no ganar velocidad.
 *   sin θ_n = −(m·g·Crr·cos θ + ½·ρ·CdA·v²) / (m·g)
 */
export function neutralGradePct(params: VehiclePhysicsParams, speedKph: number, env: Environment = STANDARD_ENVIRONMENT): number {
  const v = speedKph / 3.6 + env.headwindMs;
  const aero = 0.5 * env.airDensityKgM3 * params.cdaM2 * v * Math.abs(v);
  const weight = params.massKg * GRAVITY;
  // Iteración de punto fijo para el cos θ de la rodadura (converge en 2–3 pasos).
  let theta = 0;
  for (let i = 0; i < 5; i += 1) theta = Math.asin(Math.min(1, (weight * params.crr * Math.cos(theta) + aero) / weight));
  return -Math.tan(theta) * 100;
}

export interface RoadLoadBreakdown {
  rollingN: number;
  gradeN: number;
  aeroN: number;
  totalN: number;
}

export function roadLoad(params: VehiclePhysicsParams, speedMs: number, gradePct: number, env: Environment = STANDARD_ENVIRONMENT): RoadLoadBreakdown {
  const theta = gradeToAngle(gradePct);
  const rollingN = params.massKg * GRAVITY * params.crr * Math.cos(theta);
  const gradeN = params.massKg * GRAVITY * Math.sin(theta);
  const relative = speedMs + env.headwindMs;
  const aeroN = 0.5 * env.airDensityKgM3 * params.cdaM2 * relative * Math.abs(relative);
  return { rollingN, gradeN, aeroN, totalN: rollingN + gradeN + aeroN };
}

export interface SegmentEnergy {
  timeS: number;
  wheelEnergyJ: number;
  fuelL: number;
  /** Energía devuelta a la batería, J (≥ 0). */
  regenJ: number;
  /** Energía disipada en frenos no recuperada, J (≥ 0). */
  brakeLossJ: number;
}

/**
 * Energía de un tramo recorrido a velocidad media `speedMs`, pasando de
 * `entrySpeedMs` a `speedMs` dentro del propio tramo.
 */
export function segmentEnergy(
  params: VehiclePhysicsParams,
  lengthM: number,
  gradePct: number,
  speedMs: number,
  entrySpeedMs: number = speedMs,
  env: Environment = STANDARD_ENVIRONMENT,
): SegmentEnergy {
  if (speedMs <= 0) throw new Error("La velocidad del tramo debe ser positiva.");
  if (lengthM <= 0) throw new Error("La longitud del tramo debe ser positiva.");
  const timeS = lengthM / speedMs;
  const kineticJ = 0.5 * effectiveMassKg(params) * (speedMs * speedMs - entrySpeedMs * entrySpeedMs);
  const wheelEnergyJ = roadLoad(params, speedMs, gradePct, env).totalN * lengthM + kineticJ;
  const positiveJ = Math.max(wheelEnergyJ, 0);
  const negativeJ = Math.max(-wheelEnergyJ, 0);
  const wheelPowerW = positiveJ / timeS;
  const aboveKneeW = params.highLoadKneeW === undefined ? 0 : Math.max(0, wheelPowerW - params.highLoadKneeW);
  if (params.gearedEngine) {
    const e = params.gearedEngine;
    const { rpm } = selectGear(e, speedMs * 3.6, wheelPowerW);
    const off = params.engineOffWhenNoLoad && positiveJ <= 0;
    const fuelJ = off ? 0 : (positiveJ / e.drivetrainEfficiency + frictionPowerW(e, rpm) * timeS) / e.indicatedEfficiency;
    const regenJ = negativeJ * params.regenEfficiency;
    return { timeS, wheelEnergyJ, fuelL: fuelJ / params.fuelLhvJPerL, regenJ, brakeLossJ: negativeJ - regenJ };
  }
  const gf = params.gradeWorkFactor ?? 1;
  const load = gf === 1 ? undefined : roadLoad(params, speedMs, gradePct, env);
  const fuelWorkJ = load ? (load.rollingN + load.aeroN + gf * load.gradeN) * lengthM + kineticJ : wheelEnergyJ;
  const fuelPositiveJ = Math.max(fuelWorkJ, 0);
  const fuelPowerW = fuelPositiveJ / timeS;
  const fuelAboveKneeW = params.highLoadKneeW === undefined ? 0 : Math.max(0, fuelPowerW - params.highLoadKneeW);
  const fuelJ =
    fuelPositiveJ / params.marginalEfficiency +
    (params.quadraticLossPerW ?? 0) * fuelPowerW * fuelPowerW * timeS +
    ((params.highLoadPenalty ?? 0) * fuelAboveKneeW * timeS) / params.marginalEfficiency +
    (params.engineOffWhenNoLoad && fuelPositiveJ <= 0 ? 0 : params.basePowerW * timeS + (params.distanceFuelJPerM ?? 0) * lengthM);
  const regenJ = negativeJ * params.regenEfficiency;
  return { timeS, wheelEnergyJ, fuelL: fuelJ / params.fuelLhvJPerL, regenJ, brakeLossJ: negativeJ - regenJ };
}

/** Litros equivalentes de una energía de batería según el factor del perfil. */
export function batteryToFuelL(params: VehiclePhysicsParams, energyJ: number): number {
  return (energyJ / 3.6e6) * params.batteryFuelEquivalentLPerKWh;
}

/** Consumo estacionario en L/100 km a velocidad y pendiente constantes. */
export function steadyConsumptionL100(params: VehiclePhysicsParams, speedKph: number, gradePct = 0, env: Environment = STANDARD_ENVIRONMENT): number {
  const result = segmentEnergy(params, 100_000, gradePct, kphToMs(speedKph), kphToMs(speedKph), env);
  return result.fuelL;
}

/** Caudal estacionario en L/h. */
export function steadyFuelRateLph(params: VehiclePhysicsParams, speedKph: number, gradePct = 0, env: Environment = STANDARD_ENVIRONMENT): number {
  return (steadyConsumptionL100(params, speedKph, gradePct, env) * speedKph) / 100;
}
