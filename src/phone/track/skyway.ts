/**
 * The skyway of supertree-loop: the climb on cable-stayed pylons, its ochre balustrade, the crafted ends
 * either side of the grind, and the walkway hung between the Supertrees.
 */
import { inRideSpace, onRampEnd } from '../../world/landmarks/supertrees/ride';
import { envelopeR, offsetLine, RAIL_H, resample, SHAPES, SKYWAY_W, SKYWAY_Y, smoothLine, trunkR } from '../../world/landmarks/supertrees/shape';
import { ORIGIN, SITES, SKYWAY, type TreeSite } from '../../world/landmarks/supertrees/sites';
import { SIGN, T } from './atlas';
import { extrude } from './barriers';
import { edge, outDir, pe, px, v3, walled, type Ctx } from './ctx';
import { add, cross, DECAL, dist, Fr, M, mix, mul, norm, sub, UP, up, type Mesh, type V } from './mesh';
import { board, toward } from './props';
import { LIFT } from './road';

const PAINT = 0xb88040, RAIL = 0xc48c48, WARM = 0xffb060, LAMP = 0xffc890;
const PLUM = 0x6a4e5c, SECOND = 0x8c8a90, IRON = 0x2c2c30, LILAC = 0xc8b8f0, WHITE = 0xffe4c4, GUIDE = 0xa898d8, CONC = 0x7c7a76;
const WALK_RAIL = 0xb08038, WALK_POST = 0xa07030;

interface Q { o: V; out: V; v: number }
const find = (c: Ctx) => {
  const P = c.d.id === 'supertree-loop' ? c.d.paths.find((p) => p.id === 'skyway') : undefined;
  const rail = c.d.rails.find((r) => r.name === 'skyway-grind');
  return P && rail ? { P, p: P.index, rail, foot: P.anchors.lift0 ?? 67 } : null;
};
const masts = (foot: number): [number, number][] => [[foot + 24, 10], [foot + 46, 10.5], [foot + 64, 11]];

export function planSkyway(c: Ctx) {
  const k = find(c);
  if (!k) return;
  c.lamp(c.at(k.p, k.foot + 4, 0, 5), 14, 0.6);
  for (const [s] of masts(k.foot)) c.lamp(c.at(k.p, s, 0, 6), 14, 0.4);
  // The approach kerbs replace the garden edge.
  const I = c.paths[k.p], own = new Map<object, (typeof I.style)[number]>();
  for (let i = I.st.seg(k.foot - 20); i * I.st.sp < k.foot; i++) {
    const y = I.style[i];
    if (!own.has(y)) own.set(y, { ...y, wallL: 'own', wallR: 'own' });
    I.style[i] = own.get(y)!;
  }
}

function inTree(p: V, pad = 1) {
  for (const t of SITES) {
    const d = Math.hypot(p[0] - t.x - ORIGIN[0], p[2] - t.z - ORIGIN[2]);
    if (d > 30) continue;
    const s = SHAPES[t.h], y = p[1] - ORIGIN[1];
    if (y > s.h + pad) continue;
    if (d < Math.max(envelopeR(s, y), t.h === 42 && Math.abs(y - 22) < 3 ? 8 : trunkR(s, y) + 0.8) + pad) return true;
  }
  return false;
}

/** Polyline in a frame's xy plane with rounded corners. */
function rounded(f: Fr, pts: [number, number][], r: number, z = 0, seg = 4): V[] {
  const out: V[] = [f.p(pts[0][0], pts[0][1], z)];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, la / 2, lc / 2);
    const A: V = f.p(b[0] + ((a[0] - b[0]) / la) * k, b[1] + ((a[1] - b[1]) / la) * k, z), B = f.p(b[0], b[1], z), C = f.p(b[0] + ((c[0] - b[0]) / lc) * k, b[1] + ((c[1] - b[1]) / lc) * k, z);
    for (let j = 0; j <= seg; j++) { const t = j / seg; out.push(mix(mix(A, B, t), mix(B, C, t), t)); }
  }
  const e = pts[pts.length - 1];
  out.push(f.p(e[0], e[1], z));
  return out;
}
/** Evenly spaced points along a polyline. */
function even(pts: V[], n: number): V[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const L = acc[acc.length - 1], out: V[] = [];
  for (let k = 0, i = 1; k <= n; k++) { const d = (L * k) / n; while (i < pts.length - 1 && acc[i] < d) i++; out.push(mix(pts[i - 1], pts[i], Math.min(1, (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1)))); }
  return out;
}
function lattice(g: Mesh, a: V, b: V, w: number, main: number, web: number, r = 0.07) {
  const t = norm(sub(b, a)), s = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : UP)), u = cross(s, t), h = w / 2;
  const C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(mul(s, i * h), u, j * h));
  g.use(main);
  for (const o of C) g.beam(add(a, o), add(b, o), r * 2);
  const n = Math.max(1, Math.round(dist(a, b) / (w * 1.2)));
  g.use(web);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const p = mix(a, b, i / n), q = mix(a, b, (i + 1) / n), A = C[k], B = C[(k + 1) % 4];
    g.wire(add(p, i % 2 ? A : B), add(q, i % 2 ? B : A), r * 0.5);
  }
}

export function buildSkyway(c: Ctx) {
  const k = find(c);
  if (!k) return;
  const { P, p, rail, foot } = k, st = c.t.strips[p];
  const hw = (s: number) => c.f(p, s).hw;
  const at = (s: number, d: number, h = 0) => c.at(p, s, d, h);
  const out = (s: number, side: number, o: number, h = 0) => c.beside(p, s, side, o, h);
  const G = (s: number) => c.g(p, s);
  /** Frame across the deck with +z facing oncoming drivers. */
  const across = (s: number) => { const f = c.f(p, s); return Fr.at([f.x, f.y, f.z], -f.fx, -f.fz); };
  const down = (q: V, h = 0): V => [q[0], c.floor(q[0], q[2]) + h, q[2]];
  const line = (a: number, b: number, side: number, o = 0, step = 2.5): Q[] => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    return Array.from({ length: n + 1 }, (_, i) => { const s = a + ((b - a) * i) / n, f = c.f(p, s); return { o: pe(f, side * (edge(f, side) + o), LIFT), out: outDir(f, side), v: s }; });
  };
  const pieces = (a: number, b: number, fn: (g: Mesh, a: number, b: number) => void) => { for (let s = a; s < b - 0.01; s += 30) fn(G(s + 1), s, Math.min(b, s + 30)); };

  // Solid stretches of the built deck.
  const spans: [number, number][] = [];
  for (let i = 0, a = -1; i <= st.segs; i++) {
    const on = i < st.segs && st.style[i] === 'canopyramp' && !!st.solid[i];
    if (on && a < 0) a = i;
    if (!on && a >= 0) { spans.push([a * st.sp, i * st.sp]); a = -1; }
  }
  if (spans.length < 2) return;
  const [climb, fall] = [spans[0], spans[spans.length - 1]];

  // ---- Balustrade: ochre posts bending in to the handrail, cables, and a lit kick plate.
  const TOP = 1.15, KICK = 0.2, lean = (h: number) => 0.32 - 0.22 * Math.max(0, (h - 0.7) / (TOP - 0.7)) ** 1.5;
  for (const [a, b] of spans) for (const sg of [-1, 1]) {
    let s0 = a, s1 = b;
    while (s0 < b && !walled(c.sample(p, s0 + 0.1), sg)) s0 += 1;
    while (s1 > s0 && !walled(c.sample(p, s1 - 0.1), sg)) s1 -= 1;
    if (s1 - s0 < 3) continue;
    pieces(s0, s1, (g, u, v) => {
      const L = line(u, v, sg), pt = (q: Q, h: number, o = lean(h)) => add(up(q.o, h), q.out, o);
      g.mat(M.tile, RAIL, T.plain, 0.2, 1).sweep(L.map((q) => pt(q, TOP)), 0.05, 8);
      extrude(g.mat(M.tile, PAINT, T.plain, 0.1, 1), L, [[0, -0.25], [0, KICK - 0.09], [0.03, KICK - 0.09]]);
      extrude(g.glow(WARM, 0.6), L, [[0.02, KICK - 0.09], [0.02, KICK - 0.03]]);
      extrude(g.glow(WARM, 0.35), L, [[-0.035, KICK - 0.03], [-0.035, KICK + 0.005], [0.01, KICK + 0.005]]);
      extrude(g.mat(M.tile, 0x8a6440, T.plain, 0.1, 1), L, [[0.0, KICK], [0.36, KICK]]);
      extrude(g.mat(M.tile, PAINT, T.plain, 0.1, 1), L, [[0.36, KICK], [0.36, -0.28]]);
      extrude(g.glow(0xe8eeff, 0.7), L, [[0.38, -0.22], [0.38, -0.27], [0.3, -0.27]]);
      for (const h of [0.42, 0.6, 0.78, 0.96]) {
        const o = lean(h);
        extrude(g.use(0x8c8c8a, T.plain, 0.05), L, [[o, h], [o, h + 0.016]]);
        extrude(g, L, [[o + 0.01, h + 0.016], [o + 0.01, h]]);
      }
      const n = Math.max(1, Math.round((v - u) / 1.5));
      for (let i = 0; i <= n; i++) {
        if (i === n && v < s1) continue;
        const s = u + ((v - u) * i) / n, f = c.f(p, s), q: Q = { o: pe(f, sg * edge(f, sg), LIFT), out: outDir(f, sg), v: s };
        const hs = [KICK - 0.02, 0.7, 0.88, 1.02, TOP - 0.02].map((h) => pt(q, h)), w: V = [f.fx * 0.025, 0, f.fz * 0.025];
        g.mat(M.tile, PAINT, T.plain, 0.18, 1);
        for (let j = 0; j < 4; j++) {
          const m = hs[j], e = hs[j + 1], o = mul(q.out, 0.05);
          g.quad(sub(sub(m, o), w), sub(add(m, o), w), sub(add(e, o), w), sub(sub(e, o), w), mul(w, -1));
          g.quad(add(sub(m, o), w), add(add(m, o), w), add(add(e, o), w), add(sub(e, o), w), w);
          g.quad(sub(sub(m, o), w), add(sub(m, o), w), add(sub(e, o), w), sub(sub(e, o), w), mul(q.out, -1));
          g.quad(sub(add(m, o), w), add(add(m, o), w), add(add(e, o), w), sub(add(e, o), w), q.out);
        }
      }
    });
  }

  // ---- Deck body: edge girders, soffit, cross ribs and stringers.
  const depthAt = (s: number) => {
    // The body tapers toward the open ends at the grind.
    const e = Math.min(Math.abs(s - climb[1]), Math.abs(s - fall[0]));
    return 0.55 + 0.75 * Math.min(1, e / 14);
  };
  for (const [a, b] of spans) pieces(a, b, (g, u, v) => {
    const n = Math.max(1, Math.ceil((v - u) / 2.5));
    const prof = (s: number): V[] => {
      const f = c.f(p, s), w = f.hw, D = depthAt(s);
      return [[w + 0.36, -0.25], [w + 0.5, -0.3], [w + 0.5, -D * 0.75], [w * 0.55, -D], [-w * 0.55, -D], [-w - 0.5, -D * 0.75], [-w - 0.5, -0.3], [-w - 0.36, -0.25]].map(([d, h]) => px(f, d, h));
    };
    const rows = Array.from({ length: n + 1 }, (_, i) => prof(u + ((v - u) * i) / n));
    for (let e = 0; e < 7; e++) {
      g.use(e === 3 ? 0x4a3c44 : PLUM, T.plain, 0.08);
      const base = g.n;
      rows.forEach((r, i) => {
        const f = c.f(p, u + ((v - u) * i) / n), t = norm(sub(r[e + 1], r[e])), nn = norm(cross(t, [f.fx, 0, f.fz]));
        const mid = px(f, 0, -0.4), o = sub(mix(r[e], r[e + 1], 0.5), mid), N = nn[0] * o[0] + nn[1] * o[1] + nn[2] * o[2] < 0 ? mul(nn, -1) : nn;
        g.vert(r[e], N); g.vert(r[e + 1], N);
      });
      g.grid(base, n + 1, 2);
    }
    for (let s = Math.ceil(u / 3) * 3; s < v; s += 3) {
      const r = prof(s);
      g.use(IRON);
      for (const [i, j] of [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]) g.beam(r[i], r[j], 0.12, 0.14);
    }
  });

  // ---- Crafted ends either side of the grind.
  for (const [s, dir] of [[climb[1], 1], [fall[0], -1]] as [number, number][]) {
    const g = G(s), f = c.f(p, s - dir * 0.01), w = f.hw, D = depthAt(s), fwd: V = [f.fx * dir, 0, f.fz * dir];
    const E = (d: number, h: number, o = 0): V => add(px(f, d, h + LIFT), fwd, o);
    // Rounded nose reaching out under the rail, its underside swept up like a bow.
    const N = 14, R = 1.8, nose = (i: number, k2: number, h: number, o2 = k2): V => { const a = (i / N) * Math.PI; return E(Math.cos(a) * (w + 0.3) * k2, h, Math.sin(a) * R * o2); };
    for (let i = 0; i < N; i++) {
      const o = norm(sub(nose(i + 0.5, 1, 0), E(0, 0))), dn = add(o, UP, -0.6);
      const band = (k0: number, h0: number, k1: number, h1: number, n: V, o0 = k0, o1 = k1) => g.quad(nose(i, k0, h0, o0), nose(i + 1, k0, h0, o0), nose(i + 1, k1, h1, o1), nose(i, k1, h1, o1), n);
      g.use(0x3a3632).tri3(E(0, -0.005), nose(i, 1, -0.005), nose(i + 1, 1, -0.005), UP);
      g.mat(M.tile, PAINT, T.plain, 0.2, 1);
      band(0.9, 0.03, 1, 0.03, UP, 0.85, 1); band(1, -0.08, 1, 0.03, o);
      g.glow(WARM, 0.8); band(1.005, -0.15, 1.005, -0.08, o);
      g.use(PLUM, T.plain, 0.15);
      band(1, -0.35, 1, -0.15, o); band(0.85, -0.6, 1, -0.35, dn, 0.6, 1); band(0.5, -D - 0.2, 0.85, -0.6, dn, 0.1, 0.6);
      g.use(0x4a3c44).tri3(E(0, -D - 0.2), nose(i, 0.5, -D - 0.2, 0.1), nose(i + 1, 0.5, -D - 0.2, 0.1), [0, -1, 0]);
    }
    // Lit threshold across the deck.
    g.mat(M.glow + DECAL, WARM, 0, 0.55);
    c.drape(g, p, dir > 0 ? s - 0.5 : s + 0.3, dir > 0 ? s - 0.3 : s + 0.5, -w + 0.2, w - 0.2, { h: LIFT + 0.01 });
    if (dir < 0) for (let k2 = 0; k2 < 3; k2++) c.arrow(g, p, s + 5 + k2 * 5, 0, 1.3 - k2 * 0.2, 0xe0a860, 0.3, 0.3, LIFT + 0.015);
    // Handrails curl down into the nose.
    for (const sg of [-1, 1]) {
      const a = E(sg * (w + 0.1), TOP), pts = [a, E(sg * (w + 0.1), TOP - 0.03, 0.25), E(sg * (w + 0.05), TOP - 0.15, 0.45), E(sg * w, TOP - 0.4, 0.58), E(sg * (w - 0.05), 0.4, 0.62), E(sg * (w - 0.05), 0, 0.62)];
      g.mat(M.tile, RAIL, T.plain, 0.2, 1).sweep(pts, 0.05, 6);
      // Slim mast marking the way on and off the rail.
      const m = E(sg * (w + 0.55), 0, -1.2);
      g.use(IRON).beam(E(sg * (w - 0.5), -0.4, -1.2), up(m, -0.4), 0.16);
      g.use(PLUM, T.plain, 0.2).tube(up(m, -0.5), up(m, 3.2), 0.11, 0.06, 8, true);
      g.glow(LILAC, 0.7).tube(add(up(m, 1.4), fwd, 0.1), add(up(m, 3.0), fwd, 0.07), 0.035, 0.035, 4);
      g.glow(LILAC, 0.9).blob(up(m, 3.3), 0.1, 0.1, 0.1, 6, 4);
    }
  }

  // ---- Trestles and under-slung lattice.
  for (const [a, b] of [[foot + 31, rail.s0 - 12], [fall[0] + 14, fall[1] - 30]] as [number, number][]) {
    let prev: V[] | null = null, ps = 0;
    for (let s = a; s < b; s += 16) {
      const g = G(s), f = across(s), w = hw(s), d = f.o[1] - c.floor(f.o[0], f.o[2]);
      const row = [f.p(-w * 0.6, -1.5, 0), f.p(w * 0.6, -1.5, 0), down(f.p(-w * 0.6 - d * 0.12, 0, 0), -0.3), down(f.p(w * 0.6 + d * 0.12, 0, 0), -0.3)];
      if (d < 2.5 || row.some((q) => inTree(q)) || row.slice(2).some((q) => c.busy(q[0], q[1], q[2], 1.5, 2, d - 3))) { prev = null; continue; }
      g.use(PLUM, T.plain, 0.1).beam(f.p(-w, -1.45, 0), f.p(w, -1.45, 0), 0.4, 0.5);
      for (const i of [0, 1]) { g.use(PLUM, T.plain, 0.1).tube(row[i + 2], row[i], 0.26, 0.24, 8); g.use(CONC, T.concrete).tube(row[i + 2], up(row[i + 2], 1), 0.55, 0.5, 8, true); }
      // Branched heads spread the load under the deck.
      for (const i of [0, 1]) for (const z of [-3, 3]) g.use(PLUM, T.plain, 0.12).tube(mix(row[i + 2], row[i], 0.7), add(row[i], f.z, z), 0.16, 0.1, 6);
      const n = Math.max(1, Math.round(d / 5));
      for (let j = 0; j < n; j++) {
        const u0 = (j + 0.1) / n, u1 = (j + 1) / n, A = mix(row[2], row[0], u0), B = mix(row[3], row[1], u0), C = mix(row[2], row[0], u1), D = mix(row[3], row[1], u1);
        g.use(SECOND).tube(A, D, 0.07, 0.07, 4); g.tube(B, C, 0.07, 0.07, 4);
        if (j) g.use(PLUM).tube(A, B, 0.1, 0.1, 4);
        if (prev && j === n - 1) for (const i of [0, 1]) g.use(SECOND).tube(mix(prev[i + 2], prev[i], u0), mix(row[i + 2], row[i], u1), 0.07, 0.07, 4);
      }
      if (prev) for (const q of [-0.6, 0.6]) lattice(g, at(ps, q * hw(ps), -2.1), at(s, q * w, -2.1), 1.2, PLUM, SECOND);
      prev = row; ps = s;
    }
  }

  // ---- Wayfinding totems.
  const totem = (g: Mesh, q: V, look: V) => {
    if (c.busy(q[0], q[1], q[2], 0.6)) return;
    const f = toward(down(q), look);
    g.use(CONC, T.concrete).post(f, 0, -0.3, 0, 1.3, 0.65, 0.5);
    g.use(IRON).box(f, 0, 1.55, 0, 1.15, 2.5, 0.24, true);
    board(g, f, 0, 1.6, 0.13, 1.0, 2.1, SIGN.totem, 0.6, false, false);
    g.use(PAINT).box(f, 0, 2.83, 0, 1.2, 0.06, 0.3, true);
    c.take(q, 1);
  };
  const split = P.branch!.splitS - 8;
  totem(c.g(0, split), c.beside(0, split, -1, 1.8), c.at(0, split - 30));
  totem(G(foot - 7), out(foot - 7, -1, 2.2), at(foot - 30, 0));

  // ---- Approach kerbs with bollards.
  for (const sg of [-1, 1]) {
    let a = foot - 20;
    while (a < foot - 6 && !walled(c.sample(p, a), sg)) a++;
    if (foot - 5 - a < 3) continue;
    const g = G(a), L = line(a + 1, climb[0], sg, 0.05, 2);
    extrude(g.use(CONC, T.concrete), L, [[0, -0.6], [0, 0.4], [0.06, 0.46], [0.5, 0.46], [0.5, -0.6]], { caps: true });
    extrude(g.use(0x7a5c44, T.timber), L, [[-0.02, 0.46], [-0.02, 0.52], [0.52, 0.52], [0.52, 0.46]]);
    extrude(g.glow(LAMP, 0.8), L, [[-0.02, 0.34], [-0.02, 0.4]]);
    for (let s = a + 2; s < climb[0]; s += 4) { const q = out(s, sg, 0.3, 0.55); g.use(IRON).tube(q, up(q, 0.5), 0.08, 0.08, 6, true); g.glow(LAMP, 1).tube(up(q, 0.34), up(q, 0.44), 0.09, 0.09, 6); }
  }

  // ---- Entry portal.
  {
    const s = foot + 6, g = G(s), f = across(s), x = hw(s) + 1.3, H = 7.4;
    const inner: [number, number][] = [[-x, -0.5], [-x - 0.5, 4.5], [-x + 1.6, H], [x - 1.6, H], [x + 0.5, 4.5], [x, -0.5]];
    const outer: [number, number][] = [[-x - 0.5, -0.5], [-x - 1.2, 4.7], [-x + 1.3, H + 0.8], [x - 1.3, H + 0.8], [x + 1.2, 4.7], [x + 0.5, -0.5]];
    g.use(PLUM, T.plain, 0.15);
    for (const z of [-0.7, 0.7]) g.sweep(rounded(f, inner, 1.8, z), 0.16, 8);
    g.sweep(rounded(f, outer, 2.2), 0.12, 6);
    const I = even(rounded(f, inner, 1.8), 22), O = even(rounded(f, outer, 2.2), 22);
    g.use(SECOND, T.plain, 0.1);
    for (let i = 0; i < 22; i++) for (const z of [-0.7, 0.7]) { g.wire(add(I[i], f.z, z), O[i + 1], 0.035); g.wire(add(I[i], f.z, z), O[i], 0.03); }
    g.glow(WHITE, 0.6).sweep(rounded(f, inner, 1.8, 0.7).slice(1, -1).map((q) => add(q, norm(sub(f.p(0, 3, 0.7), q)), 0.19)), 0.04, 4);
    for (const sg of [-1, 1]) {
      g.use(CONC, T.concrete).box(f, sg * (x + 0.25), 0, 0, 1.3, 1.2, 2.2);
      for (const z of [-0.7, 0.7]) g.use(IRON).tube(f.p(sg * (x + 0.1), 0.6, z), f.p(sg * (x + 0.16), 1.1, z), 0.24, 0.2, 8, true);
      c.take(f.p(sg * x, 0, 0), 2);
    }
    g.use(IRON).box(f, 0, H - 0.75, 0, 5.6, 1.05, 0.2, true);
    board(g, f, 0, H - 0.75, 0.11, 5.4, 0.92, SIGN.skyway, 0.7, false, false);
    board(g, f.child(0, 0, 0, Math.PI), 0, H - 0.75, 0.11, 5.4, 0.92, SIGN.skyway, 0.7, false, false);
    for (const d of [-2, 2]) g.use(IRON).beam(f.p(d, H - 0.3, 0), f.p(d, H + 0.8, 0), 0.07);
    g.glow(WHITE, 0.8).box(f, 0, H - 1.3, 0, 4, 0.04, 0.12, true);
  }

  // ---- Cable-stayed pylons.
  for (const [s, H] of masts(foot)) {
    const g = G(s), f = across(s), x = hw(s) + 1.2, tie = 7.2, d = f.o[1] - c.floor(f.o[0], f.o[2]);
    const M2 = (sg: number, h: number) => f.p(sg * (x + (h / H) * 1.4), h, 0);
    for (const sg of [-1, 1]) {
      g.use(PLUM, T.plain, 0.15).tube(f.p(sg * x, -d - 0.3, 0), M2(sg, -1), 0.36, 0.34, 10);
      g.tube(M2(sg, -1), M2(sg, H), 0.34, 0.16, 10, true);
      g.use(CONC, T.concrete).tube(f.p(sg * x, -d - 0.3, 0), f.p(sg * x, -d + 0.8, 0), 0.7, 0.6, 10, true);
      g.glow(LAMP, 1).tube(M2(sg, H), M2(sg, H + 0.4), 0.17, 0.1, 6, true);
      g.use(IRON).tube(M2(sg, tie - 0.5), M2(sg, tie + 0.5), 0.36, 0.35, 8, true);
      // In this frame +x is the road's right.
      for (const dir of [-1, 1]) for (let j = 0; j < 3; j++) {
        const q = s + dir * (4 + j * 3.2);
        if (q < foot + 10 || q > rail.s0 - 30) continue;
        const A = M2(sg, tie + 1 + ((H - 0.4 - tie - 1) * j) / 2), C = out(q, -sg, 0.95, -0.5);
        g.use(0x7c7a80, T.plain, 0.05).wire(A, C, 0.03);
        g.use(IRON).beam(out(q, -sg, 0.3, -0.6), out(q, -sg, 1.05, -0.6), 0.18, 0.22);
        g.tube(C, mix(C, A, 0.07), 0.08, 0.08, 5);
      }
      g.use(PLUM, T.plain, 0.15).tube(M2(sg, tie - 1.8), f.p(sg * (x - 1.2), tie - 0.3, 0), 0.07, 0.07, 5);
    }
    g.use(PLUM, T.plain, 0.1).beam(f.p(-x, -1.6, 0), f.p(x, -1.6, 0), 0.45, 0.7);
    lattice(g, M2(-1, tie), M2(1, tie), 0.6, PLUM, SECOND, 0.05);
    g.use(IRON).box(f, 0, tie - 0.45, 0, 3.2, 0.12, 0.3, true);
    g.glow(WHITE, 0.8).box(f, 0, tie - 0.53, 0, 3, 0.04, 0.2, true);
  }

  // ---- Guide paint and the gate onto the rail.
  {
    const g = G(foot);
    for (let s = foot - 40; s < foot + 5; s += 9) c.arrow(g, p, s, 0, 1.8, GUIDE, 0.25, 0.3, LIFT + 0.03);
    const r = G(rail.s0 - 10);
    for (let s = rail.s0 - 36; s < rail.s0 - 3; s += 5) c.arrow(r, p, s, 0, Math.max(0.5, 1.8 * (rail.s0 - s) / 36), GUIDE, 0.25, 0.24, LIFT + 0.015);
    for (const sg of [-1, 1]) {
      const o = (u: number) => sg * (0.25 + 2.1 * (1 - u));
      r.mat(M.paint + DECAL, GUIDE, 0, 0.25);
      c.drape(r, p, rail.s0 - 36, rail.s0, (_f, u) => o(u) - 0.04, (_f, u) => o(u) + 0.04, { h: LIFT + 0.015, step: 3 });
    }
    const f = across(rail.s0 - 1), x = hw(rail.s0 - 1) + 1.0, H = 4.2;
    for (const sg of [-1, 1]) {
      const q = f.child(sg * x, 0, 0);
      r.use(PLUM, T.plain, 0.15).box(q, 0, -0.7, -0.0, 0.7, 1.0, 0.9, true);
      r.beam(q.p(0, -0.8, 0), f.p(sg * (x - 1.2), -0.8, 0), 0.3);
      lattice(r, q.p(0, -0.2, 0), q.p(0, H, 0), 0.4, PLUM, SECOND, 0.04);
      r.use(IRON).box(q, 0, 2.7, 0.3, 0.8, 1.7, 0.1, true);
      board(r, q, 0, 2.7, 0.36, 0.7, 1.45, SIGN.totem, 0.7, false, false);
      r.use(IRON).box(q, 0, H + 0.1, 0, 0.55, 0.2, 0.7, true);
      r.glow(LILAC, 1).box(q, 0, H + 0.3, 0, 0.3, 0.2, 0.3, true);
    }
  }

  // ---- The grind rail itself: a round steel tube with a thin lit core.
  {
    const pts = even(rail.points.map(v3), Math.ceil(rail.length / 1.5)), g = G((rail.s0 + rail.s1) / 2);
    g.mat(M.tile, 0x9a948c, T.plain, 0.1, 1).sweep(pts.map((q) => up(q, -0.06)), 0.065, 8);
    g.glow(0xf0d8b0, 0.5).sweep(pts.map((q) => up(q, 0.005)), 0.02, 4);
    // Bracket arms carry the rail back to the walkway wherever it runs free of it.
    const line2 = resample(smoothLine(SKYWAY), 1), Y = ORIGIN[1] + SKYWAY_Y;
    for (let i = 2; i < pts.length - 1; i += 3) {
      const q = pts[i];
      let best = line2[0], bd = 1e9;
      for (const l of line2) { const d = Math.hypot(l[0] + ORIGIN[0] - q[0], l[1] + ORIGIN[2] - q[2]); if (d < bd) { bd = d; best = l; } }
      const s = rail.s0 + ((rail.s1 - rail.s0) * i) / (pts.length - 1);
      if (s < climb[1] + 1 || s > fall[0] - 1 || bd > 9) continue;
      const foot: V = [best[0] + ORIGIN[0], Y - 0.35, best[1] + ORIGIN[2]], knee = up(q, -0.9);
      g.use(IRON).tube(up(q, -0.08), knee, 0.04, 0.05, 5);
      g.use(PLUM, T.plain, 0.15).tube(knee, foot, 0.06, 0.09, 6);
      g.tube(up(q, -0.35), mix(knee, foot, 0.5), 0.03, 0.03, 4);
      c.count('brackets');
    }
    c.count('rails');
  }
  walkway(c, G((rail.s0 + rail.s1) / 2), p);
  c.claim(p, 0, foot - 25, fall[1]);
  c.count('skyway');
}

/** The walkway hung on cables between the two tall trees. */
function walkway(c: Ctx, g: Mesh, p: number) {
  const Y = ORIGIN[1] + SKYWAY_Y, HW = SKYWAY_W / 2, RING = 6.2;
  const W = (q: readonly number[], h = 0): V => [q[0] + ORIGIN[0], Y + h, q[1] + ORIGIN[2]];
  const ends = ['grove-north', 'grove-south'].map((id) => SITES.find((s) => s.id === id)!);
  const around = (t: TreeSite, a: number, b: number, n: number, r = RING): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const q = a + ((b - a) * i) / n; return [t.x + Math.cos(q) * r, t.z + Math.sin(q) * r]; });
  const ang = (t: TreeSite, q: readonly number[]) => Math.atan2(q[1] - t.z, q[0] - t.x);
  const span = resample(smoothLine(SKYWAY), 2);
  const a0 = ang(ends[0], span[0]), a1 = ang(ends[1], span[span.length - 1]);
  const main: [number, number][] = [around(ends[0], a0, a0, 1)[0], ...span, around(ends[1], a1, a1, 1)[0]];
  const st = c.t.strips[p];
  const underRamp = (q: readonly number[]) => {
    if (onRampEnd(q[0], q[1])) return true;
    const w = W(q), l = c.t.locateOn(p, w[0], w[1] + 1, w[2]);
    return !!st.solid[st.seg(l.s)] && l.outside < 0.6 && Math.abs(l.y - w[1]) < 3;
  };
  const stations = (l: [number, number][], sd: number, o: number): Q[] => {
    const e = offsetLine(l, sd * o); let v = 0;
    return l.map((_, i) => {
      const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (i) v += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
      return { o: W(e[i]), out: [(-(b[1] - a[1]) / L) * sd, 0, ((b[0] - a[0]) / L) * sd], v };
    });
  };
  const deck = (l: [number, number][], rails: number[]) => {
    const A = stations(l, -1, HW), B = stations(l, 1, HW);
    for (const [h, n, col] of [[0, 1, 0x3a3836], [-0.3, -1, 0x3e3c3e]] as [number, number, number][]) {
      g.use(col, T.concrete, h ? 0.05 : 0.08);
      const base = g.n;
      A.forEach((q, i) => { g.vert(up(q.o, h), [0, n, 0], 0, q.v / 4); g.vert(up(B[i].o, h), [0, n, 0], 0.6, q.v / 4); });
      g.grid(base, l.length, 2);
    }
    for (const S of [A, B]) {
      extrude(g.use(0x9a7434, T.plain, 0.15), S, [[0, 0.06], [0.02, 0.06], [0.02, -0.3], [-0.1, -0.3]]);
      extrude(g.glow(0xdfe8ff, 0.6), S, [[0.03, -0.24], [0.03, -0.3], [-0.05, -0.32]]);
      extrude(g.glow(WARM, 0.5), S, [[-0.06, 0.17], [-0.06, 0.21]]);
    }
    for (const sd of [-0.6, 0.6]) g.use(IRON).sweep(offsetLine(l, sd).map((q) => W(q, -0.48)), 0.15, 5);
    A.forEach((q, i) => g.use(IRON).beam(up(q.o, -0.36), up(B[i].o, -0.36), 0.1));
    for (const sd of rails) {
      const S = stations(l, sd, HW - 0.05), e = offsetLine(l, sd * HW);
      let run: Q[] = [];
      const flush = () => {
        if (run.length > 1) {
          const R = run;
          g.mat(M.tile, WALK_RAIL, T.plain, 0.15, 1).sweep(R.map((q) => up(q.o, RAIL_H - 0.02)), 0.05, 6);
          extrude(g.mat(M.tile, WALK_POST, T.plain, 0.12, 1), R, [[0.04, 0.02], [0.04, 0.16], [0.08, 0.16], [0.08, 0.02]]);
          for (const h of [0.4, 0.58, 0.76, 0.9, 1.02]) { extrude(g.use(0x9a9a98, T.plain, 0.1), R, [[0.06, h], [0.06, h + 0.02]]); extrude(g, R, [[0.07, h + 0.02], [0.07, h]]); }
          g.mat(M.tile, WALK_POST, T.plain, 0.15, 1);
          for (let i = 0; i + 1 < R.length; i++) {
            const m = Math.max(1, Math.round(dist(R[i].o, R[i + 1].o) / 0.9));
            for (let j = 0; j < m; j++) {
              const o = mix(R[i].o, R[i + 1].o, j / m), d = R[i].out;
              g.beam(add(o, d, 0.08), add(up(o, 0.75), d, 0.08), 0.05, 0.1);
              g.beam(add(up(o, 0.75), d, 0.08), up(o, RAIL_H - 0.04), 0.05, 0.1);
            }
          }
        }
        run = [];
      };
      S.forEach((q, i) => { if (underRamp(e[i])) flush(); else run.push(q); });
      flush();
    }
  };
  deck(main, [-1, 1]);
  ends.forEach((t, i) => {
    const a = i ? a1 : a0, gap = 0.24, sh = SHAPES[t.h];
    deck(around(t, a - gap, a - Math.PI * 2 + gap, 28), [1]);
    // Floor in to the trunk and struts beneath.
    const r0 = trunkR(sh, SKYWAY_Y) - 0.3, I = around(t, 0, Math.PI * 2, 20, r0), O = around(t, 0, Math.PI * 2, 20, RING - HW + 0.1);
    for (let j = 0; j < 20; j++) {
      g.use(0x3a3836, T.concrete, 0.08).quad(W(I[j]), W(O[j]), W(O[j + 1]), W(I[j + 1]), UP);
      g.use(0x3e3c3e).quad(W(I[j], -0.3), W(O[j], -0.3), W(O[j + 1], -0.3), W(I[j + 1], -0.3), [0, -1, 0]);
      if (j % 2 === 0) g.use(IRON).beam(W(I[j], -3.5), W(around(t, (j / 20) * 6.283, 0, 1, RING + 0.6)[0], -0.4), 0.16);
    }
  });

  // Hangers from outriggers up to the dishes of nearby trees.
  const full = resample(smoothLine(SKYWAY), 3.2), supports = SITES.slice(1, 6);
  const clearOf = (q: V) => {
    if (inRideSpace(q[0] - ORIGIN[0], q[1] - ORIGIN[1], q[2] - ORIGIN[2])) return false;
    return !c.busy(q[0], q[1] - 1.5, q[2], 1.2, 4, 3);
  };
  for (const sd of [-1, 1]) {
    const e = offsetLine(full, sd * (HW - 0.2)), tip = offsetLine(full, sd * (HW + (sd > 0 ? 1.5 : 2.0)));
    for (let i = 1; i < full.length - 1; i++) {
      const lo = W(tip[i], -0.6);
      const near = supports.map((t) => ({ t, d: Math.hypot(t.x - tip[i][0], t.z - tip[i][1]) })).filter((q) => q.d < 45).sort((m, n) => m.d - n.d);
      for (const { t } of near.slice(0, 3)) {
        const s = SHAPES[t.h], r = s.dishR - 0.3, an = Math.atan2(tip[i][1] - t.z, tip[i][0] - t.x) + (((i % 5) - 2) / 2) * 0.3;
        const hi: V = [ORIGIN[0] + t.x + Math.cos(an) * r, ORIGIN[1] + s.dishY - 0.6, ORIGIN[2] + t.z + Math.sin(an) * r];
        if (hi[1] - lo[1] < 0.5 * Math.hypot(hi[0] - lo[0], hi[2] - lo[2])) continue;
        let ok = true;
        for (let f = 0.03; f <= 0.8 && ok; f += 0.04) ok = clearOf(mix(lo, hi, f));
        if (!ok) continue;
        g.use(0x8a8c94, T.plain, 0.15).wire(lo, hi, 0.04);
        g.use(IRON).beam(W(e[i], -0.3), up(lo, 0.04), 0.14, 0.1);
        g.tube(lo, mix(lo, hi, 0.7 / dist(lo, hi)), 0.07, 0.06, 4);
        c.count('hangers');
        break;
      }
    }
  }
}
