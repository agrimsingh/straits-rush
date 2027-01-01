/** Ticket kiosks, signs and quayside fittings at each stop. */
import type * as THREE from 'three';
import { leftX, leftZ, type Vec3 } from '../../../../core/math';
import type { Rect } from '../../kit/atlas';
import type { Batch, Surf, V3 } from '../../kit/batch';
import { bbox, bend, face, frame, Geo, grid, hash, MAT, puff, slab, surf, sweep, torus, wall } from './geo';
import { FOOTPRINT, type Layout } from './landing';
import { disc, lettering, relief } from './letters';
import { styleOf, type Signs } from './signs';

const cream = surf(0xe2ddd0, 0.78, MAT.render), trim = surf(0xd9d3c5, 0.55, MAT.render), plinth = surf(0x8f8b83, 0.9, MAT.render), stone = surf(0xb9b2a4, 0.32, MAT.stone);
const steel = surf(0xb4b7b8, 0.34, MAT.steel, 0.85), alu = surf(0x9a9d9f, 0.45, MAT.steel, 0.6), dark = surf(0x2a2c2e, 0.6, MAT.enamel, 0.2);
const red = surf(0xa8302a, 0.42, MAT.enamel, 0.1), redD = surf(0x7c221e, 0.5, MAT.enamel, 0.1), white = surf(0xdedcd6, 0.4, MAT.enamel), awnG = surf(0x2f5a48, 0.92, MAT.fabric), awnR = surf(0xa82a26, 0.92, MAT.fabric);
const ringO = surf(0xd45a24, 0.55, MAT.enamel), ringW = surf(0xd8d6cf, 0.35, MAT.gloss), rope = surf(0xb8ab90, 0.9, MAT.rope), rubber = surf(0x232323, 0.85, MAT.rubber);
const black0 = surf(0x1c1c1d, 0.45, MAT.gloss), teal = surf(0x4f6a66, 0.38, MAT.enamel, 0.3), signR = surf(0xc23a34, 0.3, MAT.gloss, 0, 0.5), signS = surf(0x7a201c, 0.45, MAT.gloss);
const lamp = surf(0xffe2b8, 0.4, 0, 0, 3), timber = surf(0x7a5236, 0.5, MAT.wood), gap = surf(0x2a211b, 0.9, 1), card2 = surf(0xb59a74, 0.9, 1);
const GOODS = [0xc8402c, 0xe0b030, 0x4a90c0, 0x58a060, 0xe8e8e8, 0xe07a30].map((c) => surf(c, 0.28, MAT.gloss, 0.2, 0.5));

/** Side of the boat the quay lies on: 1 port, -1 starboard. */
export const quaySide = (berth: Vec3, h: number, quay: Vec3) => ((quay.x - berth.x) * leftX(h) + (quay.z - berth.z) * leftZ(h) >= 0 ? 1 : -1);

export interface Kit { b: Geo; t: Geo; s: Signs; g?: Geo }
/** Printed panel centred on (x, y), facing +Z. */
export function panel(k: Kit, key: string, x: number, y: number, z: number, w: number, h: number, e = 0.5, r = 0.55) {
  const q: Rect | undefined = k.s.get(key);
  if (!q) return;
  k.t.use(surf(0xe8e6e0, r, 0, 0, e));
  k.t.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], q);
}
/** Panel on a backing board of depth `d`, with an optional raised bezel. */
export function plate(k: Kit, key: string, x: number, y: number, z: number, w: number, h: number, d: number, back: Surf = dark, e = 0.5, bezel = 0) {
  k.b.use(back); k.b.box(x - w / 2, y - h / 2, z, x + w / 2, y + h / 2, z + d, 'zZ');
  panel(k, key, x, y, z + d, w, h, e);
  if (bezel) frame(k.b, x - w / 2, y - h / 2, x + w / 2, y + h / 2, bezel, z, z + d + bezel * 0.7);
}
/** Loose paper sheet, its lower corners curling off the surface. */
function sheet(k: Kit, key: string, x: number, y: number, z: number, w: number, h: number, tilt = 0) {
  const q = k.s.get(key); if (!q) return;
  k.t.push(x, y, z, 0, 0, tilt); k.t.use(surf(0xe8e6e0, 0.8, 0, 0, 0.5));
  const i = k.t.count;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const lift = r === 0 ? (c === 1 ? 0.002 : 0.006) : 0;
    k.t.vert((c - 1) * w / 2, (r - 1) * h / 2, lift, (c - 1) * lift * 12, -lift * 15, 1, q[0] + (c / 2) * (q[2] - q[0]), q[1] + (r / 2) * (q[3] - q[1]));
  }
  for (const o of [0, 1, 3, 4]) { k.t.tri(i + o, i + o + 1, i + o + 4); k.t.tri(i + o, i + o + 4, i + o + 3); }
  k.t.pop();
}
export function round(k: Kit, key: string, x: number, y: number, z: number, r: number, e = 0.4) {
  const q = k.s.get(key); if (!q) return;
  k.t.use(surf(0xe8e6e0, 0.5, 0, 0, e));
  k.t.push(x, y, z);
  k.t.poly(Array.from({ length: 20 }, (_, i) => [Math.cos(i * 0.31416) * r, Math.sin(i * 0.31416) * r] as [number, number]), 0, (a, c) => [q[0] + (a / r / 2 + 0.5) * (q[2] - q[0]), q[1] + (c / r / 2 + 0.5) * (q[3] - q[1])]);
  k.t.pop();
}
/** Run `f` in a turned frame on every batch. */
export function turned(k: Kit, x: number, y: number, z: number, ry: number, f: () => void, rx = 0) {
  const all = k.g ? [k.b, k.t, k.g] : [k.b, k.t];
  for (const b of all) b.push(x, y, z, ry, rx);
  f();
  for (const b of all) b.pop();
}
const near = (k: Kit, f: () => void) => k.b.near(() => k.t.near(f));
const far = (k: Kit, f: () => void) => k.b.far(() => k.t.far(f));
const pane = (k: Kit, x0: number, y0: number, x1: number, y1: number, z: number) => k.g?.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);

export function lifeRing(b: Batch, c: V3, R = 0.28) {
  torus(b, c, R, 0.065, 'z', 24, 8, 0.85, () => b.use(ringO));
  // Raised reflective bands.
  b.use(ringW);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.13;
    b.push(c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2], 0, 0, a, [1, 1, 0.85]);
    b.lathe(0, -0.04, 0, [[0.064, 0], [0.07, 0.006], [0.07, 0.074], [0.064, 0.08]], 8); b.pop();
  }
  b.use(rope);
  for (let i = 0; i < 4; i++) {
    const pts: V3[] = [];
    for (let j = 0; j <= 8; j++) { const a = (i + j / 8) * Math.PI / 2 + 0.13, rr = R + 0.07 + Math.sin((j / 8) * Math.PI) * 0.06; pts.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr - 0.03 * Math.sin((j / 8) * Math.PI), c[2]]); }
    sweep(b, pts, 0.009, 5);
  }
}

/** Canvas awning sagging between ribs, with a folded, scalloped valance. */
function awning(b: Geo, x0: number, x1: number, y: number, z: number, out: number, drop: number, s: Surf, inset = 0) {
  const bays = Math.max(2, Math.round((x1 - x0) / 0.45)), W = x1 - x0;
  const at = (u: number, v: number): V3 => {
    const f = (u * bays) % 1, sagv = Math.sin(f * Math.PI) * (0.012 + 0.03 * Math.sin(v * Math.PI));
    return [x0 + u * W, y - drop * v - sagv, z + out * v];
  };
  b.use(s);
  b.far(() => { for (const d of [1, -1]) { face(b, at(0, 0), at(1, 0), at(1, 1), at(0, 1), [0, d, d * 0.5]); face(b, at(0, 1), at(1, 1), [x1, y - drop - 0.14, z + out], [x0, y - drop - 0.14, z + out], [0, 0, d]); } });
  b.near(() => {
    const N = bays * 4, rows = [0, 0.25, 0.5, 0.75, 1].map((v) => Array.from({ length: N + 1 }, (_, i) => at(i / N, v)));
    const val = [0, 0.5, 1].map((v) => Array.from({ length: N * 2 + 1 }, (_, i) => {
      const u = i / (N * 2), p = at(u, 1), sc = Math.sin(((u * bays * 2) % 1) * Math.PI);
      return [p[0], p[1] - v * (0.11 + 0.05 * sc), p[2] + 0.012 + v * 0.018 * Math.sin(u * bays * 25)] as V3;
    }));
    for (const d of [1, -1]) b.dim(d > 0 ? 1 : 0.6, () => {
      grid(b, rows, [0, d, d * 0.5], (p) => [p[0], p[2]]);
      grid(b, val, [0, 0, d], (p) => [p[0], p[1]]);
    });
    b.use(alu);
    for (let i = 0; i <= bays; i++) { const x = x0 + (i / bays) * W; b.tube([x, y - 0.02, z], [x, y - drop - 0.02, z + out], 0.008, 4); }
  });
  b.use(alu); b.tube([x0, y - drop - 0.01, z + out], [x1, y - drop - 0.01, z + out], 0.014, 6);
  b.tube([x0, y, z + 0.02], [x1, y, z + 0.02], 0.03, 8);
  for (const x of [x0 + 0.05, x1 - 0.05]) b.tube([x, y - drop - 0.25, z - inset], [x, y - drop, z + out], 0.011, 5);
}

function stanchion(b: Batch, x: number, z: number) {
  b.use(steel); b.lathe(x, 0, z, [[0.16, 0], [0.16, 0.015], [0.04, 0.05], [0.028, 0.06], [0.028, 0.92], [0.035, 0.93], [0.035, 0.97], [0, 0.98]], 12);
}

/** Separate timber boards with shadow gaps, each a slightly different tone and depth. */
function boards(b: Geo, x0: number, x1: number, y0: number, y1: number, z: number) {
  b.use(gap); b.box(x0, y0, z - 0.01, x1, y1, z + 0.004, 'z');
  b.far(() => { b.use(surf(0x7d6450, 0.7, MAT.planks)); b.box(x0, y0, z, x1, y1, z + 0.025, 'z'); });
  b.near(() => {
    const n = Math.round((y1 - y0) / 0.115), h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const cut = x0 + (x1 - x0) * (0.3 + 0.4 * hash(i + x0));
      for (const [a, c, j] of [[x0, cut, 0], [cut, x1, 1]]) {
        const r = hash(i * 3.1 + j + z * 7 + x1);
        b.use(surf(0x8a6a50, 0.55 + r * 0.3, MAT.wood)).tint(r > 0.5 ? 0x86684e : 0x7a6250, 0.75 + r * 0.5);
        slab(b, a + 0.004, y0 + i * h + 0.006, c - 0.004, y0 + (i + 1) * h - 0.006, z, z + 0.024 + r * 0.01);
      }
    }
  });
  b.use(trim); bbox(b, x0 - 0.01, y1, z - 0.01, x1 + 0.01, y1 + 0.035, z + 0.05, 0.008);
}

/** Raised prow flash. */
function flash(b: Geo, x: number, y: number, s: number, z: number) {
  const P = (a: number[]): [number, number][] => [0, 2, 4, 6].map((i) => [x + a[i] * s, y + (1 - a[i + 1]) * s]);
  relief(b, P([0, 1, 0.9, 0, 2.1, 0, 1.2, 1]), z, z + 0.03, signR, signS);
  relief(b, P([0.16, 0.92, 0.93, 0.08, 1.94, 0.08, 1.17, 0.92]), z + 0.03, z + 0.04, white, trim);
  relief(b, P([0.3, 0.85, 0.96, 0.15, 1.8, 0.15, 1.14, 0.85]), z + 0.04, z + 0.05, surf(0x1f6f55, 0.3, MAT.gloss), surf(0x12402f, 0.5));
  eye(b, x + 1.05 * s, y + 0.5 * s, z + 0.05, 0.24 * s);
}
function eye(b: Geo, x: number, y: number, z: number, r: number) {
  relief(b, disc(x, y, r), z, z + r * 0.25, white, trim);
  b.use(black0); b.push(x, y, z + r * 0.25, 0, Math.PI / 2); b.lathe(0, 0, 0, [[r * 0.68, 0], [r * 0.6, r * 0.15], [0, r * 0.3]], 14, true); b.pop();
}

/** Fascia lettering: built up close by, printed from afar. */
function header(k: Kit, id: string, x: number, y: number, z: number, w: number, modern: boolean) {
  far(k, () => panel(k, 'head:' + id, x, y, z + (modern ? 0.07 : 0.006), w, w * 0.2, 0.7));
  near(k, () => {
    const h = w * 0.2, L = x - w / 2;
    if (modern) {
      lettering(k.b, x, y - h * 0.22, w * 0.92, h * 0.5, z + 0.05, z + 0.1, signR, signS);
      plate(k, 'name:' + id, x, y - h * 0.42, z + 0.05, w * 0.55, h * 0.24, 0.03, dark, 0.7);
    } else {
      lettering(k.b, L + w * 0.4, y - h * 0.1, w * 0.76, h * 0.44, z + 0.01, z + 0.055, signR, signS);
      flash(k.b, L + w * 0.8, y - h * 0.12, h * 0.48, z);
      plate(k, 'name:' + id, L + w * 0.4, y - h * 0.27, z, w * 0.5, h * 0.2, 0.02, dark, 0.7);
    }
  });
}

/** Monitor seen from behind or in front. */
function monitor(k: Kit, x: number, y: number, z: number, ry: number) {
  turned(k, x, y, z, ry, () => {
    const b = k.b; b.use(black0);
    b.box(-0.09, 0, -0.07, 0.09, 0.015, 0.07, 'y'); b.box(-0.02, 0.015, -0.04, 0.02, 0.14, -0.01, 'yY');
    bbox(b, -0.22, 0.1, -0.02, 0.22, 0.38, 0.015, 0.01); b.box(-0.1, 0.16, -0.05, 0.1, 0.3, -0.02, 'Z');
    panel(k, 'screen', 0, 0.24, 0.018, 0.41, 0.25, 1.2, 0.3);
  });
}

/** Cream rendered booth with red lettering, a timber dado and a painted prow, after the Clarke Quay counter. */
function classicKiosk(k: Kit, id: string) {
  const b = k.b, W = 1.3, D = 0.75, t = 0.14, F = 2.36;
  // Plinth of separate stone blocks.
  b.use(plinth); b.box(-W - 0.03, -0.3, -D - 0.03, W + 0.03, 0.14, D + 0.03, 'y');
  b.near(() => {
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const x = -W - 0.06 + i * ((2 * W + 0.12) / 5); b.use(plinth).tint(0x8f8b83, 0.85 + 0.3 * hash(i + s * 9));
      bbox(b, x + 0.006, -0.1, s * (D - 0.05), x + (2 * W + 0.12) / 5 - 0.006, 0.15, s * (D + 0.06), 0.012);
    }
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const z = -D + 0.05 + i * ((2 * D - 0.1) / 3); b.use(plinth).tint(0x8a867e, 0.85 + 0.3 * hash(i * 5 + s)); bbox(b, s * (W - 0.05), -0.1, z + 0.006, s * (W + 0.06), 0.15, z + (2 * D - 0.1) / 3 - 0.006, 0.012); }
  });
  // Hollow shell with openings.
  const win = [-1.1, 1.08, 0.7, 2.24];
  b.use(cream); wall(b, -W, 0.14, W, F, D - t, D, [win]);
  b.push(0, 0, 0, Math.PI); wall(b, -W, 0.14, W, F, D - t, D, [[-0.92, 0.15, -0.08, 2.14]]); b.pop();
  b.push(0, 0, 0, Math.PI / 2); wall(b, -D + t, 0.14, D - t, F, W - t, W, [[-0.5, 1.2, 0.5, 2.05]]); b.pop();
  b.push(0, 0, 0, -Math.PI / 2); wall(b, -D + t, 0.14, D - t, F, W - t, W, []); b.pop();
  b.use(cream); bbox(b, -W, F, -D, W, 2.95, D, 0.02);
  for (const s of [-1, 1]) for (const e of [-1, 1]) b.box(Math.min(s * W, s * (W - t)), 0.14, Math.min(e * D, e * (D - t)), Math.max(s * W, s * (W - t)), F, Math.max(e * D, e * (D - t)), 'yYzZ' + (s > 0 ? 'x' : 'X'));

  boards(b, -W + 0.16, W - 0.16, 0.15, 0.62, D);
  for (const s of [-1, 1]) {
    b.push(s * W, 0, 0, s * Math.PI / 2); boards(b, -D + 0.14, D - 0.14, 0.15, 0.62, 0);
    b.use(trim); for (const e of [-1, 1]) bbox(b, e * (D - 0.14), 0.15, -0.02, e * (D + 0.03), F, 0.03, 0.01);
    b.pop();
    b.use(trim); bbox(b, s * (W - 0.16), 0.15, D - 0.05, s * (W + 0.03), F, D + 0.07, 0.012);
    bbox(b, s * (W - 0.18), 0.15, D - 0.05, s * (W + 0.05), 0.3, D + 0.09, 0.01);
  }
  // Stone counter on brackets.
  b.use(stone); bbox(b, -W - 0.05, 1.0, D - 0.1, W + 0.05, 1.07, D + 0.24, 0.015);
  b.use(trim); b.dim(0.7, () => b.box(-W + 0.1, 0.95, D, W - 0.1, 1.0, D + 0.1, 'zY'));
  b.near(() => { b.use(trim); for (const x of [-0.3, 0.75]) { b.push(x, 0, D, -Math.PI / 2); b.extrude([[0, 0.84], [0.04, 0.84], [0.13, 0.95], [0, 0.95]], -0.04, 0.04); b.pop(); } });

  // Window: frame set back in the reveal, two sashes on separate tracks.
  const gz = D - 0.09;
  b.use(teal); b.dim(0.85, () => {
    frame(b, win[0] + 0.04, win[1] + 0.04, win[2] - 0.04, win[3] - 0.04, 0.04, gz - 0.05, gz + 0.04, '');
    frame(b, -1.03, 1.15, -0.21, 2.17, 0.03, gz, gz + 0.03, '');
    frame(b, -0.19, 1.15, 0.63, 2.17, 0.03, gz - 0.04, gz - 0.01, '');
  });
  pane(k, -1.03, 1.15, -0.21, 2.17, gz + 0.015); pane(k, -0.19, 1.15, 0.63, 2.17, gz - 0.025);
  far(k, () => panel(k, 'window', -0.2, 1.66, gz, 1.8, 1.16, 0.9, 0.25));
  near(k, () => {
    const N: [string, number, number, number, number][] = [['n0', -0.62, 1.72, 0.28, 0.3], ['n1', -0.9, 1.32, 0.24, 0.3], ['n2', -0.62, 1.4, 0.24, 0.15], ['n4', -0.36, 1.33, 0.2, 0.28], ['n5', 0.02, 1.3, 0.34, 0.24], ['n4', -0.02, 1.52, 0.16, 0.16], ['n7', 0.27, 1.5, 0.1, 0.13], ['n6', 0.3, 1.25, 0.16, 0.18], ['n3', 0.51, 1.32, 0.22, 0.3], ['n2', 0.4, 1.66, 0.2, 0.12], ['n7', -0.62, 1.23, 0.22, 0.12], ['n3', -0.35, 1.62, 0.18, 0.22], ['p2', 0.12, 1.72, 0.2, 0.28], ['n6', -0.92, 1.6, 0.14, 0.16], ['n0', 0.53, 1.9, 0.16, 0.2]];
    N.forEach(([key, x, y, w, h], i) => sheet(k, key, x, y, x < -0.2 ? gz + 0.02 : gz - 0.02, w, h, (hash(i) - 0.5) * 0.08));
    // Interior.
    b.inner = 1; k.t.inner = 1;
    const ix = W - t - 0.01, iz = D - t - 0.01;
    b.use(surf(0xa39a88, 0.85, MAT.render));
    b.quad([-ix, 0.9, -iz], [ix, 0.9, -iz], [ix, F, -iz], [-ix, F, -iz], undefined, 4, 3);
    b.quad([-ix, 0.9, iz], [-ix, 0.9, -iz], [-ix, F, -iz], [-ix, F, iz], undefined, 3, 3);
    b.use(surf(0xb5b3aa, 0.9, 1)); b.floor(-ix, -iz, ix, iz, F - 0.01, 0.5, true);
    b.use(lamp); b.box(-0.6, F - 0.04, -0.1, 0.3, F - 0.01, 0.1, 'Y');
    b.use(surf(0x6b5a4a, 0.5, MAT.wood)); b.box(-ix, 0.98, 0.1, 0.9, 1.03, iz); b.box(-ix, 0.2, 0.1, 0.9, 0.98, 0.14);
    b.use(timber); b.box(-1.05, 1.5, -iz, 0.9, 1.54, -iz + 0.25, 'z');
    for (const x of [-0.9, 0.7]) b.box(x, 1.38, -iz, x + 0.03, 1.5, -iz + 0.18, 'zY');
    for (let i = 0; i < 9; i++) { b.use(GOODS[i % 6]); const h = 0.18 + 0.1 * hash(i * 2.3); b.box(-1.0 + i * 0.06, 1.54, -iz + 0.03, -0.95 + i * 0.06, 1.54 + h, -iz + 0.22, 'zy'); }
    // Model boat on the shelf.
    b.use(surf(0x2a2420, 0.4, MAT.gloss)); puff(b, 0.0, 1.56, -iz + 0.13, 0.5, 0.08, 0.14, 0.6, 8);
    b.use(timber); b.box(-0.14, 1.63, -iz + 0.08, 0.16, 1.72, -iz + 0.18); b.use(white); b.box(-0.17, 1.72, -iz + 0.07, 0.19, 1.74, -iz + 0.19);
    // Ship's wheel on the back wall.
    b.use(timber); torus(b, [0.6, 1.9, -iz + 0.05], 0.17, 0.018, 'z', 16, 5);
    for (let i = 0; i < 4; i++) { const a = i * 0.785, c = Math.cos(a) * 0.24, s = Math.sin(a) * 0.24; b.tube([0.6 - c, 1.9 - s, -iz + 0.05], [0.6 + c, 1.9 + s, -iz + 0.05], 0.012, 4); }
    plate(k, 'p1', -0.75, 2.05, -iz, 0.3, 0.4, 0.02); plate(k, 'p0', 0.05, 2.05, -iz, 0.3, 0.4, 0.02);
    monitor(k, -0.75, 1.03, 0.3, Math.PI + 0.3); monitor(k, 0.35, 1.03, 0.3, Math.PI - 0.4);
    b.use(surf(0x3a3f44, 0.8, MAT.fabric)); puff(b, -0.2, 1.0, -0.15, 0.42, 0.5, 0.08, 0.5, 8);
    // Second shelf of stock, a fan and stacks on the desk.
    b.use(timber); b.box(-1.05, 1.2, -iz, 0.9, 1.24, -iz + 0.25, 'z');
    for (let i = 0; i < 7; i++) { b.use(i % 2 ? card2 : GOODS[(i * 5) % 6]); b.box(-1.0 + i * 0.27, 1.24, -iz + 0.02, -0.8 + i * 0.27, 1.36 + 0.08 * hash(i), -iz + 0.22, 'zy'); }
    b.use(white); b.cyl(-0.2, 1.03, 0.35, 0.08, 0.02, 10); b.cyl(-0.2, 1.05, 0.35, 0.015, 0.25, 6); torus(b, [-0.2, 1.38, 0.38], 0.12, 0.012, 'z', 14, 4);
    b.use(surf(0x6f8fa0, 0.4, MAT.gloss)); b.push(-0.2, 1.38, 0.37, 0, Math.PI / 2); b.cyl(0, 0, 0, 0.1, 0.01, 12); b.pop();
    for (let i = 0; i < 4; i++) plate(k, 'p' + i, -0.95 + i * 0.12 - (i > 1 ? -0.9 : 0), 1.2, 0.45, 0.1, 0.15, 0.01, white);
    b.inner = 0; k.t.inner = 0;
  });

  // Map case and badge.
  plate(k, 'map', 0.94, 1.68, D, 0.3, 0.76, 0.02, dark, 0.5, 0.03);
  b.use(steel); b.push(-1.22, 1.55, D + 0.07, 0, Math.PI / 2); b.cyl(0, 0, 0, 0.075, 0.015, 16); b.pop();
  round(k, 'mask', -1.22, 1.55, D + 0.088, 0.065);
  // Prow in relief at the left corner.
  const pz = D + 0.09;
  relief(b, [[-0.97, 0.55], [-0.57, 0.55], [-0.57, 0.95], [-1.32, 0.95]], D, pz + 0.01, white, trim);
  relief(b, [[-0.96, 0.58], [-0.6, 0.58], [-0.6, 0.92], [-1.26, 0.92]], pz + 0.01, pz + 0.025, surf(0x2b7a66, 0.35, MAT.gloss), surf(0x1a4a3e, 0.5));
  relief(b, [[-1.2, 0.9], [-1.1, 0.8], [-0.92, 0.8], [-1.0, 0.9]], pz + 0.025, pz + 0.035, signR, signS);
  eye(b, -0.78, 0.74, pz + 0.025, 0.11);
  b.use(surf(0x2b7a66, 0.4, MAT.gloss)); b.box(-1.345, 0.86, D - 0.3, -1.3, 0.93, D + 0.05);

  // Roller shutter housing, card reader and leaflet stand.
  b.use(alu); bbox(b, -1.13, 2.24, D - 0.02, 0.73, 2.35, D + 0.12, 0.02);
  b.near(() => {
    b.use(alu); for (const x of [-1.13, 0.7]) b.box(x, 1.07, D - 0.02, x + 0.03, 2.24, D + 0.03, 'zyY');
    b.use(black0); b.push(0.35, 1.07, D + 0.13, 0.2); bbox(b, -0.045, 0, -0.08, 0.045, 0.035, 0.08, 0.01); b.use(surf(0x5a7f9a, 0.2, 0, 0, 0.6)); b.box(-0.03, 0.035, -0.06, 0.03, 0.038, -0.01, 'y'); b.pop();
    b.use(steel); b.box(-0.62, 1.07, D + 0.08, -0.44, 1.12, D + 0.16, 'y');
    plate(k, 'p0', -0.53, 1.2, D + 0.11, 0.14, 0.2, 0.02, white);
  });
  // Stepped cornice, fascia and parapet.
  b.use(trim); bbox(b, -W - 0.06, F - 0.04, -D - 0.06, W + 0.06, F + 0.02, D + 0.12, 0.01); bbox(b, -W - 0.12, F + 0.02, -D - 0.1, W + 0.12, F + 0.1, D + 0.2, 0.015);
  bbox(b, -W - 0.06, 2.9, -D - 0.06, W + 0.06, 2.95, D + 0.06, 0.01); bbox(b, -W - 0.14, 2.95, -D - 0.14, W + 0.14, 3.04, D + 0.16, 0.02);
  b.use(surf(0x77736c, 0.9, MAT.render)); b.box(-W + 0.05, 3.04, -D + 0.05, W - 0.05, 3.05, D - 0.05, 'y');
  b.use(trim); for (const s of [-1, 1]) { b.box(-W - 0.08, 3.04, s * (D + 0.02) - 0.06, W + 0.08, 3.14, s * (D + 0.02) + 0.06, 'y'); b.box(s * (W + 0.02) - 0.06, 3.04, -D + 0.04, s * (W + 0.02) + 0.06, 3.14, D, 'y'); }
  header(k, id, 0, 2.68, D, 2.5, false);
  for (const s of [-1, 1]) { b.push(s * W, 0, 0, s * Math.PI / 2); b.use(trim); frame(b, -0.6, 2.54, 0.6, 2.82, 0.04, 0, 0.03); b.pop(); }
  b.use(lamp); b.box(-0.9, F + 0.005, D + 0.13, 0.6, F + 0.02, D + 0.17, 'Y');
  // Side glazing under a green awning.
  turned(k, W, 0, 0, Math.PI / 2, () => {
    b.use(teal); frame(b, -0.46, 1.24, 0.46, 2.01, 0.04, -0.12, -0.06, ''); b.box(-0.015, 1.24, -0.11, 0.015, 2.01, -0.07, 'yY');
    b.use(stone); bbox(b, -0.56, 1.15, -0.06, 0.56, 1.2, 0.08, 0.01);
    pane(k, -0.46, 1.24, 0.46, 2.01, -0.09);
    far(k, () => panel(k, 'window', 0, 1.62, -0.09, 1, 0.85, 0.9, 0.25));
    near(k, () => { sheet(k, 'p3', -0.24, 1.6, -0.085, 0.3, 0.42); sheet(k, 'n1', 0.25, 1.45, -0.085, 0.22, 0.28, 0.03); });
    awning(b, -0.68, 0.68, 2.28, 0.02, 0.5, 0.28, awnG);
  });
  turned(k, -W, 0, 0, -Math.PI / 2, () => plate(k, 'board:' + id, 0, 1.6, 0, 0.72, 1.2, 0.03, dark, 0.7, 0.035));
  turned(k, 0, 0, -D, Math.PI, () => {
    // Recessed panelled door and a condenser unit.
    const door = surf(0x8d8a82, 0.5, MAT.enamel);
    b.use(door); b.box(-0.92, 0.15, -0.14, -0.08, 2.14, -0.09, 'zxXyY');
    b.near(() => { for (const y of [0.3, 1.2]) { b.use(door).tint(0x8d8a82, 0.85); b.box(-0.8, y, -0.09, -0.2, y + 0.75, -0.085, 'z'); b.use(door); frame(b, -0.8, y, -0.2, y + 0.75, 0.03, -0.09, -0.07); } });
    b.use(steel); b.box(-0.28, 1.05, -0.06, -0.16, 1.075, -0.04); b.box(-0.19, 1.05, -0.09, -0.16, 1.075, -0.06);
    b.use(white); bbox(b, 0.3, 0.5, 0.04, 1.0, 1.0, 0.3, 0.015);
    b.use(dark); b.push(0.58, 0.75, 0.3, 0, Math.PI / 2); b.cyl(0, 0, 0, 0.19, 0.005, 16); b.pop();
    b.near(() => { b.use(alu); for (const r of [0.06, 0.12, 0.18]) torus(b, [0.58, 0.75, 0.315], r, 0.006, 'z', 14, 3); for (let i = 0; i < 6; i++) b.box(0.82, 0.58 + i * 0.06, 0.3, 0.95, 0.6 + i * 0.06, 0.315, 'z'); });
    b.use(dark); for (const x of [0.38, 0.9]) b.box(x, 0.46, 0, x + 0.03, 0.5, 0.3);
    b.use(rubber); sweep(b, [[0.9, 1.0, 0.08], [0.95, 1.6, 0.03], [0.9, 2.3, 0.03]], 0.018, 5);
    header(k, id, 0, 2.68, 0, 2.5, false);
  });
  // Queue posts with a sagging belt.
  stanchion(b, -1.25, D + 0.75); stanchion(b, -1.25, D + 1.9);
  b.use(surf(0x9c2420, 0.8, MAT.fabric));
  const belt = [0.86, 0.91].map((y) => Array.from({ length: 7 }, (_, i) => [-1.25, y - 0.05 * Math.sin((i / 6) * Math.PI), D + 0.78 + (i / 6) * 1.09] as V3));
  for (const d of [1, -1]) grid(b, belt, [d, 0, 0], (p) => [p[2], p[1]]);
}

/** Open steel kiosk with a louvred canopy curling down one end, red posts and a vending machine. */
function modernKiosk(k: Kit, id: string) {
  const b = k.b, W = 1.35, D = 0.8, shellS = surf(0x6d7175, 0.5, MAT.steel, 0.4), edge = surf(0x4a4e52, 0.45, MAT.steel, 0.5), blade = surf(0xb8bbbe, 0.42, MAT.steel, 0.45);
  b.use(red); bbox(b, -W, -0.3, -D, W, 0.12, D, 0.015);
  b.use(surf(0x3c3e40, 0.85, MAT.rubber)); b.box(-W + 0.06, 0.12, -D + 0.06, W - 0.06, 0.125, D - 0.06, 'y');
  b.near(() => { for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { b.use(surf(0x5d5f62, 0.75, MAT.stone)).tint(0x5d5f62, 0.85 + 0.3 * hash(i * 3 + j)); const x = -W + 0.07 + i * 0.427, z = -D + 0.07 + j * 0.487; b.box(x + 0.006, 0.125, z + 0.006, x + 0.421, 0.135, z + 0.481, 'y'); } });
  // Canopy shell with real thickness: flat over the counter, sweeping down at the left end.
  const shell: [number, number][] = [[W + 0.25, 3.0], [-0.6, 3.0]];
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; shell.push([-0.6 - Math.sin(a) * 0.7, 2.3 + Math.cos(a) * 0.7]); }
  shell.push([-1.3, 0.12]);
  const off = (o: number): [number, number][] => shell.map(([x, y], i) => { const p = shell[Math.max(0, i - 1)], q = shell[Math.min(shell.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [x + ((q[1] - p[1]) / l) * o, y - ((q[0] - p[0]) / l) * o]; });
  const band = (o0: number, o1: number, z0: number, z1: number) => b.extrude([...off(o0), ...off(o1).reverse()], z0, z1);
  b.use(shellS); band(-0.03, 0.03, -D - 0.12, D + 0.12);
  b.use(edge); for (const s of [-1, 1]) band(-0.07, 0.06, s * (D + 0.14) - 0.04, s * (D + 0.14) + 0.04);
  b.box(W + 0.22, 2.93, -D - 0.18, W + 0.28, 3.06, D + 0.18);
  b.near(() => {
    b.use(edge); for (const z of [-0.45, 0, 0.45]) band(0.03, 0.05, z - 0.015, z + 0.015);
    // Ribs down the inside of the curved end.
    b.use(blade); for (let i = 0; i < 9; i++) { const z = -0.8 + i * 0.2; b.box(-1.27, 0.2, z - 0.02, -1.24, 2.3, z + 0.02, 'xy'); }
  });
  for (const z of [-0.5, 0.5]) { b.use(dark); bbox(b, W + 0.06, 2.85, z - 0.1, W + 0.2, 2.97, z + 0.1, 0.01); b.use(lamp); b.box(W + 0.08, 2.845, z - 0.08, W + 0.18, 2.85, z + 0.08); }
  // Louvred fascia of angled blades over a dark core.
  b.use(surf(0x55595d, 0.6, MAT.steel, 0.3)); b.dim(0.7, () => b.box(-0.75, 2.3, -D + 0.08, W - 0.08, 2.98, D - 0.08, 'Y'));
  const louvres = (x0: number, x1: number, z: number) => {
    b.use(blade);
    b.far(() => { b.use(surf(0xb0b3b6, 0.5, 5, 0.3)); b.box(x0, 2.3, z - 0.06, x1, 2.97, z + 0.04, 'zY'); b.use(blade); });
    b.near(() => {
      for (let i = 0; i < 11; i++) { b.push(0, 2.34 + i * 0.06, z, 0, 0.95); b.box(x0, -0.006, -0.045, x1, 0.006, 0.045, 'z'); b.pop(); }
      b.use(edge); for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.round((x1 - x0) / 0.75)) b.box(x - 0.015, 2.3, z - 0.05, x + 0.015, 2.97, z + 0.035, 'zY');
    });
  };
  louvres(-0.8, W - 0.03, D - 0.03);
  b.push(0, 0, 0, Math.PI); louvres(-W + 0.03, 0.8, D - 0.03); b.pop();
  b.push(0, 0, 0, Math.PI / 2); louvres(-D + 0.03, D - 0.03, W - 0.05); b.pop();
  header(k, id, 0.28, 2.63, D - 0.03, 1.96, true);
  turned(k, 0.28, 0, -D + 0.03, Math.PI, () => header(k, id, 0, 2.63, 0, 1.96, true));
  b.use(red); for (const z of [-0.6, 0.6]) { b.cyl(1.2, 0.12, z, 0.05, 2.2, 12); b.use(steel); b.cyl(1.2, 0.12, z, 0.09, 0.03, 12); b.cyl(1.2, 2.26, z, 0.08, 0.04, 12); b.use(red); }
  // Coffered soffit.
  b.use(dark); b.box(-1.24, 2.29, -D + 0.05, W - 0.05, 2.3, D - 0.05, 'Y');
  b.near(() => { b.use(edge); for (let i = 0; i < 6; i++) b.box(-1.2 + i * 0.48, 2.24, -D + 0.05, -1.16 + i * 0.48, 2.29, D - 0.05, 'Y'); for (const z of [-0.4, 0.4]) b.box(-1.24, 2.25, z - 0.02, W - 0.05, 2.29, z + 0.02, 'Y'); });
  b.use(lamp); for (const x of [-0.94, -0.46, 0.5]) b.box(x - 0.15, 2.28, -0.3, x + 0.15, 2.29, 0.3, 'Y');
  // Counter with recessed panels over a shadowed kick.
  b.use(dark); b.box(-1.2, 0.12, -0.58, 0.06, 0.26, 0.38, 'yY');
  b.use(redD); b.box(-1.22, 0.26, -0.6, 0.1, 1.04, 0.41);
  b.use(red); frame(b, -1.15, 0.33, 0.03, 0.97, 0.07, 0.41, 0.46); b.box(-0.59, 0.33, 0.41, -0.53, 0.97, 0.46, 'zyY');
  b.use(steel); b.box(-1.2, 0.14, 0.38, 0.06, 0.25, 0.39, 'z');
  b.use(surf(0xd8d4cc, 0.25, MAT.stone)); bbox(b, -1.25, 1.04, -0.62, 0.16, 1.1, 0.56, 0.012);
  b.use(dark); bbox(b, -1.22, 1.1, -0.62, 0.1, 2.3, -0.56, 0.01);
  turned(k, -0.56, 0, -0.62, Math.PI, () => plate(k, 'board:' + id, 0, 1.7, 0, 0.6, 1.0, 0.01, red, 0.7, 0.03));
  far(k, () => panel(k, 'counter', -0.56, 1.7, -0.55, 1.28, 1.15, 1.0, 0.3));
  near(k, () => {
    b.use(surf(0x55585a, 0.7, MAT.enamel)); b.box(-1.2, 1.1, -0.56, 0.08, 2.26, -0.55, 'z');
    for (const y of [1.5, 1.88]) {
      b.use(white); b.box(-1.18, y, -0.55, 0.06, y + 0.025, -0.36, 'z');
      for (let i = 0; i < 6; i++) {
        const x = -1.07 + i * 0.2; b.use(steel); b.box(x - 0.08, y + 0.025, -0.4, x + 0.08, y + 0.06, -0.39, 'y');
        turned(k, x, y + 0.025, -0.42, 0, () => plate(k, 'p' + ((i + (y > 1.6 ? 2 : 0)) % 4), 0, 0.12, 0, 0.15, 0.22, 0.03, white, 0.7), -0.2);
      }
    }
    monitor(k, -0.85, 1.1, -0.1, 2.6);
    b.use(red); b.box(-0.5, 1.1, 0.3, -0.1, 1.14, 0.4, 'y');
    plate(k, 'n3', -0.3, 1.27, 0.34, 0.36, 0.28, 0.015, white, 0.8, 0.015);
    b.use(black0); bbox(b, -0.05, 1.1, 0.3, 0.05, 1.14, 0.46, 0.01);
  });
  // Vending machine with a recessed display.
  const vx0 = 0.3, vx1 = 1.1, vz = 0.45, disp = [0.37, 0.95, 1.03, 1.86], tray = [0.4, 0.3, 1.0, 0.48];
  b.use(white); b.box(vx0, 0.16, -0.3, vx1, 1.95, vz - 0.16, 'Zy');
  wall(b, vx0, 0.16, vx1, 1.95, vz - 0.16, vz, [disp, tray], 0.75);
  b.use(dark); b.box(vx0 + 0.03, 0.12, -0.27, vx1 - 0.03, 0.16, vz - 0.03, 'yY');
  far(k, () => panel(k, 'vend', 0.7, 1.08, vz + 0.005, 0.74, 1.6, 1.0, 0.3));
  near(k, () => {
    b.use(surf(0x2a4f86, 0.5, MAT.gloss, 0, 0.6)); b.box(disp[0], disp[1], vz - 0.16, disp[2], disp[3], vz - 0.15, 'z');
    b.use(black0); b.box(tray[0], tray[1], vz - 0.16, tray[2], tray[3], vz - 0.15, 'z'); b.push(0.7, 0.48, vz - 0.05, 0, 0.25); b.box(-0.29, -0.12, 0, 0.29, 0, 0.01); b.pop();
    for (let r = 0; r < 4; r++) {
      const y = 0.97 + r * 0.22;
      b.use(white); b.box(disp[0], y, vz - 0.15, disp[2], y + 0.03, vz - 0.03, 'zxX');
      for (let i = 0; i < 8; i++) {
        const x = 0.42 + i * 0.08;
        b.use(GOODS[(i + r * 2) % 6]); b.lathe(x, y + 0.03, vz - 0.09, [[0.032, 0], [0.032, 0.12], [0.024, 0.14], [0, 0.14]], 6);
        b.use(surf(0x3a8a4a, 0.4, 0, 0, 0.8)); b.box(x - 0.02, y + 0.008, vz - 0.03, x + 0.02, y + 0.022, vz - 0.025, 'zxXyY');
      }
    }
    b.use(surf(0x2a4f86, 0.35, MAT.gloss)); b.box(0.38, 0.62, vz, 0.66, 0.84, vz + 0.008, 'z');
    b.use(steel); b.box(0.78, 0.62, vz, 0.98, 0.86, vz + 0.02, 'z');
    b.use(black0); b.box(0.84, 0.78, vz + 0.02, 0.92, 0.79, vz + 0.025, 'z'); b.box(0.82, 0.66, vz + 0.02, 0.94, 0.72, vz + 0.025, 'z');
    b.use(surf(0x2a4f86, 0.35, MAT.gloss)); for (const x of [vx0 - 0.006, vx1]) b.box(x, 1.55, -0.28, x + 0.006, 1.7, 0.27);
    b.use(dark); for (let i = 0; i < 6; i++) b.box(vx1, 0.3 + i * 0.05, -0.2, vx1 + 0.01, 0.32 + i * 0.05, 0.2, 'x');
  });
  pane(k, disp[0], disp[1], disp[2], disp[3], vz - 0.015);
  for (const x of [-1.22, 0.08]) { b.use(dark); b.box(x, 1.1, 0.4, x + 0.04, 2.3, 0.44); }
  b.use(dark); b.box(-1.22, 2.2, 0.4, 0.12, 2.26, 0.44);
  awning(b, -0.6, 1.3, 3.04, D + 0.18, 0.4, 0.12, awnR, 0.2);
  turned(k, -1.33, 0, 0, -Math.PI / 2, () => plate(k, 'board:' + id, 0, 1.4, 0, 0.8, 1.4, 0.03, red, 0.7, 0.05));
}

/** Freestanding double-sided boarding sign for narrow quays. */
function totem(k: Kit, id: string, modern: boolean) {
  const b = k.b, post = modern ? red : steel, body = modern ? white : cream, cap = modern ? dark : trim;
  b.use(plinth); bbox(b, -0.47, -0.25, -0.2, 0.47, 0.08, 0.2, 0.015); b.use(stone); bbox(b, -0.42, 0.08, -0.15, 0.42, 0.13, 0.15, 0.01);
  b.use(post); for (const x of [-0.42, 0.42]) { b.cyl(x, 0.13, 0, 0.032, 2.15, 12); b.cyl(x, 0.13, 0, 0.07, 0.015, 12); for (const y of [0.9, 2.0]) b.cyl(x, y, 0, 0.042, 0.05, 12); }
  b.use(body); b.box(-0.4, 0.72, -0.03, 0.4, 2.22, 0.03);
  b.use(cap); bbox(b, -0.5, 2.22, -0.12, 0.5, 2.3, 0.12, 0.012); bbox(b, -0.44, 2.3, -0.08, 0.44, 2.35, 0.08, 0.01);
  b.use(lamp); b.box(-0.3, 2.205, -0.1, 0.3, 2.22, 0.1, 'Y');
  boards(b, -0.38, 0.38, 0.3, 0.64, 0.01);
  b.push(0, 0, 0, Math.PI); boards(b, -0.38, 0.38, 0.3, 0.64, 0.01); b.pop();
  for (const r of [0, Math.PI]) turned(k, 0, 0, 0, r, () => plate(k, 'board:' + id, 0, 1.47, 0.03, 0.7, 1.36, 0.01, cap, 0.8, 0.04));
}

/** Life ring on a short run of tube railing, with a notice and a coil of line. */
function ringStand(k: Kit, modern: boolean) {
  const b = k.b, rail = modern ? red : steel;
  b.use(rail);
  sweep(b, bend([[-0.45, 0, 0], [-0.45, 1.05, 0], [0.45, 1.05, 0], [0.45, 0, 0]], 0.1), 0.024, 10);
  b.tube([-0.45, 0.55, 0], [0.45, 0.55, 0], 0.018, 8);
  b.use(steel);
  for (const x of [-0.45, 0.45]) {
    b.cyl(x, 0, 0, 0.065, 0.014, 12); b.cyl(x, 0.52, 0, 0.03, 0.06, 10);
    b.near(() => { for (let i = 0; i < 4; i++) b.cyl(x + Math.cos(i * 1.571 + 0.78) * 0.048, 0.014, Math.sin(i * 1.571 + 0.78) * 0.048, 0.008, 0.01, 6); });
  }
  b.use(dark); sweep(b, bend([[0, 1.0, 0], [0, 0.98, 0.17], [0, 1.04, 0.17]], 0.02), 0.012, 5);
  lifeRing(b, [0, 0.74, 0.09]);
  b.use(rail); b.cyl(0.45, 1.0, 0, 0.02, 0.95, 8);
  b.use(steel); for (const y of [1.6, 1.84]) b.cyl(0.45, y, 0, 0.027, 0.03, 8);
  plate(k, modern ? 'notice' : 'queue', 0.45, 1.72, 0.025, 0.32, 0.42, 0.012, alu, 0.5, 0.015);
  b.use(rope); const c: V3[] = [];
  for (let i = 0; i <= 60; i++) { const a = i * 0.55, r = 0.1 + (i % 30) * 0.005; c.push([-0.85 + Math.cos(a) * r, 0.018 + (i >= 30 ? 0.03 : 0) + (i % 2) * 0.004, Math.sin(a) * r]); }
  sweep(b, c, 0.017, 4);
}

export interface Solid { x: number; z: number; h: number; hw: number; hd: number; y: number }

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Jetty { body: THREE.BufferGeometry | null; text: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null; solids: Solid[] }

/** All furniture of one stop, merged in a frame centred on the standing point. */
export function buildJetty(s: Signs, id: string, L: Layout) {
  const it = jettySteps(s, id, L);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
/** The same build in slices. */
export function* jettySteps(s: Signs, id: string, L: Layout): Generator<void, Jetty> {
  const k = { b: new Geo(), t: new Geo(), g: new Geo(), s }, o = L.stand, modern = styleOf(id) === 'modern', all = [k.b, k.t, k.g];
  const sx = modern ? 1.2 : 1.15, sy = 0.94;
  const solids: Solid[] = [], spans: { from: number; to: number; y: number; x: number; z: number; h: number; kiosk: boolean; batch: Geo }[] = [];
  const put = (p: Vec3 & { h: number }, f: () => void, fp: readonly [number, number], kiosk: boolean) => {
    const x = p.x - o.x, y = p.y - o.y, z = p.z - o.z, n0 = all.map((b) => b.count);
    turned(k, x, y, z, p.h, f);
    all.forEach((batch, i) => spans.push({ from: n0[i], to: batch.count, y, x, z, h: p.h, kiosk, batch }));
    solids.push({ x: p.x, y: p.y, z: p.z, h: p.h, hw: fp[0], hd: fp[1] });
  };
  const broad = () => {
    // Both real kiosks are broader than the base proportions.
    for (const b of all) b.push(0, 0, 0, 0, 0, 0, [sx, sy, 1]);
    modern ? modernKiosk(k, id) : classicKiosk(k, id);
    for (const b of all) b.pop();
  };
  if (L.sign) put(L.sign, () => (L.sign!.kiosk ? broad() : totem(k, id, modern)), L.sign.kiosk ? [FOOTPRINT.kiosk[0] * sx, FOOTPRINT.kiosk[1]] : FOOTPRINT.sign, L.sign.kiosk);
  yield;
  if (L.ring) put(L.ring, () => ringStand(k, modern), FOOTPRINT.ring, false);
  function* bake(batch: Geo) {
    // Per-vertex light, written through the batch's override list.
    for (const q of spans.filter((q) => q.batch === batch)) {
      const c = Math.cos(q.h), sn = Math.sin(q.h);
      for (let i = q.from; i < q.to; i++) {
        const P = batch.pos.a, N = batch.nor.a, dx = P[i * 3] - q.x, y = (P[i * 3 + 1] - q.y) / (q.kiosk ? sy : 1), dz = P[i * 3 + 2] - q.z;
        const lz = dx * sn + dz * c, lx = (dx * c - dz * sn) / sx, ny = N[i * 3 + 1];
        let ao = (0.6 + 0.4 * ss(0, 0.7, y)) * batch.occ[i * 2], sky = 1, li = 0;
        if (ny < -0.5) ao *= 0.75;
        if (q.kiosk && modern) {
          if (y < 2.97 && Math.abs(lz) < 0.95 && lx < 1.65) {
            sky = 0.55 + 0.3 * ss(0.2, 0.9, Math.abs(lz)); li = 0.5 + 0.6 * (y / 2.3);
            ao *= (0.7 + 0.3 * ss(-1.3, -0.7, lx)) * (1 - 0.25 * ss(1.9, 2.3, y) * (y < 2.31 ? 1 : 0));
          }
        } else if (q.kiosk) {
          if (batch.occ[i * 2 + 1]) {
            // Inside the booth, daylight falls off away from the window.
            const deep = ss(0.6, -0.6, lz);
            sky = 0.5 - 0.25 * deep; li = 1.1; ao *= (1 - 0.3 * deep) * (0.75 + 0.25 * ss(1.2, 0.8, Math.abs(lx)));
          } else if (y < 2.37) {
            // Shade under the cornice and the counter.
            const out = Math.max(Math.abs(lx) - 1.3, Math.abs(lz) - 0.75);
            if (out < 0.15) ao *= 1 - 0.35 * ss(1.95, 2.36, y);
            if (lz > 0.7 && lz < 0.9 && y < 1.0) ao *= 1 - 0.45 * ss(0.7, 1.0, y);
            if (out < -0.01 && y > 1.0) sky = 0.7;
            if (lz > 0.6) li = y > 1.0 ? 0.9 : 0.5;
          }
        } else if (y > 0.7 && y < 2.2) li = 0.25;
        batch.lit.push(i, sky, ao, li, 0);
      }
      yield;
    }
    return batch.build();
  }
  yield;
  const body = k.b.count ? yield* bake(k.b) : null;
  yield;
  return { body, text: k.t.count ? yield* bake(k.t) : null, glass: k.g.count ? k.g.build() : null, solids };
}
