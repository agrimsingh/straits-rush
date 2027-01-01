// Modelled relief for decks: grates, flush kerbs, finger joints, chicane blocks and road studs.
// Near pieces stream through the kit's LOD cells; the painted finish underneath stands in at a distance.
import type { TrackSample } from '../contract';
import { Ctx, LOD_CELL, type LodCell, type PathInfo } from '../ctx';
import { E, P, UP, clamp, cross, dot, extrude, mat, mul, norm, rng, shade, sub, type Geo, type Mat, type V3 } from '../geo';
import { STEP } from '../street/layout';
import { normalOf } from '../surface';
import { laneHalf, type DeckRow, type Decks, type Stretch } from './layout';
import { DRAIN, JOINT, KIND, RELIEF } from './styles';

/** aExt.w of relief vertices: below this, minus the row and side they belong to. No prop pattern reads it. */
const TAG = -1000;
export const tagOf = (row: number, side: number) => TAG - (row * 3 + side);
/** Row and side (0 centre, 1 left, 2 right) of a relief vertex. */
export function untag(w: number): [number, number] | null {
  if (w > TAG) return null;
  const v = Math.round(TAG - w);
  return [Math.floor(v / 3), v % 3];
}

/** Height of the built road mesh, whose chords stray a little from the sampled centreline. */
function meshHeight(ctx: Ctx, pi: PathInfo) {
  const rows: { s: number; d: number[]; y: number[] }[] = [];
  for (const sp of ctx.roadSpans) {
    if (sp.path !== 0) continue;
    const { g } = sp;
    let cur: (typeof rows)[number] | null = null;
    for (let v = sp.a; v < sp.b; v++) {
      const d = g.uv.a[v * 2]!, s = g.uv.a[v * 2 + 1]!, hw = g.m4.a[v * 4]!;
      if (Math.abs(d) > hw + 0.01 || g.e4.a[v * 4 + 1]! > 0) continue;
      if (!cur || cur.s !== s) { cur = { s, d: [], y: [] }; rows.push(cur); }
      cur.d.push(d); cur.y.push(g.pos.a[v * 3 + 1]!);
    }
  }
  const list = rows.filter((r) => r.d.length > 2 && r.d[0]! > r.d[r.d.length - 1]!).sort((a, b) => a.s - b.s);
  const across = (r: (typeof rows)[number], d: number) => {
    for (let i = 0; i < r.d.length - 1; i++) if (d <= r.d[i]! && d >= r.d[i + 1]!) return r.y[i]! + ((r.y[i + 1]! - r.y[i]!) * (r.d[i]! - d)) / (r.d[i]! - r.d[i + 1]! || 1);
    return d > r.d[0]! ? r.y[0]! : r.y[r.y.length - 1]!;
  };
  return (q: TrackSample, s: number, d: number, h = 0): V3 => {
    const p = Ctx.pt(q, d, ctx.lift + (pi.styles[q.index]!.lift ?? 0));
    let lo = 0, hi = list.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (list[m]!.s <= s) lo = m; else hi = m; }
    const A = list[lo], B = list[hi];
    if (A && B && s >= A.s && s <= B.s && B.s - A.s < 12) {
      const f = B.s > A.s ? (s - A.s) / (B.s - A.s) : 0, y = across(A, d) * (1 - f) + across(B, d) * f;
      if (Math.abs(y - p[1]) < 0.2) p[1] = y;
    }
    p[1] += h;
    return p;
  };
}

/** Quad facing `toward`. */
function face(g: Geo, a: V3, b: V3, c: V3, d: V3, m: Mat, toward: V3 = UP, ao = 1, uv?: number[]) {
  let n = norm(cross(sub(b, a), sub(d, a)));
  const flip = dot(n, toward) < 0;
  if (flip) n = mul(n, -1);
  const w = Math.hypot(...sub(b, a)), h = Math.hypot(...sub(d, a)), t = uv ?? [0, 0.8, w, 0.8, w, 0.8 + h, 0, 0.8 + h];
  const i = g.vert(a, n, t[0]!, t[1]!, m, ao);
  g.vert(b, n, t[2]!, t[3]!, m, ao); g.vert(c, n, t[4]!, t[5]!, m, ao); g.vert(d, n, t[6]!, t[7]!, m, ao);
  if (flip) g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

// The faint night glow stands in for the baked road light that props miss.
const galv = mat(0x6c6f72, { rough: 0.65, glow: 0.08, mode: E.paper });
const steel = mat(0x4a4d50, { pat: P.metal, metal: 0.3, rough: 0.6 });
const iron = mat(0x3a3c40, { pat: P.metal, metal: 0.4, rough: 0.6 });
const gap = mat(0x1c1c1d, { rough: 1, ao: 0.4 });
const stud = mat(0xd8d6cc, { glow: 0.9, mode: E.night, rough: 0.3 });
const white = mat(0xbdbab3, { pat: P.concrete, rough: 0.85 }), black = mat(0x303030, { pat: P.concrete, rough: 0.85 });

type Prof = [number, number][];

export function buildRelief(ctx: Ctx, decks: Decks) {
  const pi = ctx.paths[0];
  if (!pi || !ctx.hero || ctx.tier < 1) return;
  const high = ctx.tier >= 2, H = meshHeight(ctx, pi);
  const frames = new Map<number, TrackSample>();
  const F = (s: number) => { let q = frames.get(s); if (!q) { if (frames.size > 4000) frames.clear(); frames.set(s, (q = ctx.frameAt(pi, s))); } return q; };
  const rowAt = (s: number): DeckRow => decks.rows[clamp(Math.round(s / STEP), 0, decks.rows.length - 1)]!;
  const lerpRow = (s: number, f: (r: DeckRow) => number) => {
    const i = clamp(Math.floor(s / STEP), 0, decks.rows.length - 2), a = decks.rows[i]!, b = decks.rows[i + 1]!;
    return a.r === b.r ? f(a) + (f(b) - f(a)) * (s / STEP - i) : f(rowAt(s));
  };
  const at = (s: number, d: number, h = 0) => H(F(s), s, d, h);
  const cellAt = (s: number): LodCell => ctx.lod(ctx.heroT(s));
  const queue = (s: number, side: number, job: (g: Geo) => void) => cellAt(s).add((g) => { g.ext = [0, 0, 0, tagOf(Math.round(s / STEP), side)]; job(g); g.ext = [0, 0, 0, 0]; });
  const blocked = (s: number, d: number, m = 0) => decks.zones.some((z) => z.hard && s > z.s0 - m && s < z.s1 + m && Math.abs(d - z.d) < z.hw + m);

  /** A low block on the road between s0..s1 and d0..d1, with its top and the side that faces the driver. */
  const slab = (g: Geo, s0: number, s1: number, d0: number, d1: number, h: number, m: Mat, sides = true) => {
    const A = at(s0, d0, h), B = at(s0, d1, h);
    face(g, A, B, at(s1, d1, h), at(s1, d0, h), m, UP, 1, [d0, s0, d1, s0, d1, s1, d0, s1]);
    if (!sides) return;
    const q = F(s0);
    face(g, at(s0, d0, -0.005), at(s0, d1, -0.005), B, A, shade(m, 0.7), [Math.sin(q.heading), 0.3, Math.cos(q.heading)], 0.7);
  };

  for (const r of decks.stretches) {
    const s0 = r.i0 * STEP + 1, s1 = r.i1 * STEP - 1, st = r.st, circuit = st.kind === KIND.circuit;
    const th = pi.styles[F((s0 + s1) / 2).index]!.theme;
    const kerbA = mat(th.kerb[0], { pat: P.paint, rough: 0.6 }), kerbB = mat(th.kerb[1], { pat: P.paint, rough: 0.6 });
    const U = RELIEF.kerbW, M = st.margin, KH = RELIEF.kerbH;

    for (const k of [0, 1] as const) {
      const sg = k ? -1 : 1, tag = k + 1;
      const edge = (s: number, e: number, h = 0) => at(s, sg * (F(s).halfWidth - e), h);
      const station = (s: number, drop = 0) => { const q = F(s); return { o: at(s, sg * q.halfWidth, -drop), out: Ctx.outDir(q, sg), v: s }; };
      const open = (s: number) => {
        const w = rowAt(s), q = F(s);
        return w.r === r && w.w > 0.6 && w.side[k] > 0.95 && !w.built[k] && !w.taken[k] && (k ? q.wallR && !q.rideR : q.wallL && !q.rideL)
          && !blocked(s, sg * (q.halfWidth - M / 2)) && !r.joints.some((j) => st.joint === JOINT.finger && Math.abs(j - s) < 0.8);
      };

      // Split the usable edge into runs.
      const runs: [number, number][] = [];
      let a = -1;
      for (let s = s0; s <= s1 + 1; s += 1) {
        const ok = s <= s1 && open(s);
        if (a >= 0 && !ok) { runs.push([a, s - 1]); a = -1; }
        if (ok && a < 0) a = s;
      }
      for (const [ra, rb] of runs) {
        if (rb - ra < 4) continue;
        // Runs ramp down into the road at both ends.
        const sink = (s: number, h: number) => h * (1 - clamp(Math.min(s - ra, rb - s) / 2, 0, 1));
        for (let x0 = ra; x0 < rb; x0 += LOD_CELL / 4) {
          const x1 = Math.min(rb, x0 + LOD_CELL / 4), L = x1 - x0, mid = (x0 + x1) / 2;
          const line = (step: number, h: number) => { const n = Math.max(1, Math.ceil(L / step)); return Array.from({ length: n + 1 }, (_, i) => { const s = x0 + (L * i) / n; return station(s, sink(s, h)); }); };
          if (st.drain === DRAIN.kerb) queue(mid, tag, (g) => {
            // Flush striped kerb stones.
            const prof: Prof = [[-U, -0.01], [-U + 0.06, KH], [0.05, KH]], n = Math.max(1, Math.round(L)), R = rng(Math.floor(x0) * 7 + k);
            for (let i = 0; i < n; i++) {
              const x = x0 + (L * i) / n + 0.01, y = x0 + (L * (i + 1)) / n - 0.01, base = g.count;
              const m = shade(Math.floor((x + y) / 2) % 2 ? black : white, 0.9 + R() * 0.15);
              extrude(g, [station(x, sink(x, KH + 0.01)), station(y, sink(y, KH + 0.01))], prof, m, { ao: [0.6, 1, 0.8] });
              for (let v = base; v < g.count; v++) g.uv.a[v * 2 + 1] = g.uv.a[v * 2 + 1]! + 1.4;
            }
          });
          else if (st.drain === DRAIN.grate && high) queue(mid, tag, (g) => {
            // Continuous grate tight against the parapet.
            const path = line(2, 0.03);
            extrude(g, path, [[-M, -0.005], [-M + 0.03, 0.018], [-M + 0.07, 0.018]], steel);
            extrude(g, path, [[-0.07, 0.018], [-0.03, 0.018], [0.02, 0.018]], steel);
            extrude(g, path, [[-M + 0.07, 0.006], [-0.07, 0.006]], gap);
            for (let s = Math.ceil(x0 / 0.12) * 0.12; s < x1 - 0.05; s += 0.12) {
              if (sink(s, 1) > 0.5) continue;
              face(g, edge(s, M - 0.07, 0.016), edge(s, 0.07, 0.016), edge(s + 0.05, 0.07, 0.016), edge(s + 0.05, M - 0.07, 0.016), iron);
            }
          });
          else if (st.drain === DRAIN.channel && circuit && high) queue(mid, tag, (g) => {
            const path = line(3, 0.03);
            extrude(g, path, [[-0.33, -0.005], [-0.28, 0.016], [-0.27, 0]], steel, { ao: [0.9, 1, 0.4] });
            extrude(g, path, [[-0.13, 0], [-0.12, 0.016], [-0.07, -0.005]], steel, { ao: [0.4, 1, 0.9] });
          });
        }
        // A framed gully grate now and then in the channel.
        if (st.drain !== DRAIN.grate && !circuit) {
          const G = RELIEF.grateEvery, off = k ? 0 : G / 2;
          for (let s = Math.ceil((ra + 2 - off) / G) * G + off; s < rb - 2; s += G) queue(s, tag, (g) => {
            const lo = st.drain === DRAIN.kerb ? U + 0.04 : 0.04, c = sg * (F(s).halfWidth - (lo + M) / 2), hw = (M - lo) / 2 - 0.05, hl = RELIEF.grateLen / 2;
            slab(g, s - hl - 0.05, s + hl + 0.05, c - hw - 0.04, c + hw + 0.04, 0.012, steel, false);
            slab(g, s - hl, s + hl, c - hw, c + hw, 0.016, gap, false);
            const n = high ? 12 : 8;
            for (let i = 0; i < n; i++) { const x = s - hl + ((i + 0.3) * 2 * hl) / n; slab(g, x, x + (high ? 0.045 : 0.06), c - hw, c + hw, 0.024, iron); }
          });
        }
      }

      // Raised blocks on chicanes; other kerbs are painted flush.
      for (let s = Math.ceil(s0 / 2) * 2; s + 2 <= s1; s += 2) {
        const kw = (x: number) => lerpRow(x, (w) => w.kerb[k]);
        if (rowAt(s).r !== r || rowAt(s + 2).r !== r || !rowAt(s + 1).block[k] || Math.max(kw(s), kw(s + 2)) < 0.3) continue;
        const m = (s / 2) % 2 ? kerbA : kerbB;
        const ring = (x: number): V3[] => {
          const w = Math.max(0.05, kw(x)), e1 = lerpRow(x, (q) => q.inset[k]), h = 0.06 * w;
          return [edge(x, e1, -0.005), edge(x, e1 - w * 0.4, h * 0.6), edge(x, e1 - w * 0.75, h), edge(x, e1 - w, h * 0.8), edge(x, e1 - w - 0.05, -0.005)];
        };
        const strip = (g: Geo) => {
          const A = ring(s), B = ring(s + 2);
          for (let i = 0; i < 4; i++) face(g, A[i]!, B[i]!, B[i + 1]!, A[i + 1]!, m, UP, i === 3 ? 0.6 : 1, [s, i * 0.3, s + 2, i * 0.3, s + 2, i * 0.3 + 0.3, s, i * 0.3 + 0.3]);
        };
        const cell = cellAt(s + 1);
        cell.far.ext = [0, 0, 0, tagOf(Math.round(s / STEP), tag)];
        strip(cell.far);
        cell.far.ext = [0, 0, 0, 0];
        queue(s + 1, tag, strip);
      }
    }

    // Reflective studs in the gaps between lane dashes.
    if (r.lanes > 1) for (let s = Math.ceil(s0 / RELIEF.dashEvery) * RELIEF.dashEvery + 6; s < s1; s += RELIEF.dashEvery) {
      const w = rowAt(s);
      if (w.lanes < 1 || r.joints.some((j) => Math.abs(j - s) < 1.5) || Math.abs(w.arrow - s) < 4) continue;
      queue(s, 0, (g) => {
        for (let i = 1; i < r.lanes; i++) {
          const half = laneHalf(r, F(s).halfWidth), d = half - (i * 2 * half) / r.lanes;
          if (w.clear.some(([c, hw]) => Math.abs(d - c) < hw)) continue;
          slab(g, s - 0.07, s + 0.07, d - 0.06, d + 0.06, 0.02, steel);
          const q = F(s);
          face(g, at(s - 0.075, d - 0.045, 0.004), at(s - 0.075, d + 0.045, 0.004), at(s - 0.065, d + 0.04, 0.021), at(s - 0.065, d - 0.04, 0.021), stud, [Math.sin(q.heading), 1, Math.cos(q.heading)]);
        }
      });
    }

    if (st.joint === JOINT.finger) for (const j of r.joints) if (rowAt(j).w > 0.6) joint(j, r);
  }

  /** Flush finger joint: close, tapered teeth over a shallow gap. */
  function joint(s: number, r: Stretch) {
    const q = F(s), half = q.halfWidth - r.st.margin, n = normalOf(q);
    const P3 = (o: number, d: number, h: number) => at(s + o, d, h);
    const band = (g: Geo, o0: number, h0: number, o1: number, h1: number, m: Mat, ao = 1) => {
      for (let i = 0; i < 4; i++) {
        const a = -half + (half * i) / 2, b = a + half / 2;
        face(g, P3(o0, a, h0), P3(o0, b, h0), P3(o1, b, h1), P3(o1, a, h1), m, n, ao, [a, o0, b, o0, b, o1, a, o1]);
      }
    };
    queue(s, 0, (g) => {
      const W = RELIEF.jointHalf, T = 0.012, root = 0.09;
      band(g, -root, 0.006, root, 0.006, gap);
      for (const e of [-1, 1]) {
        band(g, e * (W + 0.08), -0.004, e * W, T, galv, 0.95);
        band(g, e * W, T, e * root, T, galv);
      }
      const count = Math.floor((2 * half) / (high ? 0.1 : 0.14)), pitch = (2 * half) / count;
      for (let i = 0; i < count; i++) {
        const c = -half + (i + 0.5) * pitch;
        for (const e of [-1, 1]) {
          const x = c + (e * pitch) / 4, b = pitch * 0.3, t = pitch * 0.14, o0 = e * root, o1 = -e * (root - 0.018);
          face(g, P3(o0, x - b, T), P3(o0, x + b, T), P3(o1, x + t, T), P3(o1, x - t, T), galv, n, 1, [x - b, o0, x + b, o0, x + t, o1, x - t, o1]);
        }
        if (high && i % 5 === 0) for (const e of [-1, 1]) {
          const o = (e * (W + root)) / 2, z = 0.018;
          face(g, P3(o - z, c - z, T + 0.002), P3(o - z, c + z, T + 0.002), P3(o + z, c + z, T + 0.002), P3(o + z, c - z, T + 0.002), gap, n);
        }
      }
    });
    ctx.count('decks:joints');
  }
}
