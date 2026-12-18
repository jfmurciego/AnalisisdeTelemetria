/**
 * Geodesia mínima para perfiles viales.
 *
 * - Distancias: haversine sobre esfera de radio medio (error < 0,3 % frente al elipsoide,
 *   despreciable para remuestreo de 10–50 m).
 * - Proyección: WGS84/ETRS89 geográficas → UTM (series de Krüger, fórmulas de Snyder 1987).
 *   ETRS89 y WGS84 difieren < 1 m en la Península, por debajo de la resolución del MDT.
 */

export const EARTH_MEAN_RADIUS_M = 6_371_008.8;

const WGS84_A = 6_378_137;
const WGS84_F = 1 / 298.257223563;
const UTM_K0 = 0.9996;
const UTM_FALSE_EASTING = 500_000;

export interface LatLon {
  latitude: number;
  longitude: number;
}

export interface UtmCoordinate {
  zone: number;
  easting: number;
  northing: number;
}

const toRad = (degrees: number) => (degrees * Math.PI) / 180;

export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_MEAN_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function utmZoneForLongitude(longitude: number): number {
  return Math.min(60, Math.max(1, Math.floor((longitude + 180) / 6) + 1));
}

/** Proyecta a UTM hemisferio norte en la zona indicada (o la natural de la longitud). */
export function toUtm(point: LatLon, zone = utmZoneForLongitude(point.longitude)): UtmCoordinate {
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const phi = toRad(point.latitude);
  const lambda0 = toRad((zone - 1) * 6 - 180 + 3);
  const lambda = toRad(point.longitude);

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);
  const n = WGS84_A / Math.sqrt(1 - e2 * sinPhi * sinPhi);
  const t = tanPhi * tanPhi;
  const c = ep2 * cosPhi * cosPhi;
  const a = cosPhi * (lambda - lambda0);

  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const m =
    WGS84_A *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi));

  const easting =
    UTM_FALSE_EASTING +
    UTM_K0 * n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * a ** 5) / 120);
  const northing =
    UTM_K0 *
    (m +
      n *
        tanPhi *
        ((a * a) / 2 + ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * a ** 6) / 720));

  return { zone, easting, northing };
}

/** Inversa UTM → geográficas (hemisferio norte). Se usa para generar fixtures y validar ida/vuelta. */
export function fromUtm({ zone, easting, northing }: UtmCoordinate): LatLon {
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const x = easting - UTM_FALSE_EASTING;
  const m = northing / UTM_K0;
  const mu = m / (WGS84_A * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const n1 = WGS84_A / Math.sqrt(1 - e2 * sin1 * sin1);
  const t1 = tan1 * tan1;
  const c1 = ep2 * cos1 * cos1;
  const r1 = (WGS84_A * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
  const d = x / (n1 * UTM_K0);

  const phi =
    phi1 -
    ((n1 * tan1) / r1) *
      ((d * d) / 2 - ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6) / 720);
  const lambda =
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) / cos1;

  const lambda0 = (zone - 1) * 6 - 180 + 3;
  return { latitude: (phi * 180) / Math.PI, longitude: lambda0 + (lambda * 180) / Math.PI };
}
