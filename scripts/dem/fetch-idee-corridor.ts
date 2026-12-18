/**
 * Descarga el MDT del IGN (API-Coverages, CoverageJSON) en teselas a lo largo de una carretera y
 * las guarda en un directorio reutilizable por `--dem-dir` y `build-road-catalog.ts`.
 *
 *   node --experimental-strip-types scripts/dem/fetch-idee-corridor.ts \
 *     --osm data/exports/osm/a6.overpass.json --ref A-6 --ref AP-6 --out-dir data/exports/dem-ign/a6 \
 *     [--cache-dir data/exports/dem-ign/_cache]
 *
 * Licencia: CC BY 4.0 "© Instituto Geográfico Nacional de España". Peticiones secuenciales con
 * concurrencia baja (por defecto 3) y reintentos; las teselas ya descargadas no se repiten.
 */
import { access, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join, resolve as resolvePath } from "node:path";
import { parseArgs } from "node:util";
import { buildIdeeCoverageUrl, coverageTiles, extractRoadWays, IDEE_DEFAULT_COLLECTION, type OverpassResponse } from "../../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    osm: { type: "string" },
    ref: { type: "string", multiple: true },
    "out-dir": { type: "string" },
    collection: { type: "string", default: IDEE_DEFAULT_COLLECTION },
    "tile-deg": { type: "string", default: "0.02" },
    concurrency: { type: "string", default: "3" },
    "cache-dir": { type: "string" },
  },
});
if (!values.osm || !values.ref?.length || !values["out-dir"]) {
  console.error("Uso: fetch-idee-corridor --osm f.json --ref A-6 [--ref AP-6] --out-dir dir [--collection id] [--tile-deg 0.02]");
  process.exit(64);
}

const osm = JSON.parse(await readFile(values.osm, "utf8")) as OverpassResponse;
const points = extractRoadWays(osm, { refs: values.ref }).flatMap((way) => (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : [])));
const tiles = coverageTiles(points, Number(values["tile-deg"]));
await mkdir(values["out-dir"], { recursive: true });
const cacheDir = values["cache-dir"];
if (cacheDir) await mkdir(cacheDir, { recursive: true });
console.error(`${tiles.length} teselas de ${values.collection} para ${values.ref.join("/")}`);

const exists = (path: string) => access(path).then(() => true, () => false);
let done = 0;
let failed = 0;
const queue = [...tiles];
await Promise.all(
  Array.from({ length: Number(values.concurrency) }, async () => {
    while (queue.length > 0) {
      const bbox = queue.shift() as [number, number, number, number];
      const name = `ign_${bbox[1].toFixed(3)}_${bbox[0].toFixed(3)}.covjson`;
      // Con `--cache-dir` las teselas compartidas entre carreteras se descargan una sola vez.
      const path = join(cacheDir ?? (values["out-dir"] as string), name);
      const link = join(values["out-dir"] as string, name);
      if (!(await exists(path))) {
        const url = buildIdeeCoverageUrl({ collection: values.collection, bbox });
        let ok = false;
        for (let attempt = 0; attempt < 4 && !ok; attempt += 1) {
          try {
            const response = await fetch(url);
            if (response.ok) {
              await writeFile(path, await response.text());
              ok = true;
            } else if (response.status < 500 && response.status !== 429) break;
          } catch {
            // reintento
          }
          if (!ok) await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** attempt));
        }
        if (!ok) failed += 1;
      }
      if (cacheDir && (await exists(path)) && !(await exists(link))) await symlink(resolvePath(path), link);
      done += 1;
      if (done % 50 === 0) console.error(`  ${done}/${tiles.length}`);
    }
  }),
);
console.error(`Hecho: ${done - failed} teselas, ${failed} fallidas → ${values["out-dir"]}`);
if (failed > 0) process.exit(2);
