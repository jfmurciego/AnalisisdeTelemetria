/**
 * Descarga la geometría oficial (IGN IGR-RT, colección `roadlink`) de los tramos que llevan los
 * hitos de cada carretera, a partir de los `<id>.geojson` de `fetch-markerposts.ts`. Resultado:
 * `<out-dir>/<id>.links.geojson`, que `tag-roads-from-links.ts` proyecta sobre la red OSM.
 *
 *   NODE_USE_ENV_PROXY=1 node --experimental-strip-types scripts/ign/fetch-road-links.ts \
 *     --pk-dir data/exports/ign-pk-n --out-dir data/exports/ign-links [--only n630]
 *
 * Solo se usan los tramos de los viales con más coincidencias (los secundarios suelen ser
 * carreteras que se cruzan o comparten trazado). Licencia CC BY 4.0 "© Instituto Geográfico Nacional".
 */
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { IGN_FEATURES_ENDPOINT } from "../../lib/route/profile/index.ts";

const { values } = parseArgs({
  options: {
    "pk-dir": { type: "string" },
    "out-dir": { type: "string", default: "data/exports/ign-links" },
    only: { type: "string", multiple: true },
    concurrency: { type: "string", default: "6" },
    force: { type: "boolean", default: false },
  },
});
if (!values["pk-dir"]) {
  console.error("Uso: fetch-road-links --pk-dir dir [--out-dir dir] [--only n630]");
  process.exit(64);
}

interface PkFile {
  vials: Array<{ vialId: string; hits: number }>;
  features: Array<{ properties: { localid_vial?: string; localid_tramo?: string } }>;
}

async function getText(url: string): Promise<string> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return (await response.text()).replace(/([:[,]\s*)NaN\b/g, "$1null");
      if (attempt >= 3 || (response.status < 500 && response.status !== 429)) throw new Error(`${url} → HTTP ${response.status}`);
    } catch (error) {
      if (attempt >= 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** attempt));
  }
}

await mkdir(values["out-dir"] as string, { recursive: true });
const files = (await readdir(values["pk-dir"])).filter((name) => name.endsWith(".geojson") && !name.endsWith(".links.geojson")).sort();
for (const name of files) {
  const id = name.replace(/\.geojson$/, "");
  if (values.only && !values.only.includes(id)) continue;
  const outPath = join(values["out-dir"] as string, `${id}.links.geojson`);
  if (!values.force && (await access(outPath).then(() => true, () => false))) continue;
  const pk = JSON.parse(await readFile(join(values["pk-dir"], name), "utf8")) as PkFile;
  const best = Math.max(0, ...pk.vials.map((vial) => vial.hits));
  // Vial principal y los que tengan al menos la mitad de sus coincidencias (carretera partida en viales).
  const vials = new Set(pk.vials.filter((vial) => vial.hits >= best / 2).map((vial) => vial.vialId));
  const tramos = [...new Set(pk.features.flatMap((feature) => (vials.has(feature.properties.localid_vial ?? "") && feature.properties.localid_tramo ? [feature.properties.localid_tramo] : [])))];
  const features: unknown[] = [];
  const queue = [...tramos];
  let failed = 0;
  await Promise.all(
    Array.from({ length: Number(values.concurrency) }, async () => {
      while (queue.length > 0) {
        const tramo = queue.shift() as string;
        const url = new URL(`${IGN_FEATURES_ENDPOINT}/collections/roadlink/items`);
        url.searchParams.set("f", "json");
        url.searchParams.set("id_tramo", tramo.replace(/\D/g, ""));
        try {
          const page = JSON.parse(await getText(url.toString())) as { features: unknown[] };
          features.push(...page.features);
        } catch {
          failed += 1;
        }
      }
    }),
  );
  await writeFile(outPath, JSON.stringify({ type: "FeatureCollection", vials: [...vials], features }));
  console.error(`${id}: ${vials.size} viales, ${tramos.length} tramos, ${features.length} enlaces${failed ? `, ${failed} fallidos` : ""}`);
}
