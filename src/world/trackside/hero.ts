// Near-LOD models for the detailed route: bevelled, jointed and bracketed versions of the kit pieces.
// All of them are generated along the live route.
import type { Station } from './barriers';
import { Ctx, LOD_CELL, on, type LodCell } from './ctx';
import { E, Frame, Geo, P, UP, add, cross, dot, lin, mat, mul, norm, rng, shade, sub, type Mat, type V3 } from './geo';
import { SIGNALS, type Theme } from './themes';

export type Prof = [number, number][];

const galv = mat(0x9da2a6, { pat: P.metal, metal: 0.75, rough: 0.45 });
const steel = mat(0x4a4f55, { pat: P.metal, metal: 0.6, rough: 0.5 });
const iron = mat(0x2a2c2e, { pat: P.metal, metal: 0.6, rough: 0.6 });
const black = mat(0x1d1d1e, { pat: P.rubber, rough: 0.85 });
const void_ = mat(0x0c0c0c, { rough: 1, ao: 0.3 });
const red = mat(0x94483e, { pat: P.paint, rough: 0.6 });
const amber = mat(0xb08a48, { pat: P.paint, rough: 0.55 });

const at = (s: Station, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + s.out[1] * o + y, s.o[2] + s.out[2] * o];

/** Face with automatic winding toward `n`. */
function face(g: Geo, pts: V3[], n: V3, m: Mat, uv?: (p: V3, i: number) => [number, number], ao = 1) {
  let q = pts, order = pts.map((_, i) => i);
  const c = cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!));
  if (dot(c, n) < 0) { q = [...pts].reverse(); order = order.reverse(); }
  const t = norm(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : cross(UP, n)), b = cross(n, t);
  const base = g.count;
  q.forEach((p, i) => { const [u, v] = uv ? uv(p, order[i]!) : [dot(p, t), dot(p, b)]; g.vert(p, n, u, v, m, ao); });
  for (let i = 1; i < q.length - 1; i++) g.tri(base, base + i, base + i + 1);
}

/** Box with chamfered edges, centred at (x,y,z). */
export function bevelBox(g: Geo, f: Frame, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: Mat, r = 0.02, bottom = false) {
  const h = [sx / 2, sy / 2, sz / 2], c = Math.min(r, sx / 4, sy / 4, sz / 4);
  // Chamfers this small never read on screen.
  if (c < 0.011) { g.box(f, x, y, z, sx, sy, sz, m, bottom); return; }
  const W = (p: number[]) => f.p(x + p[0]!, y + p[1]!, z + p[2]!);
  const N = (p: number[]) => f.d(p[0]!, p[1]!, p[2]!);
  // Corner point pulled in on every axis except `k`.
  const pt = (s: number[], k: number) => W(s.map((v, i) => v * (i === k ? h[i]! : h[i]! - c)));
  const uo = (x * 7.1 + y * 3.3 + f.o[0]) % 5;
  const uvFor = (k: number) => (p: V3): [number, number] => { const d = sub(p, f.o); return k === 1 ? [dot(d, f.x) + uo, dot(d, f.z)] : [dot(d, k === 0 ? f.z : f.x) + uo, dot(d, f.y) + 0.3]; };
  const S = [-1, 1];
  for (let k = 0; k < 3; k++) for (const s of S) {
    if (k === 1 && s < 0 && !bottom) continue;
    const i = (k + 1) % 3, j = (k + 2) % 3, n = [0, 0, 0]; n[k] = s;
    face(g, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const v = [0, 0, 0]; v[k] = s; v[i] = a!; v[j] = b!; return pt(v, k); }), N(n), m, uvFor(k), k === 1 ? 1 : 0.95);
  }
  for (let k = 0; k < 3; k++) for (const a of S) for (const b of S) {
    const i = (k + 1) % 3, j = (k + 2) % 3;
    if (!bottom && ((i === 1 && a < 0) || (j === 1 && b < 0))) continue;
    const v = (e: number) => { const o = [0, 0, 0]; o[k] = e; o[i] = a; o[j] = b; return o; };
    face(g, [pt(v(-1), i), pt(v(1), i), pt(v(1), j), pt(v(-1), j)], N(v(0)), m, uvFor(i));
  }
  for (const a of S) for (const b of S) for (const e of S) {
    if (!bottom && b < 0) continue;
    const v = [a, b, e];
    face(g, [pt(v, 0), pt(v, 1), pt(v, 2)], N(v), m, uvFor(0));
  }
}

/** Smooth extrusion of a profile (inner bottom, over the top, outer bottom) with optional per-edge materials. */
export function loft(g: Geo, st: Station[], prof: Prof, m: Mat | Mat[], o: { ao?: number[]; caps?: boolean; v0?: number; crease?: number } = {}) {
  const M = (k: number) => (Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m);
  const n = prof.length - 1, crease = Math.cos(((o.crease ?? 35) * Math.PI) / 180);
  const en = Array.from({ length: n }, (_, k) => { const dx = prof[k + 1]![0] - prof[k]![0], dy = prof[k + 1]![1] - prof[k]![1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l] as [number, number]; });
  const vn = (k: number, e: number): [number, number] => {
    const a = en[k]!, b = en[e];
    if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l];
  };
  const W = (s: Station, q: [number, number]): V3 => norm([s.out[0] * q[0], q[1], s.out[2] * q[0]]);
  const fwd = sub(st[st.length - 1]!.o, st[0]!.o);
  const flip = dot(cross(fwd, UP), st[0]!.out) > 0;
  let acc = o.v0 ?? 0;
  for (let k = 0; k < n; k++) {
    const el = Math.hypot(prof[k + 1]![0] - prof[k]![0], prof[k + 1]![1] - prof[k]![1]);
    const a = vn(k, k - 1), b = vn(k, k + 1), base = g.count;
    for (const s of st) {
      g.vert(at(s, ...prof[k]!), W(s, a), s.v, acc, M(k), o.ao?.[k] ?? 1);
      g.vert(at(s, ...prof[k + 1]!), W(s, b), s.v, acc + el, M(k), o.ao?.[k + 1] ?? 1);
    }
    for (let j = 0; j < st.length - 1; j++) { const i = base + j * 2; if (flip) g.idx.push(i, i + 1, i + 3, i, i + 3, i + 2); else g.idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    acc += el;
  }
  if (o.caps) for (const e of [0, 1]) {
    const s = st[e ? st.length - 1 : 0]!, nn = mul(norm(fwd), e ? 1 : -1);
    // Fan from a point low in the middle keeps mildly concave profiles filled.
    const cx = (prof[0]![0] + prof[n]![0]) / 2, cy = Math.max(prof[0]![1], prof[n]![1]) + 0.01, c = at(s, cx, cy);
    for (let k = 0; k < n; k++) face(g, [c, at(s, ...prof[k]!), at(s, ...prof[k + 1]!)], nn, M(k), (_p, i) => { const q = i === 0 ? [cx, cy] : prof[k + i - 1]!; return [q[0]! + s.v, q[1]! + 0.3]; }, 0.7);
  }
}

export function find(st: Station[], v: number): Station {
  let lo = 0, hi = st.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st[m]!.v <= v) lo = m; else hi = m; }
  const A = st[lo]!, B = st[hi]!, t = Math.min(1, Math.max(0, (v - A.v) / Math.max(1e-6, B.v - A.v)));
  return { o: add(A.o, sub(B.o, A.o), t), out: norm(add(A.out, sub(B.out, A.out), t)), v };
}
/** Frame on a station: +z toward the track, x along the barrier. */
export function frameOn(s: Station, o = 0, y = 0): Frame {
  const z = norm([-s.out[0], 0, -s.out[2]]);
  return new Frame(at(s, o, y), cross(UP, z), UP, z);
}
const inset = (p: Prof, k: number, cx: number): Prof => p.map(([x, y]) => [x + Math.sign(cx - x) * Math.min(k, Math.abs(cx - x)), y - k]);

/** Split a run into units of about `unit` metres, each queued on its LOD cell. */
export function units(c: LodCell, raw: Station[], unit: number, fn: (g: Geo, a: number, b: number, i: number, r: () => number) => void) {
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, n = Math.max(1, Math.round(L / unit));
  for (let i = 0; i < n; i++) { const a = v0 + (L * i) / n, b = v0 + (L * (i + 1)) / n; c.add((g) => fn(g, a, b, i, rng(Math.floor(a * 10) + 17))); }
}

// Precast barrier section. The upper face stays behind the sponsor boards at 0.135.
const WALL: Prof = [[0, -0.3], [0, 0.08], [0.012, 0.1], [0.04, 0.2], [0.125, 0.36], [0.145, 0.4], [0.155, 0.44], [0.17, 0.99], [0.18, 1.025], [0.205, 1.045], [0.24, 1.05], [0.46, 1.05], [0.495, 1.04], [0.515, 1.01], [0.62, -0.3]];
const WALL_AO = [0.5, 0.6, 0.7, 0.8, 0.85, 0.85, 0.95, 1, 1, 1, 1, 1, 1, 1, 0.6];

export function heroWall(cell: LodCell, raw: Station[], t: Theme, painted = false) {
  const conc = mat(t.concrete, { pat: P.concrete });
  units(cell, raw, 4, (g, a, b, i, r) => {
    const tone = 0.9 + r() * 0.16, c = painted ? shade(mat(i % 2 ? 0xc6c2b9 : 0x8a524a, { pat: P.concrete }), tone) : shade(conc, tone), shift = (r() - 0.5) * 0.025, drop = r() * 0.014;
    // Texture coordinates follow the modelled unit so the shader's per-unit variation lines up.
    const u0 = Math.floor(a / 4) * 4;
    const S = (v: number): Station => { const s = find(raw, v); return { o: at(s, shift, -drop), out: s.out, v: u0 + ((v - a) / (b - a)) * 4 }; };
    const gap = 0.006, ch = 0.018;
    const A0 = S(a + gap + ch), B0 = S(b - gap - ch);
    loft(g, dot(A0.out, B0.out) > 0.9995 ? [A0, B0] : [A0, S((a + b) / 2), B0], WALL, c, { ao: WALL_AO });
    // Chamfered ends and a recessed core close each joint.
    const endP = inset(WALL, 0.014, 0.33);
    for (const [v, w] of [[a + gap + ch, a + gap], [b - gap - ch, b - gap]] as const) bevelEnd(g, S(v), S(w), WALL, endP, c);
    loft(g, [S(a - 0.02), S(a + 0.05)], inset(WALL, 0.035, 0.33), shade(conc, 0.7), { ao: WALL.map(() => 0.75) });
    // Lifting pockets in the top and a drain slot at the foot.
    for (const x of [-1, 1]) {
      const q = frameOn(S((a + b) / 2 + x), 0.35, 1.05);
      face(g, [q.p(-0.12, 0.003, -0.05), q.p(0.12, 0.003, -0.05), q.p(0.12, 0.003, 0.05), q.p(-0.12, 0.003, 0.05)], UP, void_);
      g.tube(q.p(-0.06, 0.015, 0), q.p(0.06, 0.015, 0), 0.012, 0.012, iron, 3);
    }
    for (const x of [-1.1, 1.1]) { const f = frameOn(S((a + b) / 2 + x)); face(g, [f.p(-0.3, -0.02, 0.004), f.p(0.3, -0.02, 0.004), f.p(0.28, 0.075, 0.004), f.p(-0.28, 0.075, 0.004)], f.z, void_); }
    // Steel coupling strap across the joint.
    if (i > 0) {
      const j = frameOn(find(raw, a), 0.35, 1.05);
      bevelBox(g, j, 0, 0.012, 0, 0.5, 0.024, 0.14, galv, 0.008);
      for (const x of [-0.17, 0.17]) g.tube(j.p(x, 0.02, 0), j.p(x, 0.05, 0), 0.025, 0.025, iron, 4, true);
    }
    if (cell.tier >= 2) {
      // Bolted toe plate across each joint and a second reflector.
      const q2 = frameOn(S(b - 0.35), 0.168, 0.9);
      g.box(q2, 0, 0, 0.012, 0.16, 0.09, 0.025, iron); g.box(q2, 0, 0, 0.028, 0.12, 0.055, 0.012, amber);
      const j = frameOn(S(a + 0.02), 0.0, 0.2);
      bevelBox(g, j, 0, 0, 0.0, 0.34, 0.14, 0.03, steel, 0.008);
      for (const x of [-0.11, 0.11]) g.tube(j.p(x, 0, 0.01), j.p(x, 0, 0.035), 0.02, 0.02, galv, 5, true);
    }
    // Reflector on the upper face.
    if (i % 2 === 0) {
      const q = frameOn(S(a + 0.35), 0.168, 0.9);
      bevelBox(g, q, 0, 0, 0.012, 0.16, 0.09, 0.025, iron, 0.006);
      bevelBox(g, q, 0, 0, 0.028, 0.12, 0.055, 0.012, amber, 0.005);
    }
  });
}

function bevelEnd(g: Geo, A: Station, B: Station, pa: Prof, pb: Prof, m: Mat) {
  const out = norm(sub(B.o, A.o));
  for (let k = 0; k < pa.length - 1; k++) {
    const p = [at(A, ...pa[k]!), at(A, ...pa[k + 1]!), at(B, ...pb[k + 1]!), at(B, ...pb[k]!)];
    let n = norm(cross(sub(p[1]!, p[0]!), sub(p[3]!, p[0]!)));
    if (dot(n, out) < 0) n = mul(n, -1);
    face(g, p, n, m, (_q, i) => [A.v + (i > 1 ? 0.03 : 0), 0.3 + k * 0.1 + (i === 1 || i === 2 ? 0.1 : 0)], 0.85);
  }
  const cx = (pb[0]![0] + pb[pb.length - 1]![0]) / 2, cy = pb[0]![1] + 0.01;
  for (let k = 0; k < pb.length - 1; k += 3) face(g, [at(B, cx, cy), at(B, ...pb[k]!), at(B, ...pb[Math.min(pb.length - 1, k + 3)]!)], out, m, undefined, 0.6);
}

/** Backing tray and clips for a board hung on the wall. */
export function heroBoardMount(cell: LodCell, raw: Station[], v0: number, v1: number, o: number, y0: number, h: number) { cell.add((g) => {
  const n = Math.max(1, Math.ceil((v1 - v0) / 2));
  const st = Array.from({ length: n + 1 }, (_, i) => find(raw, v0 - 0.03 + ((v1 - v0 + 0.06) * i) / n));
  loft(g, st, [[o + 0.06, y0 - 0.03], [o + 0.008, y0 - 0.03], [o + 0.008, y0 + h + 0.03], [o + 0.06, y0 + h + 0.03]], steel, { caps: true });
  for (let i = 0; i <= n * 2; i++) {
    const f = frameOn(find(raw, v0 + 0.1 + ((v1 - v0 - 0.2) * i) / (n * 2)), o, 0);
    for (const y of [y0 - 0.01, y0 + h + 0.01]) g.box(f, 0, y, 0, 0.06, 0.04, 0.025, galv);
  }
}); }

/** Debris fence: flanged posts, brackets, clamps and tension cables. The mesh itself stays shared. */
export function heroFence(cell: LodCell, raw: Station[], o: number, y0: number, H: number) {
  const post = mat(0x3c4045, { pat: P.metal, metal: 0.5, rough: 0.55 });
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, n = Math.max(1, Math.round(L / 6));
  const cables = cell.tier >= 2 ? [y0 + 0.12, y0 + (H - y0) * 0.3, y0 + (H - y0) * 0.55, y0 + (H - y0) * 0.8, H - 0.02] : [y0 + 0.12, y0 + (H - y0) * 0.5, H - 0.02];
  for (let i = 0; i <= n; i++) cell.add((g) => {
    const s = find(raw, v0 + (L * i) / n), f = frameOn(s, o, y0), h = H - y0;
    bevelBox(g, f, 0, 0.012, 0, 0.24, 0.024, 0.2, galv, 0.006);
    for (const x of [-0.09, 0.09]) for (const z of [-0.07, 0.07]) g.tube(f.p(x, 0.02, z), f.p(x, 0.05, z), 0.014, 0.014, iron, 3);
    g.tube(f.p(0, 0.02, -0.05), f.p(0, h + 0.05, -0.05), 0.045, 0.04, post, 6);
    for (const x of [-1, 1]) face(g, [f.p(x * 0.04, 0.02, -0.05), f.p(x * 0.11, 0.02, -0.05), f.p(x * 0.04, 0.16, -0.05)], f.z, galv);
    for (const y of cables) {
      bevelBox(g, f, 0, y - y0, -0.02, 0.12, 0.05, 0.1, galv, 0.008);
    }
    if (i < n) {
      const e = find(raw, v0 + (L * (i + 1)) / n);
      for (const y of cables) { const r = y > H - 0.1 ? 0.022 : cell.tier >= 2 ? 0.013 : 0.009; g.tube(at(s, o, y), at(e, o, y), r, r, y > H - 0.1 ? post : galv, 3); }
      if (cell.tier >= 2) { const m = find(raw, v0 + (L * (i + 0.5)) / n); g.tube(at(m, o + 0.04, y0), at(m, o + 0.04, H), 0.03, 0.03, post, 5); }
    }
  });
}

/** Energy-absorbing blocks: rounded cushions held by straps. */
export function heroFoam(cell: LodCell, raw: Station[], t: Theme, ms: number) {
  const circuit = t.id === 'night-circuit', blockN = 2 + (Math.floor(ms / 50) % 2);
  const prof: Prof = [[0.04, -0.1], [0.01, 0.08], [0, 0.3], [0, 0.8], [0.015, 0.95], [0.06, 1.05], [0.14, 1.1], [0.25, 1.12], [0.95, 1.12], [1.08, 1.09], [1.17, 1.0], [1.2, 0.85], [1.2, -0.1]];
  const ao = [0.5, 0.65, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 0.9, 0.6];
  units(cell, raw, 2, (g, a, b, i, r) => {
    const m = shade(mat((circuit ? Math.floor((i + 1) / blockN) % 2 : Math.floor(i / 2) % 2) ? t.foam[1] : t.foam[0], { pat: P.foam, rough: 0.55 }), 0.94 + r() * 0.1);
    const S = (v: number): Station => ({ ...find(raw, v), v: v - raw[0]!.v });
    const A = S(a + 0.08), B = S(b - 0.08), e = inset(prof, 0.07, 0.6);
    loft(g, [A, B], prof, m, { ao, crease: 50 });
    bevelEnd(g, A, S(a + 0.01), prof, e, m); bevelEnd(g, B, S(b - 0.01), prof, e, m);
    loft(g, [S(a - 0.05), S(a + 0.1)], inset(prof, 0.15, 0.6), shade(m, 0.3));
    for (const k of [0.25, 0.75]) {
      const v = a + (b - a) * k, sp: Prof = prof.slice(1).map(([x, y]) => [x + (x - 0.6) * 0.02, y + 0.012]);
      loft(g, [S(v - 0.03), S(v + 0.03)], sp, black, { crease: 50 });
      bevelBox(g, frameOn(find(raw, v)), 0, 0.62, 0.025, 0.09, 0.12, 0.03, galv, 0.008);
    }
  });
}

/** Open balustrade with modelled balusters. */
export function heroBalustrade(cell: LodCell, raw: Station[], t: Theme) {
  const conc = mat(t.concrete, { pat: P.concrete }), metal = mat(t.metal, { pat: P.metal, metal: 0.7, rough: 0.4 });
  const plinth: Prof = [[0, -0.2], [0, 0.22], [0.03, 0.25], [0.27, 0.25], [0.3, 0.22], [0.3, -0.2]];
  const ring = (cx: number, cy: number, r: number): Prof => Array.from({ length: 9 }, (_, i) => { const an = Math.PI * 1.5 - (i / 8) * Math.PI * 2; return [cx + Math.cos(an) * r, cy + Math.sin(an) * r] as [number, number]; });
  units(cell, raw, 3, (g, a, b) => {
    const st = [find(raw, a), find(raw, (a + b) / 2), find(raw, b)];
    loft(g, [find(raw, a + 0.01), st[1]!, find(raw, b - 0.01)], plinth, conc, { caps: true, ao: [0.5, 1, 1, 1, 1, 0.5] });
    loft(g, st, ring(0.15, 1.12, 0.045), metal, { crease: 60 });
    loft(g, st, ring(0.15, 0.7, 0.022), metal, { crease: 60 });
    loft(g, st, ring(0.15, 0.36, 0.018), metal, { crease: 60 });
    const post = (s: Station) => {
      const f = frameOn(s, 0.15, 0.25);
      bevelBox(g, f, 0, 0.01, 0, 0.18, 0.02, 0.18, steel, 0.005);
      bevelBox(g, f, 0, 0.44, 0, 0.07, 0.86, 0.07, metal, 0.012);
    };
    post(st[0]!);
    if (b >= raw[raw.length - 1]!.v - 0.01) post(st[2]!);
    // Bars spaced and thickened enough to hold steady in motion.
    const n = Math.round((b - a) / 0.24);
    for (let k = 1; k < n; k++) { const s = find(raw, a + ((b - a) * k) / n); g.tube(at(s, 0.15, 0.36), at(s, 0.15, 1.1), 0.017, 0.017, metal, 4); }
  });
}

/** Ribbed race kerb segment between two stations. `o` is the inner edge offset. */
export function heroKerb(g: Geo, A: Station, B: Station, o: number, w: number, f: number, m: Mat) {
  const h = 0.08 * Math.min(1, f);
  const prof = (rib: number): Prof => [[o, -0.01], [o + 0.06, 0.015], [o + w * 0.3, h * 0.45 + 0.02 + rib * 0.5], [o + w * 0.6, h * 0.85 + 0.02 + rib], [o + w * 0.72, h + 0.04 * f + 0.02 + rib], [o + w * 0.86, h + 0.04 * f + 0.02 + rib], [o + w * 0.94, h * 0.6 + rib * 0.5], [o + w, -0.03]];
  const L = B.v - A.v, u0 = Math.round(A.v / 2) * 2, S = (d: number): Station => ({ o: add(A.o, sub(B.o, A.o), d / L), out: norm(add(A.out, sub(B.out, A.out), d / L)), v: u0 + (d / L) * 2 });
  const n = Math.max(2, Math.round(L / 0.5)), step = (L - 0.03) / n;
  for (let i = 0; i < n; i++) {
    const d = 0.015 + i * step;
    const rows: [number, number][] = [[0, 0], [0.5, 0], [0.75, 0.032 * f], [1, 0]];
    for (let k = 0; k < rows.length - 1; k++) {
      const [d0, r0] = rows[k]!, [d1, r1] = rows[k + 1]!;
      strip2(g, S(d + d0 * step), prof(r0), S(d + d1 * step), prof(r1), k === 2 ? shade(m, 0.82) : m, k === 0 ? 0.85 : 1);
    }
  }
  loft(g, [S(-0.02), S(0.03)], inset(prof(0), 0.02, o + w / 2), shade(m, 0.3));
}

function strip2(g: Geo, A: Station, pa: Prof, B: Station, pb: Prof, m: Mat, ao: number) {
  let acc = 0;
  for (let k = 0; k < pa.length - 1; k++) {
    const el = Math.hypot(pa[k + 1]![0] - pa[k]![0], pa[k + 1]![1] - pa[k]![1]);
    const p = [at(A, ...pa[k]!), at(B, ...pb[k]!), at(B, ...pb[k + 1]!), at(A, ...pa[k + 1]!)];
    let n = norm(cross(sub(p[1]!, p[0]!), sub(p[3]!, p[0]!)));
    if (n[1] < 0) n = mul(n, -1);
    const uv: [number, number][] = [[A.v, acc], [B.v, acc], [B.v, acc + el], [A.v, acc + el]];
    face(g, p, n, m, (_q, i) => uv[i]!, ao);
    acc += el;
  }
}

/** Floodlight mast with flanged base, gussets, service door, ladder and a bracketed lamp rack. */
export function heroMast(g: Geo, f: Frame, H: number, t: Theme) {
  const conc = mat(t.concrete, { pat: P.concrete }), lamp = mat(t.light, { glow: 6, mode: E.night, rough: 0.3 });
  bevelBox(g, f, 0, 0.2, 0, 1.3, 0.8, 1.3, conc, 0.06);
  bevelBox(g, f, 0, 0.62, 0, 0.8, 0.04, 0.8, galv, 0.01);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    g.tube(f.p(c * 0.33, 0.64, s * 0.33), f.p(c * 0.33, 0.7, s * 0.33), 0.025, 0.025, iron, 6, true);
    const q = f.child(0, 0.64, 0, -a);
    bevelBox(g, q, 0.27, 0.14, 0, 0.12, 0.28, 0.015, galv, 0.004);
  }
  const r = (y: number) => 0.22 - (0.11 * y) / H;
  g.tube(f.p(0, 0.64, 0), f.p(0, H, 0), r(0.64), r(H), galv, 10);
  for (const y of [H * 0.4, H * 0.75]) g.tube(f.p(0, y, 0), f.p(0, y + 0.08, 0), r(y) + 0.03, r(y) + 0.03, steel, 10);
  bevelBox(g, f, 0, 1.5, r(1.5), 0.18, 0.6, 0.04, steel, 0.01);
  // Distribution cabinet beside the plinth, fed by a conduit.
  bevelBox(g, f, 0.95, 0.6, 0, 0.4, 1.4, 0.6, mat(0x8d9296, { pat: P.metal, metal: 0.3, rough: 0.5 }), 0.02);
  bevelBox(g, f, 0.95, 1.32, 0, 0.46, 0.04, 0.66, steel, 0.01);
  for (let i = 0; i < 5; i++) g.box(f, 1.155, 0.5 + i * 0.06, 0, 0.02, 0.02, 0.35, iron);
  g.sweepTube([f.p(0.75, 1.0, 0), f.p(0.5, 1.0, 0), f.p(0.3, 1.1, 0), f.p(0.2, 1.3, 0)], 0.03, black, 6);
  // Climbing ladder.
  for (const x of [-0.18, 0.18]) g.tube(f.p(x, 2.6, -0.4), f.p(x, H - 0.6, -0.3), 0.018, 0.018, galv, 5);
  for (let y = 2.7; y < H - 0.6; y += 0.35) { const z = -0.4 + (0.1 * (y - 2.6)) / (H - 3.2); g.tube(f.p(-0.18, y, z), f.p(0.18, y, z), 0.012, 0.012, galv, 3); }
  for (let y = 3; y < H - 0.6; y += 2) g.tube(f.p(0, y, -0.1), f.p(0, y, -0.38), 0.02, 0.02, galv, 4);
  // Head frame.
  const head = f.child(0, H, 0.3).pitch(0.45);
  for (const y of [-0.45, 0.45, 1.35]) g.box(head, 0, y, -0.1, 4.3, 0.1, 0.1, galv, true);
  for (const x of [-2.1, -0.7, 0.7, 2.1]) g.box(head, x, 0.45, -0.12, 0.08, 1.9, 0.08, galv);
  for (const x of [-1.4, 1.4]) { g.tube(f.p(0, H - 1.2, 0), head.p(x, -0.45, -0.12), 0.04, 0.04, galv, 6); g.tube(f.p(0, H, 0), head.p(x * 0.5, 1.35, -0.12), 0.035, 0.035, galv, 6); }
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [0, 0.9]) {
    g.box(head, x, y, 0.08, 0.82, 0.66, 0.16, iron, true);
    g.box(head, x, y, -0.03, 0.6, 0.45, 0.08, steel, true);
    g.box(head, x, y + 0.35, 0.24, 0.82, 0.02, 0.2, iron, true);
    for (const cx of [-0.19, 0.19]) for (const cy of [-0.15, 0.15]) g.quad(head.p(x + cx - 0.17, y + cy - 0.13, 0.165), head.p(x + cx + 0.17, y + cy - 0.13, 0.165), head.p(x + cx + 0.17, y + cy + 0.13, 0.165), head.p(x + cx - 0.17, y + cy + 0.13, 0.165), lamp);
  }
}

/** Framed sign panel on braced posts with ballast feet. The printed face sits at z + 0.075. */
export function heroBoard(g: Geo, f: Frame, y: number, w: number, h: number, posts: number[], t: Theme) {
  bevelBox(g, f, 0, y, 0, w + 0.1, h + 0.1, 0.1, iron, 0.015, true);
  for (const s of [-1, 1]) {
    bevelBox(g, f, 0, y + s * (h / 2 + 0.03), 0.07, w + 0.12, 0.06, 0.05, galv, 0.01, true);
    bevelBox(g, f, s * (w / 2 + 0.03), y, 0.07, 0.06, h, 0.05, galv, 0.01, true);
    bevelBox(g, f, 0, y + s * h * 0.3, -0.08, w, 0.06, 0.05, galv, 0.008, true);
  }
  const conc = mat(t.concrete, { pat: P.concrete });
  for (const x of posts) {
    g.tube(f.p(x, 0.2, -0.15), f.p(x, y + h / 2, -0.15), 0.04, 0.04, galv, 10, true);
    for (const s of [-1, 1]) bevelBox(g, f, x, y + s * h * 0.3, -0.14, 0.13, 0.1, 0.12, steel, 0.01, true);
    bevelBox(g, f, x, 0.1, -0.3, 0.5, 0.3, 0.9, conc, 0.04);
    g.tube(f.p(x, 0.25, -0.65), f.p(x, 1.1, -0.17), 0.025, 0.025, galv, 6);
  }
}

export function heroTyres(g: Geo, c: V3, n: number, top?: Mat, seg = 12) {
  const r = rng(Math.floor(c[0] * 31 + c[2] * 17));
  for (let i = 0; i < n; i++) {
    const f = Frame.at([c[0] + (r() - 0.5) * 0.03, c[1] + i * 0.24, c[2] + (r() - 0.5) * 0.03], r() * 6);
    const m = top && i === n - 1 ? top : shade(black, 0.9 + r() * 0.3);
    g.lathe(f, 0, 0, 0, seg < 14 ? (i === n - 1 ? [[0.32, 0.01], [0.36, 0.07], [0.36, 0.17], [0.31, 0.235], [0.22, 0.21], [0.2, 0.12]] : [[0.32, 0.01], [0.36, 0.07], [0.36, 0.17], [0.32, 0.23]]) : [[0.22, 0.03], [0.3, 0.005], [0.345, 0.03], [0.36, 0.08], [0.36, 0.16], [0.345, 0.21], [0.3, 0.235], [0.22, 0.21], [0.2, 0.17]], m, seg);
    if (i === n - 1) g.tube(f.p(0, 0, 0), f.p(0, 0.12, 0), 0.21, 0.21, shade(black, 0.4), 12, true);
  }
}

function extinguisher(g: Geo, f: Frame, x: number, y: number, z: number) {
  g.lathe(f, x, y, z, [[0.09, 0], [0.1, 0.03], [0.1, 0.45], [0.07, 0.52], [0.03, 0.55]], red, 12);
  g.tube(f.p(x, y + 0.55, z), f.p(x, y + 0.62, z), 0.025, 0.025, galv, 6, true);
  g.box(f, x + 0.03, y + 0.63, z, 0.14, 0.025, 0.03, iron, true);
  g.sweepTube([f.p(x - 0.02, y + 0.58, z), f.p(x - 0.13, y + 0.52, z), f.p(x - 0.13, y + 0.2, z)], 0.012, black, 4);
}

/** Marshal post: precast screen, signal panel on a bracketed pole, extinguishers and a kit locker. */
export function heroMarshal(g: Geo, f: Frame, t: Theme) {
  const conc = mat(t.concrete, { pat: P.concrete }), trim = mat(0x9c6a48, { pat: P.paint, rough: 0.6 });
  for (const x of [-0.8, 0.8]) bevelBox(g, f, x, 0.5, 0.7, 1.57, 1.3, 0.3, conc, 0.04);
  for (const x of [-1.45, 1.45]) bevelBox(g, f, x, 0.5, -0.1, 0.3, 1.3, 1.28, conc, 0.04);
  bevelBox(g, f, 0, 1.18, 0.7, 3.3, 0.08, 0.36, trim, 0.02);
  // Signal panel.
  g.tube(f.p(1.45, 1.1, 0.3), f.p(1.45, 2.5, 0.3), 0.04, 0.04, galv, 10, true);
  bevelBox(g, f, 1.45, 1.17, 0.3, 0.22, 0.03, 0.22, galv, 0.008);
  bevelBox(g, f, 1.45, 2.2, 0.42, 0.7, 0.7, 0.14, iron, 0.025, true);
  for (const y of [2.0, 2.4]) g.box(f, 1.45, y, 0.33, 0.14, 0.05, 0.12, steel, true);
  g.box(f, 1.45, 2.57, 0.55, 0.74, 0.03, 0.3, iron, true);
  const led = mat(0x4fbf78, { glow: 1.2 });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = 1.45 + (i - 2.5) * 0.095, y = 2.2 + (j - 2.5) * 0.095;
    g.quad(f.p(x - 0.035, y - 0.035, 0.495), f.p(x + 0.035, y - 0.035, 0.495), f.p(x + 0.035, y + 0.035, 0.495), f.p(x - 0.035, y + 0.035, 0.495), led);
  }
  // Locker.
  bevelBox(g, f, -0.8, 0.4, -0.3, 0.8, 0.8, 0.5, mat(0x5a6066, { pat: P.metal, metal: 0.3, rough: 0.55 }), 0.025);
  bevelBox(g, f, -0.8, 0.82, -0.3, 0.84, 0.05, 0.54, steel, 0.012);
  for (const x of [-1.05, -0.55]) g.box(f, x, 0.7, -0.56, 0.06, 0.1, 0.03, galv);
  // Extinguisher stand.
  bevelBox(g, f, 0.95, 0.05, 0.3, 0.6, 0.1, 0.3, steel, 0.01);
  extinguisher(g, f, 0.82, 0.1, 0.3); extinguisher(g, f, 1.08, 0.1, 0.3);
  g.tube(f.p(-1.2, 0, 0.45), f.p(-1.1, 1.5, 0.5), 0.015, 0.015, mat(0x8a6a44, { pat: P.wood }), 5);
}

/** Cast drain grate set into the shoulder. */
function grate(g: Geo, f: Frame) {
  bevelBox(g, f, 0, 0.004, 0, 0.62, 0.02, 0.96, iron, 0.006);
  face(g, [f.p(-0.26, 0.016, -0.43), f.p(0.26, 0.016, -0.43), f.p(0.26, 0.016, 0.43), f.p(-0.26, 0.016, 0.43)], UP, void_);
  for (let i = 0; i < 9; i++) g.box(f, 0, 0.022, -0.38 + i * 0.095, 0.52, 0.014, 0.045, iron);
  g.box(f, 0, 0.022, 0, 0.04, 0.014, 0.86, iron);
}

/** Marker lamp housing on top of the wall. */
export function heroMarker(g: Geo, p: V3, heading: number, col: number) {
  const f = Frame.at(add(p, UP, -0.05), heading);
  bevelBox(g, f, 0, 0.03, 0, 0.16, 0.06, 0.22, iron, 0.012);
  g.lathe(f, 0, 0.06, 0, [[0.055, 0], [0.055, 0.07], [0.045, 0.09]], mat(mul(lin(col), 0.45), { glow: 4.5, mode: E.night }), 6);
  g.lathe(f, 0, 0.15, 0, [[0.06, 0], [0.005, 0.035]], iron, 6);
}

/** Extra race furniture along the hero stretch, placed from the route. */
export function heroFurniture(ctx: Ctx) {
  const st = ctx.hero!, pi = ctx.paths[0]!, r = rng(99);
  // Grates line up with the spacing the flat road shader uses.
  for (const side of [1, -1]) for (let s = Math.floor(st.s0 / 28) * 28 + (side > 0 ? 0 : 14); s < st.s0 + st.len; s += 28) {
    const i = ctx.idx(pi, s), q = ctx.frameAt(pi, s), sty = pi.styles[i]!;
    if (ctx.heroT(s) < 0 || !q.solid || (side > 0 ? q.shoulderL : q.shoulderR) < 0.95 || (side > 0 ? pi.kerbL[i] || pi.openL[i] : pi.kerbR[i] || pi.openR[i])) continue;
    if (sty.surface !== 'asphalt' || sty.shoulder === 'none' || !on(sty, 'shoulders', side)) continue;
    const p = Ctx.pt(q, side * (q.halfWidth + 0.5), ctx.lift);
    const fr = Frame.at(p, q.heading); ctx.lod(ctx.heroT(s)).add((g) => grate(g, fr));
  }
  if (!ctx.auto('signs')) return;
  let n = 0;
  for (let t = 30; t < st.len - 20; t += st.whole ? 110 : 55) {
    for (let k = 0; k < 4; k++) {
      const s = st.s0 + t + k * 8, side = ((n + k) % 2 ? 1 : -1) as 1 | -1, i = ctx.idx(pi, s), q = pi.p.samples[i]!, sty = pi.styles[i]!;
      if (sty.theme.id !== 'night-circuit' || q.kind !== 'road' || ctx.raised(q) || !q.solid || !(side > 0 ? q.wallL : q.wallR) || (side > 0 ? q.rideL : q.rideR) || (side > 0 ? sty.bL : sty.bR) === 'none') continue;
      if (!on(sty, 'signs', side) || !on(sty, 'barriers', side) || ctx.busy(pi, side, q.s - 4, q.s + 4)) continue;
      const f = ctx.outside(pi, s, side, 2.4).child(0, 0, 0, Math.PI);
      if (Math.abs(f.o[1] - q.pos.y) > 0.8 || !ctx.free(f.o[0], f.o[1], f.o[2], 1.3, q)) continue;
      const cell = ctx.lod(ctx.heroT(s)), th = sty.theme;
      if (n % 2 === 0) {
        cell.add((g) => heroMarshal(g, f, th));
        const conc = mat(th.concrete, { pat: P.concrete });
        cell.far.box(f, 0, 0.5, 0.7, 3.2, 1.3, 0.3, conc);
        for (const x of [-1.45, 1.45]) cell.far.box(f, x, 0.5, -0.1, 0.3, 1.3, 1.3, conc);
        cell.far.box(f, 0, 1.18, 0.7, 3.3, 0.08, 0.36, mat(0x9c6a48, { pat: P.paint }));
        cell.far.beam(f, [1.45, 1.1, 0.3], [1.45, 2.5, 0.3], 0.04, galv);
        cell.far.box(f, 1.45, 2.2, 0.42, 0.7, 0.7, 0.14, iron, true);
        cell.far.quad(f.p(1.17, 1.92, 0.5), f.p(1.73, 1.92, 0.5), f.p(1.73, 2.48, 0.5), f.p(1.17, 2.48, 0.5), mat(0x4fbf78, { glow: 0.7 }));
        const p = f.p(0.2, 0, -0.1), yaw = Math.atan2(-f.z[0], -f.z[2]);
        const area = ctx.area('marshal', pi.p.id, q.s, q.s, side, [f.p(-1.6, 0, -0.7), f.p(1.6, 0, -0.7), f.p(1.6, 0, 0.8), f.p(-1.6, 0, 0.8)]);
        const row = { points: [{ x: p[0], y: p[1], z: p[2] }], heading: yaw, count: 1, pose: 'work' as const };
        area.rows.push(row);
        ctx.crowd.push({ x: p[0], y: p[1], z: p[2], yaw, seated: false, c: lin(0xd8782c), row });
        ctx.count('marshalBays');
      } else {
        const cap = mat(th.foam[0], { pat: P.foam, rough: 0.7 }), cnt = 4 + Math.floor(r() * 3);
        for (let j = 0; j < cnt; j++) {
          const c = f.p((j - (cnt - 1) / 2) * 0.74, 0, 0.6);
          cell.add((g) => heroTyres(g, c, 4, j % 3 === 1 ? cap : undefined));
          cell.far.tube(c, add(c, UP, 0.96), 0.35, 0.35, black, 6, true);
        }
        ctx.count('tyreRows');
      }
      ctx.take(f.o[0], f.o[2], 2); ctx.claim(pi, side, q.s - 3, q.s + 3);
      n++; break;
    }
  }
}

/** Overhead gantry: bolted feet, braced twin columns, a four-chord truss and a framed fascia. */
export function heroGantry(g: Geo, f: Frame, x0: number, x1: number, cx: number, H: number, slope: number, w: number, h: number, t: Theme) {
  const al = mat(0xb4b8bb, { pat: P.metal, metal: 0.6, rough: 0.45 }), conc = mat(t.concrete, { pat: P.concrete });
  const y = H + 0.3, tr = 0.45, by = y + 0.1, z = tr / 2 + 0.06, lamp = mat(t.light, { glow: 2, mode: E.night, rough: 0.3 });
  for (const x of [x0, x1]) {
    const foot = -x * slope, inward = x < cx ? 1 : -1;
    bevelBox(g, f, x, foot, 0, 0.8, 0.7, 1.3, conc, 0.05);
    bevelBox(g, f, x, foot + 0.37, 0, 0.5, 0.04, 1.0, galv, 0.01);
    for (const bx of [-0.18, 0.18]) for (const bz of [-0.42, 0, 0.42]) g.tube(f.p(x + bx, foot + 0.39, bz), f.p(x + bx, foot + 0.44, bz), 0.025, 0.025, iron, 6, true);
    for (const s of [-1, 1]) {
      g.tube(f.p(x, foot + 0.39, s * 0.3), f.p(x, y + tr / 2, s * 0.22), 0.1, 0.08, al, 12, true);
      g.tube(f.p(x, y - 1.6, s * 0.22), f.p(x + inward * 1.6, y - tr / 2, s * 0.22), 0.04, 0.04, al, 8);
    }
    let k = 0;
    for (let hh = foot + 0.6; hh < y - 1; hh += 0.9, k++) { const s = k % 2 ? 1 : -1; g.tube(f.p(x, hh, s * 0.27), f.p(x, hh + 0.9, -s * 0.27), 0.03, 0.03, al, 6); }
    bevelBox(g, f, x, y, 0, 0.3, tr + 0.2, tr + 0.2, steel, 0.02, true);
  }
  const c = tr / 2;
  for (const a of [-c, c]) for (const b of [-c, c]) g.tube(f.p(x0, y + a, b), f.p(x1, y + a, b), 0.04, 0.04, al, 8);
  const n = Math.round((x1 - x0) / 0.7), st = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * st, b = a + st, s = i % 2 ? c : -c;
    for (const q of [-c, c]) { g.tube(f.p(a, y + s, q), f.p(b, y - s, q), 0.02, 0.02, al, 5); g.tube(f.p(a, y + q, s), f.p(b, y + q, -s), 0.02, 0.02, al, 5); }
  }
  bevelBox(g, f, cx, by, 0, w + 0.06, h + 0.06, z * 2, iron, 0.015, true);
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      bevelBox(g, f, cx, by + e * (h / 2 + 0.03), s * (z + 0.02), w + 0.12, 0.06, 0.06, al, 0.01, true);
      bevelBox(g, f, cx + e * (w / 2 + 0.03), by, s * (z + 0.02), 0.06, h, 0.06, al, 0.01, true);
    }
  }
  for (let i = -1; i <= 1; i++) {
    const ly = Math.min(y - c, by - h / 2) - 0.12;
    bevelBox(g, f, cx + i * 6, ly, 0, 0.9, 0.1, 0.28, iron, 0.02, true);
    g.box(f, cx + i * 6, ly - 0.055, 0, 0.8, 0.02, 0.2, lamp, true);
    g.tube(f.p(cx + i * 6, ly, 0), f.p(cx + i * 6, y - c, 0), 0.03, 0.03, steel, 6);
  }
}

/** Bolted steel surround of an inset boost pad. `P3(s, x, y)` maps pad coordinates to the world. */
export function heroPadFrame(g: Geo, P3: (s: number, x: number, y: number) => V3, a: number, b: number, hw: number) {
  const rail = (s0: number, x0: number, s1: number, x1: number, w: number) => {
    const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 2)), across = Math.abs(s1 - s0) < 1e-3;
    for (let i = 0; i < n; i++) {
      const sa = s0 + ((s1 - s0) * i) / n, sb = s0 + ((s1 - s0) * (i + 1)) / n;
      const Q = (e: number, o: number, y: number) => (across ? P3(s0 + o, e ? x1 : x0, y) : P3(e ? sb : sa, x0 + o, y));
      face(g, [Q(0, -w, 0.012), Q(1, -w, 0.012), Q(1, w, 0.012), Q(0, w, 0.012)], UP, steel);
      for (const k of [-1, 1]) face(g, [Q(0, k * w, 0.012), Q(1, k * w, 0.012), Q(1, k * (w + 0.08), -0.035), Q(0, k * (w + 0.08), -0.035)], UP, iron);
    }
  };
  for (const k of [-1, 1]) rail(a, k * (hw + 0.06), b, k * (hw + 0.06), 0.07);
  for (const s of [a - 0.06, b + 0.06]) rail(s, -hw - 0.13, s, hw + 0.13, 0.07);
  for (let s = a + 0.4; s < b; s += 0.8) for (const k of [-1, 1]) g.tube(P3(s, k * (hw + 0.06), 0.01), P3(s, k * (hw + 0.06), 0.02), 0.022, 0.018, galv, 6, true);
}

/** Choose short hoarding and tyre sections along straight, open wall runs of the hero stretch. */
export function planInsets(ctx: Ctx) {
  const st = ctx.hero!, pi = ctx.paths[0]!, LEN = 12;
  // Authored plain walls vary too, without sponsor boards where those are suppressed.
  const plain = (t: number, side: 1 | -1) => { const sty = ctx.style(pi, st.s0 + t); return !sty.picky[side > 0 ? 0 : 1] && (side > 0 ? sty.bL : sty.bR) === 'wall'; };
  const ok = (t: number, side: 1 | -1, deep: boolean) => {
    for (let d = -3; d <= LEN + 3; d += 2.5) {
      const i = ctx.idx(pi, st.s0 + t + d), q = pi.p.samples[i]!, sty = pi.styles[i]!, L = side > 0;
      const authored = !sty.picky[L ? 0 : 1] && (L ? sty.bL : sty.bR) === 'wall';
      if (q.kind !== 'road' || !q.solid || (ctx.raised(q) && !(authored && !deep)) || sty.explicit || !(authored || sty.picky[L ? 0 : 1]) || sty.theme.id !== 'night-circuit') return false;
      if (!(L ? q.wallL : q.wallR) || (L ? q.rideL || pi.impactL[i] || pi.openL[i] : q.rideR || pi.impactR[i] || pi.openR[i])) return false;
      if ((ctx.track.ramps ?? []).some((m) => m.path === 0 && Math.abs(ctx.delta(pi, m.s - m.length / 2, q.s)) < m.length / 2 + 4)) return false;
      if (!on(sty, 'barriers', side) || (!authored && !on(sty, 'signs', side)) || Math.abs(q.curvature) > 0.012) return false;
      if (authored && !deep) continue;
      if (deep && ctx.busy(pi, side, q.s - 1, q.s + 1)) return false;
      const p = Ctx.pt(q, side * (Ctx.edge(q, side) + (deep ? 1.4 : 0.8)));
      if (authored ? !!ctx.opts.site?.inBuilding?.(p[0], p[2], 0.8) || ctx.onTrack(p[0], p[1], p[2], 0.8, q, 5) : !ctx.clear(p, deep ? 0.8 : 0.3, q)) return false;
      if (deep && Math.abs(ctx.outside(pi, q.s, side, 1.4).o[1] - q.pos.y) > 0.5) return false;
    }
    return true;
  };
  let n = 0;
  for (let c = 0; (c + 1) * LOD_CELL <= st.len + 20; c++) for (const side of [1, -1] as const) {
    // Alternate sides so the two walls rarely change together.
    // Over a whole route each side changes in every other cell.
    const start = c * LOD_CELL + (side > 0 ? 12 : 38);
    const bare = plain(start, side);
    if (st.whole && !bare && (c + (side > 0 ? 0 : 1)) % 2) continue;
    for (const shift of [0, 6, -6, 12, -12, 18, -18, 24, -24, 30, -30]) {
      const t = start + shift;
      if (t < 5 || t + LEN > st.len - 5 || t < c * LOD_CELL + 3 || t + LEN > (c + 1) * LOD_CELL - 3) continue;
      if (ctx.insets.some((i) => i.side === side && Math.abs(i.t0 - t) < 30)) continue;
      if (bare) {
        const kind = n % 2 === 0 && ok(t, side, true) ? 'tyre' : ok(t, side, false) ? 'painted' : null;
        if (!kind) continue;
        ctx.insets.push({ side, t0: t, t1: t + LEN, kind }); n++; break;
      }
      const kind = n % 2 === 1 && ok(t, side, true) && !(ctx.track.ramps ?? []).some((m) => m.path === 0 && m.height > 0.8 && ctx.delta(pi, m.s, st.s0 + t) > -LEN - 4 && ctx.delta(pi, m.s, st.s0 + t) < 54) ? 'tyre' : ok(t, side, false) ? 'hoarding' : null;
      if (!kind) continue;
      ctx.insets.push({ side, t0: t, t1: t + LEN, kind });
      ctx.claim(pi, side, ctx.wrap(pi, st.s0 + t), ctx.wrap(pi, st.s0 + t) + LEN);
      n++; break;
    }
  }
}

export const along = (raw: Station[], step: number, o = 0): Station[] => {
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, n = Math.max(1, Math.ceil(L / step));
  return Array.from({ length: n + 1 }, (_, i) => { const s = find(raw, v0 + (L * i) / n); return { ...s, o: at(s, o, 0) }; });
};

/** A run of full-height sponsor panels in a steel frame on a low concrete foot. */
export function heroHoarding(c: LodCell, raw: Station[], t: Theme, aspect: number, fenced: boolean, panel: (v0: number, v1: number, o: number, y0: number, y1: number) => void) {
  const conc = mat(t.concrete, { pat: P.concrete }), back = mat(t.trim, { pat: P.metal, metal: 0.2, rough: 0.6 });
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, st = along(raw, 2);
  const foot: Prof = [[0, -0.3], [0, 0.16], [0.03, 0.2], [0.55, 0.2], [0.6, -0.3]];
  const body: Prof = [[0.06, 0.2], [0.06, 1.1], [0.16, 1.1], [0.16, 0.2]];
  loft(c.far, along(raw, 6), foot, conc, { caps: true }); loft(c.far, along(raw, 6), body, back, { caps: true });
  c.add((g) => {
  loft(g, st, foot, conc, { caps: true, ao: [0.5, 0.8, 0.9, 0.9, 0.5] });
  loft(g, st, body, back, { caps: true });
  loft(g, st, [[0.03, 1.08], [0.03, 1.14], [0.05, 1.16], [0.18, 1.16], [0.2, 1.14], [0.2, 1.08]], galv, { caps: true });
  loft(g, st, [[0.03, 0.2], [0.03, 0.26], [0.06, 0.27]], galv);
  });
  if (fenced) {
    // Concrete piers carry the fence posts behind the panels.
    const np = Math.max(1, Math.round(L / 6));
    for (let i = 0; i <= np; i++) { const f = frameOn(find(raw, v0 + (L * i) / np), 0.44); c.add((g) => bevelBox(g, f, 0, 0.6, 0, 0.3, 0.9, 0.3, conc, 0.03)); c.far.box(f, 0, 0.6, 0, 0.3, 0.9, 0.3, conc); }
  }
  const h = 0.78, n = Math.max(1, Math.round(L / (h * aspect))), w = L / n;
  for (let i = 0; i <= n; i++) {
    const f = frameOn(find(raw, v0 + Math.min(L - 0.04, Math.max(0.04, i * w))), 0.06);
    c.add((g) => {
    bevelBox(g, f, 0, 0.67, 0.012, 0.07, 0.84, 0.04, galv, 0.01);
    for (const y of [0.35, 1.0]) g.tube(f.p(0, y, 0.03), f.p(0, y, 0.045), 0.014, 0.014, iron, 6, true);
    g.tube(f.p(0, 1.0, -0.1), f.p(0, 0.2, -0.5), 0.025, 0.025, galv, 6);
    bevelBox(g, f, 0, 0.65, -0.12, 0.06, 0.9, 0.05, steel, 0.008);
    });
    if (i < n) panel(v0 + i * w + 0.04, v0 + (i + 1) * w - 0.04, 0.05, 0.28, 0.28 + h);
  }
}

/** Belted tyre stacks set in front of a wall moved back to make room. */
export function heroTyreWall(c: LodCell, raw: Station[], t: Theme, walled = true) {
  const conc = mat(t.concrete, { pat: P.concrete }), belt = mat(t.foam[0], { pat: P.foam, rough: 0.65 });
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, back = along(raw, 2, 0.78);
  const rear: Prof = [[0, -0.3], [0.04, 1.0], [0.09, 1.05], [0.4, 1.05], [0.5, -0.3]];
  if (walled) c.add((g) => loft(g, back, rear, conc, { caps: true, ao: [0.5, 1, 1, 1, 0.6] }));
  else c.add((g) => loft(g, back, [[-0.1, -0.3], [-0.1, 0.9], [0.5, 0.9], [0.5, -0.3]], black, { caps: true }));
  loft(c.far, along(raw, 6), [[0, -0.2], [0, 1.0], [1.2, 1.0], [1.3, -0.2]], black, { caps: true });
  const band: Prof = [[-0.01, 0.3], [-0.01, 0.82]];
  loft(c.far, along(raw, 6), band, belt);
  const n = Math.max(2, Math.round(L / 0.74)), step = L / n;
  for (let i = 0; i < n; i++) c.add((g) => heroTyres(g, at(find(raw, v0 + (i + 0.5) * step), 0.39, 0.0), 4, undefined, 10));
  c.add((g) => {
  // A dark backing closes the gaps under and between the stacks.
  loft(g, along(raw, 3), [[0.4, -0.3], [0.4, 0.9], [0.8, 0.9]], shade(black, 0.5));
  loft(g, along(raw, 3), [[0.1, -0.3], [0.14, 0.08], [0.4, 0.08]], shade(black, 0.6));
  // Conveyor belting, slightly bowed over each stack.
  const pts: Station[] = [];
  for (let i = 0; i <= n * 2; i++) { const s = find(raw, v0 + 0.1 + ((L - 0.2) * i) / (n * 2)); pts.push({ ...s, o: at(s, i % 2 ? 0.0 : 0.07, 0) }); }
  loft(g, pts, [[0, 0.3], [0, 0.82], [0.02, 0.82], [0.02, 0.3]], belt, { crease: 60 });
  for (let i = 0; i < n; i += 2) {
    const f = frameOn(find(raw, v0 + (i + 0.5) * step));
    for (const y of [0.38, 0.74]) g.tube(f.p(0, y, -0.01), f.p(0, y, 0.015), 0.025, 0.025, galv, 6, true);
  }
  // Closing cheeks tie the section into the neighbouring wall.
  if (walled) for (const v of [v0 + 0.06, v0 + L - 0.06]) bevelBox(g, frameOn(find(raw, v), 0.45), 0, 0.45, 0, 0.12, 1.2, 0.8, conc, 0.02);
  });
}

/** Temporary launch ramp: bolted deck plates with tread cleats, painted chevrons and a braced steel frame. */
export function heroRamp(g: Geo, top: (u: number, x: number, h: number) => V3, ground: (u: number, x: number, h: number) => V3, hw: number, L: number, H: number, bevL: number, bevR: number, height: (u: number, x: number) => number, bars: Mat) {
  const plate = mat(0x45474a, { pat: P.plate, rough: 0.85 }), cleat = shade(plate, 1.35), edgeM = mat(0x747676, { pat: P.plate, rough: 0.7 }), r = rng(Math.floor(L * 100 + hw));
  const cols = Math.max(1, Math.round((hw * 2) / 1.5)), rows = Math.max(2, Math.round(L / 1.5)), cw = (hw * 2) / cols;
  const quad = (u0: number, u1: number, x0: number, x1: number, h: number, m: Mat, ao = 1) => {
    const p = [top(u0, x0, h), top(u0, x1, h), top(u1, x1, h), top(u1, x0, h)];
    let n = norm(cross(sub(p[1]!, p[0]!), sub(p[3]!, p[0]!))); if (n[1] < 0) n = mul(n, -1);
    const uv: [number, number][] = [[x0, u0 * L], [x1, u0 * L], [x1, u1 * L], [x0, u1 * L]];
    face(g, p, n, m, (_q, i) => uv[i]!, ao);
  };
  const du = 0.008 / L;
  // A shallow transition strip eases the foot of the ramp into the tarmac.
  const toe = [ground(-0.9 / L, -hw, 0.035), ground(-0.9 / L, hw, 0.035), top(0, hw, 0), top(0, -hw, 0)];
  face(g, toe, UP, shade(plate, 0.85));
  // Bolted galvanised threshold plates mark the foot.
  for (let i = 0; i < cols; i++) {
    const x0 = -hw + i * cw + 0.02, x1 = x0 + cw - 0.04;
    face(g, [ground(-0.45 / L, x0, 0.05), ground(-0.45 / L, x1, 0.05), top(0.25 / L, x1, 0.014), top(0.25 / L, x0, 0.014)], UP, shade(edgeM, 0.9 + r() * 0.15));
    for (const x of [x0 + 0.15, x1 - 0.15]) g.tube(top(0.1 / L, x, 0.01), top(0.1 / L, x, 0.03), 0.035, 0.03, iron, 6, true);
  }
  for (let j = 0; j < rows; j++) {
    const u0 = j / rows, u1 = (j + 1) / rows;
    quad(u0, u1, -hw, hw, -0.015, shade(plate, 0.45));
    for (let i = 0; i < cols; i++) {
      const x0 = -hw + i * cw + 0.015, x1 = x0 + cw - 0.03;
      quad(u0 + du * 2, u1 - du * 2, x0, x1, 0, shade(plate, (j ? 1 : 0.92) * (0.92 + r() * 0.16)));
      if (j) for (const k of [0.3, 0.7]) { const u = u0 + (u1 - u0) * k; quad(u, u + 0.03 / L, x0 + 0.1, x1 - 0.1, 0.008, cleat); }
      for (const x of [x0 + 0.08, x1 - 0.08]) for (const u of [u0 + 0.08 / L, u1 - 0.08 / L]) g.tube(top(u, x, 0), top(u, x, 0.012), 0.02, 0.016, steel, 5, true);
    }
  }
  // Painted chevrons and edge bands, cut into short pieces so they follow the curve.
  const nc = Math.max(1, Math.round(hw / 3)), cc = (hw * 2) / nc, wv = Math.min(cc * 0.36, 2.2);
  const paint = (pts: [number, number][]) => {
    const p = pts.map(([u, x]) => top(u, x, 0.016));
    let n = norm(cross(sub(p[1]!, p[0]!), sub(p[2]!, p[0]!))); if (n[1] < 0) n = mul(n, -1);
    face(g, p, n, bars, (_q, i) => [pts[i]![1], pts[i]![0] * L]);
  };
  g.ext = [1, 0, 0, 0];
  for (let c = 0; c < nc; c++) for (let k = 1; k <= 3; k++) {
    const u = k * 0.24, cx = -hw + cc * (c + 0.5);
    for (const sg of [-1, 1]) for (let i = 0; i < 4; i++) {
      const a = i / 4, b = (i + 1) / 4, U = (f: number, o: number) => u + (0.75 - 1.1 * f + o) / L;
      paint([[U(a, -0.15), cx + sg * wv * a], [U(b, -0.15), cx + sg * wv * b], [U(b, 0.15), cx + sg * wv * b], [U(a, 0.15), cx + sg * wv * a]]);
    }
  }
  for (const sg of [-1, 1]) for (let j = 0; j < rows; j++) quad(j / rows, (j + 1) / rows, sg * (hw - 0.6), sg * (hw - 0.4), 0.016, bars);
  g.ext = [0, 0, 0, 0];
  for (const sg of [-1, 1]) for (let j = 0; j < rows; j++) quad(j / rows + du * 2, (j + 1) / rows - du * 2, sg * (hw - 0.35), sg * (hw + 0.05), 0.02, edgeM);
  // Lip nosing.
  g.tube(top(1, -hw, -0.03), top(1, hw, -0.03), 0.05, 0.05, steel, 8);
  const N = Math.max(3, Math.round(L / 1.5));
  for (const sg of [-1, 1]) {
    const bev = sg > 0 ? bevL : bevR, X = sg * (hw - 0.05);
    if (bev > 0) {
      const S = (u: number, c: number) => ground(u, sg * (hw + bev * c), 0.05 * (1 - c) + height(u, sg * (hw + bev * c)));
      for (let j = 0; j < rows; j++) for (let c = 0; c < 4; c++) {
        const p = [S(j / rows, c / 4), S(j / rows, (c + 1) / 4), S((j + 1) / rows, (c + 1) / 4), S((j + 1) / rows, c / 4)];
        let n = norm(cross(sub(p[1]!, p[0]!), sub(p[3]!, p[0]!))); if (n[1] < 0) n = mul(n, -1);
        face(g, p, n, c === 3 ? edgeM : shade(plate, 0.8));
      }
      const fwd = norm(sub(ground(1, 0, 0), ground(0, 0, 0)));
      for (let c = 0; c < 4; c++) face(g, [ground(1, sg * (hw + (bev * c) / 4), -0.3), ground(1, sg * (hw + (bev * (c + 1)) / 4), -0.3), S(1, (c + 1) / 4), S(1, c / 4)], fwd, iron);
      continue;
    }
    for (let j = 0; j <= N; j++) {
      const u = j / N;
      if (j > 0) g.tube(ground(u, X, -0.2), top(u, X, -0.03), 0.04, 0.04, galv, 8);
      if (j < N) { const w = (j + 1) / N; g.tube(top(u, X, -0.08), top(w, X, -0.08), 0.05, 0.05, steel, 6); if (j > 0) g.tube(ground(u, X, 0.05), top(w, X, -0.1), 0.025, 0.025, galv, 6); }
    }
  }
  // Back of the ramp: recessed backing behind an open frame.
  const fwd = norm(sub(ground(1, 0, 0), ground(0, 0, 0))), ub = 1 - 0.5 / L;
  face(g, [ground(ub, -hw, -0.3), ground(ub, hw, -0.3), top(ub, hw, -0.02), top(ub, -hw, -0.02)], fwd, mat(0x1a1b1d, { rough: 1, ao: 0.4 }));
  const uf = 1 - 0.08 / L;
  g.tube(top(uf, -hw, -0.14), top(uf, hw, -0.14), 0.06, 0.06, steel, 8);
  if (H > 0.5) g.tube(ground(uf, -hw, 0.12), ground(uf, hw, 0.12), 0.04, 0.04, galv, 6);
  for (let i = 0; i <= cols; i++) {
    const x = -hw + 0.05 + ((hw * 2 - 0.1) * i) / cols;
    g.tube(ground(uf, x, -0.2), top(uf, x, -0.1), 0.045, 0.045, galv, 8);
    if (i < cols) { const w = x + (hw * 2 - 0.1) / cols; g.tube(ground(uf, i % 2 ? w : x, 0.12), top(uf, i % 2 ? x : w, -0.16), 0.025, 0.025, galv, 6); }
  }
}

export function heroRampPost(g: Geo, base: V3, foot: number, h: number) {
  const f = Frame.at(base, 0), y0 = foot - base[1];
  g.tube(f.p(0, y0 - 0.3, 0), f.p(0, h - 0.4, 0), 0.07, 0.06, galv, 12, true);
  g.tube(f.p(0, 1.05, 0), f.p(0, 1.3, 0), 0.1, 0.1, steel, 12, true);
  g.tube(f.p(0, h - 0.45, 0), f.p(0, h - 0.38, 0), 0.12, 0.12, iron, 12, true);
  g.tube(f.p(0, h - 0.38, 0), f.p(0, h - 0.05, 0), 0.09, 0.09, mat(SIGNALS.caution, { glow: 1.2, mode: E.blink }), 12, true);
  g.lathe(f, 0, h - 0.05, 0, [[0.12, 0], [0.12, 0.04], [0.01, 0.08]], iron, 12);
}

/** Bolted foot, post and saddle under a grind rail. */
export function heroRailPost(g: Geo, p: V3, foot: number, heading: number) {
  const f = Frame.at([p[0], foot, p[2]], heading), h = p[1] - foot;
  bevelBox(g, f, 0, 0.015, 0, 0.36, 0.03, 0.36, steel, 0.008);
  for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) g.tube(f.p(x, 0.03, z), f.p(x, 0.055, z), 0.018, 0.018, galv, 6, true);
  g.tube(f.p(0, -0.2, 0), f.p(0, h - 0.1, 0), 0.05, 0.05, iron, 10);
  bevelBox(g, f, 0, h - 0.13, 0, 0.2, 0.06, 0.16, steel, 0.01, true);
}

// ---------- barriers of the other themes

/** Squared timber between two points, grain along its length. `side` is the direction of its depth. */
export function timber(g: Geo, a: V3, b: V3, side: V3, h: number, w: number, m: Mat, u0: number, ch = 0.012) {
  const ax = sub(b, a), L = Math.hypot(...ax), x = mul(ax, 1 / L);
  const z = norm(add(side, x, -dot(side, x))), y = cross(z, x);
  const hz = w / 2, hy = h / 2;
  const ring: [number, number][] = [[-hz, -hy + ch], [-hz, hy - ch], [-hz + ch, hy], [hz - ch, hy], [hz, hy - ch], [hz, -hy + ch], [hz - ch, -hy], [-hz + ch, -hy]];
  let acc = 0;
  for (let k = 0; k < 8; k++) {
    const [z0, y0] = ring[k]!, [z1, y1] = ring[(k + 1) % 8]!, e = Math.hypot(z1 - z0, y1 - y0);
    const n = norm(add(mul(z, (z0 + z1) / 2 / hz), y, (y0 + y1) / 2 / hy));
    const P0 = add(add(a, z, z0), y, y0), P1 = add(add(a, z, z1), y, y1);
    const uv: [number, number][] = [[u0, acc], [u0 + L, acc], [u0 + L, acc + e], [u0, acc + e]];
    face(g, [P0, add(P0, ax), add(P1, ax), P1], n, m, (_p, i) => uv[i]!, k > 4 ? 0.7 : 1);
    acc += e;
  }
}

const WOODS = [0x6e5a48, 0x665444, 0x78644f, 0x746a5e, 0x665c52, 0x7e6c5a];
const wood = (r: () => number) => shade(mat(WOODS[Math.floor(r() * WOODS.length)]!, { pat: P.wood, rough: 0.85 }), 0.85 + r() * 0.3);

/** Post-and-rail fence of individual weathered timbers, bolted through. */
export function heroTimber(cell: LodCell, raw: Station[]) {
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, n = Math.max(1, Math.round(L / 2.6));
  const post = (i: number) => {
    const r = rng(Math.floor(v0 * 7) + i * 131 + 5), s = find(raw, v0 + (L * i) / n + (i > 0 && i < n ? (r() - 0.5) * 0.25 : 0));
    const H = 1.16 + r() * 0.12, lean = (r() - 0.5) * 0.07, f = frameOn(s, 0.17);
    return { s, f, H, top: f.p(lean, H, (r() - 0.5) * 0.04), w: 0.15 + r() * 0.04, r };
  };
  for (let i = 0; i <= n; i++) cell.add((g) => {
    const A = post(i), r = A.r, m = shade(wood(r), 0.85), foot = A.f.p(0, -0.3, 0);
    timber(g, foot, A.top, A.f.z, A.w, A.w, m, r() * 9, 0.02);
    // Weathered cap.
    const cap = new Frame(A.top, A.f.x, UP, A.f.z);
    g.lathe(cap.child(0, 0, 0, Math.PI / 4), 0, 0, 0, [[A.w * 0.7, 0], [0.02, 0.05]], m, 4);
    if (i % 3 === 0) g.box(A.f, 0, 0.02, 0, A.w + 0.12, 0.12, A.w + 0.12, mat(0x8a857c, { pat: P.concrete }));
    // Bolt heads through each rail.
    for (const y of [0.53, 1.03]) for (const dy of i % 2 ? [0] : [-0.04, 0.04]) g.tube(A.f.p(0, y + dy, 0.17), A.f.p(0, y + dy, 0.19), 0.018, 0.015, iron, 4, true);
    if (i === n) return;
    const B = post(i + 1);
    for (const y of [0.53, 1.03]) {
      const rm = wood(r), h = 0.15 + r() * 0.04, ja = (r() - 0.5) * 0.04, jb = (r() - 0.5) * 0.04;
      const dir = norm(sub(B.s.o, A.s.o));
      timber(g, add(at(A.s, 0.04, y + ja), dir, 0.01), add(at(B.s, 0.04, y + jb), dir, -0.01), A.s.out, h, 0.08, rm, r() * 9);
    }
    // An occasional brace or middle rail breaks up the rhythm.
    const kind = Math.floor(A.s.v / 40) % 3;
    if (kind === 1) timber(g, at(A.s, 0.1, 0.6), at(B.s, 0.1, 0.96), A.s.out, 0.1, 0.05, shade(wood(r), 0.8), r() * 9, 0.008);
    else if (kind === 2 && i % 2 === 0) timber(g, at(A.s, 0.22, 0.9), at(A.s, 0.85, -0.05), [A.f.x[0], 0, A.f.x[2]], 0.1, 0.1, m, r() * 9, 0.01);
  });
}

/** Low jointed blocks. */
export function blocks(cell: LodCell, raw: Station[], unit: number, prof: Prof, m: Mat, cx: number) {
  units(cell, raw, unit, (g, a, b, _i, r) => {
    const c = shade(m, 0.88 + r() * 0.2), drop = r() * 0.01, u0 = r() * 20;
    const off = (r() - 0.5) * 0.02;
    const S = (v: number): Station => { const s = find(raw, v); return { o: at(s, off, -drop), out: s.out, v: u0 + v - a }; };
    const A = S(a + 0.03), B = S(b - 0.03), e = inset(prof, 0.02, cx);
    loft(g, [A, B], prof, c, { ao: prof.map(([, y]) => (y < 0.05 ? 0.55 : 1)) });
    bevelEnd(g, A, S(a + 0.008), prof, e, c); bevelEnd(g, B, S(b - 0.008), prof, e, c);
    loft(g, [S(a - 0.02), S(a + 0.04)], inset(prof, 0.04, cx), shade(m, 0.5));
  });
}

/** Quay wall of dressed blocks with separate coping stones, iron stanchions and mooring bollards. */
export function heroQuay(cell: LodCell, raw: Station[], t: Theme) {
  const stone = mat(t.concrete, { pat: P.ashlar, rough: 0.85 }), coursed = mat(t.concrete, { pat: P.stone, rough: 0.9 });
  // Coursed grey masonry, as on the Boat Quay embankment.
  units(cell, raw, 2.4, (g, a, b) => loft(g, [find(raw, a), find(raw, b)], [[0, -0.4], [0, 0.68], [0.55, 0.68], [0.55, -0.5]], coursed, { ao: [0.6, 1, 1, 0.6], v0: 0.3 }));
  blocks(cell, raw, 1.2, [[-0.05, 0.67], [-0.05, 0.8], [-0.01, 0.84], [0.58, 0.84], [0.62, 0.8], [0.62, 0.67]], shade(stone, 1.15), 0.28);
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, n = Math.max(1, Math.round(L / 5));
  cell.add((g) => g.sweepTube(along(raw, 2.5).map((s) => at(s, 0.28, 1.15)), 0.032, iron, 6));
  const rope = mat(0xa08a60, { rough: 1 });
  for (let i = 0; i <= n; i++) cell.add((g) => {
    const s = find(raw, v0 + (L * i) / n), f = frameOn(s, 0.28, 0.84);
    if (i % 2 === 1) {
      g.box(f, 0, 0.015, 0, 0.16, 0.03, 0.16, iron);
      g.tube(f.p(0, 0.03, 0), f.p(0, 0.31, 0), 0.035, 0.03, iron, 6);
      g.blob(f.p(0, 0.31, 0), 0.05, 0.05, 0.05, iron, 6, 4);
    } else {
      g.lathe(f, 0, 0, 0, [[0.24, 0], [0.22, 0.05], [0.15, 0.15], [0.14, 0.42], [0.26, 0.56], [0.24, 0.63], [0.01, 0.68]], iron, 10);
      const w = frameOn(s, -0.1);
      g.lathe(w, 0, 0.22, 0, [[0.06, 0], [0.11, 0.08], [0.11, 0.3], [0.06, 0.38]], black, 8);
      g.tube(w.p(0, 0.6, 0), w.p(0, 0.84, -0.12), 0.015, 0.015, rope, 3);
    }
  });
}

/** Framed hoarding on a jointed plinth. Boards hang at 0.135. */
export function heroHoard(cell: LodCell, raw: Station[], t: Theme) {
  const conc = mat(t.concrete, { pat: P.concrete }), panel = mat(t.accent, { pat: P.paint, rough: 0.6 }), cap = mat(0xd8d4ca, { pat: P.paint, rough: 0.6 });
  blocks(cell, raw, 3, [[0, -0.3], [0, 0.3], [0.05, 0.35], [0.55, 0.35], [0.6, -0.3]], conc, 0.3);
  units(cell, raw, 3, (g, a, b, i, r) => {
    const A = find(raw, a), B = find(raw, b);
    loft(g, [find(raw, a + 0.01), find(raw, b - 0.01)], [[0.15, 0.3], [0.15, 1.6], [0.25, 1.6], [0.25, 0.3]], shade(panel, 0.9 + r() * 0.15), { caps: true, ao: [0.6, 1, 1, 0.6] });
    loft(g, [A, B], [[0.125, 1.55], [0.125, 1.66], [0.145, 1.68], [0.255, 1.68], [0.275, 1.66], [0.275, 1.55]], cap);
    loft(g, [A, B], [[0.12, 0.35], [0.12, 0.44], [0.15, 0.46]], steel);
    const f = frameOn(A, 0.2);
    g.box(f, 0, 0.95, -0.08, 0.08, 1.25, 0.06, steel);
    g.tube(f.p(0, 1.4, -0.1), f.p(0, 0, -0.9), 0.03, 0.03, galv, 5);
    g.box(f, 0, 0.1, -0.85, 0.4, 0.25, 0.4, conc);
    if (i % 2 === 0) g.box(f, 0, 0.95, 0.068, 0.05, 1.0, 0.012, galv);
  });
}

/** Masonry edging in front of a hedge. */
export function heroEdging(cell: LodCell, raw: Station[], t: Theme) {
  if (t.id === 'garden') blocks(cell, raw, 1.5, [[0, -0.4], [0, 0.2], [0.03, 0.24], [0.24, 0.24], [0.27, 0.2], [0.27, -0.3]], mat(0x8c8a86, { pat: P.ashlar, rough: 0.9 }), 0.13);
  else blocks(cell, raw, 1.2, [[0, -0.4], [0, 0.4], [0.04, 0.45], [0.38, 0.45], [0.42, 0.4], [0.42, -0.3]], mat(t.concrete, { pat: P.ashlar, rough: 0.9 }), 0.2);
}

/** Glass balustrade with a clamped shoe and round handrail. */
export function heroGlass(cell: LodCell, raw: Station[], t: Theme) {
  const metal = mat(t.metal, { pat: P.metal, metal: 0.7, rough: 0.4 }), lamp = mat(t.light, { glow: 1.5, mode: E.night });
  blocks(cell, raw, 4, [[0, -0.2], [0, 0.16], [0.02, 0.18], [0.18, 0.18], [0.2, 0.16], [0.2, -0.2]], metal, 0.1);
  units(cell, raw, 2, (g, a, b) => {
    const A = find(raw, a), B = find(raw, b);
    g.tube(at(A, 0.1, 1.235), at(B, 0.1, 1.235), 0.04, 0.04, galv, 8);
    loft(g, [A, B], [[-0.01, 0.1], [-0.01, 0.14]], lamp);
    g.tube(at(A, 0.1, 0.15), at(A, 0.1, 1.22), 0.025, 0.025, galv, 6);
    for (const y of [0.4, 1.0]) g.box(frameOn(A, 0.1, y), 0, 0, 0, 0.12, 0.06, 0.05, steel);
  });
}

/** Tyre hung flat against a wall, its axis along the frame's z. */
function hungTyre(g: Geo, f: Frame, R: number, w: number) {
  const t = new Frame(f.o, f.x, f.z, mul(f.y, -1));
  g.lathe(t, 0, 0, 0, [[R * 0.55, -w], [R * 0.9, -w], [R, -w * 0.5], [R, w * 0.5], [R * 0.9, w], [R * 0.55, w], [R * 0.55, -w]], black, 10);
}

export const HULL_STEEL = mat(0x55504a, { pat: P.rust, rough: 0.8 });

/** Barge coaming: stiffened steel plates with a capping bar and tyre fenders. */
export function heroHull(cell: LodCell, raw: Station[]) {
  const rope = mat(0x8f8066, { rough: 1 });
  units(cell, raw, 2.4, (g, a, b, i, r) => {
    const A = find(raw, a), B = find(raw, b), m = shade(HULL_STEEL, 0.88 + r() * 0.22), u0 = r() * 10;
    const S = [{ ...A, v: u0 }, { ...B, v: u0 + b - a }];
    loft(g, S, [[0.08, -0.1], [0.08, 0.95], [0.14, 0.95], [0.14, -0.1]], m, { caps: true, ao: [0.6, 1, 1, 0.6], v0: 0.3 });
    loft(g, [A, B], [[0.03, 0.94], [0.03, 1.0], [0.05, 1.02], [0.2, 1.02], [0.22, 1.0], [0.22, 0.94]], shade(m, 1.15));
    for (const k of [0, 0.5]) {
      const f = frameOn(find(raw, a + (b - a) * k), 0.08);
      g.box(f, 0, 0.47, 0.04, 0.04, 0.94, 0.08, shade(m, 0.85));
      g.tri3(f.p(0, 0, 0.06), f.p(0, 0.8, 0.06), f.p(0, 0, 0.4), m); g.tri3(f.p(0, 0, 0.06), f.p(0, 0, 0.4), f.p(0, 0.8, 0.06), m);
    }
    if (i % 2 === 0) {
      const f = frameOn(find(raw, a + (b - a) * 0.75), -0.08, 0.5 + r() * 0.08);
      hungTyre(g, f, 0.34, 0.1);
      g.tube(f.p(0, 0.2, 0), f.p(0.05, 0.52, -0.2), 0.018, 0.018, rope, 4);
    }
  });
}

/** Small event clutter behind the barriers: cable runs, bins, extinguishers, sandbags and cabinets. */
export function heroClutter(ctx: Ctx, shadeAt: (ms: number, p: V3, r: number) => void) {
  const st = ctx.hero!, pi = ctx.paths[0]!;
  // Like the marshal bays, clutter stays on when a circuit turns off the larger props.
  if (!st.whole || !ctx.auto('clutter') || !(ctx.auto('props') || (!ctx.local && ctx.auto('signs')))) return;
  const r = rng(311), gap = 40 * (ctx.auto('props') ? 1 : 1.4);
  const sack = mat(0x9a8c70, { pat: P.cloth, rough: 1 }), bin = mat(0x3f4a44, { pat: P.foam, rough: 0.7 }), cab = mat(0x8d9092, { pat: P.paint, rough: 0.7 }), lid = mat(0x9c8a48, { pat: P.rubber, rough: 0.85 });
  let n = 0;
  // Every tier shares the same spots; richer tiers fill in between them.
  const spots: [number, number, number][] = [];
  for (let s = 20; s < pi.p.length - 20; s += gap * (0.6 + r() * 0.8)) {
    spots.push([s, r() < 0.5 ? 1 : -1, Math.floor(r() * 1e6)]);
  }
  const base = spots.length;
  if (ctx.tier >= 2) for (let k = 0; k < base; k++) {
    const [s, sd, seed] = spots[k]!;
    spots.push([s + gap * 0.45, -sd, seed + 7]);
    if (ctx.tier >= 3) spots.push([s + gap * 0.25, sd, seed + 13]);
  }
  spots.forEach(([s, sd, seed], k) => {
    const side = sd as 1 | -1, i = ctx.idx(pi, s), q = pi.p.samples[i]!, sty = pi.styles[i]!, b = side > 0 ? sty.bL : sty.bR;
    // Raised garden paths carry clutter on the ground beside them.
    const beside = k >= base && q.kind === 'deck' && sty.theme.id === 'garden' && !!ctx.opts.groundHeight && Math.abs(ctx.opts.groundHeight(q.pos.x, q.pos.z) - q.pos.y) < 1.5;
    if ((q.kind !== 'road' && !beside) || s > pi.p.length - 10 || !q.solid || !(side > 0 ? q.wallL : q.wallR) || (side > 0 ? q.rideL || pi.openL[i] : q.rideR || pi.openR[i])) return;
    if (b === 'none' || b === 'hedge' || b === 'hull' || !on(sty, 'props', side) || !on(sty, 'markers', side) || !on(sty, 'barriers', side) || ctx.busy(pi, side, q.s - 3, q.s + 3)) return;
    let f = ctx.outside(pi, s, side, b === 'foam' || b === 'tyre' ? 2.2 : 1.5).child(0, 0, 0, Math.PI);
    if (beside) f = new Frame([f.o[0], ctx.opts.groundHeight!(f.o[0], f.o[2]), f.o[2]], f.x, f.y, f.z);
    if (Math.abs(f.o[1] - q.pos.y) > (beside ? 1.2 : 0.6) || !ctx.free(f.o[0], f.o[1], f.o[2], 1.2, q) || ctx.marks.some((m) => Math.hypot(m.x - f.o[0], m.z - f.o[2]) < m.r + 1.5)) return;
    const cell = ctx.lod(ctx.heroT(s)), kind = n++ % 4;
    shadeAt(q.mainS, f.o, 1.1);
    if (kind === 0) cell.far.box(f, 0, 0.5, 0, 0.6, 1.0, 0.6, bin);
    if (kind === 2) cell.far.box(f, 0, 0.65, 0, 0.9, 1.3, 0.45, cab);
    cell.add((g) => {
      const k = rng(seed);
      if (kind === 0) {
        // Wheeled bin beside a stack of sandbags.
        const c = f.child(-0.4, 0, 0, (k() - 0.5) * 0.5);
        bevelBox(g, c, 0, 0.52, 0, 0.58, 0.92, 0.62, bin, 0.04); bevelBox(g, c, 0, 1.01, 0, 0.64, 0.06, 0.7, shade(bin, 0.8), 0.02);
        g.tube(c.p(-0.3, 0.1, -0.3), c.p(0.3, 0.1, -0.3), 0.1, 0.1, black, 8, true);
        for (let j = 0; j < 5; j++) g.blob(f.p(0.6 + (j % 3) * 0.42 + (j > 2 ? 0.2 : 0), j > 2 ? 0.27 : 0.1, (k() - 0.5) * 0.1), 0.3, 0.12, 0.3, shade(sack, 0.85 + k() * 0.25), 7, 4);
      } else if (kind === 1) {
        // Extinguisher stand.
        bevelBox(g, f, 0, 0.03, 0, 0.5, 0.06, 0.35, steel, 0.015);
        for (const x of [-0.2, 0.2]) g.tube(f.p(x, 0, -0.1), f.p(x, 1.7, -0.1), 0.02, 0.02, galv, 5);
        bevelBox(g, f, 0, 1.6, -0.08, 0.36, 0.3, 0.03, mat(0x8a3a32, { pat: P.paint, rough: 0.7 }), 0.012, true);
        g.lathe(f, 0, 0.75, 0, [[0.09, 0], [0.1, 0.03], [0.1, 0.45], [0.05, 0.55], [0.03, 0.62], [0.01, 0.64]], mat(0x8a3a32, { pat: P.paint, rough: 0.6 }), 8);
        g.sweepTube([f.p(0.03, 1.33, 0), f.p(0.15, 1.25, 0.03), f.p(0.14, 0.95, 0.05)], 0.015, black, 4);
      } else if (kind === 2) {
        // Distribution cabinet with a cable run and a protector.
        bevelBox(g, f, 0, 0.1, 0, 1.0, 0.2, 0.55, mat(sty.theme.concrete, { pat: P.concrete }), 0.02);
        bevelBox(g, f, 0, 0.75, 0, 0.9, 1.1, 0.45, cab, 0.03);
        g.box(f, 0, 0.75, 0.227, 0.015, 1.0, 0.01, iron); g.box(f, 0.1, 0.8, 0.24, 0.03, 0.14, 0.03, iron);
        for (let j = 0; j < 4; j++) g.box(f, -0.22, 1.0 + j * 0.05, 0.228, 0.25, 0.02, 0.01, iron);
        for (const z of [0.05, 0.14]) g.sweepTube([f.p(0.45, 0.4, z), f.p(0.7, 0.04, z), f.p(1.6, 0.03, z + 0.1), f.p(3.2, 0.03, z)], 0.03, black, 4);
        bevelBox(g, f, 2.2, 0.035, 0.15, 0.9, 0.07, 0.5, black, 0.03); g.box(f, 2.2, 0.072, 0.15, 0.9, 0.01, 0.16, lid);
      } else {
        // A-frame sign weighted with sandbags.
        const c = f.child(0, 0, 0, (k() - 0.5) * 0.6);
        for (const x of [-0.3, 0.3]) for (const z of [-0.3, 0.3]) g.tube(c.p(x, 0, z), c.p(x, 1.3, 0), 0.02, 0.02, galv, 4);
        bevelBox(g, c, 0, 0.95, 0.1, 0.6, 0.6, 0.03, mat(0xc8c5bc, { pat: P.paint, rough: 0.75 }), 0.012, true);
        g.box(c, 0, 1.15, 0.118, 0.6, 0.14, 0.01, mat(sty.theme.accent, { pat: P.paint, rough: 0.75 }));
        for (const x of [-0.3, 0.3]) g.blob(c.p(x, 0.1, 0.3), 0.22, 0.1, 0.22, sack, 7, 4);
      }
    });
    ctx.mark(f.o, 1.2, 'clutter');
    ctx.count('clutter');
  });
}
