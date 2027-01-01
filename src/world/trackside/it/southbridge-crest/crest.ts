// The Pickering Street crossing beside the crest, brought down to kerb height over the deck.
import * as THREE from 'three';
import { M, S } from '../../../lookdev/stretch/dress/geo';
import { NAME, barRail, bikes, bin, cabinet, cranked, mastArm, signal, streetLight, stump } from '../../../roads/iterate/canal-fit/models';
import type { Fit, Num, Side } from '../../../roads/iterate/canal-fit/site';
import { BRICK, CONCRETE, TACTILE, bank, deck, fill, line, planter, ribbon } from '../../../roads/iterate/canal-fit/works';
import type { Row } from '../../../vegetation/dense/verges/lay';
import type { Trackside } from '../../types';
import type { Locator } from '../street-c/site';
import { DECK } from './flag';

const row = (f: string[], h: number, o: Partial<Row> = {}): Row => ({ f, h, ...o });
const FRESH: Partial<Row> = { hue: [1.05, 1.25, 1.05], mute: 0.1 };
const RAIL = 0x2c4a3a, TAR = 0x55565a;
/** Height of the footways over the deck and depth of the walls under them. */
export const KERB = 0.2;
const DROP = 3.2;

/** Height of the deck edge on one side. */
export const edgeY = (f: Fit, side: Side) => (s: number) => f.route.out(s, side, 0)[1];

/** Kerb in alternate black and white lengths, filling the strip where the concrete wall stood. */
function kerb(f: Fit, s0: number, s1: number, side: Side, y: Num, back: number, top: number, hex: number, par = 0) {
  const g = f.in(), n = Math.max(1, Math.round(s1 - s0)), L = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    g.m(M.concrete, i % 2 ? 0x3a3a3a : 0xc4c2bc);
    ribbon(f, s0 + i * L, s0 + (i + 1) * L, side, 0, y, [[0, -0.3], [0, -0.03], [0.03, 0], [0.2, 0]], [0.6, 0.95, 1, 1], 2);
  }
  g.m(top, hex, 0, par); fill(f, s0, s1, side, 0.2, back, y, 0.95);
}

function stumps(f: Fit, s0: number, s1: number, side: Side, e: number, y: (s: number) => number, gap = 1.6) {
  for (let s = s0; s <= s1 + 0.01; s += gap) if (f.free(s, side, e, 0.15)) stump(f, f.put(f.face(s, side, e, y(s)), 0.15));
}

/** Same fixtures and onlookers as the raised crossing in `canal-fit`, on ground level with the deck. */
export function lowCrest(f: Fit) {
  f.seed(200);
  const G = f.road(170);
  for (const side of [1, -1] as const) f.mask(200, 262, side, -4, 14, ['signals', 'furniture', 'signs']);
  const a = 0.75, c0 = 198, [d0, d1] = DECK;
  const lift = (side: Side, k: number) => { const E = edgeY(f, side); return (s: number) => Math.max(G + 0.2, E(s) + k); };

  // Right: a clipped hedge, the brick footpath, then the open brick corner with stumps and the cranked column.
  {
    const b = 5.4, y = lift(-1, KERB), hi = lift(-1, KERB + 0.12);
    const on = (e: number) => (s: number) => y(s) + ((hi(s) - y(s)) * (e - a)) / (b - a);
    f.claim(183, 224, -1, a, b);
    kerb(f, d0, c0, -1, y, a + 0.05, M.concrete, CONCRETE);
    kerb(f, c0, 224, -1, y, a + 0.05, M['terracotta-floor'], BRICK);
    const soil = planter(f, 183, c0, -1, a, 2.2, lift(-1, KERB + 0.12), { drop: DROP, bands: true });
    f.bed(183.2, c0 - 0.2, -1, a + 0.15, 2.1, soil, [row(['hedge'], 0.95)], { even: true });
    deck(f, 183, c0, -1, 2.2, b, y, { top: M['terracotta-floor'], hex: BRICK, drop: DROP });
    bank(f, c0, 224, -1, a, b, y, hi, { top: M['terracotta-floor'], hex: BRICK, drop: DROP });
    bank(f, c0 + 4, 222, -1, a + 0.1, a + 0.8, (s) => on(a + 0.1)(s) + 0.02, (s) => on(a + 0.8)(s) + 0.02, { top: M.tile, hex: TACTILE, drop: 0.05 });
    const back = planter(f, c0, 214, -1, b, b + 1.5, (s) => hi(s) + 0.2, { drop: DROP });
    f.clear.push({ s0: c0, s1: 214, side: -1, e0: b, e1: b + 1.5 });
    f.bed(c0 + 0.2, 213.8, -1, b + 0.15, b + 1.4, back, [row(['shrub', 'trim'], 1.2, { drift: 2 })], { vary: 0.1 });
    const cs = c0 + 5;
    cranked(f, f.put(f.oncoming(cs, -1, 2.2, 30, on(2.2)(cs)), 0.5), -1, NAME.bridge, 2.5, 1.05);
    stumps(f, c0 + 0.8, cs - 1.2, -1, 1.7, on(1.7)); stumps(f, cs + 1.6, 223, -1, 1.7, on(1.7), 1.7);
    signal(f, f.put(f.oncoming(219, -1, 2.8, 35, on(2.8)(219)), 0.4), -1, { sign: 'noentry', k: 1.15 });
    bikes(f, f.put(f.face(c0 + 10, -1, 4.3, on(4.3)(c0 + 10)), 2.0), 5);
    cabinet(f, f.put(f.face(213, -1, 4.6, on(4.6)(213), 0.6), 0.8), 1.1, 1.3, 0.55, 0xa8aaa6, true);
    streetLight(f, f.put(f.face(192, -1, 2.6, y(192)), 0.3), 9.5, 3.6);
    f.crowd(188, c0, -1, 3.2, 2, 0.25, y, 0.8);
    f.crowd(c0 + 13, 223, -1, 3.6, 2, 0.2, on(3.9));
    f.crowd(c0 + 6, c0 + 13, -1, 2.8, 1, 0.3, on(2.8));
  }
  // Left: hedge, the surveyed railing and the footpath, opening to a paved corner with stumps.
  {
    const b = 4.8, l0 = c0 + 4, y = lift(1, KERB), hi = lift(1, KERB + 0.12);
    const on = (e: number) => (s: number) => y(s) + ((hi(s) - y(s)) * (e - a)) / (b - a);
    f.claim(183, 223, 1, a, b);
    kerb(f, d0, l0, 1, y, a + 0.05, M.concrete, CONCRETE);
    kerb(f, l0, 223, 1, y, a + 0.05, S.slabs, 0xa8a59e, 3);
    const sl = planter(f, 183, l0, 1, a, 2.3, lift(1, KERB + 0.12), { drop: DROP, bands: true });
    f.bed(183.2, l0 - 0.2, 1, a + 0.15, 2.2, sl, [row(['hedge', 'trim'], 1.0, { drift: 3, ...FRESH })], { even: true });
    deck(f, 183, l0, 1, 2.3, 4.6, y, { drop: DROP });
    barRail(f.in(), line(f, 184, l0 - 0.2, 1, 2.4, y), RAIL, 1.0, f.hi ? 0.14 : 0.2);
    bank(f, l0, 223, 1, a, b, y, hi, { top: S.slabs, hex: 0xa8a59e, par: 3, drop: DROP });
    bank(f, l0 + 4, 221, 1, a + 0.1, a + 0.8, (s) => on(a + 0.1)(s) + 0.02, (s) => on(a + 0.8)(s) + 0.02, { top: M.tile, hex: TACTILE, drop: 0.05 });
    const cs = l0 + 5;
    mastArm(f, f.put(f.oncoming(cs, 1, 2.4, 30, on(2.4)(cs)), 0.4), 1, 8, { H: 5.8, k: 1.0, low: 2.2, name: NAME.pickering, high: true });
    stumps(f, l0 + 0.8, cs - 1.2, 1, 1.7, on(1.7)); stumps(f, cs + 1.6, 222, 1, 1.7, on(1.7), 1.7);
    f.crowd(192, l0, 1, 2.95, 2, 0.2, y, 0.8);
    f.crowd(l0 + 1, 222, 1, 3.7, 2, 0.15, on(4.0), 0.6);
  }
  // Across the mouth of Pickering Street the side road falls away from the deck, closed by a row of stumps.
  for (const side of [1, -1] as const) {
    const E = edgeY(f, side), s0 = side > 0 ? 223 : 224, s1 = 238.5;
    const near = (s: number) => E(s) - 0.01, far = (s: number) => Math.max(G, E(s) - 0.9);
    bank(f, s0, s1, side, 0, 7, near, far, { top: S.asphalt, hex: TAR, drop: DROP });
    stumps(f, s0 + 0.8, s1 - 0.5, side, 0.45, (s) => near(s) - ((near(s) - far(s)) * 0.45) / 7, 1.8);
  }
  // Far corners of the crossing, each lined with stumps.
  for (const side of [1, -1] as const) {
    const Y = lift(side, KERB), at = (s: number) => Y(Math.min(s, 246));
    f.claim(238.5, 247.6, side, 0.9, 7);
    const top = side > 0 ? { top: S.slabs, hex: 0xb4b0a8, par: 3 } : { top: M['terracotta-floor'], hex: BRICK, par: 0 };
    kerb(f, 238.5, d1, side, at, 0.95, top.top, top.hex, top.par);
    deck(f, 238.5, 247.6, side, 0.9, 7, at, { ...top, drop: 1.5 });
    f.in().m(M.tile, TACTILE); fill(f, 238.7, 244, side, 1.0, 1.7, (s) => at(s) + 0.015);
    stumps(f, 239.2, 247, side, 2.0, at, 1.5);
    f.crowd(241, 247.5, side, 4.0, 2, 0.25, at);
  }
  const Y = (s: number, side: Side) => lift(side, KERB)(s);
  mastArm(f, f.put(f.oncoming(245.5, 1, 2.7, 30, Y(245.5, 1)), 0.4), 1, 8.5, { H: 6.3, k: 1.15, name: NAME.upper, high: true });
  signal(f, f.put(f.oncoming(245, -1, 2.8, 30, Y(245, -1)), 0.4), -1, { name: NAME.bridge, sign: 'noentry', k: 1.3, y: 2.5 });
  bin(f, f.put(f.face(242, 1, 3.4, Y(242, 1)), 0.4));
}

/** Removes the concrete walls along the deck, their boards and the closure across Pickering Street. The deck's own structure stays. */
export function cutWalls(ts: Trackside, L: Locator): () => void {
  if (!ts.cut) return () => {};
  const box = new THREE.Box3();
  for (let s = DECK[0]; s <= DECK[1]; s += 8) { const p = L.t.pointAt(0, s, 0); box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
  box.expandByScalar(30);
  const shut = (ts.edgeCover?.closures ?? []).filter((c) => { const l = L.at(c.x, 4, c.z); return !!l && l.s > DECK[0] && l.s < DECK[1]; });
  return ts.cut({
    layers: ['solid', 'detail', 'sign', 'fence', 'fx'], box,
    hit: (x, y, z) => {
      const l = L.at(x, y, z);
      if (!l || l.s < DECK[0] - 1.5 || l.s > DECK[1] + 0.5 || l.e < -0.15) return false;
      if (l.e > 0.8) return l.e < 16 && shut.some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < c.r * c.r);
      if (l.h < -0.12 || l.h > 1.2) return false;
      // The lip of the deck lies within 0.12 m of the edge and below its surface.
      return !(l.h < 0.02 && l.e < 0.14);
    },
  });
}
