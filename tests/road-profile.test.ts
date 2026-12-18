import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  assembleChains,
  buildIdeeCoverageUrl,
  buildOverpassQuery,
  buildRoadProfile,
  calibratePk,
  coverageTiles,
  correctStructures,
  distanceAtPk,
  extractMilestones,
  extractRoadWays,
  fromUtm,
  functionSource,
  gridSource,
  haversineM,
  measurePolyline,
  movingAverageByDistance,
  ignMarkerPostsToMilestones,
  buildMarkerPostUrl,
  repairImplausibleGrades,
  connectChains,
  parseAsciiGrid,
  parseCoverageJson,
  parseKilometerTag,
  parseMaxspeedKph,
  pkAtDistance,
  profileToCsv,
  optimizerPointsToCsv,
  toOptimizerSegments,
  resampleByDistance,
  sampleGrid,
  toRoutePointSegments,
  toUtm,
  type OverpassResponse,
  pointToSegmentM,
  reverseChain,
  roadCatalog,
  tagWaysAlongReference,
} from "../lib/route/profile/index.ts";
import { BRIDGE_X, E0, N0, TUNNEL_X, buildSyntheticAsciiGrid, buildSyntheticOverpass, terrain } from "./helpers/synthetic-road.ts";

const fixture = (name: string) => new URL(`./fixtures/road/${name}`, import.meta.url);
const refs = ["XS-6", "XP-6"];

async function loadFixtures() {
  const osm = JSON.parse(await readFile(fixture("xs6.overpass.synthetic.json"), "utf8")) as OverpassResponse;
  const grid = parseAsciiGrid(await readFile(fixture("xs6.dem.synthetic.asc"), "utf8"), { kind: "utm", zone: 30 });
  return { osm, grid, elevation: gridSource("xs6.dem.synthetic.asc", "MDT sintético 50 m (UTM30)", grid) };
}

function terrainAt(latitude: number, longitude: number): number {
  const utm = toUtm({ latitude, longitude }, 30);
  return terrain(utm.easting - E0, utm.northing - N0);
}

test("committed road fixtures match the generator", async () => {
  assert.deepEqual(JSON.parse(await readFile(fixture("xs6.overpass.synthetic.json"), "utf8")), JSON.parse(JSON.stringify(buildSyntheticOverpass())));
  assert.equal(await readFile(fixture("xs6.dem.synthetic.asc"), "utf8"), buildSyntheticAsciiGrid());
});

test("UTM projection matches reference values and round-trips", () => {
  // Meridiano central del huso 30 a 40°N: N = k0 · arco de meridiano WGS84 (4 429 529,0 m) = 4 427 757,22 m.
  const onMeridian = toUtm({ latitude: 40, longitude: -3 });
  assert.equal(onMeridian.zone, 30);
  assert.ok(Math.abs(onMeridian.easting - 500_000) < 0.001);
  assert.ok(Math.abs(onMeridian.northing - 4_427_757.22) < 0.05);
  for (const point of [{ latitude: 43.36, longitude: -8.4 }, { latitude: 40.42, longitude: -3.7 }, { latitude: 36.7, longitude: -2.1 }]) {
    const back = fromUtm(toUtm(point));
    assert.ok(haversineM(point, back) < 0.01);
  }
  assert.ok(Math.abs(haversineM({ latitude: 40, longitude: -4 }, { latitude: 41, longitude: -4 }) - 111_195) < 5);
});

test("resampling keeps a fixed step and always includes the end", () => {
  const measured = measurePolyline([
    { latitude: 40, longitude: -4 },
    { latitude: 40.001, longitude: -4 },
    { latitude: 40.002, longitude: -4 },
  ]);
  const points = resampleByDistance(measured, 50);
  assert.equal(points[0].distanceM, 0);
  assert.equal(points[1].distanceM, 50);
  assert.equal(points[points.length - 1].distanceM, measured[2].distanceM);
  assert.ok(points.every((point, index) => index === 0 || point.distanceM > points[index - 1].distanceM));
});

test("OSM tag parsers handle Spanish kilometre and speed formats", () => {
  assert.equal(parseKilometerTag("123"), 123);
  assert.equal(parseKilometerTag("123,5"), 123.5);
  assert.equal(parseKilometerTag("123+500"), 123.5);
  assert.equal(parseKilometerTag("123+5"), 123.5);
  assert.equal(parseKilometerTag("12 km"), 12);
  assert.equal(parseKilometerTag("PK-12"), undefined);
  assert.equal(parseMaxspeedKph("120"), 120);
  assert.equal(parseMaxspeedKph("ES:motorway"), undefined);
  assert.ok(Math.abs((parseMaxspeedKph("70 mph") as number) - 112.65) < 0.01);
});

test("road filter keeps exact refs on main carriageways only", async () => {
  const { osm } = await loadFixtures();
  const ids = extractRoadWays(osm, { refs }).map((way) => way.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [11, 12, 13, 14, 15, 21, 22, 23, 24, 25]);
  assert.deepEqual(extractRoadWays(osm, { refs: ["XS-6"] }).length, 10);
  const milestones = extractMilestones(osm, refs);
  assert.ok(milestones.every((milestone) => milestone.nodeId !== 59_002), "milestone with foreign ref must be dropped");
  assert.ok(milestones.some((milestone) => milestone.pkKm === 104));
});

test("chains are assembled per carriageway, honouring oneway=-1", async () => {
  const { osm } = await loadFixtures();
  const chains = assembleChains(extractRoadWays(osm, { refs }));
  assert.equal(chains.length, 2);
  assert.deepEqual(chains.map((chain) => chain.wayIds).sort(), [[11, 12, 13, 14, 15], [21, 22, 23, 24, 25]]);
  assert.ok(chains.every((chain) => chain.lengthM > 12_000 && chain.lengthM < 12_300));
});

test("chains bridge small gaps between ways without shared nodes", () => {
  const way = (id: number, nodes: number[], coords: Array<[number, number]>) => ({
    type: "way" as const,
    id,
    nodes,
    geometry: coords.map(([lat, lon]) => ({ lat, lon })),
    tags: { highway: "motorway", ref: "A-6" },
  });
  const chains = assembleChains([way(1, [1, 2], [[40, -4], [40, -3.99]]), way(2, [3, 4], [[40.0001, -3.99], [40, -3.98]])]);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].bridgedGapsM.length, 1);
  assert.ok(chains[0].bridgedGapsM[0] > 5 && chains[0].bridgedGapsM[0] < 30);
});

test("PK calibration rejects impossible milestones and interpolates between anchors", async () => {
  const { osm } = await loadFixtures();
  const chain = assembleChains(extractRoadWays(osm, { refs })).find((candidate) => candidate.wayIds[0] === 11);
  assert.ok(chain);
  const measured = measurePolyline(chain.vertices);
  const calibration = calibratePk(measured, extractMilestones(osm, refs));
  assert.equal(calibration.method, "osm-milestones");
  assert.equal(calibration.trend, "increasing");
  assert.equal(calibration.anchors.length, 13);
  assert.ok(calibration.rejected.some((anchor) => anchor.nodeId === 59_001 && anchor.reason === "incoherent"));
  assert.ok(calibration.anchors.every((anchor) => anchor.offsetM < 20), "the nearest duplicate milestone wins");
  assert.ok(Math.abs(pkAtDistance(calibration, 0).pkKm - 100) < 0.02);
  const mid = pkAtDistance(calibration, 5_500);
  assert.equal(mid.extrapolated, false);
  assert.ok(Math.abs(mid.pkKm - 105.5) < 0.05);
  const d = distanceAtPk(calibration, 107.25, measured[measured.length - 1].distanceM) as number;
  assert.ok(Math.abs(pkAtDistance(calibration, d).pkKm - 107.25) < 1e-6);
});

test("PK falls back to distance with an explicit method when there are no milestones", () => {
  const measured = measurePolyline([{ latitude: 40, longitude: -4 }, { latitude: 40.01, longitude: -4 }]);
  const calibration = calibratePk(measured, [], { fallbackStartPkKm: 30 });
  assert.equal(calibration.method, "distance-offset");
  assert.ok(Math.abs(pkAtDistance(calibration, 1_000).pkKm - 31) < 1e-9);
  assert.equal(pkAtDistance(calibration, 1_000).extrapolated, true);
});

test("ASCII grid sampling is bilinear and NODATA stays missing", () => {
  const grid = parseAsciiGrid("ncols 3\nnrows 2\nxllcorner 0\nyllcorner 0\ncellsize 10\nNODATA_value -9999\n10 20 -9999\n30 40 50\n", { kind: "geographic" });
  // Centros: fila norte y=15 (10,20,ND), fila sur y=5 (30,40,50); x=5,15,25.
  const at = (x: number, y: number) => sampleGrid(grid, { latitude: y, longitude: x });
  assert.equal(at(5, 15), 10);
  assert.equal(at(10, 10), 25);
  assert.equal(at(20, 10), undefined);
  assert.equal(at(100, 10), undefined);
  assert.throws(() => parseAsciiGrid("ncols 2\nnrows 2\nxllcorner 0\nyllcorner 0\ncellsize 1\n1 2 3\n", { kind: "geographic" }), /truncado/);
});

test("CoverageJSON grids honour axis order, CRS and null values", () => {
  const grid = parseCoverageJson({
    type: "Coverage",
    domain: {
      axes: { x: { start: -4, stop: -3.98, num: 3 }, y: { start: 40.01, stop: 40, num: 2 } },
      referencing: [{ coordinates: ["x", "y"], system: { id: "http://www.opengis.net/def/crs/EPSG/0/4258" } }],
    },
    ranges: { elevation: { axisNames: ["y", "x"], shape: [2, 3], values: [100, 110, null, 200, 210, 220] } },
  });
  assert.equal(grid.crs.kind, "geographic");
  assert.equal(sampleGrid(grid, { latitude: 40.01, longitude: -4 }), 100);
  assert.ok(Math.abs((sampleGrid(grid, { latitude: 40, longitude: -3.99 }) as number) - 210) < 1e-9);
  assert.ok(Math.abs((sampleGrid(grid, { latitude: 40.005, longitude: -3.995 }) as number) - 155) < 1e-9);
  assert.equal(sampleGrid(grid, { latitude: 40.005, longitude: -3.985 }), undefined);
  const utm = parseCoverageJson({
    domain: { axes: { x: { start: 0, stop: 10, num: 2 }, y: { start: 0, stop: 10, num: 2 } }, referencing: [{ coordinates: ["x", "y"], system: { id: "EPSG:25829" } }] },
    ranges: { h: { values: [1, 2, 3, 4] } },
  });
  assert.deepEqual(utm.crs, { kind: "utm", zone: 29 });
});

test("smoothing never fills gaps and structures are corrected explicitly", () => {
  const series = [0, 10, 20, 30, 40, 50].map((distanceM, index) => ({ distanceM, elevationM: index === 3 ? undefined : distanceM }));
  const smoothed = movingAverageByDistance(series, 20);
  assert.equal(smoothed[3], undefined);
  assert.equal(smoothed[1], 10);
  const points = [0, 25, 50, 75, 100, 125].map((distanceM) => ({ distanceM, elevationM: distanceM === 50 || distanceM === 75 ? 0 : 100 }));
  const corrected = correctStructures(points.map((point, index) => ({ ...point, structure: index === 2 || index === 3 ? ("bridge" as const) : undefined })), 20);
  assert.deepEqual(corrected.elevations, [100, 100, 100, 100, 100, 100]);
  assert.equal(corrected.spans[0].resolved, true);
  const open = correctStructures([{ distanceM: 0, elevationM: 5, structure: "tunnel" as const }, { distanceM: 25, elevationM: 6 }], 20);
  assert.equal(open.spans[0].resolved, false);
  assert.equal(open.elevations[0], 5);
});

test("increasing profile follows the synthetic terrain and bridges/tunnels", async () => {
  const { osm, elevation } = await loadFixtures();
  const profile = buildRoadProfile({ osm, elevation, params: { refs, direction: "increasing" } });
  assert.equal(profile.version, "road-profile-v0.1.0");
  assert.equal(profile.provenance, "external");
  assert.deepEqual(profile.sources.geometry.wayIds, [11, 12, 13, 14, 15]);
  assert.equal(profile.sources.pk.method, "osm-milestones");
  assert.ok(Math.abs(profile.pkStartKm - 100) < 0.02);
  assert.ok(profile.pkEndKm > 112 && profile.pkEndKm < 112.3);
  assert.equal(profile.coverage.elevationPct, 100);
  assert.deepEqual(profile.warnings, []);
  assert.deepEqual(profile.coverage.structures.map((span) => [span.kind, span.resolved]), [["bridge", true], ["tunnel", true]]);

  for (const sample of profile.samples) {
    assert.ok(sample.elevationRawM !== undefined);
    // El MDT de 50 m reproduce el terreno analítico con error submétrico.
    assert.ok(Math.abs(sample.elevationRawM - terrainAt(sample.latitude, sample.longitude)) < 0.6, `raw at ${sample.distanceM}`);
  }

  const bridge = profile.samples.filter((sample) => sample.structure === "bridge");
  const tunnel = profile.samples.filter((sample) => sample.structure === "tunnel");
  assert.ok(bridge.length > 25 && tunnel.length > 35);
  assert.ok(bridge.every((sample) => sample.flags.includes("ELEVATION_STRUCTURE_INTERPOLATED")));
  // El valle bajo el viaducto (−40 m) no aparece en la rasante; la loma sobre el túnel (+70 m) tampoco.
  const valleyFloor = Math.min(...bridge.map((sample) => sample.elevationRawM as number));
  const deckAtValley = Math.min(...bridge.map((sample) => sample.elevationM as number));
  assert.ok(deckAtValley - valleyFloor > 25);
  const ridgeTop = Math.max(...tunnel.map((sample) => sample.elevationRawM as number));
  const tunnelGrade = Math.max(...tunnel.map((sample) => sample.elevationM as number));
  assert.ok(ridgeTop - tunnelGrade > 40);
  assert.ok(profile.samples.every((sample) => sample.gradePct !== undefined && Math.abs(sample.gradePct) < 8));
  assert.ok(tunnel.every((sample) => sample.maxspeedKph === 100));
  assert.ok(profile.samples.filter((sample) => !sample.structure).every((sample) => sample.maxspeedKph === 120));
});

test("decreasing profile is the opposite carriageway with decreasing PK", async () => {
  const { osm, elevation } = await loadFixtures();
  const profile = buildRoadProfile({ osm, elevation, params: { refs, direction: "decreasing" } });
  assert.deepEqual(profile.sources.geometry.wayIds, [21, 22, 23, 24, 25]);
  assert.ok(profile.pkStartKm > 112 && profile.pkEndKm < 100.05);
  assert.ok(profile.samples.every((sample, index) => index === 0 || sample.pkKm < profile.samples[index - 1].pkKm));
  const increasing = buildRoadProfile({ osm, elevation, params: { refs, direction: "increasing" } });
  // Misma cota en el mismo PK salvo la pendiente transversal (±0,6 m) y el suavizado.
  const pk = 106.5;
  const near = (samples: typeof profile.samples) => samples.reduce((best, sample) => (Math.abs(sample.pkKm - pk) < Math.abs(best.pkKm - pk) ? sample : best));
  assert.ok(Math.abs((near(profile.samples).elevationM as number) - (near(increasing.samples).elevationM as number)) < 2);
});

test("missing DEM splits RoutePoint segments instead of interpolating", async () => {
  const { osm, grid } = await loadFixtures();
  const holed = functionSource("holed", "MDT con hueco", (point) => {
    const x = toUtm(point, 30).easting - E0;
    return x > 9_000 && x < 9_500 ? undefined : sampleGrid(grid, point);
  });
  const profile = buildRoadProfile({ osm, elevation: holed, params: { refs, direction: "increasing" } });
  assert.ok(profile.coverage.elevationPct < 100);
  assert.ok(profile.warnings.some((warning) => warning.includes("Cobertura de elevación")));
  const missing = profile.samples.filter((sample) => sample.flags.includes("ELEVATION_MISSING"));
  assert.ok(missing.length >= 18 && missing.every((sample) => sample.elevationM === undefined && sample.gradePct === undefined));
  const segments = toRoutePointSegments(profile.samples);
  assert.equal(segments.length, 2);
  assert.ok(segments.every((segment) => segment.every((point) => Number.isFinite(point.elevationM) && point.gradePct !== undefined)));
  const missingRows = profileToCsv(profile).split("\n").filter((line) => line.includes("ELEVATION_MISSING"));
  assert.equal(missingRows.length, missing.length);
  assert.ok(missingRows.every((line) => line.split(";")[4] === "" && line.split(";")[5] === "" && line.split(";")[6] === ""));
});

test("CSV export declares version, sources and leaves absent cells empty", async () => {
  const { osm, elevation } = await loadFixtures();
  const csv = profileToCsv(buildRoadProfile({ osm, elevation, params: { refs, direction: "increasing" } }));
  const [meta, header, first] = csv.split("\n");
  assert.match(meta, /road-profile-v0\.1\.0/);
  assert.match(meta, /ODbL/);
  assert.equal(header, "distance_m;pk_km;latitude;longitude;elevation_m;elevation_raw_m;grade_pct;structure;maxspeed_kph;lanes;flags");
  assert.equal(first.split(";").length, 11);
  const committed = await readFile(fixture("xs6.increasing.profile.synthetic.csv"), "utf8");
  assert.equal(csv, committed);
});

test("source request builders produce Overpass and OGC API Coverages requests", () => {
  const query = buildOverpassQuery({ refs: ["A-6", "AP-6"] });
  assert.match(query, /\[out:json\]/);
  assert.match(query, /area\["ISO3166-1"="ES"\]/);
  assert.match(query, /\(A-6\|AP-6\)/);
  assert.match(query, /highway"="milestone"/);
  assert.match(query, /out body geom;/);
  assert.match(buildOverpassQuery({ refs: ["N-VI"], bbox: [40, -4, 41, -3] }), /\(40,-4,41,-3\)/);
  assert.equal(
    buildIdeeCoverageUrl({ bbox: [-4, 40, -3.98, 40.02], padDeg: 0 }),
    "https://api-coverages.idee.es/collections/EL.ElevationGridCoverage_4258_25_PB/coverage?subset=Long(-4.000000:-3.980000),Lat(40.000000:40.020000)&f=json",
  );
  assert.match(buildIdeeCoverageUrl({ bbox: [-4, 40, -3.98, 40.02] }), /Long\(-4\.000500:-3\.979500\),Lat\(39\.999500:40\.020500\)/);
  const tiles = coverageTiles([{ latitude: 40.005, longitude: -3.995 }, { latitude: 40.035, longitude: -3.965 }]);
  assert.ok(tiles.length >= 2 && tiles.length <= 8);
  assert.ok(tiles.every(([w, s, e, n]) => e > w && n > s));
});

test("terrain helper agrees with bridge and tunnel placement", () => {
  // Sanidad del escenario: el valle y la loma caen dentro de sus estructuras.
  assert.ok(terrain(3_300, 0) < terrain(BRIDGE_X[0], 0) - 20);
  assert.ok(terrain(7_400, 0) > terrain(TUNNEL_X[0], 0) + 20);
});

test("optimizer adapter emits distance_m;elevation_m;speed_limit_kph per contiguous segment", async () => {
  const { osm, elevation, grid } = await loadFixtures();
  const profile = buildRoadProfile({ osm, elevation, params: { refs, direction: "increasing" } });
  const [segment, ...rest] = toOptimizerSegments(profile);
  assert.equal(rest.length, 0);
  assert.equal(segment.points[0].distanceM, 0);
  assert.equal(segment.points.length, profile.samples.length);
  const csv = optimizerPointsToCsv(segment.points);
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], "distance_m;elevation_m;speed_limit_kph");
  assert.match(lines[1], /^0;700\.7;120$/);
  assert.equal(csv, await readFile(fixture("xs6.increasing.optimizer.synthetic.csv"), "utf8"));
  const holed = functionSource("holed", "MDT con hueco", (point) => {
    const x = toUtm(point, 30).easting - E0;
    return x > 9_000 && x < 9_500 ? undefined : sampleGrid(grid, point);
  });
  const parts = toOptimizerSegments(buildRoadProfile({ osm, elevation: holed, params: { refs, direction: "increasing" } }));
  assert.equal(parts.length, 2);
  assert.equal(parts[1].points[0].distanceM, 0);
  assert.ok(parts[1].startPkKm > 109);
});

test("implausible grades (unmapped viaduct) are repaired explicitly, plausible ones untouched", () => {
  // Rampa del 3 % con un "valle" de 40 m (viaducto sin etiquetar) entre 1 000 y 1 200 m.
  const points = Array.from({ length: 121 }, (_, i) => {
    const distanceM = i * 25;
    const valley = distanceM > 1_000 && distanceM < 1_200 ? -40 : 0;
    return { distanceM, elevationM: 500 + 0.03 * distanceM + valley };
  });
  const result = repairImplausibleGrades(points, { maxGradePct: 8 });
  assert.equal(result.spans.length, 1);
  assert.equal(result.spans[0].resolved, true);
  for (let i = 0; i < points.length; i += 1) assert.ok(Math.abs((result.elevations[i] as number) - (500 + 0.03 * points[i].distanceM)) < 1e-6);
  const untouched = repairImplausibleGrades(points.map((p) => ({ distanceM: p.distanceM, elevationM: 500 + 0.06 * p.distanceM })), { maxGradePct: 8 });
  assert.equal(untouched.spans.length, 0);
});

test("chains separated by an unreferenced merge are connected through the road network", () => {
  const way = (id: number, nodes: number[], coords: Array<[number, number]>, ref?: string) => ({
    type: "way" as const,
    id,
    nodes,
    geometry: coords.map(([lat, lon]) => ({ lat, lon })),
    tags: { highway: "motorway", ...(ref ? { ref } : {}) },
  });
  const a = way(1, [1, 2], [[40, -4], [40, -3.99]], "A-6");
  const gap = way(2, [2, 3], [[40, -3.99], [40, -3.98]]);
  const b = way(3, [3, 4], [[40, -3.98], [40, -3.97]], "A-6");
  const chains = assembleChains([a, b]);
  assert.equal(chains.length, 2);
  const connected = connectChains(chains, [a, gap, b]);
  assert.equal(connected.length, 1);
  assert.deepEqual(connected[0].wayIds, [1, 2, 3]);
  assert.equal(connected[0].connectors.length, 1);
  assert.ok(Math.abs(connected[0].connectors[0].lengthM - 853) < 5);
  assert.ok(Math.abs(connected[0].lengthM - 3 * 853) < 15);
});

test("IGN IGR-RT marker posts become carriageway-aware milestones; railway posts are dropped", () => {
  const post = (vial: string, numero: number | null, sentido: string, lon: number, lat: number) => ({
    type: "Feature" as const,
    properties: { localid_vial: vial, numero, sentidopk: `https://inspire.ec.europa.eu/codelist/LinkDirectionValue/${sentido}`, id_pk: numero ?? 0 },
    geometry: { type: "Point" as const, coordinates: [lon, lat, 700] },
  });
  const milestones = ignMarkerPostsToMilestones({
    type: "FeatureCollection",
    features: [
      post("VIAL_LI600000000081", 26, "inDirection", -3.8996, 40.5559),
      post("VIAL_LI600000000081", 26, "inOppositeDirection", -3.8998, 40.5558),
      post("VIAL_LI613000000156", 21, "bothDirections", -3.9189, 40.598),
      post("FFCC_LI11000000002", 24, "bothDirections", -3.897, 40.5523),
      post("VIAL_LI600000000081", null, "inDirection", -3.9, 40.56),
    ],
  });
  assert.deepEqual(milestones.map((m) => [m.pkKm, m.carriageway]), [[26, "forward"], [26, "backward"], [21, "both"]]);
  assert.ok(milestones.every((m) => m.source === "ign-igr-rt"));
  assert.equal(
    buildMarkerPostUrl({ vialId: "VIAL_LI600000000081", offset: 1000 }),
    "https://api-features.idee.es/collections/markerpost/items?f=json&limit=1000&offset=1000&localid_vial=VIAL_LI600000000081",
  );
});

test("official milestones for the opposite carriageway do not calibrate the requested direction", async () => {
  const { osm, elevation } = await loadFixtures();
  // Hitos "oficiales" solo para la calzada creciente con PK desplazado +1000 km.
  const official = extractMilestones(osm, refs).map((m) => ({ ...m, pkKm: m.pkKm + 1000, carriageway: "forward" as const, nodeId: m.nodeId + 1e6 }));
  const osmFree = { ...osm, elements: osm.elements.filter((e) => e.type !== "node") };
  const increasing = buildRoadProfile({ osm: osmFree, elevation, milestones: official, params: { refs, direction: "increasing" } });
  assert.ok(Math.abs(increasing.pkStartKm - 1100) < 0.05);
  const decreasing = buildRoadProfile({ osm: osmFree, elevation, milestones: official, params: { refs, direction: "decreasing", startNear: increasing.samples.at(-1) } });
  assert.equal(decreasing.sources.pk.method, "distance-offset");
});

test("tagWaysAlongReference etiqueta solo las vías que siguen la geometría oficial", () => {
  const way = (id: number, highway: string, coords: Array<[number, number]>, ref?: string) => ({
    type: "way" as const,
    id,
    nodes: coords.map((_, i) => id * 100 + i),
    geometry: coords.map(([lat, lon]) => ({ lat, lon })),
    tags: { highway, ...(ref ? { ref } : {}) },
  });
  const osm = {
    elements: [
      way(1, "trunk", [[40, -3], [40, -2.99]]),
      way(2, "trunk", [[40.0001, -2.99], [40.0001, -2.98]], "CL-1"),
      way(3, "primary", [[40.01, -3], [40.01, -2.99]]),
      way(4, "trunk_link", [[40, -2.98], [40, -2.975]]),
    ],
  };
  const reference = [[{ latitude: 40, longitude: -3 }, { latitude: 40, longitude: -2.97 }]];
  const result = tagWaysAlongReference(osm, reference, "N-999");
  const refs = result.osm.elements.map((element) => element.tags?.ref);
  assert.deepEqual(refs, ["N-999", "CL-1;N-999", undefined, undefined]);
  assert.equal(result.matchedWays, 2);
  assert.ok(Math.abs(result.referenceLengthM - 2560) < 20);
  assert.ok(Math.abs(pointToSegmentM({ latitude: 40.0001, longitude: -2.985 }, reference[0][0], reference[0][1]) - 11.05) < 0.1);
});

test("reverseChain invierte vértices y desplaza los atributos de tramo", () => {
  const chain = {
    startNode: 1,
    endNode: 3,
    wayIds: [10, 20],
    lengthM: 200,
    bridgedGapsM: [],
    vertices: [
      { latitude: 40, longitude: -3, attributes: { wayId: 10 } },
      { latitude: 40, longitude: -2.999, attributes: { wayId: 20, bridge: true } },
      { latitude: 40, longitude: -2.998, attributes: { wayId: 20, bridge: true } },
    ],
  };
  const reversed = reverseChain(chain);
  assert.equal(reversed.startNode, 3);
  assert.equal(reversed.endNode, 1);
  assert.deepEqual(reversed.wayIds, [20, 10]);
  assert.deepEqual(reversed.vertices.map((v) => v.longitude), [-2.998, -2.999, -3]);
  // El tramo que empieza en el primer vértice invertido es el puente (vía 20); el siguiente, la vía 10.
  assert.deepEqual(reversed.vertices.map((v) => v.attributes?.wayId), [20, 10, 10]);
});

test("los ids de los catálogos de carreteras son únicos", () => {
  const ids = [...roadCatalog("all"), ...roadCatalog("national")].map((road) => road.id);
  assert.equal(new Set(ids).size, ids.length);
});
