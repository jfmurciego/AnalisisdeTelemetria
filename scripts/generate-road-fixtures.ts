/**
 * Regenera los fixtures sintéticos de la autovía ficticia XS-6 en tests/fixtures/road/.
 *   node --experimental-strip-types scripts/generate-road-fixtures.ts
 */
import { writeFile } from "node:fs/promises";
import { buildRoadProfile, gridSource, parseAsciiGrid, profileToCsv } from "../lib/route/profile/index.ts";
import { buildSyntheticAsciiGrid, buildSyntheticOverpass } from "../tests/helpers/synthetic-road.ts";

const dir = new URL("../tests/fixtures/road/", import.meta.url);
const osm = buildSyntheticOverpass();
const asc = buildSyntheticAsciiGrid();
await writeFile(new URL("xs6.overpass.synthetic.json", dir), `${JSON.stringify(osm)}\n`);
await writeFile(new URL("xs6.dem.synthetic.asc", dir), asc);
const elevation = gridSource("xs6.dem.synthetic.asc", "MDT sintético 50 m (UTM30)", parseAsciiGrid(asc, { kind: "utm", zone: 30 }));
for (const direction of ["increasing", "decreasing"] as const) {
  const profile = buildRoadProfile({ osm, elevation, params: { refs: ["XS-6", "XP-6"], direction } });
  await writeFile(new URL(`xs6.${direction}.profile.synthetic.csv`, dir), profileToCsv(profile));
  console.log(direction, profile.lengthM, profile.pkStartKm, profile.pkEndKm, profile.warnings);
}
