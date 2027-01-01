// Local character for the garden, river and heritage themes. Frames follow props.ts: +z faces the road.
import { Ctx, type PathInfo } from './ctx';
import { E, Frame, Geo, P, UP, add, len, lerp3, lin, mat, mul, shade, sub, type Mat, type V3 } from './geo';
import { frond, shrub } from './planting';
import { stand, blob, board, glow, lampM, lantern, pool, rubber, smallLantern, type Kit } from './props';
import type { Cell } from './textures';
import type { ThemeId } from './types';

export const isLocal = (id: ThemeId) => id === 'garden' || id === 'river' || id === 'heritage';

const timber = mat(0x6e5a48, { pat: P.wood, rough: 0.85 });
const darkTimber = mat(0x4e3524, { pat: P.wood, rough: 0.85 });
const iron = mat(0x26292b, { pat: P.metal, metal: 0.6, rough: 0.5 });
const rope = mat(0x9c8560, { rough: 1 });
const gold = mat(0xa88e58, { rough: 0.45, metal: 0.4 });
const lacquer = mat(0x84443c, { pat: P.wood, rough: 0.5 });
const tile = mat(0x8a4430, { pat: P.planks, rough: 0.8 });
const stone = (k: Kit) => mat(k.t.concrete, { pat: P.stone });
const SHADES = [0xc9d8c0, 0xe6cfa8, 0xd9a89a, 0xa9c4c4, 0xe8dcb8];
const shadow = (k: Kit, f: Frame, r: number) => blob(k.ctx.geo(k.ms, 'shade'), f.o, r, r, 0.8);

/** Sagging cable between two points. */
export function cable(g: Geo, a: V3, b: V3, sag: number, n = 8, r = 0.025, m: Mat = iron): V3[] {
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) pts.push(add(lerp3(a, b, i / n), UP, -sag * 4 * (i / n) * (1 - i / n)));
  g.sweepTube(pts, r, m, 3);
  return pts;
}

/** Pitched clay-tile roof in frame f, ridge along x. */
function roof(g: Geo, f: Frame, w: number, d: number, y: number, h: number, up = 0.25) {
  for (const sz of [-1, 1]) {
    const A = f.p(-w / 2 - up, y, (sz * d) / 2), B = f.p(w / 2 + up, y, (sz * d) / 2);
    g.quad2(A, B, f.p(w / 2 - 0.3, y + h, 0), f.p(-w / 2 + 0.3, y + h, 0), tile, [0, 0, w, 0, w, d, 0, d]);
    for (const sx of [-1, 1]) g.tube(f.p((sx * w) / 2, y, (sz * d) / 2), f.p(sx * (w / 2 + 0.7), y + up * 2, sz * (d / 2 + 0.3)), 0.12, 0.05, tile, 4);
  }
  for (const sx of [-1, 1]) { const a = f.p((sx * w) / 2, y, -d / 2), b = f.p((sx * w) / 2, y, d / 2), c = f.p(sx * (w / 2 - 0.3), y + h, 0); g.tri3(a, b, c, shade(tile, 0.8)); g.tri3(b, a, c, shade(tile, 0.8)); }
  g.beam(f, [-w / 2, y + h, 0], [w / 2, y + h, 0], 0.14, darkTimber);
}

/** Themed overhead structure. Returns the frame depth of the cross beam. */
export function localGantry(k: Kit, f: Frame, x0: number, x1: number, H: number, slope: number, big: boolean, cell: Cell): number {
  const { g, d, t, ctx } = k, r = ctx.rand, span = x1 - x0, cx = (x0 + x1) / 2;
  const plate = (y: number, z: number, wMax: number) => {
    const w = Math.min(span - 5, wMax), h = w / cell.aspect;
    board(k, f, cx, y + h / 2, z, w, h, cell, 0.4, 0, true);
    return h;
  };
  const cols = [x0, x1].map((x) => [x, -x * slope] as const);
  if (t.id === 'garden') {
    // Timber pergola overgrown with vines.
    for (const [x, y] of cols) {
      g.box(f, x, y + 0.4, 0, 1.7, 1.2, 2.6, stone(k));
      for (const z of [-0.9, 0.9]) g.box(f, x, (H + 1 + y) / 2, z, 0.45, H + 1 - y, 0.45, timber);
      if (ctx.opts.hostPlanting) {
        const o = x + Math.sign(x) * 1.6;
        ctx.planting.push({ species: 'bougainvillea', points: [f.p(o, y, -0.8), f.p(o, y, 0.8)], flip: false });
        ctx.planting.push({ species: 'bougainvillea-drape', points: [f.p(x - 1, H + 1, 1.2), f.p(x + 1.5, H + 1, 1.2)], flip: true });
        continue;
      }
      shrub(g, f.p(x + Math.sign(x) * 1.2, y, 0), 1.5, 1.8, r, 0xa86a80, true);
      for (let h = 1.5; h < H; h += 1.6) shrub(g, f.p(x + (r() - 0.5) * 0.6, h, (r() - 0.5) * 1.8), 0.7, 1.3, r, r() < 0.5 ? 0xa86a80 : undefined);
    }
    for (const z of [-0.9, 0.9]) g.box(f, cx, H + 0.5, z, span + 3, 0.6, 0.35, timber, true);
    for (let x = x0; x <= x1; x += 1.8) d.box(f, x, H + 0.95, 0, 0.18, 0.3, 3.2, darkTimber, true);
    if (ctx.opts.hostPlanting) for (const [a, b] of big ? [[x0, cx - 8], [cx + 8, x1]] : [[x0, x1]]) { if (b! - a! > 2) ctx.planting.push({ species: 'bougainvillea-drape', points: [f.p(a!, H + 1, 1.2), f.p(b!, H + 1, 1.2)], flip: true }); }
    else for (let x = x0; x <= x1; x += 2.6) if (r() < 0.75 && (!big || Math.abs(x - cx) > 8)) shrub(g, f.p(x, H + 0.3 + r() * 0.3, (r() - 0.5) * 1.6), 1.2 + r() * 0.5, 1.3, r, r() < 0.6 ? 0xa86a80 : undefined);
    if (big) plate(H + 1.2, 1.2, 15);
    for (let x = x0 + 2; x < x1 - 1; x += 3) { smallLantern(g, f.p(x, H - 0.1, 0.9), 0.22, 0xf0b060); }
    return 1.2;
  }
  if (t.id === 'river') {
    // Riveted harbour gantry on twin masts with stays.
    const navy = mat(t.trim, { pat: P.metal, metal: 0.5, rough: 0.5 }), top = H + (big ? 5 : 3.5);
    for (const [x, y] of cols) {
      g.box(f, x, y + 0.5, 0, 2.2, 1.6, 2.2, stone(k));
      g.tube(f.p(x, y + 1.2, 0), f.p(x, top, 0), 0.5, 0.3, navy, 8, true);
      g.tube(f.p(x, H - 2, 0), f.p(x, H - 1, 0), 0.45, 0.44, mat(t.accent, { pat: P.paint }), 8);
      for (const u of [0.18, 0.36]) d.beam(f, [x, top - 0.3, 0], [x + (x < cx ? 1 : -1) * span * u, H + 0.8, 0], 0.05, iron, 3);
      d.beam(f, [x, top - 0.3, 0], [x + (x < cx ? -4 : 4), y, -3], 0.05, iron, 3);
    }
    g.box(f, cx, H + 0.4, 0, span, 0.8, 0.5, navy, true);
    if (big) plate(H + 1, 0.4, 15);
    else {
      // Signal bunting.
      const n = Math.floor(span / 1.6);
      for (let i = 1; i < n - 1; i++) {
        const x = x0 + (i / n) * span, m = mat(t.cloth[i % t.cloth.length]!, { pat: P.cloth });
        const a = f.p(x, H, 0), b = f.p(x + 1.1, H, 0), c = f.p(x + 0.55, H - 1.1, 0);
        g.tri3(a, c, b, m); g.tri3(b, c, a, m);
      }
    }
    return 0.5;
  }
  // Lacquered gateway with tiled roofs.
  for (const [x, y] of cols) for (const o of [0, 2.2]) {
    const xx = x + Math.sign(x) * o, h = o ? H - 2.5 : H + 2.5;
    g.box(f, xx, y + 0.5, 0, 1.1, 1.4, 1.5, stone(k));
    g.post(f, xx, y + 1, 0, h, o ? 0.3 : 0.42, lacquer, 8);
    if (o) { g.box(f, xx - Math.sign(x) * 1.1, h - 0.3, 0, 2.4, 0.5, 0.4, mat(0x2f5d50, { pat: P.wood }), true); roof(g, f.child(xx - Math.sign(x) * 0.6, 0, 0), 3.6, 2.2, h, 1); }
  }
  const jade = mat(0x2f5d50, { pat: P.wood });
  g.box(f, cx, H + 0.4, 0, span, 0.8, 0.6, jade, true);
  g.box(f, cx, H + 0.02, 0, span, 0.08, 0.65, gold, true);
  let y = H + 0.8;
  if (big) { y += plate(H + 0.9, 0.4, 15) + 0.2; for (const [x] of cols) g.post(f, x, H, 0, y, 0.4, lacquer, 8); }
  g.box(f, cx, y + 0.2, 0, span + 1, 0.4, 0.7, lacquer, true);
  roof(g, f.child(cx, 0, 0), Math.min(span + 2, big ? span : span * 0.6), 2.8, y + 0.5, 1.4, 0.4);
  if (!big) for (const [x] of cols) roof(g, f.child(x, 0, 0), 5, 2.6, H + 2.4, 1.2);
  for (let x = x0 + 1.5; x < x1 - 1; x += 2.5) if (!big || Math.abs(x - cx) > 4) lantern(g, f.p(x, H - 0.55, 0), 0.4, Math.round(x / 2.5) % 3 ? 0xb8483a : 0xc09a50);
  return 0.6;
}

/** Timber garden lamp or twin-globe quayside lamp. */
export function localLamp(k: Kit, f: Frame, H: number, real: boolean) {
  const { g, t } = k, c = lin(t.light);
  let head: V3;
  if (t.id === 'garden') {
    const h = Math.min(H, 6.5);
    // Slim dark park column with a flat head, as along the paths of Gardens by the Bay.
    g.lathe(f, 0, -0.3, 0, [[0.16, 0], [0.14, 0.9], [0.1, 1.0], [0.07, h + 0.3]], iron, 6);
    g.beam(f, [0, h - 0.1, 0], [0, h, 1.2], 0.05, iron);
    g.box(f, 0, h + 0.02, 1.5, 0.32, 0.1, 0.8, iron, true);
    g.box(f, 0, h - 0.05, 1.5, 0.24, 0.05, 0.64, lampM(t.light, 4), true);
    head = f.p(0, h - 0.15, 1.5);
    glow(k.fx, head, c, 2.4, 0.8);
  } else {
    const h = Math.min(H, 7);
    g.lathe(f, 0, -0.2, 0, [[0.35, 0], [0.28, 0.8], [0.14, 1.4], [0.1, h]], iron, 6);
    for (const x of [-0.9, 0.9]) {
      g.beam(f, [0, h - 0.9, 0], [x, h - 0.4, 0.3], 0.05, iron);
      g.blob(f.p(x, h - 0.1, 0.3), 0.3, 0.3, 0.3, mat(t.light, { glow: 2.6, mode: E.paper }), 6, 4);
      glow(k.fx, f.p(x, h - 0.1, 0.3), c, 1.8, 0.7);
    }
    head = f.p(0, h, 0.3);
  }
  if (!k.ctx.local) pool(k.fx, f.p(0, 0, 4), 10, c, 0.06);
  k.ctx.fixture(head, f.p(0, 0, 6.5), 1.7, 24, 1.2, t.light);
  k.ctx.lamp(add(head, f.d(0, 0, 1), 5), 34, 1.25, real ? 'street' : undefined);
  k.ctx.count('lightPoles');
}

// ---------- garden
export function bed(k: Kit, f: Frame) {
  const r = k.ctx.rand, fl = [0xa86a80, 0xc0a868, 0xe8e4da, 0xa8684c][Math.floor(r() * 4)];
  k.g.lathe(new Frame(f.o, mul(f.x, 4), UP, mul(f.z, 2.2)), 0, -0.3, 0, [[1, 0], [1, 0.7], [0.9, 0.75], [0.01, 0.8]], stone(k), 10);
  if (k.ctx.opts.hostPlanting) {
    k.ctx.planting.push({ species: 'bed-layered', points: [f.p(-2.6, 0.35, 0), f.p(2.6, 0.35, 0)], flip: true });
    k.ctx.count('beds'); return;
  }
  for (let i = 0; i < 5; i++) shrub(k.g, f.p(-2.6 + i * 1.3, 0.35, (r() - 0.5) * 1.6), 1 + r() * 0.5, 0.9 + r() * 1.1 + (i === 2 ? 0.8 : 0), r, i % 2 ? fl : undefined);
  for (let i = 0; i < 2; i++) frond(k.d, f.p((i - 0.5) * 4, 0.4, 1.5), 1.3, r);
  k.ctx.count('beds');
}
export function rocks(k: Kit, f: Frame) {
  const r = k.ctx.rand;
  for (let i = 0; i < 3; i++) k.g.blob(f.p((i - 1) * 1.5, 0.3, (r() - 0.5)), 1 + r() * 0.8, 0.7 + r() * 0.8, 0.9 + r() * 0.5, mat(mul(lin(0x8a8478), 0.7 + r() * 0.4), { pat: P.stone }), 5, 3, r);
  if (k.ctx.opts.hostPlanting) { k.ctx.planting.push({ species: 'broadleaf-cluster', points: [f.p(2.8, 0, 0.5), f.p(2.9, 0, 0.5)], flip: false }); return; }
  shrub(k.g, f.p(2.8, 0, 0.5), 1.1, 1.4, r);
  frond(k.d, f.p(-2.6, 0, 0.8), 1.4, r);
}
export function pergola(k: Kit, f: Frame) {
  const r = k.ctx.rand;
  for (const x of [-4, 0, 4]) for (const z of [-1.3, 1.3]) k.g.box(f, x, 1.6, z, 0.25, 3.4, 0.25, timber);
  for (const z of [-1.3, 1.3]) k.g.box(f, 0, 3.4, z, 9, 0.3, 0.2, timber, true);
  for (let x = -4; x <= 4; x += 1) k.d.box(f, x, 3.65, 0, 0.12, 0.2, 3.4, darkTimber, true);
  if (k.ctx.opts.hostPlanting) k.ctx.planting.push({ species: 'bougainvillea-drape', points: [f.p(-4, 3.8, 1.4), f.p(4, 3.8, 1.4)], flip: true });
  else for (let i = 0; i < 6; i++) shrub(k.g, f.p(-4 + i * 1.6, 3.2, (r() - 0.5) * 1.5), 1.3, 1.1, r, i % 2 ? 0xa86a80 : undefined);
  k.g.box(f, 0, 0.45, 0, 6, 0.12, 0.6, timber, true);
  for (const x of [-2.5, 2.5]) k.d.box(f, x, 0.2, 0, 0.3, 0.4, 0.5, stone(k));
}

// ---------- river
export function cargo(k: Kit, f: Frame) {
  const r = k.ctx.rand, box = mat(0x8a6a48, { pat: P.planks }), sack = mat(0xb09a72, { pat: P.cloth, rough: 1 });
  for (let i = 0; i < 5; i++) k.g.box(f.child(0, 0, 0, (r() - 0.5) * 0.3), -1.6 + (i % 3) * 1.35, i > 2 ? 1.8 : 0.6, 0, 1.25, 1.2, 1.25, shade(box, 0.8 + r() * 0.4));
  for (let i = 0; i < 3; i++) k.g.lathe(f, 2.8 + (i % 2) * 0.9, 0, Math.floor(i / 2) * 0.9, [[0.36, 0], [0.45, 0.55], [0.36, 1.1], [0.01, 1.1]], mat(0x5c3d28, { pat: P.wood }), 7);
  for (let i = 0; i < 3; i++) k.d.blob(f.p(-3.2 + (i % 2) * 0.8, 0.25 + (i === 2 ? 0.4 : 0), 0.6), 0.5, 0.28, 0.35, sack, 5, 3);
  shadow(k, f, 3.5);
}
export function crane(k: Kit, f: Frame) {
  const m = mat(k.ctx.rand() < 0.5 ? k.t.trim : 0x9a3c22, { pat: P.metal, metal: 0.5, rough: 0.55 });
  k.g.lathe(f, 0, -0.3, 0, [[1.6, 0], [1.4, 1.2], [0.01, 1.25]], stone(k), 8);
  k.g.post(f, 0, 0.8, 0, 6, 0.55, m, 8, 0.4);
  k.g.box(f, 0, 3.5, -1.3, 2, 2.2, 2.2, shade(m, 0.8), true);
  for (const x of [-0.5, 0.5]) k.g.beam(f, [x, 3, 0.3], [x * 0.3, 11, 6], 0.16, m);
  k.d.beam(f, [0, 6.5, 0], [0, 11, 6], 0.05, iron, 3);
  k.d.beam(f, [0, 11, 6], [0, 6.5, 6], 0.04, iron, 3);
  k.d.box(f, 0, 6.3, 6, 0.4, 0.5, 0.3, m, true);
  k.ctx.count('cranes');
}
export function lifebuoy(k: Kit, f: Frame) {
  k.g.box(f, 0, 1, 0, 0.18, 2.2, 0.18, timber);
  const o = mat(0xb06a48, { rough: 0.5 }), w = mat(0xe0dcd0, { rough: 0.5 });
  const at = (i: number) => f.p(Math.cos((i / 10) * 6.283) * 0.42, 1.6 + Math.sin((i / 10) * 6.283) * 0.42, 0.2);
  for (let i = 0; i < 10; i++) k.d.tube(at(i), at(i + 1), 0.1, 0.1, i % 5 === 0 ? w : o, 4);
  k.d.lathe(f, 1.2, 0, 0.3, [[0.5, 0], [0.5, 0.2], [0.3, 0.25], [0.25, 0]], rope, 7);
}

/**
 * River bumboat along the frame's x axis: dark painted hull, broad yellow band, canopy and tyre fenders.
 * `L` and `W` are half length and half beam.
 */
export function boat(g: Geo, d: Geo, f: Frame, col: number, cabin = true, L = 6, W = 1.4) {
  const hull = mat(col, { pat: P.wood, rough: 0.6 }), band = mat(0xb8923a, { pat: P.wood, rough: 0.6 }), trim = mat(0x7a3a30, { pat: P.paint, rough: 0.6 });
  const k = Math.min(1.15, Math.max(0.7, W / 1.4)), N = 8;
  const half = (u: number) => W * Math.pow(Math.max(0.03, 1 - Math.pow(Math.abs(u), u > 0 ? 2.4 : 4)), 0.6);
  // v runs from the keel (0) to the gunwale (1).
  const sec = (u: number, v: number, s: number): V3 => {
    const rise = Math.max(0, u) ** 3 * 0.55 + Math.max(0, -u) ** 4 * 0.15;
    const y = (-0.35 + v * 1.3 + rise * (0.5 + 0.5 * v)) * k, w = half(u) * (0.72 + 0.28 * Math.sqrt(v));
    return f.p(u * L, y, s * w);
  };
  const rows: [number, number, Mat][] = [[0, 0.58, hull], [0.58, 0.84, band], [0.84, 1, hull]];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 - 1, b = ((i + 1) / N) * 2 - 1;
    g.ext = [0, 0, 0, 2];
    for (const s of [-1, 1]) for (const [v0, v1, m] of rows) g.quad2(sec(a, v0, s), sec(b, v0, s), sec(b, v1, s), sec(a, v1, s), m, [a * L, v0 * 1.3, b * L, v0 * 1.3, b * L, v1 * 1.3, a * L, v1 * 1.3]);
    g.ext = [0, 0, 0, 0];
    for (const s of [-1, 1]) d.tube(sec(a, 1, s), sec(b, 1, s), 0.06, 0.06, trim, 3);
    g.quad(add(sec(a, 0.85, 1), UP, 0), add(sec(b, 0.85, 1), UP, 0), sec(b, 0.85, -1), sec(a, 0.85, -1), timber);
  }
  if (cabin) {
    const c0 = -0.62 * L, c1 = 0.42 * L, cx = (c0 + c1) / 2, len2 = c1 - c0, cw = W * 0.86, y0 = 0.9 * k, y1 = 2.35 * k;
    const post = mat(0x6e3a2c, { pat: P.paint, rough: 0.6 }), roofM = mat(0x8a8274, { pat: P.paint, rough: 0.75 });
    const bays = Math.max(2, Math.round(len2 / 1.8));
    for (let i = 0; i <= bays; i++) for (const z of [-cw, cw]) { const x = c0 + (len2 * i) / bays; d.beam(f, [x, y0 - 0.2, z], [x, y1, z], 0.05, post, 3); }
    for (const z of [-cw, cw]) {
      g.box(f, cx, y0 + 0.12, z, len2, 0.36, 0.06, post);
      g.box(f, cx, y1 - 0.08, z, len2, 0.16, 0.06, post, true);
    }
    g.box(f, cx, y1 + 0.06, 0, len2 + 0.5, 0.12, cw * 2 + 0.4, roofM, true);
    g.box(f, cx, y1 + 0.16, 0, len2 + 0.2, 0.1, cw * 1.2, shade(roofM, 0.9));
    for (let i = 0; i < bays; i++) d.box(f, c0 + (len2 * (i + 0.5)) / bays, y0 + 0.15, 0, 0.35, 0.4, cw * 1.6, darkTimber);
    g.box(f, cx, y1 - 0.06, 0, len2 * 0.6, 0.08, 0.2, lampM(0xffc880, 2.5), true);
  }
  // Painted eyes on the bow, as on the lighters of the Singapore River.
  for (const s of [-1, 1]) {
    const c = sec(0.8, 0.7, s), n: V3 = f.d(0.5, 0, s);
    d.tube(add(c, n, -0.1), add(c, n, 0.06), 0.2 * k, 0.2 * k, mat(0xd8d2c4), 8, true);
    d.tube(add(c, n, 0.06), add(c, n, 0.09), 0.09 * k, 0.09 * k, mat(0x1a1a1a), 6, true);
    for (const u of [-0.6, -0.2, 0.2, 0.55]) {
      const p = add(sec(u, 0.62, s), f.d(0, 0, s), 0.12), z = f.d(0, 0, s);
      const t = new Frame(p, f.x, z, mul(f.y, -s));
      d.lathe(t, 0, 0, 0, [[0.17, -0.09], [0.3, -0.07], [0.3, 0.07], [0.17, 0.09], [0.17, -0.09]], rubber, 8);
    }
  }
}

// ---------- heritage
export function stall(k: Kit, f: Frame) {
  const r = k.ctx.rand, c = k.t.cloth[Math.floor(r() * 3)]!;
  const body = mat(r() < 0.5 ? 0x2f5d50 : 0x7a3a2a, { pat: P.planks });
  k.g.box(f, 0, 0.6, 0, 3.4, 0.9, 1.6, body);
  k.d.box(f, 0, 1.08, 0, 3.6, 0.08, 1.8, timber);
  for (const x of [-1.6, 1.6]) for (const z of [-0.7, 0.7]) k.d.beam(f, [x, 1, z], [x, z > 0 ? 2.5 : 2.9, z], 0.05, darkTimber);
  k.g.quad2(f.p(-2, 2.4, 1.4), f.p(2, 2.4, 1.4), f.p(2, 3, -1.1), f.p(-2, 3, -1.1), mat(c, { pat: P.canvas, c2: 0xe8dcc0 }));
  for (let i = 0; i < 4; i++) k.d.box(f, -1.2 + i * 0.8, 1.25, 0.4, 0.6, 0.25, 0.5, mat([0xd89030, 0x6a9a3a, 0xc8402a, 0xd8c070][i]!));
  smallLantern(k.g, f.p(-1.3, 2.05, 1.2), 0.25); smallLantern(k.g, f.p(1.3, 2.05, 1.2), 0.25);
  glow(k.fx, f.p(0, 2.2, 1), [1, 0.6, 0.3], 2.5, 0.5);
  k.ctx.lamp(f.p(0, 3, 2), 10, 0.6);
  k.ctx.fixture(f.p(0, 3, 1.5), f.p(0, 0, 4), 0.8, 12, 1.4, 0xffe0c4);
  shadow(k, f, 2.5);
  k.ctx.count('stalls');
}
export function jars(k: Kit, f: Frame) {
  const r = k.ctx.rand;
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 1.8, s = 0.8 + r() * 0.4;
    const j = Frame.at(f.p(x, 0, 0), 0, s);
    k.g.lathe(j, 0, 0, 0, [[0.3, 0], [0.6, 0.5], [0.55, 0.9], [0.42, 1.0], [0.01, 0.95]], mat(i % 2 ? 0x3a5a80 : 0x7a4a28, { rough: 0.3 }), 7);
    shrub(k.g, j.p(0, 0.85, 0), 0.6 * s, 0.9 * s, r, i === 1 ? 0xb8483a : undefined);
  }
}
export function oldCart(k: Kit, f: Frame) {
  k.g.box(f, 0, 0.9, 0, 2.4, 0.2, 1.4, timber, true);
  for (const z of [-0.85, 0.85]) {
    k.g.tube(f.p(-0.2, 0.65, z), f.p(-0.2, 0.65, z + 0.1), 0.65, 0.65, darkTimber, 10, true);
    k.d.beam(f, [1.1, 0.9, z * 0.6], [2.6, 0.1, z * 0.6], 0.06, timber);
  }
  k.g.box(f, -0.2, 1.5, 0, 1.4, 1, 1.2, mat(0x8a5048, { pat: P.planks }), true);
  k.g.box(f, -0.5, 2.3, 0, 1.4, 0.8, 1.4, mat(0x2a2a2a, { pat: P.cloth }), true);
}

/** One unit of shophouse frontage, used only where no real buildings exist. */
export function shophouse(k: Kit, f: Frame, i: number) {
  const { g, d } = k, c = mat(SHADES[(i * 3) % SHADES.length]!, { rough: 0.9 }), trim = mat([0x2f5d50, 0x7a4c44, 0x3a5a80, 0x6a4a2a][i % 4]!, { pat: P.planks });
  const H = 8 + (i % 2) * 0.6, W = 6;
  g.box(f, 0, H / 2 + 1.8, -3, W, H - 3.6, 6, c, true);
  g.box(f, 0, 1.8, -4.2, W, 3.6, 3.6, shade(c, 0.7));
  g.box(f, W / 2 - 0.25, 1.8, -0.25, 0.5, 3.6, 0.5, c);
  g.quad(f.p(-2.2, 0, -2.38), f.p(2.2, 0, -2.38), f.p(2.2, 3, -2.38), f.p(-2.2, 3, -2.38), mat(0xc89a60, { glow: 0.5, mode: E.paper }));
  for (const x of [-1.6, 0, 1.6]) d.quad(f.p(x - 0.5, 5, 0.03), f.p(x + 0.5, 5, 0.03), f.p(x + 0.5, 7, 0.03), f.p(x - 0.5, 7, 0.03), i % 3 === 0 && x === 0 ? mat(0x8a7050, { glow: 0.8, mode: E.paper }) : trim);
  g.quad2(f.p(-W / 2, 3.2, 1), f.p(W / 2, 3.2, 1), f.p(W / 2, 3.7, 0), f.p(-W / 2, 3.7, 0), mat(k.t.cloth[i % 3]!, { pat: P.canvas, c2: 0xe8dcc0 }));
  g.quad2(f.p(-W / 2, H - 0.1, 0.5), f.p(W / 2, H - 0.1, 0.5), f.p(W / 2, H + 1.8, -3), f.p(-W / 2, H + 1.8, -3), tile);
  g.quad2(f.p(W / 2, H, -6), f.p(-W / 2, H, -6), f.p(-W / 2, H + 1.8, -3), f.p(W / 2, H + 1.8, -3), tile);
}

/** Tall cloth pennant on a crossbar. */
export function pennant(k: Kit, f: Frame, v: number) {
  stand(k, f, 0.3, 'flag');
  const m = mat(k.t.cloth[v % k.t.cloth.length]!, { pat: P.cloth, rough: 0.9 }), band = mat(k.t.cloth[(v + 2) % k.t.cloth.length]!, { pat: P.cloth });
  k.g.tube(f.p(0, 0, 0), f.p(0, 5.2, 0), 0.07, 0.06, darkTimber, 4);
  k.d.beam(f, [0, 5, 0], [1.1, 5, 0], 0.04, darkTimber);
  k.g.quad2(f.p(0.15, 2.6, 0), f.p(1.05, 2.6, 0.05), f.p(1.05, 5, 0), f.p(0.15, 5, 0), m);
  k.d.quad2(f.p(0.15, 2.3, 0), f.p(1.05, 2.3, 0.05), f.p(1.05, 2.6, 0.05), f.p(0.15, 2.6, 0), band);
  k.ctx.count('flags');
}

/** Strings of lanterns crossing the street. */
export function lanternCanopy(k: Kit, pi: PathInfo, s: number, gap: number, real: boolean) {
  const { ctx, g, d } = k, q0 = ctx.frameAt(pi, s), q1 = ctx.frameAt(pi, s + gap), H = Math.max(8.2, q0.headroom + 2.4);
  const edge = (q: typeof q0, side: number, h: number) => Ctx.pt(q, side * (Ctx.edge(q, side) + 0.8), h);
  for (const side of [1, -1]) g.tube(edge(q0, side, -0.5), edge(q0, side, H + 0.2), 0.14, 0.1, darkTimber, 4);
  const warm = [0xb8483a, 0xb8483a, 0xc09a50, 0xb06a48];
  [[edge(q0, 1, H), edge(q0, -1, H), 1.0], [edge(q0, 1, H), edge(q1, -1, H), 1.2]].forEach(([a, b, sag], n) => {
    // Paper lanterns high overhead cast no hard blobs on the road.
    const A = a as V3, B = b as V3, body = n ? d : ctx.geo(k.ms, 'feature'), N = Math.max(5, Math.round(len(sub(B, A)) / 2.8));
    const pts = ([] as V3[]);
    for (let i = 0; i <= N; i++) pts.push(add(lerp3(A, B, i / N), UP, -(sag as number) * 4 * (i / N) * (1 - i / N)));
    body.sweepTube(pts.filter((_, i) => i % 2 === 0 || i === N), 0.035, iron, 3);
    for (let i = 1; i < N; i++) {
      const c = add(pts[i]!, UP, -0.45), col = warm[(n + i) % 4]!;
      smallLantern(body, c, 0.38, col);
      if (i % 3 === 1) glow(k.fx, c, lin(col), 1.6, 0.45);
    }
  });
  ctx.lamp(Ctx.pt(q0, 0, 8), gap * 1.3, 1.3, real ? 'street' : undefined);
  for (const x of [-0.4, 0.4]) ctx.fixture(Ctx.pt(q0, x * q0.halfWidth, H - 1.4), Ctx.pt(q0, x * q0.halfWidth), 1.05, 20, 1.25, 0xffe0c4);
  ctx.count('lanterns');
}
