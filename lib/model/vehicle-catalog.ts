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

export const VEHICLE_CATALOG: VehiclePhysicsParams[] = [GENERIC_SMALL_GASOLINE, GENERIC_COMPACT_DIESEL, GENERIC_SUV_GASOLINE, GENERIC_COMPACT_HEV, GENERIC_BEV];

/** Precio de referencia por unidad de energía, € (supuestos editables). */
export const REFERENCE_ENERGY_PRICES: Record<string, number> = {
  "generic-small-gasoline": 1.55,
  "generic-compact-diesel": 1.48,
  "generic-suv-gasoline": 1.55,
  "generic-compact-hev": 1.55,
  "generic-bev": 0.45,
};
