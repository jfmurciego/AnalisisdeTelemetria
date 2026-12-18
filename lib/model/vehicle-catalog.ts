/**
 * Perfiles genéricos de vehículo para análisis masivo. Todos son `assumed`:
 * órdenes de magnitud de su clase, no un modelo concreto. Sirven para comparar
 * estrategias entre clases, no para prometer consumos.
 *
 * En el eléctrico la "unidad de combustible" es el kWh extraído de la batería
 * (PCI = 3,6 MJ/kWh, η = batería→rueda) y el precio se expresa en €/kWh.
 */

import { DIESEL_LHV_J_PER_L, GASOLINE_LHV_J_PER_L, GENERIC_COMPACT_HEV, KWH_J, type VehiclePhysicsParams } from "./vehicle-physics.ts";

export const VEHICLE_CATALOG_VERSION = "0.2.0";
// Codos de alta carga: supuestos de orden de magnitud (reducción de marcha y régimen alto en térmicos;
// pérdidas de inversor/motor a alta potencia en el eléctrico). Ver docs/analysis/auditoria-metodologia.md.

export const GENERIC_SMALL_GASOLINE: VehiclePhysicsParams = {
  id: "generic-small-gasoline",
  label: "Utilitario gasolina genérico",
  massKg: 1200,
  cdaM2: 0.64,
  rotationalInertiaFactor: 0.05,
  crr: 0.010,
  marginalEfficiency: 0.3,
  quadraticLossPerW: 4e-6,
  highLoadKneeW: 30000,
  highLoadPenalty: 0.3,
  basePowerW: 3000,
  regenEfficiency: 0,
  batteryFuelEquivalentLPerKWh: 0,
  fuelLhvJPerL: GASOLINE_LHV_J_PER_L,
  energyUnit: "L",
  source: "assumed",
  notes: ["Segmento B, 1.0–1.2 turbo, caja manual o automática."],
};

export const GENERIC_COMPACT_DIESEL: VehiclePhysicsParams = {
  id: "generic-compact-diesel",
  label: "Compacto diésel genérico",
  massKg: 1450,
  cdaM2: 0.66,
  rotationalInertiaFactor: 0.04,
  crr: 0.009,
  marginalEfficiency: 0.37,
  quadraticLossPerW: 2e-6,
  highLoadKneeW: 40000,
  highLoadPenalty: 0.2,
  basePowerW: 2200,
  regenEfficiency: 0,
  batteryFuelEquivalentLPerKWh: 0,
  fuelLhvJPerL: DIESEL_LHV_J_PER_L,
  energyUnit: "L",
  source: "assumed",
  notes: ["Segmento C, 1.5–2.0 TDI."],
};

export const GENERIC_SUV_GASOLINE: VehiclePhysicsParams = {
  id: "generic-suv-gasoline",
  label: "SUV gasolina genérico",
  massKg: 1750,
  cdaM2: 0.88,
  rotationalInertiaFactor: 0.04,
  crr: 0.011,
  marginalEfficiency: 0.3,
  quadraticLossPerW: 3e-6,
  highLoadKneeW: 40000,
  highLoadPenalty: 0.3,
  basePowerW: 3200,
  regenEfficiency: 0,
  batteryFuelEquivalentLPerKWh: 0,
  fuelLhvJPerL: GASOLINE_LHV_J_PER_L,
  energyUnit: "L",
  source: "assumed",
  notes: ["SUV C/D, 1.5–2.0 turbo."],
};

export const GENERIC_BEV: VehiclePhysicsParams = {
  id: "generic-bev",
  label: "Eléctrico compacto genérico",
  massKg: 1900,
  cdaM2: 0.62,
  rotationalInertiaFactor: 0.03,
  crr: 0.009,
  marginalEfficiency: 0.86,
  quadraticLossPerW: 1e-6,
  highLoadKneeW: 60000,
  highLoadPenalty: 0.1,
  basePowerW: 600,
  regenEfficiency: 0.7,
  batteryFuelEquivalentLPerKWh: 1,
  fuelLhvJPerL: KWH_J,
  energyUnit: "kWh",
  source: "assumed",
  notes: ["Batería 60–80 kWh; consumo en kWh de batería, no de red."],
};

/**
 * Kia híbrido, calibración PRELIMINAR con una sola pasada real (Benavente → Madrid,
 * A-6 decreciente, 370 ventanas de 20 s alineadas con el perfil IGN; ver
 * /mnt/project-files/calibracion-kia/LEEME.md, fuera de Git).
 *   caudal ≈ 3,36 + 0,228·P_rueda[kW] L/h con P > 0 (RMSE 1,19 L/h, resolución OBD 1 L/h)
 *   caudal ≈ 0 con P ≤ 0 (motor apagado)
 * Sin codo de alta carga: los datos no muestran pérdida de rendimiento hasta 39 kW,
 * y por encima no hay datos. η = 1/(0,228·8,889) ≈ 0,494; P_base = 3,36 L/h ≈ 29,9 kW
 * químicos, solo con el motor encendido. CdA, Crr y masa son los usados para la alineación.
 */
export const KIA_HEV_PRELIMINARY: VehiclePhysicsParams = {
  id: "kia-hev-a6-prelim",
  label: "Kia híbrido (calibración preliminar, 1 pasada)",
  massKg: 1600,
  cdaM2: 0.57,
  rotationalInertiaFactor: 0.04,
  crr: 0.009,
  marginalEfficiency: 0.494,
  quadraticLossPerW: 0,
  engineOffWhenNoLoad: true,
  basePowerW: 29_900,
  regenEfficiency: 0.6,
  batteryFuelEquivalentLPerKWh: 0.32,
  fuelLhvJPerL: GASOLINE_LHV_J_PER_L,
  energyUnit: "L",
  source: "calibrated",
  notes: ["Una sola pasada (280 km, 18-12-2026). Rango de potencia observado −17 a 39 kW; fuera de él es extrapolación."],
};

/**
 * Misma pasada, envolvente convexa: combustible proporcional al trabajo positivo
 * (recta desde 0 hasta el punto medido a 40 kW: 0,312 L/h por kW, η ≈ 0,36, sin P_base).
 * Supone que a carga baja el híbrido alterna motor y batería. Es la cota "optimista"
 * para ir despacio; la versión afín es la "pesimista". La verdad está entre ambas.
 */
export const KIA_HEV_PRELIMINARY_ENVELOPE: VehiclePhysicsParams = {
  ...KIA_HEV_PRELIMINARY,
  id: "kia-hev-a6-prelim-envelope",
  label: "Kia híbrido (preliminar, envolvente convexa)",
  marginalEfficiency: 0.361,
  basePowerW: 0,
  engineOffWhenNoLoad: true,
};

/**
 * Mejor ajuste de la pasada real con término de velocidad (régimen), versión 2:
 * pasada completa La Bañeza–Madrid alineada con el perfil IGN de la A-6
 * (9.915 de 12.976 s emparejados, 615 ventanas de 10 s, RMSE 1,40 L/h):
 *   caudal ≈ 1,158 + 0,178·P_rueda[kW] + 0,025·v[km/h] L/h, con motor encendido.
 * Sin codo de alta carga hasta 42 kW (máximo observado); por encima es extrapolación.
 * Reproduce la curva llana medida (≈ 6,0 L/100 km a 120 km/h).
 * Versión 1 (ventanas de 20 s, tramo parcial): 0,42 + 0,215·P + 0,026·v. η y P
 * se expresan con la física usada en la alineación (CdA 0,57), por eso η sale alto:
 * es una escala interna coherente, no el rendimiento del motor.
 * Para decidir se usa la variante "decisión" (sin apagado de motor), que es convexa
 * y evita que la programación dinámica alterne acelerar y planear para apagar el motor.
 */
export const KIA_HEV_FITTED: VehiclePhysicsParams = {
  ...KIA_HEV_PRELIMINARY,
  id: "kia-hev-a6-fit",
  label: "Kia híbrido (ajuste con régimen v2, pasada A-6 completa)",
  marginalEfficiency: 1 / (0.178 * 8.889),
  basePowerW: (1.158 * GASOLINE_LHV_J_PER_L) / 3600,
  distanceFuelJPerM: (0.025 * 3.6 * GASOLINE_LHV_J_PER_L) / 3600,
  engineOffWhenNoLoad: true,
};

export const KIA_HEV_FITTED_DECISION: VehiclePhysicsParams = { ...KIA_HEV_FITTED, id: "kia-hev-a6-fit-decision", label: "Kia híbrido (ajuste, variante convexa para decidir)", engineOffWhenNoLoad: false };

export const VEHICLE_CATALOG: VehiclePhysicsParams[] = [GENERIC_SMALL_GASOLINE, GENERIC_COMPACT_DIESEL, GENERIC_SUV_GASOLINE, GENERIC_COMPACT_HEV, GENERIC_BEV];

/** Perfiles del Kia calibrados con datos reales (preliminares); fuera del análisis masivo genérico. */
export const KIA_PROFILES: VehiclePhysicsParams[] = [KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION, KIA_HEV_PRELIMINARY, KIA_HEV_PRELIMINARY_ENVELOPE];

/** Precio de referencia por unidad de energía, € (supuestos editables). */
export const REFERENCE_ENERGY_PRICES: Record<string, number> = {
  "generic-small-gasoline": 1.55,
  "generic-compact-diesel": 1.48,
  "generic-suv-gasoline": 1.55,
  "generic-compact-hev": 1.55,
  "generic-bev": 0.45,
  "kia-hev-a6-prelim": 1.55,
  "kia-hev-a6-fit": 1.55,
  "kia-hev-a6-fit-decision": 1.55,
  "kia-hev-a6-prelim-envelope": 1.55,
};
