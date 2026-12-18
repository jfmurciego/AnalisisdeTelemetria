import { haversineM, type LatLon } from "./geodesy.ts";
import type { Milestone, OverpassResponse, OverpassWay } from "./osm.ts";

/**
 * Asigna una referencia de carretera a las vías OSM/Overture que discurren sobre una geometría de
 * referencia oficial (enlaces IGR-RT del IGN). Sirve para las carreteras cuyo `ref` no llega a la
 * fuente (Overture solo conserva el `ref` de las vías que pertenecen a una relación de ruta):
 * la geometría oficial decide qué vías son la carretera y OSM aporta sentidos, puentes, túneles y
 * límites de velocidad.
 */

export interface TagAlongReferenceOptions {
  /** Distancia máxima (m) de cada muestra de la vía a la geometría oficial. */
  maxOffsetM?: number;
  /** Fracción mínima de muestras de la vía que deben quedar dentro de `maxOffsetM`. */
  minShare?: number;
  /** Separación (m) entre muestras a lo largo de la vía. */
  sampleStepM?: number;
  /** Valores de `highway` candidatos. */
  highways?: string[];
}

export interface TagAlongReferenceResult {
  osm: OverpassResponse;
  matchedWays: number;
  matchedLengthM: number;
  referenceLengthM: number;
}

const CELL_DEG = 0.005;

interface Segment {
  a: LatLon;
  b: LatLon;
}

function cellKey(latitude: number, longitude: number): string {
  return `${Math.floor(latitude / CELL_DEG)}:${Math.floor(longitude / CELL_DEG)}`;
}

/** Distancia (m) de un punto a un segmento, en proyección equirectangular local (válida < ~10 km). */
export function pointToSegmentM(point: LatLon, a: LatLon, b: LatLon): number {
  const kx = 111_320 * Math.cos((point.latitude * Math.PI) / 180);
  const ky = 110_540;
  const ax = (a.longitude - point.longitude) * kx;
  const ay = (a.latitude - point.latitude) * ky;
  const bx = (b.longitude - point.longitude) * kx;
  const by = (b.latitude - point.latitude) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

class SegmentIndex {
  private readonly cells = new Map<string, Segment[]>();

  constructor(lines: LatLon[][]) {
    for (const line of lines) {
      for (let i = 1; i < line.length; i += 1) {
        const segment = { a: line[i - 1], b: line[i] };
        const keys = new Set<string>();
        // Celdas de los extremos y de puntos intermedios (segmentos largos cruzan varias celdas).
        const steps = Math.max(1, Math.ceil(haversineM(segment.a, segment.b) / 200));
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps;
          keys.add(cellKey(segment.a.latitude + t * (segment.b.latitude - segment.a.latitude), segment.a.longitude + t * (segment.b.longitude - segment.a.longitude)));
        }
        for (const key of keys) {
          const bucket = this.cells.get(key);
          if (bucket) bucket.push(segment);
          else this.cells.set(key, [segment]);
        }
      }
    }
  }

  distanceM(point: LatLon): number {
    const row = Math.floor(point.latitude / CELL_DEG);
    const col = Math.floor(point.longitude / CELL_DEG);
    let best = Number.POSITIVE_INFINITY;
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        for (const segment of this.cells.get(`${row + dr}:${col + dc}`) ?? []) best = Math.min(best, pointToSegmentM(point, segment.a, segment.b));
      }
    }
    return best;
  }
}

function wayPoints(way: OverpassWay): LatLon[] {
  return (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : []));
}

function samplesAlong(points: LatLon[], stepM: number): LatLon[] {
  const samples: LatLon[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const length = haversineM(points[i - 1], points[i]);
    const steps = Math.max(1, Math.ceil(length / stepM));
    for (let k = i === 1 ? 0 : 1; k <= steps; k += 1) {
      const t = k / steps;
      samples.push({
        latitude: points[i - 1].latitude + t * (points[i].latitude - points[i - 1].latitude),
        longitude: points[i - 1].longitude + t * (points[i].longitude - points[i - 1].longitude),
      });
    }
  }
  return samples;
}

/**
 * Devuelve una copia de `osm` donde las vías que siguen la geometría de referencia llevan `ref`
 * añadido a su etiqueta `ref` (separado por `;`). Los `*_link` no se etiquetan nunca.
 */
export function tagWaysAlongReference(osm: OverpassResponse, lines: LatLon[][], ref: string, options: TagAlongReferenceOptions = {}): TagAlongReferenceResult {
  const maxOffsetM = options.maxOffsetM ?? 25;
  const minShare = options.minShare ?? 0.8;
  const stepM = options.sampleStepM ?? 25;
  const highways = new Set(options.highways ?? ["motorway", "trunk", "primary", "secondary"]);
  const index = new SegmentIndex(lines);
  let referenceLengthM = 0;
  for (const line of lines) for (let i = 1; i < line.length; i += 1) referenceLengthM += haversineM(line[i - 1], line[i]);
  let matchedWays = 0;
  let matchedLengthM = 0;
  const elements = osm.elements.map((element) => {
    if (element.type !== "way") return element;
    const way = element as OverpassWay;
    if (!highways.has(way.tags?.highway ?? "")) return element;
    const refs = (way.tags?.ref ?? "").split(";").map((value) => value.trim()).filter(Boolean);
    if (refs.includes(ref)) return element;
    const points = wayPoints(way);
    if (points.length < 2) return element;
    const samples = samplesAlong(points, stepM);
    const inside = samples.filter((sample) => index.distanceM(sample) <= maxOffsetM).length;
    if (inside < minShare * samples.length) return element;
    matchedWays += 1;
    for (let i = 1; i < points.length; i += 1) matchedLengthM += haversineM(points[i - 1], points[i]);
    return { ...way, tags: { ...way.tags, ref: [...refs, ref].join(";") } };
  });
  return { osm: { ...osm, elements }, matchedWays, matchedLengthM, referenceLengthM };
}

export interface TagAlongMilestonesOptions {
  /** Distancia máxima (m) de un hito a la vía más cercana para engancharlo. */
  snapM?: number;
  /** Longitud máxima del camino entre hitos consecutivos, como múltiplo de su diferencia de PK. */
  maxDetourRatio?: number;
  /** Diferencia máxima de PK (km) entre hitos consecutivos que se enlazan. */
  maxPkGapKm?: number;
  highways?: string[];
}

export interface TagAlongMilestonesResult {
  osm: OverpassResponse;
  matchedWays: number;
  pairs: number;
  linkedPairs: number;
}

interface GraphWay {
  index: number;
  first: number;
  last: number;
  lengthM: number;
  oneway: "forward" | "backward" | "both";
}

class MinHeap {
  private readonly items: Array<[number, number]> = [];
  get size(): number {
    return this.items.length;
  }
  push(cost: number, node: number): void {
    const items = this.items;
    items.push([cost, node]);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= items[i][0]) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop(): [number, number] {
    const items = this.items;
    const top = items[0];
    const last = items.pop() as [number, number];
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left][0] < items[smallest][0]) smallest = left;
        if (right < items.length && items[right][0] < items[smallest][0]) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

/**
 * Etiqueta con `ref` las vías que unen hitos kilométricos consecutivos de una carretera (p. ej.
 * los PK oficiales del IGN). Cada hito se engancha a la vía más cercana (≤ `snapM`) y entre hitos
 * consecutivos de la misma calzada se busca el camino más corto en la red, respetando sentidos
 * únicos en las calzadas separadas; solo se acepta si su longitud no supera `maxDetourRatio` veces
 * la diferencia de PK. Así se recupera el trazado de carreteras cuyo `ref` no llega a la fuente.
 */
export function tagWaysAlongMilestones(osm: OverpassResponse, milestones: Milestone[], ref: string, options: TagAlongMilestonesOptions = {}): TagAlongMilestonesResult {
  const snapM = options.snapM ?? 40;
  const maxDetourRatio = options.maxDetourRatio ?? 1.6;
  const maxPkGapKm = options.maxPkGapKm ?? 3;
  const highways = new Set(options.highways ?? ["motorway", "trunk", "primary", "secondary"]);
  const ways: GraphWay[] = [];
  const adjacency = new Map<number, number[]>();
  const cells = new Map<string, number[]>();
  osm.elements.forEach((element, index) => {
    if (element.type !== "way") return;
    const way = element as OverpassWay;
    if (!highways.has(way.tags?.highway ?? "") || !way.nodes || way.nodes.length < 2) return;
    const points = wayPoints(way);
    if (points.length < 2) return;
    let lengthM = 0;
    for (let i = 1; i < points.length; i += 1) lengthM += haversineM(points[i - 1], points[i]);
    const oneway = way.tags?.oneway === "yes" || way.tags?.oneway === "1" ? "forward" : way.tags?.oneway === "-1" ? "backward" : "both";
    const id = ways.length;
    ways.push({ index, first: way.nodes[0], last: way.nodes[way.nodes.length - 1], lengthM, oneway });
    for (const node of [way.nodes[0], way.nodes[way.nodes.length - 1]]) {
      const list = adjacency.get(node);
      if (list) list.push(id);
      else adjacency.set(node, [id]);
    }
    const keys = new Set(samplesAlong(points, 200).map((p) => cellKey(p.latitude, p.longitude)));
    for (const key of keys) {
      const bucket = cells.get(key);
      if (bucket) bucket.push(id);
      else cells.set(key, [id]);
    }
  });

  const snap = (point: LatLon): number | undefined => {
    const row = Math.floor(point.latitude / CELL_DEG);
    const col = Math.floor(point.longitude / CELL_DEG);
    let best: number | undefined;
    let bestM = snapM;
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        for (const id of cells.get(`${row + dr}:${col + dc}`) ?? []) {
          const points = wayPoints(osm.elements[ways[id].index] as OverpassWay);
          for (let i = 1; i < points.length; i += 1) {
            const d = pointToSegmentM(point, points[i - 1], points[i]);
            if (d < bestM) {
              bestM = d;
              best = id;
            }
          }
        }
      }
    }
    return best;
  };

  // Nodos de salida/entrada de una vía según el sentido de marcha (`directed` = calzada separada).
  const exits = (id: number, directed: boolean) => {
    const way = ways[id];
    if (!directed || way.oneway === "both") return [way.first, way.last];
    return way.oneway === "forward" ? [way.last] : [way.first];
  };
  const entries = (id: number, directed: boolean) => {
    const way = ways[id];
    if (!directed || way.oneway === "both") return [way.first, way.last];
    return way.oneway === "forward" ? [way.first] : [way.last];
  };

  const route = (from: number, to: number, directed: boolean, budgetM: number): number[] | undefined => {
    if (from === to) return [from];
    const targets = new Set(entries(to, directed));
    const cost = new Map<number, number>();
    const previous = new Map<number, { node: number; way: number } | null>();
    const heap = new MinHeap();
    for (const node of exits(from, directed)) {
      cost.set(node, 0);
      previous.set(node, null);
      heap.push(0, node);
    }
    while (heap.size > 0) {
      const [c, node] = heap.pop();
      if (c > (cost.get(node) ?? Number.POSITIVE_INFINITY)) continue;
      if (targets.has(node)) {
        const path = [to];
        let step = previous.get(node);
        while (step) {
          path.push(step.way);
          step = previous.get(step.node);
        }
        path.push(from);
        return path;
      }
      for (const id of adjacency.get(node) ?? []) {
        const way = ways[id];
        if (id === from || id === to) continue;
        const forward = way.first === node;
        const next = forward ? way.last : way.first;
        if (directed && ((forward && way.oneway === "backward") || (!forward && way.oneway === "forward"))) continue;
        const nextCost = c + way.lengthM;
        if (nextCost > budgetM || nextCost >= (cost.get(next) ?? Number.POSITIVE_INFINITY)) continue;
        cost.set(next, nextCost);
        previous.set(next, { node, way: id });
        heap.push(nextCost, next);
      }
    }
    return undefined;
  };

  const tagged = new Set<number>();
  let pairs = 0;
  let linkedPairs = 0;
  const groups = new Map<string, Milestone[]>();
  for (const milestone of milestones) {
    const key = `${milestone.ref ?? ""}|${milestone.carriageway ?? "both"}`;
    const list = groups.get(key);
    if (list) list.push(milestone);
    else groups.set(key, [milestone]);
  }
  for (const [key, list] of groups) {
    const carriageway = key.split("|")[1];
    const directed = carriageway === "forward" || carriageway === "backward";
    const sorted = [...list].sort((a, b) => a.pkKm - b.pkKm);
    const snapped = sorted.map((milestone) => snap(milestone));
    for (let i = 1; i < sorted.length; i += 1) {
      const gapKm = sorted[i].pkKm - sorted[i - 1].pkKm;
      if (gapKm <= 0 || gapKm > maxPkGapKm) continue;
      pairs += 1;
      const a = snapped[i - 1];
      const b = snapped[i];
      if (a === undefined || b === undefined) continue;
      const budgetM = Math.max(500, gapKm * 1000 * maxDetourRatio);
      if (haversineM(sorted[i - 1], sorted[i]) > budgetM) continue;
      const path = carriageway === "backward" ? route(b, a, directed, budgetM) : route(a, b, directed, budgetM);
      if (!path) continue;
      linkedPairs += 1;
      for (const id of path) tagged.add(ways[id].index);
    }
  }
  let matchedWays = 0;
  const elements = osm.elements.map((element, index) => {
    if (!tagged.has(index)) return element;
    const refs = (element.tags?.ref ?? "").split(";").map((value) => value.trim()).filter(Boolean);
    if (refs.includes(ref)) return element;
    matchedWays += 1;
    return { ...element, tags: { ...element.tags, ref: [...refs, ref].join(";") } };
  });
  return { osm: { ...osm, elements }, matchedWays, pairs, linkedPairs };
}
