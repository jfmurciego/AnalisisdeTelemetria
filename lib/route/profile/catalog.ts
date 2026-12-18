/**
 * Catálogo de carreteras a perfilar. `origin` es un punto cercano al PK 0 (sentido creciente)
 * para elegir la calzada cuando la fuente no trae hitos (Overture). Coordenadas aproximadas de
 * dominio público (salidas de Madrid), no trazas.
 */
export interface RoadCatalogEntry {
  id: string;
  label: string;
  refs: string[];
  /** Si falta, el sentido "increasing" es el de la cadena más larga (PK provisional). */
  origin?: { latitude: number; longitude: number };
  /** Carretera discontinua: además de la calzada principal, se perfilan las secciones ≥ 10 km. */
  sections?: boolean;
  /** Conector máximo entre tramos (m) si la vía está muy fragmentada en OSM. */
  maxConnectorM?: number;
  /** PK aproximado del inicio de la calzada en `origin` (km). */
  originPkKm?: number;
}

export const SPANISH_RADIAL_MOTORWAYS: RoadCatalogEntry[] = [
  { id: "a1", label: "A-1 Madrid – Burgos", refs: ["A-1"], origin: { latitude: 40.468, longitude: -3.68 } },
  { id: "a2", label: "A-2 Madrid – Barcelona", refs: ["A-2"], origin: { latitude: 40.445, longitude: -3.665 } },
  { id: "a3", label: "A-3 Madrid – Valencia", refs: ["A-3"], origin: { latitude: 40.405, longitude: -3.67 } },
  { id: "a4", label: "A-4 Madrid – Cádiz", refs: ["A-4"], origin: { latitude: 40.375, longitude: -3.695 } },
  { id: "a5", label: "A-5 Madrid – Badajoz", refs: ["A-5"], origin: { latitude: 40.405, longitude: -3.735 } },
  { id: "a6", label: "A-6 Madrid – A Coruña", refs: ["A-6", "AP-6"], origin: { latitude: 40.44, longitude: -3.73 } },
];

const auto = (ref: string, label: string, refs = [ref]): RoadCatalogEntry => ({ id: ref.toLowerCase().replace(/[^a-z0-9]/g, ""), label: `${ref} ${label}`, refs });

/**
 * Autovías y autopistas principales no radiales. Sin `origin`: el sentido de referencia es el de
 * la calzada continua más larga en OSM/Overture, y el PK es progresiva provisional.
 */
export const SPANISH_MAIN_MOTORWAYS: RoadCatalogEntry[] = [
  auto("A-7", "Autovía del Mediterráneo (Málaga – Alicante)"),
  auto("AP-7", "Autopista del Mediterráneo (La Jonquera – Valencia)"),
  { ...auto("A-8", "Autovía del Cantábrico", ["A-8", "AP-8"]), maxConnectorM: 15_000, sections: true },
  auto("A-23", "Autovía Mudéjar (Sagunto – Huesca)"),
  auto("A-31", "Autovía de Alicante (La Roda – Alicante)"),
  auto("A-52", "Autovía de las Rías Baixas"),
  auto("A-62", "Autovía de Castilla"),
  auto("A-66", "Autovía Ruta de la Plata"),
  auto("A-92", "Autovía de Andalucía"),
  auto("A-30", "Autovía de Murcia"),
  auto("A-43", "Autovía Extremadura – Comunidad Valenciana"),
  auto("A-44", "Autovía de Sierra Nevada"),
  auto("A-45", "Autovía de Málaga"),
  auto("A-49", "Autovía del Quinto Centenario"),
  auto("A-50", "Autovía Ávila – Salamanca"),
  auto("A-67", "Autovía de la Meseta"),
  auto("AP-68", "Autopista Vasco-Aragonesa"),
  auto("AP-9", "Autopista del Atlántico"),
  auto("A-22", "Autovía Lleida – Huesca"),
  { ...auto("A-11", "Autovía del Duero"), sections: true },
  { ...auto("A-40", "Autovía de Castilla-La Mancha"), sections: true },
];

/**
 * Resto de autovías y autopistas (estatales y autonómicas) con ≥ 10 km de calzada en Overture
 * (release 2026-12-16.0), excluidas las ya catalogadas arriba. Vías a menudo discontinuas: se
 * perfila la calzada principal y las secciones ≥ 10 km con PK oficial del IGN.
 */
export const SPANISH_OTHER_MOTORWAY_REFS = [
  "AP-2", "AP-1", "A-316", "A-231", "A-15", "C-25", "AP-36", "A-68", "CM-42", "A-318", "A-92N", "A-12",
  "C-16", "A-601", "EX-A1", "AP-15", "AP-4", "A-54", "C-32", "A-33", "C-17", "A-32", "M-50", "A-381", "A-21",
  "AP-66", "A-42", "M-40", "AG-55", "R-2", "AP-53", "AG-64", "R-4", "AP-41", "CV-35", "M-30", "AG-11",
  "A-63", "A-58", "A-35", "A-60", "C-31", "Ma-13", "M-607", "AP-9F", "A-48", "A-70", "AP-71", "A-41",
  "SE-40", "R-5", "Z-40", "A-64", "AG-53", "AG-57", "R-3", "CM-41", "A-10", "A-55", "A-27", "M-45", "V-30",
  "AP-46", "GR-30", "AP-61", "A-38", "A-382", "A-92M", "BU-30", "A-334", "Ma-19", "AP-51", "A-376", "A-357",
  "SE-30", "A-480", "VA-30", "A-73", "C-58", "A-26", "A-636", "C-14", "AG-41", "V-21", "AG-31", "BI-636",
  "A-91", "C-35", "LO-20", "MU-32", "AC-14", "SO-20", "A-483", "A-497", "A-14", "CM-43", "SG-20", "Ma-1",
  "GI-20", "S-10", "S-30", "C-33", "V-31", "VG-20", "B-40", "MU-33", "GR-43", "MA-20", "CA-33", "A-491",
  "A-75", "AG-22", "M-12", "CL-631", "AG-56", "CV-36", "C-13", "A-65", "MU-30", "B-20", "AG-59",
  "AG-46", "AV-20", "LE-30", "V-23",
];

// Las referencias se comparan sin distinguir mayúsculas: "MA-20" (Málaga) cubre también la "Ma-20"
// (Mallorca), que sale como sección propia con los PK de su vial.
export const SPANISH_OTHER_MOTORWAYS: RoadCatalogEntry[] = SPANISH_OTHER_MOTORWAY_REFS.map((ref) => ({
  ...auto(ref, ""),
  label: ref === "MA-20" ? "MA-20 (Málaga) y Ma-20 (Mallorca)" : ref,
  sections: true,
}));

export type RoadCatalogName = "radial" | "main" | "other" | "national" | "all";

/** Catálogo por nombre (`all` = radiales + principales + resto de autovías; las nacionales van aparte). */
export function roadCatalog(name: string): RoadCatalogEntry[] {
  if (name === "radial") return SPANISH_RADIAL_MOTORWAYS;
  if (name === "main") return SPANISH_MAIN_MOTORWAYS;
  if (name === "other") return SPANISH_OTHER_MOTORWAYS;
  if (name === "national") return SPANISH_NATIONAL_ROADS;
  if (name === "all") return [...SPANISH_RADIAL_MOTORWAYS, ...SPANISH_MAIN_MOTORWAYS, ...SPANISH_OTHER_MOTORWAYS];
  throw new Error(`Catálogo desconocido: ${name}`);
}

/**
 * Carreteras nacionales (N-) con algún tramo referenciado en Overture (≥ 5 km), suficiente para
 * identificar su vial IGN. La geometría completa sale de los enlaces IGR-RT del vial
 * (`scripts/ign/fetch-road-links.ts`) proyectados sobre la red OSM (`tagWaysAlongReference`).
 */
export const SPANISH_NATIONAL_ROAD_REFS = [
  "N-630", "N-634", "N-340", "N-232", "N-260", "N-122", "N-2", "N-330", "N-110", "N-240", "N-601", "N-435",
  "N-521", "N-623", "N-433", "N-1", "N-401", "N-625", "N-IV", "N-332", "N-610", "N-501", "N-629",
  "N-121-A", "N-622", "N-627", "N-121", "N-135", "N-631", "N-113", "N-431", "N-432", "N-637", "N-123",
  "N-603", "N-124", "N-323", "N-640", "N-111",
];

/** En OSM/Overture la N-I y la N-II aparecen a veces como "N-1"/"N-2"; "N-I" suele ser la A-1. */
const NATIONAL_LABELS: Record<string, string> = { "N-1": "N-I (Madrid – Irún)", "N-2": "N-II (Madrid – La Jonquera)" };

export const SPANISH_NATIONAL_ROADS: RoadCatalogEntry[] = SPANISH_NATIONAL_ROAD_REFS.map((ref) => ({ ...auto(ref, ""), label: NATIONAL_LABELS[ref] ?? ref, sections: true }));
