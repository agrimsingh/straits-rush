import type { Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroWindow } from '../../api';
import { beam, coat, face, lamp, spandrel, tan } from './kit';
import type { K } from './kit';
import { box, F, M, P, ring, TOP1, TOP2, W, Y } from './plan';
import type { Skin } from './plan';
import { outline, T1, T2 } from './tower';
import type { Tower } from './tower';

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Cheaper member for distant LODs: a two-sided ribbon. */
function strut(k: K, a: Vec3, b: Vec3, w: number) {
  if (dist(a, b) < 0.05) return;
  if (!k.lod) { beam(k.m, a, b, w); return; }
  const h = w * 0.6, o = (p: Vec3, x: number, y: number, z: number): Vec3 => [p[0] + x, p[1] + y, p[2] + z];
  const flat = Math.abs(a[1] - b[1]) < dist(a, b) * 0.7;
  const q: Vec3[] = flat ? [o(a, 0, -h, 0), o(b, 0, -h, 0), o(b, 0, h, 0), o(a, 0, h, 0)] : [o(a, -h, 0, -h), o(b, -h, 0, -h), o(b, h, 0, h), o(a, h, 0, h)];
  k.m.quad(q[0], q[1], q[2], q[3]); k.m.quad(q[3], q[2], q[1], q[0]);
}

/** Opening in a lattice patch: between heights v0 and v1, from u = lo(v) to u = hi(v). `bars` counts the transoms crossing it. */
interface Hole { v0: number; v1: number; lo: (v: number) => number; hi: (v: number) => number; bars: number }
interface Weave { pitch?: number; dense?: boolean; hole?: Hole; edge?: boolean }

/** Open lattice over a four-cornered patch (bottom-left, bottom-right, top-right, top-left). */
function lattice(k: K, p: Vec3[], o: Weave = {}) {
  const m = k.m, sc = [1, 1.8, 3][k.lod], w = [0.2, 0.36, 0.7][k.lod], hole = o.hole, pitch = (o.pitch ?? 3.2) * sc;
  const nu = Math.max(2, Math.round(Math.max(dist(p[0], p[1]), dist(p[3], p[2])) / (pitch * (o.dense ? 0.45 : 1))));
  const nv = Math.max(2, Math.round(Math.max(dist(p[0], p[3]), dist(p[1], p[2])) / pitch));
  const Q = (u: number, v: number) => mix(mix(p[0], p[1], u), mix(p[3], p[2], u), v);
  const inside = (u: number, v: number) => !!hole && v > hole.v0 && v < hole.v1 && u > hole.lo(v) && u < hole.hi(v);
  // Member from a to b in patch space, cut where it crosses the opening.
  const line = (a: Vec2, b: Vec2, width: number) => {
    if (!hole) { strut(k, Q(...a), Q(...b), width); return; }
    const N = 24, pt = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const edgeAt = (t0: number, t1: number) => { const s = inside(...pt(t0)); for (let i = 0; i < 8; i++) { const c = (t0 + t1) / 2; if (inside(...pt(c)) === s) t0 = c; else t1 = c; } return (t0 + t1) / 2; };
    let start = inside(...a) ? -1 : 0, prev = start < 0;
    for (let i = 1; i <= N; i++) {
      const now = inside(...pt(i / N));
      if (now !== prev) { const t = edgeAt((i - 1) / N, i / N); if (now) strut(k, Q(...pt(start)), Q(...pt(t)), width); else start = t; prev = now; }
    }
    if (!prev) strut(k, Q(...pt(start)), Q(...b), width);
  };
  m.use(M.lattice);
  for (let i = 1; i < nu; i++) line([i / nu, 0], [i / nu, 1], o.dense ? w * 1.3 : w);
  for (let j = 1; j < nv; j++) line([0, j / nv], [1, j / nv], w);
  if (!k.lod && !o.dense) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (inside((i + 0.5) / nu, (j + 0.5) / nv) || inside(i / nu, j / nv) || inside((i + 1) / nu, (j + 1) / nv) || inside(i / nu, (j + 1) / nv) || inside((i + 1) / nu, j / nv)) continue;
    const flip = (i + j) % 2;
    strut(k, Q((i + flip) / nu, j / nv), Q((i + 1 - flip) / nu, (j + 1) / nv), w * 0.6);
  }
  if (hole) {
    const { v0, v1, lo, hi } = hole;
    strut(k, Q(lo(v0), v0), Q(hi(v0), v0), w * 1.8); strut(k, Q(lo(v1), v1), Q(hi(v1), v1), w * 1.8);
    strut(k, Q(lo(v0), v0), Q(lo(v1), v1), w * 1.8); strut(k, Q(hi(v0), v0), Q(hi(v1), v1), w * 1.8);
    for (let i = 1; i <= hole.bars; i++) { const v = v0 + ((v1 - v0) * i) / (hole.bars + 1); strut(k, Q(lo(v), v), Q(hi(v), v), w * 1.3); }
    if (!k.lod) for (const t of [0.33, 0.67]) strut(k, Q(lo(v0) + (hi(v0) - lo(v0)) * t, v0), Q(lo(v1) + (hi(v1) - lo(v1)) * t, v1), w * 0.8);
  }
  const e = o.edge === false ? w : w * 2.2;
  for (let i = 0; i < 4; i++) if (o.edge !== false || i === 0 || i === 3) strut(k, p[i], p[(i + 1) % 4], e);
}

const BACK = coat('#7a746a', 0.75);
type Edge = (s: number) => number;
/** Glass-clad screen on frame f between s0 and s1, between two sloping edges. Rows line up with `base`; `ends` closes the left (1) and right (2) edges. */
function screen(k: K, f: HeroFrame, s0: number, s1: number, bot: Edge, top: Edge, skin: Skin, seed: number, base: number, ends: number) {
  const m = k.m, th = 0.4, b0 = bot(s0), b1 = bot(s1), t0 = Math.max(top(s0), b0 + 0.02), t1 = Math.max(top(s1), b1 + 0.02);
  if (s1 - s0 < 0.05 || Math.max(t0 - b0, t1 - b1) < 0.05) return;
  const w = spandrel(skin.tints[seed % skin.tints.length], seed, skin.refl - (seed % 3) * 0.02), n = Math.max(1, Math.round((s1 - s0) / 1.35));
  const low = Math.max(b0, b1), mid = Math.min(t0, t1), R = 1.3;
  const edgeW: HeroWindow = { ...w, bars: [n, 1], frameColor: skin.bar };
  if (k.lod) {
    const flat = Math.abs(t0 - t1) < 0.01 && Math.abs(b0 - b1) < 0.01;
    m.window(at(f, s0, b0), at(f, s1, b1), at(f, s1, t1), at(f, s0, t0), { ...edgeW, bars: [n, flat ? Math.max(1, Math.round((t0 - b0) / R)) : 1] });
  } else if (mid - low < 0.6) m.window(at(f, s0, b0), at(f, s1, b1), at(f, s1, t1), at(f, s0, t0), edgeW);
  else {
    // Level rows on a shared grid, with sloped pieces above and below.
    const ys = [low];
    for (let y = base + Math.ceil((low - base + 0.5) / R) * R; y < mid - 0.5; y += R) ys.push(y);
    ys.push(mid);
    const nr = ys.length - 1, vw: HeroWindow = { ...w, bars: [n, nr], frameColor: skin.bar };
    for (let i = 0; i < n; i++) for (let j = 0; j < nr; j++) {
      const crop: [number, number, number, number] = [i / n, j / nr, (i + 1) / n, (j + 1) / nr];
      m.pane(f, s0 + ((s1 - s0) * i) / n, ys[j], s0 + ((s1 - s0) * (i + 1)) / n, ys[j + 1], 0, { ...vw, crop });
    }
    if (Math.max(t0, t1) - mid > 0.01) m.window(at(f, s0, mid), at(f, s1, mid), at(f, s1, t1 + 0.02), at(f, s0, t0 + 0.02), edgeW);
    if (low - Math.min(b0, b1) > 0.01) m.window(at(f, s0, b0 - 0.02), at(f, s1, b1 - 0.02), at(f, s1, low), at(f, s0, low), edgeW);
  }
  if (k.lod === 2) { m.window(at(f, s1, b1, -th), at(f, s0, b0, -th), at(f, s0, t0, -th), at(f, s1, t1, -th), w); return; }
  m.use(BACK);
  m.quad(at(f, s1, b1, -th), at(f, s0, b0, -th), at(f, s0, t0, -th), at(f, s1, t1, -th));
  m.quad(at(f, s0, t0), at(f, s1, t1), at(f, s1, t1, -th), at(f, s0, t0, -th));
  m.quad(at(f, s0, b0, -th), at(f, s1, b1, -th), at(f, s1, b1), at(f, s0, b0));
  if (ends & 1) face(m, [at(f, s0, b0), at(f, s0, b0, -th), at(f, s0, t0, -th), at(f, s0, t0)], tan(f, -1));
  if (ends & 2) face(m, [at(f, s1, b1), at(f, s1, b1, -th), at(f, s1, t1, -th), at(f, s1, t1)], tan(f, 1));
}

/** Screen along one side of a tower from u0 to u1, with an optional cut-out [u0, u1, sill, head at left, head at right]. */
function crownWall(k: K, t: Tower, fi: number, y0: number, u0: number, u1: number, h0: number, h1: number, cut?: [number, number, number, number, number]) {
  const sd = t.sides[fi], top = (u: number) => y0 + h0 + ((h1 - h0) * (u - u0)) / (u1 - u0);
  for (const sg of sd.segs) {
    const f = sg.f, T = (s: number) => top(sg.u0 + s), B = () => y0, seed = fi * 10 + sg.i;
    const l = Math.max(0, u0 - sg.u0), r = Math.min(f.len, u1 - sg.u0);
    if (r <= l) continue;
    // At the tower's corners the adjoining screen closes the edge.
    const joined = t === T1, e0 = (u0 > 0 || !joined) && sg.u0 + l <= u0 + 0.01 ? 1 : 0, e1 = (u1 < sd.len - 0.01 || !joined) && sg.u0 + r >= u1 - 0.01 ? 2 : 0;
    const put = (p: number, q: number, lo: Edge, hi: Edge, e: number) => screen(k, f, p, q, lo, hi, sd.skin, seed, y0, e);
    const a = cut ? Math.max(l, cut[0] - sg.u0) : r, b = cut ? Math.min(r, cut[1] - sg.u0) : r;
    if (!cut || b <= a) { put(l, r, B, T, e0 | e1); continue; }
    const head = (s: number) => y0 + cut[3] + ((cut[4] - cut[3]) * (sg.u0 + s - cut[0])) / (cut[1] - cut[0]);
    put(l, a, B, T, e0 | 2); put(b, r, B, T, 1 | e1);
    put(a, b, B, () => y0 + cut[2], 0); put(a, b, head, T, 0);
  }
}

/** White villa pavilion on the roof deck. */
function villa(k: K, s0: number, d0: number, s1: number, d1: number, y: number, floors: number, seed: number) {
  const { m, lod } = k, c: Vec2[] = [[s0, d1], [s1, d1], [s1, d0], [s0, d0]], H = 3.8;
  c.forEach((a, i) => {
    const f = F(a, c[(i + 1) % 4]), n = Math.max(2, Math.round(f.len / 4.5)), w = f.len / n;
    for (let j = 0; j < floors; j++) {
      const h = y + j * H;
      m.use(M.white); m.box(f, 0, h + H - 0.7, -0.6, f.len, h + H, 0.5, lod === 2 ? 1 : 49);
      for (let q = 0; q < n; q++) {
        const win: HeroWindow = { room: 'home', tint: '#4c5258', lit: (q + i + j + seed) % 3 === 0 ? 0.6 : 0, kelvin: 2900 + (i % 2) * 500, reflect: 0.4, seed: seed * 40 + i * 10 + q + j * 5, blind: q % 2 ? 0.3 : 0 };
        m.pane(f, q * w, h, (q + 1) * w, h + H - 0.7, lod ? 0 : -0.5, win);
        if (lod < 2) { m.use(M.white); m.box(f, q * w, h, -0.6, q * w + 0.5, h + H - 0.7, 0.2, 13); }
      }
      if (lod < 2) { m.use(M.white); m.box(f, f.len - 0.5, h, -0.6, f.len, h + H - 0.7, 0.2, 13); }
    }
  });
  m.use(M.white); m.cap(ring(c), y + floors * H);
}

function deck(k: K, t: Tower) {
  const y = k.g + Y(t.roof);
  k.m.use(M.roof); k.m.cap(outline(t), y);
  if (k.lod < 2) for (const sd of t.sides) for (const sg of sd.segs) { k.m.use(coat('#3a3c3e', 0.6)); k.m.box(sg.f, 0, y, -0.3, sg.f.len, y + 1.1, 0, 19); }
  return y;
}

function beacon(m: HeroMesh, p: Vec3) { m.use(lamp('#ff3020', 2)); m.cyl(p[0], p[2], 0.3, p[1], p[1] + 0.5, 6); }

/** Tower 1: gold L-shaped frame peaking at the north corner, open lattice rising from the deck on the south sides to a short ridge. */
function crown1(k: K) {
  const t = T1, y = deck(k, t), H = k.g + TOP1 - y, L3 = t.sides[3].len;
  crownWall(k, t, 0, y, 0, 23, 20, 13, [5, 19.5, 3.4, 15, 9.6]);
  crownWall(k, t, 3, y, L3 - 19.5, L3, 13, 20, [L3 - 16.5, L3 - 4.5, 3.4, 9.8, 15]);
  villa(k, t.s0 + 3, t.d0 + 3, t.s1 - 3.5, t.d1 - 3, y, 3, 1);
  // Dark plant enclosure over the villa.
  const core = box(t.s0 + 6, t.d0 + 6, t.s0 + 15, t.d1 - 7);
  k.m.use(coat('#4a4c4e', 0.7)); k.m.prism(core, y + 11.4, y + 19);
  if (!k.lod) {
    k.m.use({ mat: 'louvre', tint: '#3e4042' }); k.m.prism(box(t.s0 + 5.95, t.d0 + 5.95, t.s0 + 15.05, t.d1 - 6.95), y + 13, y + 18);
    const c = P(t.s0 + 10, -16); k.m.use(M.frame); k.m.cyl(c[0], c[1], 1.4, y + 19, y + 20.2, 12);
  }
  const a = t.s0 + 0.8, b = t.s1 - 0.8, lo = t.d0 + 0.8, hi = t.d1 - 0.8, Q = (s: number, d: number, h: number) => W(s, d, y + h);
  const A = Q(31, -15.5, H), B = Q(31.4, -11.5, H - 3), C = Q(17, -11, H - 10);
  const S0 = Q(b, lo, 0), E0 = Q(a, lo, 0), E = Q(a, lo, 21), W0 = Q(b, hi, 0), N = Q(a, hi, 18);
  // Behind the gold frame the lattice starts at the frame's top edge, leaving the cut-outs clear.
  const W1 = Q(b, hi, 11), F1 = Q(t.s0 + 22.5, hi, 0), F2 = Q(t.s0 + 22.5, hi, 11.5), G1 = Q(a, t.d0 + 3, 0), G2 = Q(a, t.d0 + 3, 11.5);
  const ramp = (p: number, q: number, v0: number, v1: number) => (v: number) => p + ((q - p) * (v - v0)) / (v1 - v0);
  // South-east: near-vertical face with a tall trapezoid opening.
  lattice(k, [S0, E0, E, A], { hole: { v0: 0.14, v1: 0.72, lo: () => 0.14, hi: ramp(0.62, 0.5, 0.14, 0.72), bars: 5 } });
  // South-west.
  lattice(k, [W0, S0, A, B], { hole: { v0: 0.25, v1: 0.7, lo: () => 0.3, hi: ramp(0.8, 0.62, 0.25, 0.7), bars: 3 } });
  // North-west: triangular opening above the frame.
  lattice(k, [N, W1, B, C], { hole: { v0: 0.2, v1: 0.68, lo: ramp(0.3, 0.68, 0.2, 0.68), hi: () => 0.9, bars: 2 } });
  lattice(k, [F1, W0, W1, F2], { edge: false });
  lattice(k, [E0, G1, G2, mix(E0, E, 0.55)], { edge: false });
  lattice(k, [E, N, C, C], { dense: true });
  lattice(k, [E, C, B, A], { dense: true });
  if (k.lod < 2) beacon(k.m, A);
}

/** Tower 2: broad lattice vault, highest toward the north-east. */
function crown2(k: K) {
  const t = T2, y = deck(k, t), H = k.g + TOP2 - y;
  crownWall(k, t, 0, y, 0, 23, 13, 10, [5, 17, 3.2, 9.8, 7.8]);
  villa(k, t.s0 + 4, t.d0 + 4, t.s1 - 6, t.d1 - 4, y, 2, 2);
  const a = t.s0 + 1, b = t.s1 - 1, dc = (t.d0 + t.d1) / 2, hw = (t.d1 - t.d0) / 2 - 0.8;
  // Cross-section from the north-west foot over the roof to the south-east foot: [across, up].
  const sec: Vec2[] = [[1, 0], [0.82, 0.72], [0.6, 0.94], [0.25, 1], [-0.25, 1], [-0.6, 0.94], [-0.82, 0.72], [-1, 0]];
  const arch = (u: number, i: number): Vec3 => {
    const [c, v] = sec[i], h = H * (1 - 0.5 * u ** 1.8);
    return W(a + (b - a) * u + 4 * v * (1 - u) - 2 * v * u, dc + hw * c, y + h * v);
  };
  const st = [0, 0.55, 1];
  for (let j = 0; j + 1 < st.length; j++) for (let i = 0; i + 1 < sec.length; i++) {
    const p = [arch(st[j], i), arch(st[j + 1], i), arch(st[j + 1], i + 1), arch(st[j], i + 1)];
    if (i === 0 && j === 0) lattice(k, [mix(p[0], p[3], 0.6), mix(p[1], p[2], 0.6), p[2], p[3]], { edge: false, pitch: 2.4 });
    else if (i === 6 && j === 0) lattice(k, [p[1], p[0], p[3], p[2]], { hole: { v0: 0.25, v1: 0.82, lo: () => 0.15, hi: (v) => 0.85 - 0.4 * (v - 0.25), bars: 3 } });
    else lattice(k, p, { dense: i > 0 && i < 6, edge: false, pitch: 2.4 });
  }
  // End walls under both arches.
  for (const u of [0, 1]) {
    const s = a + (b - a) * u, foot = (i: number) => W(s, dc + hw * sec[i][0], y);
    for (let i = 1; i < 6; i++) lattice(k, [foot(i), foot(i + 1), arch(u, i + 1), arch(u, i)], { edge: false, pitch: 2.4 });
    lattice(k, [foot(0), foot(1), arch(u, 1), arch(u, 1)], { edge: false });
    lattice(k, [foot(6), foot(7), arch(u, 6), arch(u, 6)], { edge: false });
    for (let i = 0; i < 7; i++) strut(k, arch(u, i), arch(u, i + 1), [0.5, 0.8, 1.4][k.lod]);
  }
  if (k.lod < 2) beacon(k.m, mix(arch(0, 3), arch(0, 4), 0.5));
}

export function crowns(k: K) { crown1(k); crown2(k); }
