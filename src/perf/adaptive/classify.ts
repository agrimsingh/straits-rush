/** Pure GPU/device classification. Scores are relative to the reference medium device (Apple M2 / Radeon 780M = 1.0). */
import { QUALITY_PRESETS, QUALITY_TIERS, type QualityTier } from '../../core/quality';
import { tierBudget, type BudgetTier } from '../budgets';

export type GpuVendor = 'apple' | 'intel' | 'amd' | 'nvidia' | 'qualcomm' | 'arm' | 'imgtec' | 'samsung' | 'software' | 'virtual' | 'unknown';
export type GpuKind = 'integrated' | 'discrete' | 'mobile' | 'software' | 'virtual' | 'unknown';

export interface GpuClass {
  vendor: GpuVendor;
  kind: GpuKind;
  /** Normalised model label, useful for diagnostics. */
  model: string;
  /** Relative throughput; reference medium device = 1. */
  score: number;
  /** 1 = exact model, ~0.5 = family guess, 0.2 = masked or unknown. */
  confidence: number;
}

/**
 * Minimum effective score for each tier. High and ultra follow the measured cost of a median race
 * (about 25 GPU ms on medium at score 1, times the tier's `work` and the pixels its cap allows), so that
 * such a race stays near 60 fps. Medium stays at 0.8 to keep ordinary laptops on it.
 */
export const TIER_THRESHOLDS: Record<QualityTier, number> = { low: 0, medium: 0.8, high: 2.6, ultra: 5 };

export function tierForScore(score: number): QualityTier {
  let t: QualityTier = 'low';
  for (const q of QUALITY_TIERS) if (score >= TIER_THRESHOLDS[q]) t = q;
  return t;
}
export const tierIndex = (t: QualityTier) => QUALITY_TIERS.indexOf(t);
export const minTier = (a: QualityTier, b: QualityTier): QualityTier => (tierIndex(a) <= tierIndex(b) ? a : b);
export const higherTier = (t: QualityTier): QualityTier | null => QUALITY_TIERS[tierIndex(t) + 1] ?? null;
export const lowerTier = (t: QualityTier): QualityTier | null => QUALITY_TIERS[tierIndex(t) - 1] ?? null;

const g = (vendor: GpuVendor, kind: GpuKind, model: string, score: number, confidence = 1): GpuClass => ({ vendor, kind, model, score: Math.round(score * 100) / 100, confidence });
const table = <T>(rows: [RegExp, T][], s: string): T | undefined => rows.find(([r]) => r.test(s))?.[1];

function apple(s: string): GpuClass {
  if (/paravirtual/.test(s)) return g('apple', 'virtual', 'Apple Paravirtual', 2, 0.4);
  let m = s.match(/apple m(\d+)\s*(pro|max|ultra)?/);
  if (m) {
    const gen = Number(m[1]), v = m[2] ?? '';
    const base = [0, 0.8, 1, 1.25, 1.5, 1.9, 2.3][gen] ?? (gen > 6 ? 2.5 : 0.8);
    const k = v === 'pro' ? (gen === 3 ? 1.6 : 2) : v === 'max' ? 3.8 : v === 'ultra' ? 6 : 1;
    return g('apple', 'integrated', `Apple M${gen}${v ? ' ' + v[0].toUpperCase() + v.slice(1) : ''}`, base * k, gen > 5 ? 0.7 : 1);
  }
  m = s.match(/apple a(\d+)/);
  if (m) {
    const n = Number(m[1]);
    return g('apple', 'mobile', `Apple A${n}`, n <= 12 ? 0.2 : n <= 14 ? 0.35 : n <= 16 ? 0.5 : 0.7);
  }
  return g('apple', 'unknown', 'Apple GPU', 1, 0.2);
}

function nvidia(s: string): GpuClass {
  if (/tegra/.test(s)) return g('nvidia', 'mobile', 'Tegra', 0.4);
  let v = 0, model = 'NVIDIA', conf = 1, m: RegExpMatchArray | null;
  if ((m = s.match(/rtx\s*(\d)0(\d\d)(\s*ti)?(\s*super)?/))) {
    const gen = Number(m[1]), cls = Number(m[2]);
    const genK = ({ 2: 0.8, 3: 1, 4: 1.3, 5: 1.55 } as Record<number, number>)[gen] ?? (gen > 5 ? 1.7 : 0.8);
    const clsK = ({ 50: 1.9, 60: 2.8, 70: 4, 80: 5.5, 90: 7, 95: 8.5 } as Record<number, number>)[cls] ?? 2.5;
    v = clsK * genK * (m[3] ? 1.15 : 1) * (m[4] ? 1.1 : 1); model = `RTX ${gen}0${m[2]}${m[3] ? ' Ti' : ''}${m[4] ? ' Super' : ''}`;
  } else if ((m = s.match(/gtx\s*(\d{3,4})(\s*ti)?(\s*super)?/))) {
    const n = Number(m[1]);
    const t: Record<number, number> = { 1650: 1.2, 1660: 2, 1050: 0.85, 1060: 1.6, 1070: 2.3, 1080: 2.8, 950: 0.8, 960: 0.95, 970: 1.5, 980: 1.8 };
    v = (t[n] ?? (n >= 1000 ? 1.2 : n % 100 >= 80 ? 1.0 : 0.7)) * (m[2] ? 1.15 : 1) * (m[3] ? 1.1 : 1);
    model = `GTX ${n}`;
  } else if ((m = s.match(/\bmx\s*(\d)(\d)\d/))) { v = 0.2 + Number(m[1]) * 0.1 + (Number(m[2]) >= 5 ? 0.1 : 0); model = m[0].toUpperCase(); }
  else if ((m = s.match(/rtx\s*a(\d)(\d)00|(\d)000s? ada/))) { const c = Number(m[1] ?? m[3]); v = 1 + c * 0.9 + (m[3] ? 1 : 0); model = m[0].toUpperCase(); conf = 0.7; }
  else if (/\bgt\s*\d{3,4}|geforce \d{3}m?\b|geforce 9\d\dm/.test(s)) { v = 0.45; model = 'GeForce GT'; }
  else if (/titan|rtx/.test(s)) { v = 3; model = 'RTX'; conf = 0.6; }
  else if (/quadro|\bt\d{3,4}\b/.test(s)) { v = 1.2; model = 'Quadro'; conf = 0.5; }
  else { v = 1.3; conf = 0.4; }
  if (/laptop|max-q|mobile/.test(s)) { v *= 0.75; model += ' Laptop'; }
  // Firefox reports a representative model ("GTX 980, or similar").
  if (/or similar/.test(s)) { conf = 0.5; v = Math.min(Math.max(v, 1.2), 2.5); }
  return g('nvidia', 'discrete', model, v, conf);
}

function amd(s: string): GpuClass {
  let m: RegExpMatchArray | null;
  if ((m = s.match(/rx\s*(\d)(\d)(\d)0\s*(xtx|xt|gre)?\s*(m|s)?\b/))) {
    const gen = Number(m[1]), cls = Number(m[2]);
    let v: number;
    if (gen === 9) v = (cls >= 7 ? 6 : 4.5) * (m[4]?.startsWith('xt') ? 1.3 : 1);
    else {
      const k = ({ 5: 0.75, 6: 1, 7: 1.3 } as Record<number, number>)[gen] ?? 1.3;
      v = (({ 3: 0.9, 4: 1.4, 5: 1.9, 6: 2.8, 7: 3.8, 8: 5, 9: 6 } as Record<number, number>)[cls] ?? 2.5) * k * (m[4] ? (m[4] === 'gre' ? 0.95 : 1.12) : 1);
    }
    if (m[5]) v *= 0.75;
    return g('amd', 'discrete', m[0].toUpperCase(), v);
  }
  if ((m = s.match(/rx\s*([45])(\d)0/))) return g('amd', 'discrete', `RX ${m[1]}${m[2]}0`, [1.5, 1.3, 1.15, 0.6][Math.min(3, 9 - Number(m[2]))]);
  // RX Vega 10 and 11 are Ryzen integrated parts; Mesa's `vega10` codename is the discrete chip.
  if (/radeon vii/.test(s) || (/rx vega/.test(s) && !/rx vega\s*(\d|1[0-2])\b/.test(s))) return g('amd', 'discrete', 'Radeon RX Vega', 2.3);
  if ((m = s.match(/\b(8\d{3})s\b/))) return g('amd', 'integrated', `Radeon ${m[1]}S`, m[1] === '8060' ? 3.5 : 3);
  if ((m = s.match(/\b([6-9])(\d)0m\b/))) {
    const key = m[1] + m[2];
    const t: Record<string, number> = { 61: 0.3, 66: 0.6, 68: 0.9, 74: 0.55, 76: 0.8, 78: 1, 82: 0.6, 84: 0.7, 86: 0.95, 88: 1.1, 89: 1.25 };
    return g('amd', 'integrated', `Radeon ${key}0M`, t[key] ?? 1.2, t[key] ? 1 : 0.6);
  }
  if (/vega/.test(s)) { m = s.match(/vega\s*(\d+)/); const n = m ? Number(m[1]) : 8; return g('amd', n > 12 ? 'discrete' : 'integrated', `Vega ${n}`, n > 40 ? 2.4 : n > 12 ? 1.1 : n >= 6 ? 0.45 : 0.3); }
  const mesa = table<number>([[/navi4/, 5], [/navi3[12]/, 5], [/navi3/, 3.5], [/navi2[12]|sienna|navy/, 3.5], [/navi23|dimgrey/, 2.6], [/navi/, 2], [/strix_halo|gfx1151/, 3.2], [/gfx115|strix|krackan/, 1.1], [/gfx1103|phoenix/, 1], [/rembrandt|gfx1035/, 0.85], [/renoir|cezanne|lucienne|raphael|raven|picasso|vangogh|mendocino/, 0.45]], s);
  if (mesa) return g('amd', mesa > 1.8 && !/halo|1151/.test(s) ? 'discrete' : 'integrated', 'Radeon (Mesa)', mesa, 0.7);
  if (/radeon pro|radeon rx|\br9\b|firepro/.test(s)) return g('amd', 'discrete', 'Radeon Pro', /pro\s*[45]\d\dx?\b/.test(s) ? 0.85 : /pro\s*[5-6]\d{3}|w[67]\d00/.test(s) ? 1.8 : 1.2, 0.6);
  if (/\br[2-7]\b|radeon hd/.test(s)) return g('amd', 'integrated', 'Radeon (legacy)', 0.3);
  if (/or similar/.test(s)) return g('amd', 'unknown', 'Radeon', 1, 0.4);
  return g('amd', 'integrated', 'Radeon Graphics', 0.85, 0.45);
}

function intel(s: string): GpuClass {
  let m: RegExpMatchArray | null;
  if (/arc/.test(s)) {
    if ((m = s.match(/\ba(\d)(\d)0\s*(m)?|dg2/))) { const c = m[1] ? Number(m[1]) : 7; return g('intel', 'discrete', `Arc ${m[0].toUpperCase()}`, (c >= 7 ? 3 : c >= 5 ? 2.5 : 1.1) * (m[3] ? 0.8 : 1)); }
    // B3x0 parts are integrated (Panther Lake).
    if ((m = s.match(/\bb3(\d)0/))) return g('intel', 'integrated', `Arc B3${m[1]}0`, Number(m[1]) >= 9 ? 1.6 : 1.4);
    if ((m = s.match(/\bb(\d)(\d)0/))) return g('intel', 'discrete', `Arc B${m[1]}${m[2]}0`, Number(m[1]) >= 7 ? 4.5 : 3.6);
    if ((m = s.match(/\b1([34])0([vt])/))) return g('intel', 'integrated', `Arc 1${m[1]}0${m[2].toUpperCase()}`, (m[2] === 'v' ? 1.2 : 1.25) * (m[1] === '3' ? 0.85 : 1));
    return g('intel', 'integrated', 'Intel Arc', 1, 0.7);
  }
  if (/mtl|meteor lake/.test(s)) return g('intel', 'integrated', 'Intel Arc (MTL)', 0.95, 0.8);
  if (/lnl|lunar/.test(s)) return g('intel', 'integrated', 'Intel Arc (LNL)', 1.15, 0.8);
  if (/iris/.test(s)) {
    if (/xe|tgl|adl|rpl/.test(s)) return g('intel', 'integrated', 'Iris Xe', /max/.test(s) ? 0.8 : 0.55);
    return g('intel', 'integrated', 'Iris', /pro/.test(s) ? 0.4 : 0.35);
  }
  if ((m = s.match(/\b(u?)hd graphics\s*(\d{3,4})?/))) {
    const n = Number(m[2] ?? 0), uhd = m[1] === 'u';
    return g('intel', 'integrated', `${uhd ? 'UHD' : 'HD'} ${n || ''}`.trim(), uhd ? (n >= 700 && n < 800 ? 0.35 : 0.25) : 0.2);
  }
  if (/or similar/.test(s)) return g('intel', 'integrated', 'Intel', 0.6, 0.3);
  return g('intel', 'integrated', 'Intel Graphics', 0.5, 0.4);
}

function qualcomm(s: string): GpuClass {
  let m = s.match(/x([0-9])-(\d+)/);
  if (m) return g('qualcomm', 'integrated', `Adreno X${m[1]}-${m[2]}`, m[1] === '1' ? (Number(m[2]) >= 85 ? 1.05 : 0.7) : 1.8, 0.9);
  m = s.match(/adreno\D{0,8}(\d{3})/);
  if (!m) return g('qualcomm', 'mobile', 'Adreno', 0.4, 0.4);
  const n = Number(m[1]);
  const v = n >= 900 ? 1.2 : n >= 800 ? 1.05 : n >= 740 ? 0.7 : n >= 730 ? 0.55 : n >= 700 ? 0.4 : n >= 660 ? 0.35 : n >= 640 ? 0.25 : 0.15;
  return g('qualcomm', 'mobile', `Adreno ${n}`, v);
}

function otherMobile(s: string): GpuClass | null {
  let m: RegExpMatchArray | null;
  if ((m = s.match(/immortalis\D{0,3}(\d{3})/))) return g('arm', 'mobile', `Immortalis G${m[1]}`, Number(m[1]) >= 900 ? 0.9 : 0.7);
  if (/mali/.test(s)) {
    m = s.match(/g(\d{2,3})/);
    const n = m ? Number(m[1]) : 0;
    const v = n >= 700 ? (n >= 725 ? 0.6 : 0.5) : n >= 610 ? 0.4 : n >= 76 && n < 100 ? 0.3 : 0.15;
    return g('arm', 'mobile', n ? `Mali-G${n}` : 'Mali', v);
  }
  if ((m = s.match(/xclipse\s*(\d{3})/))) { const n = Number(m[1]); return g('samsung', 'mobile', `Xclipse ${n}`, n >= 950 ? 0.9 : n >= 940 ? 0.7 : n >= 900 ? 0.45 : 0.35); }
  if (/powervr|\bimg\b/.test(s)) return g('imgtec', 'mobile', 'PowerVR', /dxt|cxt/.test(s) ? 0.5 : 0.2);
  if (/maleoon/.test(s)) return g('unknown', 'mobile', 'Maleoon', 0.4);
  return null;
}

/** Classify a WebGL renderer string. `vendorHint` (UNMASKED_VENDOR_WEBGL) helps with odd strings. */
export function classifyGpu(renderer: string, vendorHint = ''): GpuClass {
  const s = renderer.toLowerCase().replace(/\((r|tm)\)|™|®/g, ' ').replace(/\s+/g, ' ').trim();
  const h = vendorHint.toLowerCase();
  if (!s) return g('unknown', 'unknown', 'unknown', 0.8, 0.2);
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|lavapipe|mesa offscreen/.test(s)) return g('software', 'software', 'Software renderer', 0.05);
  if (/apple/.test(s)) return apple(s);
  if (/nvidia|geforce|quadro|\b[gr]tx\s*\d|\brtx\b/.test(s)) return nvidia(s);
  if (/adreno|qualcomm/.test(s)) return qualcomm(s);
  if (/\bamd\b|radeon|\bati\b/.test(s)) return amd(s);
  if (/intel|\biris\b|uhd graphics/.test(s)) return intel(s);
  const mob = otherMobile(s);
  if (mob) return mob;
  if (/vmware|virtualbox|virgl|parallels|svga3d|chromium/.test(s)) return g('virtual', 'virtual', 'Virtual GPU', 0.5, 0.3);
  for (const [r, f] of [[/nvidia/, nvidia], [/amd|ati /, amd], [/intel/, intel], [/apple/, apple], [/qualcomm/, qualcomm]] as [RegExp, (s: string) => GpuClass][]) if (r.test(h)) return f(s);
  return g('unknown', 'unknown', renderer.slice(0, 60), 0.9, 0.2);
}

export interface DeviceInfo {
  renderer: string;
  vendor?: string;
  /** navigator.deviceMemory in GB (Chrome historically caps it at 8). */
  memoryGB?: number;
  cores?: number;
  /** Viewport in CSS pixels and device pixel ratio. */
  width?: number;
  height?: number;
  dpr?: number;
  mobile?: boolean;
  /** Safari or another WebKit browser. */
  webkit?: boolean;
  maxTextureSize?: number;
  /** Relative score measured by the GPU probe (reference = 1). */
  probeScore?: number;
}

export interface DeviceClass {
  tier: QualityTier;
  gpu: GpuClass;
  /** Fused score before caps. */
  score: number;
  /** Highest tier this device's memory, cores and form factor allow. */
  cap: QualityTier;
  /** Human-readable reasons caps applied. */
  caps: string[];
}

/** Combine the string estimate with an optional probe measurement in log space. */
export function fuseScore(gpu: GpuClass, probe?: number): number {
  if (!probe || !Number.isFinite(probe) || probe <= 0 || gpu.kind === 'software') return gpu.score;
  if (gpu.confidence <= 0.3) return Math.min(probe, 8);
  const w = gpu.confidence >= 0.9 ? 0.35 : gpu.confidence >= 0.6 ? 0.5 : 0.75;
  const span = gpu.confidence >= 0.9 ? 1.8 : 3;
  const ratio = Math.min(span, Math.max(1 / span, probe / gpu.score));
  return gpu.score * Math.pow(ratio, w);
}

/** Largest internal scale up to `base` that keeps an output of `w` x `h` device pixels within the tier's maxMPix. */
export function cappedScale(w: number, h: number, tier: BudgetTier, base = 1): number {
  const max = (tierBudget(tier)?.maxMPix ?? 0) * 1e6, px = w * h;
  return max > 0 && px * base * base > max ? Math.sqrt(max / px) : base;
}

/** Workload relative to the tier's budget. Internal pixels stop at maxMPix, so large screens cost no extra. */
export function pixelFactor(d: Pick<DeviceInfo, 'width' | 'height' | 'dpr'>, tier: QualityTier): number {
  if (!d.width || !d.height) return 1;
  const pr = Math.min(d.dpr || 1, QUALITY_PRESETS[tier].pixelRatio);
  const w = d.width * pr, h = d.height * pr, s = cappedScale(w, h, tier);
  const rel = (w * h * s * s) / (tierBudget(tier).maxMPix * 1e6);
  return rel > 1.02 ? Math.min(3.5, Math.pow(rel, 0.7)) : 1;
}

/** Score at which each tier is expected to hold full resolution. */
const COMFORT: Record<QualityTier, number> = { low: 0.5, medium: 1, high: 3.2, ultra: 6 };

/** Starting render scale for a device that has no learned one. */
export function initialScale(score: number | null | undefined, tier: QualityTier): number {
  if (!score || !(score > 0)) return 1;
  const over = COMFORT[tier] / score;
  if (over <= 1.02) return 1;
  // About 55% of frame cost follows pixel count.
  const share = 0.55, px = Math.max(0, (1 / over - (1 - share)) / share);
  return Math.max(tierBudget(tier).renderScaleMin, Math.round(Math.sqrt(px) * 20) / 20);
}

/**
 * Highest automatic tier in WebKit, which kills a tab at 8 GB. Raise it here once the game's footprint shrinks;
 * cached picks keep the old cap until CACHE_VERSION changes.
 */
export const SAFARI_CAP: QualityTier = 'low';

export function tierCaps(d: DeviceInfo, gpu: GpuClass): { cap: QualityTier; caps: string[] } {
  let cap: QualityTier = 'ultra';
  const caps: string[] = [];
  const lim = (t: QualityTier, why: string) => { if (tierIndex(t) < tierIndex(cap)) cap = t; caps.push(`${why}<=${t}`); };
  if (gpu.kind === 'software') lim('low', 'software');
  const mem = d.memoryGB ?? 0, cores = d.cores ?? 0;
  // 8 is the ceiling many browsers report, so it cannot rule out ultra.
  if (mem > 0) {
    if (mem <= 4) lim('low', 'ram'); else if (mem > 8 && mem < 12) lim('high', 'ram');
  }
  if (cores > 0 && !d.mobile) {
    // Safari reports at most a few cores for privacy, so a strong masked Apple GPU is not held back by that.
    const masked = gpu.vendor === 'apple' && gpu.confidence <= 0.3 && (d.probeScore ?? 0) >= TIER_THRESHOLDS.high;
    if (cores <= 2) lim('low', 'cores'); else if (cores <= 4 && !masked) lim('medium', 'cores');
  }
  if (d.webkit && !(mem > 0)) lim(SAFARI_CAP, 'safari');
  // Desktops with a mobile-class GPU keep the looser cap.
  if (d.mobile) lim('low', 'mobile'); else if (gpu.kind === 'mobile') lim('medium', 'mobile');
  if (d.maxTextureSize && d.maxTextureSize < 8192) lim(d.maxTextureSize < 4096 ? 'low' : 'medium', 'maxTexture');
  if (gpu.confidence <= 0.3 && !d.probeScore) lim('medium', 'unknown');
  return { cap, caps };
}

export function classifyDevice(d: DeviceInfo): DeviceClass {
  const gpu = classifyGpu(d.renderer, d.vendor);
  const score = Math.round(fuseScore(gpu, d.probeScore) * 100) / 100;
  const { cap, caps } = tierCaps(d, gpu);
  const plain = tierForScore(score);
  let i = tierIndex(minTier(plain, cap));
  if (gpu.confidence <= 0.3 && !(d.probeScore && d.probeScore > 0)) {
    i = Math.min(1, tierIndex(cap)); // masked or unknown without a measurement
  }
  if (d.mobile || gpu.kind === 'mobile') {
    // Phones render few pixels but throttle; don't promote them for a small viewport.
    i = Math.min(i, score >= 0.9 ? 1 : 0);
  } else {
    const start = i;
    while (i > 0 && score / pixelFactor(d, QUALITY_TIERS[i]) < TIER_THRESHOLDS[QUALITY_TIERS[i]]) i--;
    if (i < start) caps.push(`pixels<=${QUALITY_TIERS[i]}`);
  }
  return { tier: QUALITY_TIERS[i], gpu, score, caps, cap };
}
