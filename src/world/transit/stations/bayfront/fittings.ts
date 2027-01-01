/** Larger fittings of Bayfront station: lift, ceilings, shop, mall passages and machines. */
import { Rng } from '../../../../core/rng';
import type { UV } from '../../kit/atlas';
import { M, type Build } from '../../kit/build';
import { bevelBox } from '../../kit/bevel';
import { FX, extinguisher, jitter, notice, plate, serviceDoor } from '../../kit/fixtures';
import { subSolid } from '../../kit/furnish';
import { P, type MeshBuf, type Surf, type V3 } from '../../kit/mesh';
import { LIGHT, PI, Q, S, WARM, downlight, glow, hang, paintF, print, rect, xf } from './common';
import { atmFace, cardMachine, directory, exitHang, exitLamp, kioskFace, label, liftPlate, mallBack, promo, shelves, standMap, storeSign, wrapAd } from './signs';

const stock: Surf = { c: 0xffffff, p: P.sign, r: 0.55, e: 0.4 };
const lampStrip: Surf = { c: 0xfff4e6, p: P.glow, e: 3 };

function solid(B: Build, x: number, y: number, z: number, rot: number, xa: number, za: number, xb: number, zb: number) {
  const T = xf(x, z, rot), [ax, az] = T(xa, za), [bx, bz] = T(xb, zb), r = rect(ax, az, bx, bz);
  B.walk.solid(r[0], y, r[1], r[2], y + 3, r[3]);
}
function light(B: Build, T: (a: number, b: number) => [number, number], a: number, b: number, c: number, d: number, y: number, power: number, col: V3, range: number, focus = 0.5) {
  const [x0, z0] = T(a, b), [x1, z1] = T(c, d);
  B.bakes.light(B.zone, [x0, y, z0], [x1, y, z1], power, col, range, focus);
}
/** Glass pane in a sub-frame. */
function pane(B: Build, x: number, y: number, z: number, rot: number, fn: (g: MeshBuf) => void) { B.g.at(x, y, z, rot, () => fn(B.g)); }
/** Tessellated shell of a recess behind an opening. */
function recess(B: Build, x: number, y: number, z: number, rot: number, hw: number, d: number, h: number, floor: Surf, wall: Surf, ceil: Surf) {
  B.o.at(x, y, z, rot, () => {
    const o = B.o;
    o.floor(floor, -hw, -d, hw, 0, 0); o.floor(ceil, -hw, -d, hw, 0, h, true);
    o.wall(wall, -hw, 0, -hw, -d, 0, h); o.wall(wall, hw, -d, hw, 0, 0, h);
  });
}

/** Stainless lift core with a frosted green canopy on the platforms. Doors face +z. */
export function lift(B: Build, cx: number, cz: number, levels: { y: number; name: string; id: string; ceil: number; sign: UV }[], top: number, mid?: (fn: () => void) => void, low: (fn: () => void) => void = (fn) => fn()) {
  const w = 1.6, y0 = levels[0].y, A = B.atlas;
  const clad: Surf = { c: 0xa8abad, p: P.brushed, r: 0.42, m: 0.8 }, door: Surf = { c: 0xb8babd, p: P.brushed, r: 0.45, m: 0.8 };
  if (mid) {
    // The middle storey is separate so the baked hall can replace it alone.
    const a = levels[1].y, b = levels[2].y;
    low(() => B.o.box(clad, cx - w, y0, cz - w, cx + w, a, cz + w, 'yY')); mid(() => B.o.box(clad, cx - w, a, cz - w, cx + w, b, cz + w, 'yY'));
    B.o.box(clad, cx - w, b, cz - w, cx + w, top, cz + w, 'y');
    B.walk.solid(cx - w, y0, cz - w, cx + w, top, cz + w); B.bakes.block(cx - w, y0, cz - w, cx + w, top, cz + w);
  } else B.block(clad, cx - w, y0, cz - w, cx + w, top, cz + w);
  levels.forEach((L, i) => {
    const H = L.ceil - L.y;
    (mid && i === 1 ? mid : mid && i === 0 ? low : (fn: () => void) => fn())(() => B.sub(cx, L.y, cz, 0, (o) => {
      o.box(M.skirt, -w - 0.01, 0, -w - 0.01, w + 0.01, 0.12, w + 0.01, 'y');
      for (const s of [-1, 1]) for (const k of [-0.8, 0, 0.8]) o.box(M.black, s * w - 0.004, 0.12, k - 0.006, s * w + 0.004, H, k + 0.006, 'yY');
      const f = w;
      o.box(M.black, -0.7, 0, f, 0.7, 2.25, f + 0.01, 'yz');
      for (const s of [-1, 1]) {
        bevelBox(o, S.steel, s * 0.7, 0, f, s * 0.9, 2.45, f + 0.08, 0.015);
        o.box(door, s * 0.008, 0, f, s * 0.7, 2.25, f + 0.03, 'yz');
        o.panel({ c: 0x1e2428, r: 0.3 }, s * 0.16, 1.2, f + 0.034, 0.14, 1.5, 0);
        o.panel(print, s * 1.25, 1.45, f + 0.006, 0.5, 0.9, 0, standMap(A, s > 0 ? 2 : 1));
      }
      o.box(S.steel, -0.9, 2.25, f, 0.9, 2.5, f + 0.08, 'z');
      o.panel(M.black, 0, 2.37, f + 0.084, 0.7, 0.12, 0); o.panel({ c: 0x40d080, p: P.glow, e: 1.2 }, -0.1, 2.37, f + 0.088, 0.3, 0.05, 0);
      o.box(M.black, 0.76, 1.0, f + 0.08, 0.86, 1.3, f + 0.1, 'z'); o.box(M.greenLamp, 0.79, 1.12, f + 0.1, 0.83, 1.17, f + 0.11);
      if (i < levels.length - 1) {
        // canopy with a frosted band
        const c = 2.75, d = f + 0.9, e = w + 0.5;
        o.box(S.steel, -e, c, -w, e, c + 0.1, d);
        o.floor(lampStrip, -1.2, f + 0.4, 1.2, f + 0.5, c - 0.005, true);
        o.wall(S.frost, -e, d - 0.05, e, d - 0.05, c + 0.1, H);
        o.wall(S.frost, -e + 0.05, d - 0.05, -e + 0.05, -w, c + 0.1, H); o.wall(S.frost, e - 0.05, -w, e - 0.05, d - 0.05, c + 0.1, H);
        o.wall({ c: 0x3e504a, r: 0.4 }, -e, d - 0.045, e, d - 0.045, c + 0.1, c + 0.28);
        for (let k = 0; k <= 4; k++) { const px = -e + (k * 2 * e) / 4; o.box(S.dark, px - 0.03, c + 0.1, d - 0.08, px + 0.03, H, d - 0.02, 'yY'); }
        o.panel(glow(0.6), -0.5, c + 0.45, d - 0.015, 1.0, 0.45, 0, L.sign);
      } else o.panel(glow(0.6), 0, 2.95, f + 0.01, 1.3, 0.59, 0, L.sign);
      o.panel(print, -w - 0.006, 1.6, 0.4, 0.4, 0.8, -PI / 2, liftPlate(A, 'r'));
      o.panel(print, w + 0.006, 1.6, 0.4, 0.4, 0.8, PI / 2, liftPlate(A, 'l'));
    }));
    const N = levels[(i + 1) % levels.length], z = cz + w;
    B.movers.push({ kind: 'lift', id: L.id, label: `Take lift to ${N.name}`, at: [cx, L.y, z + 0.8], to: { p: [cx, N.y, z + 1.4], h: PI } });
  });
}

/** Shallow transverse rib of the ceiling carrying a row of downlights. */
export function beam(B: Build, x0: number, x1: number, z: number, y: number, power = 2.4, cut = x1, over: (fn: () => void) => void = (fn) => fn()) {
  const o = B.o, t = o.tess; o.tess = 3;
  o.box(S.ceil, x0, y - 0.14, z - 0.45, cut, y, z + 0.45, cut < x1 ? 'Yx' : 'YxX');
  if (cut < x1) over(() => o.box(S.ceil, cut, y - 0.14, z - 0.45, x1, y, z + 0.45, 'YxX'));
  o.tess = t;
  const n = Math.max(1, Math.round((x1 - x0) / 3.2));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
    if (x > cut) over(() => downlight(B, x, y - 0.14, z, power, 8)); else downlight(B, x, y - 0.14, z, power, 8);
  }
}

const finGlass: Surf = { c: 0x90a69a, p: Q.fin, r: 0.3, e: 0.4 }, finEdge: Surf = { c: 0xc8dccc, p: P.glow, e: 0.5 }, finBack: Surf = { c: 0x4a4e4a, r: 0.6 };
/** Two-sided fin in the local yz plane. */
function fin(o: MeshBuf, z0: number, z1: number, y0: number, y1: number) {
  o.wall(finGlass, 0, z1, 0, z0, y0, y1, [0, 0, 1, 1]); o.wall(finGlass, 0, z0, 0, z1, y0, y1, [0, 0, 1, 1]);
  o.floor(finEdge, -0.01, z0, 0.01, z1, y0, true);
}
/** Band of green-tinted glass fins across the ceiling, lit from behind. */
export function fins(B: Build, x0: number, x1: number, z: number, y: number, depth = 1.2, power = 2.6) {
  const o = B.o, t = o.tess; o.tess = 0;
  o.floor(finBack, x0, z - depth / 2, x1, z + depth / 2, y - 0.01, true);
  o.floor({ c: 0xe8f4ea, p: Q.trough, e: 1.6 }, x0, z - 0.1, x1, z + 0.1, y - 0.02, true);
  for (let x = x0 + 0.1; x < x1; x += 0.22) o.at(x, y, z, 0, () => fin(o, -depth / 2, depth / 2, -0.28, 0));
  o.tess = 3;
  for (const s of [-1, 1]) o.box(S.ceil, x0, y - 0.3, z + s * depth / 2, x1, y, z + s * (depth / 2 + 0.7), 'YxX');
  o.tess = t;
  B.bakes.light(B.zone, [x0, y - 0.6, z], [x1, y - 0.6, z], power, [0.98, 1, 0.95], 8.5, 0.7);
}

/** Ring of glass fins in the north concourse ceiling. */
export function ring(B: Build, cx: number, cz: number, y: number, r: number) {
  const o = B.o, t = o.tess, D = 0.4, W = 1.3; o.tess = 0;
  o.disc(finBack, cx, y - 0.01, cz, r + W, 72, true, r);
  o.disc({ c: 0xe8f4ea, p: P.glow, e: 1.2 }, cx, y - 0.02, cz, r + W / 2 + 0.08, 72, true, r + W / 2 - 0.08);
  o.disc(S.ceil, cx, y - D, cz, r, 72, true);
  for (let i = 0; i < 180; i++) o.at(cx, y, cz, (i / 180) * PI * 2, () => fin(o, r, r + W, -D + 0.06, 0));
  const circ = (q: number): [number, number][] => Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * PI * 2; return [cx + Math.cos(a) * q, cz + Math.sin(a) * q]; });
  o.prism(S.ceil, circ(r), y - D, y, false, true); o.prism(S.ceil, circ(r + W + 0.8), y - D, y, false, true);
  const inner = circ(r + W);
  inner.forEach(([a, b], i) => { const [c, d] = inner[(i + 1) % 72]; o.wall(S.ceil, a, b, c, d, y - D, y); });
  o.disc(S.ceil, cx, y - D, cz, r + W + 0.8, 72, true, r + W);
  o.tess = t;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; B.bakes.light(B.zone, [cx + Math.cos(a) * (r + 0.6), y - 0.8, cz + Math.sin(a) * (r + 0.6)], null, 3.0, [0.98, 1, 0.95], 8, 0.7); }
}

/** Convenience store: side door, clad corner pier and four narrow glazed bays over a modelled interior. 7.4 m wide. */
export const SHOP_W = 7.4;
export function shop(B: Build, x: number, y: number, z: number, rot: number, H: number) {
  const hw = SHOP_W / 2, D = 3.6, C = 3.2, A = B.atlas, T = xf(x, z, rot), r = new Rng('bf-shop');
  const inner = paintF(0xd8d4cc, 0.7);
  recess(B, x, y, z, rot, hw, D, C, { c: 0xa8a49c, p: P.tile, r: 0.35 }, inner, { c: 0xc8c8c4, r: 0.7 });
  const door0 = -hw + 0.2, door1 = door0 + 1.5, pier1 = door1 + 1.1, bay = 0.62, mull = 0.36, bays = [0, 1, 2, 3].map((i) => pier1 + i * (bay + mull));
  B.sub(x, y, z, rot, (o) => {
    o.wall(inner, -hw, -D, hw, -D, 0, C);
    o.wall({ c: 0xb8402e, r: 0.5 }, -hw, -D + 0.01, hw, -D + 0.01, 2.4, 2.6);
    for (let i = 0; i < 4; i++) o.floor(lampStrip, -hw + 0.6 + i * 1.8, -2.4, -hw + 1.6 + i * 1.8, -2.1, C - 0.01, true);
    // chillers and shelving on the back wall
    for (let i = 0; i < 5; i++) {
      const c = -hw + ((i + 0.5) * SHOP_W) / 5, bw = SHOP_W / 5 - 0.08, chill = i > 2;
      o.box(chill ? S.dark : FX.grey, c - bw / 2, 0, -D, c + bw / 2, 2.2, -D + 0.5, 'yz');
      o.panel(chill ? { ...stock, e: 0.7 } : stock, c, 1.15, -D + 0.505, bw - 0.1, 1.9, 0, shelves(A, chill ? 2 : i % 2));
    }
    for (const c of [-0.4, 1.3, 2.9]) {
      o.box(FX.grey, c - 0.35, 0, -2.4, c + 0.35, 1.45, -0.9, 'y');
      for (const e of [-1, 1]) o.panel(stock, c + e * 0.355, 0.78, -1.65, 1.45, 1.25, (e * PI) / 2, shelves(A, c > 1 ? 1 : 0));
      const u = shelves(A, 0); o.panel(stock, c, 0.78, -0.895, 0.66, 1.25, 0, [u[0], u[1], (u[0] + u[2]) / 2, u[3]]);
      for (let k = 0; k < 5; k++) o.cbox({ c: r.pick([0xb85a3a, 0xc8a040, 0x4a7a9a, 0x6a9a5a]), r: 0.6 }, c + r.range(-0.2, 0.2), 1.45, -2.2 + k * 0.28, 0.16, r.range(0.1, 0.2), 0.14);
    }
    o.box(paintF(0x2a6a4a), -hw + 0.1, 0, -2.9, -hw + 0.7, 1.0, -2.0, 'y'); o.box(M.black, -hw + 0.3, 1.0, -2.6, -hw + 0.5, 1.3, -2.2);
    // frontage
    const pier = (a: number, b: number, back = -0.35) => { bevelBox(o, S.wall, a, 0.14, back, b, C, 0.05, 0.02, 'yY'); bevelBox(o, M.skirt, a - 0.005, 0, back, b + 0.005, 0.14, 0.055, 0.02, 'yY'); };
    const R0 = -0.7; // the entrance sits back from the corner
    pier(-hw, door0, R0 - 0.2); pier(door1, pier1, R0 - 0.2);
    bays.forEach((b, i) => {
      pier(b + bay, i === 3 ? hw : b + bay + mull);
      o.box(S.steel, b, 0, -0.25, b + bay, 0.05, -0.15, 'y');
      o.panel({ ...stock, e: 0.3 }, b + bay / 2, 0.6, -0.24, bay, 1.15, 0, promo(A, i));
      if (i === 0 || i === 3) o.panel(glow(0.8), b + bay / 2, 2.8, -0.18, 0.56, 0.67, 0, storeSign(A, false));
      else o.panel(stock, b + bay / 2, 2.75, -0.24, bay - 0.06, 0.7, 0, promo(A, i + 2));
      const u = shelves(A, i % 2), du = (u[2] - u[0]) / 2;
      o.panel(stock, b + bay / 2, 1.3, -0.8, bay + 0.3, 2.0, 0, [u[0] + (i >> 1) * du, u[1], u[0] + ((i >> 1) + 1) * du, u[3]]);
    });
    o.box(S.wall, -hw, C, -0.35, hw, H, 0.05, 'Y');
    o.box(S.wall, door0, 2.3, R0 - 0.2, door1, C, R0);
    o.panel(glow(0.8), (door0 + door1) / 2, 2.74, R0 + 0.005, 1.5, 0.56, 0, storeSign(A, true));
    // open glass door swung inward
    o.at(door0 + 0.05, 0, R0 - 0.15, -1.2, () => {
      for (const k of [0, 0.95]) o.box(S.steel, k, 0, -0.02, k + 0.05, 2.28, 0.02);
      for (const k of [0, 2.22]) o.box(S.steel, 0, k, -0.02, 1.0, k + 0.06, 0.02);
      for (let k = 0; k < 4; k++) o.panel(stock, 0.28 + (k % 2) * 0.44, 0.7 + (k >> 1) * 0.75, 0.025, 0.38, 0.5, 0, promo(A, k));
    });
    for (let k = 0; k < 4; k++) { o.box(S.dark, door1 + 0.15 + k * 0.13, 1.5, 0.05, door1 + 0.25 + k * 0.13, 1.68, 0.07, 'z'); o.panel(M.redLamp, door1 + 0.2 + k * 0.13, 1.62, 0.073, 0.03, 0.03, 0); }
    bevelBox(o, FX.white, door1 + 0.1, 2.8, 0.05, door1 + 0.4, 3.05, 0.25, 0.02);
  });
  pane(B, x, y, z, rot, (g) => { for (const b of bays) g.wall(S.glass, b, -0.2, b + bay, -0.2, 0, C); });
  const [ex, ez] = T(door1 + 0.4, 0.05), [nx, nz] = T(pier1 - 0.25, 0.05);
  extinguisher(B, ex, y, ez, rot); notice(B, 'rules', nx, y + 2.2, nz, rot, 0.36);
  solid(B, x, y, z, rot, -hw, -D, hw, 0);
  light(B, T, -hw + 1, -1.5, hw - 1, -1.5, y + 2.8, 4, [1, 0.98, 0.95], 6, 0.3);
}

/** Passage from the concourse into the mall. `kind` 'C' is a deep warm corridor, 'D' a wide opening onto escalators. */
export function mallLink(B: Build, x: number, y: number, z: number, rot: number, w: number, kind: 'C' | 'D') {
  const hw = w / 2, H = 3.2, D = kind === 'C' ? 9 : 8, A = B.atlas, T = xf(x, z, rot), warm = kind === 'C';
  const floor: Surf = { c: warm ? 0xc0ae94 : 0xb0aca6, p: Q.tiles, r: 0.15 };
  const wall: Surf = { c: 0xb8b4ae, p: Q.wall, r: 0.35, m: 0.15 };
  recess(B, x, y, z, rot, hw, D, H, floor, wall, paintF(0xb8b4ae, 0.7));
  B.sub(x, y, z, rot, (o) => {
    o.panel(glow(warm ? 0.8 : 0.7), 0, H / 2, -D, w, H, 0, mallBack(A, warm ? 0 : 1));
    for (const s of [-1, 1]) o.box(M.skirt, s * hw, 0, -D, s * (hw - 0.015), 0.12, 0, 'y');
    for (let d = 1.5; d < D; d += 2.2) for (const k of [-0.5, 0.5]) o.disc(S.lamp, k * hw, H - 0.01, -d, 0.1, 10, true);
    // shutter housing
    o.box(S.steel, -hw, H - 0.15, -0.4, hw, H, 0, 'Y');
    if (warm) {
      // glass doors at the mall threshold
      for (const k of [-hw + 0.9, hw - 0.9]) { o.box(S.steel, k - 0.025, 0, -6.02, k + 0.025, 2.7, -5.98, 'yY'); o.box(S.steel, k - 0.06, 0.9, -5.98, k - 0.04, 1.5, -5.95); }
      o.box(S.steel, -hw, 2.7, -6.04, hw, 2.76, -5.96);
      for (const s of [-1, 1]) o.floor(lampStrip, s * hw * 0.8 - 0.04, -D + 0.5, s * hw * 0.8 + 0.04, -6.2, H - 0.01, true);
      o.panel(glow(0.5), hw - 0.01, 1.5, -3.6, 1.1, 1.75, -PI / 2, wrapAd(A, 6));
      o.panel(glow(0.5), hw - 0.01, 1.5, -5.0, 1.1, 1.75, -PI / 2, wrapAd(A, 7));
    } else {
      // a pair of escalators rising across the back
      for (const e of [0, 1.5]) {
        const zz = -D + 1.2 + e, a = -hw + 0.8, b = a + 4.2;
        o.quad(M.tread, [a, 0.05, zz + 0.5], [b, 2.6, zz + 0.5], [b, 2.6, zz - 0.5], [a, 0.05, zz - 0.5], undefined, 0);
        for (const s of [-0.6, 0.6]) {
          o.wall(S.steel, a, zz + s, b, zz + s, 0, 0.3, undefined, 2.0, 2.9);
          o.tube(M.rubber, [a, 1.0, zz + s], [b - 0.6, 3.15, zz + s], 0.04, 5);
        }
      }
      o.box(S.dark, 0.4, 1.9, -D + 0.3, hw - 0.4, 3.0, -D + 0.4); o.panel(glow(1.1), hw / 2, 2.45, -D + 0.41, hw - 0.9, (hw - 0.9) / 4, 0, label(A, 'THE SHOPPES', '#e8e4dc', '#6a5a48', 320, 80));
      o.panel(glow(0.9), hw - 0.01, 1.5, -2.5, 1.1, 1.75, -PI / 2, wrapAd(A, 5));
    }
  });
  if (warm) {
    const [ax, az] = T(hw, -1.6); atm(B, ax, y, az, rot - PI / 2);
    const [dx, dz] = T(-hw, -2.5); serviceDoor(B, dx, y, dz, rot + PI / 2);
  } else pane(B, x, y, z, rot, (g) => { const a = -hw + 0.8; g.wall(S.glass, a, -D + 3.3, a + 4.2, -D + 3.3, 0.3, 1.0, undefined, 2.9, 3.15); });
  const [sx, sz] = T(warm ? 0.6 : 0, 0.4);
  hang(B, exitHang(A, kind, 'Marina Bay Sands – Shoppes / Theatres / Hotel'), sx, y + 2.6, sz, 3.2, 3.2 / 7, rot, y + 3.9);
  solid(B, x, y, z, rot, -hw, -D, hw, 0);
  light(B, T, -hw + 1, -3, hw - 1, -3, y + 2.8, 3.2, warm ? [1, 0.92, 0.8] : LIGHT, 6, 0.5);
  light(B, T, -hw + 1, -D + 1.5, hw - 1, -D + 1.5, y + 2.6, 2.6, warm ? [1, 0.8, 0.55] : LIGHT, 6, 0.3);
}

/** Exit E, closed behind a shutter. */
export function closedExit(B: Build, x: number, y: number, z: number, rot: number, w: number) {
  const hw = w / 2, H = 3.1, D = 3, A = B.atlas, T = xf(x, z, rot);
  recess(B, x, y, z, rot, hw, D, H, S.floor, S.wall, S.ceil);
  B.sub(x, y, z, rot, (o) => {
    o.wall({ c: 0x7c7e80, p: P.louvre, r: 0.5, m: 0.5 }, -hw, -D, hw, -D, 0, H);
    o.floor(lampStrip, -hw + 1, -1.6, hw - 1, -1.5, H - 0.01, true);
    o.panel(print, 0, 1.5, -D + 0.02, 1.4, 0.35, 0, label(A, 'Exit temporarily closed', '#ecebe6', '#a02a22', 320, 80));
    o.box(S.steel, -hw, H - 0.15, -0.4, hw, H, 0, 'Y');
  });
  const [sx, sz] = T(0, 0.4);
  hang(B, exitHang(A, 'E', 'Sands Expo and Convention Centre'), sx, y + 2.65, sz, 2.8, 0.4, rot, y + 3.9);
  solid(B, x, y, z, rot, -hw, -D, hw, 0);
  light(B, T, -hw + 1, -1.5, hw - 1, -1.5, y + 2.7, 1.8, LIGHT, 5);
}

/** Top-up kiosks on a stainless wall under a blue band. */
export function kiosks(B: Build, x: number, y: number, z: number, rot: number, n: number) {
  const A = B.atlas, p = 1.3, w = n * p + 0.8;
  B.sub(x, y, z, rot, (o) => {
    o.box({ c: 0xa8abad, p: P.brushed, r: 0.42, m: 0.8 }, -w / 2, 0, 0, w / 2, 2.9, 0.06, 'yz');
    o.panel(glow(0.5), 0, 2.62, 0.065, w, w / 10, 0, label(A, 'Ticketing Service Kiosks', '#1f86b0', '#fff', 480, 48));
    for (let i = 0; i < n; i++) {
      const c = (i - (n - 1) / 2) * p;
      bevelBox(o, S.steel, c - 0.28, 0.1, 0.06, c + 0.28, 1.0, 0.36, 0.04);
      bevelBox(o, paintF(0x2a84aa, 0.45), c - 0.3, 1.0, 0.06, c + 0.3, 1.75, 0.4, 0.06);
      o.panel(glow(0.5), c, 1.38, 0.405, 0.48, 0.64, 0, kioskFace(A));
      o.box(S.dark, c - 0.15, 1.02, 0.4, c + 0.15, 1.06, 0.5);
      o.panel(print, c, 2.05, 0.065, 0.6, 0.18, 0, label(A, 'Top-up', '#e0b020', '#111', 160, 48));
    }
    o.panel(print, -w / 2 + 0.25, 1.6, 0.065, 0.3, 0.4, 0, plate(A, 'rules'));
  });
  subSolid(B, x, y, z, rot, -w / 2, 0, w / 2, 0.4);
}
export function atm(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, paintF(0x1e3c80, 0.45), -0.55, 0, 0, 0.55, 2.3, 0.45, 0.04);
    o.panel(glow(0.45), 0, 1.15, 0.455, 1.0, 2.0, 0, atmFace(B.atlas));
    o.box(S.steel, -0.3, 0.95, 0.45, 0.3, 1.0, 0.6);
  });
  subSolid(B, x, y, z, rot, -0.55, 0, 0.55, 0.45);
}
export function cardVending(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, paintF(0x1e3a80, 0.45), -0.48, 0, 0.05, 0.48, 1.9, 0.8, 0.03);
    o.panel(glow(0.5), 0, 0.97, 0.805, 0.9, 1.8, 0, cardMachine(B.atlas));
  });
  subSolid(B, x, y, z, rot, -0.48, 0, 0.48, 0.8);
}
/** Free-standing exit directory. */
export function totem(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, S.dark, -0.5, 0, -0.1, 0.5, 2.4, 0.1, 0.03);
    bevelBox(o, S.steel, -0.52, 0, -0.12, 0.52, 0.12, 0.12, 0.03);
    o.panel(glow(0.5), 0, 1.5, 0.105, 0.9, 1.5, 0, directory(B.atlas)); o.panel(glow(0.5), 0, 1.5, -0.105, 0.84, 1.52, PI, standMap(B.atlas, 0));
  });
  subSolid(B, x, y, z, rot, -0.5, -0.1, 0.5, 0.1);
}
/** Pair of stainless doors with an exit lamp. */
export function doubleDoor(B: Build, x: number, y: number, z: number, rot: number, lamp = true) {
  B.sub(x, y, z, rot, (o) => {
    o.box(S.dark, -1, 0, 0, 1, 2.3, 0.03, 'yz');
    for (const s of [-1, 1]) {
      o.box(S.steel, s * 0.01, 0, 0.03, s * 0.93, 2.23, 0.05, 'yz');
      o.tube(S.steel, [s * 0.12, 0.9, 0.1], [s * 0.12, 1.3, 0.1], 0.016, 6);
      o.box(S.steel, s * 0.2, 1.0, 0.05, s * 0.8, 1.05, 0.1);
    }
    if (lamp) o.panel(glow(1.1), 0, 2.6, 0.02, 0.42, 0.18, 0, exitLamp(B.atlas));
    else o.panel(print, 0.45, 1.6, 0.055, 0.2, 0.27, 0, plate(B.atlas, 'staff'));
  });
}
/** Notices and a counter ledge on the glass of the service centre. */
export function counterDetail(B: Build, x1: number, y: number, z: number) {
  const A = B.atlas;
  B.sub(x1, y, z, PI / 2, (o) => {
    o.box(S.steel, -0.5, 1.0, 0, 0.5, 1.04, 0.35);
    o.panel(print, -1.1, 1.4, 0.01, 0.3, 0.4, 0, plate(A, 'rules')); o.panel(print, 1.0, 1.35, 0.01, 0.24, 0.32, 0, plate(A, 'sheet'));
    o.panel(print, 1.3, 1.4, 0.01, 0.3, 0.4, 0, plate(A, 'cctv'));
    o.panel({ c: 0x2a3a5a, r: 0.5 }, 0, 1.9, 0.008, 3.3, 0.06, 0);
  });
}
