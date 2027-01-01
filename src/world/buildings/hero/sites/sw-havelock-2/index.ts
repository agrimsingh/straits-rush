// Havelock II, 2 Havelock Road: a podium in folded white cladding under six stepped floors of teal ribbon glazing.
import type { Hex, Vec2 } from '../../../core/types';
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroSurface } from '../../api';
import { arc, art, bed, chain, coat, curtainGlass, downlights, folded, G as GF, glazing, handrail, Kit, LEDGE, MAT, OUT, P2, room, ROUND, S, shift, shop, shopGlass, steps } from './kit';
import type { Glazing, Hole, Shop } from './kit';
import { MARK_BLUE, MARK_H, MARK_RED, MARK_W } from './mark';

/** s runs north-east along Eu Tong Sen Street, d points out to the road. */
const F = frameOn([-861.9, -424.7], [-835.1, -455.5]);
const W = (s: number, d: number): Vec2 => P2(F, s, d);
const path = (pts: Vec2[]) => pts.map(([s, d]) => W(s, d));
const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(W(s0, d0), W(s1, d1));
const ringOf = (s0: number, d0: number, s1: number, d1: number) => path([[s0, d1], [s1, d1], [s1, d0], [s0, d0]]);

const WHITE: Hex = '#c4c9cc', GREY: Hex = '#bcbfc0';
const M = {
  ...MAT,
  facet: coat(WHITE, { sculpt: 'facet', bounce: 0.4, age: 0.08 }),
  cheq: coat(GREY, { sculpt: 'cheq', bounce: 0.45, age: 0.1 }),
  grey: coat('#b6b8b6', { bounce: 0.3, joints: [1.1, 0.93, 0.015, 0.35] }),
  wall: S('plaster', '#dcdcd8', { bounce: 0.7, wear: 0.15 }),
  lip: coat('#b8b4ae', { bounce: 0.4 }),
  red: S('paint', '#b8182a', { rough: 0.6, detail: 0, wear: 0, bounce: 0.3, glow: 0.7, glowColor: '#ff4040' }),
  blue: S('paint', '#16348c', { rough: 0.6, detail: 0, wear: 0, bounce: 0.3, glow: 0.6, glowColor: '#5070e0' }),
  frame: coat('#a8acae', { bounce: 0.3 }),
};
/** Top, right, bottom and left faces of each folded panel. */
const FOLD = (['#d2d5d8', '#b9bdc0', '#aeb2b6', '#c6c9cc'] as Hex[]).map((t) => coat(t, { rough: 0.45, detail: 0.15, bounce: 0.3, age: 0.08 }));
/** Folded cladding: modelled up close, a relief tile further off. */
function clad(k: Kit, f: HeroFrame, h0: number, h1: number, holes: Hole[] = [], u = 0) {
  if (k.near) { folded(k, f, 0, h0, f.len, h1, FOLD, holes, 0.55, 0.07); return; }
  k.use(M.facet);
  if (k.far) k.rect(f, 0, h0, f.len, h1);
  else if (holes.length) k.wall(f, 0, h0, f.len, h1, holes); else k.run(f, 0, h0, f.len, h1, 0, u);
}

const TEAL = curtainGlass('#5c9090', '#4a6466', 1.08, { chroma: 0.18, steady: 0.75, see: 0.3, barW: 0.06 });
const DEEP = curtainGlass('#4a7274', '#34464a', 0.95, { chroma: 0.2, steady: 0.6, see: 0.5, barW: 0.07 });
const SHOP = shopGlass('shop');

const BASE = 4.1, LOW = 9.2, HIGH = 10.0, DECK = 8.8, FH = 3.55, FLOORS = 6, SPAN = 1.86, TOP0 = 13.2;
const X0 = 25.5, X1 = 41, X2 = 56, FRONT = 0.6, BACK = -1.4, SHOPS = -6.2;
/** Length of the roof terrace left where the top floor stops short on Havelock Road. */
const TERRACE = 13;

const topOf = (i: number) => TOP0 + i * FH;
const front = (i: number) => -3.3 - i * 1.7;
const end = (i: number) => 35 - i * 4.35;
/** The Havelock Road face of every floor lies on one line. */
const leftAt = (d: number) => -23.2 + ((d + 59) / 41.1) * 9.7;
const SLOPE = Math.atan2(9.7, 41.1);

/** Plan of one upper floor, left to right seen from outside. */
function floorPlan(i: number, n: number): Vec2[] {
  const d = front(i), r = end(i), R = 12.5 + i * 0.4, cd = d - R, cs = leftAt(cd) + R / Math.cos(SLOPE);
  const back = -57 + i * 0.3, rb = r - 0.2 * (d - back);
  const A = arc([cs, cd], R, 180 - (SLOPE * 180) / Math.PI, 90, n), rest: Vec2[] = [[r, d], [rb + 1.5, back + 8], [rb - 4, back], [Math.min(-2, rb - 8), back - 0.6]];
  const far = -58.5;
  if (i < FLOORS - 1) return [[leftAt(far), far], ...A, ...rest];
  const a = far + TERRACE * Math.cos(SLOPE);
  return [[leftAt(a), a], ...A, ...rest, [-6, a - 1]];
}

/** One storey: ribbon glazing under a chequered spandrel that also guards the terrace above. */
function storey(k: Kit, f: HeroFrame, h0: number, h1: number, u: number, seed: number, lap: number, G: Glazing = TEAL, span = SPAN, guard = false) {
  const g1 = h1 - span, rec = k.near ? -0.15 : 0;
  k.use(M.cheq).course(f, 0, g1, f.len, h1, 0, u);
  const per = Math.max(1, Math.round(f.len / 1.1));
  if (f.len < 5) k.pane(f, -lap, h0, f.len + lap, g1, rec, room(G, seed, 0, 0, { bars: [per, 1], frameColor: G.bar, grade: { ...G.grade, bar: G.barW } }));
  else glazing(k, f, 0, h0, f.len, g1, rec, G, seed, 3.3, 3);
  if (k.near) k.use(M.soffit).floor(f, -lap, rec, f.len + lap, 0, g1, true);
  if (guard) k.use(M.cheq).box(f, 0, h0, -0.3, f.len, h1, 0, 2 | 16);
}

/** Open steel pergola over the roof terrace. */
function pergola(k: Kit, f: HeroFrame, y: number) {
  const top = y + FH - 0.2, deep = 6, side = k.near ? 63 : 1, n = 7;
  k.use(M.frame);
  for (let i = 0; i < n; i++) { const s = (i * TERRACE) / n; k.box(f, s, y, -0.35, s + 0.25, top, -0.1, side); }
  for (const h of [y + 1.5, top - 0.3]) k.box(f, 0, h, -0.35, TERRACE, h + 0.3, -0.1, side);
  if (!k.near) return;
  for (let i = 0; i < n; i++) { const s = (i * TERRACE) / n; k.box(f, s, top - 0.25, -deep, s + 0.2, top, -0.35, 12 | 16 | 32); }
  k.box(f, 0, top - 0.3, -deep, TERRACE, top, -deep + 0.25, 63);
  for (let i = 0; i < n; i += 3) { const s = (i * TERRACE) / n; k.box(f, s, y, -deep, s + 0.25, top, -deep + 0.25, 15); }
}

function upper(k: Kit) {
  const n = [16, 8, 4][k.lod];
  for (let i = 0; i < FLOORS; i++) {
    const plan = path(floorPlan(i, n)), E = chain([...plan, plan[0]]), h0 = i ? topOf(i - 1) : DECK, h1 = topOf(i), top = i === FLOORS - 1, span = top ? 1.5 : SPAN;
    let u = 0;
    E.forEach((f, e) => {
      if (k.far || (e === E.length - 1 && !top)) {
        k.pane(f, 0, h0, f.len, h1 - span, 0, { room: 'office-open', tint: TEAL.tint, reflect: 0.5, lit: 0.3, kelvin: 4000, cell: [f.len / Math.max(1, Math.round(f.len / 4.5)), h1 - span - h0], litShare: 0.3, frameColor: GREY, seed: e + i * 30, grade: TEAL.grade });
        k.use(M.grey).rect(f, 0, h1 - span, f.len, h1);
        return;
      }
      if (e === 0 && i === FLOORS - 2) {
        storey(k, shift(f, 0, 0, TERRACE), h0, h1, u, i * 40, 0, TEAL, span, true);
        storey(k, shift(f, TERRACE), h0, h1, u + TERRACE, i * 40 + 30, 0);
        pergola(k, f, h1);
      } else if (e === 0 && top) {
        // Taller glazing at the end of the top floor.
        const cut = 8;
        storey(k, shift(f, 0, 0, cut), h0, h1, u, i * 40, 0, DEEP, 1.1);
        storey(k, shift(f, cut), h0, h1, u + cut, i * 40 + 30, 0, TEAL, span);
      } else storey(k, f, h0, h1, u, i * 40 + e, k.near && e >= 1 && e <= n ? 0.06 : 0, TEAL, span);
      u += f.len;
    });
    k.use(M.roof).cap(plan, h1);
  }
  // Roof lettering straddling the top parapet.
  const y = topOf(FLOORS - 1), d = front(FLOORS - 1) + 0.2, px = 2.5 / MARK_H, x = end(FLOORS - 1) - 0.4 - MARK_W * px, b = y - 1.4;
  if (!k.far) {
    for (const [R, s] of [[MARK_RED, M.red], [MARK_BLUE, M.blue]] as [number[], HeroSurface][]) {
      k.use(s);
      for (let i = 0; i < R.length; i += 4) k.rect(F, x + R[i] * px, b + R[i + 1] * px, x + R[i + 2] * px, b + R[i + 3] * px, d);
    }
  } else { k.use(M.red).rect(F, x, b, x + 1.5, b + 2.1, d); k.use(M.blue).rect(F, x + 1.5, b, x + MARK_W * px, b + 1.6, d); }
  k.use(M.plant).box(F, -10, y, -40, -2, y + 1.8, -30, 31);
}

/** Recessed window band, with lettering across its lower half when `tile` is given. */
function band(k: Kit, f: HeroFrame, q: Hole, seed: number, tile?: string) {
  const [s0, h0, s1, h1] = q, mid = tile ? h0 + (h1 - h0) * 0.4 : h0, d = k.far ? 0.05 : -0.3;
  if (!k.far) k.use(M.white).reveal(f, q, d, 0);
  if (tile) k.use(art(tile, '#3a4648', { bounce: 0.4, glow: 0.25, glowColor: '#e8f0ff' })).rect(f, s0, h0, s1, mid, d);
  glazing(k, f, s0, mid, s1, h1, d, { ...DEEP, share: 0.7, see: 1.0, grade: { gain: 0.95, chroma: 0.12, steady: 0.6 } }, seed, 4, 3);
}

function cladBox(k: Kit, f: HeroFrame, h0: number, h1: number, q: Hole, seed: number, tile?: string, doors: Hole[] = []) {
  clad(k, f, h0, h1, [q, ...doors]);
  band(k, f, q, seed, tile);
  for (const o of doors) band(k, f, o, seed + 1);
  if (k.near) {
    k.use(M.trim).box(f, 0, h1 - 0.04, -0.3, f.len, h1 + 0.06, 0.05, LEDGE);
    k.use(M.white).box(f, 0, h1 - 0.6, -0.4, f.len, h1, -0.3, 2);
  }
}

/** Tenancies along the street front. */
const TENANTS: Shop[] = [
  { kind: 'thai', sign: 's0', poster: 'p0' },
  { kind: 'mall', sign: 's2', gain: 0.9 },
  { kind: 'cafe', sign: 's1', poster: 'p2' },
  { kind: 'office', gain: 0.8, poster: 'p1' },
  { kind: 'bar', sign: 's3', board: '#34302c', gain: 1.1 },
  { kind: 'thai', flip: true, sign: 's4', gain: 0.9 },
  { kind: 'mart', gain: 0.8 },
  { kind: 'bar', flip: true, sign: 's5', board: '#2e3034', gain: 1.1 },
];
const FL = 0.6, WALK = 1.0;

/** Shopfronts between white piers on a raised walkway with handrails and stairs. */
function shops(k: Kit, f: HeroFrame, first: number, stairs: number[], cheap = false) {
  const L = f.len, n = Math.max(1, Math.round(L / 7.4)), w = L / n, top = BASE;
  if (k.far) { k.pane(f, 0, 0, L, top, 0, { room: 'shop', tint: '#4a5254', lit: 0.5, kelvin: 3200, cell: [w, top], litShare: 0.8, frame: [0.2, 0.2], frameColor: '#c8c8c4', seed: first }); return; }
  k.use(GF.stone).box(f, 0, -0.6, -0.5, L, FL, WALK, OUT);
  k.use(GF.pave).pave(f, 0, -0.5, L, WALK, FL);
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w, pw = 0.5, t = TENANTS[(first + i) % TENANTS.length], stair = stairs.includes(i), c = a + w / 2;
    k.use(GF.wall).trim(f, a, FL, -0.5, a + pw, top, 0.1, OUT);
    k.trim(f, b - pw, FL, -0.5, b, top, 0.1, OUT);
    const o: Shop = { ...t, fascia: 0.5, recess: 0.45, depth: 2.2, glass: false, door: stair ? 0.5 : i % 2 ? 0.3 : 0.7, seed: first * 10 + i, approach: -1 };
    if (cheap && k.near) { const q = new Kit({ m: k.m, lod: 1, g: k.g }); shop(q, f, a + pw, b - pw, FL, top, 0, o); }
    else shop(k, f, a + pw, b - pw, FL, top, 0, o);
    if (stair) {
      steps(k, f, c - 1.3, c + 1.3, 0.1, FL, WALK, GF.stone, [c - 1.2, c + 1.2]);
      handrail(k, f, a, c - 1.3, FL, WALK - 0.08); handrail(k, f, c + 1.3, b, FL, WALK - 0.08);
    } else handrail(k, f, a, b, FL, WALK - 0.08);
    if (k.near && !cheap) {
      if (i % 2) k.use(GF.red).box(f, b - 0.42, FL + 0.8, 0.1, b - 0.08, FL + 1.5, 0.22, 29);
      if (i % 2 === 0) k.light(f, c, 3.2, 2, 0.5, 9);
    }
  }
}

/** Corner entrance behind the curved colonnade. */
function corner(k: Kit, I: HeroFrame[]) {
  if (k.far) { for (const f of I) k.pane(f, 0, 0, f.len, BASE, 0, room({ ...SHOP, room: 'lobby' }, 30, 1)); return; }
  const kinds: Shop[] = [{ kind: 'office', gain: 0.8 }, { kind: 'cafe', flip: true }, { kind: 'mall', sign: 's2', open: true, gain: 0.85 }, { kind: 'mart', gain: 0.75 }];
  I.forEach((f, i) => {
    const t = kinds[i % 4], pw = 0.6;
    k.use(GF.stone).box(f, -0.2, -0.6, -0.5, f.len + 0.2, 0.25, 1.2, 1);
    k.use(GF.pave).pave(f, -0.3, -0.5, f.len + 0.3, 1.2, 0.25);
    k.use(GF.wall).trim(f, -0.15, 0.25, -0.6, pw, BASE, 0.1, OUT);
    k.trim(f, f.len - pw, 0.25, -0.6, f.len + 0.15, BASE, 0.1, OUT);
    shop(k, f, pw, f.len - pw, 0.25, BASE, 0, { ...t, fascia: 0.55, recess: 0.5, depth: 2.4, glass: false, bay: 1.8, transom: 2.5, door: t.open ? undefined : 0.5, seed: 60 + i });
    if (k.near && i % 2) k.use(art('p1')).rect(f, 0.05, 1.3, 0.55, 2.05, 0.12);
  });
}

/** A run of faceted cladding with a thin canopy lip at its foot. */
function skin(k: Kit, E: HeroFrame[], h1: number, skip = -1) {
  let u = 0;
  E.forEach((f, i) => {
    if (i !== skip) clad(k, f, BASE, h1, [], u);
    u += f.len;
    if (k.far) return;
    k.use(M.lip).box(f, -0.05, BASE - 0.25, -0.3, f.len + 0.05, BASE, 0.9, k.near ? 49 : 1);
    if (k.near) {
      k.use(M.trim).box(f, 0, h1 - 0.04, -0.3, f.len, h1 + 0.06, 0.05, LEDGE);
      k.use(M.white).box(f, 0, DECK, -0.4, f.len, h1, -0.3, 2);
    }
  });
}

function podium(k: Kit) {
  const n = [14, 7, 3][k.lod];
  // Curved wing wrapping the corner.
  const C: Vec2 = [-0.5, -17.4];
  const wing: Vec2[] = [[-23.2, -59], ...arc(C, 16, 193, 90, n), [X0, BACK]];
  const inner: Vec2[] = [[-20, -58], ...arc(C, 12.4, 193, 90, k.far ? 3 : 4), [X0, SHOPS]];
  const E = chain(path(wing));
  skin(k, E, LOW, k.far ? -1 : 0);
  if (!k.far) cladBox(k, E[0], BASE, LOW, [6, 5.2, E[0].len - 8, 8.0], 80);
  if (k.near) { k.use(M.white); for (let i = 2; i <= n; i += 3) k.cyl(P2(E[i], E[i].len / 2, -0.6), 0.16, -0.3, BASE, 10); }

  const body = path([...wing, [X0, -8], [X1, -8], [X1, -20], [47, -20], [47, -58]]);
  k.use(M.roof).cap(body, DECK);
  k.use(GF.soffit).cap(body, BASE, true);
  const I = chain(path(inner));
  shops(k, I[0], 3, [2], true);
  corner(k, I.slice(1, -1));
  shops(k, I[I.length - 1], 0, [2]);

  // Projecting box that meets the footbridge.
  const f = fr(X0, FRONT, X1, FRONT);
  cladBox(k, f, BASE, HIGH, [3.0, 5.9, 10.4, 8.6], 50, 'vin1', [[11.6, 6.6, 14.8, 9.2]]);
  clad(k, fr(X0, BACK, X0, FRONT), BASE, HIGH);
  k.use(M.facet).rect(fr(X0, -8, X0, BACK), 0, DECK, BACK + 8, HIGH);
  k.rect(fr(X1, FRONT, X1, -8), 0, BASE, 8 + FRONT, HIGH);
  k.rect(fr(X1, -8, X0, -8), 0, DECK, X1 - X0, HIGH);
  k.use(M.roof).cap(ringOf(X0, -8, X1, FRONT), HIGH - (k.near ? 0.6 : 0));
  k.use(GF.soffit).cap(ringOf(X0, -8, X1, FRONT), BASE, true);
  shops(k, fr(X0, SHOPS + 1.0, X1, SHOPS + 1.0), 4, [1]);
  k.use(M.wall).rect(fr(X0, SHOPS, X0, SHOPS + 1.0), 0, -0.6, 1, BASE);
  if (!k.far) {
    k.use(M.white); for (const s of [X0 + 1, X0 + 8, X1 - 1]) k.cyl(W(s, -0.6), 0.22, -0.3, BASE, 10);
    // Landing that carries the footbridge into the window band.
    k.use(S('concrete', '#8f8a82', { bounce: 0.3 })).box(F, 36.9, 6.05, FRONT - 0.3, 40.2, 6.6, 3.7, 61);
  }

  // Lower wing behind the footbridge stair, reaching toward Old Thong Chai.
  const g = fr(X1, -0.4, X2, -0.4), H2 = HIGH;
  cladBox(k, g, BASE, H2, [3.5, 6.0, 11.5, 8.4], 60, 'vin2');
  k.use(M.facet).rect(fr(X2, -0.4, X2, -20), 0, BASE, 19.6, H2);
  k.rect(fr(X2, -20, X1, -20), 0, BASE, X2 - X1, H2);
  k.rect(fr(X1, -20, X1, -8), 0, DECK, 12, H2);
  k.use(M.roof).cap(ringOf(X1, -20, X2, -0.4), H2 - (k.near ? 0.6 : 0));
  k.use(GF.soffit).cap(ringOf(X1, -20, X2, -0.4), BASE, true);
  shops(k, fr(X1, -3.5, X2 - 1.5, -3.5), 6, [1]);
  k.use(M.wall).rect(fr(X2 - 1.5, -3.5, X2 - 1.5, -20), 0, -0.6, 16.5, BASE);
  k.rect(fr(X2 - 1.5, -20, 47, -20), 0, -0.6, X2 - 48.5, BASE);

  // Rear and the side facing Old Thong Chai.
  for (const e of chain(path([[47, -20], [47, -58], [-23.2, -59]]))) {
    k.use(M.grey).rect(e, 0, -0.6, e.len, DECK);
    if (k.near) for (let s = 4; s < e.len - 6; s += 11) k.use(M.plant).box(e, s, 0.5, 0, s + 4, 3.5, 0.08, OUT);
  }
  k.use(M.grey).rect(fr(X1, SHOPS, X1, -20), 0, -0.6, 13.8, BASE);
  k.rect(fr(-23.2, -59, -20, -58), 0, -0.6, 3.4, BASE);
  if (!k.far) {
    k.use(GF.pave).cap(path([[-23.2, -59], ...arc(C, 17, 193, 90, 8), [X2, 1.1], [X2, -6], [X0, -8], [1, -8], [-11, -18], [-19, -58]]), 0.1);
    downlights(k, F, 3, X2 - 1, BASE, -4.6, 3);
    bed(k, F, 6, 15, 0.6, 2.0, 0.1, 0.25, 1.0, 2);
    bed(k, F, 26.5, 33, 1.0, 2.4, 0.1, 0.25, 0.9, 3);
  }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-havelock-2',
  replaces: ['w44414594'],
  sculpt: `${ROUND}/sculpt.json`,
  finish: {
    preset: 'kept', combine: true,
    probes: [{ pos: [W(20, 8)[0], 22, W(20, 8)[1]], reach: 80, near: 1, upright: true }],
    glass: { gain: 1.0, hue: 0.7, coat: 0.7, see: 0.5, falloff: 0.8, blinds: 0, grime: 0.15, vary: 0.25, distort: 0.3, sat: 0.75, contrast: 0.9 },
    weather: 0.4,
  },
  shadowInset: 0.4,
  collision: (b) => {
    const g = b[0]?.groundY ?? 4;
    return [{ ring: path([[-23.2, -59], ...arc([-0.5, -17.4], 16, 193, 90, 5), [X0, BACK], [X0, FRONT], [X2, FRONT], [X2, -20], [47, -20], [47, -58]]), y0: g - 3, y1: g + 31 }];
  },
  build(c) { const k = new Kit(c); podium(k); upper(k); },
})];
