/**
 * Precios de carburantes en estaciones terrestres (Ministerio, servicio REST público).
 *
 * Versión: FUEL_PRICES_VERSION.
 *
 * Contrato de la fuente (JSON): `{ Fecha, ListaEESSPrecio[], Nota, ResultadoConsulta }`.
 * Cada estación trae los precios como texto con coma decimal (`"1,559"`) en €/L, o cadena
 * vacía si no vende ese producto. Coordenadas en `Latitud` y `Longitud (WGS84)`, también con
 * coma decimal.
 *
 * Reglas de datos: un precio vacío, no numérico o fuera de [0,3; 5] €/L queda ausente; nunca
 * se convierte en cero. Una estación sin coordenadas válidas se conserva pero no participa en
 * filtros geográficos. La fecha de la fuente se conserva tal cual (hora peninsular española).
 *
 * Procedencia: `external`. Este módulo no se conecta solo: `fetchFuelPrices` debe llamarse
 * explícitamente y recibe la implementación de `fetch`.
 */

export const FUEL_PRICES_VERSION = "0.1.0";

export const FUEL_PRICES_BASE_URL =
  "https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/";

export const FUEL_PRODUCT_FIELDS = {
  gasoline95E5: "Precio Gasolina 95 E5",
  gasoline95E10: "Precio Gasolina 95 E10",
  gasoline95E5Premium: "Precio Gasolina 95 E5 Premium",
  gasoline98E5: "Precio Gasolina 98 E5",
  gasoline98E10: "Precio Gasolina 98 E10",
  dieselA: "Precio Gasoleo A",
  dieselPremium: "Precio Gasoleo Premium",
  lpg: "Precio Gases licuados del petróleo",
  cng: "Precio Gas Natural Comprimido",
} as const;

export type FuelProduct = keyof typeof FUEL_PRODUCT_FIELDS;

const PLAUSIBLE_PRICE_EUR_PER_L: [number, number] = [0.3, 5];

export interface FuelStation {
  id: string;
  brand?: string;
  municipality?: string;
  province?: string;
  provinceId?: string;
  latitude?: number;
  longitude?: number;
  pricesEurPerL: Partial<Record<FuelProduct, number>>;
}

export interface FuelPriceSnapshot {
  version: string;
  provenance: "external";
  /** Fecha de la fuente tal cual, p. ej. `18/12/2026 8:00:12`. */
  sourceTimestamp?: string;
  /** Fecha de la fuente en ISO local sin zona, p. ej. `2026-12-18T08:00:12`. */
  sourceLocalIso?: string;
  stations: FuelStation[];
  /** Precios descartados por formato o rango, para auditoría. */
  rejectedPrices: Array<{ stationId: string; product: FuelProduct; raw: string }>;
  resultStatus?: string;
}

export interface PriceSummary {
  product: FuelProduct;
  stationCount: number;
  minEurPerL?: number;
  p10EurPerL?: number;
  medianEurPerL?: number;
  meanEurPerL?: number;
  p90EurPerL?: number;
  maxEurPerL?: number;
}

/** Convierte `"1,559"` o `"40,416"` a número; vacío o inválido → undefined. */
export function parseSpanishDecimal(raw: unknown): number | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim();
  if (!/^-?\d+(,\d+)?$/.test(text)) return undefined;
  return Number(text.replace(",", "."));
}

function parseSourceDate(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return undefined;
  const [, day, month, year, hour, minute, second] = match;
  return `${year}-${month}-${day}T${hour.padStart(2, "0")}:${minute}:${second}`;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function parseFuelPriceResponse(payload: unknown): FuelPriceSnapshot {
  if (typeof payload !== "object" || payload === null) throw new Error("Respuesta de precios no es un objeto JSON.");
  const body = payload as Record<string, unknown>;
  const list = body.ListaEESSPrecio;
  if (!Array.isArray(list)) throw new Error("Respuesta de precios sin ListaEESSPrecio.");

  const rejectedPrices: FuelPriceSnapshot["rejectedPrices"] = [];
  const stations: FuelStation[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as Record<string, unknown>;
    const id = text(row.IDEESS);
    if (!id) continue;
    const prices: FuelStation["pricesEurPerL"] = {};
    for (const [product, field] of Object.entries(FUEL_PRODUCT_FIELDS) as Array<[FuelProduct, string]>) {
      const raw = row[field];
      if (raw === undefined || raw === "") continue;
      const value = parseSpanishDecimal(raw);
      if (value === undefined || value < PLAUSIBLE_PRICE_EUR_PER_L[0] || value > PLAUSIBLE_PRICE_EUR_PER_L[1]) {
        rejectedPrices.push({ stationId: id, product, raw: String(raw) });
        continue;
      }
      prices[product] = value;
    }
    const latitude = parseSpanishDecimal(row.Latitud);
    const longitude = parseSpanishDecimal(row["Longitud (WGS84)"]);
    const validCoordinates =
      latitude !== undefined && longitude !== undefined && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    stations.push({
      id,
      brand: text(row["Rótulo"]),
      municipality: text(row.Municipio),
      province: text(row.Provincia),
      provinceId: text(row.IDProvincia),
      latitude: validCoordinates ? latitude : undefined,
      longitude: validCoordinates ? longitude : undefined,
      pricesEurPerL: prices,
    });
  }

  return {
    version: FUEL_PRICES_VERSION,
    provenance: "external",
    sourceTimestamp: text(body.Fecha),
    sourceLocalIso: parseSourceDate(body.Fecha),
    stations,
    rejectedPrices,
    resultStatus: text(body.ResultadoConsulta),
  };
}

function quantile(sorted: number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function summarizePrices(stations: FuelStation[], product: FuelProduct): PriceSummary {
  const values = stations
    .map((station) => station.pricesEurPerL[product])
    .filter((value): value is number => value !== undefined)
    .sort((a, b) => a - b);
  if (values.length === 0) return { product, stationCount: 0 };
  return {
    product,
    stationCount: values.length,
    minEurPerL: values[0],
    p10EurPerL: quantile(values, 0.1),
    medianEurPerL: quantile(values, 0.5),
    meanEurPerL: values.reduce((sum, value) => sum + value, 0) / values.length,
    p90EurPerL: quantile(values, 0.9),
    maxEurPerL: values[values.length - 1],
  };
}

const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Estaciones a menos de `corridorKm` de algún punto de la ruta. La ruta se procesa en local;
 * se recomienda muestrearla cada 1–2 km para que el coste sea razonable.
 */
export function stationsNearRoute(
  stations: FuelStation[],
  route: Array<{ latitude: number; longitude: number }>,
  corridorKm: number,
): FuelStation[] {
  if (!(corridorKm > 0)) throw new Error("El corredor debe ser positivo.");
  const points = route.filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
  if (points.length === 0) return [];
  const latMargin = corridorKm / 111;
  const minLat = Math.min(...points.map((p) => p.latitude)) - latMargin;
  const maxLat = Math.max(...points.map((p) => p.latitude)) + latMargin;
  return stations.filter((station) => {
    if (station.latitude === undefined || station.longitude === undefined) return false;
    if (station.latitude < minLat || station.latitude > maxLat) return false;
    return points.some((point) => haversineKm(point.latitude, point.longitude, station.latitude!, station.longitude!) <= corridorKm);
  });
}

export function fuelPricesUrl(filter?: { provinceId: string }): string {
  if (!filter) return FUEL_PRICES_BASE_URL;
  if (!/^\d{2}$/.test(filter.provinceId)) throw new Error("IDProvincia debe tener dos dígitos.");
  return `${FUEL_PRICES_BASE_URL}FiltroProvincia/${filter.provinceId}`;
}

/** Descarga y parsea el listado. `fetchImpl` se inyecta para pruebas y entornos sin red. */
export async function fetchFuelPrices(
  fetchImpl: typeof fetch,
  filter?: { provinceId: string },
): Promise<FuelPriceSnapshot> {
  const response = await fetchImpl(fuelPricesUrl(filter), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Servicio de precios respondió ${response.status}.`);
  return parseFuelPriceResponse(await response.json());
}
