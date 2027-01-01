// Street level of V on Shenton along Shenton Way: colonnade, lobby front, passage, undercroft and canopies.
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { POT_H, POTS, VERGE } from './frontage';
import { BACK, BOT, clipRect, coat, coated, F, FIN, FRONT, hex, K, L0, LEDGE, LEFT, lerp, LOOK, M, NE, NW, painted, PLINTH, RIGHT, rng, SE, SOFFIT, SW, tone, TOP, WARM } from './kit';
import { door, hexWall } from './rooms';

const V = typeof process !== 'undefined' ? +(process.env.VOS_S ?? 0) : 0;
const pick = <T>(...o: T[]): T => o[Math.min(V, o.length - 1)];
/** Daylight treatment of the street glazing and the depth of the frames around it. */
export const STREET = {
  /** Splits the glazing into a bright upper storey over a darker, recessed ground floor. */
  arcade: pick(false, true),
  glass: pick(1.05, 1.35), reflect: pick(0.15, 0.3), see: pick(0.9, 0.85), steady: pick(0.45, 0.3), chroma: pick(0.15, 0.2),
  tint: pick<Hex>('#323c44', '#33444a'), deep: pick(0.8, 0.95), slim: pick(1, 0.9),
};
const COL0 = -8, COLN = pick(5, 6), COLW = 42 / COLN;

const U0 = -82.5, U1 = 82, V0 = -15.8, G0 = 4.6;
const N = (u: number) => U1 - u;
const nw = NW(U0, U1, V0);

const BAR = coat(tone(LOOK.frame, 1.15), 0.6, 0.02, { wear: 0.08, detail: 0.2, bounce: LOOK.lift * 1.3 });
const SPANDREL = coat('#2e3338', 0.45, 0.1, { detail: 0.2, wear: 0.05, bounce: 0.3 });
const FASCIA = coat(tone(LOOK.frame, 0.85), 0.6, 0.05, { wear: 0.12, detail: 0.25, bounce: LOOK.lift, joints: [1.4, 0, 0.02, 0.4] });
const WALL = coat(pick<Hex>('#6c6a68', '#64635f'), 0.62, 0.02, { wear: 0.2, detail: 0.3, bounce: 0.8, joints: [1.4, 0, 0.02, 0.4] });
const WALL_SIDE = coat('#55544f', 0.62, 0.02, { wear: 0.2, detail: 0.3, bounce: 0.6, joints: [1.4, 0, 0.02, 0.4] });
const REVEAL = coat('#55545a', 0.65, 0, { wear: 0.2, detail: 0.3, bounce: 0.6 });
const HOLLOW = coat('#24262a', 0.7, 0, { wear: 0.1, detail: 0.2, bounce: 0.3 });
const CANOPY = coat('#626466', 0.55, 0.1, { wear: 0.15, detail: 0.3, bounce: 0.6, joints: [1.5, 0, 0.02, 0.4] });
const CANOPY_TOP = coat('#7c7e80', 0.6, 0.05, { wear: 0.3, detail: 0.4, bounce: 0.5 });
const CANOPY_UNDER = coat('#7a7a78', 0.65, 0, { wear: 0.1, detail: 0.3, bounce: 0.8, joints: [1.5, 1.5, 0.02, 0.35] });
const STONE: HeroSurface = { mat: 'granite', tint: '#8e8c88', scale: 1.5, wear: 0.3, rough: 0.7, bounce: 0.4 };
const POT = coat('#34363a', 0.5, 0.1, { wear: 0.15, detail: 0.3, bounce: 0.4 });
const SIGNWALL = coat('#3a3c3e', 0.55, 0.05, { wear: 0.15, detail: 0.3, bounce: 0.5 });
const LOUVRE = painted('louvre', '#3c4046', { bounce: 0.6 });
const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#a8aaaa', rough: 0.45, metal: 0.5, bounce: 0.6 };

/** Regrades one sheet of street glazing for the day, leaving its night light alone. */
export function daylight(w: HeroWindow): HeroWindow {
  const g = w.grade ?? {};
  return { ...w, tint: w.tint === '#323c44' || w.tint === '#36424c' ? STREET.tint : w.tint, reflect: Math.min(1, (w.reflect ?? 0.55) + STREET.reflect), see: (w.see ?? 0.9) * STREET.see,
    grade: { ...g, gain: (g.gain ?? LOOK.glass) * STREET.glass, chroma: STREET.chroma, steady: Math.min(g.steady ?? 0.5, STREET.steady) } };
}

/** One sheet of street glazing. */
export function glass(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, seed: number, o: Partial<HeroWindow> = {}) {
  const r = rng('sheet' + seed);
  if (k.lod === 2) { k.pane(f, a, h0, b, h1, d, coated(STREET.tint, 0.6, seed)); return; }
  k.pane(f, a, h0, b, h1, d, daylight({ room: r.pick(['office', 'meeting', 'office-open'] as const), tint: '#323c44', reflect: 0.55, see: 0.9, lit: r.chance(0.65) ? 0.45 : 0, kelvin: r.pick([3000, 3500, 4000]), blind: 0, seed, depth: 7,
    bars: [Math.max(1, Math.round((b - a) / 1.5)), 1], frameColor: '#343c40', grade: { gain: LOOK.glass, chroma: 0.15, steady: 0.5, bar: 0.06 }, ...o }));
}
const lobbyGlass = (k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, seed: number, o: Partial<HeroWindow> = {}) =>
  glass(k, f, a, b, h0, h1, d, seed, { room: 'lobby', tint: '#3a4c4c', reflect: 0.55, see: 0.6, lit: 0.7, kelvin: 4000, depth: 10, bars: [Math.max(1, Math.round((b - a) / 1.8)), 1], grade: { gain: 0.8, chroma: 0.2, steady: 0.3, bar: 0.06 }, ...o });

/** Darker glazing of the ground floor, in the shade of the storey above. */
const lowGlass = (k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, seed: number, o: Partial<HeroWindow> = {}) =>
  glass(k, f, a, b, h0, h1, d, seed, { room: 'meeting', reflect: 0.4, see: 0.45, lit: 0.4, kelvin: 3500, grade: { gain: LOOK.glass * 0.6, chroma: 0.15, steady: 0.5, bar: 0.06 }, ...o });

/** Grey fascia closing the edge of the upper floor. */
export function fascia(k: K, f: HeroFrame, a: number, b: number, d0: number, d1: number, h0 = G0 - 0.15, h1 = G0 + 0.4) {
  k.use(FASCIA).box(f, a, h0, d0, b, h1, d1, LEDGE);
}

/** Ground-floor glazing set back under a fascia, closed at both ends. */
export function groundBay(k: K, f: HeroFrame, a: number, b: number, d: number, back: number, seed: number, doors = false) {
  const e = d - back;
  fascia(k, f, a, b, e, d + 0.03);
  lowGlass(k, f, a, b, PLINTH, G0 - 0.15, e, seed, doors ? { room: 'lobby', see: 0.35, lit: 0.6, kelvin: 4000 } : {});
  k.use(WALL_SIDE).box(f, a, PLINTH, e, a + 0.1, G0, d, RIGHT).box(f, b - 0.1, PLINTH, e, b, G0, d, LEFT);
  if (doors && !k.lod) { const c = (a + b) / 2; door(k, f, c - 1.2, PLINTH, e, 2.2); door(k, f, c + 1.2, PLINTH, e, 2.2); }
}

/** Outline of an opening with rounded upper corners, from its left foot to its right foot. */
function archTop(a: number, b: number, h0: number, h1: number, r: number): Vec2[] {
  const p: Vec2[] = [[a, h0]], n = 4;
  for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI / 2; p.push([a + r + Math.cos(t) * r, h1 - r + Math.sin(t) * r]); }
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 - (i / n) * Math.PI / 2; p.push([b - r + Math.cos(t) * r, h1 - r + Math.sin(t) * r]); }
  p.push([b, h0]);
  return p;
}

/** Grey wall from s0 to s1 whose top follows `top`, pierced by recessed openings [a, b, height] with rounded heads. */
function pierced(k: K, f: HeroFrame, s0: number, s1: number, top: (s: number) => number, d: number, holes: [number, number, number][], depth = 1.6) {
  const strip = (a: number, b: number, lo: number) => { if (b - a > 0.01) k.poly(f, [[a, lo], [b, lo], [b, top(b)], [a, top(a)]], d); };
  let x = s0;
  for (const [a, b, h] of holes) {
    const t = PLINTH + h;
    k.use(WALL); strip(x, a, PLINTH); x = b;
    if (k.lod) { strip(a, b, t); k.use(HOLLOW).rect(f, a, PLINTH, b, t, d - 0.1); continue; }
    const O = archTop(a, b, PLINTH, t, 0.7);
    for (let i = 1; i < O.length - 2; i++) {
      const [p, q] = [O[i], O[i + 1]];
      k.poly(f, [p, q, [q[0], top(q[0])], [p[0], top(p[0])]], d);
    }
    k.use(REVEAL);
    const c: Vec2 = [(a + b) / 2, PLINTH + h / 2];
    for (let i = 0; i < O.length - 1; i++) {
      const [p, q] = [O[i], O[i + 1]], ms = c[0] - (p[0] + q[0]) / 2, mh = c[1] - (p[1] + q[1]) / 2;
      k.face([k.p(f, p[0], p[1], d), k.p(f, q[0], q[1], d), k.p(f, q[0], q[1], d - depth), k.p(f, p[0], p[1], d - depth)], [f.t[0] * ms, mh, f.t[1] * ms]);
    }
    k.use(HOLLOW).rect(f, a, PLINTH, b, t, d - depth);
    k.use(M.lamp).rect(f, a + 1.2, t - 0.7, b - 1.2, t - 0.64, d - depth + 0.03);
  }
  k.use(WALL); strip(x, s1, PLINTH);
}

type Pier = (st: [number, number, number][], d0: number, d1: number) => void;

/** Bays behind kinked piers: glazed at both ends, open below the upper storey between them. */
export function colonnade(k: K, pier: Pier) {
  const A = STREET.arcade, CG = -1.8, BACKD = A ? -5.5 : -6.5, c0 = N(COL0), cx = (i: number, r: number) => c0 + i * COLW + (r === 1 ? ((i & 1) ? 0.5 : -0.5) : 0) + (i === COLN ? -0.7 : i === 0 ? 0.7 : 0);
  const open = (i: number) => (A ? i >= 2 && i <= 4 : i === 2 || i === 3);
  if (k.lod === 2) {
    glass(k, nw, c0, N(-50), PLINTH, SOFFIT, -0.6, 160);
    k.use(BAR); for (let i = 0; i <= COLN; i++) k.rect(nw, cx(i, 0) - 0.7, PLINTH, cx(i, 0) + 0.7, SOFFIT, -0.3);
    return;
  }
  const pw = A ? 0.76 : 0.7;
  for (let i = 0; i <= COLN; i++) pier([[cx(i, 0), PLINTH, pw + 0.06], [cx(i, 1), 6.6, pw], [cx(i, 2), SOFFIT, pw]], CG - 0.05, -0.1);
  for (let i = 0; i < COLN; i++) {
    const a = c0 + i * COLW, b = a + COLW, h = i & 1 ? G0 + (A ? 0.5 : 0) : 6.6;
    const o: Partial<HeroWindow> = { reflect: 0.5, see: 1.1, grade: { gain: LOOK.glass * 1.1, chroma: 0.15, steady: 0.5, bar: 0.06 } };
    if (i === 0) { glass(k, nw, a, b, PLINTH, SOFFIT, CG, 150, { room: 'lobby', see: 0.5, lit: 0.5 }); if (!k.lod) door(k, nw, a + COLW - 2.6, PLINTH, CG); }
    else if (!open(i)) {
      if (A) { glass(k, nw, a, b, G0 + 0.4, SOFFIT, CG, 160 + i, o); groundBay(k, nw, a, b, CG, 0.9, 660 + i, i === 1); }
      else glass(k, nw, a, b, PLINTH, SOFFIT, CG, 160 + i, o);
    } else {
      glass(k, nw, a, b, G0 + 0.4, SOFFIT, CG, 160 + i, o);
      if (A) fascia(k, nw, a, b, CG - 0.1, CG + 0.04); else k.use(SPANDREL).box(nw, a, G0, CG - 0.1, b, G0 + 0.4, CG + 0.04, FRONT | TOP);
      k.use(M.soffit).box(nw, a, G0, BACKD, b, G0 + 0.1, CG + 0.04, BOT);
      pierced(k, nw, a, b, () => G0, BACKD, [[a + 1.6, b - 1.6, 2.7]], 1.2);
      k.use(WALL_SIDE);
      if (!open(i - 1)) k.box(nw, a, PLINTH, BACKD, a + 0.2, G0, CG, RIGHT);
      if (!open(i + 1)) {
        k.box(nw, b - 0.2, PLINTH, BACKD, b, G0, CG, LEFT);
        glass(k, SW(U1 - b + 0.22, V0 - CG - 0.3, V0 - BACKD + 0.3), 0, CG - BACKD - 0.6, PLINTH, G0 - 0.4, 0, 820 + i, { room: 'meeting', see: 0.6, lit: 0.4, kelvin: 3200 });
      }
      if (!k.lod) { k.use(M.lamp); for (const s of [a + 2.2, b - 2.4]) k.box(nw, s, G0 - 0.03, -3.8, s + 0.22, G0, -3.58, BOT); }
    }
    k.use(BAR).bev(nw, a, h - 0.09, CG, b, h + 0.09, -0.3, LEDGE, 0.03);
  }
  // close the end toward the passage
  k.use(WALL_SIDE).box(nw, c0, PLINTH, -7, c0 + 0.2, SOFFIT, CG, LEFT);
}

export const UNDER_D = 5;
/** Open ground floor under the folded frames: a grey wall with rounded openings that falls away under blue fins toward the corner. */
export function undercroft(k: K, deep: number, fins: (f: HeroFrame, pts: Vec2[], d: number, base: number) => void) {
  const I = UNDER_D, c = 2.5, a = N(-50), b = N(U0 + I + c), rake = b - 13;
  k.use(M.soffit).flat(U0 + 0.6, V0 + 0.6, -50, V0 + I, G0, true).flat(U0 + 0.6, V0 + I, U0 + I, 15.8 - deep, G0, true);
  const top = (s: number) => G0 - Math.max(0, (s - rake) / (b - rake)) * 1.7;
  if (k.lod === 2) k.use(WALL).rect(nw, a, PLINTH, b, G0, -I);
  else {
    pierced(k, nw, a, rake, top, -I, [[a + 1.4, a + 6.2, 2.7]]);
    pierced(k, nw, rake, b, top, -I, [[rake + 1.2, rake + 5.4, 2.2]]);
    fins(nw, [[rake, G0], [b, top(b)], [b, G0]], -I - 0.25, G0 - 3.4);
    if (!k.lod) k.use(WALL).face([k.p(nw, rake, G0, -I), k.p(nw, b, top(b), -I), k.p(nw, b, top(b), -I - 0.25), k.p(nw, rake, G0, -I - 0.25)], [0, 1, 0]);
  }
  k.use(WALL_SIDE).box(nw, a, PLINTH, -I, a + 0.2, G0, -0.8, RIGHT);
  // glazed corner and the Union Street side
  const cut = F(U0 + I + c, V0 + I, U0 + I, V0 + I + c), sw = SW(U0 + I, V0 + I + c, 15.8 - deep);
  const o: Partial<HeroWindow> = { room: 'meeting', see: 0.5, kelvin: 3200, grade: { gain: LOOK.glass * 0.85, chroma: 0.15, steady: 0.5, bar: 0.06 } };
  glass(k, cut, 0, cut.len, PLINTH, G0, 0, 801, { ...o, lit: 0.6 });
  if (STREET.arcade) {
    // the Union Street entrance stands forward of the rest, under a fascia
    const e = 9.5, E = 2.4, vest = SW(U0 + E, V0 + I + c, V0 + I + c + e), ret = NW(U0 + E, U0 + I, V0 + I + c);
    k.use(WALL).rect(ret, 0, PLINTH, ret.len, G0);
    lowGlass(k, vest, 0, e, PLINTH, G0 - 0.15, 0, 810, { room: 'lobby', see: 0.4, lit: 0.6, kelvin: 4000 });
    fascia(k, vest, 0, e, -0.2, 0.06);
    if (!k.lod) { door(k, vest, 3.4, PLINTH, 0, 2.2); door(k, vest, 5.8, PLINTH, 0, 2.2); }
    const rest = SW(U0 + E, V0 + I + c + e, 15.8 - deep);
    pierced(k, rest, 0, rest.len, () => G0, 0, [[1.5, 6.5, 2.7]], 1.4);
    fascia(k, rest, 0, rest.len, -0.2, 0.06);
  } else {
    const n = 3, w = sw.len / n;
    for (let i = 0; i < n; i++) glass(k, sw, i * w, (i + 1) * w, PLINTH, G0, 0, 810 + i, { ...o, lit: i === 1 ? 0 : 0.6 });
    if (!k.lod) door(k, sw, w / 2, PLINTH, 0, 2.4);
  }
  k.use(WALL_SIDE).rect(nw, N(-50), G0, N(U0 + 1), 5.4, -(15.8 - deep - V0));
}

/** Tenant sign on the panel between the arms of a V column. */
export function vSign(k: K, f: HeroFrame, s: number, hm: number, ht: number, d: number) {
  if (k.lod === 2) return;
  const y = lerp(hm, ht, 0.55);
  k.sign(f, s - 1.25, y - 0.36, s + 2.0, y + 0.36, d, { text: 'NATIXIS', color: '#2e2c36', glow: 0.4, font: 'sans', weight: 700 });
  if (k.lod) return;
  k.use(coat('#7a4a78', 0.5, 0, { bounce: 0.8, glow: 0.4, glowColor: '#c890c0' }));
  k.ribbon(f, [[s - 2.15, y - 0.1], [s - 1.95, y + 0.12], [s - 1.8, y + 0.05], [s - 1.6, y + 0.25], [s - 1.4, y + 0.3]], 0.16, d, d + 0.01, false);
  k.ribbon(f, [[s - 1.95, y - 0.3], [s - 1.75, y - 0.15], [s - 1.6, y + 0.05]], 0.12, d, d + 0.01, false);
}

const FRIT = ['#4c565c', '#566066', '#465056'].map((t) => coat(t as Hex, 0.4, 0.1, { detail: 0.1, wear: 0, bounce: 0.6 }));
/** Hexagonal frit printed on the lobby glazing, thinning toward the soffit. */
function frit(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number) {
  if (k.lod) return;
  const r = rng('frit' + a), A = 0.42, B = 0.34, C = 0.2, p = 4 * A - 2 * C;
  for (let j = 0, h = h0 + B; h < h1; j++, h += B) for (let s = a + (j & 1) * p / 2; s < b + A; s += p) {
    const t = (h - h0) / (h1 - h0), edge = Math.min(1, (b - s) / 3);
    if (!r.chance((0.75 - t * 0.6) * edge)) continue;
    const q = clipRect(hex(s, h, A - 0.03, B - 0.03, C), a, h0, b, h1);
    if (q.length) k.use(r.pick(FRIT)).poly(f, q, d + 0.015);
  }
}

/** Lobby front over a low wall of hexagonal tiles pierced by doorways. */
export function entrance(k: K, s0: number, s1: number, wall1: number, d: number) {
  const top = PLINTH + 3.0, n = Math.round((s1 - s0) / 9), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) lobbyGlass(k, nw, s0 + i * w, s0 + (i + 1) * w, PLINTH, SOFFIT, d, 140 + i);
  if (!k.lod) {
    k.use(M.frame).box(nw, wall1, top - 0.04, d, s1, top + 0.05, d + 0.08, LEDGE);
    for (let s = wall1 + 3.6; s < s1 - 1; s += 3.6) k.box(nw, s - 0.03, PLINTH, d, s + 0.03, SOFFIT, d + 0.1, FIN);
    for (let s = s0 + 6; s < s1; s += 12) k.light(k.p(nw, s, SOFFIT - 1.5, d + 1.5), '#f4f0e6', 0.6, 13);
  }
  frit(k, nw, s0 + 4, wall1, top, SOFFIT - 0.3, d);
  const doors = [s0 + 8, s0 + 15.5, wall1 - 3.5];
  let x = s0;
  for (const c of doors) { hexWall(k, nw, x, c - 1.3, PLINTH, top, d + 0.15); x = c + 1.3; hexWall(k, nw, c - 1.3, c + 1.3, PLINTH + 2.85, top, d + 0.15); }
  hexWall(k, nw, x, wall1, PLINTH, top, d + 0.15);
  if (!k.lod) {
    k.use(M.greyDark).box(nw, s0, top - 0.05, d, wall1, top, d + 0.15, TOP).box(nw, wall1 - 0.05, PLINTH, d, wall1, top, d + 0.15, RIGHT);
    for (const c of doors) { k.use(M.frame).reveal(nw, c - 1.3, PLINTH, c + 1.3, PLINTH + 2.85, d, d + 0.15); door(k, nw, c, PLINTH, d + 0.02, 2.4); }
  }
}

/** Passage through the podium: glazing beside the lobby and a glazed screen across its far end. */
export function passage(k: K, pa: number, pb: number, gd: number) {
  const v0 = V0 - gd, v1 = 8.8, far = 6;
  const side = SW(pb, v0, far), back = NE(pa, V0 + 7, far);
  lobbyGlass(k, side, 0, 6, PLINTH, SOFFIT, 0, 830, { lit: 0.5 });
  glass(k, side, 6, side.len, PLINTH, SOFFIT, 0, 831, { room: 'meeting', lit: 0, reflect: 0.6, see: 0.6 });
  k.use(painted('fins2', LOOK.blue, { bounce: 0.5, glow: 0.4, glowColor: WARM }));
  if (k.lod === 2) k.use(M.blueBack).rect(back, 0, PLINTH, back.len, SOFFIT);
  else k.strip(back, [0, 0], [back.len, 0], PLINTH, SOFFIT);
  // the far end: glazing under a grey head, so the opening reads as a covered way
  const end = NW(pa, pb, far);
  glass(k, end, 0, end.len, PLINTH, 6.2, 0, 840, { room: 'meeting', see: 0.8, lit: 0.6, kelvin: 3200, grade: { gain: LOOK.glass * 1.3, chroma: 0.15, steady: 0.5, bar: 0.06 } });
  k.use(WALL).rect(end, 0, 6.2, end.len, SOFFIT, 0.05);
  k.use(WALL).rect(SE(pa, pb, far + 0.2), 0, 0, pb - pa, SOFFIT);
  k.use(WALL).rect(NE(pb + 0.1, far, v1), 0, 0, v1 - far, SOFFIT);
  if (k.lod === 2) return;
  k.use(M.lamp); if (!k.lod) for (let u = pa + 3; u < pb - 1; u += 4) k.flat(u, V0 + 2, u + 0.15, far - 1, SOFFIT - 0.03, true);
  k.light(k.w(-1, SOFFIT - 1.5, 0), '#ffe8d0', 1.0, 16);
}

/** A flat canopy slab on slim posts. */
function slab(k: K, s0: number, s1: number, h: number, d0: number, d1: number, t: number, foot: number, posts: number) {
  k.use(CANOPY).bev(nw, s0, h, d0, s1, h + t, d1, FIN | BACK, 0.04);
  k.use(CANOPY_TOP).box(nw, s0, h, d0, s1, h + t, d1, TOP);
  k.use(CANOPY_UNDER).box(nw, s0, h, d0, s1, h + t, d1, BOT);
  if (k.lod === 2) return;
  k.use(CANOPY);
  for (let i = 0; i < posts; i++) {
    const s = lerp(s0 + 1.2, s1 - 1.2, posts > 1 ? i / (posts - 1) : 0.5);
    k.box(nw, s - 0.1, foot, d1 - 0.7, s + 0.1, h, d1 - 0.5, FIN | BACK);
  }
  if (k.lod) return;
  k.use(M.lamp); for (let s = s0 + 2.5; s < s1 - 1.5; s += 4.5) k.box(nw, s, h - 0.03, (d0 + d1) / 2, s + 1.2, h, (d0 + d1) / 2 + 0.15, BOT);
}

/** North-east end: louvres at the foot of the fin descent, a long canopy and the dark name wall. */
export function endFront(k: K, s0: number, out0: number, foot: number, path: Vec2[], bw: number) {
  // horizontal louvres over the lowest stretch of the descent
  const [a, b] = path, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, o = bw / 2 - 0.1;
  const E = (h: number, g: number): Vec3 => { const c = a[0] + ((h - a[1]) / uy) * ux; return [c + (g * o) / uy, h, -0.04]; };
  if (k.lod < 2) k.use(LOUVRE).skin(nw, [E(PLINTH, -1), E(PLINTH, 1), E(5.6, 1), E(5.6, -1)]);
  // glazed back wall of the walkway under a dark head
  k.use(SPANDREL).rect(nw, s0, PLINTH, out0, 5.6, -5);
  const n = 2, w = (out0 - s0) / n;
  for (let i = 0; i < n; i++) glass(k, nw, s0 + i * w, s0 + (i + 1) * w, PLINTH, 4.8, -4.95, 850 + i, { room: 'meeting', see: 0.6, lit: 0.4, kelvin: 3500, grade: { gain: LOOK.glass, chroma: 0.15, steady: 0.5, bar: 0.06 } });
  k.use(SPANDREL).box(nw, s0, 5.4, -0.4, out0, 5.7, 0.1, LEDGE);
  // name wall at the end of the walkway
  k.use(SIGNWALL).box(nw, s0 + 0.8, PLINTH, -2.6, s0 + 8.5, PLINTH + 1.9, -2.2, FIN | TOP | BACK);
  if (k.lod < 2) k.sign(nw, s0 + 1.4, PLINTH + 0.6, s0 + 7.9, PLINTH + 1.5, -2.17, { text: 'UIC Building', color: '#d8d8d6', glow: 0.9, font: 'sans', weight: 500 });
  // one long canopy over the walkway, reaching past the foot of the descent
  const out = STREET.arcade ? 4.2 : 4.0, t = 0.32;
  slab(k, s0 + 0.5, out0, 4.4, -0.2, out, t, VERGE, 4);
  slab(k, out0, foot + 4, 4.4, 0.35, out, t, VERGE, 2);
}

/** Grey stone facing on the street side of the plinth. */
export function plinthFace(k: K, a: number, b: number) {
  if (k.lod === 2) return;
  k.use(painted('plinth', '#8a8884', { bounce: 0.5 })).strip(nw, [N(b), 0.83], [N(a), 0.83], -0.5, PLINTH, N(b));
  k.use(STONE).box(nw, N(b), PLINTH - 0.08, 0.5, N(a), PLINTH + 0.01, 0.86, FRONT | TOP);
}

/** Steel railing with horizontal rails, or close vertical bars. */
export function balustrade(k: K, f: HeroFrame, s0: number, s1: number, h: number, d: number, bars = false) {
  if (k.lod === 2) return;
  k.use(STEEL).box(f, s0, h + 1.02, d - 0.03, s1, h + 1.08, d + 0.03, LEDGE | BACK);
  if (k.lod) return;
  if (!bars) for (const o of [0.3, 0.55, 0.8]) k.box(f, s0, h + o, d - 0.02, s1, h + o + 0.04, d + 0.02, FRONT | TOP);
  else k.box(f, s0, h + 0.1, d - 0.02, s1, h + 0.14, d + 0.02, FRONT | TOP);
  const n = Math.max(1, Math.round((s1 - s0) / 2.4)), len = (s1 - s0) / n;
  const strip = k.mod(`bal${bars ? 'v' : 'h'}${len.toFixed(2)}`, (q) => {
    q.use(STEEL).box(L0, -0.03, 0, -0.03, 0.03, 1.05, 0.03, FIN);
    if (bars) for (let s = 0.24; s < len - 0.1; s += 0.24) q.rect(L0, s - 0.015, 0.12, s + 0.015, 1.03, 0);
  });
  for (let i = 0; i < n; i++) k.place(strip, f, s0 + i * len, h, d);
}

/** Dark planters for the trees the vegetation system draws. */
export function pots(k: K) {
  if (k.lod === 2) return;
  for (const p of POTS) {
    const s = N(p.u), d = V0 - p.v;
    k.use(POT).bev(nw, s - 0.6, PLINTH, d - 0.6, s + 0.6, PLINTH + POT_H, d + 0.6, FIN | TOP | BACK, 0.03);
    if (!k.lod) k.use(M.soil).box(nw, s - 0.53, PLINTH + POT_H, d - 0.53, s + 0.53, PLINTH + POT_H + 0.01, d + 0.53, TOP);
  }
}
