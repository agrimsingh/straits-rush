// MAS Building, 10 Shenton Way (RSP, 1985): a rose granite monolith. Each face is a deep frame around finned
// glazing, closed at the top by two free-standing bands and a heavy cap.
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { shadeHex } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { at, back, flat, Grid, OWN, roomAt, S, side } from './kit';
import type { K, Tenancy } from './kit';
import { LOOK } from './look';

/** s runs north-east along Shenton Way, d points at the road. */
export const MAS_GRID = new Grid(frameOn([-710.6, 964.4], [-664.2, 910.7]));
export const MAS_PLAN = { s0: 1, s1: 70, d0: -48.2, d1: -1.2 };
export const MAS_TOP = 103.8;
const CAP = 96.6, B2: [number, number] = [90.6, 93.2], B1: [number, number] = [85.2, 87.8];
const FOOT = 9, STOREY = 3.46, FLOORS = 22, HEAD = FOOT + FLOORS * STOREY; // 85.12
const EDGE = 2.2, DEEP = 3.2, PIER = 13.5;

const L = LOOK.mas;
const lift = (k = 1): Partial<HeroSurface> => ({ glow: +(L.lift * k).toFixed(4), glowColor: L.liftColor });
const stone = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface =>
  S('granite', tint, { rough: 0.6, detail: 0.3, wear: 0.15, weather: 0.6, bounce: L.bounce, ...lift(), ...o });
const J: [number, number, number, number] = [1.5, 1.73, 0.02, 0.35];
const M = {
  clad: stone(L.clad, { joints: J }),
  clad2: stone(shadeHex(L.clad, 0.97), { joints: J }),
  plain: stone(L.clad),
  pier: stone(shadeHex(L.clad, 0.95), { ...lift(0.85) }),
  core: stone(shadeHex(L.clad, 0.88), { ...lift(0.6) }),
  inner: stone(shadeHex(L.clad, L.recess + 0.2), { bounce: L.bounce + 0.1, ...lift(0.25) }),
  fin: stone(shadeHex(L.clad, 0.95), { bounce: L.bounce + 0.1, ...lift(0.75) }),
  // A low, nearly neutral light in the slots under the cap.
  crownIn: stone(shadeHex(L.clad, L.recess), { bounce: L.bounce + 0.1, glow: L.crown, glowColor: '#f6e6d6' }),
  crownBack: stone(shadeHex(L.clad, L.recess * 0.8), { bounce: L.bounce, glow: L.crown * 0.5, glowColor: '#f6e6d6' }),
  dark: S('paint', '#262224', { rough: 0.9, detail: 0.1, ao: 0.6 }),
  roof: S('roof', '#7c7476', { wear: 0.4 }),
  plant: S('panel', '#8e8a8a', { rough: 0.6, wear: 0.3 }),
};
const TEN: Tenancy = { seed: 17, share: L.share, kelvins: [4000, 4400, 4800, 5200, 3800], level: L.level, blinds: 0.1 };
const glass = (o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office', tint: L.glass, lit: 0, reflect: L.reflect, depth: 6, crop: OWN, ...o });

/** Glazing behind fins or in a slot. Each lit stretch is its own pane, so the lights stay crisp at mid distance. */
function glazing(k: K, f: HeroFrame, s0: number, s1: number, d: number, u0: number, per: number, fins: number) {
  const { m, lod, g } = k, w = s1 - s0;
  const y0 = g + FOOT, y1 = g + HEAD;
  if (lod === 2) {
    m.pane(f, s0, y0, s1, y1, d, glass({ lit: L.level * 0.8, kelvin: 4500, cell: [Math.min(w, 2.6), STOREY], litShare: L.share, frame: [fins ? 0.35 : 0.1, 0.3], frameColor: shadeHex(L.clad, 0.8), seed: Math.round(u0 + s0) }));
    return;
  }
  const n = Math.max(1, Math.round(w / (lod === 0 ? 1.3 : 2.4))), p = w / n;
  const grp = Math.max(1, Math.round((lod === 0 ? 2.6 : 2.4) / p)), deep = lod === 0 ? fins : fins * 0.45;
  for (let fl = 0; fl < FLOORS; fl++) {
    const h = y0 + fl * STOREY;
    for (let j = 0; j < n; j += grp) {
      const e = Math.min(n, j + grp), a = s0 + j * p, b = s0 + e * p, r = roomAt(TEN, fl, u0 + (a + b) / 2, per);
      m.pane(f, a, h, b, h + STOREY, d, glass({
        lit: r.lit, kelvin: r.kelvin, blind: r.blind, seed: r.seed, room: 'office-open',
        frame: [0.04, 0.26], frameColor: shadeHex(L.clad, 0.5),
      }));
    }
  }
  if (fins) {
    m.use(M.fin);
    const t = lod === 0 ? 0.2 : 0.26;
    for (let j = 1; j < n; j++) { const c = s0 + j * p; m.box(f, c - t, y0, d, c + t, y1, d + deep, 13); }
  }
}

/** Solid pier standing in the recess, from the foot up through the lower slot. */
function pier(k: K, f: HeroFrame, s0: number, s1: number, front: number, top: number, face: HeroSurface = M.pier) {
  const { m, lod, g } = k;
  m.use(lod === 2 ? M.plain : face);
  if (lod === 2) { m.rect(f, s0, g + FOOT, s1, g + top, front); return; }
  m.rect(f, s0, g + FOOT, s1, g + top, front);
  m.use(M.inner); side(m, f, s0, g + FOOT, g + top, -DEEP, front, -1); side(m, f, s1, g + FOOT, g + top, -DEEP, front, 1);
}

/** Frame, cap and the two bands shared by every face. */
function frame(k: K, f: HeroFrame, a: number, b: number, open: boolean) {
  const { m, lod, g } = k, len = f.len, top = g + MAS_TOP, cap = g + CAP;
  const C = lod === 2 ? M.plain : M.clad;
  m.use(C);
  m.rect(f, 0, g - 0.5, a, cap); m.rect(f, b, g - 0.5, len, cap); m.rect(f, 0, cap, len, top);
  m.rect(f, a, g - 0.5, b, g + FOOT);
  if (lod === 2) {
    m.use(M.dark); m.rect(f, a, g + HEAD, b, cap, -1);
    m.use(C); for (const [h0, h1] of [B1, B2]) m.rect(f, a, g + h0, b, g + h1, -0.6);
    return;
  }
  m.use(M.inner); side(m, f, a, g + FOOT, cap, -DEEP - (open ? 3 : 0), 0, 1); side(m, f, b, g + FOOT, cap, -DEEP - (open ? 3 : 0), 0, -1);
  m.use(M.plain); flat(m, f, a, b, -DEEP, 0, g + FOOT);
  const deep = open ? DEEP + 3 : DEEP;
  m.use(M.crownIn); flat(m, f, a, b, -deep, 0, cap, true);
  for (const [h0, h1] of [B1, B2]) {
    m.use(M.clad); m.rect(f, a, g + h0, b, g + h1, -0.7);
    m.use(M.plain); flat(m, f, a, b, -1.9, -0.7, g + h1);
    m.use(M.crownIn); flat(m, f, a, b, -1.9, -0.7, g + h0, true);
  }
}

function endFace(k: K, f: HeroFrame, u0: number, per: number) {
  const { m, lod, g } = k, len = f.len, a = EDGE, b = len - EDGE, W = b - a;
  frame(k, f, a, b, false);
  // Half layout from the edge inward, as shares of the opening: fins, pier, slot, pier, slit, then the core.
  const seq: [string, number][] = [['fin', 0.2], ['pier', 0.075], ['slot', 0.05], ['pier', 0.065], ['slit', 0.025]];
  const parts: [string, number, number][] = [];
  let t = 0;
  for (const [kind, w] of seq) { parts.push([kind, t, t + w], [kind, 1 - t - w, 1 - t]); t += w; }
  parts.push(['core', t, 1 - t]);
  for (const [kind, t0, t1] of parts) {
    const s0 = a + t0 * W, s1 = a + t1 * W;
    if (kind === 'fin') glazing(k, f, s0, s1, -DEEP + 0.6, u0, per, 1.1);
    else if (kind === 'slot') glazing(k, f, s0, s1, -DEEP, u0, per, 0);
    else if (kind === 'slit') { m.use(M.dark); m.rect(f, s0, g + FOOT, s1, g + HEAD, -DEEP); }
    else pier(k, f, s0, s1, kind === 'core' ? -2.2 : -1.2, kind === 'core' ? HEAD : B2[0], kind === 'core' ? M.core : M.pier);
  }
  if (lod < 2) {
    m.use(M.crownBack); m.rect(f, a, g + HEAD, b, g + CAP, -DEEP);
    if (lod === 0) for (let s = a + 4; s < b; s += 9) m.light({ pos: at(f, s, g + B2[1] + 0.4, -2.4), color: '#f6e6d6', intensity: 0.4, range: 8, spill: false });
  }
}

function longFace(k: K, f: HeroFrame, u0: number, per: number) {
  const { m, lod, g } = k, a = PIER, b = f.len - PIER;
  frame(k, f, a, b, true);
  glazing(k, f, a, b, -DEEP, u0, per, 1.2);
  if (lod === 2) return;
  const deep = DEEP + 3;
  // Executive floor glazing between the bands; the upper slot is an open pergola.
  m.use(M.inner); m.rect(f, a, g + HEAD, b, g + B1[1], -DEEP);
  const n = Math.round((b - a) / 4.3), w = (b - a) / n;
  for (let j = 0; j < n; j++) {
    const r = roomAt(TEN, FLOORS + 1, u0 + a + j * w, per);
    m.pane(f, a + j * w, g + B1[1], a + (j + 1) * w, g + B2[1], -DEEP, glass({ tint: '#5a6666', lit: r.lit, kelvin: 4000, seed: 30 + j, bars: [3, 1], frameColor: '#4a4040' }));
  }
  m.use(M.plain); flat(m, f, a, b, -deep, -DEEP, g + B2[1]);
  m.use(M.crownBack); m.rect(f, a, g + B2[1], b, g + CAP, -deep);
  m.use(M.inner);
  for (let j = 1; j < n; j++) { const c = a + j * w; m.box(f, c - 0.4, g + B2[1], -deep, c + 0.4, g + B2[1] + 1.1, -1.9, 13 | 16); }
  if (lod === 0) for (let s = a + 5; s < b; s += 10) m.light({ pos: at(f, s, g + B2[1] + 0.5, -3.5), color: '#f6e6d6', intensity: 0.4, range: 8, spill: false });
}

const PODIUM: Vec2[] = [[-751, 935.4], [-710.7, 970.7], [-705.9, 969.6], [-670.9, 928], [-671.8, 924.3], [-675.5, 922], [-711, 962.5], [-748, 931.5]];

export function mas(k: K) {
  const { m, lod, g } = k, P = MAS_PLAN, G = MAS_GRID;
  const faces = G.faces(P.s0, P.s1, P.d0, P.d1), per = faces.reduce((s, f) => s + f.len, 0);
  let u = 0;
  faces.forEach((f, i) => {
    if (i % 2) endFace(k, f, u, per); else longFace(k, f, u, per);
    u += f.len;
    if (lod < 2) { m.use(M.plain); flat(m, f, 0, f.len, -0.6, 0, g + MAS_TOP); back(m, f, 0.6, g + MAS_TOP - 1.5, f.len - 0.6, g + MAS_TOP, -0.6); }
  });
  m.use(M.roof); m.cap(G.ring(P.s0, P.s1, P.d0, P.d1), g + MAS_TOP - (lod < 2 ? 1.5 : 0));
  // Low podium wrapping the south and east sides.
  m.use(lod === 2 ? M.plain : M.clad2); m.prism(PODIUM, g - 0.5, g + 14.4);
  if (lod < 2) {
    m.use(M.plant); m.box(G.f, 25, g + MAS_TOP - 1.5, -32, 45, g + MAS_TOP - 0.2, -18, 31);
    // Entrance glazing on the north-east end.
    const f = faces[1];
    m.pane(f, f.len * 0.3, g, f.len * 0.7, g + 6, 0.05, { room: 'lobby', tint: '#6a5a54', lit: 0.6, kelvin: 3200, bars: [10, 2], frameColor: '#3a3030', reflect: 0.3 });
  }
}
