// Shaft and crown of Maybank Tower: two gently swept flanks sliced by an inclined plane.
import type { HeroRoom, HeroSurface, HeroWindow } from '../../api';
import type { Vec3 } from '../../../core/types';
import { K, S, seg, T } from './kit';
import type { P2, Patch } from './kit';
import { lightAt, storeyLight } from './night';
import type { Zone } from './night';
import { skin } from './photo';

export const W = 37.4, C = W / 2, SH = 11.3;
export const POD = 34, FL = 4.48, NF = 25, SILL = 2.2;
export const DBL = POD + NF * FL;          // 146
export const CROWN = DBL + 6.6;            // 152.6
export const TOP = 174;
const MOD = 1.36, SLOT = 0.55;
const GLASS = '#2a4a90', REFL = 0.6;
// Coated aluminium, measured against day photos. At night it keeps a faint trace of the city's light.
const CLAD = '#f6f7f7', WASH = 0.02, WASHC = '#e6e6ea';
const coat = (tint: string, glow = WASH): HeroSurface => ({ mat: 'paint', tint, rough: 0.5, metal: 0, detail: 0.25, wear: 0.1, glow, glowColor: WASHC });
const BAND = coat(CLAD), CAP = coat('#f2f3f3', 0.014);
// Each face takes its own share of that light, so the folds read at night and the rear stays as dim as the front.
const SIDE: Record<string, number> = { south: 0.8, north: 0.85, endN: 0.7, endS: 0.8, back: 0.5 };
const sided = new Map<HeroSurface, Map<string, HeroSurface>>();
function onSide(t: Patch, s: HeroSurface, y: number): HeroSurface {
  const z = t.face?.(t.r(y)[0], y)[0] ?? '', q = SIDE[z];
  if (!q) return s;
  let m = sided.get(s); if (!m) sided.set(s, (m = new Map()));
  let o = m.get(z); if (!o) m.set(z, (o = { ...s, glow: +((s.glow ?? 0) * q).toFixed(4) }));
  return o;
}
/** Coated panels seen from afar: their sheen picks up sky, so the shading normal leans upward. */
function clad(k: K, t: Patch, s: HeroSurface, y0: number, y1: number) {
  const n = k.m.nrm.length;
  k.use(onSide(t, s, y0)).full(t, y0, y1);
  for (let i = n; i < k.m.nrm.length; i += 3) {
    const x = k.m.nrm[i], y = k.m.nrm[i + 1] + 0.55, z = k.m.nrm[i + 2], l = Math.hypot(x, y, z);
    k.m.nrm[i] = x / l; k.m.nrm[i + 1] = y / l; k.m.nrm[i + 2] = z / l;
  }
}
const NEAR = skin('spandrel', 'alu', { metal: 0.05, rough: 0.55 });
const NEARC = skin('crown', 'alu', { metal: 0.05, rough: 0.55 });
const VENT: HeroSurface = { mat: 'paint', tint: '#3c424a', rough: 0.7, detail: 0, wear: 0 };
const SEAM: HeroSurface = { mat: 'paint', tint: '#5a6068', rough: 0.7, detail: 0, wear: 0 };
const CREASE: HeroSurface = { mat: 'paint', tint: '#3a4250', rough: 0.6, detail: 0, wear: 0 };

// Flank profile: steepest at the crease, easing toward the shoulder, so the crease flares with height.
const X0 = 5.6, V_HI = SH + 0.25, DEP = 10.6, FLARE = 1.4;
const K_CUT = 1 / (TOP - POD);
/** Share of the flank's depth left at t across it. Chosen so the crease flares gently and leaves narrow returns beside the crown. */
const prof = (t: number) => 1 - Math.pow(t, 1 / FLARE);
/** Depth of the cutting plane, which leans back from the podium to the roof. */
export const cut = (y: number) => V_HI + DEP * (TOP - y) * K_CUT;
/** Half width of the flat face. */
export const hw = (y: number) => X0 + (C - X0) * Math.pow(Math.min(1, Math.max(0, (y - POD) * K_CUT)), FLARE);
/** Depth of the swept flank at distance x from the centre line. */
export const bow = (x: number) => V_HI + DEP * prof(Math.min(1, Math.max(0, (x - X0) / (C - X0))));

export function plan(y: number, n = 6): P2[] {
  const h = hw(y), v = cut(y), r: P2[] = [[0, 0], [W, 0], [W, SH]];
  for (let i = 0; i <= n; i++) { const x = C - ((C - h) * i) / n; r.push([C + x, i === n ? v : bow(x)]); }
  for (let i = n; i >= 0; i--) { const x = C - ((C - h) * i) / n; r.push([C - x, i === n ? v : bow(x)]); }
  r.push([0, SH]);
  return r;
}

function front(k: K): Patch { return { P: (s, y, d) => k.p(C - s, y, cut(y) + d), r: (y) => [-hw(y), hw(y)], face: (s, y) => ['front', (s + hw(y)) / (2 * hw(y))] }; }

/** Faceted flank. side +1 is the south flank (left seen from outside). s runs along the whole flank. */
function flank(k: K, side: number, n: number): Patch[] {
  const xs = Array.from({ length: n + 1 }, (_, i) => X0 + ((C - X0) * i) / n), vs = xs.map(bow);
  const arc = [0];
  for (let i = 0; i < n; i++) arc.push(arc[i] + Math.hypot(xs[i + 1] - xs[i], vs[i + 1] - vs[i]));
  const total = arc[n];
  const dir = (i: number): P2 => { const l = arc[i + 1] - arc[i]; return [(xs[i + 1] - xs[i]) / l, (vs[i + 1] - vs[i]) / l]; };
  // mitred outward normals at the joints
  const nor = xs.map((_, i): P2 => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 1, i));
    let nx = -(a[1] + b[1]), nv = a[0] + b[0]; const l = Math.hypot(nx, nv); nx /= l; nv /= l;
    const m = 1 / (nx * -a[1] + nv * a[0]); return [nx * m, nv * m];
  });
  const crease = (y: number) => { const q = ((hw(y) - X0) / (C - X0)) * n, i = Math.min(n - 1, Math.floor(q)); return arc[i] + (arc[i + 1] - arc[i]) * (q - i); };
  const out: Patch[] = [];
  for (let i = 0; i < n; i++) {
    const len = arc[i + 1] - arc[i];
    // s grows to the right seen from outside: on the south flank toward the centre
    const toA = (s: number) => (side > 0 ? total - s : s);
    const P = (s: number, y: number, d: number): Vec3 => {
      const t = (toA(s) - arc[i]) / len, x = xs[i] + (xs[i + 1] - xs[i]) * t, v = vs[i] + (vs[i + 1] - vs[i]) * t;
      const nx = nor[i][0] + (nor[i + 1][0] - nor[i][0]) * t, nv = nor[i][1] + (nor[i + 1][1] - nor[i][1]) * t;
      return k.p(C + side * (x + nx * d), y, v + nv * d);
    };
    const ext: [number, number] = side > 0 ? [total - arc[i + 1], total - arc[i]] : [arc[i], arc[i + 1]];
    const r = (y: number): [number, number] => {
      const a = Math.min(arc[i + 1], Math.max(arc[i], crease(y)));
      return side > 0 ? [ext[0], total - a] : [a, ext[1]];
    };
    const face = (s: number, y: number): [string, number] => {
      const c = crease(y), t = (toA(s) - c) / Math.max(0.1, total - c);
      return side > 0 ? ['south', 1 - t] : ['north', t];
    };
    out.push({ P, r, ext, face });
  }
  return out;
}

interface Tenant { row: string; r: number; k: number; room: HeroRoom }
export function tenant(k: K, i: number): Tenant {
  const R = k.rng(100 + Math.floor((i + 1) / 2)), l = storeyLight(i, NF);
  return { row: l.row, r: l.r, k: l.kelvin, room: R.pick<HeroRoom>(['office', 'office-open', 'office-open']) };
}
// filtered transom across the middle of the double-height glazing
const TRANSOM: Partial<HeroWindow> = { bars: [1, 2], frameColor: '#66707c', blind: 0 };
const level = (t: Patch, tn: Tenant, s: number, y: number) => { if (!tn.row || !t.face) return 0; const [z, u] = t.face(s, y); return lightAt(tn.row, tn.r, z as Zone, u); };
/** One pane or a run of panes sharing a light level. */
function pane(tn: Tenant, lit: number, blind: number, seed: number, style: string): HeroWindow {
  return { room: tn.room, tint: GLASS, lit, kelvin: tn.k, blind, depth: 6, seed, reflect: REFL, crop: [0, 0, 1, 1], photo: style, ...(style === 'top' ? TRANSOM : {}) };
}

const span = (t: Patch, y0: number, y1: number): [number, number] => { const a = t.r(y0), b = t.r(y1); return [Math.min(a[0], b[0]), Math.max(a[1], b[1])]; };
/** Module grid of a patch: [origin, pitch]. */
const grid = (t: Patch, org: number): [number, number] => { if (!t.ext) return [org, MOD]; const l = t.ext[1] - t.ext[0]; return [t.ext[0], l / Math.max(1, Math.round(l / MOD))]; };

function glazing(k: K, t: Patch, y0: number, y1: number, d: number, tn: Tenant, id: number, org: number, style = 'office') {
  const [lo, hi] = span(t, y0, y1), [o, m] = grid(t, org);
  const i0 = Math.floor((lo - o) / m + 1e-6), i1 = Math.ceil((hi - o) / m - 1e-6);
  const step = k.lod === 2 ? 2 : 1, ym = (y0 + y1) / 2;
  let a = i0, cur = -1, cb = 0;
  const flush = (b: number) => {
    if (b <= a || cur < 0) return;
    const seed = id * 977 + (cur > 0 ? a : 0), s0 = o + a * m, s1 = o + b * m;
    if (cur > 0 && k.lod === 1) {
      // seen from below, the lit ceiling and desks fill the lower part of each band
      const top = y0 + (y1 - y0) * (cur > 0.7 ? 0.52 : 0.42);
      k.win(t, s0, s1, y0, top, d, pane(tn, cur, cb, seed, style));
      k.win(t, s0, s1, top, y1, d, pane(tn, 0, cb, id * 977, style));
      return;
    }
    k.win(t, s0, s1, y0, y1, d, pane(tn, cur, cb, seed, style));
  };
  for (let i = i0; i < i1; i += step) {
    const s = Math.min(hi - 0.01, Math.max(lo + 0.01, o + (i + step / 2) * m));
    let v = level(t, tn, s, ym);
    if (k.lod === 2 && v > 0) v = v < 0.6 ? 0.4 : 0.7;
    const B = k.rng(id * 71 + Math.floor(i / 3) + 90001);
    const bl = k.lod === 0 && style === 'office' && B.chance(0.08) ? (B.chance(0.5) ? 0.3 : 0.5) : 0;
    if (v !== cur || bl !== cb) { flush(i); a = i; cur = v; cb = bl; }
  }
  flush(i0 + Math.ceil((i1 - i0) / step) * step);
}

/** Profile swept across a patch. Points [y, d] run from the lower inside edge around to the upper inside edge. */
function sweep(k: K, t: Patch, pr: [number, number][]) {
  for (let i = 0; i < pr.length - 1; i++) {
    const [ya, da] = pr[i], [yb, db] = pr[i + 1], a = t.r(ya), b = t.r(yb);
    if (a[1] - a[0] < 0.01 && b[1] - b[0] < 0.01) continue;
    k.quad(t.P(a[0], ya, da), t.P(a[1], ya, da), t.P(b[1], yb, db), t.P(b[0], yb, db));
  }
}

/** Chamfered mullion cap. */
function mullion(k: K, t: Patch, s: number, y0: number, y1: number, d0: number, d1: number, rich: boolean) {
  if (!rich) { k.fin(t, s, 0.06, y0, y1, d0, d1); return; }
  const a = t.r(y0), b = t.r(y1), lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  if (t.ext) {
    if (s < t.ext[0] - 1e-3 || s >= t.ext[1] - 1e-3 || s < lo - 1e-3 || s > hi + 1e-3) return;
    if ((s < lo + 0.1 && lo > t.ext[0] + 1e-3) || (s > hi - 0.1 && hi < t.ext[1] - 1e-3)) return;
  } else if (s - 0.06 < lo + 0.05 || s + 0.06 > hi - 0.05) return;
  // glazing beads either side of a chamfered pressure cap
  const w = 0.03, c = 0.01, e = 0.045, b0 = d0 + 0.02;
  const pr: [number, number][] = [[-e, d0], [-e, b0], [-w, b0], [-w, d1 - c], [-w + c, d1], [w - c, d1], [w, d1 - c], [w, b0], [e, b0], [e, d0]];
  for (let i = 0; i < pr.length - 1; i++) {
    const [sa, da] = pr[i], [sb, db] = pr[i + 1];
    k.m.quad(t.P(s + sa, y0, da), t.P(s + sb, y0, db), t.P(s + sb, y1, db), t.P(s + sa, y1, da));
  }
}
function mullions(k: K, t: Patch, y0: number, y1: number, d: number, org: number, rich: boolean) {
  const [lo, hi] = span(t, y0, y1), [o, m] = grid(t, org);
  k.use(T.mull);
  for (let i = Math.floor((lo - o) / m + 1e-6); o + i * m < hi; i++) mullion(k, t, o + i * m, y0, y1, d, d + 0.09, rich);
}

/** One storey of ribbon glazing over a spandrel one panel high. */
export function storey(k: K, t: Patch, y: number, tn: Tenant, id: number, org: number, rich: boolean) {
  const g0 = y + SILL, g1 = y + FL, lod = k.lod;
  const [lo, hi] = span(t, y, g1);
  if (hi - lo < 0.03) return;
  const [o, m] = grid(t, org), fl = Math.round((y - POD) / FL);
  if (lod > 0) {
    clad(k, t, BAND, y, g0);
    glazing(k, t, g0, g1, 0, tn, id, org); return;
  }
  k.lay(t, NEAR, { o, m, y, h: SILL, shift: (fl * 5) % 12, shiftY: fl % 2 }, rich ? y + 0.04 : y, rich ? g0 - 0.12 : g0);
  const D = -0.26;
  glazing(k, t, g0, g1, D, tn, id, org);
  // shallow bevelled sill and head, in the cladding's own tone
  k.use(T.alu);
  if (rich) {
    sweep(k, t, [[g0 - 0.12, 0], [g0 - 0.12, 0.06], [g0 - 0.09, 0.08], [g0 - 0.03, 0.08], [g0, 0.05], [g0, D]]);
    sweep(k, t, [[g1, D], [g1, -0.04], [g1 + 0.04, 0]]);
  } else { k.ledge(t, g0, D, 0); k.ledge(t, g1, D, 0, false); }
  mullions(k, t, g0, g1, D, org, rich);
  // frame at the foot and head of the glass
  k.use(T.mull);
  if (rich) { sweep(k, t, [[g0, D + 0.05], [g0 + 0.08, D + 0.05], [g0 + 0.09, D]]); sweep(k, t, [[g1 - 0.08, D], [g1 - 0.07, D + 0.05], [g1, D + 0.05]]); }
}

/** Double-height glazing: two tall rows split by one slim transom. */
function double(k: K, t: Patch, id: number, org: number, rich: boolean) {
  const y0 = DBL, y1 = CROWN, mid = (y0 + y1) / 2;
  const tn: Tenant = { row: '', r: 0, k: 5200, room: 'office-open' };
  const [lo, hi] = span(t, y0, y1);
  if (hi - lo < 0.03) return;
  const D = k.lod ? 0 : -0.22;
  glazing(k, t, y0, y1, D, tn, id, org, 'top');
  if (k.lod) return;
  k.use(T.alu);
  sweep(k, t, [[y0 - 0.12, -0.02], [y0 - 0.1, 0.07], [y0 - 0.02, 0.07], [y0, 0.05], [y0, D]]);
  k.ledge(t, y1, D, 0, false);
  k.use(T.transom);
  sweep(k, t, [[mid - 0.05, D], [mid - 0.05, D + 0.06], [mid - 0.04, D + 0.07], [mid + 0.04, D + 0.07], [mid + 0.05, D + 0.06], [mid + 0.05, D]]);
  mullions(k, t, y0, y1, D, org, rich);
}

const CROWS = 8;
function crown(k: K, t: Patch, id: number, org: number) {
  const [lo, hi] = span(t, CROWN, TOP);
  if (hi - lo < 0.03) return;
  const [o, m] = grid(t, org), h = (TOP - CROWN) / CROWS;
  // split into courses so the flaring edge stays true
  const n = k.lod === 0 ? CROWS : k.lod === 1 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const a = CROWN + ((TOP - CROWN) * i) / n, b = CROWN + ((TOP - CROWN) * (i + 1)) / n;
    if (k.lod) clad(k, t, CAP, a, b); else k.lay(t, NEARC, { o, m, y: CROWN, h, shift: (id * 3) % 12 }, a, b);
  }
  if (k.lod < 2) {
    const b = t.r(TOP);
    k.use(T.crownPlain); // inner parapet
    k.m.quad(t.P(b[1], TOP - 2, -0.4), t.P(b[0], TOP - 2, -0.4), t.P(b[0], TOP, -0.4), t.P(b[1], TOP, -0.4));
    k.ledge(t, TOP, -0.4, 0);
  }
}

/** Slim dark joint along the crease between the flat face and a flank. */
function creaseStrip(k: K, side: number, y0: number, y1: number, n: number, w: number) {
  // points across the trim: on the flank side, over the ridge, on the flat side
  const P = (y: number, o: number, d: number) => {
    const h = hw(y);
    if (o <= 0) return k.p(C + side * (h + o), y, cut(y) + d);
    // follow the flank for `o` metres of surface
    const sl = (bow(h + 0.3) - bow(h)) / 0.3, l = Math.hypot(1, sl), x = h + o / l;
    return k.p(C + side * (x - (sl / l) * d * 0.5), y, Math.min(cut(y), bow(x)) + d);
  };
  const Q = (A: Vec3, B: Vec3, Cc: Vec3, D: Vec3) => (side > 0 ? k.m.quad(A, B, Cc, D) : k.m.quad(B, A, D, Cc));
  const pr: [number, number][] = [[w, -0.4], [w, 0.13], [w - 0.05, 0.17], [0, 0.19], [-w + 0.05, 0.17], [-w, 0.13], [-w, -0.4]];
  for (let i = 0; i < n; i++) {
    const a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n;
    for (let j = 0; j < pr.length - 1; j++) Q(P(a, ...pr[j]), P(a, ...pr[j + 1]), P(b, ...pr[j + 1]), P(b, ...pr[j]));
  }
}

export function tower(k: K) {
  const lod = k.lod, nseg = [10, 4, 2][lod];
  const F = front(k);
  const fl = [...flank(k, 1, nseg), ...flank(k, -1, nseg)];
  // end walls: south runs from the back to the shoulder, north from the shoulder to the back
  const south = seg(k, [W, 0], [W, SH - SLOT]), north = seg(k, [0, SH - SLOT], [0, 0]);
  south.ext = [0, SH - SLOT]; north.ext = [0, SH - SLOT];
  south.face = (s) => ['endS', s / (SH - SLOT)]; north.face = (s) => ['endN', s / (SH - SLOT)];
  const faces: [Patch, number][] = [[F, 0], ...fl.map((t): [Patch, number] => [t, 0]), [south, 0], [north, 0]];

  for (let i = 0; i < NF; i++) {
    const y = POD + i * FL, tn = tenant(k, i);
    faces.forEach(([t, org], j) => storey(k, t, y, tn, (i + 10) * 32 + j, org, true));
  }
  // soffit where the shaft overhangs the recessed bay between the podium blocks
  k.use(T.soffit).cap(plan(POD, 6), POD, true);
  faces.forEach(([t, org], j) => { double(k, t, 3000 + j, org, true); crown(k, t, 3100 + j, org); });
  if (lod === 0) { k.use(CREASE); creaseStrip(k, 1, POD, TOP, 60, 0.08); creaseStrip(k, -1, POD, TOP, 60, 0.08); }

  // dark shoulder slots
  for (const side of [1, -1]) {
    const u = side > 0 ? W : 0, f = side > 0 ? k.f([u, SH - SLOT], [u, V_HI]) : k.f([u, V_HI], [u, SH - SLOT]);
    const y0 = POD - 1.5, L = f.len, e0 = side > 0 ? 0 : L - SLOT;
    if (lod > 0) { k.use(SEAM).rect(f, 0, y0, L, TOP, 0.03); continue; }
    k.use(S.slot).rect(f, e0, y0, e0 + SLOT, TOP, -0.45);
    k.reveal(f, e0, y0, e0 + SLOT, TOP, -0.45, 0);
    k.use(T.alu).rect(f, side > 0 ? SLOT : 0, y0, side > 0 ? L : e0, TOP);
    // louvre blades inside the slot
    k.use(T.transom);
    for (let y = y0 + 1; y < TOP - 0.5; y += 1.15) k.box(f, e0, y, -0.45, e0 + SLOT, y + 0.05, -0.3, 49);
  }

  if (lod === 0) { k.use(T.alu); k.lbox(-0.03, -0.03, 0.35, 0.35, POD, CROWN, 15); k.lbox(W - 0.35, -0.03, W + 0.03, 0.35, POD, CROWN, 15); }
  back(k);
  roof(k);
  if (lod === 0) {
    // the atlas cladding near by takes its faint night light from baked fixtures
    for (const [u, v, du, dv] of [[C, 60, 0, -1], [-35, 8, 1, 0], [W + 35, 8, -1, 0], [C, -30, 0, 1]]) {
      const a = k.w(0, 0), b = k.w(du, dv);
      k.m.light({ pos: k.p(u, 100, v), color: WASHC, intensity: 0.11, range: 110, dir: [b[0] - a[0], 0, b[1] - a[1]], cone: 1.0, spill: false });
    }
  }

  // signs
  const hs = 4.0, ys = CROWN + 3.0, vs = cut(ys + hs);
  k.sign(k.f([W, vs], [0, vs]), C, ys, hs * 5.6, hs, 0, 0.45);
  k.sign(k.f([W, 0], [W, SH]), 5.4, ys + 0.8, 9.24, 1.65, 0, 0.35);
  k.sign(k.f([0, SH], [0, 0]), 5.9, ys + 0.8, 9.24, 1.65, 0, 0.35);
}

/** The rear elevation carries the same ribbon glazing across its full width. */
function back(k: K) {
  const t = seg(k, [0, 0], [W, 0]);
  t.face = (s) => ['back', s / W];
  for (let i = 0; i < NF; i++) storey(k, t, POD + i * FL, tenant(k, i), 4000 + i, 0, false);
  double(k, t, 4200, 0, false);
  crown(k, t, 4202, 0);
  // long louvre slot across the rear of the crown
  k.use(VENT).q(t, 8, W - 8, CROWN + 6.2, CROWN + 7.8, 0.1);
}

function roof(k: K) {
  const lod = k.lod, y = lod === 2 ? TOP : TOP - 1.8;
  k.use(S.roof).cap([[0, 0], [W, 0], [W, SH + 0.2], [0, SH + 0.2]], y);
  // thin continuous rail around the roof edge
  k.use(T.rail);
  const ry = TOP + 0.6, i = 0.2, th = 0.2;
  k.lbox(i, i, W - i, i + th, ry, ry + th, 63); k.lbox(i, SH - 0.05, W - i, SH - 0.05 + th, ry, ry + th, 63);
  k.lbox(i, i, i + th, SH, ry, ry + th, 63); k.lbox(W - i - th, i, W - i, SH, ry, ry + th, 63);
  // a few small fittings along the roof edge, one of them blue
  const rv = cut(TOP) + 0.1;
  for (const [u, c, g] of [[6, '#fff0d8', 2.4], [12, '#fff0d8', 2.0], [W / 2, '#3a5cff', 6], [26, '#fff0d8', 2.0], [31.5, '#fff0d8', 2.4]] as [number, string, number][]) {
    const e = c === '#3a5cff' ? 0.9 : 0.5;
    k.use({ mat: 'emissive', tint: '#8a8c90', glow: g, glowColor: c }).lbox(u - e, rv - 0.3, u + e, rv, TOP - 1.2 - e, TOP - 1.2 + e, 1);
  }
  if (lod === 2) return;
  // lift overrun and plant
  k.use(T.crownPlain).lbox(11, 1.5, 26, 7.5, y, TOP + 0.9);
  k.use(T.louvre).lbox(13, 7.5, 24, 7.6, y + 0.6, TOP + 0.5, 1);
  k.use(S.plant).lbox(3, 2.5, 8.5, 7, y, TOP + 0.3); k.lbox(29, 2.5, 34.5, 7, y, TOP + 0.3);
  // window cleaning gantry
  k.use(S.steel).lbox(15, 8.6, 22, 10.2, TOP + 0.5, TOP + 1.0, 63);
  k.lbox(16, 9.1, 16.4, 9.6, y, TOP + 0.5, 15); k.lbox(20.6, 9.1, 21, 9.6, y, TOP + 0.5, 15);
  k.lbox(18, 6, 19, 12.0, TOP + 1.0, TOP + 1.4, 63);
  if (lod) return;
  k.use(T.rail);
  for (let u = 3; u < W - 1; u += 4.5) { k.lbox(u, i + 0.05, u + 0.08, i + 0.13, TOP, ry, 15); k.lbox(u, SH, u + 0.08, SH + 0.08, TOP, ry, 15); }
  k.use(S.dark);
  for (const u of [4.4, 7.1, 30.4, 33.1]) k.cyl(u, 4.7, 1, TOP + 0.3, TOP + 0.6, 16);
  k.use(S.steel).lbox(1.5, 9.2, 36, 9.4, y, y + 0.25); k.lbox(1.5, 10.2, 36, 10.4, y, y + 0.25);
  k.use(S.plant);
  for (const u of [9, 27]) k.lbox(u, 3, u + 1.4, 6, y, y + 1.4);
  for (let u = 12; u < 26; u += 3.5) k.cyl(u, 3, 0.4, TOP + 0.9, TOP + 1.5, 12);
  k.use({ mat: 'emissive', tint: '#802020', glow: 1.5, glowColor: '#ff3020' });
  for (const u of [12, 25]) k.cyl(u, 6.5, 0.15, TOP + 0.9, TOP + 1.2, 6);
}
