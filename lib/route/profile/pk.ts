import type { Milestone } from "./osm.ts";
import { projectOntoPolyline, type MeasuredVertex } from "./polyline.ts";

/**
 * Referenciación lineal: progresiva a lo largo de la cadena (m) ↔ punto kilométrico oficial (km).
 *
 * Los hitos OSM se proyectan sobre la calzada; se descartan los alejados y se busca la mayor
 * subsecuencia coherente (PK monótono con pendiente ΔPK/Δd plausible). Entre anclas se interpola
 * linealmente; fuera de ellas se extrapola con pendiente unitaria. Las extrapolaciones se marcan.
 */

export type PkTrend = "increasing" | "decreasing";

export interface PkAnchor {
  distanceM: number;
  pkKm: number;
  offsetM: number;
  nodeId: number;
}

export interface PkCalibration {
  anchors: PkAnchor[];
  rejected: Array<PkAnchor & { reason: "offset" | "incoherent" | "duplicate" }>;
  trend: PkTrend;
  method: "osm-milestones" | "distance-offset";
}

export interface PkCalibrationOptions {
  maxOffsetM?: number;
  /** Límites de ΔPK/Δd (km por km recorrido). Los PK reales se desvían por variantes y reajustes. */
  minSlope?: number;
  maxSlope?: number;
  /** Sentido esperado; si se omite se infiere de los hitos. */
  trend?: PkTrend;
  /** PK en el origen de la cadena cuando no hay hitos. */
  fallbackStartPkKm?: number;
}

function coherentSubsequence(candidates: PkAnchor[], sign: 1 | -1, minSlope: number, maxSlope: number): PkAnchor[] {
  const n = candidates.length;
  if (n === 0) return [];
  const best = new Array<number>(n).fill(1);
  const previous = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < i; j += 1) {
      const dd = (candidates[i].distanceM - candidates[j].distanceM) / 1000;
      if (dd <= 0) continue;
      const slope = (sign * (candidates[i].pkKm - candidates[j].pkKm)) / dd;
      if (slope < minSlope || slope > maxSlope) continue;
      if (best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        previous[i] = j;
      }
    }
  }
  let end = 0;
  for (let i = 1; i < n; i += 1) if (best[i] > best[end]) end = i;
  const chain: PkAnchor[] = [];
  for (let i = end; i >= 0; i = previous[i]) chain.unshift(candidates[i]);
  return chain;
}

export function calibratePk(measured: MeasuredVertex[], milestones: Milestone[], options: PkCalibrationOptions = {}): PkCalibration {
  const maxOffsetM = options.maxOffsetM ?? 60;
  const minSlope = options.minSlope ?? 0.7;
  const maxSlope = options.maxSlope ?? 1.4;
  const rejected: PkCalibration["rejected"] = [];
  const candidates: PkAnchor[] = [];

  for (const milestone of milestones) {
    const projection = projectOntoPolyline(milestone, measured);
    if (!projection) continue;
    const anchor = { distanceM: projection.distanceM, pkKm: milestone.pkKm, offsetM: projection.offsetM, nodeId: milestone.nodeId };
    if (projection.offsetM > maxOffsetM) rejected.push({ ...anchor, reason: "offset" });
    else candidates.push(anchor);
  }
  candidates.sort((a, b) => a.distanceM - b.distanceM || a.offsetM - b.offsetM);

  // Un mismo PK puede estar duplicado (hito en mediana y en arcén): se conserva el más cercano.
  const byPk = new Map<number, PkAnchor>();
  for (const anchor of candidates) {
    const key = Math.round(anchor.pkKm * 1000);
    const existing = byPk.get(key);
    if (!existing || anchor.offsetM < existing.offsetM) {
      if (existing) rejected.push({ ...existing, reason: "duplicate" });
      byPk.set(key, anchor);
    } else rejected.push({ ...anchor, reason: "duplicate" });
  }
  const unique = [...byPk.values()].sort((a, b) => a.distanceM - b.distanceM);

  const increasing = coherentSubsequence(unique, 1, minSlope, maxSlope);
  const decreasing = coherentSubsequence(unique, -1, minSlope, maxSlope);
  let trend: PkTrend;
  if (options.trend) trend = options.trend;
  else trend = decreasing.length > increasing.length ? "decreasing" : "increasing";
  const anchors = trend === "increasing" ? increasing : decreasing;
  const kept = new Set(anchors.map((anchor) => anchor.nodeId));
  for (const anchor of unique) if (!kept.has(anchor.nodeId)) rejected.push({ ...anchor, reason: "incoherent" });

  if (anchors.length === 0) {
    return { anchors: [{ distanceM: 0, pkKm: options.fallbackStartPkKm ?? 0, offsetM: 0, nodeId: -1 }], rejected, trend, method: "distance-offset" };
  }
  return { anchors, rejected, trend, method: "osm-milestones" };
}

export interface PkEstimate {
  pkKm: number;
  extrapolated: boolean;
}

export function pkAtDistance(calibration: PkCalibration, distanceM: number): PkEstimate {
  const { anchors, trend } = calibration;
  const sign = trend === "increasing" ? 1 : -1;
  if (anchors.length === 1 || distanceM <= anchors[0].distanceM) {
    const anchor = anchors[0];
    return { pkKm: anchor.pkKm + (sign * (distanceM - anchor.distanceM)) / 1000, extrapolated: calibration.method !== "osm-milestones" || distanceM !== anchor.distanceM };
  }
  const last = anchors[anchors.length - 1];
  if (distanceM >= last.distanceM) return { pkKm: last.pkKm + (sign * (distanceM - last.distanceM)) / 1000, extrapolated: distanceM !== last.distanceM };
  let low = 0;
  let high = anchors.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (anchors[mid].distanceM <= distanceM) low = mid;
    else high = mid;
  }
  const a = anchors[low];
  const b = anchors[high];
  const ratio = (distanceM - a.distanceM) / (b.distanceM - a.distanceM);
  return { pkKm: a.pkKm + ratio * (b.pkKm - a.pkKm), extrapolated: false };
}

/** Inversa aproximada: progresiva (m) del primer punto con el PK pedido. */
export function distanceAtPk(calibration: PkCalibration, pkKm: number, lengthM: number): number | undefined {
  const sign = calibration.trend === "increasing" ? 1 : -1;
  let low = 0;
  let high = lengthM;
  const f = (d: number) => sign * (pkAtDistance(calibration, d).pkKm - pkKm);
  if (f(low) > 0 || f(high) < 0) return undefined;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (f(mid) < 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}
