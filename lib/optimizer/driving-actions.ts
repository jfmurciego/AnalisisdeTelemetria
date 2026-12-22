/**
 * Acciones de conducción a partir de un plan de velocidad fino y de las rasantes (ADR-0013).
 *
 * El optimizador decide la velocidad metro a metro; esta capa la traduce a lo que hace un
 * conductor y lo explica con el terreno:
 *   aflojar      la consigna baja antes de una cima o en una subida
 *   dejar_correr la consigna sube en una bajada: no acelerar, dejar que la pendiente la suba
 *                (en un híbrido el motor suele ir apagado; ver docs/audit)
 *   recuperar    se vuelve a la consigna de crucero al acabar una subida o una bajada
 *   subir/bajar  cambios sin un motivo de terreno claro (llano, enlaces)
 *
 * Reglas de presentación (ADR-0011):
 *   - Solo cuentan los cambios de al menos `minChangeKph`.
 *   - Cambios separados menos de `minSpacingS` (al ritmo de la consigna) se funden en uno con
 *     la velocidad final: el conductor recibe un aviso, no una ráfaga.
 *   - El aviso se adelanta max(`minLeadM`, `leadS` segundos) al punto de la acción.
 *
 * Unidades: m, km/h, s, %. Ninguna acción es una orden: manda la señalización y el tráfico.
 */

import type { GradeBreak, Rasante } from "../route/rasantes.ts";

export const DRIVING_ACTIONS_VERSION = "0.1.0";

/** Tramo de un plan: la velocidad `kph` rige desde `distanceM` hasta el siguiente tramo. */
export interface PlanStep {
  distanceM: number;
  kph: number;
}

export type ActionKind = "aflojar" | "dejar_correr" | "recuperar" | "subir" | "bajar";

export interface DrivingAction {
  kind: ActionKind;
  announceAtM: number;
  atM: number;
  fromKph: number;
  toKph: number;
  /** Rasante o cambio de rasante que motiva la acción, si lo hay. */
  terrain?: { kind: string; startM: number; endM: number; gradePct: number; lengthM: number };
  reason: string;
  voiceText: string;
  version: string;
}

export interface ActionOptions {
  minChangeKph?: number;
  minSpacingS?: number;
  leadS?: number;
  minLeadM?: number;
  /** Distancia hacia delante en la que se busca la cima o la bajada que explica un cambio, m. */
  lookaheadM?: number;
}

const DEFAULTS: Required<ActionOptions> = { minChangeKph: 3, minSpacingS: 20, leadS: 20, minLeadM: 500, lookaheadM: 2000 };

const fmtKm = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(m / 100) * 100} m`);
const fmtPct = (g: number) => `${Math.abs(g).toFixed(1).replace(".", ",")} %`;

/** Cambios de consigna significativos, ya fundidos por proximidad. */
export function significantChanges(plan: PlanStep[], options: ActionOptions = {}): { atM: number; fromKph: number; toKph: number }[] {
  const o = { ...DEFAULTS, ...options };
  const steps = [...plan].sort((a, b) => a.distanceM - b.distanceM);
  const raw: { atM: number; fromKph: number; toKph: number }[] = [];
  let current = steps[0]?.kph;
  for (let i = 1; i < steps.length; i += 1) {
    if (Math.abs(steps[i].kph - current) >= o.minChangeKph) {
      raw.push({ atM: steps[i].distanceM, fromKph: current, toKph: steps[i].kph });
      current = steps[i].kph;
    }
  }
  const merged: { atM: number; fromKph: number; toKph: number }[] = [];
  for (const c of raw) {
    const last = merged[merged.length - 1];
    const spacingM = (o.minSpacingS * (last?.toKph ?? c.fromKph)) / 3.6;
    // Un cambio que llega antes de que el anterior se haya asentado se funde con él, salvo que
    // invierta el sentido (bajar y luego subir son dos acciones distintas: cima y bajada).
    const sameDirection = last && Math.sign(last.toKph - last.fromKph) === Math.sign(c.toKph - c.fromKph);
    if (last && sameDirection && c.atM - last.atM < spacingM) last.toKph = c.toKph;
    else merged.push({ ...c });
  }
  return merged.filter((c) => Math.abs(c.toKph - c.fromKph) >= o.minChangeKph);
}

function rasanteAt(rasantes: Rasante[], m: number): Rasante | undefined {
  return rasantes.find((r) => r.startM <= m && m < r.endM);
}

/** La rasante de la clase dada con más desnivel entre [from, to]; explica mejor el cambio que la primera. */
function mainRasante(rasantes: Rasante[], kind: "subida" | "bajada", from: number, to: number): Rasante | undefined {
  let best: Rasante | undefined;
  for (const r of rasantes) if (r.kind === kind && r.endM > from && r.startM <= to && (!best || Math.abs(r.reliefM) > Math.abs(best.reliefM))) best = r;
  return best;
}

export function buildDrivingActions(plan: PlanStep[], rasantes: Rasante[], breaks: GradeBreak[], options: ActionOptions = {}): DrivingAction[] {
  const o = { ...DEFAULTS, ...options };
  return significantChanges(plan, o).map((c) => {
    const lead = Math.max(o.minLeadM, (o.leadS * c.fromKph) / 3.6);
    const announceAtM = Math.max(0, c.atM - lead);
    const here = rasanteAt(rasantes, c.atM);
    const terrainOf = (r: Rasante) => ({ kind: r.kind, startM: r.startM, endM: r.endM, gradePct: r.gradePct, lengthM: r.lengthM });
    let kind: ActionKind;
    let terrain: DrivingAction["terrain"];
    let reason: string;
    let voiceText: string;
    if (c.toKph < c.fromKph) {
      const crest = breaks.find((b) => b.kind === "cima" && b.atM >= c.atM && b.atM <= c.atM + o.lookaheadM);
      const climb = mainRasante(rasantes, "subida", c.atM, c.atM + o.lookaheadM);
      if (crest) {
        kind = "aflojar";
        terrain = { kind: "cima", startM: crest.atM, endM: crest.atM, gradePct: 0, lengthM: 0 };
        reason = `Cima a ${fmtKm(crest.atM - c.atM)}: llegar más despacio y dejar que la bajada recupere la velocidad sin acelerar.`;
        voiceText = `Cima en ${fmtKm(crest.atM - announceAtM)}. Afloja a ${c.toKph}.`;
      } else if (climb) {
        kind = "aflojar";
        terrain = terrainOf(climb);
        reason = `Subida del ${fmtPct(climb.gradePct)} durante ${fmtKm(climb.lengthM)}.`;
        voiceText = `Subida del ${fmtPct(climb.gradePct)}. Afloja a ${c.toKph}.`;
      } else if (rasantes.some((r) => r.kind === "bajada" && r.endM <= c.atM && r.endM >= c.atM - o.lookaheadM)) {
        kind = "recuperar";
        reason = "Fin de la bajada: volver a la consigna sin frenar, dejando que el llano la baje.";
        voiceText = `Fin de la bajada. Vuelve a ${c.toKph}.`;
      } else {
        kind = "bajar";
        reason = "Cambio de consigna sin rasante marcada (llano o transición).";
        voiceText = `Baja a ${c.toKph}.`;
      }
    } else {
      const descent = mainRasante(rasantes, "bajada", c.atM, c.atM + o.minLeadM);
      const sag = breaks.find((b) => b.kind === "vaguada" && b.atM <= c.atM + o.minLeadM && b.atM >= c.atM - o.lookaheadM);
      if (descent) {
        kind = "dejar_correr";
        terrain = terrainOf(descent);
        reason = `Bajada del ${fmtPct(descent.gradePct)} durante ${fmtKm(descent.lengthM)}: la pendiente sube la velocidad sin gastar.`;
        voiceText = `Bajada de ${fmtKm(descent.lengthM)}. Deja correr hasta ${c.toKph}, sin acelerar.`;
      } else if (sag || here?.kind === "llano") {
        kind = "recuperar";
        if (sag) terrain = { kind: "vaguada", startM: sag.atM, endM: sag.atM, gradePct: 0, lengthM: 0 };
        reason = sag ? "Fin de la bajada: volver a la consigna." : "Fin de la subida: volver a la consigna.";
        voiceText = `Recupera ${c.toKph}.`;
      } else {
        kind = "subir";
        reason = "Cambio de consigna sin rasante marcada.";
        voiceText = `Sube a ${c.toKph}.`;
      }
    }
    return { kind, announceAtM, atM: c.atM, fromKph: c.fromKph, toKph: c.toKph, terrain, reason, voiceText, version: DRIVING_ACTIONS_VERSION };
  });
}
