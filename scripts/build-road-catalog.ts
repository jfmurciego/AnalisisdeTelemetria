/**
 * Genera perfiles por sentido para el catálogo de autovías a partir de una respuesta tipo
 * Overpass (Overpass real o `scripts/overture/extract_roads.py`) y un directorio de MDT por
 * carretera (`<dem-root>/<id>/*.asc`, p. ej. de `scripts/dem/copernicus_corridor.py`).
 *
 *   node --experimental-strip-types scripts/build-road-catalog.ts \
 *     --osm data/exports/overture/es-motorways.overpass.json --dem-root data/exports/dem \
 *     --out data/exports/roads [--catalog radial|main|all] [--only a6] [--fallback-dem-root data/exports/dem-glo30]
 *
 * El sentido decreciente arranca cerca del final del creciente y hereda su longitud como PK
 * inicial, para que ambos compartan escala kilométrica (provisional si no hay hitos).
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  buildRoadProfile,
  gridSource,
  mosaicSource,
  optimizerPointsToCsv,
  parseAsciiGrid,
  parseCoverageJson,
  profileToCsv,
  SPANISH_MAIN_MOTORWAYS,
  SPANISH_RADIAL_MOTORWAYS,
  toOptimizerSegments,
  type ElevationSource,
  type OverpassResponse,
  type RoadProfile,
} from "../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    osm: { type: "string" },
    "dem-root": { type: "string" },
    "dem-crs": { type: "string", default: "geographic" },
    "dem-label": { type: "string", default: "Copernicus DEM GLO-30 (ESA/AWS), DSM 1\"" },
    "fallback-dem-root": { type: "string" },
    "fallback-dem-label": { type: "string", default: "Copernicus DEM GLO-30 (ESA/AWS), DSM 1\"" },
    out: { type: "string", default: "data/exports/roads" },
    only: { type: "string", multiple: true },
    catalog: { type: "string", default: "radial" },
    step: { type: "string", default: "25" },
  },
});
if (!values.osm || !values["dem-root"]) {
  console.error("Uso: build-road-catalog --osm f.json --dem-root dir [--out dir] [--only a6]");
  process.exit(64);
}

async function loadDem(dir: string, label = values["dem-label"] as string): Promise<ElevationSource> {
  const crs = values["dem-crs"] === "geographic" ? ({ kind: "geographic" } as const) : ({ kind: "utm", zone: Number(values["dem-crs"]?.replace(/\D/g, "")) } as const);
  const files = (await readdir(dir)).filter((name) => /\.(asc|covjson)$/.test(name)).sort();
  if (files.length === 0) throw new Error(`Sin teselas .asc/.covjson en ${dir}`);
  const sources = await Promise.all(
    files.map(async (name) => {
      const text = await readFile(join(dir, name), "utf8");
      return gridSource(name, label, name.endsWith(".asc") ? parseAsciiGrid(text, crs) : parseCoverageJson(text, crs));
    }),
  );
  return mosaicSource(sources, `${label} (${files.length} teselas)`);
}

function summary(profile: RoadProfile) {
  const elevations = profile.samples.flatMap((sample) => (sample.elevationM === undefined ? [] : [sample.elevationM]));
  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < elevations.length; i += 1) {
    const delta = elevations[i] - elevations[i - 1];
    if (delta > 0) ascent += delta;
    else descent -= delta;
  }
  const grades = profile.samples.flatMap((sample) => (sample.gradePct === undefined ? [] : [Math.abs(sample.gradePct)])).sort((a, b) => a - b);
  const quantile = (q: number) => grades[Math.min(grades.length - 1, Math.floor(q * grades.length))];
  return {
    direction: profile.params.direction,
    lengthKm: Math.round(profile.lengthM / 100) / 10,
    pkStartKm: profile.pkStartKm,
    pkEndKm: profile.pkEndKm,
    startElevationM: elevations[0],
    endElevationM: elevations[elevations.length - 1],
    minElevationM: Math.min(...elevations),
    maxElevationM: Math.max(...elevations),
    ascentM: Math.round(ascent),
    descentM: Math.round(descent),
    gradeAbsPct: { p50: quantile(0.5), p95: quantile(0.95), p99: quantile(0.99) },
    elevationCoveragePct: profile.coverage.elevationPct,
    structures: profile.coverage.structures.length,
    gradeRepairs: profile.coverage.gradeRepairs.length,
    warnings: profile.warnings,
  };
}

const osm = JSON.parse(await readFile(values.osm, "utf8")) as OverpassResponse;
await mkdir(values.out as string, { recursive: true });
const report: Record<string, unknown> = {};
const catalog =
  values.catalog === "main" ? SPANISH_MAIN_MOTORWAYS : values.catalog === "all" ? [...SPANISH_RADIAL_MOTORWAYS, ...SPANISH_MAIN_MOTORWAYS] : SPANISH_RADIAL_MOTORWAYS;
const summaryPath = join(values.out as string, "catalog-summary.json");
const previous = await readFile(summaryPath, "utf8").then((text) => JSON.parse(text).roads as Record<string, unknown>, () => ({}));
Object.assign(report, previous);
for (const road of catalog) {
  if (values.only && !values.only.includes(road.id)) continue;
  const primary = await loadDem(join(values["dem-root"] as string, road.id));
  // Respaldo explícito: solo se consulta donde el MDT principal no tiene dato (costuras, conectores).
  const elevation = values["fallback-dem-root"]
    ? mosaicSource([primary, await loadDem(join(values["fallback-dem-root"], road.id), values["fallback-dem-label"] as string)], `${primary.id} + respaldo`)
    : primary;
  const base = { refs: road.refs, stepM: Number(values.step), ...(road.maxConnectorM ? { maxConnectorM: road.maxConnectorM } : {}) };
  let increasing: RoadProfile;
  try {
    increasing = buildRoadProfile({ osm, elevation, params: { ...base, direction: "increasing", startNear: road.origin, fallbackStartPkKm: road.originPkKm ?? 0 } });
  } catch (error) {
    console.error(`${road.label}: omitida (${error instanceof Error ? error.message : error})`);
    continue;
  }
  const end = increasing.samples[increasing.samples.length - 1];
  const decreasing = buildRoadProfile({
    osm,
    elevation,
    params: { ...base, direction: "decreasing", startNear: end, fallbackStartPkKm: increasing.pkEndKm },
  });
  for (const profile of [increasing, decreasing]) {
    const prefix = join(values.out as string, `${road.id}-${profile.params.direction}`);
    await writeFile(`${prefix}.profile.json`, `${JSON.stringify(profile)}\n`);
    await writeFile(`${prefix}.profile.csv`, profileToCsv(profile));
    const segments = toOptimizerSegments(profile);
    for (const [index, segment] of segments.entries()) {
      const suffix = segments.length === 1 ? "" : `.part${index + 1}-pk${segment.startPkKm.toFixed(1)}`;
      await writeFile(`${prefix}${suffix}.optimizer.csv`, optimizerPointsToCsv(segment.points));
    }
  }
  report[road.id] = { label: road.label, refs: road.refs, increasing: summary(increasing), decreasing: summary(decreasing) };
  const s = report[road.id] as { increasing: ReturnType<typeof summary>; decreasing: ReturnType<typeof summary> };
  console.error(`${road.label}: ${s.increasing.lengthKm} km / ${s.decreasing.lengthKm} km, cota ${s.increasing.minElevationM}–${s.increasing.maxElevationM} m`);
}
await writeFile(summaryPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), roads: report }, null, 2)}\n`);
