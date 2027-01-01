// The 1985 curtain wall: narrow bays, two near-equal rows per storey, dark capping.
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { Rng, hashStr } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { BAY, GLASS, P, REFLECT, S, SPANDREL_GLASS, SPANDREL_REFLECT, SPLIT, TUNE, bx, paneWin, pn, rc, roomWin, tenant } from './kit';
import type { C, Tenant } from './kit';
import { NL, isOn, relight, repane, sheen } from './night';

/** One facade run: a straight or faceted polyline cut into bays. */
export interface Run { pts: Vec2[]; id: number; detail: 0 | 1 | 2; bays?: number; /** shaded recess */ shade?: boolean; /** dimmer glazing in a recess */ dim?: boolean; /** the flank of the drum, which mirrors the towers behind */ flank?: boolean }
interface Bay { f: HeroFrame; s0: number; s1: number }
interface Seg { f: HeroFrame; n: number; first: number; /** smoothed normals at both ends of a curved run */ sm?: [Vec3, Vec3] }

function split(run: Run): { segs: Seg[]; bays: Bay[] } {
  const segs: Seg[] = [], bays: Bay[] = [];
  for (let i = 0; i + 1 < run.pts.length; i++) {
    const f = frameOn(run.pts[i], run.pts[i + 1]);
    const n = run.bays && run.pts.length === 2 ? run.bays : Math.max(1, Math.round(f.len / BAY));
    segs.push({ f, n, first: bays.length });
    for (let k = 0; k < n; k++) bays.push({ f, s0: (f.len * k) / n, s1: (f.len * (k + 1)) / n });
  }
  if (segs.length > 2) {
    const avg = (a: HeroFrame, b: HeroFrame): Vec3 => { const x = a.n[0] + b.n[0], z = a.n[1] + b.n[1], l = Math.hypot(x, z); return [x / l, 0, z / l]; };
    segs.forEach((g, i) => { g.sm = [avg(segs[Math.max(0, i - 1)].f, g.f), avg(g.f, segs[Math.min(segs.length - 1, i + 1)].f)]; });
  }
  return { segs, bays };
}

export interface Stack { h0: number; pitch: number; floors: number; floor0: number }

const MW = 0.045, MD = 0.035; // half width and projection of the capping
export const CAPPING = MW * 2;
/** Modelled capping, handed to the filtered grid once it is too thin on screen. */
const CAP: HeroSurface = { ...S.frame, mullion: true };

/** Opaque spandrel glazing, shaded like the vision glass so reflections run across both. */
const SPANDREL: HeroWindow = { room: 'dark', tint: SPANDREL_GLASS, lit: 0, reflect: SPANDREL_REFLECT, depth: 0.3, seed: 7 };
const FLANK: HeroWindow = { ...SPANDREL, reflect: TUNE.side * 0.8 };
/** Curved glazing mirrors less, so reflected towers do not break into stripes. */
const CURVED: HeroWindow = { ...SPANDREL, reflect: SPANDREL_REFLECT * TUNE.drum, see: 1.4 };
const SHADED: HeroWindow = { ...SPANDREL, reflect: 0.1 };
const DIM: HeroWindow = { ...SPANDREL, tint: '#12343c', reflect: 0.18 };

/** Glazing whose reflections run smoothly around the drum. */
function glaze(m: C['m'], g: Seg, s0: number, h0: number, s1: number, h1: number, w: HeroWindow, d = 0) {
  const i = m.pos.length;
  pn(m, g.f, s0, h0, s1, h1, d, w);
  if (!g.sm || m.pos.length === i) return;
  const [A, B] = g.sm;
  [s0, s1, s1, s0].forEach((s, k) => {
    const t = s / g.f.len, x = A[0] + (B[0] - A[0]) * t, z = A[2] + (B[2] - A[2]) * t, l = Math.hypot(x, z);
    m.nrm[i + k * 3] = x / l; m.nrm[i + k * 3 + 2] = z / l;
  });
}
const spandrel = (m: C['m'], g: Seg, s0: number, h0: number, s1: number, h1: number, bars?: [number, number], base = SPANDREL) =>
  glaze(m, g, s0, h0, s1, h1, bars ? { ...base, bars, frameColor: S.capping.tint } : base);

/** Slim, shallow capping with softened shoulders. */
function mullion(c: C, f: HeroFrame, s: number, h0: number, h1: number, fine: boolean) {
  const m = c.m, a = MW, b = MW * 0.75, d = MD;
  if (!fine) { bx(m, f, s - a, h0, 0, s + a, h1, d, 13); return; }
  const n = (k: number): Vec3 => { const x = f.n[0] + f.t[0] * k, z = f.n[1] + f.t[1] * k, l = Math.hypot(x, z); return [x / l, 0, z / l]; };
  const strip = (s0: number, d0: number, k0: number, s1: number, d1: number, k1: number) =>
    m.raw([P(f, s0, h0, d0), P(f, s1, h0, d1), P(f, s1, h1, d1), P(f, s0, h1, d0)], [n(k0), n(k1), n(k1), n(k0)], [[s0, h0], [s1, h0], [s1, h1], [s0, h1]], [0, 1, 2, 0, 2, 3]);
  strip(s - a, 0, -3, s - b, d, -0.15); strip(s - b, d, -0.15, s + b, d, 0.15); strip(s + b, d, 0.15, s + a, 0, 3);
}
function transom(c: C, f: HeroFrame, h: number, t: number, d: number) { bx(c.m, f, 0, h - t, 0, f.len, h + t, d, 49); }

const GROUP = 4;

export function curtain(c: C, run: Run, st: Stack) {
  const m = c.m, { segs, bays } = split(run), N = bays.length;
  const groups = Math.max(1, Math.round(N / GROUP));
  const gOf = (i: number) => Math.min(groups - 1, Math.floor((i * groups) / N));
  const g0 = (g: number) => Math.ceil((g * N) / groups), g1 = (g: number) => (g === groups - 1 ? N : g0(g + 1));
  const key = (g: number) => run.id * 40 + g;
  const top = st.h0 + st.pitch * st.floors, sp = run.shade ? SHADED : run.dim ? DIM : run.flank ? FLANK : segs.length > 2 ? CURVED : SPANDREL;
  const along = (g: number) => (g + 0.5) / groups;
  const curved = segs.length > 2;
  /** Faces turned toward the lit waterfront catch more of the city's light, which rounds the drum at night. */
  const facing = (f: HeroFrame) => (curved ? 1 - NL.turn + NL.turn * 2 * Math.max(0, f.n[0] * NL.lx + f.n[1] * NL.lz) ** 2 : run.id >= 20 ? NL.psheen : 1);
  /** The room as laid out by day; its blinds stay in place in unlit rooms. */
  const day = (fl: number, g: number, t: Tenant): HeroWindow => {
    const w = roomWin(fl, key(g), t, along(g));
    if (run.flank) return { ...w, reflect: TUNE.side, blind: w.lit ? w.blind : 0 };
    if (segs.length > 2) return { ...w, reflect: REFLECT * TUNE.drum, see: 1.1 };
    return run.shade ? { ...w, lit: 0, blind: 0, reflect: 0.1 } : run.dim ? { ...w, tint: DIM.tint, reflect: 0.18, blind: 0, lit: w.lit * 0.7 } : w;
  };
  const win = (fl: number, g: number, t: Tenant): HeroWindow => {
    const w = day(fl, g, t);
    if (run.shade) return w;
    const n = relight(w, run.id, fl, along(g));
    return run.dim ? { ...n, lit: +(n.lit * 0.7).toFixed(2) } : n;
  };
  if (run.shade && c.lod) { m.use(S.slot); for (const sg of segs) rc(m, sg.f, 0, st.h0, sg.f.len, top); return; }
  /** Visit each room's share of a segment. */
  const each = (sg: Seg, fn: (g: number, i: number, e: number) => void) => {
    for (let i = sg.first; i < sg.first + sg.n;) { const g = gOf(i), e = Math.min(g1(g), sg.first + sg.n); fn(g, i, e); i = e; }
  };

  if (c.lod === 2) {
    for (const sg of segs) {
      glaze(m, sg, 0, st.h0, sg.f.len, top, { room: 'office', tint: GLASS, lit: 0, blind: 0.35, reflect: REFLECT, seed: run.id, cell: [BAY * GROUP, st.pitch], litShare: 0, bars: [GROUP, 2], frame: [0, 0.3], frameColor: '#2c4a52' });
      // Keep the lit clusters where LOD0 has them.
      for (let k = 0; k < st.floors; k++) {
        const t = tenant(st.floor0 + k, run.id), h = st.h0 + k * st.pitch;
        each(sg, (g, i, e) => { const w = win(st.floor0 + k, g, t); if (isOn(w)) glaze(m, sg, bays[i].s0, h + st.pitch * SPLIT, bays[e - 1].s1, h + st.pitch, w, 0.06); });
      }
    }
    return;
  }

  for (let k = 0; k < st.floors; k++) {
    const fl = st.floor0 + k, t = tenant(fl, run.id), h = st.h0 + k * st.pitch, hm = h + st.pitch * SPLIT, h1 = h + st.pitch;
    const wins = Array.from({ length: groups }, (_, g) => win(fl, g, t)), days = Array.from({ length: groups }, (_, g) => day(fl, g, t));
    const r = new Rng(hashStr(`cq20-p-${run.id}-${fl}`));
    for (const sg of segs) {
      if (c.lod === 1 || run.detail === 0) {
        spandrel(m, sg, 0, h, sg.f.len, hm, [sg.n, 1], sheen(sp, run.id, fl, (sg.first + sg.n / 2) / N, facing(sg.f)));
        each(sg, (g, i, e) => glaze(m, sg, bays[i].s0, hm, bays[e - 1].s1, h1, { ...wins[g], bars: [e - i, 1], frameColor: S.capping.tint }));
        continue;
      }
      each(sg, (g, i0, e) => {
        const w = wins[g], n = g1(g) - g0(g);
        for (let i = i0; i < e; i++) {
          const b = bays[i];
          spandrel(m, sg, b.s0, h, b.s1, hm, undefined, run.shade ? sp : sheen(sp, run.id, fl, along(g), facing(sg.f)));
          // An explicit crop keeps each pane's own blind height inside one shared room.
          const u = i - g0(g);
          const d0 = run.shade ? w : paneWin(days[g], r);
          const pw = run.shade ? w : repane({ ...d0, lit: w.lit, kelvin: w.kelvin }, run.id * 100000 + fl * 1000 + i);
          glaze(m, sg, b.s0, hm, b.s1, h1, { ...pw, crop: [u / n, 0, (u + 1) / n, 1] });
        }
      });
    }
  }
  if (c.lod || !run.detail) return;
  m.use(CAP);
  const fine = run.detail === 2;
  for (const sg of segs) {
    for (let k = 0; k <= st.floors; k++) {
      const h = st.h0 + k * st.pitch;
      transom(c, sg.f, h, 0.07, MD * 0.8);
      if (k < st.floors) transom(c, sg.f, h + st.pitch * SPLIT, 0.04, MD * 0.7);
    }
    for (let i = 0; i < sg.n; i++) mullion(c, sg.f, (sg.f.len * i) / sg.n, st.h0, top, fine);
    if (sg === segs[segs.length - 1]) mullion(c, sg.f, sg.f.len, st.h0, top, fine);
  }
}

/** Opaque rows of the same curtain wall, used for the crown and parapet bands. */
export function screen(c: C, run: Run, h0: number, h1: number, rows: number) {
  const m = c.m, { segs } = split(run), p = (h1 - h0) / rows;
  for (const sg of segs) {
    const base = run.flank ? FLANK : segs.length > 2 ? CURVED : SPANDREL;
    spandrel(m, sg, 0, h0, sg.f.len, h1, [sg.n, rows], run.id < 20 ? { ...base, lit: +(NL.sheen * 0.7).toFixed(3), kelvin: 7000 } : base);
    if (c.lod || !run.detail) continue;
    m.use(CAP);
    for (let k = 1; k < rows; k++) transom(c, sg.f, h0 + k * p, 0.04, MD * 0.75);
    for (let i = 0; i <= sg.n; i++) mullion(c, sg.f, (sg.f.len * i) / sg.n, h0, h1, run.detail === 2);
  }
}
