import type { Rect } from '../../kit/atlas';
import type { Batch, Surf } from '../../kit/batch';
import { CP } from './patterns';

/**
 * One baked photograph: sheet rect, relief grid [nx, ny, ...], silhouette spans per row and aspect.
 * `o` places a piece cut from a larger object [x, y, height] in units of that object's height; `l` lists shelf lines and `t` the tops of the goods on them.
 */
export interface Pic { r: Rect; h?: number[]; s?: number[]; a?: number; o?: number[]; l?: number[]; t?: number[] }
export type Photos = Record<string, Pic>;

/** Photographs in use while generating; null builds the procedural fittings. */
export let PH: Photos | null = null;
export const usePhotos = (p: Photos | null) => { PH = p; };

const surfs = new Map<string, Surf>();
/** Surface showing the sheet. `keep` is how much of the photograph's own light survives. */
export function ps(rough = 0.6, keep = 0.5, tint = 0xffffff): Surf {
  const k = `${rough}/${keep}/${tint}`;
  let s = surfs.get(k);
  if (!s) surfs.set(k, (s = { c: tint, r: rough, m: keep, p: CP.photo }));
  return s;
}
export const pic = (n: string) => PH![n];

/** Part of a rect, in 0..1 with v up. */
export const sub = (r: Rect, u0: number, v0: number, u1: number, v1: number): Rect => [r[0] + (r[2] - r[0]) * u0, r[1] + (r[3] - r[1]) * v0, r[0] + (r[2] - r[0]) * u1, r[1] + (r[3] - r[1]) * v1];

function height(p: Pic, u: number, v: number) {
  const h = p.h; if (!h) return 0.5;
  const nx = h[0], ny = h[1], x = Math.min(nx - 1e-4, Math.max(0, u * nx)), y = Math.min(ny - 1e-4, Math.max(0, v * ny)), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (a: number, b: number) => h[2 + b * (nx + 1) + a] / 99;
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}

/**
 * Grid surface. `f(s, t, out)` fills position and normal; uv runs over rect r.
 * The grid winds counter-clockwise in (s, t).
 */
function grid(b: Batch, r: Rect, nu: number, nv: number, f: (s: number, t: number, o: number[]) => void) {
  const k = b.count, o = [0, 0, 0, 0, 0, 1];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv; f(s, t, o);
    b.vert(o[0], o[1], o[2], o[3], o[4], o[5], r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i; b.tri(a, a + 1, a + nu + 2); b.tri(a, a + nu + 2, a + nu + 1); }
}

/** Upright relief facing +z, showing the window `w` of the picture. */
export function relief(b: Batch, n: string, x0: number, y0: number, x1: number, y1: number, z: number, amp = 0.04, w: Rect = [0, 0, 1, 1], nu = 12, nv = 8) {
  const p = pic(n), flip = w[2] < w[0];
  if (amp <= 0) { nu = 1; nv = 1; }
  grid(b, sub(p.r, ...w), nu, nv, (s, t, o) => {
    const u = w[0] + (w[2] - w[0]) * s, v = w[1] + (w[3] - w[1]) * t, e = 0.04, d = flip ? -e : e;
    const edge = Math.min(1, Math.min(s, 1 - s, t, 1 - t) * 8);
    o[0] = x0 + (x1 - x0) * s; o[1] = y0 + (y1 - y0) * t; o[2] = z + amp * height(p, u, v) * edge;
    o[3] = amp ? -(height(p, u + d, v) - height(p, u - d, v)) * 0.5 : 0; o[4] = amp ? -(height(p, u, v + e) - height(p, u, v - e)) * 0.5 : 0; o[5] = 1;
  });
}

/** Horizontal bed of food or goods, heaped by `dome` and broken up by the picture's relief. */
export function bed(b: Batch, n: string, x: number, y: number, z: number, w: number, d: number, dome: number, amp: number, win: Rect = [0, 0, 1, 1], g = 6) {
  const p = pic(n);
  const H = (s: number, t: number) => Math.pow(Math.max(0, Math.sin(s * Math.PI) * Math.sin(t * Math.PI)), 0.6) * (dome + amp * (height(p, win[0] + (win[2] - win[0]) * s, win[1] + (win[3] - win[1]) * t) - 0.5));
  grid(b, sub(p.r, ...win), g, g, (s, t, o) => {
    const e = 0.08;
    o[0] = x + (s - 0.5) * w; o[1] = y + H(s, t); o[2] = z + (0.5 - t) * d;
    o[3] = -(H(s + e, t) - H(s - e, t)) / (2 * e * w) * 0.6; o[4] = 1; o[5] = (H(s, t + e) - H(s, t - e)) / (2 * e * d) * 0.6;
  });
}

/** Round serving seen from above: a polar mesh whose rings follow `prof(t)` (t 0 centre, 1 rim) plus relief. */
export function serving(b: Batch, n: string, x: number, y: number, z: number, r: number, prof: (t: number) => number, amp: number, rings = 4, seg = 16, rot = 0, crop = 1) {
  const p = pic(n), R = p.r, k = b.count;
  const H = (t: number, a: number) => prof(t) + amp * height(p, 0.5 + Math.cos(a + rot) * t * 0.5 * crop, 0.5 + Math.sin(a + rot) * t * 0.5 * crop);
  const put = (t: number, a: number) => {
    const cs = Math.cos(a), sn = Math.sin(a), e = 0.06, sl = (H(Math.min(1, t + e), a) - H(Math.max(0, t - e), a)) / (2 * e * r) * 0.5;
    b.vert(x + cs * r * t, y + H(t, a), z - sn * r * t, -cs * sl, 1, sn * sl, R[0] + (R[2] - R[0]) * (0.5 + Math.cos(a + rot) * t * 0.5 * crop), R[1] + (R[3] - R[1]) * (0.5 + Math.sin(a + rot) * t * 0.5 * crop));
  };
  put(0, 0);
  for (let j = 1; j <= rings; j++) for (let i = 0; i < seg; i++) put(j / rings, (i / seg) * Math.PI * 2);
  for (let i = 0; i < seg; i++) {
    const q = (i + 1) % seg; b.tri(k, k + 1 + i, k + 1 + q);
    for (let j = 1; j < rings; j++) { const a = k + 1 + (j - 1) * seg, c = a + seg; b.tri(a + i, c + i, c + q); b.tri(a + i, c + q, a + q); }
  }
}

/**
 * Closed body lofted through the silhouette of a photograph, standing on y with height h.
 * `thick` is depth over width; `boxy` squares the section.
 */
export function body(b: Batch, n: string, x: number, y: number, z: number, h: number, thick = 0.7, seg = 10, boxy = 1, step = 1) {
  const p = pic(n), S = p.s!, R = p.r, rows = S.length / 2 - 1, w = h * p.a!, k = b.count;
  let m = 0;
  const count = Math.ceil(rows / step);
  for (let q = 0; q <= count; q++, m++) {
    const j = Math.min(rows, q * step);
    const t = j / rows, l = S[j * 2], r = S[j * 2 + 1], c = (l + r) / 2, hw = Math.max(0.01, (r - l) / 2) * (j === 0 || j === rows ? (boxy < 1 ? 0.97 : 0.85) : 1);
    const j0 = Math.max(0, j - 1), j1 = Math.min(rows, j + 1), slope = (((S[j1 * 2 + 1] - S[j1 * 2]) - (S[j0 * 2 + 1] - S[j0 * 2])) * 0.5 * w) / (((j1 - j0) / rows) * h);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.abs(ca) ** boxy, ez = Math.sign(sa) * Math.abs(sa) ** boxy;
      // Pull the projection in from the outline so the flanks keep some texture.
      const u = c + ex * hw * 0.9;
      b.vert(x + (c - 0.5 + ex * hw) * w, y + t * h, z + ez * hw * w * thick, ca, Math.max(-0.8, Math.min(0.8, -slope)) * 0.6, sa / Math.max(thick, 0.4), R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * t);
    }
  }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const a = k + j * seg + i, c = k + j * seg + ((i + 1) % seg); b.tri(a, a + seg, c + seg); b.tri(a, c + seg, c); }
  const top = k + (m - 1) * seg;
  for (let i = 1; i < seg - 1; i++) { b.tri(k, k + i, k + i + 1); b.tri(top, top + i + 1, top + i); }
}

/** Box clad on its sides and, optionally, its top. */
export function clad(b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number, d: number, top?: Rect) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
  b.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], r).quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], r);
  b.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], r).quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], r);
  if (top) b.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
}

/** Cylinder wall wrapped with a picture, mirrored so the seam closes. */
export function wrap(b: Batch, r: Rect, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 12) {
  const k = b.count;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a), u = r[0] + (r[2] - r[0]) * (1 - Math.abs((i / seg) * 2 - 1));
    b.vert(x + c * r0, y, z + s * r0, c, 0, s, u, r[1]); b.vert(x + c * r1, y + h, z + s * r1, c, 0, s, u, r[3]);
  }
  for (let i = 0; i < seg; i++) { const j = k + i * 2; b.tri(j, j + 2, j + 3); b.tri(j, j + 3, j + 1); }
}

/** Upright round item: a cylinder carrying the middle of its photograph. */
export function turned(b: Batch, n: string, x: number, y: number, z: number, h: number, taper = 1, seg = 12) {
  const p = pic(n), r = (h * p.a!) / 2, t = sub(p.r, 0.15, 0.08, 0.85, 0.92);
  wrap(b, t, x, y, z, r * taper, r, h, seg);
  serving(b, n, x, y + h, z, r, () => 0, 0, 1, seg, 0, 0.3);
}


/** Lofts one piece of a split object whose full height is h. Returns the piece's [x, y, height, width]. */
export function part(b: Batch, n: string, x: number, y: number, z: number, h: number, thick = 0.7, seg = 10, boxy = 1, step = 1) {
  const p = pic(n), [ox, oy, oh] = p.o!, ph = oh * h, px = x + ox * h, py = y + oy * h;
  body(b, n, px, py, z, ph, thick, seg, boxy, step);
  return [px, py, ph, ph * p.a!];
}

/** Smooth strap arched from x0 to x1, rising by `rise`. Its section is r wide in the arch's plane and `flat` of that deep. */
function strap(b: Batch, x0: number, x1: number, y: number, z: number, rise: number, r: number, n = 6, lean = 0, flat = 1, uv: Rect = [0, 0, 1, 1]) {
  const hw = (x1 - x0) / 2;
  grid(b, uv, 4, n, (s, t, o) => {
    const a = t * Math.PI, c = Math.cos(a), sn = Math.sin(a), q = s * Math.PI * 2, cq = Math.cos(q), sq = Math.sin(q);
    const l = Math.hypot(rise * c, hw * sn), ox = (-rise * c) / l, oy = (hw * sn) / l;
    o[0] = x0 + hw - hw * c + ox * cq * r; o[1] = y + rise * sn + oy * cq * r; o[2] = z + lean * sn + sq * r * flat;
    o[3] = ox * cq * flat; o[4] = oy * cq * flat; o[5] = sq;
  });
}

/** Bag standing on y with overall height h: a lofted body under open, modelled handles. */
export function carry(b: Batch, n: string, x: number, y: number, z: number, h: number, thick = 0.45, seg = 8, tint = 0xffffff) {
  const p = pic(n), o = p.o!;
  b.use(ps(0.8, 0.7, tint));
  const [cx, , bh, w] = part(b, n, x, y - o[1] * h, z, h, thick, seg, n === 'tote' ? 0.5 : 0.7, 1);
  const top = y + bh - h * 0.02, rise = h - bh + h * 0.02, d = w * thick * 0.3, r = h * 0.022;
  if (n === 'tote') {
    const S = p.s!, l = S[S.length - 2], e = S[S.length - 1], c = (l + e) / 2, hw = ((e - l) / 2) * 0.97 * w, mx = cx + (c - 0.5) * w;
    // Dark lining inside the mouth of the bag.
    const k = b.use({ c: 0x6a4a50, r: 0.9 }).vert(mx, y + bh + 0.002, z, 0, 1, 0, 0, 0);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      b.vert(mx + Math.sign(ca) * Math.abs(ca) ** 0.5 * hw * 0.86, y + bh + 0.002, z + Math.sign(sa) * Math.abs(sa) ** 0.5 * hw * thick * 0.78, 0, 1, 0, 0, 0);
      b.tri(k, k + 1 + ((i + 1) % seg), k + 1 + i);
    }
    // The handles continue the tabs sewn on the bag in its picture.
    const X = (u: number) => mx + ((u - c) / 0.9) * w, dz = hw * thick * 0.86;
    b.use(ps(0.8, 0.7, tint));
    for (const s of [-1, 1]) strap(b, X(0.24), X(0.675), top - h * 0.03, z + s * dz, rise + h * 0.03, w * 0.045, seg > 10 ? 12 : 6, -s * dz * 0.75, 0.4, sub(p.r, 0.225, 0.965, 0.255, 0.985));
    return;
  }
  b.use({ c: { pack: 0x5a5c40, carriers: 0xe0e0dc, carriersRed: 0xc8483c }[n] ?? 0x888888, r: 0.8, p: CP.cloth });
  if (n === 'pack') strap(b, cx - w * 0.12, cx + w * 0.12, top, z, rise, r, 4);
  else for (const s of [-1, 1]) strap(b, cx - w * 0.28, cx + w * 0.28, top, z + s * d, rise, r * 1.5, 5, -s * d * 0.8);
}

/** Whole bird with separately lofted legs, hung from its neck. `y` is the foot of the full height h. */
export function bird(b: Batch, n: string, y: number, h: number) {
  const [cx, , bh] = part(b, n, 0, y, 0, h, 0.85, 12, 1, 1), top = y + pic(n).o![1] * h + bh;
  for (const s of ['L', 'R']) part(b, n + s, 0, y, h * 0.03, h, 1, 6, 1, 1);
  b.use({ c: n === 'hen' ? 0xc8b088 : n === 'duck' ? 0x5a2412 : 0x7a3c14, r: 0.35, p: CP.gloss });
  b.push(cx, top - h * 0.1, 0, 0, 0, -0.15).lathe(0, 0, 0, [[h * 0.1, 0], [h * 0.055, h * 0.1], [h * 0.04, h * 0.24], [0, h * 0.28]], 6, true).pop();
}

/** Dense round surface following a picture's relief, shaded in both directions. */
export function closeUp(b: Batch, n: string, x: number, y: number, z: number, r: number, amp: number, rings = 48, seg = 144) {
  const p = pic(n), R = p.r, k = b.count, e = 0.012;
  const H = (u: number, v: number) => amp * height(p, 0.5 + u * 0.5, 0.5 + v * 0.5);
  const put = (u: number, v: number) => {
    const du = (H(u + e, v) - H(u - e, v)) / (2 * e * r), dv = (H(u, v + e) - H(u, v - e)) / (2 * e * r);
    b.vert(x + u * r, y + H(u, v), z - v * r, -du * 0.7, 1, dv * 0.7, R[0] + (R[2] - R[0]) * (0.5 + u * 0.5), R[1] + (R[3] - R[1]) * (0.5 + v * 0.5));
  };
  put(0, 0);
  for (let j = 1; j <= rings; j++) for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; put((Math.cos(a) * j) / rings, (Math.sin(a) * j) / rings); }
  for (let i = 0; i < seg; i++) {
    const q = (i + 1) % seg; b.tri(k, k + 1 + i, k + 1 + q);
    for (let j = 1; j < rings; j++) { const a = k + 1 + (j - 1) * seg, c = a + seg; b.tri(a + i, c + i, c + q); b.tri(a + i, c + q, a + q); }
  }
}

/** Block of goods standing against a wall at z0: pictured front, shaded flanks and top. */
export function block(b: Batch, front: Rect, side: Rect, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, keep = 0.75) {
  b.use(ps(0.7, keep)).quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], front);
  b.use(ps(0.7, keep, 0xa8a8a8)).quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], side).quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], side);
  b.use(ps(0.7, keep, 0xd0d0d0)).quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], side);
}
