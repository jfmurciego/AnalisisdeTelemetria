/**
 * Rasantes de un perfil longitudinal: subidas, bajadas y llanos, con sus cimas y vaguadas.
 *
 * Método (ADR-0011):
 *   1. Simplificación vertical de Douglas-Peucker sobre (distancia, cota): se conserva un
 *      vértice si la cota se separa más de `toleranceM` de la recta entre sus vecinos. El
 *      resultado es la poligonal mínima que explica la rasante con ese error vertical.
 *   2. Cada tramo de la poligonal se clasifica por su pendiente: subida (> `flatPct`),
 *      bajada (< −`flatPct`) o llano. Tramos contiguos de la misma clase se unen.
 *   3. Un cambio de subida a bajada (con o sin llano entre medias) es una cima; de bajada a
 *      subida, una vaguada. Se exige un desnivel mínimo `minReliefM` a cada lado.
 *
 * Unidades: m y %. Las cotas ausentes cortan el perfil: no se interpola a través de huecos.
 */

export const RASANTES_VERSION = "0.1.0";

export interface ElevationPoint {
  distanceM: number;
  elevationM: number | null | undefined;
}

export type RasanteKind = "subida" | "bajada" | "llano";

export interface Rasante {
  kind: RasanteKind;
  startM: number;
  endM: number;
  lengthM: number;
  /** Desnivel firmado, m. */
  reliefM: number;
  /** Pendiente media, %. */
  gradePct: number;
  /** Pendiente máxima de la poligonal dentro de la rasante, % (con signo de la clase). */
  peakGradePct: number;
}

export type BreakKind = "cima" | "vaguada";

export interface GradeBreak {
  kind: BreakKind;
  atM: number;
  /** Cota en el punto, m (null si no se pasó el perfil o cae en un hueco). */
  elevationM: number | null;
  /** Desnivel menor de los dos lados, m. */
  reliefM: number;
}

export interface RasanteOptions {
  toleranceM?: number;
  flatPct?: number;
  minReliefM?: number;
}

const DEFAULTS: Required<RasanteOptions> = { toleranceM: 1.5, flatPct: 0.75, minReliefM: 3 };

/** Índices de los vértices conservados por Douglas-Peucker vertical (iterativo). */
export function simplifyVertical(points: { distanceM: number; elevationM: number }[], toleranceM: number): number[] {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop() as [number, number];
    const pa = points[a];
    const pb = points[b];
    const span = pb.distanceM - pa.distanceM;
    let worst = -1;
    let worstErr = toleranceM;
    for (let i = a + 1; i < b; i += 1) {
      const f = span > 0 ? (points[i].distanceM - pa.distanceM) / span : 0;
      const err = Math.abs(points[i].elevationM - (pa.elevationM + f * (pb.elevationM - pa.elevationM)));
      if (err > worstErr) {
        worstErr = err;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out: number[] = [];
  keep.forEach((k, i) => {
    if (k) out.push(i);
  });
  return out;
}

function classify(gradePct: number, flatPct: number): RasanteKind {
  return gradePct > flatPct ? "subida" : gradePct < -flatPct ? "bajada" : "llano";
}

/** Rasantes de un tramo continuo (sin cotas ausentes). */
function rasantesOfRun(run: { distanceM: number; elevationM: number }[], o: Required<RasanteOptions>): Rasante[] {
  if (run.length < 2) return [];
  const idx = simplifyVertical(run, o.toleranceM);
  const out: Rasante[] = [];
  for (let k = 1; k < idx.length; k += 1) {
    const a = run[idx[k - 1]];
    const b = run[idx[k]];
    const lengthM = b.distanceM - a.distanceM;
    if (lengthM <= 0) continue;
    const reliefM = b.elevationM - a.elevationM;
    const gradePct = (100 * reliefM) / lengthM;
    const kind = classify(gradePct, o.flatPct);
    const last = out[out.length - 1];
    if (last && last.kind === kind && last.endM === a.distanceM) {
      last.endM = b.distanceM;
      last.lengthM += lengthM;
      last.reliefM += reliefM;
      last.gradePct = (100 * last.reliefM) / last.lengthM;
      last.peakGradePct = kind === "bajada" ? Math.min(last.peakGradePct, gradePct) : Math.max(last.peakGradePct, gradePct);
    } else out.push({ kind, startM: a.distanceM, endM: b.distanceM, lengthM, reliefM, gradePct, peakGradePct: gradePct });
  }
  return out;
}

/** Subidas, bajadas y llanos del perfil. Los huecos de cota separan tramos independientes. */
export function detectRasantes(points: ElevationPoint[], options: RasanteOptions = {}): Rasante[] {
  const o = { ...DEFAULTS, ...options };
  const sorted = [...points].sort((a, b) => a.distanceM - b.distanceM);
  const out: Rasante[] = [];
  let run: { distanceM: number; elevationM: number }[] = [];
  for (const p of sorted) {
    if (p.elevationM === null || p.elevationM === undefined || !Number.isFinite(p.elevationM)) {
      out.push(...rasantesOfRun(run, o));
      run = [];
    } else run.push({ distanceM: p.distanceM, elevationM: p.elevationM });
  }
  out.push(...rasantesOfRun(run, o));
  return out;
}

/**
 * Cimas y vaguadas: cambios de subida a bajada (cima) o de bajada a subida (vaguada), con un
 * llano opcional entre medias. Se sitúan en el centro del llano si lo hay. Ambos lados deben
 * superar `minReliefM` de desnivel.
 */
export function detectBreaks(rasantes: Rasante[], options: RasanteOptions = {}, points?: ElevationPoint[]): GradeBreak[] {
  const o = { ...DEFAULTS, ...options };
  const out: GradeBreak[] = [];
  const sloped = rasantes.map((r, i) => ({ r, i })).filter(({ r }) => r.kind !== "llano");
  for (let k = 1; k < sloped.length; k += 1) {
    const prev = sloped[k - 1];
    const next = sloped[k];
    if (prev.r.kind === next.r.kind) continue;
    // Solo llanos entre ambos y contiguos (sin hueco de cota).
    let contiguous = true;
    for (let j = prev.i + 1; j <= next.i; j += 1) if (rasantes[j].startM !== rasantes[j - 1].endM) contiguous = false;
    if (!contiguous) continue;
    const relief = Math.min(Math.abs(prev.r.reliefM), Math.abs(next.r.reliefM));
    if (relief < o.minReliefM) continue;
    const atM = (prev.r.endM + next.r.startM) / 2;
    const elevationM = points ? elevationAt(points, atM) : null;
    out.push({ kind: prev.r.kind === "subida" ? "cima" : "vaguada", atM, elevationM, reliefM: relief });
  }
  return out;
}

/** Cota interpolada en `distanceM` (null si cae en un hueco). Útil para rotular cimas y vaguadas. */
export function elevationAt(points: ElevationPoint[], distanceM: number): number | null {
  if (points.length === 1) return points[0].distanceM === distanceM ? (points[0].elevationM ?? null) : null;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (b.distanceM < distanceM) continue;
    if (a.elevationM == null || b.elevationM == null) return null;
    const span = b.distanceM - a.distanceM;
    return span > 0 ? a.elevationM + ((distanceM - a.distanceM) / span) * (b.elevationM - a.elevationM) : a.elevationM;
  }
  return null;
}
