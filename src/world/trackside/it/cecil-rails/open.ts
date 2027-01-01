// Open boundary along Cecil Street. The kerbside planting stands clear behind a low black and white kerb,
// as in the photos of the street, and spaced chevron bollards or one slim rail hold the edge.
// Everything is generated into cecil-bake's pack and shares its materials and draw calls.
import * as THREE from 'three';
import { BED, CUTS, GROUND_END, S0 } from '../../../roads/iterate/cecil-bake/layout';
import { merge, type Frame, type Placement } from '../../../roads/iterate/cecil-bake/pack';
import { shrub, soil, tapered } from '../../../roads/iterate/cecil-fit/beds';
import { ASPECT, Mats, Rng, UP, clamp, norm, type Mesh, type V } from '../../../roads/iterate/cecil-fit/mesh';
import { bollard } from '../../../roads/iterate/cecil-fit/props';
import { cecilEdges, type CecilHost } from '../../../roads/iterate/edges-fix/cecil';
import { guarded } from '../../../roads/iterate/edges-fix/plan';
import { watchers } from '../../../roads/iterate/edges-fix/watchers';
import type { TracksideCut } from '../../types';
import { LOOKS, nose, openNose, type Look } from './flag';

type Placed = Placement & { s: number };

/** Height of the kerb above the road. */
const KERB_H = 0.2;
/** Metres between bollards along beds and along open pavement. */
const GAP = 6, WALK_GAP = 3;
/** Height of the rail along beds and on open pavement, and its own light. */
const TOP = 0.78, LOW = 0.74, GLOW = 0.2;
/** Scale of the replanted cover, and of the lower cover before spectators. */
const TALL = 1.15, LOW_TALL = 0.95;
const Z0 = 0.28, STEP = 2.4;
const CUT0 = 112, JOIN = 1630, ENTRY = 1486;
/** Depth of the kerbside strip that the Maxwell Road verges lay before s 1500. */
const ENTRY_DEPTH = 1.65;
/** Where the kit's own painted kerb runs a metre inside the edge on the bend into Cecil Street. */
const INNER: [number, number, number][] = [[1486, 1547, 1], [1522, 1585, -1]];
const MOUND: Record<string, number> = { mound: 0.42, mid: 0.3, narrow: 0.18 };

const sideOf = (f: Frame) => (f.ax * f.oz - f.az * f.ox < 0 ? 1 : -1);
const inner = (s: number, side: number) => INNER.some(([a, b, sd]) => sd === side && s >= a && s < b);

/** Back of the planted bed at each half metre, read from the beds cecil-bake laid. */
export function beds(placed: readonly Placed[], entry: boolean) {
  const A = ENTRY - 2, N = (GROUND_END - A) * 2 + 8;
  const D: Record<number, Float32Array> = { 1: new Float32Array(N), [-1]: new Float32Array(N) };
  const ix = (s: number) => clamp(Math.round((s - A) * 2), 0, N - 1);
  const fill = (side: number, a: number, b: number, d: number) => D[side].fill(d, ix(a), ix(b) + 1);
  if (entry) fill(1, ENTRY, S0 + 1, ENTRY_DEPTH);
  for (const p of placed) if (p.bend && BED[p.model]) fill(sideOf(p.frame), p.s, p.s + 6 * (p.sx ?? 1), (Z0 + BED[p.model][0]) * (p.sz ?? 1));
  // Short gaps between beds keep the line straight.
  for (const a of [D[1], D[-1]]) for (let i = 1; i < N; i++) {
    if (a[i] || !a[i - 1]) continue;
    let j = i; while (j < N && !a[j]) j++;
    if (j < N && j - i <= 10) a.fill(Math.min(a[i - 1], a[j]), i, j);
  }
  return (s: number, side: number) => D[side][ix(s)];
}

/** Splits a run into stretches behind beds and stretches of open kerb. Stretches under 6 m join a neighbour. */
export function stretches(s0: number, s1: number, bed: (s: number) => boolean): [number, number, boolean][] {
  const cuts: [number, number, boolean][] = [];
  for (let s = s0; s < s1;) {
    const b = bed(s); let e = s; while (e < s1 && bed(e) === b) e = Math.min(s1, e + 0.5);
    const prev = cuts[cuts.length - 1];
    if (prev && (e - s < 6 || (prev[1] - prev[0] < 6 && cuts.length === 1))) { if (e - s >= 6) prev[2] = b; prev[1] = e; } else cuts.push([s, e, b]);
    s = e;
  }
  return cuts;
}

/** Low black and white kerb stones with a sloped face. `plain` leaves them unpainted. */
function kerb(m: Mesh, x0: number, x1: number, seed: number, plain = false, h = KERB_H) {
  const L = x1 - x0; if (L < 0.5) return;
  const R = new Rng(seed), n = Math.max(2, 2 * Math.round(L / 2)), w = L / n, c = 0.05, back = plain ? 0.16 : 0.32;
  m.occ((p) => 0.6 + 0.4 * clamp(p[1] / h)).lit(0);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, b = a + w;
    m.use(plain ? 'kerb' : i % 2 ? 'crdark' : 'crpale', R.r(0.88, 1.06));
    m.poly([[a, -0.3, 0], [b, -0.3, 0], [b, h - c, 0.02], [a, h - c, 0.02]], [0, 0, -1]);
    m.poly([[a, h - c, 0.02], [b, h - c, 0.02], [b, h, 0.02 + c], [a, h, 0.02 + c]], [0, 1, -1]);
    m.poly([[a, h, 0.02 + c], [b, h, 0.02 + c], [b, h, back], [a, h, back]], UP);
    if (i === 0) m.poly([[a, -0.3, 0], [a, -0.3, back], [a, h, back], [a, h, 0.04]], [-1, 0, 0]);
    if (i === n - 1) m.poly([[b, -0.3, 0], [b, -0.3, back], [b, h, back], [b, h, 0.04]], [1, 0, 0]);
  }
}

/** One low rail on posts. */
function rail(m: Mesh, x0: number, x1: number, top: number, out: number, r: number, marks: boolean) {
  const L = x1 - x0, n = Math.max(1, Math.round(L / STEP)), P = L / n, seg = m.far ? 3 : 5, k = m.far ? 1.3 : 1;
  const at = (x: number, y: number): V => [x, y, out];
  m.occ(1).use('crrail', 1.2).lit(GLOW);
  for (let i = 0; i < n; i++) m.tube(at(x0 + i * P, top), at(x0 + (i + 1) * P, top), r * k, r * k, seg);
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * P, q = r + 0.01;
    m.use('crrail', 1.05).lit(GLOW).tube(at(x, -0.1), at(x, top + 0.04), q, q, seg, true);
    if (marks && !m.far && i % 2 === 0) m.use('crmark').lit(0.3).tube(at(x, top - 0.17), at(x, top - 0.09), q + 0.007, q + 0.007, 6);
  }
}

function posts(m: Mesh, L: number, gap: number, y: number, z: number, skip: (x: number) => boolean = () => false) {
  const n = Math.max(1, Math.round(L / gap));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * L) / n;
    if (skip(x)) continue;
    m.at(x, y, z); bollard(m, 0.08, 0.05);
  }
  m.home().lit(0).occ(1);
}

/** Low clipped hedge with rounded shoulders. `wave` swells it into clumps along the bed. */
function hedge(m: Mesh, W: number, H: number, h: number, seed: number, cells: number[], tint: string, wave: number) {
  const R = new Rng(seed), far = m.far, L = 6, y0 = 0.24, z0 = Z0 + 0.04, z1 = Z0 + W - 0.1, D = z1 - z0, ph = R.r(0, 6);
  const base = (t: number) => Math.max(y0, soil(H, t)) - 0.06;
  const swell = (x: number) => 1 + wave * Math.sin((x / L) * 6.283 * 3 + ph);
  const skin = (x: number, t: number) => base(t) + h * swell(x) * (0.55 + 0.45 * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(t)))));
  const nrm = (p: V): V => [0, 1.1, ((p[2] - z0) / D - 0.5) * 2.2];
  const ao = (p: V) => clamp(0.5 + (0.6 * (p[1] - y0)) / (h + H * 0.8), 0.45, 1);
  // Core that fills the gaps between cards.
  m.occ(0.8).use('leaf2', 1.1).lit(0);
  const nu = far ? 3 : 9, nv = far ? 2 : 4;
  const C = (i: number, j: number): V => { const x = (L * i) / nu, t = 0.08 + (0.84 * j) / nv; return [x, j === 0 || j === nv ? 0.15 : skin(x, t) - 0.16, z0 + t * D]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) m.poly([C(i, j), C(i + 1, j), C(i + 1, j + 1), C(i, j + 1)], [0, 1, (j + 0.5) / nv - 0.5]);
  const s0 = far ? 0.8 : 0.46, step = far ? 0.6 : 0.27, rows = far ? 2 : Math.max(3, Math.round(D / 0.3));
  const card = (c: V, rt: V, up: V, s: number) => { const k = R.pick(cells); m.use(tint, R.r(1.05, 1.27)).card(k, c, norm(rt), norm(up), s * ASPECT[k], s, nrm, ao, false, R.f() < 0.5); };
  for (let x = step / 2; x < L; x += step) {
    const xx = x + R.r(-0.07, 0.07);
    card([xx, y0 + h * 0.42 * swell(xx), z0 + 0.04], [1, R.r(-0.15, 0.15), R.r(-0.45, 0.45)], [R.r(-0.2, 0.2), 1, 0.45], s0 * R.r(0.95, 1.15));
    for (let j = 0; j < rows; j++) {
      const t = (j + R.r(0.3, 0.7)) / rows, a = R.r(0, 3.14), lean = (t - 0.5) * 1.6;
      card([xx, skin(xx, t) - 0.1, z0 + t * D], [Math.cos(a), 0, Math.sin(a)], [-Math.sin(a) * 0.6, 1, lean + Math.cos(a) * 0.5], s0 * R.r(0.9, 1.15));
    }
    if (!far) card([xx, skin(xx, 0.9) - 0.18, z1 - 0.06], [1, 0, R.r(-0.4, 0.4)], [0, 1, -0.4], s0);
  }
}

/** Rounded humps of low groundcover that spill over the kerb, as along the Frasers Tower frontage. */
function humps(m: Mesh, W: number, H: number, h: number, seed: number) {
  const R = new Rng(seed), far = m.far, L = 6, n = 4, P = L / n;
  const nrm = (p: V): V => [0, 1.1, ((p[2] - Z0) / W - 0.5) * 2];
  const ao = (p: V) => clamp(0.5 + (p[1] - soil(H, (p[2] - Z0) / W) + 0.1) * 1.3, 0.45, 1);
  const rows = Math.max(2, Math.round(W / (far ? 0.9 : 0.36))), step = far ? 0.6 : 0.3;
  const tops = Array.from({ length: n }, () => R.r(0.85, 1.15));
  for (let j = 0; j < rows; j++) for (let x = R.r(0, step * 0.6); x < L; x += step * R.r(0.85, 1.15)) {
    const t = (j + R.r(0.2, 0.7)) / rows, q = x / P, i = Math.min(n - 1, Math.floor(q)), u = q - i;
    const hump = 0.65 + 0.35 * Math.sin(Math.PI * u) * tops[i];
    const y = soil(H, t) - 0.08, z = Z0 + t * W, a = R.r(-1.2, 1.2), rt: V = [Math.cos(a), 0, Math.sin(a)];
    const up = norm([R.r(-0.15, 0.15), 1, (t - 0.5) * 1.1]);
    if (t < 0.72 || j === 0) {
      const k = R.pick([9, 8, 9]), s = h * hump * (0.9 + 0.25 * t) * R.r(0.92, 1.08);
      m.use(i % 2 ? 'crfresh' : 'crlime', R.r(1.05, 1.27)).card(k, [x, y, z], rt, up, s * ASPECT[k] * (far ? 1.5 : 1.25), s, nrm, ao, true, R.f() < 0.5);
    } else {
      const k = R.pick([11, 10, 13]), s = h * 0.95 * (far ? 1.4 : 1);
      m.use('crfresh', R.r(1.0, 1.25));
      for (const o of far ? [0] : [0, 1.57]) m.card(k, [x, y + s * 0.4 * hump, z], [Math.cos(a + o), 0, Math.sin(a + o)], up, s * ASPECT[k], s, nrm, ao, false, R.f() < 0.5);
    }
  }
}

/** Tidy planting for one six-metre piece of a bed. */
function replant(m: Mesh, bed: string, kind: string, low: boolean, v: number) {
  const W = BED[bed][0], H = MOUND[bed], k = low ? LOW_TALL : TALL, seed = v * 23 + bed.length * 7;
  if (kind === 'hedge') hedge(m, W, H, 0.55 * k, seed, [11, 13, 10, 11], 'crfresh', 0.04);
  else if (kind === 'strap') humps(m, W, H, 0.62 * k, seed);
  else {
    hedge(m, W, H, 0.5 * k, seed, [13, 11, 12, 10], 'crlime', 0.14);
    if (!low && bed !== 'narrow') {
      const R = new Rng(seed + 5);
      for (let x = R.r(0.8, 2); x < 5.5; x += R.r(2.2, 3.2)) shrub(m, R, [x, soil(H, 0.65) + 0.15, Z0 + W * 0.68], R.r(0.4, 0.55), 0.6 * k, [10, 12, 11], 'crfresh');
    }
  }
}

/**
 * Plain edging and low cover at the foot of a bed that stands behind the kit's own kerb. The shoulder between
 * the two is drivable and stays clear.
 */
function foot(m: Mesh, L: number, seed: number, bed: (x: number) => boolean) {
  const R = new Rng(seed), h = 0.16, n = Math.max(1, Math.ceil(L / 2)), w = L / n;
  kerb(m, 0, L, seed, true, h);
  m.occ(0.7).use('soil');
  for (let i = 0; i < n; i++) m.poly([[i * w, h - 0.03, 0.16], [(i + 1) * w, h - 0.03, 0.16], [(i + 1) * w, 0.22, 0.45], [i * w, 0.22, 0.45]], UP);
  const nrm = (): V => [0, 1, -0.6], ao = (p: V) => clamp(0.5 + (p[1] - 0.1) * 1.2, 0.45, 1);
  for (let x = 0.2; x < L - 0.1; x += m.far ? 0.6 : 0.28) {
    if (!bed(x)) continue;
    const k = R.pick([11, 13, 10, 11]), s = (m.far ? 0.65 : 0.44) * R.r(0.9, 1.15), a = R.r(-0.6, 0.6);
    m.use('crfresh', R.r(1.0, 1.25)).card(k, [x, 0.3, 0.26], [Math.cos(a), 0, Math.sin(a)], norm([0, 1, 0.5]), s * ASPECT[k], s, nrm, ao, false, R.f() < 0.5);
  }
}

function leftEdge(H: CecilHost, path: number, s: number, o: Frame): Frame {
  const f = H.t.frameAt(path, s), d = f.L;
  o.x = f.x + f.fz * d; o.z = f.z - f.fx * d; o.ax = f.fx; o.az = f.fz; o.ox = f.fz; o.oz = -f.fx;
  o.y = H.t.pointAt(path, s, d).y;
  return o;
}

type Run = [number, number, number];
/** The stretches of edge that carried the railing. */
function runs(H: CecilHost) {
  const fans = watchers(H.t, H.ts, S0, GROUND_END, H.spots), out: Run[] = [];
  for (const [a, b, side] of CUTS) {
    const from = H.cut && side > 0 && a > 1600 ? JOIN : a;
    for (const [s0, s1] of guarded(from, b, side, H.t.data.corners ?? [], fans)) out.push([s0, s1, side]);
  }
  return out;
}

/** Removes the kit's plinth where the low kerb replaces it. */
function plinth(H: CecilHost, list: Run[]): TracksideCut {
  const box = new THREE.Box3(), keep = (H.ts.edgeCover?.posts ?? []).filter((p) => p.sign);
  for (let s = S0; s <= GROUND_END; s += 10) for (const side of [1, -1]) { const f = H.edge(s, side); box.expandByPoint(new THREE.Vector3(f.x, f.y, f.z)); }
  box.expandByScalar(6);
  return {
    layers: ['solid', 'detail'], box,
    hit(x, y, z) {
      const l = H.t.locateOn(0, x, y, z), up = y - l.y, side = l.offset > 0 ? 1 : -1;
      if (up < -0.4 || up > 0.45 || l.s < S0 || l.s > GROUND_END) return false;
      const f = H.t.frameAt(0, l.s), d = side > 0 ? l.offset - f.L : -l.offset - f.R;
      if (d < -0.08 || d > 0.45 || !list.some(([a, b, sd]) => sd === side && l.s > a && l.s < b)) return false;
      return !keep.some((p) => Math.abs(p.x - x) < 0.3 && Math.abs(p.z - z) < 0.3);
    },
  };
}

/** Lays the open boundary into `H.placed` and returns its length in metres. */
function openCecil(H: CecilHost, look: Look, list: Run[]): number {
  const M = new Mats(H.pack), tag = 'cr-' + look;
  const def = (name: string, scan: string, hex: number, rough: number, metal: number, kind: number) => { if (!H.pack.mats.some((q) => q.name === name)) M.def(name, scan, hex, rough, metal, kind); };
  def('crrail', 'painted-metal', 0x446e54, 0.45, 0.1, 1);
  def('crmark', 'paint', 0xc8a040, 0.4, 0, 0);
  def('crpale', 'kerb', 0xb4b2ac, 0.8, 0, 1);
  def('crdark', 'kerb', 0x343436, 0.8, 0, 1);
  def('crfresh', 'foliage', 0xc8ffb0, 0.8, 0, 8);
  def('crlime', 'foliage', 0xd8ff98, 0.8, 0, 8);
  const depth = beds(H.placed, H.entry);
  let metres = 0, id = 0;

  /** Lays [a, b] in pieces of at most 30 m. */
  const lay = (a: number, b: number, s: (u: number) => number, frame: (u: number, out: Frame) => Frame, draw: (m: Mesh, u: number, L: number) => void) => {
    const pieces = Math.max(1, Math.ceil((b - a) / 30)), L = (b - a) / pieces, tmp = H.edge(S0, 1);
    for (let i = 0; i < pieces; i++) {
      const u = a + i * L, name = `${tag}r${id++}`;
      M.put(name, (m) => draw(m, u, L), L);
      H.placed.push({ model: name, s: s(u), frame: frame(u, H.edge(S0, 1)), bend: (k) => frame(u + k, tmp), u0: u });
    }
    metres += b - a;
  };
  /** The marker along a planted bed. */
  const mark = (m: Mesh, L: number, z: number) => {
    if (look === 'rail') rail(m, 0, L, TOP, 0.4, 0.036, false);
    else posts(m, L, GAP, KERB_H + 0.1, z);
  };

  for (const p of H.placed) {
    if (!p.bend) continue;
    const q = /^cf-(mound|mid|narrow)-(\w+?)(-low)?-(\d)$/.exec(p.model), name = `cr-${p.model}`;
    if (q) {
      if (!H.pack.models.has(name)) M.put(name, (m) => replant(m, q[1], q[2], !!q[3], +q[4]), 6);
      p.model = name;
    } else if (p.model.startsWith('cfcut')) {
      const seed = 51 + +p.model.slice(5) * 9;
      if (!H.pack.models.has(name)) M.put(name, (m) => { tapered(m, 6, () => 2.2, 0.34); kerb(m, 0, 6, 3); humps(m, 2.2, 0.4, 0.62 * TALL, seed); }, 6);
      p.model = name;
    }
  }

  const cp = H.t.data.paths.findIndex((p) => p.id === 'park-cut');
  for (const [s0, s1, side] of list) {
    const u0 = H.entry && side > 0 && s0 === S0 ? ENTRY : s0;
    const frame = (u: number, o: Frame) => {
      const f = u < S0 - 10 ? leftEdge(H, 0, u, o) : H.edge(u, side, o);
      if (u0 < s0) f.y += 0.1 * clamp((S0 - u) / 2);
      return f;
    };
    const taken = H.placed.filter((p) => p.model === 'cfbollard').map((p) => H.t.locateOn(0, p.frame.x, p.frame.y, p.frame.z)).filter((l) => l.offset * side > 0).map((l) => l.s);
    const cuts = stretches(u0, s1, (s) => depth(s, side) > 0), last = cuts[cuts.length - 1];
    // A short tail of open kerb after the last bed stays open.
    if (cuts.length > 1 && !last[2] && last[1] - last[0] < 12) { cuts.pop(); cuts[cuts.length - 1][1] = last[1]; }
    for (const [c, d, bed] of cuts) lay(c, d, (u) => Math.max(S0, u), frame, (m, u, L) => {
      // Kerb where the kit has none of its own.
      let from = -1;
      for (let x = 0; x <= L + 0.01; x += 0.5) {
        const on = x < L && u + x >= S0 - 0.01 && !inner(u + x, side);
        if (on && from < 0) from = x;
        if (!on && from >= 0) { kerb(m, from, Math.min(L, x), u + from); from = -1; }
      }
      if (from >= 0) kerb(m, from, L, u + from);
      for (const [a, b, sd] of INNER) {
        const x0 = Math.max(0, Math.max(a, S0) - u), x1 = Math.min(L, b - u);
        if (sd === side && x1 - x0 > 1) { m.at(x0, 0, 0); foot(m, x1 - x0, u, (x) => depth(u + x0 + x, side) > 0); m.home(); }
      }
      if (bed) mark(m, L, 0.3);
      else if (look === 'rail') rail(m, 0, L, LOW, 0.15, 0.046, true);
      else posts(m, L, WALK_GAP, KERB_H - 0.1, 0.45, (x) => taken.some((s) => Math.abs(s - u - x) < 2));
    });
  }
  if (H.cut && cp > 0) {
    const end = H.t.data.paths[cp].length - 0.01;
    lay(CUT0, end + (JOIN - 1621), () => 1610, (u, o) => (u > end ? H.edge(Math.min(JOIN + 2, 1621 + (u - end)), 1, o) : leftEdge(H, cp, u, o)), (m, _u, L) => mark(m, L, 0.4));
  }
  return Math.round(metres);
}

type Chunk = { near: THREE.Mesh; far: THREE.Mesh };
type Span = readonly [number, number];

/**
 * Lays the boundary for cecil-bake. Returns its length and the call that takes over once the meshes of each
 * span are built. In `dev` mode that call exposes `__cecilRails.set(on)`.
 */
export function cecilBoundary(H: CecilHost, mode: Look | 'dev') {
  const list = runs(H);
  let undo: (() => void) | null = null;
  const clear = (on: boolean) => {
    if (on === !!undo) return;
    if (on) undo = H.ts.cut?.(plinth(H, list)) ?? (() => {});
    else { undo!(); undo = null; }
  };
  const stop = () => { clear(false); nose.mode = 'keep'; openNose(false); };
  if (mode !== 'dev') {
    const metres = openCecil(H, mode, list);
    nose.mode = 'open'; openNose(true);
    return { metres, bind: () => { clear(true); return stop; } };
  }
  nose.mode = 'dev';
  const base: CecilHost = { ...H, placed: H.placed.map((p) => ({ ...p })) };
  const metres = cecilEdges(H, 'bars');
  const bind = (spans: readonly Span[], chunks: Chunk[][]) => {
    const before = chunks.map((c) => c.map((q) => [q.near.geometry, q.far.geometry]));
    const made = new Map<Look, THREE.BufferGeometry[][][]>();
    const build = (look: Look) => {
      const h: CecilHost = { ...base, placed: base.placed.map((p) => ({ ...p })) };
      openCecil(h, look, list);
      const g = spans.map(([a, b], i) => {
        const here = h.placed.filter((p) => p.s >= a && p.s < b);
        return chunks[i].map((_, j) => [merge(H.pack, here, '', j === 1) ?? before[i][j][0], merge(H.pack, here, '_far', j === 1) ?? before[i][j][1]]);
      });
      made.set(look, g);
      return g;
    };
    const show = (look: Look | null) => {
      const g = look ? made.get(look) ?? build(look) : before;
      chunks.forEach((c, i) => c.forEach((q, j) => { q.near.geometry = g[i][j][0]; q.far.geometry = g[i][j][1]; }));
      clear(!!look); openNose(!!look);
    };
    const set = (on: boolean) => show(on ? LOOKS[0] : null);
    set(true);
    const w = window as unknown as Record<string, unknown>;
    w.__cecilRails = { set, show };
    return () => {
      delete w.__cecilRails; stop();
      for (const g of made.values()) g.forEach((c, i) => c.forEach((q, j) => q.forEach((x, k) => { if (x !== before[i][j][k]) x.dispose(); })));
    };
  };
  return { metres, bind };
}
