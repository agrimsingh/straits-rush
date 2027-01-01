// Modelled joinery and plaster relief for the close-range pass.
import { bevelBox, defineModule, louvres, railing as coreRailing, stamp, surround } from '../../core/detail';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex } from '../../core/types';
import { bar, boss, dm, dome, fq, fv, hash, jm, lathe, quadI, vmould, wall } from './draw';

type Prof = [number, number][];
/** Cheaper variants of the repeated pieces, used below high quality. */
let eco = false;
export const setEconomy = (on: boolean) => { eco = on; };
/** Moulding sections, [out, up] from bottom to top. */
export const CORNICE: Prof = [[0, 0], [0.06, 0.01], [0.07, 0.07], [0.12, 0.14], [0.25, 0.2], [0.26, 0.3], [0.3, 0.33], [0.3, 0.38], [0, 0.42]];
export const CORNICE_LO: Prof = [[0, 0], [0.09, 0.04], [0.1, 0.12], [0.27, 0.2], [0.28, 0.36], [0, 0.42]];
export const COURSE: Prof = [[0, 0], [0.06, 0.01], [0.07, 0.07], [0.14, 0.11], [0.14, 0.2], [0, 0.24]];
export const COURSE_LO: Prof = [[0, 0], [0.12, 0.08], [0.13, 0.2], [0, 0.24]];
export const SILL: Prof = [[0, 0], [0.07, 0.02], [0.11, 0.06], [0.11, 0.11], [0, 0.13]];
export const HOOD: Prof = [[0, 0], [0.09, 0.01], [0.1, 0.07], [0.17, 0.11], [0.17, 0.16], [0, 0.2]];

/** Textured louvres between the stiles, kept inside one panel of the shutter texture. */
export function slats(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, lo = 0.95, hi = 0.75, back = false) {
  const v = g.vertexCount, n = back ? -1 : 1, A = back ? s1 : s0, B = back ? s0 : s1, H = h1 - h0;
  fv(g, f, A, h0, d, 0, 0, n, lo, 0.08, 0); fv(g, f, B, h0, d, 0, 0, n, lo, 0.46, 0);
  fv(g, f, B, h1, d, 0, 0, n, hi, 0.46, H); fv(g, f, A, h1, d, 0, 0, n, hi, 0.08, H);
  quadI(g, v, v + 1, v + 2, v + 3);
}

/** Distant stand-in for a pair of closed leaves: stiles, rails and lower panels in low contrast. */
export function farLeaves(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, c: Hex, panel: number, glow = 0, n = 2) {
  const w = (s1 - s0) / n, y = panel > 0 && h1 - h0 > 1.3 ? h0 + (h1 - h0) * panel : h0, t = Math.min(0.07, w * 0.14);
  dm(g, 'paint', c, 0.95, glow * 0.5); g.rect(f, s0, h0, s1, h1, d, undefined, 0.95, 0.85);
  dm(g, 'shutter', shadeHex(c, 0.88), 0.95, glow);
  for (let i = 0; i < n; i++) slats(g, f, s0 + i * w + t, y + 0.09, s0 + (i + 1) * w - t, h1 - 0.08, d + 0.006, 0.9, 0.7);
  if (y > h0) { dm(g, 'paint', shadeHex(c, 0.8), 0.9, glow * 0.5); for (let i = 0; i < n; i++) g.rect(f, s0 + i * w + t, h0 + 0.1, s0 + (i + 1) * w - t, y, d + 0.006, undefined, 0.8, 1); }
}

/** Louvred timber leaf lying in frame f, front at d. `flat` leaves keep fewer, deeper slats over a textured ground. */
export function louvreLeaf(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, c: Hex, o: { panel?: number; pitch?: number; back?: boolean; glow?: number; seed?: number; flat?: boolean } = {}) {
  const w = s1 - s0, H = h1 - h0; if (w < 0.15 || H < 0.3) return;
  const st = Math.min(0.065, w * 0.14), dep = 0.045, panel = o.panel ?? 0.28, pitch = o.pitch ?? (eco ? 0.11 : 0.085);
  const inner = shadeHex(c, 0.96), a = s0 + st, b = s1 - st, end = h1 - 0.08, e = d - dep - 0.015;
  // solid backing closes every gap between the members
  if (o.glow && !o.flat) dm(g, 'paint', mixHex(c, '#c89050', 0.6), 0.5, o.glow); else dm(g, 'paint', shadeHex(c, o.flat ? 0.7 : 0.55), 0.6);
  g.rect(f, s0, h0, s1, h1, d - dep - 0.004);
  jm(g, c);
  // outer stiles; only the outer edges show
  g.box(f, s0, h0, o.back ? e : d - dep, a, h1, d, 1 | 4, 0.7); g.box(f, b, h0, o.back ? e : d - dep, s1, h1, d, 1 | 8, 0.7);
  const rail = (y0: number, y1: number) => g.box(f, a, y0, d - dep, b, y1, d, 1 | 32, 0.6);
  rail(h0, h0 + 0.1); rail(end, h1);
  let y = h0 + 0.1;
  if (panel > 0 && H > 1.3) {
    const top = h0 + H * panel;
    rail(top, top + 0.09);
    jm(g, inner, 0.95); boss(g, f, a + 0.02, y + 0.02, b - 0.02, top - 0.02, d - dep, 0.035, 0.05);
    jm(g, c);
    y = top + 0.09;
  }
  const runs: [number, number][] = [];
  if (end - y > 1.5) { const mid = (y + end) / 2; rail(mid - 0.04, mid + 0.04); runs.push([y, mid - 0.04], [mid + 0.04, end]); } else runs.push([y, end]);
  const B = (p0: number, q0: number, p1: number, q1: number, z = e) => fq(g, f, [[p1, q0, z], [p0, q0, z], [p0, q1, z], [p1, q1, z]], [0, 0, -1]);
  for (const [r0, r1] of runs) {
    jm(g, inner, 1, o.glow ? o.glow * 0.25 : 0);
    const n = Math.max(2, Math.round((r1 - r0) / (o.flat ? 0.16 : pitch))), p = (r1 - r0) / n, lo = o.flat ? 0.72 : eco ? 0.66 : 0.6, tilt = o.flat ? 0.35 : 0.5, out = Math.sqrt(1 - tilt * tilt);
    const v = g.vertexCount;
    for (let i = 0; i < n; i++) {
      const yy = r0 + i * p, k = 0.95 + 0.05 * hash(o.seed ?? 0, i, Math.round(r0 * 10));
      fv(g, f, a, yy, d - 0.004, 0, tilt, out, k); fv(g, f, b, yy, d - 0.004, 0, tilt, out, k);
      fv(g, f, b, yy + p * 1.05, d - dep, 0, tilt, out, lo); fv(g, f, a, yy + p * 1.05, d - dep, 0, tilt, out, lo);
      quadI(g, v + i * 4, v + i * 4 + 1, v + i * 4 + 2, v + i * 4 + 3);
    }
  }
  if (o.back) {
    // reverse side of an open leaf
    dm(g, 'paint', c, 0.85);
    B(s0, h0, s1, h1);
    dm(g, 'shutter', inner, 0.75);
    for (const [r0, r1] of runs) slats(g, f, a, r0, b, r1, e - 0.006, 0.9, 0.8, true);
  }
}

/** Glazing frame and bars standing proud of a pane at d. */
export function sash(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, nx: number, ny: number, t = 0.06, cross = false, lean = eco) {
  const e = d + 0.04;
  g.box(f, s0, h0, d, s0 + t, h1, e, lean ? 1 : 1 | 8, 0.6); g.box(f, s1 - t, h0, d, s1, h1, e, lean ? 1 : 1 | 4, 0.6);
  g.box(f, s0 + t, h0, d, s1 - t, h0 + t * 1.3, e, 1, 0.7); g.box(f, s0 + t, h1 - t, d, s1 - t, h1, e, lean ? 1 : 1 | 32, 0.6);
  const w = s1 - s0, H = h1 - h0;
  for (let i = 1; i < nx; i++) {
    const x = s0 + (w * i) / nx, mid = nx % 2 === 0 && i === nx / 2, k = mid ? 0.035 : 0.018;
    g.box(f, x - k, h0 + t, d, x + k, h1 - t, e - 0.005, lean && !mid ? 1 : lean ? 1 | 4 : 1 | 4 | 8, 0.6);
  }
  for (let i = 1; i < ny; i++) { const y = h0 + (H * i) / ny; g.box(f, s0 + t, y - 0.018, d, s1 - t, y + 0.018, e - 0.01, lean ? 1 : 1 | 32, 0.6); }
  if (cross && ny > 1) {
    const y0 = h0 + (H * (ny - 1)) / ny, cw = w / nx;
    for (let i = 0; i < nx; i++) { const x = s0 + i * cw; bar(g, f, x, y0, x + cw, h1, 0.025, e - 0.012); bar(g, f, x, h1, x + cw, y0, 0.025, e - 0.012); }
  }
}

const CLOTH: Hex[] = ['#8a7e6c', '#7a6a58', '#6e7068', '#8a7464', '#6a5a50', '#948a78'];
/**
 * Window dressing just in front of the glass at d: folded curtains, a half-drawn blind or a sheer.
 * `lit` lets the cloth glow softly at night.
 */
export function dressing(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, seed: number, lit: boolean, modern: boolean) {
  const w = s1 - s0, H = h1 - h0, r = hash(seed, 1), c = CLOTH[Math.floor(hash(seed, 2) * CLOTH.length)];
  if (lit && hash(seed, 8) < 0.6) {
    // a lamp glowing inside the room
    const x = s0 + w * (0.35 + 0.3 * hash(seed, 9)), hang = hash(seed, 10) < 0.5, y = hang ? h1 - H * 0.28 : h0 + H * 0.38, q = 0.13;
    g.light('#ffb868', 1.3);
    fq(g, f, [[x - q, y - q * 0.6, d + 0.006], [x + q, y - q * 0.6, d + 0.006], [x + q * 0.6, y + q * 0.6, d + 0.006], [x - q * 0.6, y + q * 0.6, d + 0.006]], [0, 0, 1]);
    dm(g, 'paint', '#2a2420');
    if (hang) g.rect(f, x - 0.01, y, x + 0.01, h1, d + 0.005); else g.rect(f, x - 0.015, h0, x + 0.015, y, d + 0.005);
  }
  if (r > 0.75) return;
  const gl = lit ? 0.45 + 0.25 * hash(seed, 3) : 0, z = d + 0.012, q = hash(seed, 6);
  const kind = modern ? (q < 0.55 ? 1 : q < 0.85 ? 0 : 2) : q < 0.6 ? 0 : q < 0.85 ? 1 : 2;
  if (kind === 0) {
    // drawn-back curtains, gathered toward the middle
    dm(g, 'fabric', lit ? mixHex(c, '#c89a68', 0.35) : c, 0.75, gl);
    const cw = w * (0.14 + 0.16 * hash(seed, 4)), n = eco ? 3 : 5, tie = h0 + H * 0.42;
    for (const sg of [1, -1]) {
      const x0 = sg > 0 ? s0 : s1, v = g.vertexCount;
      for (let i = 0; i <= n; i++) {
        const t = i / n, fold = i % 2 ? 0.45 : 1, ns = (i % 2 ? 0.5 : -0.5) * sg;
        fv(g, f, x0 + sg * cw * t, h0, z, ns, 0, 0.86, fold * 0.8);
        fv(g, f, x0 + sg * cw * 0.6 * t, tie, z, ns, 0, 0.86, fold);
        fv(g, f, x0 + sg * cw * 1.15 * t, h1, z, ns, 0, 0.86, fold * 0.7);
        if (i) for (let k = 0; k < 2; k++) { const p = v + i * 3 + k; sg > 0 ? quadI(g, p - 3, p, p + 1, p - 2) : quadI(g, p, p - 3, p - 2, p + 1); }
      }
    }
  } else if (kind === 1) {
    // roller or bamboo blind let part way down
    const y = h1 - H * (0.25 + 0.35 * hash(seed, 5)), bc = modern ? '#8e8a80' : '#7a6448';
    dm(g, 'fabric', lit ? mixHex(bc, '#c89a68', 0.3) : bc, 0.75, gl);
    const n = eco ? 3 : 5;
    for (let i = 0; i < n; i++) { const a = y + ((h1 - y) * i) / n, b = y + ((h1 - y) * (i + 1)) / n; wall(g, f, s0, a, s1, b, z, 0.7, 0.7, 1, 1); }
  } else {
    // sheer over the lower half
    dm(g, 'fabric', lit ? '#a89070' : '#8a867c', 0.7, gl * 1.2);
    const y = h0 + H * 0.45, n = eco ? 4 : 6, v = g.vertexCount;
    for (let i = 0; i <= n; i++) { const x = s0 + (w * i) / n, k = i % 2 ? 0.7 : 1; fv(g, f, x, h0, z, 0, 0, 1, k * 0.75); fv(g, f, x, y, z, 0, 0, 1, k); if (i) quadI(g, v + i * 2 - 2, v + i * 2, v + i * 2 + 1, v + i * 2 - 1); }
  }
}

/** Radiating fanlight bars. */
export function fanlight(g: Sink, f: Frame, cx: number, cy: number, r: number, ry: number, d: number, n = 5) {
  for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI; bar(g, f, cx + r * 0.35 * Math.cos(a), cy + ry * 0.35 * Math.sin(a), cx + r * Math.cos(a), cy + ry * Math.sin(a), 0.035, d); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI, b = ((i + 1) / 4) * Math.PI; bar(g, f, cx + r * 0.35 * Math.cos(a), cy + ry * 0.35 * Math.sin(a), cx + r * 0.35 * Math.cos(b), cy + ry * 0.35 * Math.sin(b), 0.035, d + 0.004); }
}

/** Pilaster capital: necking, bell and abacus, with volutes on rich orders. */
export function capital(g: Sink, f: Frame, x: number, top: number, w: number, d: number, rich: boolean, c: Hex, accent: Hex) {
  const h = clamp(w * 0.9, 0.16, 0.32), hw = w / 2;
  dm(g, 'plaster', c);
  g.box(f, x - hw - 0.02, top - h, 0, x + hw + 0.02, top - h + 0.035, d + 0.02, eco ? 1 | 32 : 1 | 4 | 8 | 32);
  if (eco) g.box(f, x - hw - 0.06, top - 0.06, 0, x + hw + 0.06, top, d + 0.06, 1 | 4 | 8 | 32);
  else bevelBox(g, f, x - hw - 0.06, top - 0.06, 0, x + hw + 0.06, top, d + 0.06, { bevel: 0.015, faces: 1 | 4 | 8 | 32 });
  const y0 = top - h + 0.035, y1 = top - 0.06, e = 0.045;
  g.quad(at(f, x - hw, y0, d + 0.005), at(f, x + hw, y0, d + 0.005), at(f, x + hw + e, y1, d + e), at(f, x - hw - e, y1, d + e), [0.85, 0.85, 0.6, 0.6]);
  g.quad(at(f, x - hw, y0, 0), at(f, x - hw, y0, d + 0.005), at(f, x - hw - e, y1, d + e), at(f, x - hw - e, y1, 0), [0.6, 0.8, 0.6, 0.5]);
  g.quad(at(f, x + hw, y0, d + 0.005), at(f, x + hw, y0, 0), at(f, x + hw + e, y1, 0), at(f, x + hw + e, y1, d + e), [0.8, 0.6, 0.5, 0.6]);
  if (rich) {
    dm(g, 'plaster', accent);
    const r = Math.min(0.055, w * 0.22);
    for (const sg of [-1, 1]) dome(g, f, x + sg * (hw - r * 0.3), y1 - r, r, r, d + e * 0.7, 0.04, eco ? 5 : 6, 1);
  }
}

/** Fluted shaft over a pilaster face. */
export function flutes(g: Sink, f: Frame, x: number, h0: number, h1: number, w: number, d: number) {
  const n = 3, p = (w - 0.06) / n, prof: [number, number][] = [];
  for (let i = 0; i < n; i++) { const s = -((n * p) / 2) + i * p; prof.push([0, s], [0.018, s + p * 0.5]); }
  prof.push([0, (n * p) / 2]);
  vmould(g, f, x, h0, h1, prof, d);
}

export function pilasterBase(g: Sink, f: Frame, x: number, h: number, w: number, d: number) {
  if (eco) { g.box(f, x - w / 2 - 0.04, h, 0, x + w / 2 + 0.04, h + 0.13, d + 0.04, 1 | 4 | 8); return; }
  bevelBox(g, f, x - w / 2 - 0.04, h, 0, x + w / 2 + 0.04, h + 0.1, d + 0.04, { bevel: 0.015, faces: 1 | 4 | 8 | 16 });
  g.box(f, x - w / 2 - 0.02, h + 0.1, 0, x + w / 2 + 0.02, h + 0.15, d + 0.02, 1 | 4 | 8);
}

/** Row of dentils under a cornice. */
export function dentils(g: Sink, f: Frame, s0: number, s1: number, h: number, size = 0.07, dep = 0.07) {
  const n = Math.max(1, Math.floor((s1 - s0) / (size * (eco ? 2.1 : 1.8)))), p = (s1 - s0) / n, y = h - size * 1.3;
  for (let i = 0; i < n; i++) {
    const a = s0 + (i + 0.5) * p - size / 2, b = a + size;
    if (eco) {
      // front face with splayed cheeks
      fq(g, f, [[a, y, dep], [b, y, dep], [b, h, dep], [a, h, dep]], [0, 0, 1]);
      fq(g, f, [[a - 0.025, y, 0], [a, y, dep], [a, h, dep], [a - 0.025, h, 0]], [-0.94, 0, 0.34], [0.55, 0.9, 0.9, 0.55]);
      fq(g, f, [[b, y, dep], [b + 0.025, y, 0], [b + 0.025, h, 0], [b, h, dep]], [0.94, 0, 0.34], [0.9, 0.55, 0.55, 0.9]);
    } else g.box(f, a, y, 0, b, h, dep, 1 | 4 | 8 | 32, 0.55);
  }
}

/** Carved garland of leaves hung between two bosses, with ribbon tails. */
export function festoon(g: Sink, f: Frame, cx: number, cy: number, w: number, sag: number, d = 0) {
  const n = eco ? 6 : 10, base = g.vertexCount;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = cx + (t - 0.5) * w, k = Math.sin(t * Math.PI), y = cy - sag * k, leaf = i % 2 ? 1.25 : 0.8, r = 0.015 + 0.04 * k * leaf;
    const tilt = i % 2 ? 0.35 : -0.35;
    fv(g, f, x, y - r, d, tilt, -0.85, 0.4, 0.55); fv(g, f, x, y, d + r, tilt, 0, 0.93, i % 2 ? 1 : 0.75); fv(g, f, x, y + r, d, tilt, 0.85, 0.4, 0.85);
    if (i) { const v = base + i * 3; quadI(g, v - 3, v, v + 1, v - 2); quadI(g, v - 2, v + 1, v + 2, v - 1); }
  }
  for (const sg of [-1, 1]) {
    const x = cx + (sg * w) / 2;
    dome(g, f, x, cy, 0.055, 0.055, d, 0.05, 6, 1);
    fq(g, f, [[x - 0.02, cy - 0.16, d + 0.01], [x + 0.02, cy - 0.16, d + 0.01], [x + 0.012, cy, d + 0.03], [x - 0.012, cy, d + 0.03]], [0, 0.2, 0.98], [0.7, 0.7, 1, 1]);
  }
}

/** Carved rosette: a ring of rounded petals around a raised heart. */
export function rosette(g: Sink, f: Frame, cx: number, cy: number, r: number, d = 0) {
  const petals = eco ? 6 : 8, n = petals * 3, dep = r * 0.4;
  const c = fv(g, f, cx, cy, d + dep * 1.2, 0, 0, 1, 1), A = g.vertexCount;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, co = Math.cos(a), si = Math.sin(a), ph = k % 3, tip = ph !== 0;
    const sw = ph === 1 ? -0.5 : ph === 2 ? 0.5 : 0, tx = co * 0.55 - si * sw, ty = si * 0.55 + co * sw;
    fv(g, f, cx + co * r * 0.28, cy + si * r * 0.28, d + dep * 0.75, co * 0.7, si * 0.7, 0.7, 0.6);
    fv(g, f, cx + co * r * 0.62, cy + si * r * 0.62, d + dep * (tip ? 0.85 : 0.4), tx, ty, 0.75, tip ? 1 : 0.6);
    const q = tip ? r : r * 0.78;
    fv(g, f, cx + co * q, cy + si * q, d, tx, ty, 0.6, tip ? 0.75 : 0.5);
  }
  for (let k = 0; k < n; k++) { const p = A + k * 3, q = A + ((k + 1) % n) * 3; g.tri(c, p, q); quadI(g, p, p + 1, q + 1, q); quadI(g, p + 1, p + 2, q + 2, q + 1); }
}

/** Moulded rectangular panel frame. */
export function panelFrame(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, t = 0.05, dep = 0.035, d = 0) {
  if (s1 - s0 <= 2 * t || h1 - h0 <= 2 * t) return;
  if (eco || t < 0.05) {
    // one ridged ring with sloped inner and outer edges
    const e = d + dep;
    const ring = (i: number, z: number, ao: number, tilt: number) => {
      const v = g.vertexCount, q = Math.sqrt(1 - 2 * tilt * tilt);
      fv(g, f, s0 + i, h0 + i, z, -tilt, -tilt, q, ao * 0.85); fv(g, f, s1 - i, h0 + i, z, tilt, -tilt, q, ao * 0.85);
      fv(g, f, s1 - i, h1 - i, z, tilt, tilt, q, ao); fv(g, f, s0 + i, h1 - i, z, -tilt, tilt, q, ao);
      return v;
    };
    const A = ring(0, d, 0.7, 0.55), B = ring(t * 0.4, e, 1, 0), C = ring(t, d, 0.7, -0.55);
    for (const [o, n] of [[A, B], [B, C]]) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quadI(g, o + i, o + j, n + j, n + i); }
    return;
  }
  surround(g, f, { s0: s0 + t, h0: h0 + t, s1: s1 - t, h1: h1 - t }, t, dep, d, true);
}

export const TILES: [Hex, Hex, Hex][] = [
  ['#c8b890', '#1f7a64', '#c84a30'], ['#c8bc98', '#2a50a0', '#d89a20'], ['#c89a30', '#1f6a50', '#9a2a20'],
  ['#3a8a7a', '#d8c8a0', '#c84a40'], ['#c8b090', '#b83a50', '#2a7a4a'], ['#2e5aa0', '#d8ccb0', '#d89a20'],
];

/** Peranakan majolica panel: each tile carries a glazed flower. `frame` adds a moulded border around it. */
export function majolica(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, k: number, d = 0.012, rich = true, lean = eco, frame?: Hex) {
  const [bg, a, b] = TILES[k % TILES.length];
  const W = s1 - s0, H = h1 - h0; if (H < 0.1 || W < 0.1) return;
  if (frame) {
    const t = 0.05;
    dm(g, 'plaster', frame);
    if (rich) panelFrame(g, f, s0 - t, h0 - t, s1 + t, h1 + t, t + 0.01, 0.04);
    else { g.box(f, s0 - t, h1, 0, s1 + t, h1 + t, d + 0.03, 1 | 32); g.box(f, s0 - t, h0 - t, 0, s1 + t, h0, d + 0.03, 1 | 16); g.rect(f, s0 - t, h0, s0, h1, d + 0.03); g.rect(f, s1, h0, s1 + t, h1, d + 0.03); }
  }
  const ny = Math.max(1, Math.round(H / 0.15)), nx = Math.max(1, Math.round(W / (H / ny))), tw = W / nx, th = H / ny;
  const dia = (x: number, y: number, q: number, e: number) => { const v = fv(g, f, x, y - q, e, 0, 0, 1); fv(g, f, x + q, y, e, 0, 0, 1); fv(g, f, x, y + q, e, 0, 0, 1); fv(g, f, x - q, y, e, 0, 0, 1); quadI(g, v, v + 1, v + 2, v + 3); };
  if (!rich) {
    // distant version: the average tone of the tiles with a faint row of small motifs
    const avg = mixHex(bg, a, 0.6);
    dm(g, 'tile', avg); g.rect(f, s0, h0, s1, h1, d);
    dm(g, 'tile', mixHex(avg, b, 0.8));
    const n = clamp(Math.round(W / 0.2), 1, 8), m2 = clamp(Math.round(H / 0.2), 1, 4), w = W / n, h = H / m2, r = Math.min(w, h) * 0.36;
    for (let i = 0; i < n; i++) for (let j = 0; j < m2; j++) dia(s0 + w * (i + 0.5), h0 + h * (j + 0.5), r, d + 0.004);
    return;
  }
  dm(g, 'paint', bg, 1, 0, -0.2); g.rect(f, s0, h0, s1, h1, d);
  const r = Math.min(tw, th) * 0.46, simple = lean || nx * ny > 48;
  dm(g, 'paint', a, 1, 0, -0.2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = s0 + (i + 0.5) * tw, y = h0 + (j + 0.5) * th;
    dia(x, y, r, d + 0.004);
    if (!simple) {
      // corner quarters join into a second motif
      const q = r * 0.45, x0 = x - tw / 2, y0 = y - th / 2;
      g.tri(fv(g, f, x0, y0, d + 0.004, 0, 0, 1), fv(g, f, x0 + q, y0, d + 0.004, 0, 0, 1), fv(g, f, x0, y0 + q, d + 0.004, 0, 0, 1));
      g.tri(fv(g, f, x0 + tw, y0 + th, d + 0.004, 0, 0, 1), fv(g, f, x0 + tw - q, y0 + th, d + 0.004, 0, 0, 1), fv(g, f, x0 + tw, y0 + th - q, d + 0.004, 0, 0, 1));
    }
  }
  dm(g, 'paint', b, 1, 0, -0.2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = s0 + (i + 0.5) * tw, y = h0 + (j + 0.5) * th, q = r * 0.55;
    if (simple) g.tri(fv(g, f, x - q, y - q * 0.6, d + 0.008, 0, 0, 1), fv(g, f, x + q, y - q * 0.6, d + 0.008, 0, 0, 1), fv(g, f, x, y + q, d + 0.008, 0, 0, 1));
    else dia(x, y, r * 0.5, d + 0.008);
  }
}

// Repeated pieces are authored once and stamped with the current surface.
const BALUSTER = defineModule((g) => lathe(g, 0, 0, 0, [[0.9, 0], [1.25, 0.33], [0.55, 0.78], [0.9, 1]].map(([r, y]) => [r * 0.06, y * 0.7] as [number, number]), 4), { mat: 'plaster' });
const URN = defineModule((g) => lathe(g, 0, 0, 0, [[0.1, 0], [0.06, 0.08], [0.15, 0.25], [0.08, 0.4], [0.1, 0.45], [0, 0.62]], 6), { mat: 'plaster' });
const KEY = defineModule((g, f) => {
  const P = (s: number, h: number, d: number) => at(f, s, h, d);
  g.quad(P(-0.07, 0, 0.1), P(0.07, 0, 0.1), P(0.1, 0.3, 0.1), P(-0.1, 0.3, 0.1));
  g.quad(P(-0.07, 0, 0), P(0.07, 0, 0), P(0.07, 0, 0.1), P(-0.07, 0, 0.1), [0.6, 0.6, 0.8, 0.8]);
  g.quad(P(0.07, 0, 0.1), P(0.07, 0, 0), P(0.1, 0.3, 0), P(0.1, 0.3, 0.1));
  g.quad(P(-0.07, 0, 0), P(-0.07, 0, 0.1), P(-0.1, 0.3, 0.1), P(-0.1, 0.3, 0));
}, { mat: 'plaster' });

/** Turned vase baluster. */
export function baluster(g: Sink, f: Frame, s: number, h: number, d: number, H: number, r = 0.055) {
  stamp(g, BALUSTER, f, s, h, d, [r / 0.06, H / 0.7, r / 0.06], true);
}
/** Urn finial. */
export function urn(g: Sink, f: Frame, s: number, h: number, d: number, k = 1) {
  stamp(g, URN, f, s, h, d, [k, k, k], true);
}

/** Cast-iron railing whose front lies at d. */
export function railing(g: Sink, f: Frame, s0: number, s1: number, h0: number, H: number, d: number, fancy: boolean, gap = 0.14) {
  if (eco) {
    // same layout as the shared railing, with flat bars
    g.box(f, s0, h0 + H - 0.05, d - 0.06, s1, h0 + H, d, 1 | 32, 1); g.rect(f, s0, h0 + 0.08, s1, h0 + 0.11, d - 0.03);
    const n = Math.max(2, Math.round((s1 - s0) / gap));
    for (let i = 0; i <= n; i++) { const x = s0 + 0.015 + ((s1 - s0 - 0.03) * i) / n; g.rect(f, x - 0.014, h0, x + 0.014, h0 + H - 0.05, d - 0.025); }
  } else coreRailing(g, f, s0 + 0.025, s1 - 0.025, h0, d - 0.03, { height: H, gap, post: 1.6 });
  if (!fancy) return;
  const n = Math.max(1, Math.round((s1 - s0) / (eco ? 0.6 : 0.4))), p = (s1 - s0) / n, y = h0 + H * 0.55;
  for (let i = 0; i < n; i++) {
    const x = s0 + i * p, c = x + p / 2, e = d - 0.012;
    bar(g, f, x, y, c, y + 0.14, 0.02, e); bar(g, f, c, y + 0.14, x + p, y, 0.02, e);
    bar(g, f, x, y, c, y - 0.14, 0.02, e); bar(g, f, c, y - 0.14, x + p, y, 0.02, e);
  }
}

/** Bladed metal vent. */
export function grille(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, c: Hex, d = 0) {
  dm(g, 'rubber', '#262422', 0.6); g.rect(f, s0, h0, s1, h1, d + 0.005);
  dm(g, 'metal', c); louvres(g, f, { s0, h0, s1, h1 }, d + 0.06, 0.12, 0.05);
}

/** Scrolled console bracket under a ledge. */
export function console_(g: Sink, f: Frame, x: number, top: number, w: number, H: number, dep: number) {
  const hw = w / 2, pts: [number, number][] = eco ? [[0.02, -H], [dep * 0.5, -H * 0.45], [dep, 0]] : [[0.02, -H], [dep * 0.4, -H * 0.6], [dep, -H * 0.15], [dep, 0]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = pts[i], [c, e] = pts[i + 1];
    g.quad(at(f, x - hw, top + b, a), at(f, x + hw, top + b, a), at(f, x + hw, top + e, c), at(f, x - hw, top + e, c), [0.7, 0.7, 0.9, 0.9]);
    g.quad(at(f, x - hw, top + b, 0), at(f, x - hw, top + b, a), at(f, x - hw, top + e, c), at(f, x - hw, top + e, 0), [0.6, 0.9, 0.9, 0.6]);
    g.quad(at(f, x + hw, top + b, a), at(f, x + hw, top + b, 0), at(f, x + hw, top + e, 0), at(f, x + hw, top + e, c), [0.9, 0.6, 0.6, 0.9]);
  }
}

/** Pierced ventilation grille. */
export function vent(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, c: Hex, d = 0) {
  dm(g, 'rubber', '#262422', 0.6); g.rect(f, s0, h0, s1, h1, d + 0.01);
  dm(g, 'plaster', c);
  const n = Math.max(1, Math.round((s1 - s0) / (h1 - h0))), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { const x = s0 + i * w; bar(g, f, x, h0, x + w, h1, 0.035, d + 0.02); bar(g, f, x, h1, x + w, h0, 0.035, d + 0.02); }
  g.box(f, s0 - 0.04, h0 - 0.04, d, s1 + 0.04, h0, d + 0.04, 1 | 32); g.box(f, s0 - 0.04, h1, d, s1 + 0.04, h1 + 0.04, d + 0.04, 1 | 32);
}

/** Tapered keystone. */
export function keystone(g: Sink, f: Frame, x: number, h0: number, h1: number, w: number, dep: number) {
  stamp(g, KEY, f, x, h0, 0, [w / 0.2, (h1 - h0) / 0.3, dep / 0.1], true);
}

/** Small triangular pediment over an opening. */
export function hoodPediment(g: Sink, f: Frame, s0: number, s1: number, h: number, rise: number, dep = 0.1) {
  const cx = (s0 + s1) / 2;
  g.shape(f, [[s0, h], [s1, h], [cx, h + rise]], dep * 0.5);
  bar(g, f, s0 - 0.03, h, cx, h + rise + 0.02, 0.07, dep, dep); bar(g, f, cx, h + rise + 0.02, s1 + 0.03, h, 0.07, dep, dep);
}
