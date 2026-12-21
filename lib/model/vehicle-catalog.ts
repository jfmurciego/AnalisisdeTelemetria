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
 * Ajuste v3 de la pasada A-6 completa (La Bañeza–Madrid, 9.915 s alineados con el perfil IGN).
 *   caudal ≈ 1,84 + P_rueda[kW] / (0,36 · 8,889) L/h con motor encendido; ≈ 0 con P ≤ 0.
 * Por qué η fijo en 0,36 y sin término de velocidad:
 * - La pendiente caudal/potencia depende de la ventana: 10 s → η aparente 0,64; 60 s → 0,41;
 *   120 s → 0,36. La batería amortigua los picos cortos (repechos), pero la potencia sostenida
 *   se paga a ≈ 0,36. Los tramos del optimizador duran 30–60 s, así que manda la sostenida.
 * - Con ventanas de 120 s el término de velocidad se anula (0,000), y con 10 s (v2: 0,025·v)
 *   no está identificado: el 90 % de los datos está entre 107 y 131 km/h.
 * Ordenada media de las ventanas de 120 s con η = 0,36 (n = 51, RMSE 1,84 L/h, e.e. 0,26 L/h).
 * Llano: 5,4 L/100 km a 100 km/h, 6,05 a 120 (medido ≈ 6,0), 7,6 a 150 (+42 % frente a 100).
 * Fuera de 105–135 km/h y de 42 kW es extrapolación física, no dato.
 * Repechos cortos: cuestan menos de lo que dice el modelo (la batería los cubre).
 * Para decidir se usa la variante "decisión" (sin apagado de motor), convexa, para que la
 * programación dinámica no alterne acelerar y planear para apagar el motor.
 */
export const KIA_HEV_FITTED: VehiclePhysicsParams = {
  ...KIA_HEV_PRELIMINARY,
  id: "kia-hev-a6-fit",
  label: "Kia híbrido (ajuste v3, potencia sostenida, pasada A-6)",
  marginalEfficiency: 0.36,
  basePowerW: (1.84 * GASOLINE_LHV_J_PER_L) / 3600,
  distanceFuelJPerM: 0,
  engineOffWhenNoLoad: true,
};

/**
 * Kia v4: motor con marchas, ajustado con la pasada La Bañeza–Madrid del 5-9 (A-6 decreciente,
 * velocidad, caudal y RPM por OBD, posición GPS sobre el perfil IGN de 25 m).
 * - Marchas por velocidad/RPM: 6ª 46,0 · 5ª 37,5 · 4ª 27,8 km/h por 1000 rpm (medidas); 3ª 20,0 (supuesta).
 * - La caja reduce de 6ª a 5ª con ≈ 105 Nm (50 % de las muestras) y de 5ª a 4ª con ≈ 130 Nm.
 * - Fricción: correlación de Heywood para gasolina (0,97 + 0,15·N + 0,05·N² bar), 1,58 L.
 * - η indicado 0,398 por mínimos cuadrados en ventanas de 120 s (RMSE 0,77 L/h; lineal v3: 0,81).
 * Límite: en las subidas la batería empuja y se recarga después; la pasada no registra la carga,
 * así que el coste diferido de subir rápido no está medido.
 */
export const KIA_HEV_V4: VehiclePhysicsParams = {
  ...KIA_HEV_PRELIMINARY,
  id: "kia-hev-v4-gears",
  label: "Kia híbrido v4 (marchas y régimen, pasada del 5-9)",
  engineOffWhenNoLoad: true,
  gearedEngine: {
    kphPer1000Rpm: [46.0, 37.5, 27.8, 20.0],
    maxTorqueNm: [105, 130, 150, Infinity],
    minRpm: 1100,
    displacementL: 1.58,
    fmepBar: [0.97, 0.15, 0.05],
    indicatedEfficiency: 0.398,
    drivetrainEfficiency: 0.92,
  },
};

/**
 * Curva propia del Kia (v5), ajustada con los 434 bloques de 500 m de la pasada del 5-9
 * (La Bañeza–Madrid, 95–140 km/h), separando el trabajo contra aire y rodadura del de la pendiente:
 *   combustible ≈ 2,32 L/h · t + 0,276 L/kWh · E_aire+rodadura+inercia + 0,137 L/kWh · E_pendiente
 *   (errores estándar 0,61 · 0,034 · 0,011).
 * La pendiente cuesta la mitad por kWh que el aire: la batería sube y se recarga al bajar.
 * Llano: 5,4 L/100 km a 100 km/h, 5,9 a 120, 6,7 a 140 (medido 5,0 · 5,9 · 6,9).
 * Por pendiente (medido → modelo): llano 5,96 → 6,00; 1–2 % 7,1 → 6,8; 2–3 % 8,2 → 7,3;
 * bajadas de −4 a −2 % 3,1 → 4,2. Fuera de 95–140 km/h y de ±4 % es extrapolación.
 */
export const KIA_HEV_CURVE: VehiclePhysicsParams = {
  ...KIA_HEV_PRELIMINARY,
  id: "kia-hev-curve",
  label: "Kia híbrido (curva propia v5, pasada A-6)",
  marginalEfficiency: 1 / (0.276 * 8.889),
  basePowerW: (2.323 * GASOLINE_LHV_J_PER_L) / 3600,
  distanceFuelJPerM: 0,
  gradeWorkFactor: 0.137 / 0.276,
  engineOffWhenNoLoad: true,
};

export const KIA_HEV_CURVE_DECISION: VehiclePhysicsParams = { ...KIA_HEV_CURVE, id: "kia-hev-curve-decision", label: "Kia híbrido (curva propia, variante convexa para decidir)", engineOffWhenNoLoad: false };

export const KIA_HEV_FITTED_DECISION: VehiclePhysicsParams = { ...KIA_HEV_FITTED, id: "kia-hev-a6-fit-decision", label: "Kia híbrido (ajuste, variante convexa para decidir)", engineOffWhenNoLoad: false };

export const VEHICLE_CATALOG: VehiclePhysicsParams[] = [GENERIC_SMALL_GASOLINE, GENERIC_COMPACT_DIESEL, GENERIC_SUV_GASOLINE, GENERIC_COMPACT_HEV, GENERIC_BEV];

/** Perfiles del Kia calibrados con datos reales (preliminares); fuera del análisis masivo genérico. */
export const KIA_PROFILES: VehiclePhysicsParams[] = [KIA_HEV_CURVE, KIA_HEV_CURVE_DECISION, KIA_HEV_V4, KIA_HEV_FITTED, KIA_HEV_FITTED_DECISION, KIA_HEV_PRELIMINARY, KIA_HEV_PRELIMINARY_ENVELOPE];

/** Precio de referencia por unidad de energía, € (supuestos editables). */
export const REFERENCE_ENERGY_PRICES: Record<string, number> = {
  "generic-small-gasoline": 1.55,
  "generic-compact-diesel": 1.48,
  "generic-suv-gasoline": 1.55,
  "generic-compact-hev": 1.55,
  "generic-bev": 0.45,
  "kia-hev-a6-prelim": 1.55,
  "kia-hev-a6-fit": 1.55,
  "kia-hev-curve": 1.55,
  "kia-hev-curve-decision": 1.55,
  "kia-hev-v4-gears": 1.55,
  "kia-hev-a6-fit-decision": 1.55,
  "kia-hev-a6-prelim-envelope": 1.55,
};
