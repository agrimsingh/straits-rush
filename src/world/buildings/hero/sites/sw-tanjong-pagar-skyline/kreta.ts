// 333 Kreta Ayer Road: a long slab and a taller block of open common corridors, teal lift shafts and ochre roof blocks.
import { Rng, simplify } from '../../../core/geom';
import type { Building, Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { KRETA } from './kreta-regions';
import { boxFrames, part, podium, ringOf } from './kit';
import type { Kit } from './kit';
import type { Region } from './regions';

const FH = 2.8, BAY = 7.2, DEP = 1.8, STRIP = BAY * 4, BASE = 11;
const COOL: Hex = '#e8eef6';
/** Gain on the corridor light. */
const GAIN = 1;

const wall = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, wear: 0.3, rough: 0.88, detail: 0.5, glow: 0.012, glowColor: '#d4dcea', ...o });
const WHITE = wall('#b8babd'), WHITE2 = wall('#a8aaad'), REVEAL = wall('#9a9c9f', { ao: 0.8 });
const TEAL = wall('#2f807e', { glow: 0.035 }), OCHRE = wall('#c09c70', { glow: 0.02 }), OCHRE2 = wall('#ae8c64', { glow: 0.02 });
const ROOF: HeroSurface = { mat: 'roof', tint: '#7a7874', wear: 0.35 };
const DARK: HeroSurface = { mat: 'paint', tint: '#3a3c40', rough: 0.8, wear: 0 };
const JOINT = wall('#55585c');
const RAIL: HeroSurface = { mat: 'paint', tint: '#9a9ea4', rough: 0.6, wear: 0.2, glow: 0.015, glowColor: '#d4dcea' };
const TUBE: HeroSurface = { mat: 'emissive', tint: '#e8e8e8', glow: 0.7, glowColor: COOL, wear: 0 };
const INNER: HeroSurface = wall('#a8aaac', { glow: 0.04, glowColor: COOL });
const WALLS: Region[] = [KRETA.wallA, KRETA.wallB, KRETA.wallC];

const home = (r: Rng, share = 0.4): HeroWindow => ({
  room: 'home', lit: r.chance(share) ? r.pick([0.4, 0.55, 0.7]) : 0, kelvin: r.pick([3000, 3600, 4500, 5500]),
  blind: r.chance(0.3) ? 0.35 : 0, depth: 4, seed: r.int(1, 60), tint: '#5c626a', reflect: 0.4,
});

/** Lay a repeating strip of corridor texture along a frame. */
function strip(len: number, off: number, fn: (s0: number, s1: number, x0: number, x1: number, i: number) => void) {
  let s = 0, i = off;
  while (s < len - 0.01) { const w = Math.min(STRIP, len - s); fn(s, s + w, 0, w, i++); s += w; }
}

/** Open common corridors: solid parapets with joints, lit walkways behind. */
function corridors(k: Kit, f: HeroFrame, y0: number, n: number, r: Rng, gap = 0) {
  const L = f.len;
  for (let j = 0; j < n; j++) {
    const y = y0 + j * FH, c = y + FH - 0.2, off = r.int(0, 2);
    if (k.far) { strip(L, off, (a, b, x0, x1, i) => k.tr(i % 2 ? KRETA.flatA : KRETA.flatB, f, a, y, b, y + FH, 0, { x0, x1, y0: 0, y1: FH, k: GAIN })); continue; }
    const gain = GAIN * r.pick([0.85, 0.95, 1, 1.1]);
    strip(L, off, (a, b, x0, x1, i) => {
      k.tr(WALLS[i % 3], f, a, y, b, c, -DEP, { x0, x1, y0: 0, y1: FH - 0.2, k: gain });
      k.tflat(KRETA.soff, f, a, b, -DEP, -0.2, c, true, x0, x1, gain);
    });
    // slab edge and parapet, with a railed gap at the end of each floor on the long slab
    const E = L - gap;
    k.use(WHITE); k.rect(f, 0, y - 0.2, E, y + 1.15);
    k.use(INNER); k.box(f, 0, y, -0.2, E, y + 1.15, 0, 2);
    k.use(WHITE2); k.flat(f, 0, E, -0.2, 0, y + 1.15); k.flat(f, 0, L, -0.2, 0, y - 0.2, true);
    if (gap) {
      k.use(WHITE); k.rect(f, E, y - 0.2, L, y + 0.1); k.side(f, E, -0.2, 0, y, y + 1.15, 1);
      k.use(WHITE2); k.flat(f, E, L, -DEP, 0, y + 0.1);
      k.use(RAIL); k.box(f, E, y + 1.05, -0.12, L, y + 1.13, -0.05, 49);
      if (k.near) for (let s = E + 0.2; s < L; s += 0.25) k.rect(f, s, y + 0.1, s + 0.05, y + 1.05, -0.08);
      else k.rect(f, E, y + 0.55, L, y + 0.62, -0.08);
    }
    if (k.near) {
      k.use(JOINT);
      for (let s = 3.6; s < E - 0.5; s += 3.6) k.rect(f, s - 0.05, y + 0.3, s + 0.05, y + 1.15, 0.015);
    }
    k.use(TUBE);
    for (let s = BAY / 2; s < L - 0.6; s += BAY) if (!r.chance(0.1)) k.flat(f, s - 0.6, s + 0.6, -DEP / 2 - 0.08, -DEP / 2 + 0.08, c - 0.04, true);
  }
  const top = y0 + n * FH;
  k.use(WHITE); k.rect(f, 0, top - 0.2, L, top);
  if (!k.far) { k.use(INNER); k.side(f, 0.01, -DEP, 0, y0, top, 1); k.side(f, L - 0.01, -DEP, 0, y0, top, -1); }
}

/** Rear face: paired windows over teal spandrels. */
function rear(k: Kit, f: HeroFrame, y0: number, n: number, r: Rng) {
  const top = y0 + n * FH;
  if (k.lod) { k.pane(f, 0, y0, f.len, top, 0, { room: 'home', lit: 0.7, cell: [3.6, FH], litShare: 0.25, kelvin: 4200, tint: '#5c626a', frame: [0.45, 0.5], frameColor: '#b8babd' }); return; }
  const m = Math.max(1, Math.round(f.len / 3.6)), w = f.len / m;
  for (let j = 0; j < n; j++) {
    const y = y0 + j * FH;
    for (let i = 0; i < m; i++) {
      const s = i * w, a = s + 0.9, b = s + w - 0.9;
      k.use(WHITE); k.rect(f, s, y, a, y + FH); k.rect(f, b, y, s + w, y + FH); k.rect(f, a, y + 2.4, b, y + FH);
      k.use(i % 3 === 1 ? TEAL : WHITE2); k.rect(f, a, y, b, y + 1.05);
      k.use(REVEAL); k.m.reveal(f, a, k.g + y + 1.05, b, k.g + y + 2.4, -0.18, 0);
      k.pane(f, a, y + 1.05, b, y + 2.4, -0.18, { ...home(r), bars: [3, 1], frameColor: '#8e9294' });
    }
  }
}

/** Square window in a projecting teal surround. */
function framed(k: Kit, f: HeroFrame, x: number, y: number, w: HeroWindow) {
  const a = x - 0.6, b = x + 0.6, lo = y + 1.1, hi = y + 2.3, t = 0.18;
  k.pane(f, a, lo, b, hi, 0.03, { ...w, bars: [2, 1], frameColor: '#7e8284' });
  k.use(TEAL);
  if (k.lod) { k.rect(f, a - t, lo - t, b + t, lo, 0.05); k.rect(f, a - t, hi, b + t, hi + t, 0.05); k.rect(f, a - t, lo, a, hi, 0.05); k.rect(f, b, lo, b + t, hi, 0.05); return; }
  k.box(f, a - t, lo - t, 0, b + t, lo, 0.3, 61); k.box(f, a - t, hi, 0, b + t, hi + t, 0.3, 61);
  k.box(f, a - t, lo, 0, a, hi, 0.3, 13); k.box(f, b, lo, 0, b + t, hi, 0.3, 13);
}

/** End wall with a recessed, lit slot behind teal parapets. */
function slotEnd(k: Kit, f: HeroFrame, y0: number, n: number, s: number, r: Rng) {
  const top = y0 + n * FH, a = s - 0.8, b = s + 0.8, d = -1.4;
  k.use(WHITE); k.rect(f, 0, y0 - 0.2, a, top); k.rect(f, b, y0 - 0.2, f.len, top);
  if (k.far) { k.use(TEAL); k.rect(f, a, y0, b, top); return; }
  k.use(INNER); k.side(f, a, d, 0, y0, top, 1); k.side(f, b, d, 0, y0, top, -1);
  for (let j = 0; j < n; j++) {
    const y = y0 + j * FH;
    k.tfit(KRETA.slot, f, a, y, b, y + FH, d, GAIN * 0.8);
    k.use(TEAL); k.box(f, a, y - 0.2, -0.15, b, y + 1.3, 0.12, 51);
    k.use(INNER); k.flat(f, a, b, d, 0, y + FH - 0.2, true);
    framed(k, f, b + 1.7, y, home(r, 0.5));
  }
}

/** Shop floor and two railed galleries under the slab. */
function base(k: Kit, F: HeroFrame[], r: Rng) {
  const [f] = F, L = f.len, G = -2.4, lv = [4, 7.5, BASE];
  k.use(WHITE); for (const q of F.slice(1)) k.rect(q, 0, 0, q.len, BASE);
  k.cap(ringOf(F), BASE - 0.2);
  if (k.far) { k.pane(f, 0, 0, L, BASE, 0, { room: 'shop', lit: 0.6, cell: [6, 3.7], litShare: 0.6, kelvin: 5000, frame: [0.15, 0.35], frameColor: '#c8ccd0' }); return; }
  const n = Math.round(L / 6.4), w = L / n;
  k.use(INNER); k.side(f, 0.01, G, 0, 0, BASE, 1); k.side(f, L - 0.01, G, 0, 0, BASE, -1);
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w, mid = a + w / 2, on = r.chance(0.8);
    k.pane(f, a + 0.3, 0, b - 0.3, 3.1, G, { room: r.pick(['shop', 'kopitiam', 'cafe', 'shop'] as const), lit: on ? 0.55 : 0.08, kelvin: r.pick([3600, 4500, 5200]), seed: 300 + i, depth: 6, tint: '#5c5e60' });
    k.use(WHITE); k.rect(f, a, 0, a + 0.3, 3.1, G); k.rect(f, b - 0.3, 0, b, 3.1, G); k.box(f, a, 0, -0.45, a + 0.45, 3.6, 0, 15);
    k.use({ mat: 'panel', tint: r.pick(['#d8d4c8', '#a84840', '#3e5e84', '#c8b070']), glow: on ? 0.12 : 0.02, glowColor: '#ffffff', rough: 0.6 });
    k.rect(f, a + 0.5, 3.15, b - 0.5, 3.6, G + 0.05);
    if (r.chance(0.55)) {
      k.use({ mat: 'fabric', tint: r.pick(['#a04a44', '#b88a88', '#9a5a50']), rough: 0.9, wear: 0.2, glow: 0.04, glowColor: '#ffffff' });
      const P = [k.p(f, a + 0.5, 2.6, 1.3), k.p(f, b - 0.1, 2.6, 1.3), k.p(f, b - 0.1, 3.4, 0), k.p(f, a + 0.5, 3.4, 0)];
      k.m.quad(P[0], P[1], P[2], P[3]); k.m.quad(P[1], P[0], P[3], P[2]);
      k.rect(f, a + 0.5, 2.35, b - 0.1, 2.6, 1.3);
    }
    k.light(f, mid, 3.2, -1.2, '#fff0e0', 1.2, 6);
  }
  k.use(WHITE); k.rect(f, 0, 3.1, L, 3.6, G); k.box(f, L - 0.45, 0, -0.45, L, 3.6, 0, 15);
  for (let l = 0; l < 3; l++) {
    const y = l ? lv[l - 1] : 0, c = lv[l] - 0.4;
    strip(L, l, (a, b, x0, x1) => k.tflat(KRETA.soff, f, a, b, G, 0, c, true, x0, x1, GAIN));
    k.use(TUBE); for (let i = 0; i < n; i++) k.flat(f, (i + 0.5) * w - 0.6, (i + 0.5) * w + 0.6, -1.3, -1.15, c - 0.04, true);
    k.use(WHITE); k.box(f, 0, c, -0.3, L, lv[l] + (l < 2 ? 0.2 : 0), 0.1, 49);
    if (!l) continue;
    k.pane(f, 0, y, L, c, G, { room: 'shop', lit: 0.5, cell: [w, c - y], litShare: 0.6, kelvin: 4300, tint: '#5a5c5e', frame: [0.2, 0.15], frameColor: '#b0b0ac', bars: [3, 1], seed: 350 + l });
    k.use(WHITE2); k.flat(f, 0, L, G, -0.3, y);
    k.use(WHITE); for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.4, i * w); k.box(f, x, y, -0.45, x + 0.4, c, -0.05, 13); }
    k.use(RAIL); k.box(f, 0, y + 1.15, -0.15, L, y + 1.23, -0.07, 49);
    if (k.near) for (let s = 0.5; s < L; s += 0.3) k.rect(f, s, y + 0.2, s + 0.045, y + 1.15, -0.1);
    else k.rect(f, 0, y + 0.7, L, y + 0.76, -0.1);
  }
}

/** Ochre roof block with a louvred slot under its coping. */
function crown(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number, h: number) {
  k.use(OCHRE); k.box(f, s0, y, d0, s1, y + h, d1, 15);
  k.use(OCHRE2); k.box(f, s0 - 0.25, y + h, d0 - 0.25, s1 + 0.25, y + h + 0.4, d1 + 0.25, 47);
  k.use(ROOF); k.flat(f, s0 - 0.25, s1 + 0.25, d0 - 0.25, d1 + 0.25, y + h + 0.4);
  if (k.far) return;
  k.use(DARK); k.rect(f, s0 + 0.4, y + h - 1.2, s1 - 0.4, y + h - 0.6, d1 + 0.03);
  k.side(f, s0 - 0.03, d0 + 0.4, d1 - 0.4, y + h - 1.2, y + h - 0.6, -1); k.side(f, s1 + 0.03, d0 + 0.4, d1 - 0.4, y + h - 1.2, y + h - 0.6, 1);
  if (k.near) { k.use(OCHRE); for (let s = s0 + 3; s < s1 - 1; s += 3.5) k.rect(f, s, y + h - 1.2, s + 0.3, y + h - 0.6, d1 + 0.05); }
}

export function kretaAyer(k: Kit, b: Building) {
  const r = new Rng(333);
  podium(k, simplify(part(b, 'w463198931').poly, 1.5), 0, 10, '#d8d4cc', { room: 'shop', cell: [5, 5], litShare: 0.5, kelvin: 4800, frame: [0.15, 0.45] }, '#77736e');
  k.use(WHITE); k.prism(part(b, 'w463198932').poly, 0, 10.8);

  // Long slab, corridors to the east-south-east.
  const B = part(b, 'w707630249').obb, G = boxFrames(B.c, B.u, B.hu, 5.8, [0.87, 0.5]);
  const nB = 9, topB = BASE + nB * FH;
  base(k, G, r);
  corridors(k, G[0], BASE, nB, r, 5); rear(k, G[2], BASE, nB, r);
  slotEnd(k, G[1], BASE, nB, 5.2, r);
  k.use(WHITE); k.rect(G[3], 0, BASE - 0.2, G[3].len, topB);
  k.use(ROOF); k.cap(ringOf(G), topB);
  k.use(WHITE); for (const f of G) k.box(f, 0, topB, -0.2, f.len, topB + 1.1, 0, 19);
  crown(k, G[0], G[0].len * 0.45, G[0].len, -10.5, 0, topB, 5);
  // Teal lift shaft at the south-west end.
  k.use(TEAL); k.box(G[0], -3.5, 0, -5, 0.5, topB + 3, 1, 31);
  if (!k.far) {
    // light canopy over the open half of the roof
    k.use(RAIL); k.box(G[0], 1, topB + 3, -9, G[0].len * 0.45, topB + 3.15, -1, 63);
    for (let s = 1.2; s < G[0].len * 0.45; s += 4.5) k.box(G[0], s, topB, -1.3, s + 0.12, topB + 3, -1.18, 15);
  }

  // Tall block, corridors to the south-east.
  const A = part(b, 'w393404310').obb, F = boxFrames(A.c, A.u, A.hu, A.hv, [0.5, 0.87]);
  const nA = 15, topA = BASE + nA * FH, D = A.hv * 2;
  k.use(WHITE); k.prism(ringOf(F), 0, BASE - 0.2, false);
  corridors(k, F[0], BASE, nA, r); rear(k, F[2], BASE, nA, r);
  const ne = F[1], sw = F[3];
  k.use(WHITE); k.rect(ne, 0, BASE - 0.2, ne.len, topA); k.rect(sw, 0, BASE - 0.2, sw.len, topA);
  if (!k.far) {
    for (let j = nA - 5; j < nA; j++) for (const x of [4.2, 6.2]) framed(k, ne, x, BASE + j * FH, home(r, 0.5));
    for (let j = 0; j < nA; j++) for (const x of [3.5, 6.5]) k.pane(sw, x - 0.5, BASE + j * FH + 1.1, x + 0.5, BASE + j * FH + 2.3, 0.04, { room: 'lobby', lit: x > 5 ? 0.6 : 0.2, kelvin: 6000, tint: '#6e747c', seed: j });
  }
  k.use(ROOF); k.cap(ringOf(F), topA);
  crown(k, F[0], 0, F[0].len, -D, 0, topA, 3.6);
  crown(k, F[0], 6, F[0].len - 4, -D + 2.5, -2.5, topA + 4, 2.2);
  // Teal shafts: full height at the south-west corner, shorter at the north-east.
  k.use(TEAL);
  k.box(F[0], -2.5, 0, -4, 1.5, topA + 1.5, 1.2, 31);
  k.box(F[0], F[0].len - 1, 0, -D - 0.4, F[0].len + 3.2, topA - 5 * FH, -D + 4.2, 31);
  k.use(wall('#2a706e', { glow: 0.03 })); k.box(F[0], -2.7, topA + 1.5, -4.2, 1.7, topA + 2.1, 1.4, 63); k.box(F[0], F[0].len - 1.2, topA - 5 * FH, -D - 0.6, F[0].len + 3.4, topA - 5 * FH + 0.6, -D + 4.4, 63);
}
