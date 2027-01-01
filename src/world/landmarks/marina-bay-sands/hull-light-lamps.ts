// Small lamps along the SkyPark deck edge. They hold a minimum size on screen so the string of lights seen in
// night photos survives at race distance, and they share the materials the SkyPark already draws with.
import { rng, surface, type MeshBuilder, type Surface } from '../_kit/kit';
import { deckSkin } from './deckphoto';
import { east } from './geo';
import { GARDEN, PERGOLAS } from './garden';
import { HULL_LIGHT_CARDS, HULL_LIGHT_LAMPS } from './hull-light';
import { cardCode, cardShape, hullCards } from './hull-light-plan';
import { CORES, DECK, edgeE, edgeW, P, PAV_SW, PAVILIONS, POOL0, POOL1, type P3 } from './layout';
import { uber } from './shader';

type C3 = [number, number, number];
const WARM: C3 = [1, 0.62, 0.3], PALE: C3 = [1, 0.82, 0.6], AMBER: C3 = [1, 0.48, 0.18], RED: C3 = [1, 0.12, 0.16];

const lampSurface = (host: Surface['uber']) => surface({ color: 0xffffff, pattern: 'plain', shift: 27, variation: 0, grime: 0, realism: 0, bake: { density: 0 }, uber: host });

/** Call beside buildSkyPark(), so the near lamps join the deck skin and stay out of the bake. */
export function hullLamps(b: MeshBuilder) {
  if (HULL_LIGHT_LAMPS <= 0) return;
  if (b.lod > 0) { (HULL_LIGHT_CARDS ? cards : place)(b, lampSurface(uber)); return; }
  const skin = deckSkin();
  b.detail('medium', (d) => place(d, lampSurface(skin?.uber ?? uber)), { light: 'none' });
}

/** Lights and lit columns laid out in hull-light-plan.ts. */
function cards(b: MeshBuilder, S: Surface) {
  for (const c of hullCards(b.lod)) {
    const { p, n } = c, sh = cardShape(c.kind);
    b.shade({ tint: c.col, ao: c.k, glow: c.h, phase: cardCode(c) }, () => {
      b.begin(S);
      const v = sh.v.map(([x, y]) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], x, y));
      for (let i = 0; i < sh.i.length; i += 3) b.tri(v[sh.i[i]], v[sh.i[i + 1]], v[sh.i[i + 2]]);
    });
  }
}

function place(b: MeshBuilder, S: Surface) {
  const R = rng('hull-light-lamps');
  const lamp = (s: number, d: number, y: number, side: number, col: C3, power: number, r = 0.6) => {
    const p = P(s, d, DECK + y), n: P3 = east(s, side);
    b.shade({ tint: col, ao: Math.min(1, power), glow: r, phase: -100 }, () => {
      b.begin(S);
      const v = (x: number, z: number) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], x, z);
      const a = v(0, -1), c = v(1, 0), e = v(0, 1), f = v(-1, 0);
      b.tri(a, c, e); b.tri(a, e, f);
    });
  };
  const tone = () => { const t = R(); return t < 0.55 ? WARM : t < 0.85 ? PALE : AMBER; };
  const step = b.pick(1, 1.2, 2.2);
  // Seen from below, lamps set back on the deck hide behind the rim, so they sit just inside it.
  const string = (s0: number, s1: number, side: number, y: number, gap: number, k: number, skip = 0, red = 0) => {
    for (let s = s0; s <= s1; s += gap * step) {
      const c = R() < red ? RED : tone(), v = R(), j = R();
      if (R() < skip) continue;
      const d = (side < 0 ? edgeW(s) : edgeE(s)) - side * 0.6;
      lamp(s + (j - 0.5) * gap * 0.5, d, y + j * 1.0, side, c, k * (0.3 + 0.9 * v * v + 0.1) * (c === RED ? 0.4 : 1));
    }
  };
  // Dense over the restaurants and the terrace at the bow, sparser along the pool.
  string(PAV_SW[0], PAV_SW[1] + 2, -1, 2.2, 2.8, 0.8);
  for (const [s0, s1] of PAVILIONS) { string(s0, s1, 1, 2.2, 2.8, 0.8); string(s0, s1, -1, 3.4, 4, 0.6, 0.3); }
  string(288, 318, -1, 1.8, 3, 0.9, 0.1, 0.2);
  string(288, 318, 1, 1.8, 3.6, 0.7, 0.2, 0.15);
  for (const c of CORES) string(c.s - 11, c.s + 11, -1, 2, 3.5, 0.6, 0.2);
  for (let s = POOL0; s < POOL1; s += 24) string(s, s + 14, -1, 1.6, 4.5, 0.6, 0.3);
  for (const [s0, s1] of PERGOLAS) string(s0, s1, -1, 2.6, 3, 0.7);
  // Uplit palms and trees.
  GARDEN.forEach((g, i) => {
    if (g.kind === 'shrub' || i % b.pick(3, 3, 6)) return;
    const side = g.d < 0 ? -1 : 1;
    const d = (side < 0 ? edgeW(g.s) : edgeE(g.s)) - side * 1;
    lamp(g.s, d, 2.2 + R() * 1.2, side, WARM, 0.35, 1.0);
  });
}
