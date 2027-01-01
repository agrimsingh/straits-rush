// The Central (Soho 2 @ Central), 8 Eu Tong Sen Street: a glass slab over the white box that carries the "clarke quay central" sign.
import type { Hex, Vec2 } from '../../../core/types';
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame } from '../../api';
import { arc, art, chain, coat, curtainGlass, downlights, G as GF, glazing, hash, Kit, LEDGE, MAT, OUT, P2, pier, room, ROUND, S, shop, shopGlass, steps } from '../sw-havelock-2/kit';
import type { Glazing } from '../sw-havelock-2/kit';
import { logo } from './logo';

/** s runs across the sign face toward Eu Tong Sen Street, d points out over the forecourt. */
const F = frameOn([-787, -530.5], [-778.5, -522.9]);
const W = (s: number, d: number): Vec2 => P2(F, s, d);
const path = (pts: Vec2[]) => pts.map(([s, d]) => W(s, d));
const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(W(s0, d0), W(s1, d1));
const rect = (s0: number, d0: number, s1: number, d1: number) => path([[s0, d1], [s1, d1], [s1, d0], [s0, d0]]);

const WHITE: Hex = '#dfe4e8';
const M = {
  ...MAT,
  clad: coat(WHITE, { sculpt: 'clad', bounce: 0.55, age: 0.06 }),
  white: coat('#dee1e3', { bounce: 0.55 }),
  mesh: coat('#b4b2ae', { sculpt: 'mesh', bounce: 0.5 }),
  frit: coat('#c4ced2', { rough: 0.3, bounce: 0.5 }),
  fin: coat('#e4e8ea', { bounce: 0.6 }),
  /** Stands in for the flank glazing at LOD1. */
  skin: S('spandrel', '#50688a', { rough: 0.3, metal: 0.6, joints: [1.5, 1.37, 0.05, 0.3] }),
  rail: S('glass-clear', '#b8cccc', { rough: 0.06, frost: 0.25 }),
  railFar: S('spandrel', '#a8b8bc', { rough: 0.2, bounce: 0.4 }),
  orange: S('paint', '#cc8226', { rough: 0.45, detail: 0, wear: 0, fill: 0.08, bounce: 0.6, glow: 0.7, glowColor: '#ff8c1a' }),
  orangeSide: S('paint', '#a8681c', { rough: 0.5, detail: 0, wear: 0, bounce: 0.6, glow: 0.3, glowColor: '#ff8c1a' }),
};

const GLASS = curtainGlass('#5e7c98', '#74889a', 1.22, { chroma: 0.2, steady: 0.9, see: 0.15, reflect: 0.75, kelvin: 3800 });
const END = curtainGlass('#44648c', '#4e6078', 0.92, { chroma: 0.3, steady: 0.75, see: 0.25, kelvin: 3800 });
const MALL = curtainGlass('#4e5c62', '#8a9498', 0.85, { chroma: 0.1, steady: 0.6, see: 0.8, share: 0.7, kelvin: 3800, room: 'lobby', reflect: 0.5, barW: 0.07 });
const SHOP = shopGlass('lobby', { kelvin: 3400 });

const X0 = -9.5, X1 = 12, Z1 = 3, Z0 = -62, H0 = 4.8, H1 = 16.0, STEP = 17.6, SX = 5.8;
const T0 = -9.4, T1 = 4.6, TZ1 = 1.6, TZ0 = -60, FH = 4.1, FLOORS = 5, TOP = H1 + FH * FLOORS;

function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d = -0.15) {
  if (k.far) return;
  if (!k.near) { k.use(M.railFar).rect(f, s0, h, s1, h + 0.5, d); return; }
  k.use(M.rail).box(f, s0, h, d - 0.03, s1, h + 1.2, d, 3);
  k.use(M.trim).box(f, s0, h + 1.2, d - 0.05, s1, h + 1.25, d + 0.02, LEDGE);
}

function podium(k: Kit) {
  // Sign face, stepping up over its right third.
  const f = fr(X0, Z1, X1, Z1), L = f.len, st = SX - X0;
  k.use(M.clad).rect(f, 0, H0, L, H1);
  k.rect(f, st, H1, L, STEP);
  // Short slope up to the terrace.
  const k0 = st - 1.5;
  k.poly(f, [[k0, H1, 0], [st, H1, 0], [st, STEP, 0], [st - 0.01, STEP, 0]], [0, 0, 1]);
  k.use(M.white).poly(f, [[k0, H1, 0], [st, STEP, 0], [st, STEP, -14], [k0, H1, -14]], [0, 1, 0]);
  k.poly(f, [[k0, H1, -14], [st, H1, -14], [st, STEP, -14], [st - 0.01, STEP, -14]], [0, 0, -1]);
  k.box(f, st, H1, -14, L, STEP, 0, 2);
  k.use(M.roof).cap(rect(SX, Z1 - 14, X1, Z1), STEP);
  k.cap(rect(X0, Z0, X1, Z1), H1);
  k.use(GF.soffit).cap(rect(X0, Z0, X1, Z1), H0, true);
  logo(k, f, 2.4 - X0, 11.0, 16.8, 0.3, M.orange, M.orangeSide);
  if (k.near) {
    k.use(M.white).box(f, 1.2, H1 - 0.35, 0, st, H1, 0.7);
    k.use(M.trim).box(f, st, STEP - 0.05, -0.3, L, STEP + 0.05, 0.05, LEDGE);
  }
  rail(k, f, 1.2, st, H1, k.near ? 0.65 : -0.1);
  if (!k.far) {
    // Shrubs on the raised terrace.
    k.use(M.leaf).box(f, st + 0.5, STEP, -12, L - 0.6, STEP + 0.5, -1.2, 31);
    for (let i = 0; i < (k.near ? 9 : 3); i++) {
      const p = P2(f, st + 1.2 + hash(i, 1) * (L - st - 2.4), -2 - hash(i, 2) * 9), r = k.near ? 0.6 + hash(i, 4) * 0.35 : 1.1, y = k.g + STEP + 0.3 + hash(i, 5) * 0.5, seg = k.near ? 8 : 5;
      k.m.cyl(p[0], p[1], r * 0.5, y, y + r * 0.8, seg, r, false);
      k.m.cyl(p[0], p[1], r, y + r * 0.8, y + r * 1.6, seg, r * 0.2, false);
    }
  }

  // Flank on Eu Tong Sen Street: a frosted head over dark glazing, with pale louvred screens below.
  const e = fr(X1, Z1, X1, Z0), E = e.len, mid = 10.8, head = H1 - 1.8;
  k.use(M.clad).rect(e, 0, H0, 1.2, STEP);
  k.rect(e, 1.2, H1, 14, STEP);
  k.use(M.frit).rect(e, 1.2, head, E, H1);
  if (k.far) { k.use(M.mesh).rect(e, 1.2, H0, E, mid); glazing(k, e, 1.2, mid, E, head, 0, MALL, 5, 6, 4); }
  else {
    glazing(k, e, 1.2, H0, E, head, -0.35, MALL, 5, 6, 4, 2);
    k.use(M.soffit).floor(e, 1.2, -0.35, E, 0, head, true);
    k.use(M.frit).box(e, 1.2, mid - 0.5, -0.35, E, mid + 0.3, 0.05, k.near ? LEDGE : 1);
    k.box(e, 1.2, head - 0.9, -0.35, E, head, -0.25, 1);
    if (k.near) { k.use(M.trim); for (let s = 1.2; s <= E; s += 3) k.box(e, s - 0.05, head, 0, s + 0.05, H1, 0.06, OUT); }
    // Near the corner a screen of slim white fins; further along, hanging perforated panels.
    k.use(M.white);
    if (k.near) for (let s = 2; s < 26; s += 1.5) k.box(e, s, H0, -0.35, s + 0.35, mid - 0.5, 0.1, OUT);
    else for (let s = 2; s < 26; s += 3) k.rect(e, s, H0, s + 0.6, mid - 0.5, 0.05);
    for (let s = 28, i = 0; s < E - 6; s += 9, i++) k.use(M.mesh).box(e, s, H0 - 0.4, 0.05, s + 6, mid - 0.6 - (i % 2), 0.15, k.near ? 63 : 1);
  }
  rail(k, e, 14, E, H1);
  // Sides toward the hotel and the rear.
  k.use(M.clad).rect(fr(X0, Z0, X0, Z1), 0, H0, Z1 - Z0, H1);
  k.rect(fr(X1, Z0, X0, Z0), 0, H0, L, H1);

  ground(k);
}

/** Ground floor under the overhang: station entrance and lobby between white piers. */
function ground(k: Kit) {
  const FL = 0.45, D = Z1 - 5, g = fr(X0 + 1, D, X1 - 3, D), ge = fr(X1 - 3, D, X1 - 3, Z0 + 1), L = g.len;
  const plinth = rect(X0 + 0.5, Z0, X1 - 1.5, D + 1.8);
  k.use(GF.stone).prism(plinth, -0.6, FL, false);
  k.use(GF.pave).cap(plinth, FL);
  k.use(GF.wall).rect(fr(X0 + 1, Z0 + 1, X0 + 1, D), 0, FL, D - Z0 - 1, H0);
  k.rect(fr(X1 - 3, Z0 + 1, X0 + 1, Z0 + 1), 0, FL, L, H0);
  if (k.far) {
    glazing(k, g, 0, FL, L, H0, 0, { ...SHOP, room: 'lobby' }, 11, 4.4, 3);
    glazing(k, ge, 0, FL, ge.len, H0, 0, SHOP, 12, 5, 3);
    return;
  }
  steps(k, g, 0.5, L - 0.5, 0.05, FL, 1.8, GF.stone, [5, 11]);
  const dark = { recess: 0.6, depth: 2.6, fascia: 0.8, board: '#d6d6d2', jamb: GF.wall, glass: false as const, approach: 1 as const };
  // Station hall on the left, a pair of piers, then the lobby.
  k.use(GF.wall).box(g, 0, FL, -0.7, 0.8, H0, 0.1, OUT);
  shop(k, g, 0.8, 8.2, FL, H0, 0, { ...dark, kind: 'mrt', open: true, gain: 0.6, depth: 3.2, seed: 1 });
  k.use(GF.wall).box(g, 8.2, FL, -0.7, 11.2, H0, 0.1, OUT);
  shop(k, g, 11.2, L - 0.6, FL, H0, 0, { ...dark, kind: 'lobby', gain: 0.7, door: 0.5, bay: 1.9, transom: 2.5, seed: 2 });
  k.use(GF.wall).box(g, L - 0.6, FL, -0.7, L, H0, 0.1, OUT);
  k.use(art('mrt', '#262a30', { glow: 0.3 })).rect(g, 2.2, H0 - 0.74, 6.8, H0 - 0.1, 0.08);
  k.use(art('soho', '#e0e0e0', { glow: 0.3 })).rect(g, 11.8, H0 - 0.72, L - 1.2, H0 - 0.72 + (L - 13) / 8.33, 0.08);
  if (k.near) {
    k.use(GF.frame); for (const s of [9.2, 10.2]) k.box(g, s - 0.05, FL + 1, 0.1, s + 0.05, H0 - 0.6, 0.14, OUT);
    k.use(GF.red).box(g, 0.15, FL + 0.9, 0.1, 0.65, FL + 1.8, 0.25, 29);
  }
  // Colonnade along Eu Tong Sen Street.
  const n = 7, w = ge.len / n;
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w;
    if (i === 2 || i === 5) {
      k.use(M.clad).rect(ge, a, FL, b, H0);
      if (k.near) k.use(GF.red).box(ge, a + 3, FL + 0.6, 0, a + 4.6, FL + 1.5, 0.15, 29);
      continue;
    }
    k.use(GF.wall).trim(ge, a, FL, -0.6, a + 0.8, H0, 0.1, OUT);
    k.trim(ge, b - 0.8, FL, -0.6, b, H0, 0.1, OUT);
    const kind = (['mall', 'cafe', 'mall', 'lobby', 'mart', 'mall', 'cafe'] as const)[i];
    shop(i < 3 || !k.near ? k : new Kit({ m: k.m, lod: 1, g: k.g }), ge, a + 0.8, b - 0.8, FL, H0, 0, { ...dark, kind, gain: 0.7, door: 0.5, approach: -1, seed: 10 + i });
  }
  // Square piers under the edge of the box.
  for (const s of [X0 + 1.2, X0 + 9.6, X1 - 1]) pier(k, F, s, Z1 - 1, 0.8, -0.3, H0);
  for (let d = Z1 - 9; d > Z0; d -= 8) pier(k, F, X1 - 0.8, d, 0.7, -0.3, H0);
  k.use(GF.pave).cap(path([[X0 - 2, Z1 + 8.5], [X1 + 1, Z1 + 8.5], [X1 + 4.5, Z1 + 5], [X1 + 4.5, Z0], [X1 - 1.5, Z0], [X1 - 1.5, D + 1.8], [X0 - 2, D + 1.8]]), 0.06);
  downlights(k, F, X0 + 1, X1 - 1, H0, Z1 - 2.5, 3);
  for (const s of [-5, 2, 9]) k.light(F, s, 3.6, Z1, 0.6, 11);
}

/** Thin white canopy on slim columns, curving round the corner, with a stepped rooflight. */
function canopy(k: Kit) {
  const y = 4.45, n = [8, 4, 2][k.lod];
  const edge: Vec2[] = [[X0 - 4, Z1 + 7], ...arc([X1 - 4, Z1 + 1], 6, 90, 0, n), [X1 + 2, Z1 - 8], [X1, Z1 - 10]];
  const plan = path([[X0 - 4, Z1], ...edge, [X1, Z1]]);
  k.use(M.white).cap(plan, y + 0.3);
  k.use(M.soffit).cap(plan, y, true);
  k.use(M.white);
  for (const f of chain(path([[X0 - 4, Z1], ...edge]))) k.rect(f, 0, y, f.len, y + 0.3);
  if (k.far) return;
  for (let s = X0 - 3; s < X1 - 4; s += 4.2) k.cyl(W(s, Z1 + 6.3), 0.2, -0.3, y, 10);
  for (const p of arc([X1 - 4, Z1 + 1], 5.3, 80, 10, 2)) k.cyl(W(...p), 0.2, -0.3, y, 10);
  k.use(M.white).box(F, X0 - 2, y + 0.3, Z1, X1 - 5, y + 0.75, Z1 + 5, 31);
  k.box(F, X0, y + 0.75, Z1, X1 - 7, y + 1.1, Z1 + 3.5, 31);
  if (k.near) {
    k.use(M.trim).box(F, X0 - 2.1, y + 0.7, Z1 + 4.95, X1 - 4.9, y + 0.8, Z1 + 5.1, LEDGE);
    k.box(F, X0 - 0.1, y + 1.05, Z1 + 3.45, X1 - 6.9, y + 1.15, Z1 + 3.6, LEDGE);
  }
}

/** Height of the mass that casts the shadow of the tower's front, near that of the building it replaces. */
const CAST = H1 + FH * 2.5;
/** At LOD1 the tower's skin leaves its shadow to an inner core, which keeps the road in front clear. */
const shell = (k: Kit) => k.lod === 1;

/** Curtain wall in a fine grid. */
function curtain(k: Kit, f: HeroFrame, s0: number, s1: number, seed: number, G: Glazing = GLASS, away = false) {
  if (k.far) {
    k.pane(f, s0, H1, s1, TOP, 0, { room: 'office', tint: G.tint, reflect: 0.6, lit: 0.3, kelvin: 3800, cell: [(s1 - s0) / Math.max(1, Math.round((s1 - s0) / 4.5)), FH], litShare: 0.3, frame: [0.03, 0.1], frameColor: '#7a8894', seed });
    return;
  }
  if (away && shell(k)) {
    glazing(k, f, s0, H1, s1, CAST, 0, G, seed, 4.5, 3, 3, 3);
    k.use(M.skin).rect(f, s0, CAST, s1, TOP);
    return;
  }
  glazing(k, f, s0, H1, s1, TOP, 0, G, seed, 4.5, 3, FLOORS, 3);
}

/** A slim pale fin across the glass. */
function fin(k: Kit, f: HeroFrame, s: number, h0: number, len: number) {
  if (k.far) return;
  k.use(M.fin).box(f, s - 0.09, h0, 0, s + 0.09, Math.min(TOP - 0.2, h0 + len), 0.2, k.near ? 61 : 1);
}

function tower(k: Kit) {
  const [a, b, c, d] = chain([...rect(T0, TZ0, T1, TZ1), W(T0, TZ1)]);
  // White clad share on the left of the front.
  const cut = 6.4;
  k.ghost = shell(k);
  k.use(M.clad).rect(a, 0, H1, cut, TOP);
  if (!k.far) k.use(M.white).box(a, 2.4, H1 + 0.1, 0, 3.4, H1 + 2.5, 0.06, k.near ? OUT : 1);
  curtain(k, a, cut, a.len, 21, END);
  const m = cut + (a.len - cut) * 0.42;
  fin(k, a, m, H1 + 0.8, 5.2); fin(k, a, m - 0.4, H1 + 8.2, 5.4); fin(k, a, m - 0.7, H1 + 15.4, 4.4);
  if (shell(k)) k.use(M.skin).rect(b, 0, H1, b.len, TOP);
  else curtain(k, b, 0, b.len, 22);
  for (let j = 0, s = 4.5; s < b.len - 24; s += 6, j++) {
    const o = hash(j, 3) * 6;
    fin(k, b, s, H1 + 1 + o, 5.5);
    if (j % 3 !== 1) fin(k, b, s + 0.4, H1 + 9.5 + o * 0.8, 5.5);
  }
  curtain(k, c, 0, c.len, 23, GLASS, true);
  // Toward the hotel: punched windows in white cladding.
  k.use(M.clad).rect(d, 0, H1, d.len, TOP);
  if (k.near) for (let i = 0; i < FLOORS; i++) for (let s = 3; s < d.len - 4; s += 6) k.pane(d, s, H1 + i * FH + 1, s + 3.5, H1 + i * FH + 3.2, 0.04, room(GLASS, i, s, 9));
  k.use(M.roof).cap(rect(T0, TZ0, T1, TZ1), TOP);
  // Lower glazed wing stepping out toward the street at the far end.
  const w1 = X1 - 0.6, wd = -40, wt = H1 + FH * 3.6;
  for (const [i, e] of chain([...rect(T1, TZ0, w1, wd)]).slice(0, 3).entries()) {
    if (k.far) k.pane(e, 0, H1, e.len, wt, 0, { room: 'office', tint: GLASS.tint, reflect: 0.6, lit: 0.3, cell: [4.5, FH], litShare: 0.3, frameColor: '#7a8894', seed: 30 + i });
    else if (i === 2 && shell(k)) k.use(M.skin).rect(e, 0, H1, e.len, wt);
    else glazing(k, e, 0, H1, e.len, wt, 0, i ? GLASS : { ...END, grade: { ...END.grade, gain: 1.05 } }, 30 + i, 4.5, 3, 4, 3);
  }
  k.use(M.roof).cap(rect(T1, TZ0, w1, wd), wt);
  if (!k.far) {
    k.use(M.fin).box(b, 0, H1, -0.3, 0.3, TOP, 0.06, 13);
    k.use(M.trim).prism(rect(T0 - 0.05, TZ0 - 0.05, T1 + 0.05, TZ1 + 0.05), TOP - 0.15, TOP + 0.1, false);
    k.use(M.plant).box(F, -7, TOP, -40, 1, TOP + 2.2, -22, 31);
  }
  if (shell(k)) {
    k.ghost = false;
    k.use(M.roof).prism(rect(T0 + 0.4, TZ0 + 0.4, 1.5, TZ1 - 0.4), H1, CAST);
    k.prism(rect(T0 + 0.4, TZ0 + 0.4, T1 - 0.4, -14), H1, TOP - 1);
  }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-the-central',
  replaces: ['w934538830'],
  sculpt: `${ROUND}/sculpt.json`,
  finish: {
    preset: 'new', combine: true,
    probes: [{ pos: [W(16, 6)[0], 30, W(16, 6)[1]], reach: 120, near: 1, upright: true }],
    glass: { gain: 1.1, hue: 0.65, coat: 0.7, see: 0.3, falloff: 0.8, blinds: 0, grime: 0.1, vary: 0.15, distort: 0.15, sat: 0.7, contrast: 0.8 },
    weather: 0.3, clear: 1.2,
  },
  shadowInset: 0.3,
  collision: (b) => { const g = b[0]?.groundY ?? 4; return [{ ring: rect(X0, Z0, X1, Z1), y0: g - 3, y1: g + TOP }]; },
  build(c) { const k = new Kit(c); podium(k); canopy(k); tower(k); },
})];
