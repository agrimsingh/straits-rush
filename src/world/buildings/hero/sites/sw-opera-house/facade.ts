// Upper storeys: arched windows in groups of three, cantilevered balcony, deep eaves and zig-zag downpipes.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { dir, OUT, OUTB, turn, type Kit } from './kit';
import { BALC, DARK, DECK, EAVE, L2, L3, lamp, LOUVRE, PIPE, roofAt, SHUTTER, TIMBER_PAINTED, TIMBER_SOFFIT, TOP, TRIM, WALL, WALL_HEX, WALL_TINTS, worn } from './look';

interface Arch { w: number; h: number; rise: number; seg: number; rec: number }
const LOW: Arch = { w: 1.3, h: 2.2, rise: 0.45, seg: 6, rec: 0.24 };
const HIGH: Arch = { w: 1.3, h: 2.2, rise: 0.62, seg: 8, rec: 0.26 };
const SILL2 = L2 + 0.5, SILL3 = L3 + 0.12;
const GLASS: HeroWindow = { room: 'home', lit: 0, kelvin: 2900, reflect: 0.3, depth: 5 };

/** Point on an arch of half-span w/2 springing at h, t in 0..1 left to right, grown outward by g. */
function arc(a: Arch, t: number, g = 0): [number, number] {
  const c = a.w / 2, R = (c * c + a.rise * a.rise) / (2 * a.rise), half = Math.asin(Math.min(1, c / R));
  const an = -half + 2 * half * t, r = R + g;
  return [Math.sin(an) * r, a.h + a.rise - R + Math.cos(an) * r];
}
const arcH = (a: Arch, s: number) => { const c = a.w / 2, R = (c * c + a.rise * a.rise) / (2 * a.rise); return a.h + a.rise - R + Math.sqrt(Math.max(0, R * R - s * s)); };

/** Wall spandrel, reveal, archivolt and glazed fanlight. Origin at the bottom centre of the opening. */
function opening(k: Kit, f: HeroFrame, a: Arch, radial: boolean) {
  const c = a.w / 2, crown = a.h + a.rise, out = dir(f, 0, 0, 1);
  k.use(WALL);
  k.side(f, -c, 0, a.h, -a.rec, 0, 1); k.side(f, c, 0, a.h, -a.rec, 0, -1); k.flat(f, -c, -a.rec, c, 0, 0);
  for (let i = 0; i < a.seg; i++) {
    const p = arc(a, i / a.seg), q = arc(a, (i + 1) / a.seg);
    k.quadT(k.p(f, p[0], p[1], 0), k.p(f, q[0], q[1], 0), k.p(f, q[0], crown, 0), k.p(f, p[0], crown, 0), out);
    k.quadT(k.p(f, p[0], p[1], 0), k.p(f, q[0], q[1], 0), k.p(f, q[0], q[1], -a.rec), k.p(f, p[0], p[1], -a.rec), dir(f, -(p[0] + q[0]), -1, 0));
  }
  // Two-step archivolt.
  k.use(TRIM);
  const band = (g0: number, g1: number, d0: number, d1: number, inner: boolean) => {
    for (let i = 0; i < a.seg; i++) {
      const t0 = i / a.seg, t1 = (i + 1) / a.seg, A = arc(a, t0, g0), B = arc(a, t1, g0), C = arc(a, t1, g1), D = arc(a, t0, g1);
      const P = (q: [number, number], d: number) => k.p(f, q[0], q[1], d), o = dir(f, (A[0] + B[0]) / 2, 0.8, 0);
      k.quadT(P(A, d1), P(B, d1), P(C, d1), P(D, d1), out);
      k.quadT(P(D, d0), P(C, d0), P(C, d1), P(D, d1), o);
      if (inner) k.quadT(P(A, d0), P(B, d0), P(B, d1), P(A, d1), [-o[0], -o[1], -o[2]]);
    }
  };
  band(0, 0.11, 0, 0.05, true);
  band(0.11, 0.2, 0.04, 0.1, true);
  // Glazing fills the whole opening; the wall hides its corners.
  k.pane(f, -c, 0, c, crown, -a.rec, GLASS);
  // Frame and glazing bars.
  k.use(SHUTTER);
  const d0 = -a.rec, d1 = -a.rec + 0.06;
  k.box(f, -c, a.h - 0.05, d0, c, a.h + 0.04, d1 + 0.03, 49);
  for (const s of [-1, 1]) k.rect(f, s < 0 ? -c : c - 0.06, 0, s < 0 ? -c + 0.06 : c, a.h, d1);
  if (radial) {
    const inner: Arch = { ...a, w: a.w * 0.48, rise: a.rise * 0.46 };
    for (let i = 1; i < 6; i++) { const p = arc(inner, i / 6), q = arc(a, i / 6); k.bar(f, p[0], p[1], q[0], q[1], 0.04, d0, d0); }
    for (let i = 0; i < 5; i++) { const p = arc(inner, i / 5), q = arc(inner, (i + 1) / 5); k.bar(f, p[0], p[1], q[0], q[1], 0.045, d0, d0); }
  } else {
    for (let i = 1; i < 6; i++) { const s = -c + (i * a.w) / 6; k.rect(f, s - 0.022, a.h, s + 0.022, arcH(a, s) + 0.02, d1); }
    k.rect(f, -c + 0.05, a.h + 0.17, c - 0.05, a.h + 0.21, d1 + 0.005);
  }
}

/** One shutter leaf hinged at s=0, extending toward +s. */
function leaf(k: Kit, f: HeroFrame, w: number, h: number, both: boolean) {
  const t = 0.05, st = 0.08, back = both ? 2 : 0;
  k.use(SHUTTER);
  k.box(f, 0, 0, 0, st, h, t, (both ? 13 : 9) | back);
  k.box(f, w - st, 0, 0, w, h, t, (both ? 13 : 5) | back);
  const mid = (0.82 + h - 0.34) / 2;
  const rails: [number, number][] = [[0, 0.12], [0.72, 0.82], [mid - 0.04, mid + 0.04], [h - 0.34, h - 0.26], [h - 0.09, h]];
  for (const [a, b] of rails) k.box(f, st, a, 0, w - st, b, t, (both ? 49 : 33) | back);
  // Solid lower and top panels.
  k.box(f, st, 0.12, 0.02, w - st, 0.72, 0.025, 1 | back); k.box(f, st, h - 0.26, 0.02, w - st, h - 0.09, 0.025, 1 | back);
  k.box(f, st + 0.08, 0.2, 0.025, w - st - 0.08, 0.64, 0.045, both ? OUTB : 49);
  k.use(LOUVRE); k.box(f, st, 0.82, 0.015, w - st, h - 0.34, 0.02, 1 | back);
  if (both) {
    // A few modelled slats give open leaves relief at grazing angles.
    k.use(SHUTTER);
    for (let y = 0.86; y < h - 0.42; y += 0.11) {
      if (Math.abs(y + 0.04 - mid) < 0.08) continue;
      k.quadT(k.p(f, st, y, 0.04), k.p(f, w - st, y, 0.04), k.p(f, w - st, y + 0.08, 0.021), k.p(f, st, y + 0.08, 0.021), dir(f, 0, 0.5, 1));
    }
  }
}

/** Fluted pilaster with a carved capital between windows. */
function pilaster(k: Kit, f: HeroFrame, h: number, w = 0.34) {
  const c = w / 2;
  k.use(TRIM);
  k.box(f, -c - 0.04, -0.3, 0, c + 0.04, 0.05, 0.14, OUT);
  k.box(f, -c, 0.05, 0, c, h - 0.36, 0.08, 13);
  for (const o of [-0.08, 0.08]) k.box(f, o - 0.03, 0.15, 0.08, o + 0.03, h - 0.46, 0.11, 13);
  // Capital: necking, flared bell, volutes and abacus.
  k.box(f, -c - 0.02, h - 0.4, 0, c + 0.02, h - 0.34, 0.13, 61);
  k.slab(f, [[-c, h - 0.34], [c, h - 0.34], [c + 0.07, h - 0.1], [-c - 0.07, h - 0.1]], 0, 0.14);
  k.slab(f, [[0, h - 0.32], [0.09, h - 0.2], [0, h - 0.12], [-0.09, h - 0.2]], 0.14, 0.18);
  for (const s of [-1, 1]) k.box(f, s * (c + 0.02) - 0.06, h - 0.22, 0.1, s * (c + 0.02) + 0.06, h - 0.1, 0.2, 61);
  k.box(f, -c - 0.1, h - 0.1, 0, c + 0.1, h, 0.2, 61);
}

/** Wide pier between window groups. */
function pier(k: Kit, f: HeroFrame, s: number, w: number, h0: number, h1: number, cap: number) {
  const a = s - w / 2, b = s + w / 2;
  k.use(TRIM);
  k.box(f, a - 0.04, h0, 0, b + 0.04, h0 + 0.5, 0.18, OUT);
  k.box(f, a, h0 + 0.5, 0, b, cap, 0.12, 13);
  // Recessed panel suggested by a raised border.
  k.box(f, a + 0.1, h0 + 0.7, 0.12, a + 0.16, cap - 0.2, 0.16, 13);
  k.box(f, b - 0.16, h0 + 0.7, 0.12, b - 0.1, cap - 0.2, 0.16, 13);
  k.box(f, a + 0.16, h0 + 0.7, 0.12, b - 0.16, h0 + 0.76, 0.16, 49);
  k.box(f, a + 0.16, cap - 0.26, 0.12, b - 0.16, cap - 0.2, 0.16, 49);
  k.box(f, a - 0.03, cap, 0, b + 0.03, cap + 0.08, 0.17, 61);
  k.box(f, a, cap + 0.08, 0, b, cap + 0.36, 0.14, 13);
  k.slab(f, [[s, cap + 0.11], [s + 0.14, cap + 0.22], [s, cap + 0.33], [s - 0.14, cap + 0.22]], 0.14, 0.19);
  k.box(f, a - 0.08, cap + 0.36, 0, b + 0.08, cap + 0.48, 0.22, 61);
  k.box(f, a - 0.02, cap + 0.48, 0, b + 0.02, h1, 0.14, 13);
}

/** Diamond lattice panel, 1 m wide, between h=0.12 and 0.82. */
function lattice(k: Kit, f: HeroFrame) {
  k.use(TIMBER_PAINTED);
  const y0 = 0.12, y1 = 0.82, H = y1 - y0, pitch = 0.25, run = H * 0.5;
  for (const sg of [1, -1]) for (let x = -run; x < 1 - 1e-6; x += pitch) {
    const ta = Math.max(0, -x / run), tb = Math.min(1, (1 - x) / run);
    if (tb - ta < 0.05) continue;
    const X = (t: number) => (sg > 0 ? x + run * t : 1 - (x + run * t));
    const d = sg > 0 ? 0 : -0.03, xa = X(ta), xb = X(tb), ya = y0 + H * ta, yb = y0 + H * tb;
    k.bar(f, xa, ya, xb, yb, 0.05, d - 0.03, d);
    k.quadT(k.p(f, xa - 0.028, ya, d - 0.03), k.p(f, xa + 0.028, ya, d - 0.03), k.p(f, xb + 0.028, yb, d - 0.03), k.p(f, xb - 0.028, yb, d - 0.03), dir(f, 0, 0, -1));
  }
}

export interface Front {
  f: HeroFrame; groups: number; seed: number;
  /** Wrap the balcony and eaves around the corner at s=0 / s=len. */
  wrap0?: boolean; wrap1?: boolean;
  /** Close the balcony end. */
  end0?: boolean; end1?: boolean;
  shutter?: Hex; wall?: HeroSurface; lit?: number; open?: number; rooms?: HeroRoom[];
}

const KELVINS = [2600, 2800, 3000, 3200, 3600, 4000];

/** Shared by LOD0 and LOD1 so the same windows stay open and lit. */
function group(o: Front, g: number, fl: number) {
  const gr = new Rng(o.seed * 131 + g * 17 + fl * 7), groupOpen = gr.chance(o.open ?? 0.4), groupLit = gr.chance(o.lit ?? 0.3), kelvin = gr.pick(KELVINS);
  const room = gr.pick<HeroRoom>(o.rooms ?? ['home', 'home', 'hotel']);
  return [-1, 0, 1].map((i) => {
    const r = gr.fork(i + 5), on = groupLit ? r.chance(0.75) : r.chance(0.05);
    const win: Partial<HeroWindow> = { room, lit: on ? +r.range(0.2, 0.55).toFixed(2) : 0, kelvin, blind: +r.range(0, 0.6).toFixed(2), seed: r.int(1, 9999) };
    const state = groupOpen ? (r.chance(0.8) ? 2 : 1) : r.chance(0.08) ? 1 : 0;
    return { i, win, state, swing: r.range(95, 140) };
  });
}
const wallOf = (o: Front, g: number): HeroSurface => o.wall ?? { ...WALL, tint: WALL_TINTS[(g * 2 + o.seed) % WALL_TINTS.length], wear: 0.25 + 0.05 * ((g + o.seed) % 3) };

export function front(k: Kit, o: Front) {
  const { f, groups } = o, len = f.len, gw = len / groups;
  const e0 = o.wrap0 ? BALC : 0, e1 = o.wrap1 ? BALC : 0, r0 = o.wrap0 ? EAVE : 0, r1 = o.wrap1 ? EAVE : 0;
  const pitch = Math.min(1.95, (gw - 1.0) / 3), pw = Math.min(0.8, gw - 3 * pitch - 0.1);
  const over = (w: HeroSurface) => (s: HeroSurface) => (o.shutter && (s.tint === SHUTTER.tint || s.tint === LOUVRE.tint) ? { tint: o.shutter } : s.tint === WALL_HEX ? { tint: w.tint, wear: w.wear } : undefined);

  if (!k.near) { farFront(k, o, e0, e1, r0, r1); return; }

  const lowM = k.mod('win-low', (q, g) => opening(q, g, LOW, false));
  const highM = k.mod('win-high', (q, g) => opening(q, g, HIGH, true));
  const pil2 = k.mod('pil2', (q, g) => pilaster(q, g, LOW.h));
  const pil3 = k.mod('pil3', (q, g) => pilaster(q, g, HIGH.h));
  const leafM = (a: Arch, open: boolean) => k.mod(`leaf-${a.rise}-${open}`, (q, g) => leaf(q, g, a.w / 2, a.h - 0.05, open));

  const storey = (a: Arch, sill: number, h0: number, h1: number, fl: number) => {
    const crown = sill + a.h + a.rise, c = a.w / 2;
    for (let g = 0; g < groups; g++) {
      const gc = (g + 0.5) * gw, gw0 = wallOf(o, g), tintOver = over(gw0);
      let x = g * gw;
      k.use(worn(gw0, 0.6)); k.rect(f, x, h0, x + gw, sill);
      k.use(gw0); k.rect(f, x, crown, x + gw, h1);
      for (const { i, win, state, swing } of group(o, g, fl)) {
        const s = gc + i * pitch;
        k.use(gw0); k.rect(f, x, sill, s - c, crown); x = s + c;
        k.put(fl === 2 ? lowM : highM, f, s, sill, 0, { win, surf: tintOver });
        for (const sd of [-1, 1]) {
          const isOpen = state === 2 || (state === 1 && sd > 0);
          if (!isOpen) { k.put(leafM(a, false), f, sd < 0 ? s - c : s, sill, -a.rec + 0.08, { surf: tintOver }); continue; }
          // Open leaf hinged at the outer jamb.
          const hinge = s + sd * (c - 0.03), hd = -0.06;
          if (sd < 0) k.put(leafM(a, true), turn(f, hinge, hd, -swing), 0, sill, -0.025, { surf: tintOver });
          else k.put(leafM(a, true), turn(f, hinge, hd, 180 + swing), 0, sill, -0.025, { surf: tintOver });
        }
        if (state > 0) {
          k.use(o.shutter ? { ...SHUTTER, tint: o.shutter } : SHUTTER);
          k.box(f, s - 0.03, sill, -a.rec, s + 0.03, sill + a.h, -a.rec + 0.05, 13);
          k.box(f, s - c, sill + 1.5, -a.rec, s + c, sill + 1.55, -a.rec + 0.05, 49);
        }
        if (fl === 2) { k.use(TRIM); k.box(f, s - c - 0.08, sill - 0.12, -0.02, s + c + 0.08, sill, 0.12, 61); k.use(worn(TRIM, 0.6)); k.box(f, s - c + 0.1, sill - 0.4, 0, s + c - 0.1, sill - 0.12, 0.04, 45); }
      }
      k.use(gw0); k.rect(f, x, sill, (g + 1) * gw, crown);
      for (const i of [-0.5, 0.5]) k.put(fl === 2 ? pil2 : pil3, f, gc + i * pitch, sill, 0);
      // Outer hood moulding over the group.
      k.use(TRIM);
      for (const i of [-1, 1]) k.box(f, gc + i * (pitch + c + 0.1) - 0.08, sill - 0.2, 0, gc + i * (pitch + c + 0.1) + 0.08, sill + a.h, 0.07, 13);
    }
    for (let g = 0; g <= groups; g++) {
      const w = g === 0 || g === groups ? pw * 0.75 : pw;
      const s = g === 0 ? w / 2 : g === groups ? len - w / 2 : g * gw;
      pier(k, f, s, w, h0, h1, sill + a.h + (fl === 2 ? 0.35 : 0.45));
    }
  };
  storey(LOW, SILL2, L2, L3 - 0.2, 2);
  storey(HIGH, SILL3, L3, TOP, 3);

  // Cornices.
  k.use(TRIM);
  const m0 = o.wrap0 ? 1 : 0, m1 = o.wrap1 ? 1 : 0;
  k.mould(f, 0, len, [[0, L2 - 0.2], [0.08, L2 - 0.16], [0.08, L2 - 0.08], [0.16, L2 - 0.02], [0.16, L2 + 0.06], [0, L2 + 0.1]], m0, m1);
  k.mould(f, 0, len, [[0, L3 - 0.62], [0.08, L3 - 0.56], [0.08, L3 - 0.45], [0.22, L3 - 0.3], [0.22, L3 - 0.2]], m0, m1);
  k.mould(f, 0, len, [[0, TOP - 0.4], [0.1, TOP - 0.34], [0.1, TOP - 0.2], [0.2, TOP - 0.1], [0.2, TOP + 0.05]], m0, m1);

  // Balcony deck, fascia and joists.
  const b0 = -e0, b1 = len + e1;
  k.use(DECK); k.flat(f, b0, 0, b1, BALC, L3);
  k.use(TIMBER_SOFFIT); k.flat(f, b0, 0, b1, BALC, L3 - 0.12, true);
  k.use(TIMBER_PAINTED);
  k.box(f, b0, L3 - 0.26, BALC - 0.08, b1, L3 + 0.02, BALC + 0.04, 49);
  k.box(f, b0, L3 - 0.2, 0.7, b1, L3 - 0.12, 0.82, 35);
  const lat = k.mod('lattice', lattice);
  const rail = (g: HeroFrame, s0: number, s1: number, d: number) => {
    k.use(TIMBER_PAINTED);
    k.box(g, s0, L3 + 0.9, d - 0.09, s1, L3 + 0.98, d + 0.04, 51);
    k.box(g, s0, L3 + 0.8, d - 0.06, s1, L3 + 0.85, d + 0.01, 51);
    k.box(g, s0, L3 + 0.07, d - 0.06, s1, L3 + 0.13, d + 0.01, 51);
    const n = Math.max(1, Math.round((s1 - s0) / 1.0)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) k.put(lat, g, s0 + i * w, L3, d, { scale: [w, 1, 1] });
  };
  rail(f, b0, b1, BALC - 0.04);
  for (const [on, s, sg] of [[o.end0, 0, -1], [o.end1, len, 1]] as const) {
    if (!on) continue;
    const g = turn(f, s, sg > 0 ? BALC : 0, sg * 90, BALC);
    rail(g, 0.05, BALC - 0.05, -0.04);
    k.use(TIMBER_PAINTED); k.side(f, s, L3 - 0.26, L3, 0, BALC, sg);
  }

  // Eaves soffit, fascia and gutter.
  const under = (d: number) => roofAt(d) - 0.12;
  k.use(TIMBER_SOFFIT);
  k.quadT(k.p(f, -r0, under(EAVE), EAVE), k.p(f, len + r1, under(EAVE), EAVE), k.p(f, len, under(-0.3), -0.3), k.p(f, 0, under(-0.3), -0.3), [0, -1, 0]);
  k.use(TIMBER_PAINTED);
  k.box(f, -r0, under(EAVE) - 0.06, EAVE - 0.05, len + r1, roofAt(EAVE) + 0.02, EAVE + 0.02, 33);
  k.use(PIPE); k.box(f, -r0, under(EAVE) - 0.02, EAVE + 0.02, len + r1, under(EAVE) + 0.12, EAVE + 0.16, 35);
  k.use(TIMBER_PAINTED);
  for (const d of [0.9, 2.1]) k.box(f, 0, under(d) - 0.16, d - 0.06, len, under(d) + 0.03, d + 0.06, 35);
  // Common rafters.
  const rafter = k.mod('rafter', (q, g) => { q.use(TIMBER_PAINTED); q.ext(g, -0.035, 0.035, [[0, under(0)], [EAVE - 0.05, under(EAVE - 0.05)], [EAVE - 0.05, under(EAVE - 0.05) - 0.1], [0, under(0) - 0.1]], false); });
  for (let s = 0.4; s < len; s += 0.8) k.put(rafter, f, s, 0, 0);

  // Cantilever brackets, posts and tie beams at each group boundary.
  const truss = k.mod('truss', (q, g) => {
    q.use(TIMBER_PAINTED);
    q.ext(g, -0.1, 0.1, [[0, L3 - 0.12], [BALC + 0.1, L3 - 0.12], [BALC + 0.1, L3 - 0.36], [0, L3 - 0.62]]);
    q.box(g, -0.07, L3, BALC - 0.14, 0.07, L3 + 2.25, BALC, 15);
    const tie = L3 + 2.25;
    q.box(g, -0.07, tie, 0, 0.07, tie + 0.24, 2.45, 61);
    q.ext(g, -0.07, 0.07, [[0, under(0)], [2.6, under(2.6)], [2.6, under(2.6) - 0.2], [0, under(0) - 0.2]]);
    q.box(g, -0.06, tie + 0.24, BALC - 0.13, 0.06, under(BALC - 0.06) - 0.15, BALC - 0.01, 15);
    q.beam(q.p(g, 0, tie - 0.6, BALC - 0.07), q.p(g, 0, tie, BALC - 0.7), 0.08);
  });
  const pipe = k.mod('downpipe', (q, g) => {
    q.use(PIPE);
    const P: [number, number][] = [[EAVE + 0.09, under(EAVE)], [EAVE + 0.09, under(EAVE) - 0.35], [BALC + 0.14, under(EAVE) - 0.35 - (EAVE - BALC - 0.05)], [BALC + 0.14, L3 - 0.55], [0.3, L3 - 0.55 - (BALC - 0.16)], [0.3, L2 + 0.05]];
    for (let i = 0; i + 1 < P.length; i++) q.rod(q.p(g, 0, P[i][1], P[i][0]), q.p(g, 0, P[i + 1][1], P[i + 1][0]), 0.055, 6);
    q.box(g, -0.1, under(EAVE) - 0.25, EAVE, 0.1, under(EAVE), EAVE + 0.2, 61);
  });
  for (let g = 0; g <= groups; g++) {
    const s = Math.min(len - 0.15, Math.max(0.15, g * gw));
    if ((g === 0 && o.wrap0) || (g === groups && o.wrap1)) continue;
    k.put(truss, f, s, 0, 0);
    if (g > 0 && g < groups) k.put(pipe, f, s + 0.22, 0, 0);
  }
  for (const [on, s, sg] of [[o.wrap0, 0, -1], [o.wrap1, len, 1]] as const) {
    if (!on) continue;
    k.put(truss, f, s - sg * 0.15, 0, 0);
    // Diagonal corner bracket and corner post.
    const g = turn(f, s, 0, sg * 45);
    k.use(TIMBER_PAINTED);
    k.ext(g, -0.1, 0.1, [[0, L3 - 0.12], [BALC * 1.41 + 0.1, L3 - 0.12], [BALC * 1.41 + 0.1, L3 - 0.36], [0, L3 - 0.62]]);
    k.box(f, s + sg * (BALC - 0.07) - 0.08, L3, BALC - 0.15, s + sg * (BALC - 0.07) + 0.08, under(BALC), BALC + 0.01, 15);
    k.beam(k.p(g, 0, under(0) - 0.12, 0), k.p(g, 0, under(EAVE) - 0.12, EAVE * 1.41 - 0.1), 0.14, 0.22);
  }

  // Pendant lamps under the eaves.
  const pend = k.mod('pendant', (q, g) => {
    q.use(DARK); q.post(g, 0, 0, 0.012, 0.15, 0.75, 4, 0.012, false); q.post(g, 0, 0, 0.16, 0.08, 0.18, 8, 0.05, false);
    q.use(lamp('#ffbe78', 1.2)); q.heap([q.p(g, 0, 0.03, 0)], 0.08, 1.1);
  });
  for (let g = 0; g < groups; g++) {
    const s = (g + 0.5) * gw;
    for (const i of [-0.5, 0.5]) k.put(pend, f, s + i * pitch, under(0.8) - 0.75, 0.8);
    k.light(k.p(f, s, L3 + 2.6, 1.0), '#ffbe80', 0.3 + 0.12 * ((g * 7 + o.seed) % 3), 5.5);
  }
}

function farFront(k: Kit, o: Front, e0: number, e1: number, r0: number, r1: number) {
  const { f, groups } = o, len = f.len, gw = len / groups, wall = o.wall ?? WALL, sh = o.shutter ?? SHUTTER.tint!;
  const wc = wall.tint ?? WALL_HEX;
  if (k.far) {
    k.use(wall); k.rect(f, 0, L2, len, SILL2);
    k.pane(f, 0, SILL2, len, L3, 0, { ...GLASS, lit: 0.4, cell: [gw / 3, L3 - SILL2], litShare: 0.2, frame: [0.55, 0.35], frameColor: wc, seed: o.seed });
    k.pane(f, 0, L3, len, TOP, 0, { ...GLASS, lit: 0.4, cell: [gw / 3, TOP - L3], litShare: 0.2, frame: [0.55, 0.4], frameColor: wc, seed: o.seed + 1 });
    k.use(TIMBER_PAINTED); k.box(f, -e0, L3 - 0.25, 0, len + e1, L3 + 0.95, BALC, 45);
  } else {
    k.use(wall);
    const pitch = Math.min(1.95, (gw - 1.0) / 3);
    for (const [a, sill, h0, h1, fl] of [[LOW, SILL2, L2, L3, 2], [HIGH, SILL3, L3, TOP, 3]] as const) {
      const c = a.w / 2, crown = sill + a.h + a.rise;
      k.use(wall); k.rect(f, 0, h0, len, sill); k.rect(f, 0, crown, len, h1);
      let x = 0;
      for (let g = 0; g < groups; g++) {
        for (const w of group(o, g, fl)) {
          const { i, state } = w, s = (g + 0.5) * gw + i * pitch;
          k.use(wall); k.rect(f, x, sill, s - c, crown); x = s + c;
          const win: HeroWindow = { ...GLASS, ...w.win, bars: [3, 1], frameColor: sh };
          if (state > 0) k.pane(f, s - c, sill, s + c, crown, 0, { ...win, bars: [2, 2] });
          else { k.use({ ...SHUTTER, tint: sh }); k.rect(f, s - c, sill, s + c, sill + a.h); k.pane(f, s - c, sill + a.h, s + c, crown, 0, win); }
        }
      }
      k.use(wall); k.rect(f, x, sill, len, crown);
    }
    k.use(TIMBER_PAINTED); k.box(f, -e0, L3 - 0.3, 0, len + e1, L3, BALC, 61);
    k.use({ mat: 'perforated', tint: '#dcd8d0', metal: 0, scale: 2 }); k.box(f, -e0, L3, BALC - 0.06, len + e1, L3 + 0.95, BALC, 63);
    k.use(TIMBER_PAINTED);
    for (let g = 0; g <= groups; g++) { const s = Math.min(len - 0.1, Math.max(0.1, g * gw)); k.box(f, s - 0.07, L3, BALC - 0.14, s + 0.07, roofAt(BALC) - 0.1, BALC, 13); }
  }
  const under = (d: number) => roofAt(d) - 0.12;
  k.use(TIMBER_SOFFIT);
  k.quadT(k.p(f, -r0, under(EAVE), EAVE), k.p(f, len + r1, under(EAVE), EAVE), k.p(f, len, under(0), 0), k.p(f, 0, under(0), 0), [0, -1, 0]);
  k.use(TIMBER_PAINTED); k.rect(f, -r0, under(EAVE) - 0.05, len + r1, roofAt(EAVE), EAVE);
}
