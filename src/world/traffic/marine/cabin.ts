/** Close-up fittings of the rideable bumboat. */
import { UV } from './atlas';
import { Builder, Role, type V3 } from './mesh';

type Rect = [number, number, number, number];
export interface CabinLayout { c0: number; c1: number; w0: number; bay: number; eave: number; deck: number; aft: number; fore: number; head: number; dw: number; rows: number[]; helm: [number, number]; w: (z: number) => number; glass: number[] }

/** Interior joinery of the rideable boat: red-brown hardwood under gloss varnish. */
export const TEAK = 0x7a3c22, DARK = 0x4a2618, LIGHT = 0x8c4426, GLOSS = 0.22;
const BRASS = 0xb08a48, STEEL = 0x8a8c8e, IRON = 0x2c2a2a, NW = 0.56, CREAM = 0xc4b8a2;

const varnish = (b: Builder, c: number, axis = -1, rough = GLOSS) => b.timber(c, axis, undefined, rough);

/** Flat sign facing +z (f = 1) or -z. */
export function sign(b: Builder, uv: Rect, x: number, y: number, z: number, w: number, h: number, f = 1, glow = 0) {
  b.m(0xffffff, 0.5, { uv, glow, cover: 0.5 });
  b.quad([x - (f * w) / 2, y - h / 2, z], [x + (f * w) / 2, y - h / 2, z], [x + (f * w) / 2, y + h / 2, z], [x - (f * w) / 2, y + h / 2, z]);
}
const brass = (b: Builder) => b.m(BRASS, 0.35, { metal: 0.8 });

/** Height of the ceiling panels, recessed above the beams. */
const CEIL = 2.36;
/** Ceiling fittings of the rideable boat, mirrored in material.ts. */
export const HERO_LAMPS = [-1.82, 0.72, 3.26];
/** Where the helmsman's hands rest: wheel centre and throttle knob. */
export const WHEEL: V3 = [0.93, 1.3, -4.52], THROTTLE: V3 = [1.22, 1.36, -4.55];

/**
 * Visits every cell of the roof between the two hoods. Open cells are the skylight slots
 * that run beside the longitudinal beams and behind each cross beam.
 */
export function roofCells(c0: number, bay: number, z0: number, z1: number, edge: number, cell: (x0: number, x1: number, a: number, c: number, open: boolean) => void) {
  const xs = [-edge, -1.45, -0.76, -0.6, 0.6, 0.76, 1.45, edge];
  const zs = [z0];
  for (let i = 2; i <= 5; i++) { const z = c0 + i * bay; zs.push(z + 0.04, z + 0.18); }
  zs.push(z1);
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const along = i === 2 || i === 4, across = j % 2 === 1 && i > 0 && i < xs.length - 2;
    cell(xs[i], xs[i + 1], zs[j], zs[j + 1], along || across);
  }
}

function jacket(b: Builder, x: number, y: number, z: number) {
  b.m(0xc8502a, 0.8); b.block(x - 0.17, y, z - 0.14, x + 0.17, y + 0.12, z + 0.14, 0.035);
  b.m(0x222222, 0.8); b.box(x - 0.02, y - 0.002, z - 0.143, x + 0.02, y + 0.123, z + 0.143, 1);
}

/** Shift a colour's brightness a little, piece by piece. */
function tone(b: Builder, c: number, k: number) { varnish(b, c); b.s.c.multiplyScalar(k); }

function bench(b: Builder, x0: number, x1: number, y: number, z: number, i: number, floor = y) {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1), v = (k: number) => 0.88 + 0.24 * (((i * 7 + k * 13) * 0.618) % 1);
  for (let k = 0; k < 5; k++) { const q = z - 0.2 + k * 0.082; tone(b, LIGHT, v(k)); b.block(lo, y + 0.425, q, hi, y + 0.45, q + 0.068, 0.008); }
  for (let k = 0; k < 3; k++) { const h = y + 0.6 + k * 0.11, q = z + 0.218 + k * 0.015; tone(b, LIGHT, v(k + 5)); b.beam([lo, h, q], [hi, h, q], 0.024, 0.075, 0.009, [0, 1, 0.14]); }
  // Rounded cap rail.
  tone(b, LIGHT, v(9) * 1.05); b.beam([lo - 0.01, y + 0.93, z + 0.262], [hi + 0.01, y + 0.93, z + 0.262], 0.06, 0.04, 0.014);
  const n = hi - lo > 0.8 ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const x = lo + 0.14 + ((hi - lo - 0.28) * k) / (n - 1);
    // Iron straps bolted across the slats.
    b.m(IRON, 0.45, { metal: 0.5 });
    b.beam([x, y + 0.4, z + 0.215], [x, y + 0.91, z + 0.285], 0.04, 0.012, 0, [0, -0.14, 1], false);
    b.box(x - 0.02, y + 0.405, z - 0.18, x + 0.02, y + 0.425, z + 0.22, 2);
    b.m(0xa0a0a0, 0.3, { metal: 0.8 });
    for (let s = 0; s < 3; s++) { const h = y + 0.6 + s * 0.11, q = z + 0.215 + ((h - y - 0.4) / 0.51) * 0.07 + 0.008; b.quad([x - 0.007, h - 0.007, q], [x + 0.007, h - 0.007, q], [x + 0.007, h + 0.007, q], [x - 0.007, h + 0.007, q]); }
    if (k === 1 && n === 3) continue;
    varnish(b, DARK);
    for (const d of [-0.14, 0.16]) b.box(x - 0.022, floor, z + d - 0.022, x + 0.022, y + 0.41, z + d + 0.022, 3);
    b.box(x - 0.015, y + 0.1, z - 0.14, x + 0.015, y + 0.14, z + 0.16, 5);
  }
  if (n === 3) {
    // Low locker under the seat, open behind some benches.
    varnish(b, TEAK, 0, 0.3);
    b.box(lo + 0.16, y + 0.08, z - 0.17, hi - 0.16, y + 0.36, z - 0.15, 1);
    if (i % 3 === 0) { b.box(lo + 0.16, y + 0.08, z + 0.17, hi - 0.16, y + 0.36, z + 0.19, 1); return; }
    b.box(lo + 0.16, y + 0.08, z - 0.15, hi - 0.16, y + 0.1, z + 0.17, 1);
    jacket(b, lo + 0.4, y + 0.1, z); if (i % 2) jacket(b, hi - 0.4, y + 0.1, z);
  }
}

function tassel(b: Builder, x: number, y: number, z: number) {
  b.m(0xa81c14, 0.8);
  b.tube([x, y - 0.08, z], [x, y, z], 0.004, 0.004, 3);
  b.m(0xc8a040, 0.5); b.tube([x, y - 0.1, z], [x, y - 0.08, z], 0.01, 0.008, 6);
  b.m(0x9a1a14, 0.85); b.tube([x, y - 0.24, z], [x, y - 0.1, z], 0.015, 0.009, 7, true);
}

function fan(b: Builder, x: number, y: number, z: number) {
  b.m(0x1e1e20, 0.5);
  b.tube([x, y, z - 0.06], [x, y, z], 0.05, 0.04, 10);
  b.tube([x, y, z], [x, y, z + 0.06], 0.035, 0.03, 10, true);
  for (const r of [0.13, 0.08]) b.torus([x, y, z + 0.04], r, 0.005, 'z', 18, 3);
  for (let k = 0; k < 3; k++) { const a = k * 2.1; b.beam([x, y, z + 0.03], [x + Math.cos(a) * 0.12, y + Math.sin(a) * 0.12, z + 0.03], 0.06, 0.006, 0, [0.3, 0.3, 1], false); }
}

export function heroFittings(b: Builder, L: CabinLayout) {
  const { c0, c1, w0, bay, eave, deck, aft, fore, head, dw, w } = L;
  b.cover = 0.6;
  b.timber(0x6e4a38, 3, 0.6, 0.4);
  const fl = [c0, w0, -3.0, c1];
  b.grid([...fl].reverse().map((z) => [[-w(z) + 0.06, deck, z], [w(z) - 0.06, deck, z]] as V3[]));
  b.m(0x2e3034, 0.95, { role: Role.Mat }); b.box(-0.3, deck, -4.3, 0.3, deck + 0.008, 3.5);

  // ---- ceiling: pale panels in a dark grid, with skylight slots between them ----
  const H0 = c0 + 1.4, H1 = c1 - 1.3, cy = CEIL;
  const panel = () => b.m(CREAM, 0.7, { role: Role.Ceiling });
  panel();
  for (const [a, c] of [[c0, H0], [H1, c1]]) for (const s of [-1, 1]) {
    const m = (a + c) / 2;
    for (const [p, q] of [[a, m], [m, c]]) b.face([0, -1, 0], [s * NW, cy, p], [s * w(p), cy, p], [s * w(q), cy, q], [s * NW, cy, q]);
  }
  roofCells(c0, bay, H0, H1, 1.74, (x0, x1, a, c, open) => {
    if (!open) { panel(); b.face([0, -1, 0], [x0, cy, a], [x1, cy, a], [x1, cy, c], [x0, cy, c]); return; }
    // Reveals of the slot, and its glazing.
    const t = 2.47 - 0.018 * Math.min(Math.abs(x0), Math.abs(x1)) ** 2;
    b.m(0xb8b0a0, 0.6, { cover: 0.1, role: Role.Ceiling });
    b.face([1, 0, 0], [x0, cy, a], [x0, cy, c], [x0, t, c], [x0, t, a]); b.face([-1, 0, 0], [x1, cy, a], [x1, cy, c], [x1, t, c], [x1, t, a]);
    b.face([0, 0, 1], [x0, cy, a], [x1, cy, a], [x1, t, a], [x0, t, a]); b.face([0, 0, -1], [x0, cy, c], [x1, cy, c], [x1, t, c], [x0, t, c]);
    L.glass.push(x0, 2.43, a, x1, 2.43, a, x1, 2.43, c, x0, 2.43, a, x1, 2.43, c, x0, 2.43, c);
  });
  varnish(b, DARK);
  for (let i = 1; i < 7; i++) {
    const z = c0 + i * bay, well = z < H0 || z > H1;
    if (well) for (const s of [-1, 1]) b.block(s * NW, eave - 0.05, z - 0.035, s * w(z), cy, z + 0.035, 0.012);
    else b.block(-w(z), eave - 0.05, z - 0.035, w(z), cy, z + 0.035, 0.012);
  }
  for (const x of [-NW, NW]) b.block(x - 0.035, eave - 0.045, c0, x + 0.035, cy, c1, 0.012);
  for (const z of HERO_LAMPS) {
    const y = z > H1 ? 2.445 : cy;
    b.m(0x3a3a3a, 0.5); b.box(-0.2, y - 0.025, z - 0.14, 0.2, y, z + 0.14, 2);
    b.m(0xfff4e6, 0.5, { role: Role.Lamp, glow: 2.2, cover: 0 }); b.box(-0.18, y - 0.04, z - 0.12, 0.18, y - 0.025, z + 0.12, 2);
  }
  // Round speakers in the side panels.
  b.m(0x2a2826, 0.7);
  for (const i of [1, 3, 5]) for (const s of [-1, 1]) b.tube([s * 1.12, cy - 0.012, c0 + (i + 0.55) * bay], [s * 1.12, cy, c0 + (i + 0.55) * bay], 0.08, 0.08, 14, true);
  for (const i of [3, 5]) for (const s of [-1, 1]) tassel(b, s * NW, eave - 0.05, c0 + i * bay);
  // Fascia closing the gap between the beams and the raised panels.
  for (const s of [-1, 1]) for (let i = 0; i + 1 < fl.length; i++) { const a = fl[i], c = fl[i + 1]; b.face([-s, 0, 0], [s * (w(a) - 0.06), eave - 0.02, a], [s * (w(c) - 0.06), eave - 0.02, c], [s * (w(c) - 0.06), cy, c], [s * (w(a) - 0.06), cy, a]); }
  for (const [z, f] of [[c0, 1], [c1, -1]]) for (const s of [-1, 1]) b.face([0, 0, f], [s * NW, eave - 0.02, z], [s * w(z), eave - 0.02, z], [s * w(z), cy, z], [s * NW, cy, z]);
  L.rows.forEach((z, i) => { for (const s of [-1, 1]) bench(b, s * 0.42, s * 1.6, deck, z, i + (s > 0 ? 1 : 0)); });
  // Notices on the side posts.
  for (const [s, i] of [[-1, 2], [1, 1], [-1, 4], [1, 3]]) {
    const z = c0 + i * bay, x = s * (w(z) - 0.056), d = s * 0.04;
    b.m(0xffffff, 0.5, { uv: UV.notice, cover: 0.4 });
    for (const y of [1.98, 2.08]) b.quad([x, y, z - d], [x, y, z + d], [x, y + 0.08, z + d], [x, y + 0.08, z - d]);
  }

  // ---- front ----
  b.cover = 0.5;
  let z = c0;
  const d0 = -dw, d1 = dw;
  // Louvred header boards over the windscreens.
  for (const s of [-1, 1]) {
    const a = s * (dw + 0.05), c = s * (w(z) - 0.06), m = (a + c) / 2;
    varnish(b, DARK, 4); b.box(a, head - 0.3, z + 0.04, c, head, z + 0.07, 3);
    b.m(0x9a5a3c, 0.4, { uv: UV.louvre }); { const h = (Math.abs(c - a) - 0.1) / 2; b.quad([m - h, head - 0.18, z + 0.073], [m + h, head - 0.18, z + 0.073], [m + h, head - 0.02, z + 0.073], [m - h, head - 0.02, z + 0.073]); }
  }
  sign(b, UV.exit, -0.95, head - 0.24, z + 0.075, 0.3, 0.1, 1, 0.5);
  sign(b, UV.noSmoke, 0.85, head - 0.245, z + 0.075, 0.28, 0.095);
  { const cx = 0.95, cy2 = head - 0.1; brass(b); b.tube([cx, cy2, z + 0.07], [cx, cy2, z + 0.1], 0.105, 0.105, 24);
    b.m(0xffffff, 0.4, { uv: UV.clock }); const i0 = b.v([cx, cy2, z + 0.098], [0, 0, 1], 0.5, 0.5);
    for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); b.v([cx + u * 0.1, cy2 + v * 0.1, z + 0.098], [0, 0, 1], 0.5 + u * 0.5, 0.5 + v * 0.5); if (k < 24) b.tri(i0, i0 + 1 + k, i0 + 2 + k); } }
  fan(b, 1.27, head - 0.2, z + 0.13);
  for (const [k, d] of [[0.66, 0], [0.33, 0.25]]) {
    const t = deck + (fore - deck) * k;
    varnish(b, TEAK, 0); b.block(d0, deck, z + d, d1, t, z + d + 0.26, 0.012);
    b.m(0x26282a, 0.95); b.box(d0 + 0.08, t, z + d + 0.05, d1 - 0.08, t + 0.005, z + 0.21);
  }
  // Cabinet with louvred doors, a plaque and a radio.
  varnish(b, TEAK, 5); b.block(-1.3, deck, z + 0.05, -0.58, 1.12, z + 0.4, 0.01);
  varnish(b, LIGHT); b.block(-1.32, 1.12, z + 0.04, -0.56, 1.16, z + 0.43, 0.014);
  for (const x of [-1.1, -0.78]) {
    varnish(b, DARK, 1); b.block(x - 0.15, 0.48, z + 0.4, x + 0.15, 0.9, z + 0.415, 0.005);
    b.m(0xa0644a, 0.4, { uv: UV.louvre }); b.quad([x - 0.1, 0.56, z + 0.418], [x + 0.1, 0.56, z + 0.418], [x + 0.1, 0.82, z + 0.418], [x - 0.1, 0.82, z + 0.418]);
  }
  b.m(STEEL, 0.3, { metal: 0.8 }); for (const x of [-0.98, -0.9]) b.tube([x, 0.66, z + 0.435], [x, 0.78, z + 0.435], 0.008, 0.008, 6, true);
  sign(b, UV.radio, -1.06, 1.01, z + 0.405, 0.26, 0.12, 1, 0.4);
  brass(b); b.box(-0.86, 0.96, z + 0.4, -0.66, 1.06, z + 0.408, 0);
  b.m(0x4a3a20, 0.5); for (let k = 0; k < 3; k++) b.quad([-0.83, 0.98 + k * 0.025, z + 0.41], [-0.69 - k * 0.03, 0.98 + k * 0.025, z + 0.41], [-0.69 - k * 0.03, 0.99 + k * 0.025, z + 0.41], [-0.83, 0.99 + k * 0.025, z + 0.41]);
  // Extinguisher.
  { const x = -0.53, q = z + 0.3, y = 0.95;
    b.m(0xb01c14, 0.35); b.lathe([x, y, q], [[0.001, 0], [0.055, 0], [0.058, 0.02], [0.058, 0.32], [0.045, 0.36], [0.018, 0.38]], 14);
    b.m(0xe8e4d8, 0.6); b.tube([x, y + 0.12, q], [x, y + 0.24, q], 0.0595, 0.0595, 14);
    b.m(0x1a1a1a, 0.5); b.tube([x, y + 0.38, q], [x, y + 0.43, q], 0.016, 0.016, 8, true); b.box(x - 0.01, y + 0.42, q - 0.03, x + 0.01, y + 0.435, q + 0.08, 0);
    b.tube([x, y + 0.4, q + 0.02], [x + 0.02, y + 0.15, q + 0.08], 0.009, 0.009, 5); }
  // Helm console with knee room beneath.
  varnish(b, TEAK, 5); b.block(0.55, deck, z + 0.05, 1.3, 1.0, z + 0.2, 0.012); b.block(0.55, 1.0, z + 0.05, 1.3, 1.2, z + 0.36, 0.012);
  varnish(b, LIGHT); b.block(0.53, 1.2, z + 0.04, 1.32, 1.24, z + 0.38, 0.012);
  b.m(0x26282a, 0.5); b.block(0.7, 1.24, z + 0.08, 1.16, 1.42, z + 0.16, 0.01);
  sign(b, UV.gauges, 0.93, 1.33, z + 0.163, 0.38, 0.16, 1, 0.5);
  const [wx, wy, wz] = WHEEL;
  varnish(b, 0x4a2a18, 0, 0.18); b.torus(WHEEL, 0.16, 0.016, 'z', 28, 8);
  brass(b); b.tube([wx, wy - 0.08, z + 0.3], [wx, wy, wz + 0.02], 0.035, 0.03, 10, true);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.tube(WHEEL, [wx + Math.cos(a) * 0.16, wy + Math.sin(a) * 0.16, wz], 0.01, 0.008, 5); }
  const [tx, ty, tz] = THROTTLE;
  b.m(0x222222, 0.5); b.block(tx - 0.04, 1.24, tz - 0.08, tx + 0.04, 1.28, tz + 0.04);
  b.m(STEEL, 0.3, { metal: 0.8 }); b.tube([tx, 1.27, tz - 0.02], THROTTLE, 0.008, 0.008, 6);
  b.m(0xb01c14, 0.35); b.blob([tx, ty, tz], 0.025, 0.025, 0.025, 8, 5);
  bench(b, 0.68, 1.18, deck + 0.05, L.helm[1], 2, deck);

  // ---- rear ----
  z = c1;
  sign(b, UV.exit, 0, eave + 0.05, z - 0.045, 0.28, 0.1, -1, 0.5);
  varnish(b, TEAK); b.block(-dw, deck, z - 0.3, dw, (deck + aft) / 2, z, 0.012);
  b.m(0x26282a, 0.95); b.box(-dw + 0.08, (deck + aft) / 2, z - 0.26, dw - 0.08, (deck + aft) / 2 + 0.005, z - 0.06);
  sign(b, UV.jackets, -1.1, 1.05, z - 0.035, 0.36, 0.13, -1);
  b.cover = 0;
}
