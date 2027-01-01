import type { Rect } from '../../kit/atlas';
import type { Batch, Surf } from '../../kit/batch';
import type { Rng } from './layout';
import { PH } from './photo';
import { MP } from './shade';
import { item } from './stocked';
import { blob, cable, foot } from './soft';

const memo = new Map<string, Surf>();
export const pl = (c: number, r = 0.45, p = 1): Surf => { const k = `${c}/${r}/${p}`; let s = memo.get(k); if (!s) memo.set(k, (s = { c, r, p })); return s; };
const chrome: Surf = { c: 0xa8aaac, r: 0.36, m: 0.9, p: 6 };
const black = pl(0x1e1e20, 0.6);
const BAGS = [0x1c1d22, 0x2a3346, 0x4a4a4c, 0x6a5a48, 0x5a2a2a, 0x8a8478, 0x34443a];
const CARRIERS = [0xd8d8d2, 0xd8d8d2, 0xc83a30, 0xd87a90, 0x2a2a2c, 0xd8c040];

/** Backpack standing on y. */
export function backpack(b: Batch, x: number, y: number, z: number, ry: number, r: Rng, lean = 0) {
  if (PH) { item(b, 'pack', x, y, z, 0.4, ry, r.pick([0xffffff, 0xc8c0b0, 0x909090])); return; }
  const c = r.pick(BAGS), s = r.next() * 10;
  b.push(x, y, z, ry, lean);
  b.use(pl(c, 0.9, MP.cloth)); blob(b, 0, 0, 0, 0.15, 0.4, 0.1, s, 4, 0.2, 10, 6);
  blob(b, 0, 0.03, 0.09, 0.11, 0.2, 0.05, s + 1, 3, 0.2, 6, 3);
  b.use(black).tube([-0.04, 0.4, 0], [0.04, 0.4, 0], 0.012, 3);
  for (const i of [-1, 1]) b.beam([i * 0.07, 0.36, -0.07], [i * 0.09, 0.05, -0.13], 0.04, 0.015);
  b.pop();
}
/** Handbag or tote. */
export function tote(b: Batch, x: number, y: number, z: number, ry: number, r: Rng) {
  if (PH) { item(b, 'tote', x, y, z, 0.4, ry, r.pick([0xffffff, 0x807060, 0x7080a0])); return; }
  const c = r.pick([0xb8a888, 0x22201e, 0x6a4a34, 0x8a8a80, 0x3a4a6a]);
  b.push(x, y, z, ry);
  b.use(pl(c, 0.9, MP.cloth)); blob(b, 0, 0, 0, 0.16, 0.27, 0.075, r.next() * 9, 5, 0.12, 10, 5);
  for (const i of [-1, 1]) for (let k = 0; k < 4; k++) {
    const p = (n: number): [number, number, number] => { const a = (n / 4) * Math.PI; return [Math.cos(a) * 0.07, 0.23 + Math.sin(a) * 0.1, i * (0.05 - 0.02 * Math.sin(a))]; };
    b.tube(p(k), p(k + 1), 0.007, 3);
  }
  b.pop();
}
export function carrier(b: Batch, x: number, y: number, z: number, s: number, r: Rng, c = r.pick(CARRIERS)) {
  if (PH) { item(b, c === 0xc83a30 || c === 0xd87a90 ? 'bagRed' : 'bag', x, y, z, 0.32 * s, r.next() * 3); return; }
  b.use(pl(c, 0.4, MP.bag));
  blob(b, x, y, z, 0.13 * s, 0.26 * s, 0.11 * s, r.next() * 9, 2.2, 0.75, 8, 4);
  b.tube([x - 0.02 * s, y + 0.22 * s, z], [x - 0.04 * s, y + 0.33 * s, z], 0.012 * s, 3).tube([x + 0.02 * s, y + 0.22 * s, z], [x + 0.04 * s, y + 0.32 * s, z + 0.01], 0.012 * s, 3);
}
/** Bunch of carrier bags hanging from a hook. */
export function hangingBags(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(chrome).tube([x, y + 0.05, z], [x, y - 0.03, z], 0.006, 3);
  if (PH) { item(b, r.next() < 0.5 ? 'carriers' : 'carriersRed', x, y - 0.45, z, 0.45, r.range(-0.6, 0.6)); return; }
  const c = r.pick([0xdcdcd6, 0xdcdcd6, 0xc84050, 0xd8d0a0]);
  b.use(pl(c, 0.4, MP.bag));
  for (let i = 0; i < 3; i++) blob(b, x + (i - 1) * 0.03, y - 0.42 + i * 0.02, z + (i % 2) * 0.03, 0.1, 0.4, 0.04, i + x, 2.5, 0.9, 6, 4);
}
export function umbrella(b: Batch, x: number, y: number, z: number, ry: number, r: Rng) {
  b.push(x, y + 0.025, z, ry);
  b.use(pl(r.pick([0x1c1c22, 0x2a3a5a, 0x6a2a3a]), 0.8, MP.cloth)).tube([-0.14, 0, 0], [0.12, 0, 0], 0.025, 6);
  b.use(black).tube([0.12, 0, 0], [0.18, 0, 0], 0.014, 5);
  b.pop();
}
export function phone(b: Batch, x: number, y: number, z: number, ry: number) {
  b.at(x, y, z, ry, () => b.use(pl(0x18191c, 0.3, MP.gloss)).cube(0, 0, 0, 0.075, 0.009, 0.15, 'y'));
}
export function napkin(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(pl(0xdcdad2, 0.9, MP.cloth)); blob(b, x, y, z, 0.035, 0.03, 0.03, r.next() * 9, 2, 0.4, 5, 3);
}
export function waterBottle(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(pl(r.pick([0x9ab0b8, 0x3a5a7a, 0xb0b0a8, 0x7a9a8a]), 0.3, MP.gloss)).lathe(x, y, z, [[0.035, 0], [0.035, 0.19], [0.025, 0.21]], 8);
  b.use(black).cyl(x, y + 0.21, z, 0.027, 0.03, 8);
}
/** Woven sack of rice or produce. */
export function sack(b: Batch, x: number, y: number, z: number, ry: number, r: Rng, lying = false) {
  if (PH) { if (lying) { if (y === 0) item(b, 'sack', x, 0, z, 0.55, ry); } else item(b, 'sack', x, y, z, 0.5, ry); return; }
  b.push(x, y, z, ry).use(pl(r.pick([0xc8c0aa, 0xb8b0a0, 0xa89878, 0xc0c4c0]), 0.9, MP.cloth));
  if (lying) blob(b, 0, 0, 0, 0.3, 0.18, 0.2, r.next() * 9, 3, 0.1);
  else blob(b, 0, 0, 0, 0.2, 0.5, 0.13, r.next() * 9, 4, 0.2, 10, 6);
  b.pop();
}
/** Stack of translucent storage tubs. */
export function tubs(b: Batch, x: number, y: number, z: number, n: number, r: Rng) {
  if (PH) { item(b, 'tubs', x, y, z, n * 0.25, r.range(-0.2, 0.2)); return; }
  b.push(x, y, z, r.range(-0.15, 0.15));
  for (let i = 0; i < n; i++) {
    b.use(pl(0x9c9e98, 0.45, MP.gloss)).cube(i * 0.01, i * 0.27, 0, 0.46, 0.25, 0.34, 'y');
    b.use(pl(0xc8cac4, 0.4)).cube(i * 0.01, i * 0.27 + 0.25, 0, 0.49, 0.025, 0.37, 'y');
  }
  b.pop();
}
/** Two-wheeled shopping trolley. */
export function shopTrolley(b: Batch, x: number, z: number, ry: number, r: Rng) {
  if (PH) { item(b, 'trolley', x, 0, z, 0.9, ry, r.pick([0xd0a0b0, 0x8080c0, 0x707070])); foot(b, x, z, 0.15, 0.12); return; }
  b.push(x, 0, z, ry, -0.12);
  b.use(pl(r.pick([0x7a1c3a, 0x2a3a6a, 0x3a3a3c, 0x4a6a4a]), 0.9, MP.cloth)); blob(b, 0, 0.12, 0, 0.17, 0.55, 0.13, r.next() * 9, 3.5, 0.05);
  b.use(chrome);
  for (const i of [-1, 1]) b.tube([i * 0.13, 0.08, -0.14], [i * 0.13, 0.95, -0.14], 0.01, 4);
  b.tube([-0.13, 0.95, -0.14], [0.13, 0.95, -0.14], 0.012, 4);
  b.use(black);
  for (const i of [-1, 1]) b.push(i * 0.19, 0.08, -0.1, 0, 0, Math.PI / 2).cyl(0, -0.015, 0, 0.08, 0.03, 8).pop();
  b.pop();
  foot(b, x, z, 0.15, 0.12);
}
function wheel(b: Batch, x: number, z: number) { b.use(black).cube(x, 0, z, 0.04, 0.08, 0.07); }
/** Black three-tier plastic clearing trolley loaded with used crockery. */
export function clearTrolley(b: Batch, x: number, z: number, ry: number, r: Rng) {
  b.push(x, 0, z, ry);
  const body = pl(0x232325, 0.55);
  b.use(body);
  for (const y of [0.15, 0.5, 0.85]) { b.cube(0, y, 0, 0.84, 0.03, 0.52); b.box(-0.42, y + 0.03, -0.26, 0.42, y + 0.09, 0.26, 'yY'); }
  for (const i of [-1, 1]) for (const j of [-1, 1]) { b.use(body).cube(i * 0.39, 0.08, j * 0.23, 0.05, 0.8, 0.05); wheel(b, i * 0.36, j * 0.21); }
  b.use(body).cube(-0.47, 0.86, 0, 0.1, 0.04, 0.4);
  b.use(pl(0x5a5e62, 0.5, MP.crate)).cube(-0.15, 0.18, 0, 0.44, 0.22, 0.4, 'y');
  b.use(pl(0x2c5aa8, 0.5)).cyl(0.24, 0.18, 0, 0.12, 0.26, 8, 0.14);
  for (let i = 0; i < 5; i++) b.use(pl(i % 2 ? 0x2f6a48 : 0x8a2c24, 0.45, MP.gloss)).at(0.1, 0.53 + i * 0.022, 0, r.range(-0.1, 0.1), () => b.cube(0, 0, 0, 0.4, 0.018, 0.3, 'y'));
  for (let i = 0; i < 6; i++) {
    const px = -0.25 + (i % 3) * 0.25 + r.range(-0.03, 0.03), pz = i < 3 ? -0.11 : 0.11, n = 1 + Math.floor(r.next() * 4);
    b.use(pl(r.pick([0xd8d8d0, 0xd8d8d0, 0x7aa890, 0xc88060]), 0.3, MP.gloss)).lathe(px, 0.88, pz, [[0.05, 0], [0.09, 0.05 + n * 0.025], [0.07, 0.04 + n * 0.025], [0, 0.02 + n * 0.02]], 8);
  }
  b.use(pl(0x8a7a60, 0.9, MP.cloth)).cube(0.405, 0.62, 0.05, 0.012, 0.24, 0.2);
  b.pop();
  foot(b, x, z, 0.38, 0.23, 0.5, 0.55);
}
/** Drinks trolley stacked with cans. */
export function drinksCart(b: Batch, x: number, z: number, ry: number, r: Rng) {
  b.push(x, 0, z, ry);
  b.use(black);
  for (const y of [0.12, 0.5, 0.88]) b.cube(0, y, 0, 0.7, 0.03, 0.42);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { b.use(black).cube(i * 0.34, 0.08, j * 0.2, 0.025, 0.9, 0.025); wheel(b, i * 0.3, j * 0.17); }
  const C = [0xa82a22, 0x2a7a44, 0xd8a020, 0x2a5aa8, 0xc8c8c0, 0x5a3418];
  for (const y of [0.15, 0.53, 0.91]) {
    let c = r.pick(C);
    for (let i = 0; i < 8; i++) { if (i % 3 === 0) c = r.pick(C); for (const j of [-1, 1]) b.use(pl(c, 0.35, MP.gloss)).lathe(-0.28 + i * 0.08, y, j * 0.08, [[0.032, 0], [0.032, 0.12], [0, 0.12]], PH ? 8 : 6); }
  }
  b.pop();
  foot(b, x, z, 0.33, 0.2, 0.5, 0.55);
}
/** Moulded plastic stool. */
export function plasticStool(b: Batch, x: number, z: number, c: number, ry: number, h = 0.45) {
  b.push(x, 0, z, ry).use(pl(c, 0.42, MP.gloss));
  b.lathe(0, h - 0.04, 0, [[0.15, 0], [0.15, 0.03], [0.14, 0.04], [0, 0.04]], 10);
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78, cx = Math.cos(a), cz = Math.sin(a); b.beam([cx * 0.12, h - 0.03, cz * 0.12], [cx * 0.18, 0, cz * 0.18], 0.05, 0.025); }
  b.pop();
  foot(b, x, z, 0.1, 0.1, 0.35, 0.4);
}
export function extinguisher(b: Batch, x: number, y: number, z: number) {
  b.use(pl(0xa81c16, 0.4, MP.gloss)).lathe(x, y, z, [[0, 0], [0.07, 0], [0.07, 0.4], [0.03, 0.46]], 8, true);
  b.use(black).cube(x, y + 0.46, z, 0.1, 0.05, 0.03).tube([x + 0.04, y + 0.47, z], [x + 0.09, y + 0.15, z + 0.02], 0.01, 3);
  b.use(pl(0xd8d8d0, 0.6)).lathe(x, y + 0.15, z, [[0.072, 0], [0.072, 0.12]], 8);
}
/** Electrical box with conduit running up. */
export function switchBox(b: Batch, x: number, y: number, z: number, w: number, h: number, up: number) {
  b.use(pl(0x8e908c, 0.55)).cube(x, y, z + 0.06, w, h, 0.12);
  b.use(pl(0x6e706c, 0.55)).cube(x, y + 0.03, z + 0.122, w - 0.06, h - 0.06, 0.006);
  b.use(pl(0xc8a020, 0.6)).cube(x, y + h * 0.6, z + 0.128, 0.07, 0.06, 0.004);
  b.use(pl(0x9a9a96, 0.5));
  for (const o of w < 0.3 ? [0] : [-0.25, 0.25]) b.tube([x + o * w, y + h, z + 0.03], [x + o * w, up, z + 0.03], 0.014, 4);
}
/** Louvred vent on a wall facing +z. */
export function vent(b: Batch, x: number, y: number, z: number, w: number, h: number) {
  b.use(pl(0x8a8884, 0.6)).cube(x, y, z + 0.015, w, h, 0.03);
  b.use({ c: 0x55585a, r: 0.6, p: 9 }).quad([x - w / 2 + 0.03, y + 0.03, z + 0.033], [x + w / 2 - 0.03, y + 0.03, z + 0.033], [x + w / 2 - 0.03, y + h - 0.03, z + 0.033], [x - w / 2 + 0.03, y + h - 0.03, z + 0.033]);
}
/** Paper notice stuck on slightly askew. */
export function notice(g: Batch, x: number, y: number, z: number, w: number, h: number, rect: Rect, tilt: number) {
  g.push(x, y, z, 0, 0, tilt).use({ c: 0xc0c0c0, r: 0.6, e: 0.1, p: 0 }).quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], rect).pop();
}
/** Cloth hung over an edge. */
export function rag(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(pl(r.pick([0xb8b0a0, 0x8a9aa8, 0xb88a7a, 0xc8c0a0]), 0.9, MP.cloth));
  b.cube(x, y, z - 0.05, 0.2, 0.008, 0.12, 'y');
  b.push(x, y, z + 0.012, 0, -0.05, r.range(-0.08, 0.08)).cube(0, -0.22, 0, 0.2, 0.22, 0.01).pop();
}
export function mop(b: Batch, x: number, z: number) {
  b.use(pl(0xc8a020, 0.5)).cube(x, 0.06, z, 0.4, 0.3, 0.3, 'y');
  b.use(black); for (const i of [-1, 1]) b.cube(x + i * 0.15, 0, z, 0.05, 0.06, 0.24);
  b.use(pl(0x8a8a84, 0.5)).tube([x, 0.3, z], [x + 0.1, 1.4, z - 0.15], 0.012, 4);
  foot(b, x, z, 0.18, 0.13);
}
export { cable };
