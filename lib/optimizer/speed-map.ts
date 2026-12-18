/**
 * Capa de mapa de velocidad óptima por tramo y curva "sweet spot" por ruta.
 *
 * Entradas: tramos de `buildSegments` (200 m) y el perfil detallado con
 * coordenadas (*.profile.csv del importador de carreteras).
 *
 * Prioridades (valor del tiempo, VdT, en el coste de `optimizeSpeedProfile`):
 *   consumo → VdT = 0 €/h       (mínimo combustible dentro de la banda)
 *   coste   → VdT elegido (€/h) (mínimo € de combustible + € de tiempo)
 *   tiempo  → VdT alto (60 €/h) (lo más cerca posible del límite)
 *
 * Curva sweet spot del viaje completo, a consigna fija v (capada por el límite de cada tramo):
 *   coste_€(v) = precio · E_neta(v) + VdT · t(v) / 3600
 * El sweet spot es el v que minimiza coste_€(v). El mismo cálculo sobre los planes
 * optimizados da la frontera consumo–tiempo, que domina a la consigna fija.
 *
 * Todo es orientativo y depende de perfiles de vehículo `assumed`: nunca supera
 * el límite legal del tramo ni sustituye a la señalización o al tráfico.
 */

import type { VehiclePhysicsParams } from "../model/vehicle-physics.ts";
import { buildSpeedCues } from "./cues.ts";
import { constantSpeedPlan, cruiseBand, optimizeSpeedProfile, type RoadSegment, type SpeedPlan } from "./speed-profile.ts";

export const SPEED_MAP_VERSION = "0.1.0";

export interface GeoProfilePoint {
  distanceM: number;
  latitude: number;
  longitude: number;
  pkKm?: number;
  elevationM?: number;
}

export interface Located {
  lat: number;
  lon: number;
  pk?: number;
  elevation?: number;
}

/** Interpolación lineal de coordenadas y PK a lo largo del perfil (búsqueda binaria). */
export function locator(points: GeoProfilePoint[]): (distanceM: number) => Located {
  const pts = points.filter((p) => Number.isFinite(p.distanceM) && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)).sort((a, b) => a.distanceM - b.distanceM);
  if (pts.length < 2) throw new Error("El perfil geográfico necesita al menos dos puntos válidos.");
  return (m) => {
    let lo = 0;
    let hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].distanceM <= m) lo = mid;
      else hi = mid;
    }
    const a = pts[lo];
    const b = pts[hi];
    const f = b.distanceM > a.distanceM ? Math.min(1, Math.max(0, (m - a.distanceM) / (b.distanceM - a.distanceM))) : 0;
    const pk = a.pkKm !== undefined && b.pkKm !== undefined && Number.isFinite(a.pkKm) && Number.isFinite(b.pkKm) ? a.pkKm + f * (b.pkKm - a.pkKm) : undefined;
    const elevation = a.elevationM !== undefined && b.elevationM !== undefined && Number.isFinite(a.elevationM) && Number.isFinite(b.elevationM) ? a.elevationM + f * (b.elevationM - a.elevationM) : undefined;
    return { lat: a.latitude + f * (b.latitude - a.latitude), lon: a.longitude + f * (b.longitude - a.longitude), pk, ...(elevation === undefined ? {} : { elevation }) };
  };
}

/** Codificación por tramos iguales: [valor, repeticiones][]. Los ausentes se codifican como null. */
export function runLengthEncode(values: (number | undefined)[]): [number | null, number][] {
  const out: [number | null, number][] = [];
  for (const raw of values) {
    const value = raw === undefined || !Number.isFinite(raw) ? null : raw;
    const last = out[out.length - 1];
    if (last && last[0] === value) last[1] += 1;
    else out.push([value, 1]);
  }
  return out;
}

export function runLengthDecode(runs: [number | null, number][]): (number | null)[] {
  return runs.flatMap(([value, count]) => new Array<number | null>(count).fill(value));
}

export interface TripSample {
  /** Consigna fija (km/h) o VdT (€/h) que generó el plan. */
  key: number;
  energy: number;
  timeS: number;
}

export function tripCostEur(sample: TripSample, price: number, valueOfTimeEurPerH: number): number {
  return price * sample.energy + (valueOfTimeEurPerH * sample.timeS) / 3600;
}

/** Índice del sweet spot: mínimo coste total del viaje para un precio y un VdT. */
export function sweetSpotIndex(samples: TripSample[], price: number, valueOfTimeEurPerH: number): number {
  if (samples.length === 0) throw new Error("No hay muestras.");
  let best = 0;
  for (let i = 1; i < samples.length; i += 1) if (tripCostEur(samples[i], price, valueOfTimeEurPerH) < tripCostEur(samples[best], price, valueOfTimeEurPerH)) best = i;
  return best;
}

/** Barrido de consigna fija sobre la ruta completa (energía neta y tiempo). */
export function constantSpeedSweep(vehicle: VehiclePhysicsParams, segments: RoadSegment[], speedsKph: number[], price: number): TripSample[] {
  return speedsKph.map((kph) => {
    const plan = constantSpeedPlan(vehicle, segments, kph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
    return { key: kph, energy: plan.totals.netFuelL, timeS: plan.totals.timeS };
  });
}

export interface MapPlan {
  valueOfTimeEurPerH: number;
  energy: number;
  timeS: number;
  /** Consigna por tramo, codificada por tramos iguales. */
  speeds: [number | null, number][];
  /** Avisos compactos: [m de anuncio, km/h objetivo, texto, índice del tramo de anuncio]. */
  cues: [number, number, string, number][];
}

export interface MapVehicleLayer {
  vehicleId: string;
  vehicleLabel: string;
  energyUnit: string;
  price: number;
  baseline: TripSample;
  sweep: TripSample[];
  plans: MapPlan[];
}

export interface MapRouteLayer {
  routeId: string;
  label: string;
  direction: string;
  segmentLengthM: number;
  /** Coordenadas del inicio de cada tramo más el final de la ruta (n + 1 puntos). */
  lat: number[];
  lon: number[];
  pk: (number | null)[];
  /** Cota en cada estación, m (null si el perfil no la trae). */
  elev?: (number | null)[];
  grade: number[];
  /** Pendiente fina: 4 celdas de 50 m por tramo de 200 m (`grade.length · 4`), %, 0,1. Para segmentar por rasante. */
  grade50?: number[];
  limit: [number | null, number][];
  vehicles: MapVehicleLayer[];
  /** Localidades junto a la vía: [nombre, índice de estación, población], ordenadas por recorrido. */
  places?: [string, number, number][];
  band: { setKph: number; marginKph: number };
  version: string;
}

export interface MapBuildOptions {
  setKph?: number;
  marginKph?: number;
  valuesOfTimeEurPerH?: number[];
  sweepKph?: number[];
}

/** Índice del tramo que contiene la distancia dada (búsqueda binaria sobre startM). */
export function segmentIndexAt(segments: { startM: number }[], distanceM: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segments[mid].startM <= distanceM) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Localidades a menos de `radiusM` de la vía (distancia equirectangular al punto
 * de estación más cercano). Cada nombre aparece una vez, en su estación más cercana.
 */
export function snapPlaces(lat: number[], lon: number[], places: [string, number, number, number?][], radiusM = 5000): [string, number, number][] {
  const out: [string, number, number, number][] = [];
  const minLat = Math.min(...lat) - 0.1;
  const maxLat = Math.max(...lat) + 0.1;
  const minLon = Math.min(...lon) - 0.1;
  const maxLon = Math.max(...lon) + 0.1;
  for (const [name, plat, plon, population] of places) {
    if (plat < minLat || plat > maxLat || plon < minLon || plon > maxLon) continue;
    const kx = 111_320 * Math.cos((plat * Math.PI) / 180);
    let best = -1;
    let bestD = radiusM * radiusM;
    for (let i = 0; i < lat.length; i += 1) {
      const dy = (lat[i] - plat) * 110_574;
      const dx = (lon[i] - plon) * kx;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) out.push([name, best, bestD, population ?? 0]);
  }
  return out.sort((a, b) => a[1] - b[1]).map(([name, index, , population]) => [name, index, population]);
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

function toMapPlan(plan: SpeedPlan, vot: number): MapPlan {
  return {
    valueOfTimeEurPerH: vot,
    energy: round(plan.totals.netFuelL, 3),
    timeS: Math.round(plan.totals.timeS),
    speeds: runLengthEncode(plan.segments.map((s) => s.speedKph)),
    cues: buildSpeedCues(plan.segments).map((c) => [Math.round(c.announceAtM), c.targetKph, c.voiceText, segmentIndexAt(plan.segments, c.announceAtM)]),
  };
}

export function buildRouteLayer(
  route: { routeId: string; label: string; direction: string },
  segments: RoadSegment[],
  geo: GeoProfilePoint[],
  vehicles: { vehicle: VehiclePhysicsParams; price: number }[],
  options: MapBuildOptions = {},
): MapRouteLayer {
  if (segments.length === 0) throw new Error("No hay tramos.");
  const setKph = options.setKph ?? 120;
  const marginKph = options.marginKph ?? 15;
  const band = cruiseBand(setKph, marginKph);
  const at = locator(geo);
  const last = segments[segments.length - 1];
  const stations = [...segments.map((s) => s.startM), last.startM + last.lengthM].map(at);
  const layers = vehicles.map(({ vehicle, price }) => {
    const baselinePlan = constantSpeedPlan(vehicle, segments, setKph, { fuelPriceEurPerL: price, valueOfTimeEurPerH: 0 });
    const plans = (options.valuesOfTimeEurPerH ?? [0, 10, 15, 20, 30, 60]).map((vot) => toMapPlan(optimizeSpeedProfile(vehicle, segments, band, { fuelPriceEurPerL: price, valueOfTimeEurPerH: vot }), vot));
    const sweep = constantSpeedSweep(vehicle, segments, options.sweepKph ?? Array.from({ length: 21 }, (_, i) => 80 + 2 * i), price).map((s) => ({ ...s, energy: round(s.energy, 3), timeS: Math.round(s.timeS) }));
    return {
      vehicleId: vehicle.id,
      vehicleLabel: vehicle.label,
      energyUnit: vehicle.energyUnit ?? "L",
      price,
      baseline: { key: setKph, energy: round(baselinePlan.totals.netFuelL, 3), timeS: Math.round(baselinePlan.totals.timeS) },
      sweep,
      plans,
    };
  });
  return {
    ...route,
    segmentLengthM: segments[0].lengthM,
    lat: stations.map((s) => round(s.lat, 5)),
    lon: stations.map((s) => round(s.lon, 5)),
    pk: stations.map((s) => (s.pk === undefined ? null : round(s.pk, 1))),
    elev: stations.map((s) => (s.elevation === undefined ? null : Math.round(s.elevation))),
    grade: segments.map((s) => round(s.gradePct, 1)),
    limit: runLengthEncode(segments.map((s) => s.speedLimitKph)),
    vehicles: layers,
    band: { setKph, marginKph },
    version: SPEED_MAP_VERSION,
  };
}
