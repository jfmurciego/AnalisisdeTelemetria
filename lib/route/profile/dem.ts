import { toUtm, type LatLon } from "./geodesy.ts";

/**
 * Fuentes de elevación (MDT). Todas devuelven `undefined` fuera de cobertura o en celdas NODATA:
 * la ausencia nunca se convierte en cero.
 */

export type GridCrs = { kind: "geographic" } | { kind: "utm"; zone: number };

export interface ElevationSource {
  id: string;
  /** Descripción de procedencia: producto, resolución, licencia. */
  description: string;
  sample(point: LatLon): number | undefined;
}

/** Rejilla regular de valores en centros de celda, fila a fila (y), con pasos firmados. */
export interface RegularGrid {
  crs: GridCrs;
  /** Coordenada del centro de la celda (0,0). */
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
  nx: number;
  ny: number;
  values: Float64Array;
  nodata?: number;
}

export function crsFromEpsg(code: number): GridCrs {
  if (code === 4258 || code === 4326 || code === 4083 || code === 4081) return { kind: "geographic" };
  if (code >= 25828 && code <= 25831) return { kind: "utm", zone: code - 25800 };
  if (code >= 32628 && code <= 32631) return { kind: "utm", zone: code - 32600 };
  throw new Error(`EPSG:${code} no soportado para MDT.`);
}

function gridCoordinates(grid: RegularGrid, point: LatLon): { x: number; y: number } {
  if (grid.crs.kind === "geographic") return { x: point.longitude, y: point.latitude };
  const utm = toUtm(point, grid.crs.zone);
  return { x: utm.easting, y: utm.northing };
}

function valueAt(grid: RegularGrid, ix: number, iy: number): number | undefined {
  if (ix < 0 || iy < 0 || ix >= grid.nx || iy >= grid.ny) return undefined;
  const value = grid.values[iy * grid.nx + ix];
  if (!Number.isFinite(value) || (grid.nodata !== undefined && value === grid.nodata)) return undefined;
  return value;
}

/** Interpolación bilineal entre los cuatro centros de celda vecinos; si falta alguno, ausente. */
export function sampleGrid(grid: RegularGrid, point: LatLon): number | undefined {
  const { x, y } = gridCoordinates(grid, point);
  const fx = (x - grid.originX) / grid.stepX;
  const fy = (y - grid.originY) / grid.stepY;
  // Medio paso de tolerancia en el borde exterior de la rejilla.
  if (fx < -0.5 || fy < -0.5 || fx > grid.nx - 0.5 || fy > grid.ny - 0.5) return undefined;
  const cx = Math.min(Math.max(fx, 0), grid.nx - 1);
  const cy = Math.min(Math.max(fy, 0), grid.ny - 1);
  const x0 = Math.min(Math.floor(cx), Math.max(grid.nx - 2, 0));
  const y0 = Math.min(Math.floor(cy), Math.max(grid.ny - 2, 0));
  const x1 = Math.min(x0 + 1, grid.nx - 1);
  const y1 = Math.min(y0 + 1, grid.ny - 1);
  const tx = cx - x0;
  const ty = cy - y0;
  const v00 = valueAt(grid, x0, y0);
  const v10 = valueAt(grid, x1, y0);
  const v01 = valueAt(grid, x0, y1);
  const v11 = valueAt(grid, x1, y1);
  if (v00 === undefined || v10 === undefined || v01 === undefined || v11 === undefined) return undefined;
  return v00 * (1 - tx) * (1 - ty) + v10 * tx * (1 - ty) + v01 * (1 - tx) * ty + v11 * tx * ty;
}

/**
 * ESRI ASCII Grid (`.asc`), formato de descarga histórico del MDT05/MDT25 del CNIG y salida de
 * `gdal_translate -of AAIGrid`. El CRS no va en el fichero: se declara explícitamente.
 */
export function parseAsciiGrid(text: string, crs: GridCrs): RegularGrid {
  const tokens = text.split(/\s+/).filter(Boolean);
  const header: Record<string, number> = {};
  let index = 0;
  while (index < tokens.length && /^[a-z_]+$/i.test(tokens[index])) {
    header[tokens[index].toLowerCase()] = Number(tokens[index + 1].replace(",", "."));
    index += 2;
  }
  const nx = header.ncols;
  const ny = header.nrows;
  const cellsize = header.cellsize;
  if (!(nx > 0) || !(ny > 0) || !(cellsize > 0)) throw new Error("Cabecera ASCII Grid incompleta: ncols, nrows y cellsize son obligatorios.");
  const xCenter = header.xllcenter ?? (header.xllcorner !== undefined ? header.xllcorner + cellsize / 2 : undefined);
  const yCenter = header.yllcenter ?? (header.yllcorner !== undefined ? header.yllcorner + cellsize / 2 : undefined);
  if (xCenter === undefined || yCenter === undefined) throw new Error("Cabecera ASCII Grid sin xllcorner/xllcenter o yllcorner/yllcenter.");
  const count = nx * ny;
  if (tokens.length - index < count) throw new Error(`ASCII Grid truncado: se esperaban ${count} valores y hay ${tokens.length - index}.`);
  const values = new Float64Array(count);
  for (let i = 0; i < count; i += 1) values[i] = Number(tokens[index + i].replace(",", "."));
  // La primera fila del fichero es la más septentrional.
  return { crs, originX: xCenter, originY: yCenter + (ny - 1) * cellsize, stepX: cellsize, stepY: -cellsize, nx, ny, values, nodata: header.nodata_value };
}

interface CovJsonAxis {
  start?: number;
  stop?: number;
  num?: number;
  values?: number[];
}

interface CovJson {
  type?: string;
  domain?: {
    axes?: Record<string, CovJsonAxis>;
    referencing?: Array<{ coordinates?: string[]; system?: { id?: string; type?: string } }>;
  };
  ranges?: Record<string, { values?: Array<number | null>; axisNames?: string[]; shape?: number[]; dataType?: string }>;
}

function axisGeometry(axis: CovJsonAxis | undefined, name: string): { origin: number; step: number; count: number } {
  if (!axis) throw new Error(`CoverageJSON sin eje ${name}.`);
  if (axis.values && axis.values.length > 0) {
    const count = axis.values.length;
    const step = count > 1 ? (axis.values[count - 1] - axis.values[0]) / (count - 1) : 1;
    return { origin: axis.values[0], step, count };
  }
  if (axis.start === undefined || axis.stop === undefined || !axis.num) throw new Error(`Eje ${name} de CoverageJSON incompleto.`);
  return { origin: axis.start, step: axis.num > 1 ? (axis.stop - axis.start) / (axis.num - 1) : 1, count: axis.num };
}

/** CoverageJSON (`application/prs.coverage+json`), salida de OGC API – Coverages del IGN. */
export function parseCoverageJson(input: string | CovJson, fallbackCrs?: GridCrs): RegularGrid {
  const coverage: CovJson = typeof input === "string" ? JSON.parse(input) : input;
  const axes = coverage.domain?.axes ?? {};
  const x = axisGeometry(axes.x, "x");
  const y = axisGeometry(axes.y, "y");
  const systemId = coverage.domain?.referencing?.find((entry) => entry.coordinates?.includes("x"))?.system?.id ?? "";
  const epsg = /(?:EPSG\/0\/|EPSG:+)(\d+)/i.exec(systemId)?.[1];
  const crs: GridCrs | undefined = epsg ? crsFromEpsg(Number(epsg)) : /CRS84/i.test(systemId) ? { kind: "geographic" } : fallbackCrs;
  if (!crs) throw new Error("CoverageJSON sin sistema de referencia reconocible; indique el CRS.");
  const range = Object.values(coverage.ranges ?? {})[0];
  if (!range?.values) throw new Error("CoverageJSON sin valores de rango.");
  const axisNames = range.axisNames ?? ["y", "x"];
  const values = new Float64Array(x.count * y.count);
  const yFirst = axisNames.indexOf("y") < axisNames.indexOf("x");
  for (let iy = 0; iy < y.count; iy += 1) {
    for (let ix = 0; ix < x.count; ix += 1) {
      const source = yFirst ? iy * x.count + ix : ix * y.count + iy;
      const value = range.values[source];
      values[iy * x.count + ix] = value === null || value === undefined ? Number.NaN : value;
    }
  }
  return { crs, originX: x.origin, originY: y.origin, stepX: x.step, stepY: y.step, nx: x.count, ny: y.count, values };
}

export function gridSource(id: string, description: string, grid: RegularGrid): ElevationSource {
  if (grid.crs.kind !== "geographic") return { id, description, sample: (point) => sampleGrid(grid, point) };
  // Descarte rápido por extensión para mosaicos de cientos de teselas geográficas.
  const xs = [grid.originX, grid.originX + (grid.nx - 1) * grid.stepX];
  const ys = [grid.originY, grid.originY + (grid.ny - 1) * grid.stepY];
  const [west, east] = [Math.min(...xs) - Math.abs(grid.stepX), Math.max(...xs) + Math.abs(grid.stepX)];
  const [south, north] = [Math.min(...ys) - Math.abs(grid.stepY), Math.max(...ys) + Math.abs(grid.stepY)];
  return {
    id,
    description,
    sample: (point) =>
      point.longitude < west || point.longitude > east || point.latitude < south || point.latitude > north ? undefined : sampleGrid(grid, point),
  };
}

/** Mosaico: devuelve el primer valor válido en el orden dado (prioridad por resolución). */
export function mosaicSource(sources: ElevationSource[], id = "mosaic"): ElevationSource {
  return {
    id,
    // Descripciones únicas, en orden de prioridad (un mosaico de cientos de teselas no las repite).
    description: [...new Set(sources.map((source) => source.description))].join(" + "),
    sample(point) {
      for (const source of sources) {
        const value = source.sample(point);
        if (value !== undefined) return value;
      }
      return undefined;
    },
  };
}

/** Fuente analítica para pruebas y escenarios sintéticos. */
export function functionSource(id: string, description: string, fn: (point: LatLon) => number | undefined): ElevationSource {
  return { id, description, sample: fn };
}
