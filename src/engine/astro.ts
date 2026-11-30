/**
 * Sun and moon positions for a place and instant.
 * Sun: NOAA solar calculator equations (accurate to ~0.01° for this century).
 * Moon: low-precision series (about 0.3° in position), plenty for lighting and a sky disc.
 * Directions are in engine axes: x = east, y = up, z = south.
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export interface SkyBody {
  /** Degrees above the horizon (refraction included for the sun). */
  elevation: number;
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Unit vector toward the body, engine axes. */
  dir: [number, number, number];
}

export interface MoonBody extends SkyBody {
  /** Illuminated fraction 0 (new) … 1 (full). */
  illumination: number;
  /** Phase angle as moon age fraction 0 … 1 (0 new, 0.5 full). */
  phase: number;
}

function julianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2440587.5;
}

function wrap360(a: number): number {
  return ((a % 360) + 360) % 360;
}

function horizontal(decRad: number, hourAngleDeg: number, latDeg: number): { elevation: number; azimuth: number } {
  const lat = latDeg * D2R;
  const ha = hourAngleDeg * D2R;
  const cosZ = Math.min(1, Math.max(-1, Math.sin(lat) * Math.sin(decRad) + Math.cos(lat) * Math.cos(decRad) * Math.cos(ha)));
  const zen = Math.acos(cosZ);
  // Azimuth clockwise from north.
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(decRad) * Math.cos(lat)) * R2D + 180;
  return { elevation: 90 - zen * R2D, azimuth: wrap360(az) };
}

function toDir(elevation: number, azimuth: number): [number, number, number] {
  const e = elevation * D2R, a = azimuth * D2R;
  // North = -z, east = +x.
  return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
}

/** Atmospheric refraction (degrees) to add to the geometric elevation, NOAA approximation. */
function refraction(elev: number): number {
  if (elev > 85) return 0;
  const te = Math.tan(elev * D2R);
  let r: number;
  if (elev > 5) r = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5;
  else if (elev > -0.575) r = 1735 + elev * (-518.2 + elev * (103.4 + elev * (-12.79 + elev * 0.711)));
  else r = -20.772 / te;
  return r / 3600;
}

export function sunPosition(date: Date, latDeg: number, lonDeg: number): SkyBody {
  const jd = julianDay(date);
  const T = (jd - 2451545.0) / 36525;
  const L0 = wrap360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mr = M * D2R;
  const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) + Math.sin(3 * Mr) * 0.000289;
  const trueLong = L0 + C;
  const omega = (125.04 - 1934.136 * T) * D2R;
  const lambda = (trueLong - 0.00569 - 0.00478 * Math.sin(omega)) * D2R;
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * D2R;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const y = Math.tan(eps / 2) ** 2;
  const L0r = L0 * D2R;
  const eqTime = 4 * R2D * (y * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr) + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
    - 0.5 * y * y * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr));
  const utcMinutes = ((date.getTime() % 86_400_000) + 86_400_000) % 86_400_000 / 60_000;
  const tst = utcMinutes + eqTime + 4 * lonDeg;
  const ha = tst / 4 < 0 ? tst / 4 + 180 : tst / 4 - 180;
  const h = horizontal(dec, ha, latDeg);
  const elevation = h.elevation + refraction(h.elevation);
  return { elevation, azimuth: h.azimuth, dir: toDir(elevation, h.azimuth) };
}

/** Greenwich mean sidereal time, degrees. */
export function gmst(date: Date): number {
  const d = julianDay(date) - 2451545.0;
  return wrap360(280.46061837 + 360.98564736629 * d);
}

/** Local sidereal angle, degrees (used to turn the star field). */
export function localSidereal(date: Date, lonDeg: number): number {
  return wrap360(gmst(date) + lonDeg);
}

export function moonPosition(date: Date, latDeg: number, lonDeg: number): MoonBody {
  const d = julianDay(date) - 2451545.0;
  // Mean elements (degrees).
  const L = wrap360(218.316 + 13.176396 * d); // mean longitude
  const Mm = wrap360(134.963 + 13.064993 * d) * D2R; // mean anomaly
  const F = wrap360(93.272 + 13.22935 * d) * D2R; // argument of latitude
  const D = wrap360(297.850 + 12.190749 * d) * D2R; // mean elongation
  const Ms = wrap360(357.529 + 0.98560028 * d) * D2R; // sun mean anomaly
  const lon = L + 6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D)
    + 0.214 * Math.sin(2 * Mm) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F);
  const lat = 5.128 * Math.sin(F);
  const eps = 23.439 * D2R;
  const lr = lon * D2R, br = lat * D2R;
  const ra = Math.atan2(Math.sin(lr) * Math.cos(eps) - Math.tan(br) * Math.sin(eps), Math.cos(lr));
  const dec = Math.asin(Math.sin(br) * Math.cos(eps) + Math.cos(br) * Math.sin(eps) * Math.sin(lr));
  const ha = wrap360(localSidereal(date, lonDeg) - ra * R2D);
  const h = horizontal(dec, ha > 180 ? ha - 360 : ha, latDeg);
  // Topocentric parallax lowers the moon by up to ~0.95°.
  const elevation = h.elevation - 0.95 * Math.cos(h.elevation * D2R);
  // Phase from the elongation between sun and moon ecliptic longitudes.
  const T = d / 36525;
  const sunLon = wrap360(280.46646 + 36000.76983 * T + 1.914602 * Math.sin(Ms) + 0.019993 * Math.sin(2 * Ms));
  const elong = wrap360(lon - sunLon);
  const illumination = (1 - Math.cos(elong * D2R)) / 2;
  return { elevation, azimuth: h.azimuth, dir: toDir(elevation, h.azimuth), illumination, phase: elong / 360 };
}
