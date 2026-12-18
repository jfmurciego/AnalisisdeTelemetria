/**
 * Filtros de rasante. Operan sobre tramos contiguos con elevación definida: nunca rellenan huecos.
 */

export interface ElevationSeriesPoint {
  distanceM: number;
  elevationM?: number;
}

/** Media móvil centrada por distancia (ventana total `windowM`) dentro de cada tramo contiguo. */
export function movingAverageByDistance(points: ElevationSeriesPoint[], windowM: number): Array<number | undefined> {
  if (!(windowM >= 0)) throw new Error("La ventana de suavizado no puede ser negativa.");
  const output: Array<number | undefined> = points.map((point) => point.elevationM);
  if (windowM === 0) return output;
  let start = 0;
  while (start < points.length) {
    if (points[start].elevationM === undefined) {
      start += 1;
      continue;
    }
    let end = start;
    while (end + 1 < points.length && points[end + 1].elevationM !== undefined) end += 1;
    const prefix = [0];
    for (let i = start; i <= end; i += 1) prefix.push(prefix[prefix.length - 1] + (points[i].elevationM as number));
    let low = start;
    let high = start;
    for (let i = start; i <= end; i += 1) {
      const center = points[i].distanceM;
      while (points[low].distanceM < center - windowM / 2) low += 1;
      while (high + 1 <= end && points[high + 1].distanceM <= center + windowM / 2) high += 1;
      output[i] = (prefix[high - start + 1] - prefix[low - start]) / (high - low + 1);
    }
    start = end + 1;
  }
  return output;
}

export interface StructureSpan {
  kind: "bridge" | "tunnel";
  startIndex: number;
  endIndex: number;
  /** Índices de las muestras de apoyo, fuera de la estructura, usadas para interpolar. */
  anchorBefore?: number;
  anchorAfter?: number;
  resolved: boolean;
}

/**
 * El MDT representa el terreno, no el tablero de un viaducto ni la rasante de un túnel. Dentro de
 * cada estructura OSM la elevación del terreno se sustituye por una recta entre los estribos/bocas,
 * tomados a `marginM` fuera de la estructura. Cada muestra afectada queda marcada.
 */
export function correctStructures(
  points: Array<ElevationSeriesPoint & { structure?: "bridge" | "tunnel" }>,
  marginM = 20,
): { elevations: Array<number | undefined>; spans: StructureSpan[] } {
  const elevations = points.map((point) => point.elevationM);
  const spans: StructureSpan[] = [];
  let i = 0;
  while (i < points.length) {
    const kind = points[i].structure;
    if (!kind) {
      i += 1;
      continue;
    }
    let j = i;
    while (j + 1 < points.length && points[j + 1].structure === kind) j += 1;
    let before: number | undefined;
    for (let k = i - 1; k >= 0; k -= 1) {
      if (points[k].structure) break;
      if (points[i].distanceM - points[k].distanceM >= marginM && points[k].elevationM !== undefined) {
        before = k;
        break;
      }
    }
    let after: number | undefined;
    for (let k = j + 1; k < points.length; k += 1) {
      if (points[k].structure) break;
      if (points[k].distanceM - points[j].distanceM >= marginM && points[k].elevationM !== undefined) {
        after = k;
        break;
      }
    }
    const resolved = before !== undefined && after !== undefined;
    if (resolved) {
      const a = points[before as number];
      const b = points[after as number];
      for (let k = i; k <= j; k += 1) {
        const ratio = (points[k].distanceM - a.distanceM) / (b.distanceM - a.distanceM);
        elevations[k] = (a.elevationM as number) + ratio * ((b.elevationM as number) - (a.elevationM as number));
      }
    }
    spans.push({ kind, startIndex: i, endIndex: j, anchorBefore: before, anchorAfter: after, resolved });
    i = j + 1;
  }
  return { elevations, spans };
}

export interface GradeRepairSpan {
  startIndex: number;
  endIndex: number;
  resolved: boolean;
}

/**
 * Repara rasantes físicamente imposibles para la clase de vía (p. ej. > 8 % en autovía), que en
 * la práctica son viaductos o túneles sin etiquetar, estribos desplazados respecto al MDT o
 * desmontes no recogidos por el modelo. Cada tramo con pendiente local (ventana `windowM`) superior
 * a `maxGradePct` se ensancha `marginM` y, si hace falta, hasta que la recta entre sus apoyos
 * respete el máximo (como mucho `maxSpanM`); entonces se sustituye por esa recta. Si no se
 * encuentra una recta válida, la cota se conserva y el tramo se informa como no resuelto.
 */
export function repairImplausibleGrades(
  points: ElevationSeriesPoint[],
  options: { maxGradePct: number; windowM?: number; marginM?: number; maxSpanM?: number; iterations?: number },
): { elevations: Array<number | undefined>; spans: GradeRepairSpan[] } {
  const windowM = options.windowM ?? 100;
  const marginM = options.marginM ?? 50;
  const maxSpanM = options.maxSpanM ?? 3_000;
  const maxGrade = options.maxGradePct / 100;
  const elevations = points.map((point) => point.elevationM);
  const repaired = new Map<number, GradeRepairSpan>();
  const n = points.length;

  const localGrade = (i: number): number | undefined => {
    let a = i;
    let b = i;
    while (a > 0 && points[i].distanceM - points[a - 1].distanceM <= windowM / 2 && elevations[a - 1] !== undefined) a -= 1;
    while (b < n - 1 && points[b + 1].distanceM - points[i].distanceM <= windowM / 2 && elevations[b + 1] !== undefined) b += 1;
    const d = points[b].distanceM - points[a].distanceM;
    if (d <= 0 || elevations[a] === undefined || elevations[b] === undefined) return undefined;
    return ((elevations[b] as number) - (elevations[a] as number)) / d;
  };
  const slope = (a: number, b: number) => ((elevations[b] as number) - (elevations[a] as number)) / (points[b].distanceM - points[a].distanceM);

  for (let iteration = 0; iteration < (options.iterations ?? 6); iteration += 1) {
    const flagged: boolean[] = new Array(n).fill(false);
    let any = false;
    for (let i = 0; i < n; i += 1) {
      if (elevations[i] === undefined) continue;
      const grade = localGrade(i);
      if (grade !== undefined && Math.abs(grade) > maxGrade + 1e-9) {
        flagged[i] = true;
        any = true;
      }
    }
    if (!any) break;
    let i = 0;
    while (i < n) {
      if (!flagged[i]) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < n && flagged[j + 1]) j += 1;
      let a = i;
      let b = j;
      while (a > 0 && points[i].distanceM - points[a].distanceM < marginM) a -= 1;
      while (b < n - 1 && points[b].distanceM - points[j].distanceM < marginM) b += 1;
      const valid = () => elevations[a] !== undefined && elevations[b] !== undefined && Math.abs(slope(a, b)) <= maxGrade;
      while (!valid() && points[b].distanceM - points[a].distanceM < maxSpanM && (a > 0 || b < n - 1)) {
        if (a > 0) a -= 1;
        if (b < n - 1) b += 1;
      }
      const resolved = valid();
      if (resolved) {
        for (let k = a + 1; k < b; k += 1) {
          const ratio = (points[k].distanceM - points[a].distanceM) / (points[b].distanceM - points[a].distanceM);
          elevations[k] = (elevations[a] as number) + ratio * ((elevations[b] as number) - (elevations[a] as number));
        }
      }
      for (let k = a + 1; k < b; k += 1) {
        const existing = repaired.get(k);
        repaired.set(k, { startIndex: a + 1, endIndex: b - 1, resolved: resolved || (existing?.resolved ?? false) });
      }
      if (!resolved) for (let k = i; k <= j; k += 1) flagged[k] = false;
      i = Math.max(j, b) + 1;
    }
  }
  const spans: GradeRepairSpan[] = [];
  for (let k = 0; k < n; k += 1) {
    const span = repaired.get(k);
    if (!span) continue;
    const last = spans[spans.length - 1];
    if (last && k <= last.endIndex + 1) {
      last.endIndex = Math.max(last.endIndex, k);
      last.resolved = last.resolved && span.resolved;
    } else spans.push({ startIndex: k, endIndex: k, resolved: span.resolved });
  }
  return { elevations, spans };
}
