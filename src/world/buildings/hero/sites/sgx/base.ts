import { at, type HeroFrame, type HeroSurface } from '../../api';
import type { Vec2 } from '../../../core/types';
import {
  ALL, ashlar, bar, bevel, BRONZE, DARK, dir3, downlight, facing, FRAME, GRANITE, hedge, lamp, ledge, lf, LOUVRE, louvres, OUT, P2, PAVE, PLAZA,
  REAR, REAR_D, REAR_SET, ROOF, SITE_F, SOFF, SOFFIT, sOf, STEEL, STEEL_D, STONE, STONE_D, STONE_L, VOID, wallWith, WARM, type K,
} from './kit';
import { curtain, lobby } from './rooms';
import { curve, JOIN, LEN, REAR_A, REAR_B, type Tower } from './tower';

const FROST: HeroSurface = { mat: 'glass-clear', tint: '#dfe8e8', frost: 0.6 };
const DOWN = lamp(WARM, 1.6);

/** Outer limit of each tower's plaza in canonical `a`, and how far forward the plaza may reach. */
export const reach = (t: Tower) => (t.one ? 187.3 - 127.9 : 52.3 - 0.5);

export const serviceTop = (t: Tower) => (t.one ? 11.6 : 8.6);

export function base(k: K, t: Tower) {
  const { m, lod, g } = k, y = g + PLAZA, ys = g + SOFFIT, A1 = reach(t);
  // The footbridge stair occupies the front edge at the south-west corner.
  const F0 = t.one ? -0.5 : 1.6;
  const box = (a0: number, h0: number, b0: number, a1: number, h1: number, b1: number, sides: number = 31) => {
    const p = t.s(a0), q = t.s(a1);
    m.box(SITE_F, Math.min(p, q), h0, -b1, Math.max(p, q), h1, -b0, sides);
  };
  const ring = (a0: number, b0: number, a1: number, b1: number): Vec2[] => [t.P(a0, b0), t.P(a1, b0), t.P(a1, b1), t.P(a0, b1)];
  const col = (a: number, b: number, r: number, h0: number, h1: number, seg = 16) => { const [x, z] = t.P(a, b); m.cyl(x, z, r, h0, h1, lod === 2 ? 6 : lod ? 8 : seg, r, false); };

  // Raised plaza.
  const plaza: Vec2[] = [t.P(JOIN, 0.2), t.P(30, 0.2), t.P(30, F0), t.P(A1, F0), t.P(A1, REAR_B), t.P(JOIN, REAR_B)];
  m.use(PAVE); m.cap(plaza, y);
  m.use(STONE_D); m.prism(plaza, g - 0.5, y, false);
  if (lod === 0) {
    m.use(GRANITE);
    for (let a = JOIN + 3; a < A1; a += 4.5) m.cap(ring(a, Math.max(F0, 0.2), a + 0.3, REAR_B), y + 0.01);
    for (let b = 4; b < REAR_B; b += 4.5) m.cap(ring(JOIN, b, A1, b), y + 0.012);
  }

  const LA = 37, LB = 9, LC = 24, LD = 28;
  // Soffit under the tower.
  m.use(SOFF); m.cap(t.ring, ys, true);
  if (lod === 0) {
    for (let a = 8; a < LEN; a += 3) for (let b = curve(a) + 1.5; b < 24; b += 3) {
      if (a < LA + 1 && b > LB - 0.5) continue;
      downlight(m, SITE_F, t.s(a), ys, -b, DOWN, 0.14);
    }
    // Soffit ribs.
    m.use(STEEL_D);
    for (let a = 9.5; a < 36; a += 3) box(a, ys - 0.25, curve(a + 0.2) + 0.9, a + 0.2, ys, LB, 1 | 4 | 8 | 32);
    for (let b = LB + 1.5; b < LC; b += 3) box(LA, ys - 0.25, b, LEN - 0.9, ys, b + 0.2, 1 | 2 | 32);
    for (const [a, b] of [[14, 5], [28, 6], [40.5, 13], [40.5, 21]]) m.light({ pos: xz(t.P(a, b), ys - 1.2), color: WARM, intensity: 0.8, range: 14 });
  }

  // Lobby: glazed toward the outer end and toward Shenton Way.
  const top = ys;
  const endF = facing(t.P(LA, LB), t.P(LA, LC), t.P(20, 16)), frontF = facing(t.P(LA - LD, LB), t.P(LA, LB), t.P(20, 16));
  const corner = t.P(LA, LB), open = sOf(endF, corner) < 1 ? 1 : 2;
  lobby(k, endF, 0, endF.len, y, top, 0, LD, open, t.seed);
  if (lod) m.pane(frontF, 0, y, frontF.len, top, 0, { room: 'lobby', lit: 1, kelvin: 3200, depth: 10, seed: t.seed + 1, tint: '#8a8a84', reflect: 0.25, bars: [10, 4] });
  else curtain(m, frontF, 0, frontF.len, y, top, 0, [frontF.len * 0.3, frontF.len * 0.7]);
  // Stone enclosure between the lobby and the podium, and behind it.
  const sideF = facing(t.P(JOIN, LB), t.P(LA - LD, LB), t.P(6, 16));
  ashlar(k, sideF, 0, y, sideF.len, top, 0, 0.8, 1.6, 3);
  m.use(STONE); m.prism(ring(JOIN, LC + 0.05, REAR_A, REAR_B - 1), y, top, false);
  m.prism(ring(JOIN, LB + 0.05, LA - LD - 0.05, LC), y, top, false);
  m.use(STONE_L); m.box(sideF, 0, y, 0, sideF.len, y + 0.5, 0.15, 1 | 16);

  // Round columns carrying the tower.
  const cols: Vec2[] = [[11, 2.6], [20, 3], [29, 4.2], [37.5, 6.8], [41, 11], [41, 20.5]];
  for (const [a, b] of cols) {
    m.use(BRONZE); col(a, b, 0.85, y, ys, 24);
    if (lod === 0) {
      const [x, z] = t.P(a, b);
      m.use(STEEL_D); col(a, b, 0.92, y, y + 0.3, 24); m.cyl(x, z, 0.92, y + 0.3, y + 0.38, 24, 0.85, false);
      m.cyl(x, z, 0.85, ys - 0.6, ys - 0.3, 24, 1.05, false); col(a, b, 1.05, ys - 0.3, ys, 24);
      m.use(DARK); for (const h of [2, 3.9, 5.8]) col(a, b, 0.865, y + h, y + h + 0.05, 24);
    }
  }

  // Rear service block at the outer corner. Tower One's is taller, with a dark lower storey.
  const S0 = REAR_A, S1 = A1 - 1.5, SB = 25.5, sh = g + serviceTop(t);
  m.use(REAR); m.prism(ring(S0, SB + 0.3, S1 - 0.3, REAR_B - 0.3), g - 0.5, sh, false);
  m.use(ROOF); m.cap(ring(S0, SB, S1, REAR_B), sh);
  m.use(REAR_D); for (const b of [SB, REAR_B]) box(S1 - 0.1, g - 0.5, b === SB ? b + 0.02 : b - 0.12, S1 - 0.02, sh - 0.02, b === SB ? b + 0.12 : b - 0.02, 15);
  const mid = t.P((S0 + S1) / 2, 27.6);
  const sf = facing(t.P(S0, SB), t.P(S1, SB), mid), se = facing(t.P(S1, SB), t.P(S1, REAR_B), mid), sr = facing(t.P(S0, REAR_B), t.P(S1, REAR_B), mid);
  const v0 = g + (t.one ? 6.6 : 6.4), v1 = sh - (t.one ? 1.4 : 0.5);
  const low = t.one ? g + 4.8 : g - 0.5, LOW: HeroSurface[] = [{ ...REAR, tint: '#5e5d5b' }, { ...REAR, tint: '#646361' }];
  const skin = (f: HeroFrame, a: number, b: number, c: number, d: number) => {
    if (b < low) ashlar(k, f, a, b, c, Math.min(d, low), 0, 1.2, 1.8, 0, LOW, { ...REAR_D, tint: '#484746' }, 0.025, 0);
    if (d > low) ashlar(k, f, a, Math.max(b, low), c, d, 0, 1.2, 1.8, 0, REAR_SET, REAR_D, 0.025, 0);
  };
  for (const f of [sf, se, sr]) {
    const vent = f === sf || (f === se && !t.one);
    const door = f === sr ? 3 : f === sf && t.one ? (sOf(f, t.P(LEN, SB)) < f.len / 2 ? f.len - 5 : 5) : -1;
    const holes: [number, number, number, number][] = [];
    if (vent) holes.push([0.4, v0, f.len - 0.4, v1]);
    if (door > 0 && lod < 2) holes.push([door - 1, g, door + 1, g + 2.8]);
    // Backing keeps light out of the joints between blocks.
    wallWith(holes, 0, g - 0.5, f.len, sh, (a, b, c, d) => { if (!lod) { m.use(REAR_D); m.rect(f, a, b, c, d, -0.04); } skin(f, a, b, c, d); });
    for (const [a, b, c, d] of holes) {
      if (b > g + 1) {
        if (lod) { m.use(LOUVRE); m.rect(f, a, b, c, d); continue; }
        m.use(REAR_D); m.reveal(f, a, b, c, d, -0.28, 0);
        m.use(VOID); m.rect(f, a, b, c, d, -0.28);
        m.use(FRAME); louvres(m, f, a, b, c, d, -0.05, 0.22, 0.2);
        for (let s = 2.4; s < f.len - 1; s += 2.4) m.box(f, s - 0.05, b, -0.28, s + 0.05, d, 0, 1 | 4 | 8);
        continue;
      }
      m.use(REAR_D); m.reveal(f, a, b, c, d, -0.25, 0);
      m.use(STEEL_D); m.rect(f, a, b, c, d, -0.25);
      if (lod) continue;
      m.use(DARK); m.box(f, door - 0.02, b, -0.25, door + 0.02, d, -0.23, 1);
      m.use(STEEL); for (const o of [-0.15, 0.15]) m.box(f, door + o - 0.02, b + 0.9, -0.25, door + o + 0.02, b + 1.3, -0.18, OUT);
      m.use(lamp('#fff0dc', 1.2)); m.box(f, door - 0.25, d + 0.3, 0, door + 0.25, d + 0.45, 0.15, OUT);
      if (f === sr) m.light({ pos: at(f, door, d + 0.6, 1), color: '#fff0dc', intensity: 0.7, range: 8 });
    }
    if (lod) continue;
    m.use(REAR_D); ledge(m, f, 0, f.len, sh - 0.3, sh, 0, 0.15);
    if (t.one) ledge(m, f, 0, f.len, low - 0.1, low + 0.15, 0, 0.12);
    m.use(GRANITE);
    const plinth = door > 0 ? [[0, door - 1], [door + 1, f.len]] : [[0, f.len]];
    for (const [a, b] of plinth) m.box(f, a, g - 0.5, 0, b, y + 0.3, 0.06, 1 | 16);
  }
  // Return above the podium wall where the block meets the tower.
  if (sh > ys) { const si = facing(t.P(S0, SB), t.P(S0, REAR_B), mid); m.use(REAR); m.rect(si, 0, ys - 0.1, si.len, sh); }

  // Entrance canopy over the doors.
  const c0 = LA, c1 = LEN + 2.5, ch = g + 6.8;
  m.use(STEEL); box(c0, ch, LB - 1, c1, ch + 0.4, LC, ALL);
  if (lod === 0) {
    m.use(STEEL_D); box(c1, ch + 0.15, LB - 1, c1 + 0.04, ch + 0.22, LC, 1 | 2 | 4 | 8);
    for (let b = LB; b < LC; b += 2.2) box(c0, ch - 0.15, b, c1 - 0.3, ch, b + 0.1, 1 | 2 | 32);
    m.use(SOFF); m.cap(ring(c0 + 0.2, LB - 0.8, c1 - 0.2, LC - 0.2), ch - 0.02, true);
    for (let b = LB + 0.5; b < LC - 0.5; b += 2.2) for (const a of [LA + 2.5, c1 - 1.2]) downlight(m, SITE_F, t.s(a), ch - 0.02, -b, DOWN);
  }

  // Long steel-and-glass canopy across the plaza.
  const K0 = A1 - 9, K1 = A1 - 1.2, kh = g + 5.6, kb0 = F0 + 0.6, kb1 = SB;
  if (lod === 0) {
    m.use(STEEL_D);
    box(K1, kh + 0.18, kb0, K1 + 0.03, kh + 0.26, kb1, 1 | 2 | 4 | 8);
    box(K0 + 3.8, kh + 0.1, kb0, K0 + 3.95, kh + 0.3, kb1, 4 | 8 | 32);
  }
  m.use(STEEL);
  box(K0, kh, kb0, K0 + 0.4, kh + 0.45, kb1, ALL); box(K1 - 0.4, kh, kb0, K1, kh + 0.45, kb1, ALL);
  box(K0, kh, kb0, K1, kh + 0.45, kb0 + 0.4, ALL);
  const nb = Math.round((kb1 - kb0) / 3), bw = (kb1 - kb0) / nb;
  for (let i = 1; i < nb; i++) box(K0, kh + 0.05, kb0 + i * bw - 0.12, K1, kh + 0.4, kb0 + i * bw + 0.12, lod ? 16 | 32 : ALL);
  for (let i = 0; i < nb; i++) {
    const r = ring(K0, kb0 + i * bw, K1, kb0 + (i + 1) * bw), solid = lod > 0 || i % 3 !== 1;
    m.use(solid ? SOFF : FROST); m.cap(r, kh + 0.3, true);
    m.use(solid ? STEEL_D : FROST); if (solid) m.cap(r, kh + 0.4);
  }
  for (const b of [kb0 + 2.5, (kb0 + kb1) / 2, kb1 - 2]) {
    const a = (K0 + K1) / 2 + 1.5;
    m.use(STEEL); col(a, b, 0.22, y, kh + 0.9, 12);
    if (lod === 0) {
      m.use(STEEL_D); col(a, b, 0.28, y, y + 0.4, 12); col(a, b, 0.3, kh - 0.3, kh, 12); m.use(STEEL);
      const head = xz(t.P(a, b), kh + 0.9);
      for (const [da, db] of [[-5, 0], [2.2, 0], [0, -3], [0, 3]]) if (b + db > kb0 && b + db < kb1) bar(m, head, xz(t.P(a + da, b + db), kh + 0.45), 0.06, 3);
    }
    if (lod === 0) { downlight(m, SITE_F, t.s(a - 3), kh, -b, DOWN, 0.2); m.light({ pos: xz(t.P(a - 3, b), kh - 0.6), color: WARM, intensity: 0.8, range: 11 }); }
  }
  if (lod === 0) m.light({ pos: xz(t.P(c1 + 1, 17), g + 5), color: WARM, intensity: 1.4, range: 18, live: true });

  // Planters and steps on the outer edge.
  const edge = facing(t.P(A1, F0), t.P(A1, SB), t.P(30, 15));
  const gap = sOf(edge, t.P(A1, t.one ? 7 : 21));
  const stepS = t.one ? STONE : GRANITE;
  for (const [a, b] of [[0.3, gap - 3], [gap + 3, edge.len - 0.3]]) planter(k, edge, a, b, y, -1.6, -0.1);
  steps(k, edge, gap - 3, gap + 3, y, 0, stepS);
  // Front edge.
  const fe = lf(Math.min(t.s(JOIN), t.s(30)), -0.2, Math.max(t.s(JOIN), t.s(30)), -0.2);
  const fg = fe.len / 2;
  planter(k, fe, 0.5, fg - 2.5, y, -1.5, -0.1); planter(k, fe, fg + 2.5, fe.len - 0.3, y, -1.5, -0.1);
  steps(k, fe, fg - 2.5, fg + 2.5, y, 0, STONE);
  const fe2 = lf(Math.min(t.s(30), t.s(A1)), -F0, Math.max(t.s(30), t.s(A1)), -F0);
  planter(k, fe2, 0.5, fe2.len - 2, y, -1.5, -0.1);
  if (lod === 0) {
    // Benches and bollards on the plaza.
    for (const b of t.one ? [14, 21] : [8, 14]) {
      const s = sOf(edge, t.P(A1, b));
      m.use(STONE_L); m.box(edge, s - 1.5, y, -4.2, s + 1.5, y + 0.45, -3.6, 31 | 2);
    }
    m.use(STEEL);
    for (const o of [-2, 0, 2]) { const [x, z] = P2(edge, gap + o, -1); m.cyl(x, z, 0.1, y, y + 0.9, 8); }
    m.light({ pos: at(edge, gap, g + 4, 1), color: WARM, intensity: 0.8, range: 12, dir: dir3(edge, 0, -1, -0.3), cone: 1.2 });
  }
}

const xz = (p: Vec2, h: number): [number, number, number] => [p[0], h, p[1]];

export function planter(k: K, f: HeroFrame, s0: number, s1: number, y: number, d0: number, d1: number, tall = 0.6) {
  if (s1 - s0 < 1) return;
  const { m, lod } = k;
  m.use(STONE);
  if (lod) m.box(f, s0, y, d0, s1, y + tall, d1, 31 | 2);
  else {
    m.box(f, s0, y, d0, s1, y + tall, d1, 2 | 4 | 8);
    m.use(STONE_D); m.rect(f, s0, y, s1, y + tall, d1 - 0.04);
    ashlar(k, f, s0, y, s1, y + tall, d1, 0.6, 1.5);
    m.use(STONE_L); bevel(m, f, s0 - 0.05, y + tall, d0 - 0.05, s1 + 0.05, y + tall + 0.12, d1 + 0.06, 0.03); m.box(f, s0 - 0.05, y + tall, d0 - 0.05, s1 + 0.05, y + tall + 0.12, d1, 2);
  }
  hedge(k, f, s0 + 0.2, s1 - 0.2, y + tall + 0.05, d0 + 0.2, d1 - 0.2, 0.45);
}

/** Flight of steps down from y at depth d, with handrails. */
export function steps(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, S: HeroSurface) {
  const { m, lod, g } = k, n = 4, rise = (y - g) / n, run = 0.36;
  m.use(S);
  if (lod === 2) { m.quad(at(f, s0, g, d + run * 3), at(f, s1, g, d + run * 3), at(f, s1, y, d), at(f, s0, y, d)); return; }
  for (let i = 1; i < n; i++) {
    m.use(S); m.box(f, s0, g - 0.3, d, s1, y - i * rise, d + i * run, 1 | 4 | 8 | 16);
    if (!lod) { m.use(STONE_D); m.box(f, s0, y - i * rise - 0.04, d + i * run - 0.06, s1, y - i * rise + 0.005, d + i * run + 0.03, 1 | 16 | 32); }
  }
  if (lod) return;
  m.use(STEEL);
  for (const s of [s0 + 0.15, s1 - 0.15]) {
    const a = at(f, s, y + 0.95, d - 0.3), b = at(f, s, g + 1.05, d + run * 3.5);
    bar(m, a, b, 0.05);
    bar(m, at(f, s, y, d - 0.3), a, 0.05); bar(m, at(f, s, g, d + run * 3.5), b, 0.05);
  }
}
