import { Rng } from '../../../../core/rng';
import { fitText } from '../../kit/atlas';
import type { Colliders } from './collide';
import { decal, face, grid, type Kit, loft, P, rbox, S, slabBox, stack } from './geo';
import * as L from './layout';
import type { Blob } from './material';
import * as props from './props';
import { FONTS, type Signs } from './signs';

const { F0, F1 } = L;
export interface Seat { x: number; y: number; z: number; dx: number; dz: number; pose: string }

/** Point on the column-side wall reserved for the Bayfront MRT link. */
export const MRT = { x: L.FC, z: 122.6 };

/** Island kiosks stocked with boxed goods, with a wrapped gift basket. */
function kiosk(k: Kit, x: number, y: number, z: number, kind: number) {
  const b = k.a, d = k.d, [c, body, pal] = ([[0x7a2e38, 0xc4bcb0, [0x7a2e38, 0x7a8a50, 0x5a7a8a, 0xc09a50, 0xb07a80]], [0x3a6a64, 0xc8c0b4, [0xc8a0a0, 0x80a8a0, 0xd8c090, 0x8a6a90, 0xe0d8c8]], [0x5e3a34, 0x6a5444, [0x7a2a24, 0xc8a870, 0x3a2418, 0x2e4a40, 0xb0603a]]] as [number, number, number[]][])[kind];
  b.push(x, y, z); d.push(x, y, z); k.g.push(x, y, z);
  b.use(S(0x26231f, 0.4)).cube(0, 0, 0, 2.2, 0.1, 1.2, 'yY');
  b.use(S(body, 0.4, kind === 2 ? P.wood : P.grain)); slabBox(b, 0, 0.1, 0, 2.4, 0.8, 1.4, 0.03);
  b.use(S(0xffd8a0, 0.5, 0, 0, 1.4)).box(-1.215, 0.84, -0.715, 1.215, 0.87, 0.715, 'yY');
  d.light = [0.2, 1, 1.8, 0.3];
  const goods = (px: number, py: number, pz: number, col: number, i: number) => {
    if (kind === 1) props.bottle(d, px, py, pz, col, 1.4);
    else if (i % 3 === 2) props.tin(d, px, py, pz, col, 0.9);
    else props.giftBox(d, px, py, pz, 0.17, 0.12 + (i % 2) * 0.08, col);
  };
  // open shelving let into both long faces
  for (const s of [-1, 1]) {
    b.use(S(c, 0.5, P.grain)).box(-1.0, 0.18, s * 0.7 - 0.01, 1.0, 0.8, s * 0.7 + 0.01, 'yY');
    for (let j = 0; j < 2; j++) {
      const py = 0.22 + j * 0.3;
      b.use(S(body, 0.4, P.grain)).box(-1.0, py - 0.03, Math.min(s * 0.7, s * 0.86), 1.0, py, Math.max(s * 0.7, s * 0.86));
      for (let i = 0; i < 9; i++) goods(-0.88 + i * 0.22, py, s * 0.78, pal[(Math.floor(i / 3) + j * 2) % 5], i + j);
    }
  }
  b.use(S(body, 0.4, P.grain)).cube(0, 0.9, 0, 1.9, 0.2, 0.7, 'y'); b.cube(-0.2, 1.1, 0, 1.3, 0.2, 0.3, 'y');
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) goods(-1.0 + i * 0.22, 0.9, s * 0.52, pal[(i >> 1) % 5], i);
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) goods(-0.8 + i * 0.22, 1.1, s * 0.25, pal[(i + 2) % 5], i + 1);
  for (let i = 0; i < 5; i++) { goods(-0.7 + i * 0.25, 1.3, 0, pal[i], i); if (kind !== 1 && i % 2 === 0) goods(-0.7 + i * 0.25, 1.42, 0, pal[(i + 1) % 5], 0); }
  // gift basket under cellophane
  const bx = 0.85;
  b.use(S(body, 0.4, P.grain)).cube(bx, 0.9, 0, 0.6, 0.2, 0.7, 'y');
  d.use(S(0xa07848, 0.8, P.check)).lathe(bx, 1.1, 0, [[0.16, 0], [0.22, 0.16], [0, 0.15]], 12);
  for (let i = 0; i < 5; i++) goods(bx + Math.cos(i * 1.26) * 0.1, 1.22 + (i % 2) * 0.06, Math.sin(i * 1.26) * 0.1, pal[i], i);
  d.use(S(c, 0.5, P.fabric)); for (const s of [-1, 1]) d.ball(bx + s * 0.06, 1.72, 0, 0.06, 0.7, 6);
  k.g.use(S(0xd0d8d8)); k.g.light = [0.2, 0.14, 0.8, 0]; k.g.lathe(bx, 1.1, 0, [[0.2, 0], [0.26, 0.3], [0.03, 0.62], [0.1, 0.78]], 12); k.g.light = null;
  d.light = null;
  b.use(S(0xb09a70, 0.3, P.metal, 1));
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.tube([i * 1.15, 0.9, j * 0.65], [i * 1.15, 2.5, j * 0.65], 0.025, 8);
  b.use(S(c, 0.4, P.grain)); rbox(b, -1.3, 2.5, -0.8, 1.3, 2.8, 0.8, 0.03, true);
  b.use(S(0xffe0b0, 0.5, 0, 0, 2)); face(b, [-1.1, 2.49, -0.6], [1.1, 2.49, -0.6], [1.1, 2.49, 0.6], [-1.1, 2.49, 0.6], [0, -1, 0]);
  b.pop(); d.pop(); k.g.pop();
}


export function* dress(k: Kit, signs: Signs, col: Colliders, banners: Kit = k) {
  const r = new Rng('shoppes-dress'), b = k.a, d = k.d, blobs: Blob[] = [], seats: Seat[] = [];
  const lv = (y: number) => (y > F1 - 1 ? 1 : 0) as 0 | 1;
  const solid = (x: number, z: number, hw: number, hd: number, y: number) => { col.rect(x, z, hw, hd, 0, y); blobs.push({ x, z, r: hw, rz: hd, level: lv(y) }); };
  const post = (x: number, z: number, rad: number, y: number) => { col.post(x, z, rad, y); blobs.push({ x, z, r: rad, level: lv(y) }); };

  for (const [x, z, i] of [[-3.6, 66.5, 0], [3.2, 86, 1], [-1.2, 93, 2]]) {
    kiosk(k, x, F0, z, i); solid(x, z, 1.2, 0.85, F0); yield;
    seats.push({ x: x + 0.4, y: F0, z: z + 1.2, dx: 0, dz: -1, pose: 'browse' }, { x: x - 1.7, y: F0, z, dx: 1, dz: 0, pose: 'browse' });
  }
  // original abstract bronze on a plinth ringed with orchids in the foyer
  {
    const x = 4.5, z = 30;
    b.use(S(0x2e2c2a, 0.2, P.marble)).lathe(x, F0, z, [[1.3, 0], [1.3, 0.45], [1.25, 0.5], [0, 0.5]], 40);
    b.use(S(0xb48a50, 0.25, 0, 1));
    const rows: number[][] = []; for (let i = 0; i <= 24; i++) { const t = i / 24, w = 0.12 + 0.45 * Math.sin(t * Math.PI) * (0.7 + 0.3 * Math.cos(t * 9)) + 0.2 * (1 - t) ** 4; rows.push([t * 2.7, i === 24 ? 0.01 : w, i === 24 ? 0.01 : w * 0.6, 0.12 * Math.sin(t * 5), 0]); }
    loft(b, stack(rows, x, F0 + 0.5, z), 32, 1, (i, j) => 1 + 0.12 * Math.sin((i / 32) * Math.PI * 6 + j * 0.3));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; props.orchid(d, x + Math.cos(a) * 0.95, F0 + 0.5, z + Math.sin(a) * 0.95, 0.7, i % 2 ? 0xb050a0 : 0xe0d8e0, r, 3); if (i % 4 === 3) yield; }
    post(x, z, 1.3, F0);
    seats.push({ x: x - 3.2, y: F0, z: z + 1, dx: 1, dz: -0.3, pose: 'photo' }, { x: x - 1.2, y: F0, z: z - 3, dx: 0.4, dz: 1, pose: 'look' });
  }
  for (const [x, z, y] of [[-4.5, 56, F0], [3.8, 102, F0], [5, 116, F1], [-6.5, 116, F1]] as const) {
    props.bench(b, x, y, z, 2.4); solid(x, z, 1.2, 0.3, y);
    seats.push({ x: x - 0.6, y, z, dx: 0, dz: 1, pose: r.chance(0.5) ? 'sitphone' : 'sit' }, { x: x + 0.6, y, z, dx: 0, dz: -1, pose: 'sit' });
  }
  for (const [x, z, y, i] of [[-9.8, 25, F0, 1], [-9.4, 25, F1, 2], [-6.8, 72, F0, 0], [-9.4, 117, F1, 1], [9.6, 113, F1, 2], [9.8, 114, F0, 0], [-9.8, 119.4, F0, 1], [-6.8, 56, F0, 0], [6.2, 102, F0, 0], [7.2, 116, F1, 0], [1.5, 31.5, F1, 1], [-1.8, 18, F1, 1], [12, 12, F1, 0]] as const) {
    props.planter(d, r, x, y, z, 1.4, i); post(x, z, 0.46, y); yield;
  }
  for (const [x, z, y = F0] of [[-1.2, 66.5], [4.4, 66.5], [-4.3, L.escBase(L.ESCALATORS[2]) - 0.6], [-6.3, 56, F0], [4.3, 75.5, F1], [-4.4, 111.5, F1], [7.9, 31.5, F1]]) { props.bin(b, x, y, z); post(x, z, 0.2, y); }
  // bags left beside benches
  for (const [x, z, y, c] of [[-3.0, 56.1, F0, 0xd8d2c6], [2.3, 102.1, F0, 0x2a2a2c], [3.5, 116.1, F1, 0x8a6a4a]]) {
    d.push(x, y, z, 0.4); d.use(S(c, 0.8, P.grain)).cube(0, 0, 0, 0.36, 0.4, 0.16, 'y'); d.use(S(0x222222, 0.8)).cube(0, 0.4, 0, 0.14, 0.08, 0.01); d.pop();
  }
  // floor boxes feeding the kiosks
  b.use(S(0x8a8478, 0.45, P.metal, 0.8));
  for (const [x, z] of [[-2.1, 66.9], [4.7, 86.4], [0.3, 93.4], [6, 50], [-6, 104]]) b.box(x - 0.15, F0, z - 0.15, x + 0.15, F0 + 0.006, z + 0.15, 'y');

  // café seating on the terrace and in the foyers
  const cafe = (x: number, y: number, z: number, c: number) => {
    props.table(d, x, y, z); props.setting(d, x, y, z);
    props.chair(d, x - 0.65, y, z, Math.PI / 2 + 0.12 * Math.sin(x * 7 + z), c); props.chair(d, x + 0.65, y, z, -Math.PI / 2 + 0.12 * Math.cos(x * 5 + z), c);
    solid(x, z, 0.85, 0.36, y);
    seats.push({ x: x - 0.65, y, z, dx: 0.65, dz: 0, pose: 'eat' }); if (r.chance(0.6)) seats.push({ x: x + 0.65, y, z, dx: -0.65, dz: 0, pose: 'drink' });
  };
  for (const [x, z] of [[1.5, 17], [5, 16], [8.5, 16.5], [1.5, 21], [5, 20], [8.3, 22], [11.3, 20], [3, 25], [6.6, 26], [10.5, 26], [9.5, 29.5]]) { cafe(x, F1, z, 0x6a4a34); yield; }
  for (const [x, z] of [[8.6, 17], [8.8, 20.5]]) cafe(x, F0, z, 0xa05a28);
  cafe(-9.6, F0, 113.5, 0x5a3a28); cafe(-9.6, F0, 117, 0x5a3a28);
  yield;
  // planted dividers
  const trough = (x: number, y: number, z: number, len: number) => {
    b.use(S(0x4a443e, 0.5, P.stone)); rbox(b, x - len / 2, y, z - 0.35, x + len / 2, y + 0.6, z + 0.35, 0.03);
    for (let q = -len / 2 + 0.4; q < len / 2; q += 0.55) props.shrub(d, r, x + q, y + 0.55, z, 0.42, 16);
    props.tropical(d, r, x, y + 0.6, z, 1.3, 9);
    solid(x, z, len / 2, 0.35, y);
  };
  trough(5.5, F1, 31.5, 5); yield; trough(10.8, F1, 32.5, 3); yield;
  // lounge on the terrace
  const lounge = (x: number, y: number, z: number) => {
    b.use(S(0x7a6a58, 0.95, P.carpet)).box(x - 2, y, z - 1.6, x + 2, y + 0.012, z + 1.6, 'y');
    props.sofa(d, x, y, z - 1.1, 0, 2.2, 0x8a7a66); solid(x, z - 1.1, 1.1, 0.42, y);
    for (const s of [-1, 1]) { props.sofa(d, x + s * 0.8, y, z + 1.1, Math.PI, 0.9, 0x4a5a50); solid(x + s * 0.8, z + 1.1, 0.45, 0.42, y); }
    d.use(S(0x4a3424, 0.35, P.wood)).lathe(x, y, z, [[0.25, 0], [0.2, 0.36], [0.55, 0.38], [0.55, 0.43], [0, 0.43]], 20); post(x, z, 0.55, y);
    props.vase(d, x, y + 0.43, z, 0.8, 0xc8c0b0, 0xd8b0c0, r);
    seats.push({ x: x - 0.4, y, z: z - 1.0, dx: 0, dz: 1, pose: 'sit' }, { x: x + 0.8, y, z: z + 1.0, dx: 0, dz: -1, pose: 'sitphone' });
  };
  lounge(-5.5, F1, 29); yield; lounge(-5.5, F1, 20.5); yield; lounge(0.8, F1, 117.5); yield;
  // dining terraces and palms along the upper galleries
  const palmPot = (x: number, y: number, z: number) => { const t = props.pot(d, x, y, z, 1.5, 0x4a4440); props.palm(d, r, x, t, z, 2.3, 8); post(x, z, 0.5, y); };
  const cafeZ = (x: number, z: number, c: number) => {
    props.table(d, x, F1, z); props.setting(d, x, F1, z);
    for (const s of [-1, 1]) { props.chair(d, x, F1, z + s * 0.65, s < 0 ? 0 : Math.PI, c); seats.push({ x, y: F1, z: z + s * 0.65, dx: 0, dz: -s * 0.65, pose: s < 0 ? 'eat' : 'drink' }); }
    solid(x, z, 0.36, 0.85, F1);
  };
  const terrace = function* (x: number, z0: number, n: number, c: number) {
    b.use(S(0x5a4030, 0.6, P.plank)).box(Math.max(L.FC, x - 0.75), F1, z0 - 1.2, x + 0.75, F1 + 0.012, z0 + (n - 1) * 2.4 + 1.2, 'y');
    for (let i = 0; i < n; i++) {
      const z = z0 + i * 2.4; cafeZ(x, z, c);
      d.use(S(0xffc880, 0.5, 0, 0, 2.2)).lathe(x, F1 + 0.745, z, [[0.05, 0], [0.05, 0.1], [0, 0.1]], 8);
      yield;
    }
    palmPot(x, F1, z0 - 2); yield; palmPot(x, F1, z0 + (n - 1) * 2.4 + 2); yield;
  };
  for (const [x, z] of [[-10.3, 32], [-10.3, 45], [-10.3, 64], [-10.3, 97], [-6.9, 52], [-7.3, 88], [7.3, 66], [7.5, 86], [11.8, 35.5], [-4.2, 33.5]] as const) { palmPot(x, F1, z); yield; }
  yield* terrace(-10.4, 105, 2, 0x5a2a20);
  yield* terrace(12.2, 45, 6, 0x7a3a28);
    // concierge desk and orchid island in the Bayfront foyer
  {
    const x = -6.6, z = 121.6;
    b.use(S(0x5a3a26, 0.4, P.wood)).lathe(x, F0, z, [[1.15, 0], [1.2, 1.0]], 32);
    b.use(S(0xc8c0b4, 0.2, P.marble)).lathe(x, F0 + 1.0, z, [[1.28, 0], [1.28, 0.06], [0.95, 0.06], [0.95, -0.2]], 32);
    b.use(S(0xffd8a0, 0.5, 0, 0, 1.6)).lathe(x, F0 + 0.9, z, [[1.205, 0], [1.205, 0.04]], 32);
    b.use(S(0x2a2420, 0.5)).lathe(x, F0 + 0.86, z, [[0.96, 0], [0, 0]], 16);
    const lab = signs.text('CONCIERGE', 'sans', 500, 0.14);
    k.t.use(S(0xf0e2c8, 0.4, 31, 0, 1.2)); k.t.light = [0, 1, 1.6, 0.2];
    const [u0, v0, u1, v1] = lab.rect;
    for (const a of [Math.PI / 2 - 0.3, Math.PI / 2 + 1.2]) grid(k.t, 8, 1, (u, v) => { const q = a + ((u - 0.5) * 1.3) / 1.2; return [x + Math.sin(q) * 1.2, F0 + 0.55 + (v * 1.3) / lab.aspect, z + Math.cos(q) * 1.2]; },
      (u) => [Math.sin(a + u - 0.5), 0, Math.cos(a + u - 0.5)], (u, v) => [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v]);
    k.t.light = null;
    props.vase(d, x + 0.4, F0 + 1.06, z - 1.0, 0.7, 0xcfc6b8, 0xd8a0c0, r);
    post(x, z, 1.25, F0);
    seats.push({ x: x + 1.75, y: F0, z, dx: -1, dz: 0, pose: 'talk' });
    // ring pendant over the desk
    b.use(S(0xffd8a0, 0.5, 0, 0, 2.2)).lathe(x, F0 + 3.0, z, [[1.0, 0], [1.05, 0.05], [1.0, 0.1], [0.95, 0.05], [1.0, 0]], 32);
    b.use(S(0x555555, 0.4, 0, 1)); for (const a of [0, 2.1, 4.2]) b.box(x + Math.cos(a) - 0.005, F0 + 3.1, z + Math.sin(a) - 0.005, x + Math.cos(a) + 0.005, F1 - L.SLAB, z + Math.sin(a) + 0.005, 'yY');
    yield;
  }
  function* island(x: number, y: number, z: number, R: number) {
    b.use(S(0x3a3430, 0.35, P.marble)).lathe(x, y, z, [[R, 0], [R, 0.5], [R - 0.06, 0.55], [0, 0.55]], 28);
    b.use(S(0xb09a70, 0.3, P.metal, 1)).lathe(x, y + 0.4, z, [[R + 0.005, 0], [R + 0.005, 0.04]], 28);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; props.orchid(d, x + Math.cos(a) * R * 0.6, y + 0.55, z + Math.sin(a) * R * 0.6, 0.75, i % 2 ? 0xc060b0 : 0xe8e0e8, r, 3); yield; }
    props.palm(d, r, x, y + 0.55, z, 2.0, 8);
    post(x, z, R, y);
  }
  yield* island(0.2, F0, 118.6, 1.0); yield;
  // directory totems
  const dir = signs.panel('directory', 192, 320, (g, w, h) => {
    g.fillStyle = '#241e1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8d8b8';
    fitText(g, 'DIRECTORY', w / 2, 26, w - 30, 24, FONTS.sans, 500);
    g.fillStyle = '#6a5a48'; g.fillRect(30, 56, w - 60, 70); g.fillStyle = '#c8a060'; g.beginPath(); g.arc(70, 90, 7, 0, 7); g.fill();
    g.fillStyle = '#d8ccb8';
    ['Fashion', 'Jewellery & Watches', 'Beauty', 'Dining', 'Hotel', 'Bayfront MRT', 'Concierge'].forEach((s, i) => fitText(g, s, 24, 156 + i * 22, w - 48, 15, FONTS.sans, 400, 'left'));
  });
  for (const [x, y, z] of [[-1.5, F0, 27.5], [7.6, F0, 117.2], [-1.5, F1, 24]]) {
    b.use(S(0x2a2420, 0.35, P.metal, 0.5)); rbox(b, x - 0.5, y, z - 0.12, x + 0.5, y + 2.2, z + 0.12, 0.03);
    k.t.use(S(0xffffff, 0.5, 0, 0, 0.6)); k.t.light = [0.3, 1, 0.8, 0.2];
    for (const a of [0, Math.PI]) k.at(x, y, z, a, () => decal(k.t, dir.rect, 0, 0.55, 0.125, 0.86, 1.43));
    k.t.light = null; solid(x, z, 0.5, 0.12, y);
  }
  yield;
  // lit timber screens on the blank end-hall walls
  const screenWall = (x: number, y: number, z0: number, z1: number, s: number) => {
    b.use(S(0xffe2c0, 0.6, 0, 0, 0.6)); face(b, [x - s * 0.02, y + 0.5, z0], [x - s * 0.02, y + 0.5, z1], [x - s * 0.02, y + 3.1, z1], [x - s * 0.02, y + 3.1, z0], [-s, 0, 0]);
    b.use(S(0x7a5030, 0.5, P.wood));
    const xa = Math.min(x, x - s * 0.14), xb = Math.max(x, x - s * 0.14);
    for (let z = z0; z <= z1; z += 0.16) b.box(xa, y + 0.4, z - 0.04, xb, y + 3.2, z + 0.04, 'yY');
    for (const q of [0.32, 3.2]) b.box(xa, y + q, z0 - 0.05, xb, y + q + 0.08, z1 + 0.05);
  };
  screenWall(L.FC, F0, 22.5, 28.5, -1); screenWall(L.FC, F1, 22.5, 28.5, -1); screenWall(L.FC, F1, 113, 124, -1);
  screenWall(L.FV, F0, 113, 119.5, 1); screenWall(L.FV, F1, 113, 119.5, 1);
  yield;
  // hanging wayfinding and banners
  const hang = (x: number, y: number, z: number, fwd: string[], back: string[]) => {
    b.use(S(0x2e2620, 0.5)); b.box(x - 1.65, y - 0.05, z - 0.06, x + 1.65, y + 0.85, z + 0.06);
    b.use(S(0x777777, 0.4, 0, 1)); const top = F1 - L.SLAB;
    for (const s of [-1.2, 1.2]) b.box(x + s - 0.01, y + 0.85, z - 0.01, x + s + 0.01, top, z + 0.01, 'yY');
    k.t.use(S(0xffffff, 0.6, 0, 0, 0.35));
    k.t.light = [0.3, 1, 0.8, 0.2];
    k.at(x, y, z, Math.PI, () => decal(k.t, signs.wayfinding(fwd).rect, 0, 0, 0.065, 3.2, 0.8));
    k.at(x, y, z, 0, () => decal(k.t, signs.wayfinding(back).rect, 0, 0, 0.065, 3.2, 0.8));
    k.t.light = null;
  };
  hang(-1, F0 + 2.85, 36, ['↑  Bayfront Avenue   Hotel', '↑  Bayfront MRT'], ['↑  Bayfront Event Plaza', '↑  Waterfront Promenade']);
  hang(0.5, F0 + 2.85, 113, ['↑  Exit to Bayfront Avenue', '→  Bayfront MRT'], ['↑  The Shoppes', '↑  Waterfront Promenade']);

  const banner = (i: number) => signs.panel('banner' + i, 128, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, i ? '#1d2433' : '#2c2830'); gr.addColorStop(1, i ? '#4a5a70' : '#5c5262');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(230,210,180,.45)'; g.lineWidth = 2;
    for (let j = 0; j < 9; j++) { g.beginPath(); g.arc(w / 2, h * 0.62, 20 + j * 12, Math.PI, 0); g.stroke(); }
    g.save(); g.translate(w / 2, h * 0.3); g.rotate(-Math.PI / 2);
    g.fillStyle = '#efe8dc'; fitText(g, i ? 'THE SHOPPES' : 'MARINA BAY SANDS', 0, 0, 200, 26, FONTS.sans, 500); g.restore();
  });
  const tb = banners;
  for (let i = 0, z = L.Z_GRID + 9; z < 112; z += 18, i++) {
    const x = L.edge2(z) - 0.3, y = L.F2 + 1.6, h = 4.2, w = h / 3;
    tb.a.use(S(0x555555, 0.4, 0, 1)).box(x - w / 2 - 0.04, y + h, z - 0.02, x + w / 2 + 0.04, y + h + 0.05, z + 0.02);
    for (const s of [-0.5, 0.5]) tb.a.box(x + s - 0.01, y + h, z - 0.01, x + s + 0.01, L.ceilY(x + s), z + 0.01, 'yY');
    tb.t.use(S(0xc8c8c8, 0.8, 0, 0, 0.08)); tb.t.light = [0.5, 1, 0.8, 0];
    for (const a of [0, Math.PI]) { tb.t.push(x, y, z, a); decal(tb.t, banner(i % 2).rect, 0, 0, 0.01, w, h); tb.t.pop(); }
    tb.t.light = null;
  }

  yield;
  // Reserved link toward Bayfront MRT: a signed, closed portal until transit joins here.
  k.at(MRT.x, F0, MRT.z, Math.PI / 2, () => {
    b.use(S(0x8e9194, 0.35, P.metal, 0.8));
    rbox(b, -1.9, 0, 0, 1.9, 3.4, 0.15, 0.02);
    b.use(S(0x23292e, 0.1, P.grain, 0.4)).box(-1.6, 0, 0.15, 1.6, 2.6, 0.17, 'yz');
    b.use(S(0x9a9c9e, 0.3, P.metal, 1)).box(-0.03, 0, 0.15, 0.03, 2.6, 0.2, 'yz');
    const lab = signs.panel('mrt', 512, 112, (g, w, h) => {
      g.fillStyle = '#16202e'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; fitText(g, 'Bayfront MRT', 24, h / 2, 270, 40, FONTS.grotesk, 600, 'left');
      [['CC34', '#f7941e'], ['DT16', '#005ec4']].forEach(([t, c], i) => { g.fillStyle = c; g.fillRect(310 + i * 96, 32, 88, 48); g.fillStyle = '#fff'; fitText(g, t, 354 + i * 96, h / 2 + 2, 80, 30, FONTS.grotesk, 700); });
    });
    k.t.use(S(0xffffff, 0.6, 0, 0, 0.5)); decal(k.t, lab.rect, 0, 2.68, 0.16, 3.2, 0.7);
  });
  return { blobs, seats };
}
