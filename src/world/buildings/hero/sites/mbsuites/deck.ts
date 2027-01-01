import { Rng, inset, orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { A, Batch, H, M, W, a, column, hedge, loc, lounger, meet, norm, railing, shrub, table, tree, w, wall, xz } from './kit';
import type { K } from './kit';
import { DECK_FRONT, FA, S1 } from './boulevard';
import { DECK } from './podium';
import { CORE_RING } from './tower';

const q = (s: number, d: number) => xz(W, s, d);
/** Strip parallel to the tower's west face, cut parallel to Central Boulevard. */
const band = (d0: number, d1: number, a0: number, a1: number): Vec2[] => [meet(W, d0, A, a0), meet(W, d0, A, a1), meet(W, d1, A, a1), meet(W, d1, A, a0)];
const sAt = (d: number, ad: number) => loc(W, meet(W, d, A, ad))[0];
const COPING: HeroSurface = { mat: 'granite', tint: '#aaa8a2', detail: 0.5 };
const BED: HeroSurface = { mat: 'foliage', tint: '#3f5230' };

/** Open steel pergola with climbers hanging from the grid. */
function cabana(k: K, f: HeroFrame, s: number, y: number, d: number) {
  if (k.lod === 2) return;
  if (k.lod) { k.m.use(M.leaf).box(f, s - 2, y + 2.8, d - 2, s + 2, y + 2.9, d + 2, 48); return; }
  const mod = k.m.module('cabana', (o) => {
    o.use(M.dark);
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) o.box(LOCAL, x - 0.06, 0, z - 0.06, x + 0.06, 2.8, z + 0.06, 15);
    for (let i = 0; i <= 4; i++) {
      o.box(LOCAL, -2 + i - 0.04, 2.75, -2.1, -2 + i + 0.04, 2.88, 2.1, 60);
      o.box(LOCAL, -2.1, 2.75, -2 + i - 0.04, 2.1, 2.88, -2 + i + 0.04, 51);
    }
    const g = new Rng(21), bs = [new Batch(), new Batch()];
    for (let i = 0; i < 110; i++) {
      const x = Math.round(g.range(-2, 2)) + g.range(-0.25, 0.25), z = g.range(-2.1, 2.1), hang = g.chance(0.3) ? g.range(0, 1.2) : 0;
      bs[i % 2].leaf([x, 2.9 - hang, z], norm([g.range(-1, 1), hang ? -1 : g.range(-0.3, 0.3), g.range(-1, 1)]), 0.45, norm([g.range(-0.5, 0.5), 1, g.range(-0.5, 0.5)]), g);
    }
    bs[0].flush(o, M.leaf); bs[1].flush(o, M.leaf2);
  });
  k.m.place(mod, f, s, y, d);
  const c = xz(f, s, d); table(k, c[0], y, c[1], 4);
}

/** Raised planted bed with a tree in it. */
function bed(k: K, c: Vec2, y: number, r: number, h: number) {
  if (k.lod === 2) return;
  k.m.use(M.granite).cyl(c[0], c[1], r, y, y + 0.4, k.lod ? 6 : 12);
  k.m.use(BED).cyl(c[0], c[1], r - 0.15, y + 0.4, y + 0.45, k.lod ? 6 : 12);
  tree(k, c[0], y + 0.4, c[1], h);
}

export function deck(k: K) {
  const m = k.m, y = k.g + H.deck;
  m.use(M.paving).cap(DECK, y);

  // Lap pool parallel to the tower, with timber sun decks.
  const N0 = -25, S0 = -3.5;
  m.use(COPING).prism(band(4.6, 15.4, N0 - 0.5, S0 + 0.5), y, y + 0.12);
  m.use(M.water).cap(band(5, 15, N0, S0), y + 0.15);
  if (!k.lod) {
    // Curving inlays on the pool floor.
    m.use({ mat: 'panel', tint: '#365f6e', rough: 0.08, metal: 0.15, wear: 0, glow: 0.12, glowColor: '#5cb4d0' });
    for (let i = 0; i < 5; i++) {
      const s = sAt(10, N0) + 7 + i * 5.2;
      const pt = (j: number, o: number) => { const t = j / 6; return q(s + o + t * 3 + Math.sin(t * 3.14) * 1.2, 5.2 + t * 9.6); };
      for (let j = 0; j < 6; j++) m.cap([pt(j, 0), pt(j, 0.35), pt(j + 1, 0.35), pt(j + 1, 0)], y + 0.17);
    }
  }
  m.use(M.timber).prism(band(15.4, 19.5, -22, -6), y, y + 0.2);
  m.prism(band(0.8, 4.6, N0, -8), y, y + 0.2);
  const back = frameOn(q(40, 17.4), q(-40, 17.4));
  const groups = (s0: number, s1: number, put: (s: number) => void) => {
    for (let s = s0; s + 3 < s1; s += 7) for (const o of [0, 1.3, 2.6]) put(s + o);
  };
  groups(sAt(17.4, -21), sAt(17.4, -8), (s) => lounger(k, back, 40 - s, y + 0.2, 0));
  groups(sAt(2.7, -20), sAt(2.7, -10), (s) => lounger(k, W, s, y + 0.2, 2.7));
  hedge(k, meet(W, 20.2, A, -21), meet(W, 20.2, A, -8), y, 1.1, 1);
  hedge(k, q(2, 0.5), q(sAt(0.5, -10), 0.5), y + 0.2, 0.8, 0.6);

  // Wading pool north of the tower.
  const wade = [a(27, -41.5), a(29.5, -33.5), a(37, -42.2)];
  m.use(COPING).prism(inset(orient(wade), -0.4), y, y + 0.12);
  m.use(M.water).cap(wade, y + 0.15);

  // Clubhouse against One Raffles Quay.
  const cf = frameOn(a(10, -30), a(10, -47)), ch = 4.2, L = cf.len;
  m.use(M.alu).box(cf, -0.4, y + ch, -9.6, L + 0.4, y + ch + 0.4, 1.5, 61);
  m.use(M.roof).box(cf, 0.2, y + ch + 0.4, -9, L - 0.2, y + ch + 0.45, 0.9, 16);
  m.use(M.stone).box(cf, 0, y, -9.4, L, y + ch, -9, 13);
  m.box(cf, 0, y, -9.4, 0.4, y + ch, 0, 13); m.box(cf, L - 0.4, y, -9.4, L, y + ch, 0, 13);
  m.pane(cf, 0.4, y, L - 0.4, y + ch, -0.3, { room: 'lobby', tint: '#3e5268', lit: 0.55, kelvin: 3400, reflect: 0.5, cell: [5.4, ch], litShare: 0.7, bars: [3, 1], frameColor: '#4c5258', seed: 44 });
  if (!k.lod) {
    m.use(M.aluDark);
    for (let s = 0.4; s < L; s += 1.8) m.box(cf, s - 0.04, y, -0.3, s + 0.04, y + ch, -0.18, 13);
    m.use(M.lampOut).box(cf, 1, y + ch - 0.03, 0.6, L - 1, y + ch, 0.75, 32);
    m.use(M.aluGrey);
    for (const s of [3, 6, 11]) m.box(cf, s, y + ch + 0.45, -7, s + 2, y + ch + 1.3, -5.5, 31);
    m.light({ pos: at(cf, 8, y + 3.5, 3), color: '#ffdcb0', intensity: 0.8, range: 14, spill: false });
  }

  // Entertainment terrace and garden in the west corner.
  m.use(M.timber).prism([a(3, -27), a(9, -27), a(12, -22), a(12, -17), a(3, -17)], y, y + 0.1);
  cabana(k, A, 6, y + 0.1, -20); cabana(k, A, 6.5, y + 0.1, -24.6);
  for (const [s, d] of [[5, -10], [12, -11], [18, -8]]) bed(k, a(s, d), y, 2.4, 5.2);
  hedge(k, a(1.6, -16), a(1.6, -4), y, 1.2, 1.2);
  hedge(k, meet(W, 23, A, -15), meet(W, 28, A, -15), y);
  if (!k.lod) for (const [s, d] of [[8.5, -7], [21, -12], [2.8, -28.5], [22, -28.5]]) { const c = a(s, d); shrub(k, c[0], y, c[1], 1); }

  // Lawn between the clubhouse and the wading pool.
  m.use(BED).prism([a(13, -28), a(26, -28), a(24, -41), a(13, -46)], y, y + 0.3);
  m.prism([a(2, -16), a(12, -16), meet(W, 21.2, A, -20), meet(W, 21.2, A, -4), a(2, -4)], y, y + 0.08);
  m.prism([a(2, -48), a(9.5, -48), a(9.5, -53), a(2, -62)], y, y + 0.3);
  bed(k, a(18, -39), y + 0.3, 1.6, 4.5);

  // Planted edge along Central Boulevard, seen from the track.
  hedge(k, a(1.5, 0.4), a(62, 0.4), y, 1, 1.1);
  railing(k, [a(0.5, FA - 0.3), a(S1 - 0.2, FA - 0.3)], y, 1.2);
  railing(k, [DECK_FRONT[4], DECK_FRONT[5], DECK[6], DECK[7]], y, 1.2);
  railing(k, DECK.slice(11), y, 1.2);
  if (k.lod < 2) {
    for (let s = 4; s < 66; s += 10) { const c = a(s, -1.5); tree(k, c[0], y, c[1], 4.4 + ((s * 7) % 3) * 0.4); }
    for (const [s, d] of [[-4, 1.5], [sAt(17.4, -24), 17.4], [sAt(17.4, -4.5), 17.4]]) { const c = q(s, d); tree(k, c[0], y, c[1], 4.2); }
    for (const [s, d] of [[4, -53], [23, -35], [71, -4]]) { const c = a(s, d); tree(k, c[0], y, c[1], 4.5); }
    for (const s of [20, 45]) if (!k.lod) m.light({ pos: at(A, s, y + 1.5, -1), color: '#ffd6a0', intensity: 0.7, range: 10, spill: false });
  }
}

/** The tower's foot: a glazed storey on the deck and the exposed east base. */
export function foot(k: K) {
  const m = k.m, g = k.g, y = g + H.deck, top = g + H.base;
  const ring = CORE_RING;
  ring.forEach((p, i) => {
    const f = frameOn(p, ring[(i + 1) % ring.length]);
    if (f.len < 1) return;
    m.pane(f, 0, y, f.len, top, 0, { room: 'lobby', tint: '#3a5068', lit: 0.4, kelvin: 3400, reflect: 0.5, cell: [5, top - y], litShare: 0.5, bars: [3, 1], frameColor: '#3e4a58', seed: 90 + i });
  });
  if (k.lod < 2) {
    m.use(M.column);
    for (const [s, e] of [[45.4, 2], [45.4, 8], [45.4, 13.4], [44.4, 17.4], [38.6, 21.6], [30, 20.8], [19.6, 19.8], [11.2, 19.6], [3.8, 19.8], [-0.2, 14.4], [-0.2, 9], [-0.2, 4.2], [12, 2.2], [24, 2.2], [35, 2.2]]) { const c = w(s, e); column(k, c[0], c[1], 0.4, y, top, 12); }
  }
  // Hidden mass under the tower, kept behind the podium rooms.
  const core = [w(3, 4), w(26, 4), w(26, 16), w(3, 16)];
  wall(m.use(M.concrete), [...core, core[0]], g, y);
}
