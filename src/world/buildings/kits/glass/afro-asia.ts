// Afro Asia i-Mark, 63 Robinson Road: a blue glass tower carried on a faceted white diamond truss. Behind the
// truss a dark glass lobby leans outward as it rises, its corner facet widening toward the open garden floor.
import { Rng, clamp, mixHex, orient, pointInPoly, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_FRONT, at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Building, GroundPlan, Hex, Vec2, Vec3 } from '../../core/types';
import type { RoomId } from '../../rooms/catalog';
import { WIDE } from '../../text/measure';
import { calmContext } from '../concrete/night';
import { BOX, Pen, S, TH, TV, noise, plan2 } from '../concrete/sites/pen';
import { glazing } from './character';
import { bed, tuft } from './planting';

const TOWER = 'w1567018847', CORE = 'w1567018848', BASE = 'w1567018849';
const DECK = 14.4, SOFFIT = 21.6, TOP = 64.8, NODE = 12, SILL = 3.6;
// Plan in the frame of the tower's Robinson Road face: s runs south from the party wall, d points to the street.
const LEN = 44.8, DEP = 32.9, CUT = 4.2;
const plan = (y: number) => frameBetween([-431.8, 422.5], [-453.3, 456.9], y);

const LOOK = { white: '#aaaaac', up: 1.0, room: 0.2, f0: 0.18, dim: 0.45, glass: '#44505e', tint: '#ffd4a8', glow: 0.08 };

export function isAfroAsia(b: Building) {
  if (b.id !== 'w45098517' || b.parts.length !== 3) return false;
  const o = b.override;
  if (o && (o.mass || o.gf !== undefined || o.arcade !== undefined || o.base || o.glass || o.style || o.h !== undefined)) return false;
  const has = (id: string, top: number) => b.parts.some((q) => q.id === id && Math.abs(q.top - top) < 1 && q.p.kit === 'glass');
  return has(TOWER, TOP) && has(CORE, SOFFIT) && has(BASE, DECK);
}

export const afroAsiaPlan = (): GroundPlan => ({ height: DECK, recess: 0, edges: 'none', walkable: false, kind: 'lobby' });

export function buildAfroAsia(raw: BuildCtx): boolean {
  if (!isAfroAsia(raw.b) || raw.parts.length !== 3 || raw.parts.some((q) => q !== raw.b.parts[q.index])) return false;
  const ctx = calmContext(raw), P = new Pen(ctx, ctx.b.parts.find((q) => q.id === TOWER)!, 0.12), f = plan(P.y);
  raw.hostFrom = undefined;
  tower(P, f);
  truss(P, f);
  lobby(P, f);
  garden(P, f);
  return true;
}

const ringOf = (f: Frame, pts: Vec2[]) => orient(pts.map(([s, d]) => plan2(f, s, d)));
const frames = (r: Vec2[], y: number) => r.map((q, i) => frameBetween(q, r[(i + 1) % r.length], y));
/** Outline inset from the Robinson (w), McCallum (s) and rear (e) faces, with the street corner cut by `c`. */
const outline = (w: number, s: number, e: number, c: number, n = 0): Vec2[] => [[n, -w], [LEN - s - c, -w], [LEN - s, -w - c], [LEN - s, -DEP + e], [n, -DEP + e]];

const dark = S('metal', '#2c3034', 'steel-dark');

function tower(P: Pen, f: Frame) {
  const g = P.g, F = (TOP - SOFFIT) / 11, bay = 1.5;
  const spec = (lit: number, glass = '#3c5a80') => P.spec({ pattern: 'mullion', mat: 'metal', wall: '#2a3646', trim: '#2a3646', ...glazing(glass, 0.24, true), frame: '#2e3846', frameW: 0.6, bay, floor: F, win: [0.98, 0.9], sill: 0.05, recess: 0.04, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.05, interior: 'office', lit, emit: 0.6, warm: 0.45, neighbours: 0.4, duskDim: 0.35, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.2, seed: 63 });
  const slot = spec(0.25), low = spec(0), corner = spec(0.3, '#34485e');
  const r = ringOf(f, outline(0, 0, 0, CUT));
  for (const w of frames(r, P.y)) {
    const short = w.len < 10, n = Math.max(1, Math.round(w.len / bay)), st = w.len / n;
    if (short) { g.facadeRect(w, corner, 2, 0, SOFFIT, w.len, TOP, 0, SOFFIT); continue; }
    if (P.far) { g.facadeRect(w, slot, bay, 0, SOFFIT, w.len, TOP, 0, SOFFIT); continue; }
    g.facadeRect(w, low, bay, 0, SOFFIT, w.len, SOFFIT + 3 * F, 0, SOFFIT);
    g.facadeRect(w, slot, bay, 0, SOFFIT + 3 * F, w.len, TOP, 0, SOFFIT);
    // staggered dark fins on the mullion lines
    P.use(S('paint', '#26303e', 'none', { rough: -0.2 }));
    for (let i = 1; i < n; i++) for (let k = (i * 2 + (i >> 2)) % 3; k < 11; k += 2 + ((i + k) % 2)) {
      const s = i * st, h = SOFFIT + k * F + 0.3;
      g.box(w, s - 0.09, h, 0, s + 0.09, h + F * 1.15, 0.3, P.near ? TV : F_FRONT, 0.6);
    }
    P.use(dark); g.box(w, 0, SOFFIT - 0.12, -0.4, w.len, SOFFIT + 0.15, 0.06, TH);
  }
  P.use(S('membrane', '#6e7072')); g.cap(r, P.y + TOP);
  P.use(S('louvre', '#7a8088', 'louvre')); g.prism(ringOf(f, outline(8, 10, 6, 3, 8)), P.y + TOP, P.y + TOP + 3.5);
}

/** One run of the truss. `lean` is how far the feet stand behind the heads. */
interface Run { f: Frame; feet: number[]; lean: number; first: number; last: number }

function runs(P: Pen, f: Frame): Run[] {
  const spread = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  const rob = P.sub(f, [0, 0], [LEN, 0]), mcc = P.sub(f, [LEN, 0], [LEN, -DEP]), rear = P.sub(f, [LEN, -DEP], [0, -DEP]);
  return [
    { f: rob, feet: spread(4.6, 38.6, 5), lean: 1.8, first: 1.3, last: LEN - CUT - 0.6 },
    { f: mcc, feet: spread(6.4, 29.6, 4), lean: 2.2, first: CUT + 0.6, last: DEP - 1.3 },
    { f: rear, feet: spread(6.5, 40.5, 5), lean: 0.2, first: 3, last: LEN - 1.3 },
  ];
}

const TRUSS_D = 1.15;

function truss(P: Pen, f: Frame) {
  for (const R of runs(P, f)) {
    const { feet } = R, dAt = (h: number) => -0.1 - R.lean * (1 - h / SOFFIT);
    const mids = [R.first, ...feet.slice(1).map((s, i) => (s + feet[i]) / 2), R.last];
    feet.forEach((s, i) => {
      for (const k of [-1, 1]) {
        const m = mids[k < 0 ? i : i + 1];
        // paired limbs meet on one seam at the pavement and again under the slab
        limb(P, R.f, [s, -0.6, dAt(0)], [m, NODE, dAt(NODE)], 1.2, 0.95, k, 1, false);
        limb(P, R.f, [m, NODE, dAt(NODE)], [s, SOFFIT + 0.1, dAt(SOFFIT)], 0.95, 1.2, k, 0.5, true);
      }
    });
    // edge beam under the slab
    P.use(S('paint', shadeHex(LOOK.white, 0.75), 'none', { glow: 0.03 }));
    P.g.box(R.f, R.first - 0.8, SOFFIT - 0.7, -TRUSS_D - 0.1, R.last + 0.8, SOFFIT, -0.1, TH, 0.8);
  }
}

/** A folded truss member running beside the line from `a` to `b` ([s, h, d]) on side `k`. Facet shading and the
 *  uplight ride in the vertices. */
function limb(P: Pen, f: Frame, a: Vec3, b: Vec3, w0: number, w1: number, dir: number, wash: number, upper: boolean) {
  const g = P.g, D = TRUSS_D;
  // section from the inner edge to the outer edge: [across 0..1, depth]
  const sec: [number, number][] = [[0, -D], [0, -0.2], [0.4, 0.15], [1, -0.4], [1, -D]];
  const len = b[1] - a[1], rows = P.near ? [0, 0.15, 0.85, 1] : [0, 1];
  const pt = (u: number, q: [number, number], o = 0): Vec3 => {
    const w = w0 + (w1 - w0) * u;
    return [a[0] + (b[0] - a[0]) * u + dir * (0.015 + q[0] * w), a[1] + len * u, a[2] + (b[2] - a[2]) * u + q[1] + o];
  };
  const L = (u: number, q: [number, number], o = 0) => at(f, ...pt(u, q, o));
  const S2 = dir > 0 ? sec : sec.slice().reverse();
  g.surf({ mat: 'paint', color: LOOK.white, scan: 'none', rough: -0.2 });
  for (let i = 0; i + 1 < S2.length; i++) {
    const A = L(0.5, S2[i]), B = L(0.5, S2[i + 1]), C = L(1, S2[i]);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // facets turned along +s take the light
    const along = nx * f.tx + nz * f.tz, out = nx * f.nx + nz * f.nz;
    const tone = clamp(0.6 + 0.36 * Math.max(0, out) + 0.45 * along, 0.5, 1.1);
    g.color(shadeHex(LOOK.white, tone)); g.glow(LOOK.glow * tone);
    let prev = -1;
    for (const u of rows) {
      const ao = (u === 0 && a[1] < 0) || (u === 1 && b[1] > SOFFIT) ? 0.8 : 1;
      let v = -1;
      for (const q of [S2[i], S2[i + 1]]) {
        const p = L(u, q);
        const id = g.vtx(p[0], p[1], p[2], nx, ny, nz, q[0], p[1], ao); if (v < 0) v = id;
      }
      if (prev >= 0) { g.tri(prev, prev + 1, v + 1); g.tri(prev, v + 1, v); }
      prev = v;
    }
  }
  g.glow(0);
  if (!P.near) return;
  g.color(shadeHex(LOOK.white, 0.45));
  g.quad(L(0, [S2[S2.length - 1][0], -D]), L(0, [S2[0][0], -D]), L(1, [S2[0][0], -D]), L(1, [S2[S2.length - 1][0], -D]));
  // cladding joints across both front facets
  g.color(shadeHex(LOOK.white, 0.72));
  for (let u = 0.12; u < 0.95; u += 0.15) for (const j of [1, 2]) g.quad(L(u, S2[j], 0.01), L(u, S2[j + 1], 0.01), L(u + 0.0025, S2[j + 1], 0.01), L(u + 0.0025, S2[j], 0.01));
  // a soft tongue of uplight rising from the seam
  const u0 = upper ? 0.95 : 0.08, sg = upper ? -1 : 1, e = LOOK.up * wash;
  const dep = (x: number) => -0.2 + (0.35 * x) / 0.4;
  const V = (x: number, u: number, q: number) => {
    g.color(mixHex(LOOK.white, '#ffe2c0', clamp(q, 0, 1) * 0.5)); g.glow(LOOK.glow + q * e);
    const y = x * 0.64, p = L(u0 + sg * u, [y, dep(y)], 0.02); return g.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, x, u);
  };
  const m = V(0.3, 0.05, 1), r = [V(0.3, -0.01, 0.2), V(0.45, 0.03, 0), V(0.6, 0.14, 0), V(0.52, 0.3, 0), V(0.3, 0.38, 0), V(0.1, 0.3, 0), V(0.03, 0.14, 0), V(0.15, 0.03, 0)];
  for (let i = 0; i < 8; i++) { if (dir * sg > 0) g.tri(m, r[i], r[(i + 1) % 8]); else g.tri(m, r[(i + 1) % 8], r[i]); }
  g.glow(0);
}

const LOW = outline(7.6, 8.4, 3.5, 4.2), HIGH = outline(4.6, 5.2, 2.4, 9);

function lobby(P: Pen, f: Frame) {
  const g = P.g, lo = ringOf(f, LOW), hi = ringOf(f, HIGH), n = lo.length;
  const glass = P.spec({ pattern: 'ribbon', mat: 'metal', wall: '#262c32', trim: '#262c32', ...glazing(LOOK.glass, LOOK.f0, true), frame: '#3a424a', frameW: 0.6, bay: 3, floor: 2.7, win: [0.99, 0.97], sill: 0.015, recess: 0.03, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0, interior: 'office', lit: 0.15, emit: 0.4, warm: 0.75, neighbours: 0.5, duskDim: LOOK.dim, wobble: 0.15, grime: 0.2, wear: 0.05, panelVar: 0.15, seed: 64 });
  // pavement under the truss
  const pave = ringOf(f, [[0, -1.5], [LEN - 6, -1.5], [LEN - 2.5, -5], [LEN - 2.5, -DEP], [0, -DEP]]);
  P.use(S('paving', '#6e6c6a', 'paving')); g.cap(pave, P.y + 0.1);
  P.use(S('granite', '#4a4a4c', 'granite')); g.walls(pave, P.y - 3, P.y + 0.1);
  P.use(S('paving', '#6a6a6a', 'paving')); g.cap(hi, P.y + DECK);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, w = frameBetween(lo[i], lo[j], P.y), W = frameBetween(hi[i], hi[j], P.y);
    const party = Math.abs(w.nx * f.tx + w.nz * f.tz) > 0.9 && w.nx * f.tx + w.nz * f.tz < 0;
    const Q = (u: number, v: number, o = 0): Vec3 => {
      const x0 = lo[i][0] + (lo[j][0] - lo[i][0]) * u, z0 = lo[i][1] + (lo[j][1] - lo[i][1]) * u, x1 = hi[i][0] + (hi[j][0] - hi[i][0]) * u, z1 = hi[i][1] + (hi[j][1] - hi[i][1]) * u;
      return [x0 + (x1 - x0) * v + w.nx * o, P.y + SILL + (DECK - SILL) * v, z0 + (z1 - z0) * v + w.nz * o];
    };
    if (party) { P.use(S('concrete', '#6a6a68')); P.rect(w, 0, 0, w.len, DECK); continue; }
    const H = DECK - SILL;
    g.facade(glass);
    g.quad(Q(0, 0), Q(1, 0), Q(1, 1), Q(0, 1), [1, 1, 0.8, 0.8], [0, 0, w.len, 0, (w.len + W.len) / 2, H, (w.len - W.len) / 2, H]);
    if (P.far) { P.use(dark); P.rect(w, 0, 0, w.len, SILL); continue; }
    // close horizontal transoms and the folded corner seams
    P.use(S('paint', '#4e5660', 'none', { rough: -0.3, glow: 0.04 }));
    const rows = P.near ? 8 : 4;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows, t = r === 0 || r === rows ? 0.016 : 0.006;
      g.quad(Q(0, v - t, 0.07), Q(1, v - t, 0.07), Q(1, v + t, 0.07), Q(0, v + t, 0.07));
      if (P.near) g.quad(Q(0, v - t, 0), Q(1, v - t, 0), Q(1, v - t, 0.07), Q(0, v - t, 0.07), [0.6, 0.6, 0.8, 0.8]);
    }
    g.beam(Q(0, 0, 0.03), Q(0, 1, 0.03), 0.08, 4);
    const corner = w.len < 8, rear = w.nx * f.nx + w.nz * f.nz < -0.9;
    ground(P, w, i, corner, rear);
    if (corner) entrance(P, w);
  }
}

const ROOMS: RoomId[] = ['lobby-cream', 'lobby-concierge', 'lobby-gates', 'lobby-concierge'];

function ground(P: Pen, w: Frame, i: number, corner: boolean, rear: boolean) {
  const n = Math.max(1, Math.round(w.len / 6)), st = w.len / n;
  for (let k = 0; k < n; k++) {
    const a = k * st, b = a + st, near = 0.7 + 0.6 * noise(i, k);
    P.room(w, ROOMS[(i + k) % ROOMS.length], a, 0.1, b, SILL, 0, 63 + i * 11 + k * 5, { grade: { tint: LOOK.tint, day: 1.4, night: LOOK.room * near * (rear ? 0.5 : 1) }, warm: 0.6, reflect: 1.1, glass: '#3a4046' });
  }
  mullions(P, w);
  if (!rear && !corner) P.spill(w, w.len * 0.6, 3.6, 1.5, '#ffd0a0', 8, 10);
}

function mullions(P: Pen, w: Frame) {
  P.use(S('paint', '#24282c', 'none', { rough: -0.3 }));
  const n = Math.max(1, Math.round(w.len / 3)), st = w.len / n;
  for (let k = 0; k <= n; k++) P.g.box(w, k * st - 0.04, 0.1, -0.05, k * st + 0.04, SILL, 0.08, P.near ? TV : F_FRONT);
  for (const h of [1.35, 2.7]) P.g.box(w, 0, h, -0.05, w.len, h + 0.07, 0.08, P.near ? TH : F_FRONT);
}

function entrance(P: Pen, w: Frame) {
  P.use(S('granite', '#2a2c2e', 'granite-polished'));
  P.box(w, 0, 3.2, 0, w.len, 4.0, 1.2, BOX);
  P.letters(w, w.len / 2, 3.6, w.len - 0.6, 0.55, 1.23, WIDE + 'AFRO ASIA', '#f0e6d8', 'serif', 1.3);
  P.lamps(w, 0.4, w.len - 0.4, 0.6, 3.2, 1.5, '#ffd8a8', 1.4);
}

function garden(P: Pen, f: Frame) {
  const g = P.g, r = ringOf(f, outline(0, 0, 0, CUT));
  P.use(S('paint', '#6e6c6a', 'none', { glow: 0.12 })); g.cap(r, P.y + SOFFIT, [], true);
  const core = ringOf(f, [[10, -17], [30, -17], [30, -30], [10, -30]]);
  P.use(S('paint', '#8a8c8e', 'panel', { glow: 0.08 })); g.walls(core, P.y + DECK, P.y + SOFFIT, 0, 1, 0.7);
  if (P.far) return;
  // balustrade
  P.use(S('metal', '#7a7e82', 'aluminium'));
  for (const w of frames(ringOf(f, HIGH), P.y)) g.box(w, 0, DECK + 1.05, -0.3, w.len, DECK + 1.12, -0.22, P.near ? TH : F_FRONT);
  if (!P.near) return;
  // mosaic of metal tiles
  const tones = ['#7a7876', '#6c6a68', '#86827c', '#646466', '#72767c'];
  for (let s = 0; s < LEN; s += 1.6) for (let d = -DEP; d < 0; d += 0.8) {
    if (d < -16 && s > 8 && s < 32) continue;
    const q = plan2(f, s + 0.8, d + 0.4), q2 = plan2(f, s + 1.6, d + 0.8);
    if (!pointInPoly(q[0], q[1], r) || !pointInPoly(q2[0], q2[1], r)) continue;
    const v = noise(s, d);
    if (v < 0.35) continue;
    if (v > 0.99) g.light('#ffe0b8', 1.8); else g.surf({ mat: 'metal', color: tones[Math.floor(v * 50) % 5], scan: 'none', glow: 0.1 + v * 0.12, rough: -0.4 });
    P.ceil(f, s, d, s + 1.55, d + 0.76, SOFFIT - 0.03, 1, 1);
  }
  const rng = new Rng(63);
  bed(g, f, 6, 30, DECK, -7, rng, 1, 5);
  for (let s = 9; s < 30; s += 7) { const q = at(f, s, DECK, -9); g.surf('timber', '#4a3e34'); g.cyl(q[0], q[1], q[2], 0.12, 2.5, 5); tuft(g, q[0], q[1] + 2.2, q[2], 1.5, 1.6, rng, 6); }
}
