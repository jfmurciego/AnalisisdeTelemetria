/**
 * Catálogo de carreteras a perfilar. `origin` es un punto cercano al PK 0 (sentido creciente)
 * para elegir la calzada cuando la fuente no trae hitos (Overture). Coordenadas aproximadas de
 * dominio público (salidas de Madrid), no trazas.
 */
export interface RoadCatalogEntry {
  id: string;
  label: string;
  refs: string[];
  origin: { latitude: number; longitude: number };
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
