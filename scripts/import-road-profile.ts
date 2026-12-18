#!/usr/bin/env -S node --experimental-strip-types
/**
 * Importa el perfil altimétrico de una carretera española por sentido.
 *
 *   node --experimental-strip-types scripts/import-road-profile.ts \
 *     --ref A-6 --ref AP-6 --direction increasing \
 *     --fetch-osm --fetch-idee --out data/exports/roads/a6-creciente
 *
 * Alternativas offline: `--osm respuesta-overpass.json` y `--dem hoja.asc --dem-crs utm30`
 * (repetible, MDT05/MDT25 del CNIG convertido con `gdal_translate -of AAIGrid`) o
 * `--dem cobertura.covjson`.
 *
 * Por defecto escribe en `data/exports/` (ignorado por Git). Los datos de OSM exigen atribución
 * ODbL y los del IGN/CNIG atribución CC BY 4.0 "© Instituto Geográfico Nacional".
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  buildIdeeCoverageUrl,
  buildOverpassQuery,
  buildRoadProfile,
  coverageTiles,
  gridSource,
  mosaicSource,
  OVERPASS_DEFAULT_ENDPOINT,
  IDEE_DEFAULT_COLLECTION,
  parseAsciiGrid,
  parseCoverageJson,
  profileToCsv,
  optimizerPointsToCsv,
  toOptimizerSegments,
  extractRoadWays,
  type ElevationSource,
  type GridCrs,
  type OverpassResponse,
} from "../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    ref: { type: "string", multiple: true },
    direction: { type: "string", default: "increasing" },
    osm: { type: "string" },
    "fetch-osm": { type: "boolean", default: false },
    "overpass-url": { type: "string", default: OVERPASS_DEFAULT_ENDPOINT },
    "save-osm": { type: "string" },
    dem: { type: "string", multiple: true },
    "dem-dir": { type: "string", multiple: true },
    "pk-start": { type: "string" },
    "start-near": { type: "string" },
    "dem-crs": { type: "string", default: "utm30" },
    "fetch-idee": { type: "boolean", default: false },
    "idee-collection": { type: "string", default: IDEE_DEFAULT_COLLECTION },
    "idee-tile-deg": { type: "string", default: "0.02" },
    step: { type: "string", default: "25" },
    smooth: { type: "string", default: "100" },
    "grade-window": { type: "string", default: "200" },
    out: { type: "string" },
    help: { type: "boolean", default: false },
  },
});

function usage(): never {
  console.log("Uso: import-road-profile --ref A-6 [--ref AP-6] --direction increasing|decreasing (--osm f.json | --fetch-osm) (--dem f.asc | --dem-dir dir [--dem-crs utm29|utm30|utm31|geographic] | --fetch-idee) [--step 25] [--smooth 100] [--grade-window 200] [--pk-start km] [--start-near lat,lon] [--out prefijo]");
  process.exit(values.help ? 0 : 64);
}

function parseCrs(value: string): GridCrs {
  if (value === "geographic" || value === "4258" || value === "4326") return { kind: "geographic" };
  const match = /^(?:utm|258|326)?(\d{2})$/i.exec(value);
  if (!match) throw new Error(`CRS no reconocido: ${value}`);
  return { kind: "utm", zone: Number(match[1]) };
}

async function fetchWithRetry(url: string, init?: RequestInit, attempts = 4): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (response.ok) return response;
      if (response.status !== 429 && response.status < 500) throw new Error(`${url} → HTTP ${response.status}`);
      lastError = new Error(`${url} → HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt));
  }
  throw lastError;
}

async function loadOsm(refs: string[]): Promise<OverpassResponse> {
  if (values.osm) return JSON.parse(await readFile(values.osm, "utf8"));
  if (!values["fetch-osm"]) usage();
  const query = buildOverpassQuery({ refs });
  console.error(`Consultando Overpass (${values["overpass-url"]})…`);
  const response = await fetchWithRetry(values["overpass-url"] as string, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "analisis-de-telemetria-road-profile/0.1" },
    body: new URLSearchParams({ data: query }),
  });
  const osm = (await response.json()) as OverpassResponse;
  if (values["save-osm"]) await writeJson(values["save-osm"], osm);
  return osm;
}

async function loadDem(osm: OverpassResponse, refs: string[]): Promise<ElevationSource> {
  const sources: ElevationSource[] = [];
  const paths = [...(values.dem ?? [])];
  for (const dir of values["dem-dir"] ?? []) {
    for (const name of (await readdir(dir)).sort()) if (/\.(asc|covjson|json)$/i.test(name)) paths.push(join(dir, name));
  }
  for (const path of paths) {
    const text = await readFile(path, "utf8");
    const extension = extname(path).toLowerCase();
    const grid = extension === ".asc" ? parseAsciiGrid(text, parseCrs(values["dem-crs"] as string)) : parseCoverageJson(text, parseCrs(values["dem-crs"] as string));
    sources.push(gridSource(path, `MDT local ${path}`, grid));
  }
  if (values["fetch-idee"]) {
    const points = extractRoadWays(osm, { refs }).flatMap((way) => (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : [])));
    const tiles = coverageTiles(points, Number(values["idee-tile-deg"]));
    console.error(`Descargando ${tiles.length} teselas MDT de ${values["idee-collection"]}…`);
    let done = 0;
    const queue = [...tiles];
    const workers = Array.from({ length: 4 }, async () => {
      while (queue.length > 0) {
        const bbox = queue.shift() as [number, number, number, number];
        const url = buildIdeeCoverageUrl({ collection: values["idee-collection"], bbox });
        const response = await fetchWithRetry(url);
        sources.push(gridSource(url, `IGN ${values["idee-collection"]} (CC BY 4.0 scne.es)`, parseCoverageJson(await response.text())));
        done += 1;
        if (done % 20 === 0) console.error(`  ${done}/${tiles.length}`);
      }
    });
    await Promise.all(workers);
  }
  if (sources.length === 0) usage();
  return sources.length === 1 ? sources[0] : mosaicSource(sources, sources.length > 3 ? `mosaic(${sources.length})` : undefined);
}

function parseLatLon(text: string) {
  const [latitude, longitude] = text.split(",").map(Number);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error(`Coordenada no válida: ${text} (use lat,lon)`);
  return { latitude, longitude };
}

async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function main() {
  if (values.help || !values.ref?.length) usage();
  const refs = values.ref as string[];
  const direction = values.direction === "decreasing" ? "decreasing" : "increasing";
  const osm = await loadOsm(refs);
  const elevation = await loadDem(osm, refs);
  const profile = buildRoadProfile({
    osm,
    elevation,
    params: {
      refs,
      direction,
      stepM: Number(values.step),
      smoothingWindowM: Number(values.smooth),
      gradeWindowM: Number(values["grade-window"]),
      fallbackStartPkKm: values["pk-start"] === undefined ? undefined : Number(values["pk-start"]),
      startNear: values["start-near"] ? parseLatLon(values["start-near"]) : undefined,
    },
  });
  const prefix = values.out ?? `data/exports/roads/${refs[0].toLowerCase()}-${direction}`;
  await writeJson(`${prefix}.profile.json`, profile);
  await writeFile(`${prefix}.profile.csv`, profileToCsv(profile));
  // Entrada directa para scripts/optimize-route.ts (un fichero por tramo contiguo con cota).
  const optimizerSegments = toOptimizerSegments(profile);
  for (const [index, segment] of optimizerSegments.entries()) {
    const suffix = optimizerSegments.length === 1 ? "" : `.part${index + 1}-pk${segment.startPkKm.toFixed(1)}`;
    await writeFile(`${prefix}${suffix}.optimizer.csv`, optimizerPointsToCsv(segment.points));
  }
  console.error(
    `${refs.join("/")} ${direction}: ${(profile.lengthM / 1000).toFixed(1)} km, PK ${profile.pkStartKm.toFixed(1)}→${profile.pkEndKm.toFixed(1)}, ` +
      `${profile.samples.length} muestras, MDT ${profile.coverage.elevationPct}% → ${prefix}.profile.{json,csv}`,
  );
  for (const warning of profile.warnings) console.error(`  aviso: ${warning}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
