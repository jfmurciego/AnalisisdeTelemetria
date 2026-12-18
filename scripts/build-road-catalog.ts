/**
 * Genera perfiles por sentido para el catálogo de autovías a partir de una respuesta tipo
 * Overpass (Overpass real o `scripts/overture/extract_roads.py`) y un directorio de MDT por
 * carretera (`<dem-root>/<id>/*.asc`, p. ej. de `scripts/dem/copernicus_corridor.py`).
 *
 *   node --experimental-strip-types scripts/build-road-catalog.ts \
 *     --osm data/exports/overture/es-motorways.overpass.json --dem-root data/exports/dem \
 *     --out data/exports/roads [--catalog radial|main|other|national|all] [--only a6] [--fallback-dem-root data/exports/dem-glo30]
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
  ignMarkerPostsToMilestones,
  type Milestone,
  profileToCsv,
  roadCatalog,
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
    "pk-root": { type: "string" },
    step: { type: "string", default: "25" },
    "max-pk-extrapolation": { type: "string" },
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

async function writeProfile(prefix: string, profile: RoadProfile) {
  await writeFile(`${prefix}.profile.json`, `${JSON.stringify(profile)}\n`);
  await writeFile(`${prefix}.profile.csv`, profileToCsv(profile));
  const segments = toOptimizerSegments(profile);
  for (const [index, segment] of segments.entries()) {
    const suffix = segments.length === 1 ? "" : `.part${index + 1}-pk${segment.startPkKm.toFixed(1)}`;
    await writeFile(`${prefix}${suffix}.optimizer.csv`, optimizerPointsToCsv(segment.points));
  }
}

const osm = JSON.parse(await readFile(values.osm, "utf8")) as OverpassResponse;
await mkdir(values.out as string, { recursive: true });
const report: Record<string, unknown> = {};
const catalog = roadCatalog(values.catalog as string);
const summaryPath = join(values.out as string, "catalog-summary.json");
const previous = await readFile(summaryPath, "utf8").then((text) => JSON.parse(text).roads as Record<string, unknown>, () => ({}));
Object.assign(report, previous);
for (const road of catalog) {
  if (values.only && !values.only.includes(road.id)) continue;
  const primary = await loadDem(join(values["dem-root"] as string, road.id));
  // Respaldo explícito: solo se consulta donde el MDT principal no tiene dato (costuras, conectores).
  const fallback = values["fallback-dem-root"]
    ? await loadDem(join(values["fallback-dem-root"], road.id), values["fallback-dem-label"] as string).catch(() => undefined)
    : undefined;
  const elevation = fallback ? mosaicSource([primary, fallback], `${primary.id} + respaldo`) : primary;
  let milestones: Milestone[] = [];
  if (values["pk-root"]) {
    const path = join(values["pk-root"], `${road.id}.geojson`);
    milestones = await readFile(path, "utf8").then((text) => ignMarkerPostsToMilestones(JSON.parse(text)), () => []);
    if (milestones.length === 0) console.error(`${road.label}: sin PK oficiales en ${path}`);
  }
  const base = {
    refs: road.refs,
    stepM: Number(values.step),
    ...(road.maxConnectorM ? { maxConnectorM: road.maxConnectorM } : {}),
    ...(values["max-pk-extrapolation"] ? { maxPkExtrapolationKm: Number(values["max-pk-extrapolation"]) } : {}),
  };
  let increasing: RoadProfile;
  try {
    increasing = buildRoadProfile({ osm, elevation, milestones, params: { ...base, direction: "increasing", startNear: road.origin, fallbackStartPkKm: road.originPkKm ?? 0 } });
  } catch (error) {
    console.error(`${road.label}: omitida (${error instanceof Error ? error.message : error})`);
    continue;
  }
  const end = increasing.samples[increasing.samples.length - 1];
  const decreasing = buildRoadProfile({
    osm,
    elevation,
    milestones,
    // Con PK oficiales el sentido lo deciden los hitos; el punto de arranque solo sirve sin ellos.
    params: { ...base, direction: "decreasing", startNear: milestones.length > 0 ? undefined : end, fallbackStartPkKm: increasing.pkEndKm },
  });
  for (const profile of [increasing, decreasing]) await writeProfile(join(values.out as string, `${road.id}-${profile.params.direction}`), profile);
  const sections: Array<ReturnType<typeof summary> & { file: string }> = [];
  if (road.sections) {
    for (const direction of ["increasing", "decreasing"] as const) {
      const covered: Array<[number, number]> = [direction === "increasing" ? [increasing.pkStartKm, increasing.pkEndKm] : [decreasing.pkEndKm, decreasing.pkStartKm]];
      for (let rank = 1; rank < 30; rank += 1) {
        let section: RoadProfile;
        try {
          section = buildRoadProfile({ osm, elevation, milestones, params: { ...base, direction, chainRank: rank } });
        } catch {
          break;
        }
        if (section.lengthM < 10_000 || section.sources.pk.method !== "osm-milestones") continue;
        const range: [number, number] = [Math.min(section.pkStartKm, section.pkEndKm), Math.max(section.pkStartKm, section.pkEndKm)];
        const overlap = covered.some(([a, b]) => Math.min(b, range[1]) - Math.max(a, range[0]) > 0.3 * (range[1] - range[0]));
        if (overlap) continue;
        covered.push(range);
        const file = `${road.id}-${direction}-pk${Math.round(range[0])}-${Math.round(range[1])}`;
        await writeProfile(join(values.out as string, file), section);
        sections.push({ ...summary(section), file });
      }
    }
  }
  report[road.id] = { label: road.label, refs: road.refs, increasing: summary(increasing), decreasing: summary(decreasing), ...(sections.length ? { sections } : {}) };
  const s = report[road.id] as { increasing: ReturnType<typeof summary>; decreasing: ReturnType<typeof summary> };
  console.error(`${road.label}: ${s.increasing.lengthKm} km / ${s.decreasing.lengthKm} km, cota ${s.increasing.minElevationM}–${s.increasing.maxElevationM} m`);
}
await writeFile(summaryPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), roads: report }, null, 2)}\n`);
