/**
 * Convierte un plan de velocidad por tramos en avisos de consigna para el
 * conductor ("En 400 m, baja a 112"). Reglas:
 *  - Se suaviza el plan con mediana móvil para eliminar oscilaciones de 1 tramo.
 *  - Un aviso solo se emite si la consigna cambia al menos `minChangeKph`.
 *  - Dos avisos están separados al menos `minSpacingM`.
 *  - Una consigna nueva debe mantenerse al menos `minHoldM` (histéresis).
 *  - El aviso se adelanta `leadSeconds` a la velocidad actual más la distancia de
 *    transición (|v₂²−v₁²| / 2a), o `leadM` si se fija explícitamente.
 * Valores iniciales tomados de docs/research/aplicacion-al-proyecto.md.
 * Los avisos son orientativos: nunca sustituyen a la señalización ni al tráfico.
 */

import type { SegmentPlan } from "./speed-profile.ts";

export const CUES_VERSION = "0.2.0";
const LOOKAHEAD_M = 1500;

export interface SpeedCue {
  /** Punto donde se anuncia el aviso, m desde el origen del perfil. */
  announceAtM: number;
  /** Punto donde debe alcanzarse la nueva consigna. */
  changeAtM: number;
  fromKph: number;
  targetKph: number;
  action: "subir" | "bajar" | "mantener";
  reason: string;
  voiceText: string;
  version: string;
}

export interface CueOptions {
  minChangeKph?: number;
  minSpacingM?: number;
  leadM?: number;
  leadSeconds?: number;
  transitionAccelerationMs2?: number;
  minHoldM?: number;
  smoothingWindow?: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function smoothSpeeds(speeds: number[], window: number): number[] {
  if (window <= 1) return [...speeds];
  const half = Math.floor(window / 2);
  return speeds.map((_, i) => Math.round(median(speeds.slice(Math.max(0, i - half), Math.min(speeds.length, i + half + 1)))));
}

function describeTerrain(gradePct: number): string {
  const pct = Math.abs(gradePct).toFixed(1).replace(".", ",");
  if (gradePct >= 2) return `subida del ${pct} %`;
  if (gradePct <= -2) return `bajada del ${pct} %`;
  return "tramo llano";
}

function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace(".", ",")} kilómetros`;
  return `${Math.round(m / 50) * 50} metros`;
}

export function buildSpeedCues(plan: SegmentPlan[], options: CueOptions = {}): SpeedCue[] {
  if (plan.length === 0) return [];
  const minChange = options.minChangeKph ?? 3;
  const minSpacing = options.minSpacingM ?? 1000;
  const minHold = options.minHoldM ?? 500;
  const leadFor = (fromKph: number, toKph: number) => {
    if (options.leadM !== undefined) return options.leadM;
    const v1 = fromKph / 3.6;
    const v2 = toKph / 3.6;
    const transition = Math.abs(v2 * v2 - v1 * v1) / (2 * (options.transitionAccelerationMs2 ?? 0.4));
    return v1 * (options.leadSeconds ?? 10) + transition;
  };
  const speeds = smoothSpeeds(plan.map((s) => s.speedKph), options.smoothingWindow ?? 3);

  const cues: SpeedCue[] = [];
  let current = speeds[0];
  const startM = plan[0].startM;
  cues.push({
    announceAtM: startM,
    changeAtM: startM,
    fromKph: current,
    targetKph: current,
    action: "mantener",
    reason: describeTerrain(plan[0].gradePct),
    voiceText: `Fija el control de crucero en ${current} kilómetros por hora.`,
    version: CUES_VERSION,
  });
  let lastChangeM = startM;
  for (let i = 1; i < plan.length; i += 1) {
    const target = speeds[i];
    const changeAtM = plan[i].startM;
    if (Math.abs(target - current) < minChange) continue;
    if (changeAtM - lastChangeM < minSpacing) continue;
    // Mirar hacia delante: la razón es el terreno de los próximos tramos con la nueva consigna.
    let j = i;
    let lengthM = 0;
    let rise = 0;
    let horizonM = 0;
    while (j < plan.length && Math.abs(speeds[j] - target) < minChange) {
      // El motivo describe solo el horizonte inmediato (1,5 km, Hellström 2009).
      if (lengthM < LOOKAHEAD_M) {
        rise += (plan[j].gradePct / 100) * plan[j].lengthM;
        horizonM += plan[j].lengthM;
      }
      lengthM += plan[j].lengthM;
      j += 1;
    }
    if (lengthM < minHold && j < plan.length) continue;
    const gradePct = horizonM > 0 ? (rise / horizonM) * 100 : plan[i].gradePct;
    const action = target > current ? "subir" : "bajar";
    const announceAtM = Math.max(lastChangeM, changeAtM - leadFor(current, target));
    const distanceText = formatDistance(changeAtM - announceAtM);
    cues.push({
      announceAtM,
      changeAtM,
      fromKph: current,
      targetKph: target,
      action,
      reason: describeTerrain(gradePct),
      voiceText: `${changeAtM - announceAtM >= 50 ? `En ${distanceText}, ` : ""}${action === "subir" ? "sube" : "baja"} a ${target}. ${describeTerrain(gradePct).replace(/^./, (c) => c.toUpperCase())}; mantén ${target} durante ${formatDistance(lengthM)}.`,
      version: CUES_VERSION,
    });
    current = target;
    lastChangeM = changeAtM;
  }
  return cues;
}
