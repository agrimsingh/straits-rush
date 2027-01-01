/**
 * Single-scattering atmosphere in the spirit of Hillaire 2020, with an isotropic multiple
 * scattering term. Evaluated on the CPU into a small sky-view table so the values written to
 * `env` and the pixels drawn in the sky come from the same numbers.
 * Units: kilometres, radiance per unit of solar irradiance.
 */

const RG = 6360;
const RT = 6460;
const H_R = 8;
const H_M = 1.4;
const RAY = [5.802e-3, 13.558e-3, 33.1e-3] as const;
const OZONE = [0.9e-3, 1.881e-3, 0.085e-3] as const;
/** Humid tropical aerosol: several times the clear-air Hillaire value. */
export const BASE_MIE = 0.018;

export const LUT_W = 48;
export const LUT_H = 32;
const VIEW_ALT = 0.15;

const TW = 96, TH = 24;
let transTable: Float32Array | null = null;
let tableMie = -1;

function ozone(h: number) { return Math.max(0, 1 - Math.abs(h - 25) / 15); }

function distToTop(r: number, mu: number) {
  const b = r * mu;
  return -b + Math.sqrt(Math.max(0, b * b - (r * r - RT * RT)));
}

function marchDepth(r: number, mu: number, mie: number, out: number[]) {
  const len = distToTop(r, mu);
  const n = 40, ds = len / n;
  let a = 0, m = 0, o = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * ds;
    const h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG);
    a += Math.exp(-h / H_R); m += Math.exp(-h / H_M); o += ozone(h);
  }
  for (let c = 0; c < 3; c++) out[c] = Math.exp(-(RAY[c]! * a + mie * 1.08 * m + OZONE[c]! * o * 1.6) * ds);
}

// mu mapping concentrated near the horizon
const muToU = (mu: number) => 0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.abs(mu));
const uToMu = (u: number) => { const s = u * 2 - 1; return s * Math.abs(s); };

function ensureTable(mie: number) {
  if (transTable && Math.abs(mie - tableMie) < 1e-5) return transTable;
  transTable ??= new Float32Array(TW * TH * 3);
  const o = [0, 0, 0];
  for (let j = 0; j < TH; j++) {
    const v = j / (TH - 1);
    const h = 60 * v * v;
    const r = RG + h;
    const muH = -Math.sqrt(1 - (RG * RG) / (r * r));
    for (let i = 0; i < TW; i++) {
      const mu = uToMu(i / (TW - 1));
      marchDepth(r, Math.max(mu, muH + 1e-4), mie, o);
      const vis = Math.min(1, Math.max(0, (mu - muH + 0.006) / 0.012));
      const k = (j * TW + i) * 3;
      for (let c = 0; c < 3; c++) transTable[k + c] = o[c]! * vis;
    }
  }
  tableMie = mie;
  return transTable;
}

export function transmittance(h: number, mu: number, mie: number, out: number[]): number[] {
  const t = ensureTable(mie);
  const fx = Math.min(TW - 1.001, Math.max(0, muToU(Math.max(-1, Math.min(1, mu))) * (TW - 1)));
  const fy = Math.min(TH - 1.001, Math.sqrt(Math.min(60, Math.max(0, h)) / 60) * (TH - 1));
  const x = fx | 0, y = fy | 0, ax = fx - x, ay = fy - y;
  const k = (y * TW + x) * 3;
  for (let c = 0; c < 3; c++) {
    const p = k + c;
    const a = t[p]! + (t[p + 3]! - t[p]!) * ax;
    const b = t[p + TW * 3]! + (t[p + TW * 3 + 3]! - t[p + TW * 3]!) * ax;
    out[c] = a + (b - a) * ay;
  }
  return out;
}

/** Elevation (radians) for a table row coordinate v in 0..1. Matches the GLSL lookup. */
export const lutElevation = (v: number) => v * v * (Math.PI / 2);

export function miePhase(c: number, g: number) {
  const g2 = g * g;
  return (3 / (8 * Math.PI)) * ((1 - g2) * (1 + c * c)) / ((2 + g2) * Math.pow(1 + g2 - 2 * g * c, 1.5));
}

/**
 * Fills `out` (LUT_W x LUT_H x 3). Column = azimuth from the sun (0..pi), row = elevation.
 */
export function buildSkyLut(sunEl: number, mie: number, out: Float32Array): void {
  ensureTable(mie);
  // The single-scatter model collapses too early in twilight; clamping keeps plausible chroma.
  const el = Math.max(sunEl, -7 * DEG_R);
  const sx = Math.cos(el), sy = Math.sin(el);
  const r0 = RG + VIEW_ALT;
  const T = [0, 0, 0], Tm = [0, 0, 0];
  const steps = 14;
  // Multiple scattering source: light that has already been scattered in the upper air.
  const msC = [0, 0, 0];
  const dayW = Math.min(1, Math.max(0, (el / DEG_R + 2) / 14));
  transmittance(4, Math.max(sy, 0.02) + 0.1, mie, Tm);
  const twC = [0.42, 0.62, 1.0], dayC = [0.95, 1.0, 1.0];
  for (let c = 0; c < 3; c++) msC[c] = twC[c]! + (dayC[c]! * Tm[c]! - twC[c]!) * dayW;
  const msBase = (0.04 + 0.05 * Math.max(0, sy)) * 1.0;
  for (let j = 0; j < LUT_H; j++) {
    const e = lutElevation(j / (LUT_H - 1)) + 0.002;
    const dy = Math.sin(e), ch = Math.cos(e);
    const len = Math.min(distToTop(r0, dy), 500);
    for (let i = 0; i < LUT_W; i++) {
      const az = (i / (LUT_W - 1)) ** 1.5 * Math.PI;
      const dx = Math.cos(az) * ch, dz = Math.sin(az) * ch;
      const cosT = dx * sx + dy * sy;
      const pr = (3 / (16 * Math.PI)) * (1 + cosT * cosT);
      const pm = 0.65 * miePhase(cosT, 0.8) + 0.35 * miePhase(cosT, 0.45);
      let lr = 0, lg = 0, lb = 0, tr = 1, tg = 1, tb = 1;
      let prev = 0;
      for (let s = 0; s < steps; s++) {
        const f = (s + 1) / steps;
        const next = len * f * f;
        const ds = next - prev, t = prev + ds * 0.4;
        prev = next;
        const px = dx * t, py = r0 + dy * t, pz = dz * t;
        const r = Math.sqrt(px * px + py * py + pz * pz);
        const h = Math.max(0, r - RG);
        const dR = Math.exp(-h / H_R), dM = Math.exp(-h / H_M), dO = ozone(h) * 1.6;
        const mu = (px * sx + py * sy) / r;
        transmittance(h, mu, mie, T);
        // crude multi-scatter: softer, wider than direct light
        const ms = msBase;
        const mS = mie * dM, mE = mS * 1.08;
        const eR = RAY[0] * dR * pr + mS * pm, eR2 = RAY[1] * dR * pr + mS * pm, eR3 = RAY[2] * dR * pr + mS * pm;
        const x0 = RAY[0] * dR + mE + OZONE[0] * dO;
        const x1 = RAY[1] * dR + mE + OZONE[1] * dO;
        const x2 = RAY[2] * dR + mE + OZONE[2] * dO;
        const i0 = eR * T[0]! + (RAY[0] * dR + mS * 0.8) * ms * msC[0]!;
        const i1 = eR2 * T[1]! + (RAY[1] * dR + mS * 0.8) * ms * msC[1]!;
        const i2 = eR3 * T[2]! + (RAY[2] * dR + mS * 0.8) * ms * msC[2]!;
        const a0 = Math.exp(-x0 * ds), a1 = Math.exp(-x1 * ds), a2 = Math.exp(-x2 * ds);
        lr += tr * i0 * (1 - a0) / x0; lg += tg * i1 * (1 - a1) / x1; lb += tb * i2 * (1 - a2) / x2;
        tr *= a0; tg *= a1; tb *= a2;
      }
      const k = (j * LUT_W + i) * 3;
      out[k] = lr; out[k + 1] = lg; out[k + 2] = lb;
    }
  }
}

const DEG_R = Math.PI / 180;
