import { haversineM, type LatLon } from "./geodesy.ts";
import type { PolylineVertex, SegmentAttributes } from "./polyline.ts";

/**
 * Lectura de respuestas Overpass (`[out:json]` con `out body geom;`) y ensamblado de las vías OSM
 * de una carretera en cadenas continuas y orientadas, una por calzada/sentido.
 */

export interface OverpassNode {
  type: "node";
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface OverpassWay {
  type: "way";
  id: number;
  nodes?: number[];
  geometry?: Array<{ lat: number; lon: number } | null>;
  tags?: Record<string, string>;
}

export type OverpassElement = OverpassNode | OverpassWay | { type: string; id: number; tags?: Record<string, string> };

export interface OverpassResponse {
  version?: number;
  generator?: string;
  osm3s?: { timestamp_osm_base?: string; copyright?: string };
  elements: OverpassElement[];
}

export interface RoadWayFilter {
  /** Referencias aceptadas, p. ej. ["A-6", "AP-6"]. Se comparan contra `ref` separado por `;`. */
  refs: string[];
  /** Valores de `highway` admitidos. Los `*_link` se excluyen siempre. */
  highways?: string[];
}

export const DEFAULT_HIGHWAYS = ["motorway", "trunk", "primary"];

interface DirectedEdge {
  key: string;
  wayId: number;
  startNode: number;
  endNode: number;
  coords: LatLon[];
  attributes: SegmentAttributes;
}

export interface RoadChain {
  wayIds: number[];
  vertices: PolylineVertex[];
  lengthM: number;
  /** Uniones resueltas por proximidad (sin nodo compartido), en metros. */
  bridgedGapsM: number[];
}

export function splitRefs(value: string | undefined): string[] {
  return (value ?? "")
    .split(";")
    .map((ref) => ref.trim().toUpperCase().replace(/\s+/g, ""))
    .filter(Boolean);
}

export function normalizeRef(ref: string): string {
  return ref.trim().toUpperCase().replace(/\s+/g, "");
}

export function parseMaxspeedKph(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?\s*$/i.exec(value.split(";")[0]);
  if (!match) return undefined;
  const speed = Number(match[1]);
  return match[2]?.toLowerCase() === "mph" ? speed * 1.609344 : speed;
}

function isTruthyTag(value: string | undefined): boolean {
  return value !== undefined && value !== "no" && value !== "false" && value !== "0";
}

export function wayMatchesFilter(way: OverpassWay, filter: RoadWayFilter): boolean {
  const tags = way.tags ?? {};
  const highway = tags.highway;
  if (!highway || highway.endsWith("_link")) return false;
  if (!(filter.highways ?? DEFAULT_HIGHWAYS).includes(highway)) return false;
  const wanted = new Set(filter.refs.map(normalizeRef));
  return splitRefs(tags.ref).some((ref) => wanted.has(ref));
}

function wayAttributes(way: OverpassWay): SegmentAttributes {
  const tags = way.tags ?? {};
  const lanes = Number(tags.lanes);
  return {
    wayId: way.id,
    bridge: isTruthyTag(tags.bridge) || undefined,
    tunnel: isTruthyTag(tags.tunnel) && tags.tunnel !== "building_passage" ? true : undefined,
    maxspeedKph: parseMaxspeedKph(tags.maxspeed),
    lanes: Number.isFinite(lanes) && lanes > 0 ? lanes : undefined,
    ref: tags.ref,
  };
}

function onewayMode(way: OverpassWay): "forward" | "backward" | "both" {
  const tags = way.tags ?? {};
  const oneway = tags.oneway;
  if (oneway === "-1" || oneway === "reverse") return "backward";
  if (oneway === "yes" || oneway === "true" || oneway === "1") return "forward";
  if (oneway === "no") return "both";
  if (tags.highway === "motorway" || tags.junction === "roundabout") return "forward";
  return "both";
}

function toEdges(way: OverpassWay): DirectedEdge[] {
  const geometry = (way.geometry ?? []).filter((point): point is { lat: number; lon: number } => point !== null);
  if (geometry.length < 2) return [];
  const coords = geometry.map((point) => ({ latitude: point.lat, longitude: point.lon }));
  // Sin `nodes`, se sintetizan identificadores a partir de las coordenadas extremas.
  const nodeKey = (point: LatLon) => -Math.abs(Math.round(point.latitude * 1e7) * 1e3 + Math.round(point.longitude * 1e7));
  const first = way.nodes?.[0] ?? nodeKey(coords[0]);
  const last = way.nodes?.[way.nodes.length - 1] ?? nodeKey(coords[coords.length - 1]);
  const attributes = wayAttributes(way);
  const forward: DirectedEdge = { key: `${way.id}:f`, wayId: way.id, startNode: first, endNode: last, coords, attributes };
  const backward: DirectedEdge = { key: `${way.id}:b`, wayId: way.id, startNode: last, endNode: first, coords: [...coords].reverse(), attributes };
  const mode = onewayMode(way);
  if (mode === "forward") return [forward];
  if (mode === "backward") return [backward];
  return [forward, backward];
}

function bearing(a: LatLon, b: LatLon): number {
  const toRad = Math.PI / 180;
  const y = Math.sin((b.longitude - a.longitude) * toRad) * Math.cos(b.latitude * toRad);
  const x =
    Math.cos(a.latitude * toRad) * Math.sin(b.latitude * toRad) -
    Math.sin(a.latitude * toRad) * Math.cos(b.latitude * toRad) * Math.cos((b.longitude - a.longitude) * toRad);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

function turnAngle(from: DirectedEdge, to: DirectedEdge): number {
  const n = from.coords.length;
  const inbound = bearing(from.coords[n - 2], from.coords[n - 1]);
  const outbound = bearing(to.coords[0], to.coords[1]);
  const diff = Math.abs(((outbound - inbound + 540) % 360) - 180);
  return diff;
}

export interface ChainOptions {
  /** Distancia máxima para unir extremos que no comparten nodo. */
  gapToleranceM?: number;
  /** Giro máximo admitido entre tramos consecutivos de una misma calzada. */
  maxTurnDeg?: number;
}

/**
 * Ensambla las vías filtradas en cadenas orientadas. Cada vía (y sentido) se usa una vez.
 * En bifurcaciones se elige la continuación con menor giro. Devuelve cadenas por longitud descendente.
 */
export function assembleChains(ways: OverpassWay[], options: ChainOptions = {}): RoadChain[] {
  const gapToleranceM = options.gapToleranceM ?? 30;
  const maxTurnDeg = options.maxTurnDeg ?? 60;
  const edges = ways.flatMap(toEdges);
  const outgoing = new Map<number, DirectedEdge[]>();
  const incoming = new Map<number, DirectedEdge[]>();
  for (const edge of edges) {
    outgoing.set(edge.startNode, [...(outgoing.get(edge.startNode) ?? []), edge]);
    incoming.set(edge.endNode, [...(incoming.get(edge.endNode) ?? []), edge]);
  }

  const used = new Set<string>();
  const isStart = (edge: DirectedEdge) =>
    !(incoming.get(edge.startNode) ?? []).some((other) => other.wayId !== edge.wayId && turnAngle(other, edge) <= maxTurnDeg);

  const nextEdge = (current: DirectedEdge): { edge: DirectedEdge; gapM: number } | undefined => {
    const candidates = (outgoing.get(current.endNode) ?? []).filter(
      (edge) => !used.has(edge.key) && edge.wayId !== current.wayId && turnAngle(current, edge) <= maxTurnDeg,
    );
    if (candidates.length > 0) {
      candidates.sort((a, b) => turnAngle(current, a) - turnAngle(current, b));
      return { edge: candidates[0], gapM: 0 };
    }
    const end = current.coords[current.coords.length - 1];
    let best: { edge: DirectedEdge; gapM: number } | undefined;
    for (const edge of edges) {
      if (used.has(edge.key) || edge.wayId === current.wayId) continue;
      const gapM = haversineM(end, edge.coords[0]);
      if (gapM > gapToleranceM || turnAngle(current, edge) > maxTurnDeg) continue;
      if (!best || gapM < best.gapM) best = { edge, gapM };
    }
    return best;
  };

  const chains: RoadChain[] = [];
  const walk = (start: DirectedEdge) => {
    const chainEdges: DirectedEdge[] = [];
    const gaps: number[] = [];
    let current: DirectedEdge | undefined = start;
    while (current) {
      used.add(current.key);
      chainEdges.push(current);
      const next = nextEdge(current);
      if (next && next.gapM > 0) gaps.push(next.gapM);
      current = next?.edge;
    }
    const vertices: PolylineVertex[] = [];
    for (const edge of chainEdges) {
      edge.coords.forEach((coord, index) => {
        const previous = vertices[vertices.length - 1];
        if (index === 0 && previous && haversineM(previous, coord) < 0.01) {
          previous.attributes = edge.attributes;
          return;
        }
        vertices.push({ ...coord, attributes: edge.attributes });
      });
    }
    let lengthM = 0;
    for (let i = 1; i < vertices.length; i += 1) lengthM += haversineM(vertices[i - 1], vertices[i]);
    chains.push({ wayIds: chainEdges.map((edge) => edge.wayId), vertices, lengthM, bridgedGapsM: gaps });
  };

  for (const edge of edges) if (!used.has(edge.key) && isStart(edge)) walk(edge);
  // Restos (ciclos o tramos sin inicio claro).
  for (const edge of edges) if (!used.has(edge.key)) walk(edge);

  return chains.sort((a, b) => b.lengthM - a.lengthM);
}

export interface Milestone extends LatLon {
  nodeId: number;
  pkKm: number;
  ref?: string;
}

/** Interpreta `distance`/`pk`: "123", "123.4", "123,4", "123+500", "123 km". Devuelve km. */
export function parseKilometerTag(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const text = value.trim().toLowerCase().replace(/\s*km$/, "");
  const plus = /^(\d+)\s*\+\s*(\d{1,3})$/.exec(text);
  if (plus) return Number(plus[1]) + Number(plus[2].padEnd(3, "0")) / 1000;
  const decimal = /^\d+(?:[.,]\d+)?$/.exec(text);
  if (!decimal) return undefined;
  return Number(text.replace(",", "."));
}

export function extractMilestones(response: OverpassResponse, refs: string[]): Milestone[] {
  const wanted = new Set(refs.map(normalizeRef));
  return response.elements
    .filter((element): element is OverpassNode => element.type === "node")
    .filter((node) => node.tags?.highway === "milestone")
    .flatMap((node) => {
      const tags = node.tags ?? {};
      const pkKm = parseKilometerTag(tags.distance ?? tags.pk ?? tags["railway:position"]);
      if (pkKm === undefined) return [];
      const markerRefs = [...splitRefs(tags.ref), ...splitRefs(tags.carriageway_ref), ...splitRefs(tags["highway:ref"])];
      // Un hito sin ref se acepta (se valida después por proximidad); con ref ajena se descarta.
      if (markerRefs.length > 0 && !markerRefs.some((ref) => wanted.has(ref))) return [];
      return [{ nodeId: node.id, latitude: node.lat, longitude: node.lon, pkKm, ref: tags.ref }];
    });
}

export function extractRoadWays(response: OverpassResponse, filter: RoadWayFilter): OverpassWay[] {
  return response.elements.filter((element): element is OverpassWay => element.type === "way").filter((way) => wayMatchesFilter(way, filter));
}
