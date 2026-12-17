import { haversineM, type LatLon } from "./geodesy.ts";

/** Vértice de polilínea con atributos de vía heredados del tramo OSM que lo contiene. */
export interface PolylineVertex extends LatLon {
  /** Atributos del tramo que empieza en este vértice (el último vértice repite los del anterior). */
  attributes?: SegmentAttributes;
}

export interface SegmentAttributes {
  wayId?: number;
  bridge?: boolean;
  tunnel?: boolean;
  maxspeedKph?: number;
  lanes?: number;
  ref?: string;
}

export interface MeasuredVertex extends PolylineVertex {
  distanceM: number;
}

export function measurePolyline(vertices: PolylineVertex[]): MeasuredVertex[] {
  let distanceM = 0;
  return vertices.map((vertex, index) => {
    if (index > 0) distanceM += haversineM(vertices[index - 1], vertex);
    return { ...vertex, distanceM };
  });
}

/** Elimina vértices duplicados consecutivos (distancia < toleranceM). */
export function dedupeVertices<T extends LatLon>(vertices: T[], toleranceM = 0.01): T[] {
  return vertices.filter((vertex, index) => index === 0 || haversineM(vertices[index - 1], vertex) >= toleranceM);
}

export interface ResampledPoint extends LatLon {
  distanceM: number;
  attributes?: SegmentAttributes;
}

/**
 * Remuestrea a paso constante por distancia acumulada. Interpolación lineal en lat/lon dentro de
 * cada segmento (válida para segmentos de pocos km). Siempre incluye el punto final.
 */
export function resampleByDistance(measured: MeasuredVertex[], stepM: number): ResampledPoint[] {
  if (!(stepM > 0)) throw new Error("El paso de remuestreo debe ser positivo.");
  if (measured.length < 2) return measured.map(({ latitude, longitude, distanceM, attributes }) => ({ latitude, longitude, distanceM, attributes }));
  const total = measured[measured.length - 1].distanceM;
  const targets: number[] = [];
  for (let i = 0; i * stepM < total; i += 1) targets.push(i * stepM);
  targets.push(total);
  const output: ResampledPoint[] = [];
  let segment = 0;
  for (const target of targets) {
    while (segment < measured.length - 2 && measured[segment + 1].distanceM <= target) segment += 1;
    const a = measured[segment];
    const b = measured[segment + 1];
    const span = b.distanceM - a.distanceM;
    const ratio = span > 0 ? Math.min(1, (target - a.distanceM) / span) : 0;
    output.push({
      distanceM: target,
      latitude: a.latitude + (b.latitude - a.latitude) * ratio,
      longitude: a.longitude + (b.longitude - a.longitude) * ratio,
      attributes: a.attributes,
    });
  }
  return output;
}

export interface Projection {
  distanceM: number;
  offsetM: number;
  segmentIndex: number;
}

/**
 * Proyecta un punto sobre la polilínea medida (aproximación equirectangular local por segmento).
 * Devuelve la progresiva del pie de la perpendicular y la distancia lateral.
 */
export function projectOntoPolyline(point: LatLon, measured: MeasuredVertex[]): Projection | undefined {
  let best: Projection | undefined;
  const metersPerDegLat = 111_132.954;
  for (let i = 0; i < measured.length - 1; i += 1) {
    const a = measured[i];
    const b = measured[i + 1];
    const metersPerDegLon = metersPerDegLat * Math.cos(((a.latitude + b.latitude) / 2) * (Math.PI / 180));
    const bx = (b.longitude - a.longitude) * metersPerDegLon;
    const by = (b.latitude - a.latitude) * metersPerDegLat;
    const px = (point.longitude - a.longitude) * metersPerDegLon;
    const py = (point.latitude - a.latitude) * metersPerDegLat;
    const len2 = bx * bx + by * by;
    const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    const dx = px - t * bx;
    const dy = py - t * by;
    const offsetM = Math.hypot(dx, dy);
    if (!best || offsetM < best.offsetM) {
      best = { distanceM: a.distanceM + t * (b.distanceM - a.distanceM), offsetM, segmentIndex: i };
    }
  }
  return best;
}
