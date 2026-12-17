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
