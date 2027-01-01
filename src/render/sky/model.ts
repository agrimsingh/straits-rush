import { BASE_MIE, LUT_H, LUT_W, buildSkyLut, lutElevation, transmittance } from './atmosphere';
import { moonPosition, sunPosition } from './astro';
import type { MoonPosition, SkyPosition } from './astro';

export type V3 = [number, number, number];
const DEG = Math.PI / 180;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const lum = (c: ArrayLike<number>, i = 0) => 0.2126 * c[i]! + 0.7152 * c[i + 1]! + 0.0722 * c[i + 2]!;
const scale = (c: V3, s: number): V3 => [c[0] * s, c[1] * s, c[2] * s];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const toLum = (c: V3, l: number): V3 => scale(c, l / Math.max(1e-6, lum(c)));

/** Piecewise-linear curve over sun elevation in degrees, interpolated in log space. */
function curve(keys: [number, number][], x: number): number {
  if (x <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [x1, y1] = keys[i]!;
    if (x <= x1) {
      const [x0, y0] = keys[i - 1]!;
      const t = (x - x0) / (x1 - x0);
      return Math.exp(mix(Math.log(y0), Math.log(y1), t));
    }
  }
  return keys[keys.length - 1]![1];
}

/** Mean clear-sky radiance (the compressed night range lives here). */
const SKY_LEVEL: [number, number][] = [[-14, 0.0004], [-10, 0.0045], [-7, 0.0095], [-5, 0.016], [-3, 0.037], [0, 0.11], [5, 0.16], [12, 0.2], [25, 0.24], [45, 0.28], [70, 0.3]];
const EXPOSURE: [number, number][] = [[-10, 5.8], [-7, 5.0], [-5, 4.25], [-3, 3.2], [0, 2.2], [4, 1.85], [8, 1.6], [15, 1.38], [30, 1.16], [55, 1.0]];
/** Direct sun intensity at the ground. */
const SUN_LEVEL: [number, number][] = [[-1.5, 0.0001], [0, 0.12], [2, 0.6], [5, 1.25], [10, 1.95], [18, 2.6], [30, 3.2], [50, 3.8], [75, 4.0]];
/** Sunlight reaching the cloud layer, lingers after ground sunset. */
const CLOUD_SUN: [number, number][] = [[-7, 0.0001], [-5, 0.002], [-3.5, 0.01], [-2, 0.08], [0, 0.45], [3, 1.0], [8, 1.4], [15, 1.5], [30, 1.8], [60, 2.0]];

const CITY_GLOW: V3 = [1.0, 0.9, 0.84];
const NIGHT_ZENITH: V3 = [0.9, 0.9, 1.15];
const MOON_TINT: V3 = [0.72, 0.83, 1.0];
const COOL: V3 = [0.55, 0.95, 1.75], COOL_L = 0.2126 * 0.55 + 0.7152 * 0.95 + 0.0722 * 1.75;
const AMBER: V3 = [1.6, 0.92, 0.45], AMBER_L = 0.2126 * 1.6 + 0.7152 * 0.92 + 0.0722 * 0.45;
const unit = (c: V3): V3 => toLum(c, 1);
// Authored blue hour: deep zenith, clearer blue low down, an afterglow over where the sun set.
const DAY_LOW = unit([0.95, 1.0, 1.08]);
const TW_HIGH = unit([0.03, 0.72, 4.2]);
const TW_LOW = unit([0.42, 1.02, 2.0]);
const AFTER_CORE = unit([2.3, 0.78, 0.2]);
const AFTER_EDGE = unit([1.6, 0.9, 0.6]);
const AFTER_PALE = unit([0.95, 1.02, 0.95]);

/** Blue-hour radiance at one table cell, before scaling by `level`. */
function blueHour(sy: number, az: number, e: number): V3 {
  const low = Math.exp(-sy * 4.6);
  const facing = Math.cos(az * Math.PI);
  // The sun's half of the sky stays brighter; the anti-solar side carries the earth's shadow.
  const side = 1 + 0.42 * facing * (0.35 + 0.65 * low);
  const grad = 0.4 + 1.1 * low * low + 0.5 * low;
  const shadow = 1 - 0.25 * Math.max(0, -facing) * Math.exp(-sy * 12);
  let c = scale(mix3(TW_HIGH, TW_LOW, Math.min(1, low * low + 0.12 * low)), grad * side * shadow);
  // Afterglow low over the sun: amber at the horizon, a pale peach fringe, shrinking as the sun sinks.
  const left = smooth(-9.5, -1.5, e);
  if (left > 0) {
    const a = az / mix(0.2, 0.36, left), h = sy / mix(0.1, 0.26, left);
    const w = Math.exp(-(a * a + h * h) * 1.2) * Math.sqrt(left);
    // Pale band between amber and blue keeps the blend from turning mauve.
    const halo = Math.exp(-(a * a * 0.7 + h * h * 0.45));
    const l0 = grad * side;
    c = mix3(c, scale(AFTER_PALE, l0 * 1.1), 0.6 * halo * left);
    c = mix3(c, scale(mix3(AFTER_EDGE, AFTER_CORE, smooth(0.3, 0.75, w)), l0 * (1 + 0.9 * w)), Math.min(0.94, w * 1.7));
  }
  return c;
}

export interface SkyInput {
  hours: number; dayOfYear: number;
  cloudCover: number; overcast: number; rain: number; haze: number;
}

export interface SkyState {
  sun: SkyPosition;
  moon: MoonPosition;
  /** Radiance table, same layout as atmosphere LUT. */
  table: Float32Array;
  lightDir: V3;
  lightColor: V3;
  lightIntensity: number;
  night: number;
  exposure: number;
  sky: V3;
  horizon: V3;
  sunGlow: V3;
  glowDir: V3;
  discColor: V3;
  cloudLightDir: V3;
  cloudSun: V3;
  cloudTop: V3;
  cloudBottom: V3;
  cityGlow: V3;
  /** 0..1 how strongly cloud sunlight is weighted to the sun's side. */
  sunSide: number;
  /** Diurnal convection 0..1, highest mid-afternoon. */
  convection: number;
  overcast: number;
  cover: number;
  fogDensity: number;
  /** 0..1 depth haze added between buildings after dusk. */
  duskHaze: number;
  /** 0..1 how far near and mid haze is held back in clear daylight. */
  crisp: number;
}

export const GLOW_G = 0.72;
export const GLOW_WIDE = 0.3;
const hg = (c: number, g: number) => (1 - g * g) / (4 * Math.PI) / (1 + g * g - 2 * g * c) ** 1.5;
export function glowPhase(c: number) { return 0.5 * (hg(c, GLOW_G) + hg(c, GLOW_WIDE)); }

function normalize3(v: V3): V3 { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

function clampElevation(p: SkyPosition, minDeg: number): V3 {
  const el = Math.max(p.elevation, minDeg * DEG);
  const c = Math.cos(el);
  return [Math.sin(p.azimuth) * c, Math.sin(el), -Math.cos(p.azimuth) * c];
}

const LUT_STEP = 0.2; // degrees of sun elevation between table rebuilds
let cacheKey = '';
const raw = new Float32Array(LUT_W * LUT_H * 3);
const table = new Float32Array(LUT_W * LUT_H * 3);

const rowWeight = new Float32Array(LUT_H);
const colWeight = new Float32Array(LUT_W);
for (let j = 0; j < LUT_H; j++) {
  const v = j / (LUT_H - 1);
  // cosine-weighted solid angle per row
  rowWeight[j] = Math.sin(lutElevation(v)) * Math.cos(lutElevation(v)) * (v + 0.02);
}
for (let i = 0; i < LUT_W; i++) colWeight[i] = Math.sqrt(i / (LUT_W - 1)) + 0.05;

function tableMean(t: Float32Array): V3 {
  let r = 0, g = 0, b = 0, w = 0;
  for (let j = 0; j < LUT_H; j++) for (let i = 0; i < LUT_W; i++) {
    const k = (j * LUT_W + i) * 3, wt = rowWeight[j]! * colWeight[i]!;
    r += t[k]! * wt; g += t[k + 1]! * wt; b += t[k + 2]! * wt; w += wt;
  }
  return [r / w, g / w, b / w];
}

/** Sunlight colour from transmittance, white-balanced partway as a camera would. */
function sunTint(altKm: number, elDeg: number, mie: number): V3 {
  const T = transmittance(altKm, Math.sin(Math.max(elDeg, 1.2) * DEG), mie, [0, 0, 0]) as V3;
  const c: V3 = [T[0] / 0.93, T[1] / 0.87, T[2] / 0.78];
  const n = toLum([c[0], Math.max(c[1], c[0] * 0.42), Math.max(c[2], c[0] * 0.16)], 1);
  return mix3([1, 1, 1], n, 0.85);
}

export function evaluateSky(inp: SkyInput): SkyState {
  const sun = sunPosition(inp.hours, inp.dayOfYear);
  const moon = moonPosition(inp.hours, inp.dayOfYear);
  const e = sun.elevation / DEG;
  const haze = Math.max(0.2, Math.min(4, inp.haze));
  const rain = clamp01(inp.rain);
  // Weather may raise haze together with rain; avoid counting it twice.
  const dryHaze = mix(haze, Math.min(haze, 1.2), rain);
  const mie = BASE_MIE * (Math.round((0.5 + 0.5 * Math.min(dryHaze, 3.5)) * 8) / 8);
  const overcast = clamp01(Math.max(inp.overcast, rain * 0.9));
  // Tropical cumulus build through the afternoon and thin overnight.
  const convection = 0.5 + 0.5 * Math.cos(((inp.hours - 15.5) / 24) * 2 * Math.PI);
  const fair = inp.cloudCover * mix(0.72, 1.05, convection);
  const cover = clamp01(Math.max(mix(fair, inp.cloudCover, smooth(0.7, 0.95, inp.cloudCover)), overcast));

  const q = Math.round(Math.max(-7, e) / LUT_STEP);
  const key = `${q}|${mie}`;
  if (key !== cacheKey) { buildSkyLut(q * LUT_STEP * DEG, mie, raw); cacheKey = key; }

  const level = curve(SKY_LEVEL, e);
  const rawL = Math.max(1e-12, lum(tableMean(raw)));
  const gain = level / rawL;
  const twilight = smooth(3, -4, e);
  const lowSun = smooth(22, 4, e);
  const dayNeutral = 0.3 * smooth(8, 25, e);

  // Night sky: light pollution low, slightly cool grey overhead.
  // The visible sky deepens after dusk; the ambient level published to consumers holds.
  const deep = mix(1, 0.36, smooth(-8, -14, e));
  const glowLow = toLum(mix3(CITY_GLOW, NIGHT_ZENITH, 0.35), 0.008 * deep * (1 + 0.8 * overcast));
  const glowHigh = toLum(mix3(NIGHT_ZENITH, CITY_GLOW, 0.5 * overcast), 0.0052 * deep * (1 + 1.0 * overcast));
  const nightAmt = smooth(-1, -8, e);

  const occlu = level * mix(1.6, 0.62, rain);
  const overcastTint = toLum(mix3([0.93, 0.98, 1.06], [1.0, 0.9, 0.82], smooth(10, 0, e) * 0.4), 1);
  const deck: V3 = scale(overcastTint, occlu);
  const deckW = smooth(0.2, 0.8, overcast);

  for (let j = 0; j < LUT_H; j++) {
    const el = lutElevation(j / (LUT_H - 1));
    const sy = Math.sin(el);
    const g = Math.exp(-sy * 9);
    const ng = scale(mix3(glowHigh, glowLow, g), nightAmt);
    // CIE overcast: zenith about three times the horizon, softened.
    const cie = 0.72 + 0.5 * sy;
    for (let i = 0; i < LUT_W; i++) {
      const k = (j * LUT_W + i) * 3;
      let c: V3 = [raw[k]! * gain, raw[k + 1]! * gain, raw[k + 2]! * gain];
      // Compress the circumsolar peak so it cannot blow out bloom or IBL.
      let l = lum(c);
      const knee = level * 2.6;
      if (l > knee) c = scale(c, (knee + (l - knee) / (1 + (l - knee) / (level * 2.5))) / l);
      // Ease the cyan cast of the low daytime sky.
      if (dayNeutral > 0) { l = lum(c); c = mix3(c, scale(DAY_LOW, l), dayNeutral * (0.1 + 0.9 * Math.exp(-sy * 4))); }
      // Golden hour: keep the sky cool and neutral except in a wedge around the sun.
      const sector = (i / (LUT_W - 1)) ** 1.5; // 0..1 over 180 degrees
      const near = 1 - smooth(0.05, 0.5, sector);
      const wedge = (1 - smooth(0.03, 0.4, sector)) * Math.exp(-sy * 3.5);
      l = lum(c);
      const goldAmt = smooth(24, 4, e) * smooth(-3, 1, e);
      c = mix3(c, scale(COOL, l / COOL_L), goldAmt * 0.7 * (1 - wedge * 0.9));
      c = mix3(c, scale(AMBER, l / AMBER_L), goldAmt * wedge * 0.9);
      c = scale(c, 1 + 0.5 * goldAmt * wedge);
      // Below the horizon the physical table is murky; lean on an authored blue hour.
      if (twilight > 0) c = mix3(c, scale(blueHour(sy, sector, e), level), twilight * 0.92);
      c = mix3(c, scale(deck, cie * (1 + 0.25 * near * lowSun)), deckW);
      c = add(c, ng);
      table[k] = c[0]; table[k + 1] = c[1]; table[k + 2] = c[2];
    }
  }
  const clearSky = tableMean(table);

  // Direct light.
  const sunI = curve(SUN_LEVEL, e) * smooth(-1.2, 1.0, e) * (1 + 0.25 * smooth(35, 15, e) * smooth(0, 8, e));
  const cloudBlock = mix(1, 0.82, smooth(0.3, 0.9, cover)) * (1 - 0.97 * smooth(0.1, 0.75, overcast));
  const golden = smooth(38, 14, e);
  const tint = toLum(mul(sunTint(0.1, e, mie), mix3([1.015, 1.0, 0.975], [1.06, 0.94, 0.76], golden)), 1);
  const useSun = e > -3.5;
  const moonUp = smooth(0, 12, moon.elevation / DEG);
  let lightDir: V3, lightColor: V3, lightIntensity: number;
  if (useSun) {
    lightDir = clampElevation(sun, 4);
    lightColor = tint;
    lightIntensity = sunI * cloudBlock;
  } else {
    // When the moon is down a faint fixed city-bounce key keeps shapes readable.
    lightDir = normalize3(mix3(normalize3([0.45, 0.8, 0.4]), clampElevation(moon, 28), moonUp));
    lightColor = toLum(MOON_TINT, 1);
    lightIntensity = (0.015 + 0.07 * moonUp * moon.illumination) * smooth(-4, -9, e) * mix(1, 0.4, overcast);
  }

  // Cloud lighting.
  let cloudLightDir: V3, cloudSun: V3;
  if (e > -7.5) {
    cloudLightDir = clampElevation(sun, 1.5);
    let ct = sunTint(1.0, e + 2.5, mie);
    ct = mix3(ct, toLum([1, 0.7, 0.52], 1), smooth(2, -3, e) * 0.5);
    ct = toLum(mul(ct, mix3([1, 1, 1], [1.0, 1.0, 0.8], smooth(14, 4, e))), 1);
    cloudSun = scale(ct, curve(CLOUD_SUN, e) * smooth(-7.5, -5.5, e) * mix(1, 0.25, deckW));
  } else {
    cloudLightDir = clampElevation(moon, 15);
    cloudSun = scale(lightColor, 0.012 * moonUp * moon.illumination * smooth(-8, -11, e));
  }
  const dayAmt = smooth(-3, 12, e);
  // Ambient inside clouds: sky from above, ground bounce (or city glow) from below.
  const skyL = lum(clearSky);
  let cloudTop = scale(mix3(clearSky, [skyL, skyL, skyL], mix(0.05, 0.3, dayAmt)), mix(0.42, 1.0, dayAmt) * mix(0.85, 1, smooth(4, 20, e)));
  const bounce = scale(mul(tint, [1.0, 0.86, 0.7]), sunI * Math.max(0.1, Math.sin(sun.elevation)) * 0.035);
  let cloudBottom = add(scale(mix3(clearSky, [skyL, skyL, skyL], mix(0.1, 0.5, dayAmt)), mix(0.2, 0.55, dayAmt)), bounce);
  const city = toLum([0.95, 0.88, 0.85], 0.0045 * nightAmt * deep);
  cloudBottom = add(cloudBottom, scale(city, 0.25));
  cloudTop = add(cloudTop, scale(city, 0.1));
  // Overcast decks diffuse the direct light into the ambient terms.
  const diffuseAdd = (sunI * Math.max(0.15, Math.sin(sun.elevation))) * 0.09 * deckW;
  const deckAmb = add(scale(deck, 1.1), scale(overcastTint, diffuseAdd));
  const gloom = mix(1.08, 0.5, rain);
  cloudTop = mix3(cloudTop, add(scale(deckAmb, 1.3 * gloom), scale(city, 0.8)), deckW);
  cloudBottom = mix3(cloudBottom, add(scale(deckAmb, 0.8 * gloom), scale(city, 1.4)), deckW);

  // Average of clear sky and cloud for consumers of env.skyColor.
  const coverage = clamp01(0.85 * cover + 0.15 * deckW);
  const cloudAvg = add(add(scale(cloudSun, 0.32), scale(cloudTop, 0.45)), scale(cloudBottom, 0.5));
  const sky = scale(mix3(clearSky, cloudAvg, coverage * 0.8), 1 / deep);

  // Horizon: mean of a low band, excluding the hot solar sector that the glow term carries.
  const glowDir: V3 = normalize3([sun.x, Math.max(0, sun.y) * 0.8 + 0.02, sun.z]);
  let base: V3 = [0, 0, 0], bw = 0;
  const row0 = 5, row1 = 9;
  const band = (i: number): V3 => {
    const c: V3 = [0, 0, 0];
    for (let j = row0; j <= row1; j++) for (let q = 0; q < 3; q++) c[q]! += table[(j * LUT_W + i) * 3 + q]! / (row1 - row0 + 1);
    return c;
  };
  for (let i = LUT_W >> 1; i < LUT_W; i++) { base = add(base, scale(band(i), colWeight[i]!)); bw += colWeight[i]!; }
  base = scale(base, 1 / bw);
  const nearIdx = 12;
  const azN = (nearIdx / (LUT_W - 1)) ** 1.5 * Math.PI;
  const elN = lutElevation(7 / (LUT_H - 1));
  const cN = Math.cos(azN) * Math.cos(elN) * Math.hypot(glowDir[0], glowDir[2]) + Math.sin(elN) * glowDir[1];
  const cB = Math.sin(elN) * glowDir[1] - 0.5 * Math.hypot(glowDir[0], glowDir[2]);
  const hot = band(nearIdx);
  const dPh = Math.max(0.02, glowPhase(cN) - glowPhase(cB));
  let sunGlow: V3 = [Math.max(0, hot[0] - base[0]) / dPh, Math.max(0, hot[1] - base[1]) / dPh, Math.max(0, hot[2] - base[2]) / dPh];
  const glowL = lum(sunGlow);
  sunGlow = scale(mix3(sunGlow, toLum(mix3([1.5, 0.94, 0.55], AFTER_CORE, smooth(0, -4, e)), glowL), 0.6 * lowSun + 0.3 * smooth(0, -4, e)), 0.9 * (1 - 0.8 * deckW) * smooth(-8, -2, e));
  const peak = lum(sunGlow) * glowPhase(1);
  const capL = level * 4.5;
  if (peak > capL) sunGlow = scale(sunGlow, capL / peak);

  let horizon: V3 = add(base, [glowPhase(cB) * -sunGlow[0], glowPhase(cB) * -sunGlow[1], glowPhase(cB) * -sunGlow[2]]);
  horizon = [Math.max(horizon[0], base[0] * 0.5), Math.max(horizon[1], base[1] * 0.5), Math.max(horizon[2], base[2] * 0.5)];
  const hl = lum(horizon);
  horizon = toLum(mix3(horizon, cloudAvg, coverage * 0.5), mix(hl, lum(cloudAvg), coverage * 0.45));

  const exposure = Math.min(8, curve(EXPOSURE, e) * (1 + (0.5 * deckW * (1 - rain) + 0.3 * rain) * dayAmt));
  const disc = scale(tint, (16 / exposure) * mix(0.45, 1, smooth(0, 15, e)) * smooth(-1.5, 0.5, e) * (1 - deckW));

  // Extinction per metre at sea level in fair weather, thickened by haze and rain.
  const fogDensity = 0.00005 * dryHaze * Math.max(1, dryHaze) ** 1.1 * (1 + 0.8 * deckW) * (1 + 9 * rain * rain + 3 * rain);

  return {
    sun, moon, table, lightDir, lightColor, lightIntensity,
    night: smooth(5, -6.5, e), exposure, sky, horizon, sunGlow, glowDir, discColor: disc,
    cloudLightDir, cloudSun, cloudTop, cloudBottom, overcast, cover, fogDensity,
    cityGlow: scale(city, 1.6 * (1 - deckW)),
    sunSide: smooth(18, 3, e) * (1 - deckW),
    convection,
    crisp: smooth(0, 10, e) * (1 - smooth(1.5, 3, haze)) * (1 - deckW) * (1 - rain),
    duskHaze: smooth(2, -4, e) * mix(1, 0.5, smooth(-8, -13, e)) * (1 - rain),
  };
}
