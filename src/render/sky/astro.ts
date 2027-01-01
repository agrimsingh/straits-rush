/** Solar and lunar positions for central Singapore. Pure functions, no three.js dependency. */

const DEG = Math.PI / 180;
export const LATITUDE_DEG = 1.283;
export const LONGITUDE_DEG = 103.853;
const TZ_MERIDIAN_DEG = 120;

/** Reference year used to anchor the moon phase to dayOfYear. */
const REF_YEAR = 2026;

export interface SkyPosition {
  /** Unit vector toward the body: +X east, +Y up, -Z north. */
  x: number;
  y: number;
  z: number;
  /** Apparent elevation above the horizon in radians. */
  elevation: number;
  /** Compass azimuth in radians, clockwise from north. */
  azimuth: number;
}

interface SolarTerms { decl: number; eqTime: number; lon: number }

/** NOAA low-precision solar terms. eqTime in minutes. */
function solarTerms(dayOfYear: number, hours: number): SolarTerms {
  const g = (2 * Math.PI / 365) * (dayOfYear - 1 + (hours - 12) / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  // Mean ecliptic longitude (equinox near day 80).
  const lon = ((dayOfYear - 80) / 365.2422) * 2 * Math.PI;
  return { decl, eqTime, lon };
}

/** Atmospheric refraction (Bennett), faded out below the horizon so the curve stays continuous. */
function refraction(el: number): number {
  const e = el / DEG;
  const ec = Math.max(e, -1);
  const r = 1.02 / Math.tan((ec + 10.3 / (ec + 5.11)) * DEG) / 60;
  const fade = Math.min(1, Math.max(0, (e + 4) / 3));
  return Math.max(0, r) * fade * DEG;
}

function horizontal(hourAngle: number, decl: number): SkyPosition {
  const lat = LATITUDE_DEG * DEG;
  const sl = Math.sin(lat), cl = Math.cos(lat), sd = Math.sin(decl), cd = Math.cos(decl);
  const up = sl * sd + cl * cd * Math.cos(hourAngle);
  const east = -cd * Math.sin(hourAngle);
  const north = cl * sd - sl * cd * Math.cos(hourAngle);
  const el0 = Math.asin(Math.max(-1, Math.min(1, up)));
  const el = Math.min(Math.PI / 2, el0 + refraction(el0));
  let az = Math.atan2(east, north);
  if (az < 0) az += 2 * Math.PI;
  const ch = Math.cos(el);
  return { x: Math.sin(az) * ch, y: Math.sin(el), z: -Math.cos(az) * ch, elevation: el, azimuth: az };
}

function sunHourAngle(hours: number, eqTime: number): number {
  const solarMin = hours * 60 + eqTime + 4 * (LONGITUDE_DEG - TZ_MERIDIAN_DEG);
  return (solarMin / 4 - 180) * DEG;
}

/** Clock time (SGT hours) of local solar noon. */
export function solarNoon(dayOfYear: number): number {
  const { eqTime } = solarTerms(dayOfYear, 13);
  return 12 - (eqTime + 4 * (LONGITUDE_DEG - TZ_MERIDIAN_DEG)) / 60;
}

/**
 * Apparent sun position in Singapore.
 * @param hours Singapore local time in hours (0..24).
 * @param dayOfYear 1..366.
 */
export function sunPosition(hours: number, dayOfYear = 80): SkyPosition {
  const t = solarTerms(dayOfYear, hours);
  return horizontal(sunHourAngle(hours, t.eqTime), t.decl);
}

export interface MoonPosition extends SkyPosition {
  /** 0 new, 0.5 full. */
  phase: number;
  /** Illuminated fraction 0..1. */
  illumination: number;
}

/** Low-precision moon (mean elements, main periodic term) anchored to the 2000-01-06 new moon. */
export function moonPosition(hours: number, dayOfYear = 80, year = REF_YEAR): MoonPosition {
  const days = (Date.UTC(year, 0, 1) - Date.UTC(2000, 0, 1, 12)) / 86400000 + (dayOfYear - 1) + (hours - 8) / 24;
  const t = solarTerms(dayOfYear, hours);
  let elong = 2 * Math.PI * (((days - 5.2597) / 29.530589) % 1);
  const anom = (134.963 + 13.064993 * days) * DEG;
  elong += 6.289 * DEG * Math.sin(anom);
  const phase = (((elong / (2 * Math.PI)) % 1) + 1) % 1;
  const lon = t.lon + elong;
  const argLat = (93.272 + 13.22935 * days) * DEG;
  const latE = 5.128 * DEG * Math.sin(argLat);
  const obl = 23.44 * DEG;
  const decl = Math.asin(Math.sin(latE) * Math.cos(obl) + Math.cos(latE) * Math.sin(obl) * Math.sin(lon));
  const raOff = (l: number) => Math.atan2(Math.cos(obl) * Math.sin(l), Math.cos(l));
  const ha = sunHourAngle(hours, t.eqTime) - (raOff(lon) - raOff(t.lon));
  const p = horizontal(ha, decl);
  return { ...p, phase, illumination: 0.5 - 0.5 * Math.cos(elong) };
}
