/**
 * Convierte un plan de velocidad por tramos en avisos de consigna para el
 * conductor ("En 400 m, baja a 112"). Reglas:
 *  - Se suaviza el plan con mediana móvil para eliminar oscilaciones de 1 tramo.
 *  - Un aviso solo se emite si la consigna cambia al menos `minChangeKph`.
 *  - Dos avisos están separados al menos `minSpacingM`.
 *  - El aviso se adelanta `leadM` metros respecto al punto de cambio.
 * Los avisos son orientativos: nunca sustituyen a la señalización ni al tráfico.
 */

import type { SegmentPlan } from "./speed-profile.ts";

export const CUES_VERSION = "0.1.0";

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
  const minSpacing = options.minSpacingM ?? 800;
  const lead = options.leadM ?? 300;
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
    while (j < plan.length && Math.abs(speeds[j] - target) < minChange) {
      lengthM += plan[j].lengthM;
      rise += (plan[j].gradePct / 100) * plan[j].lengthM;
      j += 1;
    }
    const gradePct = lengthM > 0 ? (rise / lengthM) * 100 : plan[i].gradePct;
    const action = target > current ? "subir" : "bajar";
    const announceAtM = Math.max(lastChangeM, changeAtM - lead);
    const distanceText = formatDistance(changeAtM - announceAtM);
    cues.push({
      announceAtM,
      changeAtM,
      fromKph: current,
      targetKph: target,
      action,
      reason: describeTerrain(gradePct),
      voiceText: `${changeAtM - announceAtM >= 50 ? `En ${distanceText}, ` : ""}${action === "subir" ? "sube" : "baja"} a ${target}. ${describeTerrain(gradePct).replace(/^./, (c) => c.toUpperCase())} durante ${formatDistance(lengthM)}.`,
      version: CUES_VERSION,
    });
    current = target;
    lastChangeM = changeAtM;
  }
  return cues;
}
