import { bbox, hash, rectsOverlap, lerp } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { triangulate, type MeshBuilder } from '../kit/mesh';
import type { Flat2 } from '../kit/types';
import { cityShore, rail, replacesWall } from './city-shore';
import { Track, type Chunks } from './hero-kit';
import { heroOn } from './hero-plan';
import { heroShore } from './hero-shore';
import { insetShape, isInset, isRubble, lowY, segKind, type Edge3, type Layout, type Pier, type Run, type St } from './layout';
import { edgePieces, gangwayOf, longAxis, longPier, outward, pierShown } from './pier-plan';
import { poolCode, poolFrom, poolPieces, poolsOf, type Pool } from './pools';
import { pavingId, precinct } from './precincts';
import { RAILS, railLine } from './rails';
import { CHANNEL, F_LIFT, F_LIFT2, F_LIFT4, F_SHORE, F_UP, F_WET, face, M, mat, post, sty } from './surf';
import type { TileGround } from './terrain';
import { addRing, decompose, type Edge } from './clip';
import { noise } from './zones';

/** Profile point: [offset inland (m), y, material of the face that follows, ao]. */
type PP = [number, number, number, number];

const PAVE = { timber: M.timber, granite: M.granite, brick: M.brick, sett: M.sett, concrete: M.concrete };
const WALL_OF: Partial<Record<Edge3, number>> = { promenade: M.wall, quay: M.ashlar, wall: M.wall, canal: M.wall, pool: M.stone, steps: M.wall, lowwalk: M.ashlar, bank: M.earth, revetment: M.rock };

export const COPING = 0.5;

/** Cross-section from the water toward land. */
function profile(o: St, kind: Edge3, lod: number, out: PP[]) {
  out.length = 0;
  const T = o.top, W = o.wy, B = W - 1.2, wet = F_WET | F_UP;
  const wall = isRubble(o) ? M.ashlar + sty(o.paveMat === 'brick' ? 2 : 1) + wet : (o.front === 'clifford' || o.front === 'merlion' || o.front === 'esplanade' ? M.ashlar : WALL_OF[kind] ?? M.wall) + wet;
  switch (kind) {
    case 'steps': case 'lowwalk': {
      const y0 = lowY(o, kind), d = o.d, sh = insetShape(o, kind), n = lod === 0 ? sh.n : Math.min(sh.n, 2), run = d - sh.floor;
      const deck = o.front === 'bayfront';
      const floor = deck ? M.timber + sty(1) : kind === 'steps' ? M.stone : o.paveMat === 'brick' ? M.brick : M.sett;
      const riser = (kind === 'steps' ? M.stone : M.ashlar) + F_UP, tread = deck && kind === 'steps' ? M.timber + sty(1) : M.stone;
      out.push([0, B, wall, 0.8], [0, y0, M.stone, 0.95]);
      if (kind === 'lowwalk') out.push([0.35, y0, floor, 0.95]);
      for (let i = 0; i < n; i++) {
        const a = sh.floor + (run * i) / n, ya = lerp(y0, T, i / n), yb = lerp(y0, T, (i + 1) / n);
        out.push([a, ya, riser, 0.62]);
        out.push([a + 0.01, yb, i === n - 1 ? M.stone + F_LIFT2 : tread, 1]);
      }
      out.push([d + 0.4, T + 0.012, 0, 1]);
      return out;
    }
    case 'bank': {
      const d = o.d;
      if (lod === 2) { out.push([-d, B, M.earth + F_WET, 0.9], [0, T, M.earth + F_LIFT, 1], [0.5, T + 0.005, 0, 1]); return out; }
      const n = noise(o.x / 22, o.z / 22);
      out.push([-d - Math.min(0.8, 0.2 + d), W - 0.8, M.rock + F_WET, 0.85]);
      out.push([-d * 0.96, W + 0.08, M.rock + F_WET, 0.95]);
      out.push([-d * (0.8 + n * 0.08), lerp(W, T, 0.1 + n * 0.05), M.earth, 0.95]);
      if (lod === 0) out.push([-d * 0.45, lerp(W, T, 0.55), M.earth, 1], [-d * 0.18, lerp(W, T, 0.9), M.earth, 1]);
      else out.push([-d * 0.35, lerp(W, T, 0.7), M.earth, 1]);
      out.push([0, T, M.terrain + F_LIFT, 1], [0.6, T + 0.004, 0, 1]);
      return out;
    }
    case 'revetment': {
      const d = o.d;
      out.push([-d - Math.min(1, 0.3 + d), B, M.rock + F_WET, 0.85], [-d, W + 0.2, M.rock + F_WET, 0.95], [0, T, M.concrete + F_LIFT, 1], [0.8, T + 0.01, 0, 1]);
      return out;
    }
    default: {
      const cop = kind === 'canal' || kind === 'wall' ? M.concrete : o.front === 'olympic' ? M.dressed + sty(1) : o.front ? M.dressed : M.stone;
      if (lod === 0) {
        // overhanging coping with a chamfer
        const ch = kind === 'canal' || kind === 'wall' ? 0.2 : 0.32;
        out.push([0.06, B, wall, 0.9], [0.06, T - ch, cop, 0.45], [-0.04, T - ch, cop + F_UP, 0.95], [-0.04, T - 0.05, cop + F_UP, 1], [0.01, T + 0.015, cop + F_LIFT2, 1], [COPING, T + 0.015, 0, 1]);
      } else out.push([0, B, wall, 1], [0, T, cop + F_LIFT2, 1], [COPING, T + 0.012, 0, 1]);
      return out;
    }
  }
}

const blocked = (ctx: TileCtx, kind: 'cut' | 'props' | 'furniture' | 'edges', x: number, y: number, z: number, r = 0) => !ctx.clear.empty && ctx.clear.blocked(kind, x, z, r, y - 1, y + 1.2);

export function buildShore(ctx: TileCtx, L: Layout, G: TileGround, C: Chunks | null = null) {
  const m = ctx.mesh(CHANNEL), lod = ctx.lod, hero = lod < 2 && heroOn(ctx.city);
  // group owned segments per run, in order
  const byRun = new Map<Run, number[]>();
  for (const { r, i } of L.segsIn(ctx.rect)) {
    const a = r.st[i], b = r.st[i + 1], x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    if (!ctx.owns(x, z) || (hero && !r.own && heroShore(a, b))) continue;
    let l = byRun.get(r); if (!l) byRun.set(r, (l = []));
    l.push(i);
  }
  const pa: PP[] = [], pb: PP[] = [];
  const P = (o: St, p: PP | number[], y = p[1]) => [o.x + o.nx * p[0], y, o.z + o.nz * p[0]];
  const pools = lod === 0 ? poolsOf(ctx.city, L) : null;
  const cutNear = !ctx.clear.empty && ctx.clear.zonesIn(ctx.rect, 'cut').length > 0;

  for (const [run, ids] of byRun) {
    ids.sort((a, b) => a - b);
    const st = run.st, near = pools?.get(run) ?? [];
    for (let q = 0; q < ids.length; q++) {
      const i0 = ids[q];
      let i1 = i0 + 1;
      const a = st[i0];
      let kind = segKind(a, st[i1]);
      if (lod === 2 && isInset(kind)) kind = a.paveMat === 'granite' || a.paveMat === 'timber' ? 'promenade' : 'quay';
      // merge nearly straight spans at distance
      if (lod > 0) {
        const maxLen = lod === 1 ? 24 : 60, tol = lod === 1 ? 0.04 : 0.12;
        while (q + 1 < ids.length && ids[q + 1] === i1) {
          const b = st[i1], c = st[i1 + 1];
          let k2 = segKind(b, c); if (lod === 2 && isInset(k2)) k2 = b.paveMat === 'granite' || b.paveMat === 'timber' ? 'promenade' : 'quay';
          if (k2 !== kind || c.s - a.s > maxLen || isInset(kind)) break;
          if (lod === 1 && (Math.abs(b.pave - c.pave) > 1.5 || b.rail !== c.rail || c.pr !== a.pr)) break;
          const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z;
          const cr = Math.abs(ux * vz - uz * vx) / ((Math.hypot(ux, uz) * Math.hypot(vx, vz)) || 1);
          if (cr > tol) break;
          i1++; q++;
        }
      }
      const b = st[i1];
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if (cutNear && blocked(ctx, 'cut', mx, a.top, mz)) continue;

      const modelled = !!C && cityShore(ctx, run, i0);
      profile(a, kind, lod, pa); profile(b, kind, lod, pb);
      const glow = a.lit ? 0.25 : 0;
      const nl = Math.hypot(a.nx, a.nz) || 1, ox = -a.nx / nl, oz = -a.nz / nl;
      for (let k = 0; k + 1 < pa.length; k++) {
        if (modelled && replacesWall(kind)) break;
        const id = pa[k][2], up = id & F_UP, doff = pa[k + 1][0] - pa[k][0] + pb[k + 1][0] - pb[k][0], dy = pa[k + 1][1] - pa[k][1] + pb[k + 1][1] - pb[k][1];
        if (Math.abs(doff) + Math.abs(dy) < 1e-4) continue;
        // outward normal in (offset, y) = (-dy, doff)
        let so: number, sy: number;
        if (Math.abs(doff) < 1e-4) { so = -Math.sign(dy); sy = 0; } else { so = -dy; sy = doff; }
        const tint = id % 32 === M.wall && kind === 'promenade' ? PROM_WALL : 1;
        const base = id % 32;
        const lit = a.lit && !!a.front && isInset(kind) && !up && pa[k][1] > a.wy + 0.5 && base === M.timber;
        mat(m, lit ? id + F_SHORE : id, tint, pa[k][3], lit ? 2 : isInset(kind) && pa[k][1] > a.wy + 0.5 ? glow * 0.8 : up ? glow * (a.front ? 0.4 : 0.2) : glow * 0.4);
        let uv: number[];
        if (run.own && (id & F_WET) !== 0) m.sid -= F_WET;
        if (base === M.earth || base === M.terrain || (base === M.concrete && !up)) uv = [a.x + a.nx * pa[k][0], a.z + a.nz * pa[k][0], b.x + b.nx * pb[k][0], b.z + b.nz * pb[k][0], b.x + b.nx * pb[k + 1][0], b.z + b.nz * pb[k + 1][0], a.x + a.nx * pa[k + 1][0], a.z + a.nz * pa[k + 1][0]];
        else if (up || Math.abs(dy) > Math.abs(doff)) uv = [a.s, pa[k][1], b.s, pb[k][1], b.s, pb[k + 1][1], a.s, pa[k + 1][1]];
        else if (lit) uv = [a.s, pa[k][0], b.s, pb[k][0], b.s, pb[k + 1][0], a.s, pa[k + 1][0]];
        else if (base === M.steps) uv = [pa[k][0], a.s, pb[k][0], b.s, pb[k + 1][0], b.s, pa[k + 1][0], a.s];
        else uv = [a.s, pa[k][0], b.s, pb[k][0], b.s, pb[k + 1][0], a.s, pa[k + 1][0]];
        if (base === M.rock && !up) { uv = [a.s, pa[k][0] + pa[k][1] * 0.7, b.s, pb[k][0] + pb[k][1] * 0.7, b.s, pb[k + 1][0] + pb[k + 1][1] * 0.7, a.s, pa[k + 1][0] + pa[k + 1][1] * 0.7]; }
        const A = P(a, pa[k]), Bq = P(b, pb[k]), C = P(b, pb[k + 1]), Dd = P(a, pa[k + 1]);
        if (base === M.earth) smoothBank(m, a, b, pa, pb, k, uv);
        else if (lod === 0 && pa[k][3] !== pa[k + 1][3]) faceAO(m, A, Bq, C, Dd, -ox * so, sy, -oz * so, uv, pa[k][3], pa[k + 1][3]);
        else face(m, A, Bq, C, Dd, -ox * so, sy, -oz * so, uv);
      }

      // square end walls where an inset reach stops
      if (isInset(kind)) {
        const before = i0 > 0 ? segKind(st[i0 - 1], a) : null, after = i1 + 1 < st.length ? segKind(b, st[i1 + 1]) : null;
        const L1 = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / L1, tz = (b.z - a.z) / L1;
        if (before !== kind) endWall(ctx, m, a, kind, tx, tz, glow);
        if (after !== kind) endWall(ctx, m, b, kind, -tx, -tz, glow);
        if (lod === 0 && a.front && !modelled) {
          // light line tucked under the top nosing
          const { floor, n } = insetShape(a, kind), o = floor + ((a.d - floor) * (n - 1)) / n - 0.01;
          mat(m, M.led + F_UP, 1, 1, 1.8);
          face(m, P(a, [o, a.top - 0.12]), P(b, [o, b.top - 0.12]), P(b, [o, b.top - 0.08]), P(a, [o, a.top - 0.08]), ox, 0, oz);
        }
      }

      // promenade paving
      if (lod < 2 && (a.pave > 0.7 || b.pave > 0.7)) {
        const ia = isInset(kind) ? a.d + 0.4 : COPING, ib = isInset(kind) ? b.d + 0.4 : COPING;
        // square steps in width: each segment keeps the narrower end
        const w = Math.min(a.pave, b.pave) || Math.max(a.pave, b.pave);
        const wa = Math.max(ia, w), wb = Math.max(ib, w);
        if (wa - ia + (wb - ib) > 0.1 && !(kind === 'bank' || kind === 'revetment')) {
          const flat = G.level !== null;
          const ya = (flat ? a.top : G.y(a.x + a.nx * wa, a.z + a.nz * wa)) + 0.01, yb = (flat ? b.top : G.y(b.x + b.nx * wb, b.z + b.nz * wb)) + 0.01;
          const A = P(a, [ia, a.top + 0.01]), Bq = P(b, [ib, b.top + 0.01]), C = P(b, [wb, yb]), Dd = P(a, [wa, ya]);
          const ring = cutNear ? [A[0], A[2], Bq[0], Bq[2], C[0], C[2], Dd[0], Dd[2]] : null;
          const bb = ring && bbox(ring);
          const lit = a.lit && (a.front !== '' || a.pr > 0);
          const shoreStyle = a.paveMat === 'brick' ? 64 + pavingId('boatquay') : a.pr ? a.pr : a.front === 'outer' ? 0 : 64 + pavingId('riverside');
          const id = (lit ? (a.paveMat === 'timber' ? M.timber : M.paving + sty(shoreStyle)) + F_SHORE : PAVE[a.paveMat]) + F_LIFT2;
          const strength = lit ? (lod ? 1 : 0) : a.lit ? 0.12 : 0;
          const v0 = lit ? 0 : ia, v1 = lit ? 0 : ib;
          mat(m, id, 1, 1, strength);
          if (ring && bb && G.holes.some((h) => h.kind !== 'inset' && rectsOverlap(h.bb, bb))) {
            const ed: Edge[] = [];
            addRing(ed, ring);
            for (const h of G.holes) if (h.kind !== 'inset') addRing(ed, h.ring, 1, 1);
            const L1 = Math.hypot(b.x - a.x, b.z - a.z) || 1;
            G.fill(m, decompose(ed, bb), (x, z, o) => { o[0] = a.s + ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / L1; o[1] = -(x - a.x) * ox - (z - a.z) * oz - (ia - v0); }, false, 0.01);
          } else if (lit && lod === 0) {
            const mix = (p: number[], q: number[], t: number) => (t === 0 ? p : t === 1 ? q : [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)]);
            poolPieces(near, a.s, b.s, (t0, t1, p) => {
              const u0 = lerp(a.s, b.s, t0), u1 = lerp(a.s, b.s, t1);
              m.glow = p && !p.own && blocked(ctx, 'props', p.x, p.y, p.z, 0.2) ? 0 : poolCode(p, 3);
              face(m, mix(A, Bq, t0), mix(A, Bq, t1), mix(Dd, C, t1), mix(Dd, C, t0), 0, 1, 0, [u0, 0, u1, 0, u1, lerp(wa - ia, wb - ib, t1), u0, lerp(wa - ia, wb - ib, t0)]);
            });
          } else face(m, A, Bq, C, Dd, 0, 1, 0, a.paveMat === 'concrete' && !lit ? [A[0], A[2], Bq[0], Bq[2], C[0], C[2], Dd[0], Dd[2]] : [a.s, v0, b.s, v1, b.s, v1 + wb - ib, a.s, v0 + wa - ia]);
          if (lod === 0 && a.front && wa - ia > 3) {
            // slotted drain behind the coping and a border course where the band meets lawn or stone
            const strip = (o0: number, o1: number, sid: number, tint = 1) => {
              mat(m, sid + F_LIFT + F_LIFT2, tint, 1, glow * 0.6);
              face(m, P(a, [o0, a.top + 0.014]), P(b, [o0, b.top + 0.014]), P(b, [o1, b.top + 0.014]), P(a, [o1, a.top + 0.014]), 0, 1, 0, [0, a.s, 0, b.s, o1 - o0, b.s, o1 - o0, a.s]);
            };
            if (flat && ctx.quality !== 'low') strip(ia + 0.05, ia + 0.25, M.grate);
            if (flat && (!a.pr || precinct(a.pr).ground !== 'paved' || a.paveMat === 'timber')) {
              mat(m, M.dressed + sty(1) + F_LIFT4, 1.4, 1, glow * 0.6);
              face(m, P(a, [wa - 0.35, a.top + 0.016]), P(b, [wb - 0.35, b.top + 0.016]), P(b, [wb, b.top + 0.016]), P(a, [wa, a.top + 0.016]), 0, 1, 0, [a.s, 0, b.s, 0, b.s, 0.35, a.s, 0.35]);
            }
          }
        }
      }

      if (modelled) continue;
      if (lod < 2 && railed(st, i0)) railing(ctx, m, a, b, kind, lod, !railed(st, i1), near);
      if (lod === 0 && !isInset(kind) && a.d === 0 && kind !== 'bank' && kind !== 'revetment' && kind !== 'pool') wallDetails(ctx, m, a, b, kind);
      if (lod === 0 && (kind === 'revetment' || kind === 'bank') && a.d > 1) rocks(ctx, m, a, b, kind, i0);
    }
  }
}
const PROM_WALL = [0.92, 0.92, 0.95] as const;
/** Bank face with normals averaged across profile points. */
function smoothBank(m: MeshBuilder, a: St, b: St, pa: PP[], pb: PP[], k: number, uv: number[]) {
  const base = m.vertexCount;
  const V = (o: St, p: PP[], i: number, q: number) => {
    const i0 = Math.max(0, i - 1), i1 = Math.min(p.length - 1, i + 1);
    const dO = p[i1][0] - p[i0][0], dY = p[i1][1] - p[i0][1], nl = Math.hypot(o.nx, o.nz) || 1, l = Math.hypot(dO, dY) || 1;
    m.ao = p[i][3];
    m.v(o.x + o.nx * p[i][0], p[i][1], o.z + o.nz * p[i][0], (-o.nx / nl) * (dY / l), dO / l, (-o.nz / nl) * (dY / l), uv[q * 2], uv[q * 2 + 1]);
  };
  V(a, pa, k, 0); V(b, pb, k, 1); V(b, pb, k + 1, 2); V(a, pa, k + 1, 3);
  // forward then inland is counter-clockwise from above
  m.tri(base, base + 1, base + 2); m.tri(base, base + 2, base + 3);
  m.ao = 1;
}

/** Close the end of an inset reach; (tx, tz) points into the reach. */
function endWall(ctx: TileCtx, m: MeshBuilder, o: St, kind: Edge3, tx: number, tz: number, glow: number) {
  const y0 = lowY(o, kind), T = o.top, d = o.d, w = 0.35;
  const Q = (off: number, y: number, back = 0) => [o.x + o.nx * off - tx * back, y, o.z + o.nz * off - tz * back];
  mat(m, M.ashlar + F_UP, 1.1, 0.85, glow);
  face(m, Q(0, y0), Q(d, y0), Q(d, T), Q(0, T), tx, 0, tz, [0, y0, d, y0, d, T, 0, T]);
  // trim along the head of the wall
  mat(m, M.dressed + F_LIFT + F_LIFT2, 1, 1, glow);
  face(m, Q(0, T + 0.016, -0.04), Q(d + 0.4, T + 0.016, -0.04), Q(d + 0.4, T + 0.016, w), Q(0, T + 0.016, w), 0, 1, 0);
  if (ctx.lod === 0 && o.rail !== 'none' && !blocked(ctx, 'furniture', o.x + o.nx * d * 0.5, T, o.z + o.nz * d * 0.5, 0.5)) railLine(ctx.mesh('solid'), RAILS.steel, Q(0.25, T, 0.15), Q(d, T, 0.15), 0, { cheap: true, end: true });
}

function faceAO(m: MeshBuilder, a: number[], b: number[], c: number[], d: number[], hx: number, hy: number, hz: number, uv: number[], a0: number, a1: number) {
  quad4(m, [a, b, c, d], hx, hy, hz, uv, [a0, a0, a1, a1], [m.glow, m.glow, m.glow, m.glow]);
}
function quad4(m: MeshBuilder, p: number[][], hx: number, hy: number, hz: number, uv: number[], ao: number[], gl: number[]) {
  const ex = p[2][0] - p[0][0], ey = p[2][1] - p[0][1], ez = p[2][2] - p[0][2], fx = p[3][0] - p[1][0], fy = p[3][1] - p[1][1], fz = p[3][2] - p[1][2];
  let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
  const f = nx * hx + ny * hy + nz * hz < 0 ? -1 : 1; nx *= f / l; ny *= f / l; nz *= f / l;
  const g0 = m.glow, base = m.vertexCount;
  for (let i = 0; i < 4; i++) { m.ao = ao[i]; m.glow = gl[i]; m.v(p[i][0], p[i][1], p[i][2], nx, ny, nz, uv[i * 2], uv[i * 2 + 1]); }
  if (f > 0) { m.tri(base, base + 1, base + 2); m.tri(base, base + 2, base + 3); } else { m.tri(base, base + 2, base + 1); m.tri(base, base + 3, base + 2); }
  m.ao = 1; m.glow = g0;
}

// ---- railings
function railed(st: St[], i: number) {
  if (i < 0 || i + 1 >= st.length) return false;
  const a = st[i], b = st[i + 1];
  return a.rail !== 'none' && b.rail !== 'none' && (a.kind === b.kind || !isInset(segKind(a, b)));
}
function railing(ctx: TileCtx, g: MeshBuilder, a: St, b: St, kind: Edge3, lod: number, end: boolean, pools: readonly Pool[]) {
  const R = RAILS[a.rail as keyof typeof RAILS];
  const inset = isInset(kind);
  const oa = inset ? 0.2 : R.plinth ? R.plinth[1] / 2 + 0.02 : 0.25;
  const ya = inset ? lowY(a, kind) : a.top, yb = inset ? lowY(b, kind) : b.top;
  const ax = a.x + a.nx * oa, az = a.z + a.nz * oa, bx = b.x + b.nx * oa, bz = b.z + b.nz * oa;
  if (blocked(ctx, 'furniture', (ax + bx) / 2, ya, (az + bz) / 2, 0.5)) return;
  railLine(ctx.mesh('solid'), R, [ax, ya, az], [bx, yb, bz], lod, { cheap: ctx.quality === 'low', end, ground: inset ? undefined : g, s: a.s, glow: a.lit ? 0.4 : 0 });
  if (lod === 0) for (let k = poolFrom(pools, a.s); k < pools.length && pools[k].s < b.s; k++) {
    if (!pools[k].own) continue;
    // downlight under the handrail above each pool
    const t = (pools[k].s - a.s) / (b.s - a.s), x = lerp(ax, bx, t) + a.nx * 0.08, y = lerp(ya, yb, t) + R.h - 0.06, z = lerp(az, bz, t) + a.nz * 0.08;
    const L = Math.hypot(bx - ax, bz - az) || 1, tx = ((bx - ax) / L) * 0.12, tz = ((bz - az) / L) * 0.12;
    mat(g, M.led + F_UP, 1, 1, 4);
    face(g, [x - tx, y - 0.04, z - tz], [x + tx, y - 0.04, z + tz], [x + tx, y, z + tz], [x - tx, y, z - tz], a.nx, -0.3, a.nz);
  }
}

// ---- ladders, mooring rings, outfalls
function wallDetails(ctx: TileCtx, m: MeshBuilder, a: St, b: St, kind: Edge3) {
  if (kind === 'canal' || a.top - a.wy < 1.8 || a.under) return;
  const spacing = 70, k = Math.floor(b.s / spacing);
  if (k === Math.floor(a.s / spacing)) return;
  if (ctx.quality === 'low' && k % 2) return;
  const nl = Math.hypot(a.nx, a.nz), ox = -a.nx / nl, oz = -a.nz / nl, tx = -oz, tz = ox;
  const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
  const off = (s: number, y: number, d: number) => [x + tx * s + ox * d, y, z + tz * s + oz * d];
  if (hash(k, 7) < 0.6) {
    // recessed access ladder
    const s = ctx.mesh('solid'); s.use('steelDark', 0xc0b8a0, 0.8);
    for (const u of [-0.25, 0.25]) bar3(s, off(u, a.wy - 0.5, 0.08), off(u, a.top - 0.4, 0.08), tx, tz, ox, oz, 0.025);
    for (let y = a.wy + 0.2; y < a.top - 0.5; y += 0.32) face(s, off(-0.25, y, 0.1), off(0.25, y, 0.1), off(0.25, y + 0.04, 0.1), off(-0.25, y + 0.04, 0.1), ox, 0, oz);
  } else {
    // storm outfall
    mat(m, M.concrete + F_WET + F_UP, 0.12, 0.6);
    face(m, off(-0.6, a.wy + 0.1, 0.0), off(0.6, a.wy + 0.1, 0.0), off(0.6, a.wy + 1.0, 0), off(-0.6, a.wy + 1.0, 0), ox, 0, oz);
    mat(m, M.concrete + F_WET + F_UP, 0.8, 0.9);
    face(m, off(-0.8, a.wy + 1.0, 0.05), off(0.8, a.wy + 1.0, 0.05), off(0.8, a.wy + 1.25, 0.05), off(-0.8, a.wy + 1.25, 0.05), ox, 0, oz);
  }
}
function bar3(m: MeshBuilder, a: number[], b: number[], tx: number, tz: number, ox: number, oz: number, r: number) {
  face(m, [a[0] - tx * r, a[1], a[2] - tz * r], [a[0] + tx * r, a[1], a[2] + tz * r], [b[0] + tx * r, b[1], b[2] + tz * r], [b[0] - tx * r, b[1], b[2] - tz * r], ox, 0, oz);
  face(m, a, [a[0] - ox * 0.12, a[1], a[2] - oz * 0.12], [b[0] - ox * 0.12, b[1], b[2] - oz * 0.12], b, tx, 0, tz);
}

// ---- armour stones
const ICO = [[0, 1, 0], [1, 0.3, 0.2], [0.3, 0.25, 1], [-0.9, 0.35, 0.5], [-0.7, 0.3, -0.8], [0.5, 0.2, -0.9]];
export function stone(m: MeshBuilder, x: number, y: number, z: number, r: number, seed: number) {
  const ang = hash(seed, 1) * 6.283, c = Math.cos(ang), s = Math.sin(ang);
  const t = 0.7 + hash(seed, 2) * 0.5;
  mat(m, M.rock + F_WET, [t, t * 0.98, t * 0.95]);
  const P = ICO.map((p, i) => {
    const j = 0.75 + hash(seed, 10 + i) * 0.5, px = p[0] * r * j, pz = p[2] * r * j;
    return [x + px * c - pz * s, y + p[1] * r * (0.6 + 0.4 * j) * 0.8, z + px * s + pz * c];
  });
  const Q = P.map((p, i) => [x + (p[0] - x) * (i ? 1.15 : 1), y - r * 0.7, z + (p[2] - z) * (i ? 1.15 : 1)]);
  for (let i = 1; i <= 5; i++) {
    const k = i === 5 ? 1 : i + 1;
    triF(m, P[0], P[i], P[k]);
    face(m, Q[i], Q[k], P[k], P[i], P[i][0] - x, 0, P[i][2] - z, [P[i][0] + P[i][2], Q[i][1], P[k][0] + P[k][2], Q[k][1], P[k][0] + P[k][2], P[k][1], P[i][0] + P[i][2], P[i][1]]);
  }
}
function triF(m: MeshBuilder, a: number[], b: number[], c: number[]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  if (ny < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, a[0], a[2]);
  m.v(b[0], b[1], b[2], nx, ny, nz, b[0], b[2]); m.v(c[0], c[1], c[2], nx, ny, nz, c[0], c[2]);
  m.tri(i, i + 1, i + 2);
}
function rocks(ctx: TileCtx, m: MeshBuilder, a: St, b: St, kind: Edge3, i: number) {
  const L = b.s - a.s, seed = Math.round(a.x * 3 + a.z * 7) + i;
  const dens = (ctx.quality === 'low' ? 0.4 : ctx.quality === 'medium' ? 0.8 : 1.1) * (kind === 'revetment' ? 0.8 : 0.18);
  if (kind === 'bank' && noise(a.x / 25, a.z / 25) < 0.45) return;
  const n = Math.floor(L * dens + hash(seed, 3));
  for (let k = 0; k < n; k++) {
    const t = hash(seed, 20 + k), u = 0.25 + hash(seed, 60 + k) * 0.75;
    const x0 = lerp(a.x, b.x, t), z0 = lerp(a.z, b.z, t), nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), d = lerp(a.d, b.d, t);
    if (kind === 'bank') {
      const o = 0.84 + u * 0.14, y = a.wy + (1 - o) * 3 + 0.02;
      stone(m, x0 - nx * d * o, y, z0 - nz * d * o, 0.25 + hash(seed, 90 + k) * 0.3, seed + k * 31);
    } else {
      const y = lerp(lerp(a.top, b.top, t), a.wy + 0.2, u);
      stone(m, x0 - nx * d * u, y - 0.1, z0 - nz * d * u, 0.4 + hash(seed, 90 + k) * 0.4, seed + k * 31);
    }
  }
}

// ---- piers
export function buildPiers(ctx: TileCtx, L: Layout, C: Chunks | null = null) {
  for (const p of L.piers) {
    const cx = (p.bb.minX + p.bb.maxX) / 2, cz = (p.bb.minZ + p.bb.maxZ) / 2;
    if (!ctx.owns(cx, cz) || !pierShown(p, ctx.clear)) continue;
    pier(ctx, L, p, C);
  }
}
export function cap(m: MeshBuilder, ring: Flat2, holes: Flat2[], y: number, down = false) {
  const [dx, dz] = longAxis(ring);
  const { pts, tris } = triangulate({ ring, holes });
  const base = m.vertexCount;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], z = pts[i + 1];
    m.v(x, y, z, 0, down ? -1 : 1, 0, x * dx + z * dz, -x * dz + z * dx);
  }
  for (let i = 0; i < tris.length; i += 3) down ? m.tri(base + tris[i], base + tris[i + 2], base + tris[i + 1]) : m.tri(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
}
function pier(ctx: TileCtx, L: Layout, p: Pier, K: Chunks | null) {
  const m = ctx.mesh(CHANNEL), lod = ctx.lod, r = p.ring, n = r.length;
  const sgn = outward(r);
  if (p.kind === 'rocks') {
    mat(m, M.rock + F_WET, 0.9); cap(m, r, [], p.deck);
  } else {
    const top = p.kind === 'timber' || p.floating ? M.timber : M.planks;
    mat(m, top, p.floating ? [0.8, 0.85, 0.9] : 1, 1, p.f.x > -100 && p.f.x < 1100 && p.f.z < 400 && p.f.z > -800 ? 0.4 : 0);
    cap(m, r, [], p.deck);
  }
  const th = p.kind === 'wharf' ? 1.2 : p.kind === 'rocks' ? p.deck - p.wy + 1 : 0.45, y0 = p.deck - th;
  let u = 0, pileAcc = 0;
  const long = longPier(p);
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len, ox = -dz * sgn, oz = dx * sgn;
    const A = [ax, y0, az], Bq = [bx, y0, bz], C = [bx, p.deck, bz], D = [ax, p.deck, az];
    const uv = [u, y0, u + len, y0, u + len, p.deck, u, p.deck];
    if (p.kind === 'rocks') {
      const e = 5; face(m, [ax + ox * e, y0, az + oz * e], [bx + ox * e, y0, bz + oz * e], C, D, ox, 0.5, oz, [u, 0, u + len, 0, u + len, 6, u, 6]);
      u += len; continue;
    }
    mat(m, (p.floating ? M.concrete : M.wall) + F_UP + F_WET, p.floating ? 0.45 : 1, 0.95);
    face(m, A, Bq, C, D, ox, 0, oz, uv);
    u += len;
    if (lod === 2) continue;
    // piles and rails in pieces so the landward end stays open
    for (const { x0, z0, x1, z1, xm, zm, len: pl, railed } of edgePieces(L, ctx.clear, p, i, ox, oz, lod > 0 || long)) {
      pileAcc += pl;
      if (!p.floating && pileAcc > (p.kind === 'wharf' || long || lod > 0 ? 14 : 7)) {
        pileAcc = 0;
        if (!L.land(x0, z0)) {
          mat(m, M.wall + F_UP + F_WET, 0.85, 0.8);
          const w = p.kind === 'wharf' ? 0.9 : 0.4;
          post(m, x0 - ox * 0.6 + dx * 0.3, p.wy - 1, z0 - oz * 0.6 + dz * 0.3, dx, dz, w, w, y0 - p.wy + 1);
        }
      }
      if (!railed) continue;
      if (K && !long) {
        const T = new Track([x0 - ox * 0.15, z0 - oz * 0.15, x1 - ox * 0.15, z1 - oz * 0.15]);
        K.add(xm, zm, (g, cheap) => rail(g, T, 0, T.len, p.deck, 'pipe', cheap, false, false, 0));
        continue;
      }
      const R = p.kind === 'timber' ? { ...RAILS.iron, bars: [0.5] } : RAILS.steel;
      railLine(ctx.mesh('solid'), R, [x0 - ox * 0.12, p.deck, z0 - oz * 0.12], [x1 - ox * 0.12, p.deck, z1 - oz * 0.12], long ? 1 : lod, { cheap: true });
    }
  }
  const G = lod < 2 ? gangwayOf(L, p) : null;
  if (G) {
    // gangway up to the nearest shore
    const { bx, bz, tx, tz, hx, hz, y1 } = G;
    mat(m, M.stone, 0.7);
    face(m, [bx - hx, p.deck, bz - hz], [bx + hx, p.deck, bz + hz], [tx + hx, y1 + 0.02, tz + hz], [tx - hx, y1 + 0.02, tz - hz], 0, 1, 0);
    if (lod === 0) for (const sd of [-1, 1]) railLine(ctx.mesh('solid'), RAILS.pipe, [bx + hx * sd, p.deck, bz + hz * sd], [tx + hx * sd, y1, tz + hz * sd], 0, { cheap: true });
  }
  if (lod === 0 && !p.floating && p.kind !== 'rocks') { mat(m, M.concrete, 0.6, 0.5); cap(m, r, [], y0, true); }
}
