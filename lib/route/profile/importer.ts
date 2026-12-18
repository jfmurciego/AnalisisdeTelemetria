import type { RoutePoint } from "../../domain/types.ts";
import { calculateWindowedGrade } from "../gradient.ts";
import type { ElevationSource } from "./dem.ts";
import { haversineM } from "./geodesy.ts";
import { assembleChains, connectChains, extractMilestones, extractRoadWays, onewayMode, reverseChain, type ChainOptions, type OverpassResponse, type Milestone, type OverpassWay, type RoadChain } from "./osm.ts";
import { calibratePk, pkAtDistance, type PkCalibration, type PkTrend } from "./pk.ts";
import { dedupeVertices, measurePolyline, resampleByDistance } from "./polyline.ts";
import { correctStructures, movingAverageByDistance, repairImplausibleGrades, type GradeRepairSpan, type StructureSpan } from "./smoothing.ts";

export const ROAD_PROFILE_VERSION = "road-profile-v0.1.0";

export type ProfileFlag =
  | "ELEVATION_MISSING"
  | "ELEVATION_STRUCTURE_INTERPOLATED"
  | "STRUCTURE_UNRESOLVED"
  | "PK_EXTRAPOLATED"
  | "ELEVATION_GRADE_REPAIRED"
  | "ELEVATION_GRADE_IMPLAUSIBLE";

export interface RoadProfileSample {
  /** Progresiva a lo largo de la calzada elegida, desde su origen (m). */
  distanceM: number;
  /** Punto kilométrico oficial estimado (km). */
  pkKm: number;
  latitude: number;
  longitude: number;
  /** Elevación del MDT sin tratar (m, altura ortométrica). */
  elevationRawM?: number;
  /** Elevación tras corrección de estructuras y suavizado (m). */
  elevationM?: number;
  /** Pendiente con ventana `gradeWindowM` sobre `elevationM` (%). */
  gradePct?: number;
  structure?: "bridge" | "tunnel";
  maxspeedKph?: number;
  lanes?: number;
  wayId?: number;
  flags: ProfileFlag[];
}

export interface RoadProfileParams {
  refs: string[];
  /** Sentido de circulación expresado como evolución del PK. */
  direction: PkTrend;
  stepM: number;
  smoothingWindowM: number;
  gradeWindowM: number;
  structureMarginM: number;
  maxMilestoneOffsetM: number;
  /**
   * Pendiente máxima plausible (%) sobre 100 m. Por encima se repara la cota (estructuras sin
   * etiquetar, estribos desplazados). 0 desactiva la reparación.
   */
  maxPlausibleGradePct: number;
  /** Longitud máxima de un conector sin `ref` entre dos cadenas de la carretera. 0 lo desactiva. */
  maxConnectorM: number;
  /**
   * Sin hitos, el sentido no se puede inferir: se elige la cadena más larga que empieza más cerca
   * de este punto que de su final (p. ej. Madrid para la A-6 creciente).
   */
  startNear?: { latitude: number; longitude: number };
  /**
   * Para carreteras discontinuas: índice (por longitud) de la cadena a perfilar entre las que van
   * en el sentido pedido. 0 = la más larga.
   */
  chainRank?: number;
  /** PK del origen de la cadena si no hay hitos (p. ej. datos de Overture). */
  fallbackStartPkKm?: number;
  /**
   * Si se indica y hay PK por hitos, el perfil se recorta a [primer ancla − X, último ancla + X] km:
   * más allá, la cadena suele haber salido de la carretera por un conector.
   */
  maxPkExtrapolationKm?: number;
  highways?: string[];
  chain?: ChainOptions;
}

export interface RoadProfile {
  version: typeof ROAD_PROFILE_VERSION;
  provenance: "external";
  params: RoadProfileParams;
  sources: {
    geometry: { provider: "OpenStreetMap"; license: "ODbL-1.0"; attribution: string; snapshot?: string; wayIds: number[] };
    elevation: { id: string; description: string };
    pk: { method: PkCalibration["method"]; anchors: number; rejected: number; source?: string };
  };
  lengthM: number;
  pkStartKm: number;
  pkEndKm: number;
  coverage: {
    elevationPct: number;
    gradeRepairs: Array<{ startDistanceM: number; endDistanceM: number; resolved: boolean }>;
    structures: Array<Omit<StructureSpan, "anchorBefore" | "anchorAfter"> & { startDistanceM: number; endDistanceM: number }>;
  };
  alternativeChains: Array<{ lengthM: number; wayCount: number; trend?: PkTrend }>;
  warnings: string[];
  samples: RoadProfileSample[];
}

export const DEFAULT_PROFILE_PARAMS: Omit<RoadProfileParams, "refs" | "direction"> = {
  stepM: 25,
  smoothingWindowM: 100,
  gradeWindowM: 200,
  structureMarginM: 20,
  maxMilestoneOffsetM: 60,
  maxConnectorM: 5_000,
  maxPlausibleGradePct: 8,
};

const NETWORK_HIGHWAYS = new Set(["motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"]);

function extractNetworkWays(osm: OverpassResponse): OverpassWay[] {
  return osm.elements.filter((element): element is OverpassWay => element.type === "way" && NETWORK_HIGHWAYS.has(element.tags?.highway ?? ""));
}

export interface BuildRoadProfileInput {
  osm: OverpassResponse;
  /** Hitos adicionales (p. ej. PK oficiales IGR-RT del IGN). Se combinan con los de OSM. */
  milestones?: Milestone[];
  elevation: ElevationSource;
  params: Pick<RoadProfileParams, "refs" | "direction"> & Partial<RoadProfileParams>;
}

/**
 * Construye el perfil de una calzada: OSM (geometría, estructuras, límites, hitos) + MDT (cota).
 * Elige la cadena más larga cuyo PK evoluciona en el sentido pedido.
 */
export function buildRoadProfile(input: BuildRoadProfileInput): RoadProfile {
  const params: RoadProfileParams = { ...DEFAULT_PROFILE_PARAMS, ...input.params };
  const warnings: string[] = [];
  const ways = extractRoadWays(input.osm, { refs: params.refs, highways: params.highways });
  if (ways.length === 0) throw new Error(`No hay vías OSM con ref ${params.refs.join("/")}.`);
  // Hitos de la calzada del sentido pedido (o de ambas, o sin sentido conocido).
  const wanted = params.direction === "increasing" ? "forward" : "backward";
  const allMilestones = [...extractMilestones(input.osm, params.refs), ...(input.milestones ?? [])];
  const milestones = allMilestones.filter((milestone) => !milestone.carriageway || milestone.carriageway === "both" || milestone.carriageway === wanted);
  const connected = connectChains(
    assembleChains(ways, params.chain),
    extractNetworkWays(input.osm),
    { maxConnectorM: params.maxConnectorM },
  );
  // En carreteras de calzada única cada cadena vale para los dos sentidos: el ensamblado por
  // sentido puede romper la cadena inversa en otro punto, así que se ofrece también la inversa.
  // Se admite si ≥ 80 % de su longitud es de doble sentido (el resto, tramos desdoblados cortos,
  // se recorre por la calzada contraria, paralela y con la misma rasante a efectos del perfil).
  const wayLengthM = new Map<number, { lengthM: number; twoWay: boolean }>();
  for (const way of ways) {
    const points = (way.geometry ?? []).flatMap((p) => (p ? [{ latitude: p.lat, longitude: p.lon }] : []));
    let lengthM = 0;
    for (let i = 1; i < points.length; i += 1) lengthM += haversineM(points[i - 1], points[i]);
    wayLengthM.set(way.id, { lengthM, twoWay: onewayMode(way) === "both" });
  }
  const oneWayShare = (chain: RoadChain) => {
    let total = 0;
    let oneWay = 0;
    for (const id of new Set(chain.wayIds)) {
      const entry = wayLengthM.get(id);
      if (!entry) continue;
      total += entry.lengthM;
      if (!entry.twoWay) oneWay += entry.lengthM;
    }
    return total > 0 ? oneWay / total : 1;
  };
  const reversedChains = new Set<RoadChain>();
  const reversed = connected
    .filter((chain) => oneWayShare(chain) <= 0.2)
    .map((chain) => {
      const reversedChain = reverseChain(chain);
      reversedChains.add(reversedChain);
      return reversedChain;
    });
  const chains = [...connected, ...reversed].sort((a, b) => b.lengthM - a.lengthM);

  const evaluated = chains.map((chain) => {
    const measured = measurePolyline(dedupeVertices(chain.vertices));
    const calibration = calibratePk(measured, milestones, { maxOffsetM: params.maxMilestoneOffsetM, fallbackStartPkKm: params.fallbackStartPkKm });
    return { chain, measured, calibration };
  });
  const matching = evaluated.filter((entry) => entry.calibration.method === "osm-milestones" && entry.calibration.anchors.length >= 2 && entry.calibration.trend === params.direction);
  let selected: (typeof evaluated)[number] | undefined = matching[params.chainRank ?? 0];
  if (params.chainRank && !selected) throw new Error(`No hay sección ${params.chainRank + 1} en sentido ${params.direction}.`);
  if (!selected && params.startNear) {
    const near = params.startNear;
    selected = evaluated.find(({ chain: candidate }) => {
      const first = candidate.vertices[0];
      const last = candidate.vertices[candidate.vertices.length - 1];
      return haversineM(first, near) < haversineM(last, near);
    });
    if (selected) warnings.push(`Sentido elegido por proximidad del origen a ${near.latitude.toFixed(3)}, ${near.longitude.toFixed(3)} (sin hitos).`);
  }
  if (!selected) {
    selected = evaluated[0];
    warnings.push(`Sin hitos suficientes para identificar el sentido ${params.direction}; se usa la cadena más larga y el PK es provisional.`);
  }
  const { chain, measured } = selected as (typeof evaluated)[number];
  const calibration = selected.calibration.trend === params.direction
    ? selected.calibration
    : calibratePk(measured, milestones, { maxOffsetM: params.maxMilestoneOffsetM, trend: params.direction, fallbackStartPkKm: params.fallbackStartPkKm });
  if (calibration.method === "distance-offset") warnings.push(`PK sin hitos: progresiva desde ${params.fallbackStartPkKm ?? 0} km (provisional).`);

  if (reversedChains.has(chain) && oneWayShare(chain) > 0) {
    warnings.push(`Cadena de calzada única recorrida a la inversa: ${(oneWayShare(chain) * 100).toFixed(0)} % de su longitud son tramos desdoblados de sentido único.`);
  }
  const totalWayLength = connected.reduce((sum, entry) => sum + entry.lengthM, 0);
  if (connected.length > 2 && chain.lengthM < 0.4 * totalWayLength) {
    warnings.push(`La cadena elegida cubre ${(chain.lengthM / 1000).toFixed(1)} km de ${(totalWayLength / 1000).toFixed(1)} km de vías: la carretera está fragmentada en OSM.`);
  }
  for (const gap of chain.bridgedGapsM) warnings.push(`Unión por proximidad sin nodo compartido: ${gap.toFixed(1)} m.`);
  for (const connector of chain.connectors) {
    warnings.push(`Conector sin ref de ${connector.lengthM.toFixed(0)} m (vías ${connector.wayIds.join(",")}) a ${(connector.fromChainEndM / 1000).toFixed(1)} km del origen.`);
  }

  let resampled = resampleByDistance(measured, params.stepM);
  // Recorte opcional a la zona con PK por hitos; `offsetM` guarda la distancia original del inicio.
  let offsetM = 0;
  let trimmed = false;
  if (params.maxPkExtrapolationKm !== undefined && calibration.method === "osm-milestones" && calibration.anchors.length >= 2) {
    // La zona "en carretera" la confirman también los hitos de la otra calzada (a pocos metros): en
    // tramos donde una calzada no tiene hitos propios la extrapolación sigue siendo la carretera.
    const confirming = calibratePk(measured, allMilestones, { maxOffsetM: params.maxMilestoneOffsetM, trend: params.direction });
    const anchorDistances = [...calibration.anchors, ...(confirming.method === "osm-milestones" ? confirming.anchors : [])].map((anchor) => anchor.distanceM);
    const from = Math.min(...anchorDistances) - params.maxPkExtrapolationKm * 1000;
    const to = Math.max(...anchorDistances) + params.maxPkExtrapolationKm * 1000;
    const kept = resampled.filter((point) => point.distanceM >= from && point.distanceM <= to);
    if (kept.length >= 2 && kept.length < resampled.length) {
      warnings.push(`Recortado a la zona con PK oficial: se descartan ${((resampled.length - kept.length) * params.stepM / 1000).toFixed(1)} km extrapolados.`);
      offsetM = kept[0].distanceM;
      trimmed = true;
      resampled = kept.map((point) => ({ ...point, distanceM: point.distanceM - offsetM }));
    }
  }
  const raw = resampled.map((point) => elevationOrUndefined(input.elevation.sample(point)));
  const structured = correctStructures(
    resampled.map((point, index) => ({
      distanceM: point.distanceM,
      elevationM: raw[index],
      structure: point.attributes?.tunnel ? ("tunnel" as const) : point.attributes?.bridge ? ("bridge" as const) : undefined,
    })),
    params.structureMarginM,
  );
  const repair =
    params.maxPlausibleGradePct > 0
      ? repairImplausibleGrades(
          resampled.map((point, index) => ({ distanceM: point.distanceM, elevationM: structured.elevations[index] })),
          { maxGradePct: params.maxPlausibleGradePct },
        )
      : { elevations: structured.elevations, spans: [] as GradeRepairSpan[] };
  const smoothed = movingAverageByDistance(
    resampled.map((point, index) => ({ distanceM: point.distanceM, elevationM: repair.elevations[index] })),
    params.smoothingWindowM,
  );
  const repairedAt = new Map<number, GradeRepairSpan>();
  for (const span of repair.spans) for (let k = span.startIndex; k <= span.endIndex; k += 1) repairedAt.set(k, span);

  const inStructure = new Map<number, StructureSpan>();
  for (const span of structured.spans) for (let k = span.startIndex; k <= span.endIndex; k += 1) inStructure.set(k, span);

  const samples: RoadProfileSample[] = resampled.map((point, index) => {
    const pk = pkAtDistance(calibration, point.distanceM + offsetM);
    const flags: ProfileFlag[] = [];
    const span = inStructure.get(index);
    if (span?.resolved) flags.push("ELEVATION_STRUCTURE_INTERPOLATED");
    if (span && !span.resolved) flags.push("STRUCTURE_UNRESOLVED");
    const gradeRepair = repairedAt.get(index);
    if (gradeRepair?.resolved) flags.push("ELEVATION_GRADE_REPAIRED");
    if (gradeRepair && !gradeRepair.resolved) flags.push("ELEVATION_GRADE_IMPLAUSIBLE");
    if (smoothed[index] === undefined) flags.push("ELEVATION_MISSING");
    if (pk.extrapolated) flags.push("PK_EXTRAPOLATED");
    return {
      distanceM: round(point.distanceM, 2),
      pkKm: round(pk.pkKm, 4),
      latitude: round(point.latitude, 7),
      longitude: round(point.longitude, 7),
      elevationRawM: optionalRound(raw[index], 2),
      elevationM: optionalRound(smoothed[index], 2),
      structure: span?.kind,
      maxspeedKph: point.attributes?.maxspeedKph,
      lanes: point.attributes?.lanes,
      wayId: point.attributes?.wayId,
      flags,
    };
  });

  const byDistance = new Map(samples.map((sample) => [sample.distanceM, sample]));
  for (const segment of toRoutePointSegments(samples, params.gradeWindowM)) {
    for (const point of segment) {
      const sample = byDistance.get(point.distanceM);
      if (sample) sample.gradePct = optionalRound(point.gradePct, 3);
    }
  }

  const valid = samples.filter((sample) => sample.elevationM !== undefined).length;
  const elevationPct = samples.length > 0 ? (valid / samples.length) * 100 : 0;
  if (elevationPct < 99) warnings.push(`Cobertura de elevación ${elevationPct.toFixed(1)} %: hay tramos sin MDT.`);
  const unresolved = structured.spans.filter((span) => !span.resolved).length;
  const repairedKm = repair.spans.reduce((sum, span) => sum + (samples[span.endIndex].distanceM - samples[span.startIndex].distanceM), 0) / 1000;
  if (repair.spans.length > 0) {
    warnings.push(`${repair.spans.length} tramo(s) con pendiente > ${params.maxPlausibleGradePct} % reparados (${repairedKm.toFixed(1)} km): estructuras sin etiquetar o desajuste MDT/eje.`);
  }
  if (unresolved > 0) warnings.push(`${unresolved} estructura(s) sin estribos válidos: se conserva la cota del terreno.`);

  const last = samples[samples.length - 1];
  return {
    version: ROAD_PROFILE_VERSION,
    provenance: "external",
    params,
    sources: {
      geometry: {
        provider: "OpenStreetMap",
        license: "ODbL-1.0",
        attribution: "© OpenStreetMap contributors",
        snapshot: input.osm.osm3s?.timestamp_osm_base,
        wayIds: [...new Set(chain.wayIds)],
      },
      elevation: { id: input.elevation.id, description: input.elevation.description },
      pk: {
        method: calibration.method,
        anchors: calibration.method === "osm-milestones" ? calibration.anchors.length : 0,
        rejected: calibration.rejected.length,
        source: input.milestones?.length ? "IGN IGR-RT markerpost (CC BY 4.0) + OSM" : "OSM",
      },
    },
    lengthM: round(trimmed ? resampled[resampled.length - 1].distanceM : chain.lengthM, 1),
    pkStartKm: samples[0]?.pkKm ?? 0,
    pkEndKm: last?.pkKm ?? 0,
    coverage: {
      elevationPct: round(elevationPct, 2),
      gradeRepairs: repair.spans.map((span) => ({
        startDistanceM: samples[span.startIndex].distanceM,
        endDistanceM: samples[span.endIndex].distanceM,
        resolved: span.resolved,
      })),
      structures: structured.spans.map((span) => ({
        kind: span.kind,
        startIndex: span.startIndex,
        endIndex: span.endIndex,
        resolved: span.resolved,
        startDistanceM: samples[span.startIndex].distanceM,
        endDistanceM: samples[span.endIndex].distanceM,
      })),
    },
    alternativeChains: evaluated
      .filter((entry) => entry !== selected)
      .map((entry) => ({ lengthM: round(entry.chain.lengthM, 1), wayCount: entry.chain.wayIds.length, trend: entry.calibration.method === "osm-milestones" ? entry.calibration.trend : undefined })),
    warnings,
    samples,
  };
}

/**
 * Convierte el perfil al contrato `RoutePoint` del dominio, partido en tramos contiguos con
 * elevación válida (un hueco de MDT corta el tramo: no se interpola). Calcula `gradePct`.
 */
export function toRoutePointSegments(samples: RoadProfileSample[], gradeWindowM = DEFAULT_PROFILE_PARAMS.gradeWindowM): RoutePoint[][] {
  const segments: RoutePoint[][] = [];
  let current: RoutePoint[] = [];
  for (const sample of samples) {
    if (sample.elevationM === undefined) {
      if (current.length > 0) segments.push(current);
      current = [];
      continue;
    }
    current.push({ distanceM: sample.distanceM, latitude: sample.latitude, longitude: sample.longitude, elevationM: sample.elevationM });
  }
  if (current.length > 0) segments.push(current);
  return segments.map((segment) => (segment.length >= 2 ? calculateWindowedGrade(segment, gradeWindowM) : segment));
}

export const PROFILE_CSV_COLUMNS = [
  "distance_m",
  "pk_km",
  "latitude",
  "longitude",
  "elevation_m",
  "elevation_raw_m",
  "grade_pct",
  "structure",
  "maxspeed_kph",
  "lanes",
  "flags",
] as const;

/** CSV con `;` como el resto de contratos del proyecto. Ausente = celda vacía, nunca cero. */
export function profileToCsv(profile: RoadProfile): string {
  const lines = [
    `# ${profile.version}; refs=${profile.params.refs.join("|")}; direction=${profile.params.direction}; step_m=${profile.params.stepM}; smoothing_m=${profile.params.smoothingWindowM}; grade_window_m=${profile.params.gradeWindowM}; elevation=${profile.sources.elevation.id}; pk=${profile.sources.pk.method}; ${profile.sources.geometry.attribution} (${profile.sources.geometry.license})`,
    PROFILE_CSV_COLUMNS.join(";"),
  ];
  const cell = (value: number | string | undefined) => (value === undefined ? "" : String(value));
  for (const sample of profile.samples) {
    lines.push(
      [
        sample.distanceM,
        sample.pkKm,
        sample.latitude,
        sample.longitude,
        cell(sample.elevationM),
        cell(sample.elevationRawM),
        cell(sample.gradePct),
        cell(sample.structure),
        cell(sample.maxspeedKph),
        cell(sample.lanes),
        sample.flags.join("|"),
      ].join(";"),
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Punto en el formato del optimizador (`lib/route/profile-parser.ts` → `ProfilePoint`). */
export interface OptimizerProfilePoint {
  distanceM: number;
  elevationM: number;
  speedLimitKph?: number;
}

/**
 * Adaptador al optimizador: un tramo por cada serie contigua con cota válida (un hueco de MDT no
 * se interpola). `distanceM` es relativa al inicio del tramo; `startDistanceM`/`startPkKm` lo ubican.
 */
export function toOptimizerSegments(profile: RoadProfile): Array<{ startDistanceM: number; startPkKm: number; points: OptimizerProfilePoint[] }> {
  const segments: Array<{ startDistanceM: number; startPkKm: number; points: OptimizerProfilePoint[] }> = [];
  let current: (typeof segments)[number] | undefined;
  for (const sample of profile.samples) {
    if (sample.elevationM === undefined) {
      current = undefined;
      continue;
    }
    if (!current) {
      current = { startDistanceM: sample.distanceM, startPkKm: sample.pkKm, points: [] };
      segments.push(current);
    }
    current.points.push({ distanceM: round(sample.distanceM - current.startDistanceM, 2), elevationM: sample.elevationM, speedLimitKph: sample.maxspeedKph });
  }
  return segments.filter((segment) => segment.points.length >= 2);
}

/** CSV `distance_m;elevation_m;speed_limit_kph` sin líneas de comentario (límite vacío si se desconoce). */
export function optimizerPointsToCsv(points: OptimizerProfilePoint[]): string {
  const rows = points.map((point) => `${point.distanceM};${point.elevationM};${point.speedLimitKph ?? ""}`);
  return `distance_m;elevation_m;speed_limit_kph\n${rows.join("\n")}\n`;
}

function elevationOrUndefined(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > -500 && value < 5000 ? value : undefined;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function optionalRound(value: number | undefined, digits: number): number | undefined {
  return value === undefined ? undefined : round(value, digits);
}

export type { RoadChain };
