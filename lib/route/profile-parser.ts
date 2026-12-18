/**
 * Lector de perfiles longitudinales de carretera.
 * Contrato: CSV separado por `;` o `,` con cabecera que incluya
 * `distance_m` y `elevation_m`; `speed_limit_kph` es opcional.
 * Filas inválidas se descartan y se informan; nunca se rellenan.
 */

import type { ProfilePoint } from "../optimizer/speed-profile.ts";

export interface ParsedProfile {
  points: ProfilePoint[];
  rejectedRows: number[];
}

export function parseRouteProfileCsv(text: string): ParsedProfile {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) throw new Error("El perfil está vacío.");
  const separator = lines[0].includes(";") ? ";" : ",";
  const header = lines[0].split(separator).map((h) => h.trim().toLowerCase());
  const di = header.indexOf("distance_m");
  const ei = header.indexOf("elevation_m");
  const li = header.indexOf("speed_limit_kph");
  if (di < 0 || ei < 0) throw new Error("El perfil requiere columnas distance_m y elevation_m.");
  const points: ProfilePoint[] = [];
  const rejectedRows: number[] = [];
  lines.slice(1).forEach((line, index) => {
    const cells = line.split(separator).map((c) => c.trim());
    const distanceM = Number(cells[di]);
    const elevationM = Number(cells[ei]);
    const limit = li >= 0 && cells[li] !== "" && cells[li] !== undefined ? Number(cells[li]) : undefined;
    if (!Number.isFinite(distanceM) || !Number.isFinite(elevationM) || (limit !== undefined && !(limit > 0))) {
      rejectedRows.push(index + 2);
      return;
    }
    points.push({ distanceM, elevationM, speedLimitKph: limit });
  });
  points.sort((a, b) => a.distanceM - b.distanceM);
  return { points, rejectedRows };
}
