// Remodelled east end of the podium, the side the race camera sees: three lobed, cantilevered tiers with recessed
// car park slots between them, a stepped core behind the colonnade, and a corner drum of many narrow courses.
import { rng, type MeshBuilder, type Surface } from '../_kit/kit';
import { face } from './geo';
import type { Mats } from './mats';
import { drape, shrubs } from './parkroyal-mat-geo';
import { CORE_LINES, CORE_Y, COURSES, CUT_X, DRUM_LINE, GAP_LINES, LEDGE, TIER_LINES, TIER_Y, UNDER_LINES, UNDER_Y, closeRing, coursesIn, grow, outline, reach, type Course } from './parkroyal-mat-plan';
import { SITE, UNDER, at, edge, slice, type Edge, type P2 } from './plan';

/** Per-vertex light: sky, sun, overhang in metres. */
type Lit = [number, number, number];
type LitAt = (i: number, y: number) => Lit;
const OPEN: LitAt = () => [1, 1, 0];
const sat = (v: number) => Math.min(1, Math.max(0, v));

function vert(b: MeshBuilder, l: Lit, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
  let i = 0;
  b.shade({ tint: [l[0], l[1], sat(l[2] / 6)] }, () => { i = b.vert(x, y, z, nx, ny, nz, u, v); });
  return i;
}
function quad(b: MeshBuilder, A: number, B: number, a: number, c: number) { b.tri(A, c, a); b.tri(A, B, c); }

/** Vertical strip facing outward. */
function wall(b: MeshBuilder, s: Surface, e: Edge, y0: number, y1: number, lit: LitAt = OPEN, above = 0) {
  b.shade({ phase: above }, () => {
    b.begin(s);
    let A = -1, B = -1;
    for (let i = 0; i < e.p.length; i++) {
      const [x, z] = e.p[i], [nx, nz] = e.n[i];
      const a = vert(b, lit(i, y0), x, y0, z, nx, 0, nz, e.s[i], y0), c = vert(b, lit(i, y1), x, y1, z, nx, 0, nz, e.s[i], y1);
      if (i) quad(b, A, B, a, c);
      A = a; B = c;
    }
  });
}

/** Horizontal strip between two outlines with matching points. */
function strip(b: MeshBuilder, up: Surface, down: Surface, e0: Edge, e1: Edge, y: number, l0: LitAt = OPEN, l1: LitAt = l0) {
  for (const dir of [1, -1]) {
    let open = false, A = -1, B = -1;
    for (let i = 0; i < e0.p.length - 1; i++) {
      const p = e0.p[i], q = e1.p[i], p2 = e0.p[i + 1], q2 = e1.p[i + 1];
      const n = e0.n[i], n2 = e0.n[i + 1];
      const d = ((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q2[0] - p2[0]) * n2[0] + (q2[1] - p2[1]) * n2[1]) / 2;
      // Moving inward from the lower course leaves a ledge that faces up.
      if (Math.abs(d) < 1e-3 || (d < 0 ? 1 : -1) !== dir) { open = false; continue; }
      if (!open) {
        b.begin(dir > 0 ? up : down);
        A = vert(b, l0(i, y), p[0], y, p[1], 0, dir, 0, p[0], -p[1]); B = vert(b, l1(i, y), q[0], y, q[1], 0, dir, 0, q[0], -q[1]);
        open = true;
      }
      const a = vert(b, l0(i + 1, y), p2[0], y, p2[1], 0, dir, 0, p2[0], -p2[1]), c = vert(b, l1(i + 1, y), q2[0], y, q2[1], 0, dir, 0, q2[0], -q2[1]);
      const cy = (p2[1] - p[1]) * (q[0] - p[0]) - (p2[0] - p[0]) * (q[1] - p[1]);
      // (A, a, B) faces up when cy > 0.
      if ((cy > 0) === (dir > 0)) { b.tri(A, a, B); b.tri(a, c, B); } else { b.tri(A, B, a); b.tri(a, B, c); }
      A = a; B = c;
    }
  }
}

/** Point on the spine of the east end that an outline point drains to. */
function spine([x, z]: P2): P2 {
  return [Math.min(66, Math.max(CUT_X, x)), Math.min(SITE.z1, Math.max(4, z))];
}
const toward = (e: Edge, d: number): Edge => ({
  ...e, p: e.p.map((p): P2 => { const s = spine(p), l = Math.hypot(s[0] - p[0], s[1] - p[1]) || 1, k = Math.min(1, d / l); return [p[0] + (s[0] - p[0]) * k, p[1] + (s[1] - p[1]) * k]; }),
});

/** Flat underside that darkens away from its edge. */
function soffit(b: MeshBuilder, M: Mats, e: Edge, y: number, k = 1) {
  const rings: [number, number][] = b.near ? [[0, 1], [1.2, 0.85], [3.5, 0.6], [7, 0.42]] : [[0, 0.95], [4, 0.55]];
  let prev = e;
  for (let r = 1; r < rings.length; r++) {
    const q = toward(e, rings[r][0]), a = rings[r - 1][1] * k, c = rings[r][1] * k;
    b.begin(M.scSoffit);
    let A = -1, B = -1;
    for (let i = 0; i < e.p.length; i++) {
      const p = prev.p[i], t = q.p[i];
      const va = vert(b, [a, a, 0], p[0], y, p[1], 0, -1, 0, p[0], -p[1]), vb = vert(b, [c, c, 0], t[0], y, t[1], 0, -1, 0, t[0], -t[1]);
      if (i) {
        const o = prev.p[i - 1], o2 = q.p[i - 1];
        const cy = (p[1] - o[1]) * (o2[0] - o[0]) - (p[0] - o[0]) * (o2[1] - o[1]);
        if (cy < 0) { b.tri(A, va, B); b.tri(va, vb, B); } else { b.tri(A, B, va); b.tri(va, B, vb); }
      }
      A = va; B = vb;
    }
    prev = q;
  }
  const last = rings[rings.length - 1][1] * k;
  b.shade({ tint: [last, last, 0] }, () => b.cap(M.scSoffit, closeRing(prev.p), y, true));
}

interface Step { y0: number; y1: number; out: number }
/** Merge courses in threes for the middle LOD. */
function steps(cs: Course[], b: MeshBuilder): Step[] {
  const per = b.near ? 1 : 3, out: Step[] = [];
  for (let i = 0; i < cs.length; i += per) {
    const g = cs.slice(i, i + per);
    out.push({ y0: g[0].y0, y1: g[g.length - 1].y1, out: g.reduce((a, c) => a + c.out, 0) / g.length });
  }
  return out;
}

/** Stack of courses over one outline. Returns the lowest and highest outlines. */
function stack(b: MeshBuilder, M: Mats, s: Surface, e: Edge, list: Step[], lit: LitAt = OPEN, above = 0, shape?: (i: number, st: Step) => number) {
  let prev: Edge | null = null, first: Edge = e;
  for (const st of list) {
    const q = grow(e, shape ? (i) => shape(i, st) : st.out);
    if (prev) strip(b, M.scTop, M.scSoffit, prev, q, st.y0, (i, y) => { const l = lit(i, y); return [l[0] * 0.8, l[1] * 0.8, 0]; });
    else first = q;
    wall(b, s, q, st.y0, st.y1, lit, above);
    prev = q;
  }
  return { first, last: prev! };
}

const line = (b: MeshBuilder, p: P2[], r = 1.0) => (b.near ? outline(p, r, 2.5, 3) : outline(p, r, 8, 1));
const over = (e: Edge, above: P2[]) => e.p.map((p, i) => Math.max(0, reach(above, p[0], p[1], e.n[i][0], e.n[i][1])));
/** Depth of a point inside the site's envelope. */
const depth = (p: P2) => Math.max(0, Math.min(p[1] - SITE.z0, SITE.x1 - p[0]));

/** Creeper along a lip: clumps of uneven length and depth, with bare stretches between. */
function green(b: MeshBuilder, seed: string, e: Edge, y: number, drop: [number, number], o: { gap?: number; w?: [number, number]; bulge?: number; light?: number } = {}) {
  const R = rng(seed), w = o.w ?? [4, 13], gap = o.gap ?? 2.2;
  for (let s = 1 + R() * gap; s < e.len - 4;) {
    const len = Math.min(e.len - 3 - s, w[0] + R() * R() * (w[1] - w[0]) * 1.4);
    if (len < 2.5) break;
    const d = drop[0] + R() * (drop[1] - drop[0]), bulge = (o.bulge ?? 0.6) * (0.8 + R() * 0.4);
    drape(b, e, [s, s + len, d, 0], y, { bulge, light: o.light ?? 0.6, seed: R() * 40, wave: 0.22 });
    s += len + gap * (0.1 + R() * 1.8);
  }
}

/** Builds the east podium and returns the outline of the deck. */
export function eastPodium(b: MeshBuilder, M: Mats): Edge {
  let top: Edge | null = null;
  TIER_LINES.forEach((pts, k) => {
    const [y0, y1] = TIER_Y[k], e = line(b, pts, 1.1);
    const next = TIER_LINES[k + 1];
    const ov = next ? over(e, next) : e.p.map(() => 0);
    const lit: LitAt = (i) => { const d = sat(depth(e.p[i]) / 5); return [1 - 0.12 * d, 1 - 0.1 * d, ov[i]]; };
    const { first, last } = stack(b, M, M.scTier, e, steps(coursesIn(y0, y1), b), lit, next ? TIER_Y[k + 1][0] : 0);
    soffit(b, M, first, y0, k ? 0.55 : 0.7);
    // Return at the cut, closing the end against the older strata.
    face(b, M.s2, [[CUT_X, y0, -9], [CUT_X, y0, first.p[0][1]], [CUT_X, y1, last.p[0][1]], [CUT_X, y1, -9]], [-1, 0, 0]);
    if (next) {
      b.cap(M.bed, closeRing(last.p), y1);
      const g = line(b, GAP_LINES[k], 0.8), go = over(g, next), gy1 = TIER_Y[k + 1][0];
      const gl: LitAt = (i) => [0.75 - 0.2 * sat(go[i] / 5), 0.6, go[i]];
      // A low parapet under each slot, and piers of strata breaking the run.
      wall(b, M.scTier, g, y1, y1 + 0.4, gl, gy1);
      const inner = grow(g, -0.3);
      strip(b, M.scTop, M.scSoffit, g, inner, y1 + 0.4, gl);
      wall(b, M.scSlot, inner, y1 + 0.4, gy1, gl, gy1);
      for (let s = 6 + k * 9; s < g.len - 12; s += 23) {
        const pier = grow(slice(g, s, s + 5), 0.2);
        wall(b, M.scTier, pier, y1, gy1, (i) => [0.65, 0.55, go[Math.min(go.length - 1, i)] || 3], gy1);
        for (const j of [0, pier.p.length - 1]) {
          const q = at(g, pier.s[j], -0.3), p = pier.p[j], t = j ? 1 : -1;
          b.shade({ tint: [0.6, 0.5, 0] }, () => face(b, M.scTier, [[q.x, y1, q.z], [p[0], y1, p[1]], [p[0], gy1, p[1]], [q.x, gy1, q.z]], [-q.nz * t, 0, q.nx * t]));
        }
      }
      green(b, 'pm-east' + k, last, y1, k ? [1.5, 2.4] : [1.7, 2.8], { gap: k ? 1.4 : 1.2, w: [6, 15], bulge: 0.65 });
      shrubs(b, last, y1, 1.3, -0.3);
    } else {
      green(b, 'pm-east2', last, y1, [1.3, 2.2], { gap: 1.5, bulge: 0.55, w: [6, 15] });
      shrubs(b, last, y1, 2.2, -0.3);
    }
    top = last;
  });

  // Layers stepping in under the lowest tier.
  const cut = (y0: number, y1: number) => COURSES.filter((c) => c.y1 > y0 + 0.01 && c.y0 < y1 - 0.01).map((c) => ({ ...c, y0: Math.max(y0, c.y0), y1: Math.min(y1, c.y1) }));
  UNDER_LINES.forEach((pts, k) => {
    const [y0, y1] = UNDER_Y[k], e = line(b, pts, 1.2), above = k ? UNDER_LINES[0] : TIER_LINES[0];
    const ov = over(e, above), cs = cut(y0, y1);
    const list = steps(cs.map((c, i) => ({ ...c, out: (i === 0 ? -0.2 : 0) + (c.tone < 0.35 ? -0.1 : 0) })), b);
    const lit: LitAt = (i) => [0.8 - k * 0.1, 0.7 - k * 0.15, ov[i] + 0.5];
    const { first } = stack(b, M, M.scTier, e, list, lit, y1);
    soffit(b, M, first, y0, 0.75 - k * 0.15);
  });
  core(b, M, cut);
  return top!;
}

function core(b: MeshBuilder, M: Mats, cut: (a: number, c: number) => Course[]) {
  const close = (p: P2[]): P2[] => [...p, [CUT_X, 10]];
  const jit = (cs: Course[], ramp = 0) => cs.map((c, i) => ({ ...c, out: (c.tone < 0.35 ? -0.25 : c.tone > 0.8 ? 0.2 : 0) + ramp * (i / cs.length - 1) }));
  const lit = (e: Edge, k: number, ov: number): LitAt => (i, y) => { const d = sat(depth(e.p[i]) / 10); return [k * (1 - 0.2 * d) * (1 - 0.15 * sat((y - 4) / 8)), k * 0.7, ov]; };
  // Foot: only the east end comes down to the ground; along the front the restaurant stays open.
  const foot = line(b, CORE_LINES.foot.filter((p) => p[0] > 55).map((p, i): P2 => (i ? p : [57, p[1]])), 1);
  stack(b, M, M.scCore, foot, steps(cut(-1, CORE_Y.foot), b).map((s, i) => (i ? s : { ...s, y0: -1 })), lit(foot, 0.9, 1.5), CORE_Y.foot);
  face(b, M.s2, [[57, -1, -7.6], [57, -1, foot.p[0][1]], [57, CORE_Y.foot, foot.p[0][1]], [57, CORE_Y.foot, -7.6]], [-1, 0, 0]);

  const body = line(b, CORE_LINES.body, 1.2);
  const bl = stack(b, M, M.scCore, body, steps(jit(cut(CORE_Y.foot, CORE_Y.body), 0.5), b), lit(body, 0.85, 1.2), CORE_Y.glass);
  b.shade({ tint: [0.45, 0.4, 0] }, () => b.cap(M.scSoffit, close(bl.first.p), CORE_Y.foot, true));
  face(b, M.s2, [[CUT_X, CORE_Y.foot, -6], [CUT_X, CORE_Y.foot, body.p[0][1]], [CUT_X, CORE_Y.head, CORE_LINES.head[0][1]], [CUT_X, CORE_Y.head, -6]], [-1, 0, 0]);
  // Glazed band, broken by piers of strata.
  const gl = grow(body, -0.7);
  b.cap(M.bed, close(bl.last.p), CORE_Y.body);
  wall(b, M.scGlaze, gl, CORE_Y.body, CORE_Y.glass, OPEN, CORE_Y.glass);
  for (let s = 3; s < gl.len - 8; s += 17) {
    const pier = grow(slice(gl, s, s + 6), 0.6);
    stack(b, M, M.scCore, pier, steps(jit(cut(CORE_Y.body, CORE_Y.glass)), b), () => [0.6, 0.4, 2], CORE_Y.glass);
    for (const j of [0, pier.p.length - 1]) {
      const q = at(gl, pier.s[j]), p = pier.p[j], t = j ? 1 : -1;
      b.shade({ tint: [0.55, 0.4, 0] }, () => face(b, M.scTier, [[q.x, CORE_Y.body, q.z], [p[0], CORE_Y.body, p[1]], [p[0], CORE_Y.glass, p[1]], [q.x, CORE_Y.glass, q.z]], [-q.nz * t, 0, q.nx * t]));
    }
  }
  green(b, 'pm-core', bl.last, CORE_Y.body, [1.0, 1.7], { gap: 4, w: [5, 10], bulge: 0.4, light: 0.5 });
  shrubs(b, bl.last, CORE_Y.body, 0.9, -0.2, 0.4, true);

  const head = line(b, CORE_LINES.head, 1.2);
  const hl = stack(b, M, M.scCore, head, steps(jit(cut(CORE_Y.glass, CORE_Y.head), 0.6), b), lit(head, 0.72, 2), CORE_Y.head);
  b.shade({ tint: [0.4, 0.35, 0] }, () => b.cap(M.scSoffit, close(hl.first.p), CORE_Y.glass, true));
}

/** Corner drum: chamfered facets, every course its own small step, swelling to a planted ledge. */
export function eastDrum(b: MeshBuilder, M: Mats) {
  const e = b.near ? outline(DRUM_LINE, 0.35, 3, 2) : outline(DRUM_LINE, 0.35, 10, 1);
  const taper = (i: number) => Math.min(1, (e.len - e.s[i]) / 3.5);
  // The rear half of the upper drum stands further out, so the ledge is deepest toward the colonnade.
  const lean = (i: number, st: Step) => (st.out - 0.66 + (st.y0 >= LEDGE ? 0.5 * sat((e.s[i] - 17) / 3) * sat((12 - st.y0) / 4) : 0)) * taper(i);
  const lo = steps(coursesIn(0, LEDGE), b), hi = steps(coursesIn(LEDGE, UNDER), b);
  lo[0].y0 = -1;
  const lower = stack(b, M, M.scDrum, e, lo, (i) => [0.8 + 0.2 * sat((e.p[i][0] - 63) / 7), 1, 0], 0, lean);
  stack(b, M, M.scDrum, e, hi, (i) => [0.8 + 0.2 * sat((e.p[i][0] - 63) / 7), 1, 0], 0, lean);
  b.cap(M.bed, [...lower.last.p, [DRUM_LINE[0][0], SITE.z1]], LEDGE);
  const q = lower.last;
  // One full, rounded mass over the corner toward the colonnade, leaving the rear face bare.
  drape(b, q, [11.5, 20.0, 1.6, 0], LEDGE, { bulge: 0.7, step: 0.6, light: 0.5, fine: 1, seed: 2, wave: 0.2 });
  drape(b, q, [14.5, 18.5, 1.9, 0], LEDGE + 0.08, { bulge: 0.9, step: 0.6, light: 0.5, fine: 1, seed: 8 });
  drape(b, q, [3, 9, 1.2, 0], LEDGE, { bulge: 0.5, step: 0.9, light: 0.5, fine: 1, seed: 11 });
  shrubs(b, slice(q, 2, 20), LEDGE, 1.1, -0.5, 0.4, true);
}

/** Joins the older strata west of the cut to the new deck outline. */
export function joinDeck(west: Edge, east: Edge): Edge {
  const j = edge([...west.p, ...east.p], true);
  return { ...j, s: [...west.s, ...east.s.map((s) => s + west.len)], len: west.len + east.len };
}
