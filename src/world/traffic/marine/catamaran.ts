/** Low electric river catamaran of the kind that serves the bay jetties. Bow toward -Z. */
import * as THREE from 'three';
import { Rng } from '../../../core/rng';
import { UV } from './atlas';
import { Builder, Rig, Role } from './mesh';
import { person } from './people';

type V3 = [number, number, number];
const L = 6.6, W = 1.95, DECK = 0.62, TOP = 2.36;
/** Canopy extent; mirrored by the light rig in material.ts. */
export const CAT0 = -4.2, CAT1 = 4.2;

const cache = new Map<number, THREE.BufferGeometry>();
export function catamaranGeometry(lod: 0 | 1 | 2): THREE.BufferGeometry {
  let g = cache.get(lod);
  if (!g) cache.set(lod, (g = generate(lod)));
  return g;
}

function generate(lod: number): THREE.BufferGeometry {
  const b = new Builder(); b.tex = UV.white; b.rig = Rig.Catamaran;
  const r = new Rng(282), hi = lod === 0, lo = lod === 2;
  const RED = 0x8e2a26, WHITE = 0xcfcfca;

  // Twin hulls.
  const zs = lo ? [-L, -L + 1.4, L] : [-L, -L + 0.4, -L + 0.9, -L + 1.6, L - 0.3, L];
  const taper = (z: number) => Math.max(0, 1 - (z + L) / 1.6);
  const hw = (z: number) => 0.7 - 0.4 * taper(z) ** 1.6;
  for (const s of [-1, 1]) {
    const cx = s * (W - 0.7);
    // One continuous raked section per hull.
    const pt = (z: number, y: number, f: number): V3 => { const d = (DECK - y) / (DECK + 0.3); return [cx + f * hw(z) * (1 - 0.2 * d), y, z + taper(z) * d * 0.9]; };
    for (const [y0, y1, c] of [[-0.3, 0.05, 0x2a2a2c], [0.05, DECK, RED]] as [number, number, number][]) {
      b.m(c, 0.45);
      for (const f of [1, -1]) { const q = f > 0 ? [...zs].reverse() : zs; b.grid([y0, y1].map((y) => q.map((z) => pt(z, y, f)))); }
      b.quad(pt(L, y0, -1), pt(L, y0, 1), pt(L, y1, 1), pt(L, y1, -1));
      b.quad(pt(-L, y0, 1), pt(-L, y0, -1), pt(-L, y1, -1), pt(-L, y1, 1));
    }
  }
  // Bridging deck following the hull outline.
  const edge = (z: number) => W - 0.7 + hw(z);
  b.m(RED, 0.45); b.box(-W + 0.02, DECK - 0.35, -L + 1.2, W - 0.02, DECK - 0.01, L - 0.1, lo ? 1 : 2);
  b.m(0x6a6a68, 0.85); b.grid([...zs].reverse().map((z) => [[-edge(z), DECK, z], [edge(z), DECK, z]] as V3[]));
  if (!lo) { b.m(0x1a1a1a, 0.85); for (const s of [-1, 1]) b.torus([s * (W - 0.7), DECK - 0.2, -L - 0.02], 0.17, 0.07, 'z', hi ? 10 : 6, 3); }
  if (!lo) {
    b.m(0x222222, 0.7);
    for (const s of [-1, 1]) b.box(s * W, DECK - 0.1, -L + 1.3, s * (W + 0.06), DECK - 0.02, L - 0.1, 0);
  }

  // Canopy.
  b.m(WHITE, 0.6, { uv: UV.roof });
  const arc = (z: number) => [-1, -0.5, 0, 0.5, 1].map((k) => [k * 1.8, TOP + 0.14 - 0.1 * k * k, z] as V3);
  b.grid([arc(CAT1), arc(CAT0)]);
  b.m(RED, 0.5); b.box(-1.8, TOP - 0.06, CAT0, 1.8, TOP + 0.04, CAT1, 3);
  b.fan(arc(CAT1)); b.fan(arc(CAT0).reverse());
  b.m(0xb8b8b4, 0.7, { cover: 0.6 }); b.quad([-1.8, TOP - 0.06, CAT0], [1.8, TOP - 0.06, CAT0], [1.8, TOP - 0.06, CAT1], [-1.8, TOP - 0.06, CAT1]);

  if (lo) {
    b.m(0x5a5854, 0.6, { role: Role.Cabin, glow: 1 }); b.box(-1.7, DECK, CAT0, 1.7, TOP - 0.06, CAT1, 3);
    return b.build();
  }
  b.m(0xffe2b8, 0.5, { role: Role.Lamp, glow: 2.2 });
  for (let i = 0; i < 4; i++) b.cbox(0, TOP - 0.09, CAT0 + 1.05 + i * 2.1, 0.2, 0.05, 0.5, 2);
  b.m(0xffffff, 0.5, { role: Role.Led, glow: hi ? 0.8 : 1.0 });
  for (const s of [-1, 1]) b.box(s * 1.8, TOP - 0.06, CAT0 + 0.1, s * 1.815, TOP - (hi ? 0.02 : 0), CAT1 - 0.1, 7);

  if (!hi) {
    b.m(0x5a5854, 0.6, { role: Role.Backlit, glow: 0.9, cover: 0.5 });
    for (const s of [-1, 1]) b.quad([s * 1.66, DECK + 0.3, -s * 4.1], [s * 1.66, DECK + 0.3, s * 4.1], [s * 1.66, TOP - 0.08, s * 4.1], [s * 1.66, TOP - 0.08, -s * 4.1]);
  }
  // Posts and rails.
  b.m(WHITE, 0.45, { cover: 0.3 });
  for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) b.cbox(s * 1.7, (DECK + TOP) / 2, CAT0 + 0.1 + (i * (CAT1 - CAT0 - 0.2)) / 4, 0.07, TOP - DECK - 0.1, 0.07, 3);
  const z0 = -L + 1.4, z1 = L - 0.2, x = W - 0.08, ry = DECK + 0.95;
  for (const s of [-1, 1]) {
    b.box(s * x - 0.03, ry, z0, s * x + 0.03, ry + 0.05, z1, 4);
    b.box(s * x - 0.02, ry - 0.45, z0, s * x + 0.02, ry - 0.42, z1, 4);
    for (let z = z0; z <= z1; z += hi ? 0.45 : 1.2) b.cbox(s * x, DECK + 0.48, z, 0.035, 0.96, 0.035, 3);
    if (hi) for (let z = z0; z < z1 - 0.9; z += 0.9) { b.tube([s * x, DECK + 0.1, z], [s * x, ry - 0.45, z + 0.9], 0.015, 0.015, 3); }
    // Registration board.
    b.m(0xd8d8d8, 0.5, { uv: UV.plate });
    const X = s * (x + 0.04), a = s > 0 ? 1 : -1;
    b.quad([X, DECK + 0.5, -3 + a * 0.8], [X, DECK + 0.5, -3 - a * 0.8], [X, DECK + 0.9, -3 - a * 0.8], [X, DECK + 0.9, -3 + a * 0.8]);
    b.m(0x1e1a16, 0.5, { role: Role.Reg, uv: UV.reg });
    const Y = X + s * 0.01; b.quad([Y, DECK + 0.52, -3 + a * 0.72], [Y, DECK + 0.52, -3 - a * 0.72], [Y, DECK + 0.88, -3 - a * 0.72], [Y, DECK + 0.88, -3 + a * 0.72]);
    b.m(WHITE, 0.45, { cover: 0.3 });
  }
  for (const z of [z0, z1]) { b.box(-x, ry, z - 0.03, x, ry + 0.05, z + 0.03, 8); b.box(-x, ry - 0.45, z - 0.02, x, ry - 0.42, z + 0.02, 8); }

  // Wheelhouse forward to port.
  b.m(0x9a9a96, 0.5, { cover: 0.4 });
  b.box(-1.5, DECK, -4.6, -0.4, DECK + 1.0, -3.3);
  b.m(WHITE, 0.5, { cover: 0.4 });
  for (const px of [-1.48, -0.42]) for (const pz of [-4.58, -3.32]) b.cbox(px, DECK + 1.35, pz, 0.05, 0.75, 0.05, 3);
  b.box(-1.55, DECK + 1.7, -4.65, -0.35, DECK + 1.76, -4.15, 0);
  b.m(0x1c2226, 0.25, { role: Role.Glass, glow: 0.5 }); b.box(-1.47, DECK + 1.0, -4.59, -0.43, DECK + 1.7, -4.57, 11); b.box(-1.49, DECK + 1.0, -4.57, -1.47, DECK + 1.68, -3.6, 7); b.box(-0.43, DECK + 1.0, -4.57, -0.41, DECK + 1.68, -3.6, 7);
  b.cover = 0.6;
  person(b, -0.95, DECK + 0.1, -3.75, 0, r, hi ? 0 : 1, true, 0.55);
  b.m(0x333333, 0.6); b.cbox(-0.95, DECK + 0.55, -3.75, 0.4, 0.1, 0.4, 0);

  // Benches.
  for (let i = 0; i < 6; i++) {
    const z = -2.6 + i * 1.15;
    for (const s of [-1, 1]) {
      b.m(0x7d2a26, 0.6);
      b.box(s * 0.4, DECK + 0.4, z - 0.2, s * 1.55, DECK + 0.46, z + 0.2, hi ? 0 : 1);
      b.box(s * 0.4, DECK + 0.6, z + 0.2, s * 1.55, DECK + 0.88, z + 0.24, hi ? 0 : 11);
      if (hi) { b.m(0x888888, 0.5); b.box(s * 0.95, DECK, z - 0.1, s * 1.0, DECK + 0.4, z + 0.1, 3); }
      for (const px of [0.7, 1.25]) {
        if (r.next() > (hi ? 0.4 : 0.28)) continue;
        b.occ = 0.1 + r.next() * 0.85; person(b, s * px, DECK, z, r.range(-0.2, 0.2), r, hi ? 2 : 1); b.occ = 0;
      }
    }
  }
  b.cover = 0;
  for (const s of [-1, 1]) {
    b.torus([s * (x + 0.08), DECK + 0.6, 2.5], 0.25, 0.06, 'x', hi ? 12 : 8, hi ? 4 : 3, (k) => b.m(k % 3 === 0 ? 0xd8d8d8 : 0xd0602a, 0.55));
    for (const z of [-3.5, -1, 1.2, 4.5]) { b.m(0x1a1a1a, 0.85); b.torus([s * (W + 0.07), 0.36, z], 0.15, 0.065, 'x', hi ? 10 : 6, 3); }
  }
  b.m(0xff2a18, 0.4, { role: Role.Nav, glow: 2 }); b.cbox(-1.83, TOP, CAT0 + 0.2, 0.05, 0.07, 0.1, 3);
  b.m(0x30e070, 0.4, { role: Role.Nav, glow: 1.5 }); b.cbox(1.83, TOP, CAT0 + 0.2, 0.05, 0.07, 0.1, 3);
  return b.build();
}
