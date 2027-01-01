/** The Tua Pek Kong shrine at the far end of the narrow aisle. */
import type { Batch, Surf } from '../../kit/batch';
import { pl } from './clutter';
import { bowl, lantern, panel, steel } from './fittings';
import { Rng, SHRINE } from './layout';
import { MP, ZONE } from './shade';
import type { Decals } from './signs';
import { blob } from './soft';

const red: Surf = { c: 0x9a1e18, r: 0.55 }, gold: Surf = { c: 0xc09a40, r: 0.4, m: 0.7 }, lacquer: Surf = { c: 0x4a1c12, r: 0.4, p: 7 };
const lit = (c: number, e: number): Surf => ({ c, e, p: 0 });

/** Seated robed figure. */
function figure(b: Batch, x: number, y: number, z: number, s: number, robe: Surf, beard: boolean) {
  b.push(x, y, z, 0, 0, 0, s);
  b.use(lacquer).cube(0, 0, -0.04, 0.26, 0.12, 0.18).cube(0, 0.12, -0.11, 0.24, 0.26, 0.03);
  b.use(robe); blob(b, 0, 0.02, 0.03, 0.12, 0.16, 0.1, 1, 3, 0.2, 8, 3); blob(b, 0, 0.14, -0.02, 0.09, 0.2, 0.065, 2, 2.5, 0.3, 8, 4);
  for (const i of [-1, 1]) b.tube([i * 0.09, 0.29, -0.02], [i * 0.07, 0.18, 0.07], 0.03, 6);
  b.use(pl(0xd8b090, 0.5)).ball(0, 0.38, -0.01, 0.045, 1.15, 8);
  b.use(gold).cyl(0, 0.41, -0.01, 0.045, 0.05, 8, 0.035);
  if (beard) b.use(pl(0xd8d8d0, 0.8)).lathe(0, 0.27, 0.035, [[0.005, 0], [0.03, 0.09]], 6);
  b.pop();
}
function oranges(b: Batch, x: number, y: number, z: number) {
  b.use(pl(0xd8d6cc, 0.3, MP.gloss)).lathe(x, y, z, [[0.06, 0], [0.11, 0.02], [0, 0.012]], 10);
  b.use(pl(0xd07a20, 0.45, MP.food));
  for (let i = 0; i < 4; i++) b.ball(x + Math.cos(i * 1.57) * 0.045, y + 0.05, z + Math.sin(i * 1.57) * 0.045, 0.038, 1, 7);
  b.ball(x, y + 0.1, z, 0.038, 1, 7);
}
function censer(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(gold).lathe(x, y, z, [[0.06, 0], [0.05, 0.03], [0.11, 0.08], [0.12, 0.14], [0.1, 0.16], [0, 0.15]], 12, true);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = 0.02 + (i % 3) * 0.025, tx = x + Math.cos(a) * d * 2, tz = z + Math.sin(a) * d * 2, ty = y + 0.36 + r.next() * 0.08;
    b.use(pl(0x8a2a20)).tube([x + Math.cos(a) * d, y + 0.15, z + Math.sin(a) * d], [tx, ty, tz], 0.004, 3);
    b.use(lit(0xff5020, 4)).cube(tx, ty, tz, 0.01, 0.012, 0.01);
  }
}
function flowers(b: Batch, x: number, y: number, z: number, r: Rng) {
  b.use(pl(0xc8c8d0, 0.3, MP.gloss)).lathe(x, y, z, [[0.04, 0], [0.06, 0.08], [0.03, 0.18], [0.04, 0.2]], 8, true);
  for (let i = 0; i < 7; i++) b.use(pl(r.pick([0xc8a030, 0xb83030, 0xd8d0c0, 0x4a6a30]), 0.7)).ball(x + r.range(-0.07, 0.07), y + 0.26 + r.next() * 0.1, z + r.range(-0.06, 0.06), 0.035, 1, 5);
}

export function shrine(b: Batch, g: Batch, dec: Decals) {
  const r = new Rng(8), sx = (SHRINE.x0 + SHRINE.x1) / 2 + 0.35, sz = SHRINE.z1 - 0.75;
  // Local frame: +z faces the aisle.
  b.push(sx, 0, sz, Math.PI); g.push(sx, 0, sz, Math.PI);
  const W = 2.0, D = 1.3;
  // Cabinet.
  b.use(steel).cube(0, 0, 0, W, 0.85, D, 'y');
  b.use(pl(0x8c8c8a, 0.45)).cube(-0.48, 0.1, D / 2, 0.9, 0.65, 0.01).cube(0.48, 0.1, D / 2, 0.9, 0.65, 0.01);
  b.use(red).cube(0, 0.3, D / 2 + 0.01, 1.0, 0.55, 0.01);
  b.use(gold).cube(0, 0.3, D / 2 + 0.016, 1.0, 0.05, 0.005);
  b.use(lacquer).cube(0, 0.85, 0, W, 0.01, D, 'y');
  b.light = [0.2, 1, 1.3, ZONE.lit];
  // Altar house.
  b.use(red).cube(0, 0.85, -D / 2 + 0.03, W, 1.25, 0.06);
  for (const i of [-1, 1]) b.use(red).cube(i * (W / 2 - 0.03), 0.85, -0.25, 0.06, 1.25, 0.8).cube(i * (W / 2 - 0.04), 0.85, D / 2 - 0.05, 0.07, 1.25, 0.07);
  g.light = [0.2, 1, 1.3, ZONE.lit];
  panel(g, -0.9, 1.05, 0.9, 2.0, -D / 2 + 0.07, dec.shrine, 0.9);
  b.use(lacquer).cube(0, 0.85, -0.38, 1.8, 0.22, 0.4, 'y');
  b.use(gold).cube(0, 1.05, -0.18, 1.8, 0.03, 0.01);
  figure(b, 0, 1.07, -0.4, 1.05, gold, true);
  figure(b, -0.45, 1.07, -0.4, 0.9, pl(0xa83a24, 0.5), false);
  figure(b, 0.45, 1.07, -0.4, 0.9, pl(0x3a6a50, 0.5), true);
  figure(b, -0.75, 1.07, -0.38, 0.65, gold, false);
  figure(b, 0.75, 1.07, -0.38, 0.65, gold, false);
  // Electric lotus lamps.
  for (const i of [-1, 1]) {
    b.use(gold).cyl(i * 0.82, 0.85, -0.05, 0.05, 0.2, 8);
    b.use(lit(0xff4020, 3)).lathe(i * 0.82, 1.05, -0.05, [[0.03, 0], [0.07, 0.08], [0, 0.16]], 8);
    b.use(red).cyl(i * 0.3, 0.85, 0.0, 0.025, 0.22, 6);
    b.use(lit(0xffb040, 5)).ball(i * 0.3, 1.1, 0.0, 0.018, 1.5, 5);
  }
  censer(b, 0, 0.85, 0.15, r);
  oranges(b, -0.5, 0.85, 0.3); oranges(b, 0.5, 0.85, 0.3); oranges(b, -0.25, 0.85, 0.45);
  flowers(b, -0.6, 0.85, -0.02, r); flowers(b, 0.6, 0.85, -0.02, r);
  for (let i = 0; i < 5; i++) bowl(b, -0.16 + i * 0.08, 0.85, 0.36, 0.03, 0xdcdcd2);
  for (let i = 0; i < 3; i++) b.at(0.2 + i * 0.1, 0.85, 0.52, i * 0.3, () => b.use(pl(i % 2 ? 0xc8a040 : 0xa83a2a, 0.8)).cube(0, 0, 0, 0.12, 0.06 + i * 0.02, 0.1, 'y'));
  b.use(lit(0xffc080, 4)).cube(0, 2.02, 0.1, 1.6, 0.03, 0.05);
  b.light = g.light = null;
  // Canopy with a scalloped valance.
  b.use(pl(0xc8c4c0, 0.7)).cube(0, 2.2, 0.15, W + 0.4, 0.06, D + 0.6);
  b.use(red).cube(0, 2.1, 0.15, W + 0.3, 0.1, D + 0.5);
  const fz = 0.15 + (D + 0.5) / 2, hw = (W + 0.3) / 2;
  panel(g, -hw, 1.82, hw, 2.2, fz + 0.01, dec.valance, 0.5);
  b.use(red).cube(0, 1.82, fz - 0.01, hw * 2, 0.3, 0.02);
  for (let i = 0; i < 8; i++) {
    const x = -hw + (i + 0.5) * ((hw * 2) / 8), w = hw / 8;
    b.use(red).extrude([[x - w, 1.83], [x + w, 1.83], [x + w * 0.6, 1.76], [x, 1.74], [x - w * 0.6, 1.76]], fz - 0.02, fz);
    b.use(gold).cube(x, 1.66, fz, 0.025, 0.09, 0.025);
  }
  for (const i of [-1, 1]) {
    b.use(red).cube(i * hw, 1.9, 0.15, 0.02, 0.22, D + 0.5);
    b.use(gold).cube(i * (hw + 0.012), 1.9, 0.15, 0.005, 0.04, D + 0.5);
    lantern(b, i * (hw + 0.05), 1.72, fz, 0.42, 1.95);
  }
  // Smaller shrine alongside.
  const ox = 1.42;
  b.use(red).cube(ox, 0, -0.2, 0.55, 0.7, 0.5, 'y').cube(ox, 0.7, -0.42, 0.55, 0.55, 0.06).cube(ox, 1.25, -0.2, 0.68, 0.08, 0.62);
  for (const i of [-1, 1]) b.use(red).cube(ox + i * 0.25, 0.7, -0.25, 0.04, 0.55, 0.4);
  b.use(gold).cube(ox, 1.2, 0.11, 0.68, 0.06, 0.01);
  figure(b, ox, 0.7, -0.3, 0.7, gold, true);
  b.use(gold).cyl(ox, 0.7, -0.05, 0.06, 0.08, 8);
  b.pop(); g.pop();
}
