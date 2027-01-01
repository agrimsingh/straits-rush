/** The two floating shortcuts of river-run: a timber landing stage and a ribbed steel sand barge. */
import { T } from './atlas';
import { extrude } from './barriers';
import { edge, outDir, pe, px, walled, type Ctx } from './ctx';
import { add, cross, dist, mix, mul, norm, sub, UP, up, type Mesh, type V } from './mesh';
import { LIFT } from './road';

interface Q { o: V; out: V; v: number; room: number; h: number }
const STEEL = 0x3a3c3e, RIB = 0x4a4c4e, RUBBER = 0x1e1e1e, SAND = 0xa08c70, HOLD = 1.9, SIDE = 1.3, GUNWALE = 0.55;

const at = (q: Q, o: number, h: number) => add(up(q.o, h), q.out, o);
const along = (q: Q): V => [-q.out[2], 0, q.out[0]];

/** Tyre or life ring hanging flat against a side. */
function ring(g: Mesh, c: V, q: Q, R: number, r: number, n = 8) {
  const t = along(q), pts: V[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pts.push(add(up(c, Math.sin(a) * R), t, Math.cos(a) * R)); }
  g.sweep(pts, r, 4);
}

/** Strip between two per-station points. */
function strip(g: Mesh, S: Q[], a: (q: Q) => V, b: (q: Q) => V, n: (q: Q) => V, k = 0.25, ao = 1) {
  const base = g.n;
  for (const q of S) {
    const A = a(q), B = b(q), N = n(q);
    g.ao = ao; g.vert(A, N, q.v * k, 0);
    g.ao = 1; g.vert(B, N, q.v * k, dist(A, B) * k);
  }
  g.grid(base, S.length, 2);
}

export function buildPontoons(c: Ctx) {
  if (c.d.id !== 'river-run') return;
  for (const P of c.d.paths) {
    const barge = P.id === 'barge-cut';
    if (!P.branch || (!barge && P.id !== 'jetty-cut')) continue;
    const p = P.index, inner = -P.branch.side, st = c.t.strips[p], I = c.paths[p], g = c.g(p, st.length / 2);
    const room = (s: number, sg: number) => {
      const max = barge ? SIDE : 0.5;
      if (sg !== inner) return max;
      const q = c.beside(p, s, sg, 0), m = c.f(0, c.t.locateOn(0, q[0], q[1], q[2], I.S[st.seg(s)].mainS).s);
      return Math.max(0.4, Math.min(max, Math.abs((q[0] - m.x) * m.fz - (q[2] - m.z) * m.fx) - m.hw));
    };
    for (const sg of [-1, 1]) {
      for (let i = 0; i < st.segs;) {
        if (!walled(I.S[i], sg)) { i++; continue; }
        let j = i;
        while (j < st.segs && walled(I.S[j], sg)) j++;
        const a = i * st.sp, b = j * st.sp, n = Math.max(1, Math.round((b - a) / 2.5)), S: Q[] = [];
        i = j;
        if (b - a < 3) continue;
        for (let k = 0; k <= n; k++) {
          const s = a + ((b - a) * k) / n, f = c.f(p, s);
          S.push({ o: pe(f, sg * edge(f, sg), LIFT), out: outDir(f, sg), v: s, room: room(s, sg), h: 0.8 + (HOLD - 0.8) * Math.min(1, Math.min(s - a, b - s) / 8) });
        }
        if (barge) hull(g, S); else stage(g, S);
      }
    }
    // A low nosing where the deck meets open water.
    for (let i = 0; i < st.segs; i++) {
      if (I.cut[i] === 2 && I.cut[i + 1] === 2) continue;
      if (walled(I.S[i], inner) && !I.cut[i]) continue;
      const E = (k: number) => { const f = c.f(p, k * st.sp); return { o: px(f, inner > 0 ? I.hi[k] : I.lo[k], LIFT), out: outDir(f, inner), v: k * st.sp }; };
      extrude(g.use(barge ? 0x5a5650 : 0x5e4634, barge ? T.plain : T.timber), [E(i), E(i + 1)], [[-0.35, 0.06], [0, 0.06], [0, -0.4]]);
    }
    if (barge) heaps(c, g, p);
    c.count('pieces');
  }
}

function hull(g: Mesh, S: Q[]) {
  const inn = (q: Q) => mul(q.out, -1), out = (q: Q) => q.out, top = () => UP;
  g.use(STEEL, T.hull);
  strip(g, S, (q) => at(q, 0.05, -0.1), (q) => at(q, 0.05, q.h), inn, 0.25, 0.7);
  strip(g, S, (q) => at(q, 0.25, GUNWALE), (q) => at(q, 0.25, q.h), out, 0.25, 0.75);
  strip(g, S, (q) => at(q, q.room, -0.6), (q) => at(q, q.room, GUNWALE), out, 0.25, 0.65);
  strip(g.use(0x55565a, T.steel), S, (q) => at(q, 0.25, GUNWALE), (q) => at(q, q.room, GUNWALE), top);
  strip(g.use(0x5a5c5e), S, (q) => at(q, 0, q.h + 0.05), (q) => at(q, 0.3, q.h + 0.05), top);
  strip(g, S, (q) => at(q, 0, q.h - 0.06), (q) => at(q, 0, q.h + 0.05), inn);
  strip(g, S, (q) => at(q, 0.3, q.h - 0.06), (q) => at(q, 0.3, q.h + 0.05), out);
  strip(g.use(RUBBER), S, (q) => at(q, q.room + 0.08, GUNWALE - 0.18), (q) => at(q, q.room + 0.08, GUNWALE), out);
  strip(g, S, (q) => at(q, q.room, GUNWALE + 0.01), (q) => at(q, q.room + 0.08, GUNWALE), top);
  S.forEach((q, i) => {
    const r = S[i + 1];
    if (!r) return;
    for (const u of [0, 0.5]) {
      const m: Q = { o: add(q.o, sub(r.o, q.o), u), out: q.out, v: 0, room: q.room + (r.room - q.room) * u, h: q.h + (r.h - q.h) * u }, t = along(m);
      g.use(RIB).beam(at(m, 0.03, -0.05), at(m, 0.03, m.h - 0.05), 0.1);
      if (m.h > GUNWALE + 0.3 && m.room > 0.9) {
        const A = at(m, 0.25, GUNWALE), B = at(m, m.room - 0.35, GUNWALE), C = at(m, 0.4, m.h - 0.08), D = at(m, 0.25, m.h - 0.08), w = (v: V, k: number) => add(v, t, k * 0.06);
        for (const k of [-1, 1]) g.quad(w(A, k), w(B, k), w(C, k), w(D, k), mul(t, k));
        g.quad(w(B, -1), w(B, 1), w(C, 1), w(C, -1), m.out);
      }
    }
    if (i % 3 === 1 && q.room > 1.2) for (const o of [0.6, 1.9]) ring(g.use(RUBBER), add(at(q, q.room + 0.22, 0.3), sub(r.o, q.o), o / 2.5), q, 0.42, 0.19);
  });
  for (const [q, r] of [[S[0], S[1]], [S[S.length - 1], S[S.length - 2]]]) {
    const n = norm(sub(q.o, r.o));
    g.use(STEEL, T.hull).quad(at(q, 0.05, -0.6), at(q, q.room, -0.6), at(q, q.room, GUNWALE), at(q, 0.05, GUNWALE), n);
    g.quad(at(q, 0.05, GUNWALE), at(q, 0.25, GUNWALE), at(q, 0.25, q.h), at(q, 0.05, q.h), n);
  }
}

function stage(g: Mesh, S: Q[]) {
  const out = (q: Q) => q.out, top = () => UP, inn = (q: Q) => mul(q.out, -1), H = 0.3;
  // Raised timber kerb over a boarded fascia.
  strip(g.use(0x7a5e46, T.timber), S, (q) => at(q, -0.02, H), (q) => at(q, q.room, H), top, 0.33);
  strip(g, S, (q) => at(q, -0.02, -0.05), (q) => at(q, -0.02, H), inn, 0.33);
  strip(g.use(0x5e4634, T.timber), S, (q) => at(q, q.room, -0.15), (q) => at(q, q.room, H), out, 0.33);
  strip(g.use(RUBBER), S, (q) => at(q, q.room + 0.08, 0.1), (q) => at(q, q.room + 0.08, 0.24), out);
  strip(g, S, (q) => at(q, q.room, 0.24), (q) => at(q, q.room + 0.08, 0.24), top);
  for (const [q, r] of [[S[0], S[1]], [S[S.length - 1], S[S.length - 2]]]) g.use(0x5e4634, T.timber).quad(at(q, 0, -0.4), at(q, q.room, -0.4), at(q, q.room, H), at(q, 0, H), sub(q.o, r.o));
  // Metal balustrade.
  g.use(0x3c4146);
  extrude(g, S, [[0.1, 1.12], [0.1, 1.2], [0.2, 1.2], [0.2, 1.12]]);
  for (const h of [0.6, 0.85]) { extrude(g, S, [[0.13, h], [0.13, h + 0.05]]); extrude(g, S, [[0.17, h + 0.05], [0.17, h]]); }
  S.forEach((q, i) => {
    const r = S[i + 1];
    g.use(0x3c4146).beam(at(q, 0.15, H), at(q, 0.15, 1.15), 0.07);
    // Separate floats under the deck.
    if (r) {
      const A = mix(q.o, r.o, 0.08), B = mix(q.o, r.o, 0.92), o = (v: V, k: number, h: number) => add(up(v, h), q.out, k), w = q.room + 0.25;
      g.use(0x30363a).quad(o(A, w, -0.5), o(B, w, -0.5), o(B, w, 0.05), o(A, w, 0.05), q.out);
      g.use(0x4a5258).quad(o(A, q.room, 0.05), o(B, q.room, 0.05), o(B, w, 0.05), o(A, w, 0.05), UP);
      g.use(0x30363a).quad(o(A, q.room, -0.5), o(A, w, -0.5), o(A, w, 0.05), o(A, q.room, 0.05), sub(q.o, r.o));
      g.quad(o(B, q.room, -0.5), o(B, w, -0.5), o(B, w, 0.05), o(B, q.room, 0.05), sub(r.o, q.o));
    }
    if (i % 2 === 1) ring(g.use(RUBBER), at(q, q.room + 0.3, 0.1), q, 0.24, 0.1);
    if (i % 6 === 0 && q.room > 0.45) {
      // Mooring pile.
      const o = at(q, q.room + 0.6, 0);
      g.use(0x5a4636, T.timber).tube(up(o, -0.8), up(o, 2.2), 0.24, 0.2, 8);
      g.use(0xd8d4c8).tube(up(o, 1.7), up(o, 2.0), 0.215, 0.21, 8);
      g.use(0x2c2e30).tube(up(o, 2.2), up(o, 2.4), 0.22, 0.02, 8);
      g.use(0x8a7a60).tube(up(o, 0.8), up(o, 1.0), 0.25, 0.25, 8);
    }
    if (i % 6 === 3) {
      const o = at(q, q.room - 0.12, H);
      g.use(0x4a4e52).tube(o, up(o, 3.3), 0.07, 0.07, 6);
      g.glow(0xffe6c4, 0.6).tube(up(o, 3.3), up(o, 4.0), 0.08, 0.08, 6);
      g.use(0x4a4e52).tube(up(o, 4.0), up(o, 4.06), 0.09, 0.09, 6, true);
    }
    if (i % 6 === 1 && i < S.length - 1) g.use(0x2a2c2e).lathe(at(q, q.room - 0.15, H), [[0.12, 0], [0.09, 0.25], [0.14, 0.3], [0, 0.34]], 6);
    if (i % 6 === 4 && i < S.length - 1) ring(g.use(0xd85a28), at(q, 0.26, 0.85), q, 0.26, 0.07);
  });
}

/** Sand banked against the walls of the hold. */
function heaps(c: Ctx, g: Mesh, p: number) {
  for (const sg of [-1, 1]) {
    const ok = c.d.paths[p].samples.filter((m) => m.surface === 'sand' && walled(m, sg));
    if (ok.length < 3) continue;
    const a = ok[0].s + 1, b = ok[ok.length - 1].s + 2, L = b - a, peaks = Math.max(1, Math.round(L / 9)), N = Math.round(L / 1.2), W = 4;
    const crest = (s: number) => {
      let h = 0.4;
      for (let k = 0; k < peaks; k++) { const d = Math.abs(s - (a + ((k + 0.5 + (sg > 0 ? 0.15 : -0.1)) * L) / peaks)) / 5; if (d < 1) h = Math.max(h, 0.4 + 0.65 * (1 - d) ** 1.2 * (1 + d * 0.8)); }
      return h * Math.min(1, (s - a) / 3, (b - s) / 3);
    };
    const Q = (i: number, j: number): V => {
      const s = a + (L * Math.max(0, Math.min(N, i))) / N, w = Math.max(0, Math.min(W, j)) / W, h = crest(s), f = c.f(p, s);
      return px(f, sg * (f.hw + 0.08 - w * Math.min(1.2, 0.2 + h * 0.8)), LIFT - 0.04 + h * (1 - w) ** 1.15);
    };
    g.use(SAND, T.gravel);
    const base = g.n;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= W; j++) {
      const n = norm(cross(sub(Q(i + 1, j), Q(i - 1, j)), sub(Q(i, j + 1), Q(i, j - 1))));
      g.vert(Q(i, j), n[1] < 0 ? mul(n, -1) : n, i * 0.35, j * 0.12);
    }
    g.grid(base, N + 1, W + 1);
  }
}
