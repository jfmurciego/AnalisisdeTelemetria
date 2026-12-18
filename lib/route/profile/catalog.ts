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
