/**
 * Escenario 100 % sintético para el importador de perfiles: la autovía ficticia "XS-6".
 * No reproduce ninguna carretera real; la geometría y el terreno son funciones analíticas.
 *
 * - Eje: 12 km en UTM30, y(x) = 600·sin(x/2500), calzadas separadas ±15 m.
 * - Terreno: rampa + ondulación + pendiente transversal 2 %, un valle (viaducto) y una loma (túnel).
 * - Hitos cada km con PK 100 + s/1000 en ambas calzadas, más hitos erróneos para probar el filtrado.
 */
import { fromUtm, type LatLon } from "../../lib/route/profile/geodesy.ts";
import type { OverpassResponse, OverpassWay, OverpassNode } from "../../lib/route/profile/osm.ts";

export const ZONE = 30;
export const E0 = 415_000;
export const N0 = 4_428_000;
export const LENGTH_X = 12_000;
export const CARRIAGEWAY_OFFSET_M = 15;
export const BRIDGE_X: [number, number] = [2_900, 3_700];
export const TUNNEL_X: [number, number] = [6_900, 7_900];
export const PK_ORIGIN_KM = 100;

export const centerY = (x: number) => 600 * Math.sin(x / 2500);

/** Cota del terreno (m) en coordenadas locales (x, y) respecto a (E0, N0). */
export function terrain(x: number, y: number): number {
  return (
    700 +
    0.012 * x +
    45 * Math.sin(x / 1900) +
    0.02 * (y - centerY(x)) -
    40 * Math.exp(-(((x - 3_300) / 260) ** 2)) +
    70 * Math.exp(-(((x - 7_400) / 380) ** 2))
  );
}

function carriagewayPoint(x: number, side: 1 | -1): { x: number; y: number } {
  // Normal a la curva y(x); side = -1 → derecha del sentido +x (circulación por la derecha).
  const slope = (600 / 2500) * Math.cos(x / 2500);
  const norm = Math.hypot(1, slope);
  return { x: x - (side * CARRIAGEWAY_OFFSET_M * slope) / norm, y: centerY(x) + (side * CARRIAGEWAY_OFFSET_M) / norm };
}

export function localToLatLon(x: number, y: number): LatLon {
  return fromUtm({ zone: ZONE, easting: E0 + x, northing: N0 + y });
}

const round7 = (value: number) => Math.round(value * 1e7) / 1e7;

function sampleXs(from: number, to: number, step = 100): number[] {
  const xs: number[] = [];
  const direction = Math.sign(to - from);
  for (let x = from; direction > 0 ? x < to : x > to; x += direction * step) xs.push(x);
  xs.push(to);
  return xs;
}

export function buildSyntheticOverpass(): OverpassResponse {
  const elements: Array<OverpassWay | OverpassNode> = [];
  let nextNodeId = 1_000;
  const boundaryNodes = new Map<string, number>();
  const nodeIdFor = (key: string) => {
    if (!boundaryNodes.has(key)) boundaryNodes.set(key, nextNodeId++);
    return boundaryNodes.get(key) as number;
  };

  const makeWay = (id: number, side: 1 | -1, from: number, to: number, tags: Record<string, string>, storeReversed = false): OverpassWay => {
    const xs = sampleXs(from, to);
    const coords = xs.map((x) => {
      const p = carriagewayPoint(x, side);
      const ll = localToLatLon(p.x, p.y);
      return { lat: round7(ll.latitude), lon: round7(ll.longitude) };
    });
    const nodes = xs.map((x, index) => (index === 0 || index === xs.length - 1 ? nodeIdFor(`${side}:${x}`) : nextNodeId++));
    if (storeReversed) {
      coords.reverse();
      nodes.reverse();
    }
    return { type: "way", id, nodes, geometry: coords, tags };
  };

  const base = { highway: "motorway", oneway: "yes", ref: "XS-6", maxspeed: "120", lanes: "2" };
  // Calzada creciente (x ↑), lado derecho.
  elements.push(makeWay(11, -1, 0, BRIDGE_X[0], base));
  elements.push(makeWay(12, -1, BRIDGE_X[0], BRIDGE_X[1], { ...base, bridge: "yes", layer: "1" }));
  // Tramo almacenado al revés con oneway=-1 y doble referencia (como un tramo de peaje con otra ref).
  elements.push(makeWay(13, -1, BRIDGE_X[1], TUNNEL_X[0], { ...base, oneway: "-1", ref: "XP-6;XS-6" }, true));
  elements.push(makeWay(14, -1, TUNNEL_X[0], TUNNEL_X[1], { ...base, tunnel: "yes", layer: "-1", maxspeed: "100" }));
  elements.push(makeWay(15, -1, TUNNEL_X[1], LENGTH_X, base));
  // Calzada decreciente (x ↓), lado izquierdo del eje.
  elements.push(makeWay(21, 1, LENGTH_X, TUNNEL_X[1], base));
  elements.push(makeWay(22, 1, TUNNEL_X[1], TUNNEL_X[0], { ...base, tunnel: "yes", layer: "-1", maxspeed: "100" }));
  elements.push(makeWay(23, 1, TUNNEL_X[0], BRIDGE_X[1], base));
  elements.push(makeWay(24, 1, BRIDGE_X[1], BRIDGE_X[0], { ...base, bridge: "yes", layer: "1" }));
  elements.push(makeWay(25, 1, BRIDGE_X[0], 0, base));

  // Ramal de enlace con la misma ref: debe ignorarse.
  const link = makeWay(31, -1, 5_000, 5_400, { highway: "motorway_link", oneway: "yes", ref: "XS-6" });
  link.geometry = link.geometry?.map((point, index) => (point ? { lat: point.lat - index * 0.0004, lon: point.lon } : point));
  elements.push(link);
  // Carretera con ref parecida (XS-60) que cruza: debe ignorarse.
  elements.push({
    type: "way",
    id: 41,
    nodes: [9_001, 9_002],
    geometry: [localToLatLon(6_000, -1_500), localToLatLon(6_000, 1_500)].map((p) => ({ lat: round7(p.latitude), lon: round7(p.longitude) })),
    tags: { highway: "trunk", ref: "XS-60" },
  });

  // Hitos: PK = 100 + s/1000 con s = longitud de arco de la calzada creciente.
  const arc: Array<{ x: number; s: number }> = [{ x: 0, s: 0 }];
  for (let x = 10; x <= LENGTH_X; x += 10) {
    const a = carriagewayPoint(x - 10, -1);
    const b = carriagewayPoint(x, -1);
    arc.push({ x, s: arc[arc.length - 1].s + Math.hypot(b.x - a.x, b.y - a.y) });
  }
  const xAtS = (s: number) => arc.find((entry) => entry.s >= s)?.x ?? LENGTH_X;
  let milestoneId = 50_000;
  for (let km = 0; km * 1000 <= arc[arc.length - 1].s; km += 1) {
    const x = xAtS(km * 1000);
    for (const side of [-1, 1] as const) {
      const p = carriagewayPoint(x, side);
      const outward = side * 12;
      const ll = localToLatLon(p.x, p.y + outward);
      let distance = String(PK_ORIGIN_KM + km);
      if (km === 4) distance = `${PK_ORIGIN_KM + km}+000`;
      if (km === 6) distance = `${PK_ORIGIN_KM + km},0`;
      elements.push({ type: "node", id: milestoneId++, lat: round7(ll.latitude), lon: round7(ll.longitude), tags: { highway: "milestone", distance, ...(km % 2 === 0 ? { ref: "XS-6" } : {}) } });
    }
  }
  // Hito erróneo (PK imposible) y uno de otra carretera.
  const wrong = localToLatLon(carriagewayPoint(5_050, -1).x, carriagewayPoint(5_050, -1).y - 10);
  elements.push({ type: "node", id: 59_001, lat: round7(wrong.latitude), lon: round7(wrong.longitude), tags: { highway: "milestone", distance: "250" } });
  const foreign = localToLatLon(carriagewayPoint(8_500, -1).x, carriagewayPoint(8_500, -1).y - 10);
  elements.push({ type: "node", id: 59_002, lat: round7(foreign.latitude), lon: round7(foreign.longitude), tags: { highway: "milestone", distance: "3", ref: "XS-60" } });

  return {
    version: 0.6,
    generator: "synthetic-road-fixture",
    osm3s: { timestamp_osm_base: "2026-01-01T00:00:00Z", copyright: "Synthetic data generated for tests; not derived from OpenStreetMap." },
    elements,
  };
}

export const DEM_CELL_M = 50;
export const DEM_X: [number, number] = [-300, LENGTH_X + 300];
export const DEM_Y: [number, number] = [-800, 800];

/** MDT sintético en ESRI ASCII Grid (UTM30), una decimal, con un bloque NODATA fuera del trazado. */
export function buildSyntheticAsciiGrid(): string {
  const ncols = Math.round((DEM_X[1] - DEM_X[0]) / DEM_CELL_M);
  const nrows = Math.round((DEM_Y[1] - DEM_Y[0]) / DEM_CELL_M);
  const lines = [
    `ncols ${ncols}`,
    `nrows ${nrows}`,
    `xllcorner ${E0 + DEM_X[0]}`,
    `yllcorner ${N0 + DEM_Y[0]}`,
    `cellsize ${DEM_CELL_M}`,
    "NODATA_value -9999",
  ];
  for (let row = 0; row < nrows; row += 1) {
    const y = DEM_Y[1] - (row + 0.5) * DEM_CELL_M;
    const values: string[] = [];
    for (let col = 0; col < ncols; col += 1) {
      const x = DEM_X[0] + (col + 0.5) * DEM_CELL_M;
      // Esquina NO sin datos, lejos de la carretera.
      values.push(x < 500 && y > 600 ? "-9999" : terrain(x, y).toFixed(1));
    }
    lines.push(values.join(" "));
  }
  return `${lines.join("\n")}\n`;
}
