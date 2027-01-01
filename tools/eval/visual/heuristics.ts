// Pure per-frame heuristics. No browser needed.
import type { Image } from '../lib/png';
import { blobs, project, rayDir, unproject } from '../../../src/debug/replay/visual/mask';
import { CLS_BACK, CLS_SOFT, CLS_VOID, CLS_WATER, ZF_FLICKER, type CamInfo, type Rect, type SurfaceInfo } from '../../../src/debug/replay/visual/types';

export interface Finding {
  kind: 'black' | 'blank' | 'blown' | 'hole' | 'backface' | 'zfight' | 'pop';
  /** 0..100, used for ranking. */
  score: number;
  summary: string;
  /** Affected rectangle in normalized 0..1 coordinates. */
  box: Rect;
  world?: [number, number, number];
  objects?: string[];
  metrics: Record<string, number>;
  /** Mask label plane for annotation (probe resolution). */
  mask?: { w: number; h: number; bits: Uint8Array };
}

const FULL: Rect = [0, 0, 1, 1];
const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const pct = (f: number) => `${(f * 100).toFixed(f < 0.01 ? 2 : 1)}%`;
const nbox = (r: Rect, w: number, h: number): Rect => [r[0] / w, r[1] / h, r[2] / w, r[3] / h];

export function luma(img: Image): Float32Array {
  const d = img.data, out = new Float32Array(img.width * img.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
  return out;
}

export interface FrameStats { mean: number; std: number; p5: number; p95: number; p995: number; dark: number; clipped: number }

export function frameStats(img: Image): FrameStats {
  const d = img.data, n = img.width * img.height, L = luma(img), hist = new Uint32Array(256);
  let s = 0, s2 = 0, dark = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const v = L[i]; s += v; s2 += v * v; hist[Math.min(255, Math.round(v))]++;
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    if (Math.max(r, g, b) <= 10) dark++;
    if (Math.min(r, g, b) >= 248) clipped++;
  }
  const q = (f: number) => { let c = 0; for (let i = 0; i < 256; i++) { c += hist[i]; if (c >= f * n) return i; } return 255; };
  const mean = s / n;
  return { mean, std: Math.sqrt(Math.max(0, s2 / n - mean * mean)), p5: q(0.05), p95: q(0.95), p995: q(0.995), dark: dark / n, clipped: clipped / n };
}

/** Whole-frame exposure problems and large clipped regions. `night` 0..1 relaxes the darkness test. */
export function detectExposure(img: Image, st = frameStats(img), night = 0, sens = 1): Finding[] {
  const m = { mean: +st.mean.toFixed(1), std: +st.std.toFixed(1), dark: +st.dark.toFixed(4), clipped: +st.clipped.toFixed(4) };
  const nightK = night > 0.5;
  if (st.dark > (nightK ? 0.995 : 0.98) || (st.mean < (nightK ? 3 : 6) && st.p995 < (nightK ? 20 : 40)))
    return [{ kind: 'black', score: 98, summary: `Black frame (${pct(st.dark)} of pixels near black)`, box: FULL, metrics: m }];
  if (st.clipped > 0.5 / sens || st.mean > 240)
    return [{ kind: 'blown', score: 92, summary: `Blown-out frame (${pct(st.clipped)} of pixels clipped white)`, box: FULL, metrics: m }];
  if (st.std < 2.5 * sens && st.p95 - st.p5 < 10 * sens)
    return [{ kind: 'blank', score: 85, summary: `Blank frame (luma deviation ${st.std.toFixed(1)})`, box: FULL, metrics: m }];
  const minArea = 0.08 / sens;
  if (st.clipped < minArea) return [];
  // Work on a coarse grid; small clipped highlights (sun, lamps, glints) are expected.
  const k = Math.max(1, Math.floor(img.width / 240)), w = Math.floor(img.width / k), h = Math.floor(img.height / k);
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y * k) * img.width + x * k) * 4;
    if (Math.min(img.data[i], img.data[i + 1], img.data[i + 2]) >= 248) mask[y * w + x] = 1;
  }
  return blobs(mask, w, h, 1, Math.ceil(minArea * w * h)).list.map((b) => {
    const f = b.count / (w * h);
    return { kind: 'blown' as const, score: Math.round(clamp(35 + f * 120, 0, 88)), summary: `Overexposed region (${pct(f)} of frame clipped white)`, box: nbox(b.rect, w, h), metrics: { ...m, area: f }, mask: { w, h, bits: mask } };
  });
}

export interface GFrame { cam: CamInfo; ids: Uint32Array; depth: Float32Array }
export interface HoleOpts { groundY: number; groundRange: number; expectGround: boolean; surfaces?: SurfaceInfo[]; sens?: number }

function topObjects(g: GFrame, pick: (i: number) => number[], r: Rect, names: Map<number, SurfaceInfo>, k = 2): string[] {
  const c = new Map<number, number>();
  for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) for (const id of pick(y * g.cam.width + x)) if (id) c.set(id, (c.get(id) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1]).slice(0, k).map(([id]) => { const s = names.get(id); return s ? `${s.name} [${s.material}]` : `#${id}`; });
}
const only = (mask: Uint8Array, labels: Int32Array, l: number) => { const o = new Uint8Array(mask.length); for (let i = 0; i < o.length; i++) if (mask[i] && labels[i] === l) o[i] = 1; return o; };

/** Void seen through missing ground, and exposed back faces. */
export function detectHoles(g: GFrame, o: HoleOpts): Finding[] {
  const c = g.cam, w = c.width, h = c.height, n = w * h, sens = o.sens ?? 1;
  const names = new Map((o.surfaces ?? []).map((s) => [s.id, s]));
  const out: Finding[] = [];
  const cls = (i: number) => g.ids[i] >>> 24;

  // --- void below the horizon ---
  const drop = c.pos[1] - o.groundY;
  const range = Math.max(o.groundRange, drop * 3);
  const reach = (i: number) => {
    const d = rayDir(c, i), len = Math.hypot(d[0], d[1], d[2]);
    if (d[1] / len > -0.06) return 0; // ignore grazing rays near the horizon
    const t = drop / -d[1];
    return Math.hypot(d[0], d[2]) * t <= range && t < c.far * 0.95 ? t : 0;
  };
  if (drop > 0.5) {
    const mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (cls(i) === CLS_VOID && reach(i)) mask[i] = 1;
    const { list, labels } = blobs(mask, w, h, 1, Math.max(4, Math.round((0.0008 / sens) * n)));
    for (const b of list) {
      if (Math.min(b.rect[2], b.rect[3]) < 3) continue;
      let solid = 0, open = 0;
      const [x0, y0, bw, bh] = b.rect;
      for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) {
        const i = y * w + x; if (!mask[i] || labels[i] !== b.label) continue;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (j < 0) continue;
          if (cls(j) !== CLS_VOID) solid++; else if (!mask[j]) open++;
        }
      }
      const enclosed = solid + open ? solid / (solid + open) : 0;
      const touchesEdge = x0 === 0 || x0 + bw === w || y0 + bh === h;
      if (!o.expectGround && (enclosed < 0.97 || touchesEdge)) continue;
      const f = b.count / n;
      const pad: Rect = [Math.max(0, x0 - 3), Math.max(0, y0 - 3), Math.min(w - Math.max(0, x0 - 3), bw + 6), Math.min(h - Math.max(0, y0 - 3), bh + 6)];
      out.push({ kind: 'hole', score: Math.round(clamp(50 + Math.sqrt(f) * 150 + (enclosed > 0.9 ? 8 : 0), 0, 95)), summary: `Missing ground: void covers ${pct(f)} of frame`, box: nbox(b.rect, w, h),
        world: unproject(c, b.px, reach(b.px)), objects: topObjects(g, (i) => [g.ids[i] & 0xffff], pad, names, 1), metrics: { area: f, enclosed },
        mask: { w, h, bits: only(mask, labels, b.label) } });
    }
  }

  // --- back faces ---
  const back = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (cls(i) === CLS_BACK && g.depth[i] < 800) back[i] = 1;
  // Thin trusses and lattices scatter isolated back-facing pixels; only coherent patches count.
  const solidBack = erode(erode(back, w, h, 8), w, h, 7);
  back.set(solidBack);
  const { list, labels } = blobs(back, w, h, 1, Math.max(8, Math.round((0.005 / sens) * n)));
  for (const b of list) {
    if (Math.min(b.rect[2], b.rect[3]) < 4 || b.count / (b.rect[2] * b.rect[3]) < 0.15) continue;
    const f = b.count / n;
    out.push({ kind: 'backface', score: Math.round(clamp(25 + Math.sqrt(f) * 110, 0, 80)), summary: `Back faces exposed over ${pct(f)} of frame (open or inverted geometry)`, box: nbox(b.rect, w, h),
      world: unproject(c, b.px, g.depth[b.px]), objects: topObjects(g, (i) => (back[i] ? [g.ids[i] & 0xffff] : []), b.rect, names, 1), metrics: { area: f, distance: g.depth[b.px] },
      mask: { w, h, bits: only(back, labels, b.label) } });
  }
  return out;
}

/** Drivable road points through which the camera sees far beyond the collision surface. */
export function detectRoadGaps(g: GFrame, road: (number | null)[], cols: number, sens = 1): Finding[] {
  const c = g.cam, rows = Math.floor(road.length / 3 / cols);
  if (!rows) return [];
  const miss = new Uint8Array(rows * cols), at: number[] = [];
  const P = (k: number): [number, number, number] => [road[k * 3]!, road[k * 3 + 1]!, road[k * 3 + 2]!];
  for (let k = 0; k < rows * cols; k++) {
    if (road[k * 3] === null || road[k * 3] === undefined) continue;
    const p = P(k), [x, y, d] = project(c, ...p), drop = c.pos[1] - p[1];
    if (d < 3 || d > 100 || drop < 1 || x < 2 || y < 2 || x >= c.width - 2 || y >= c.height - 2) continue;
    const i = Math.floor(y) * c.width + Math.floor(x);
    at[k] = i;
    // Nearest surface in a small window, so sub-pixel edges do not count.
    let near = Infinity;
    for (const o of [0, 1, -1, c.width, -c.width]) if (g.depth[i + o]) near = Math.min(near, g.depth[i + o]);
    if (near > d * (1 + 2.5 / drop) + 1) miss[k] = 1;
  }
  const { list, labels } = blobs(miss, cols, rows, 0, Math.max(2, Math.round(4 / sens)));
  return list.map((b) => {
    let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (let k = 0; k < miss.length; k++) if (miss[k] && labels[k] === b.label) {
      const x = at[k] % c.width, y = Math.floor(at[k] / c.width);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { kind: 'hole' as const, score: Math.round(clamp(50 + b.count * 1.5, 0, 92)), summary: `Gap in visible road: ${b.count} drivable points have no surface`,
      box: nbox([x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4], c.width, c.height), world: P(b.px), metrics: { points: b.count } };
  });
}

/** Keep only pixels with a filled neighbourhood, which removes 1-px seams where surfaces cross. */
export function erode(mask: Uint8Array, w: number, h: number, need = 6): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!mask[i]) continue;
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (mask[i + dy * w + dx]) k++;
    if (k >= need) out[i] = mask[i];
  }
  return out;
}

export function detectZFight(g: GFrame, mask: Uint8Array, other: Uint16Array, surfaces: SurfaceInfo[], sens = 1): Finding[] {
  const c = g.cam, w = c.width, h = c.height, n = w * h;
  const names = new Map(surfaces.map((s) => [s.id, s]));
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!mask[i] || g.depth[i] > 400) continue;
    const a = names.get(g.ids[i] & 0xffff), b = names.get(other[i]);
    // Identical appearance cannot visibly fight.
    if (a && b && a.look === b.look) continue;
    m[i] = mask[i];
  }
  const core = erode(m, w, h, 7);
  const { list, labels } = blobs(core, w, h, 3, Math.max(6, Math.round((0.0003 / sens) * n)));
  const out: Finding[] = [];
  for (const b of list) {
    if (Math.min(b.rect[2], b.rect[3]) < 2) continue;
    const bits = only(core, labels, b.label);
    let fl = 0; for (let i = 0; i < n; i++) if (bits[i] & ZF_FLICKER) fl++;
    const f = b.count / n;
    const objects = topObjects(g, (i) => (bits[i] ? [g.ids[i] & 0xffff, other[i]] : []), b.rect, names);
    out.push({ kind: 'zfight', score: Math.round(clamp(35 + Math.sqrt(f) * 200 + (fl > b.count * 0.2 ? 15 : 0), 0, 90)),
      summary: `Z-fighting: coplanar surfaces over ${pct(f)} of frame${fl > b.count * 0.2 ? ', flickering' : ''}`, box: nbox(b.rect, w, h),
      world: unproject(c, b.px, g.depth[b.px]), objects, metrics: { area: f, flicker: fl / b.count, distance: g.depth[b.px] }, mask: { w, h, bits } });
    if (out.length >= 6) break;
  }
  return out;
}

/** Debug view: magenta void, red back faces, blue water, yellow soft, grey shaded by depth, green z-fighting. */
export function debugImage(g: GFrame, zmask?: Uint8Array): Image {
  const { width: w, height: h } = g.cam, data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const k = g.ids[i] >>> 24, s = 1 - Math.min(1, Math.log2(1 + g.depth[i]) / 12), v = 40 + 180 * s;
    const col = zmask?.[i] ? [0, 255, 80] : k === CLS_VOID ? [255, 0, 255] : k === CLS_BACK ? [255, 50, 30] : k === CLS_WATER ? [40, 80 + 100 * s, 220] : k === CLS_SOFT ? [v, v * 0.9, v * 0.4] : [v, v, v];
    data.set([col[0], col[1], col[2], 255], i * 4);
  }
  return { width: w, height: h, data };
}
