import type { City } from '../kit/city';
import { hash } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { chamfer, course, extrude, lathe, masonry, quad, slab, Track, units, type Chunks } from './hero-kit';
import { H, inStretch, setWash, use } from './hero-surf';
import { isInset, segKind, type Layout, type Run, type St } from './layout';
import { poolFrom, poolsOf } from './pools';

/** Whether the hero waterfront replaces the generic edge on this segment. */
export function heroShore(a: St, b: St) {
  const k = segKind(a, b);
  return inStretch((a.x + b.x) / 2, (a.z + b.z) / 2) && !isInset(k) && (k === 'promenade' || k === 'quay' || k === 'wall');
}

const blocked = (ctx: TileCtx, kind: 'cut' | 'props' | 'furniture', x: number, y: number, z: number, r = 0) => !ctx.clear.empty && ctx.clear.blocked(kind, x, z, r, y - 1, y + 1.2);
const railed = (ctx: TileCtx, st: St[], i: number) => {
  if (i < 0 || i + 1 >= st.length) return false;
  const a = st[i], b = st[i + 1];
  return a.rail !== 'none' && b.rail !== 'none' && !blocked(ctx, 'furniture', (a.x + b.x) / 2 + a.nx * 0.3, a.top, (a.z + b.z) / 2 + a.nz * 0.3, 0.5);
};

/** Landing stairs in the river wall at both ends of the pool podium, descending outward: head of the flight and direction of descent along the shore. */
const STAIRS: [number, number, number][] = [[-24.82, -413.35, -1], [-40.81, -390.24, 1]];
const OUTFALLS = [[-25.85, -411.87], [-39.79, -391.72]];
/** Ends of the podium frontage, whose wall carries a stone upstand. */
const FRONTAGE = [[-20.5, -419.6], [-47, -381.3]], UPSTAND = 0.45;
const STEPS = 13, GOING = 0.32, HEAD = 1.4, FOOT = 1.8, FLIGHT = STEPS * GOING;
/** Depth of the recess cut into the wall for a stair, and its own flight. */
const RECESS = 1.2, R_GOING = 0.29, R_FLIGHT = STEPS * R_GOING, R_LEN = R_FLIGHT + 1.4;
export const STAIR_HEAD = HEAD, STAIR_LEN = FLIGHT + FOOT;

interface Stair { run: Run; s: number; dir: number }
const stairSpan = (f: Stair): [number, number] => (f.dir > 0 ? [f.s, f.s + R_LEN] : [f.s - R_LEN, f.s]);
function shoreS(L: Layout, x: number, z: number) {
  let best = 8, hit: { run: Run; s: number } | null = null;
  for (const { r, i } of L.segsIn({ minX: x, minZ: z, maxX: x, maxZ: z }, 8)) {
    const a = r.st[i], b = r.st[i + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2)), d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
    if (d < best) { best = d; hit = { run: r, s: a.s + (b.s - a.s) * t }; }
  }
  return hit;
}
function fittings(city: City, L: Layout) {
  return city.memo('ground.heroFittings', () => ({
    front: FRONTAGE.flatMap(([x, z]) => { const h = shoreS(L, x, z); return h ? [h] : []; }),
    stairs: STAIRS.flatMap(([x, z, dir]): Stair[] => { const h = shoreS(L, x, z); return h ? [{ ...h, dir }] : []; }),
    outfalls: OUTFALLS.flatMap(([x, z]) => { const h = shoreS(L, x, z); return h ? [h] : []; }),
  }));
}

/** Stairs whose wall is built in this configuration. */
function liveStairs(ctx: TileCtx, L: Layout) {
  return fittings(ctx.city, L).stairs.filter((f) => {
    const [u, v] = stairSpan(f), st = f.run.st;
    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1];
      if (b.s < u || a.s > v) continue;
      if (!heroShore(a, b) || blocked(ctx, 'cut', (a.x + b.x) / 2, a.top, (a.z + b.z) / 2)) return false;
    }
    return true;
  });
}
/** Openings the recessed stairs cut in the ground. */
export function stairHoles(ctx: TileCtx, L: Layout): number[][] {
  return liveStairs(ctx, L).map((f) => {
    const [u, v] = stairSpan(f), { T, s0 } = around(f);
    return [[u, -1], [v, -1], [v, RECESS - 0.05], [u, RECESS - 0.05]].flatMap(([s, l]) => { const p = T.pos(s - s0, l, 0); return [p[0], p[2]]; });
  });
}
function around(f: Stair) {
  const st = f.run.st;
  let i0 = 0, i1 = st.length - 1;
  while (i0 < st.length - 2 && st[i0 + 1].s < f.s - 12) i0++;
  while (i1 > 1 && st[i1 - 1].s > f.s + 12) i1--;
  return { T: new Track(st.slice(i0, i1 + 1).flatMap((o) => [o.x, o.z])), s0: st[i0].s };
}

export function buildHeroShore(ctx: TileCtx, L: Layout, C: Chunks) {
  const byRun = new Map<Run, number[]>();
  for (const { r, i } of L.segsIn(ctx.rect)) {
    const a = r.st[i], b = r.st[i + 1];
    if (r.own || !ctx.owns((a.x + b.x) / 2, (a.z + b.z) / 2) || !heroShore(a, b)) continue;
    if (blocked(ctx, 'cut', (a.x + b.x) / 2, a.top, (a.z + b.z) / 2)) continue;
    let l = byRun.get(r); if (!l) byRun.set(r, (l = [])); l.push(i);
  }
  if (!byRun.size) return;
  const pools = poolsOf(ctx.city, L), F = fittings(ctx.city, L), live = liveStairs(ctx, L);
  for (const [run, ids] of byRun) {
    ids.sort((p, q) => p - q);
    const st = run.st, stairs = live.filter((f) => f.run === run);
    const fr = F.front.length === 2 && F.front[0].run === run && F.front[1].run === run ? [Math.min(F.front[0].s, F.front[1].s), Math.max(F.front[0].s, F.front[1].s)] : [0, 0];
    const raised = (i: number) => i >= 0 && i + 1 < st.length && railed(ctx, st, i) && (st[i].s + st[i + 1].s) / 2 > fr[0] && (st[i].s + st[i + 1].s) / 2 < fr[1];
    // chains of consecutive segments sharing a character, at most one chunk long
    for (let q = 0; q < ids.length;) {
      let e = q;
      const i0 = ids[q], rl = railed(ctx, st, i0), up = raised(i0) ? UPSTAND : 0;
      while (e + 1 < ids.length && ids[e + 1] === ids[e] + 1 && railed(ctx, st, ids[e + 1]) === rl && raised(ids[e + 1]) === (up > 0) && st[ids[e + 1]].rail === st[i0].rail && st[ids[e + 1]].under === st[i0].under && st[ids[e + 1] + 1].s - st[i0].s < 28) e++;
      const chain = st.slice(i0, ids[e] + 2), last = ids[e];
      q = e + 1;
      const T = new Track(chain.flatMap((o) => [o.x, o.z]));
      const a = chain[0], z = chain[chain.length - 1], mid = chain[chain.length >> 1], end = !railed(ctx, st, last + 1);
      // openings for the recessed stairs
      const gaps = stairs.map((f) => stairSpan(f).map((s) => s - a.s)).filter((g) => g[1] > 0 && g[0] < T.len).sort((p, r) => p[0] - r[0]);
      const keep: [number, number][] = [];
      { let u = 0; for (const g of gaps) { if (g[0] > u) keep.push([u, g[0]]); u = Math.max(u, g[1]); } if (u < T.len) keep.push([u, T.len]); }
      C.add(mid.x, mid.z, (m, cheap) => {
        for (const [u, v] of keep) {
          setWash(up > 0);
          wallRun(m, T, chain, cheap, u, v, up);
          setWash(false);
          if (!rl || v - u < 0.6) continue;
          const fin = v < T.len || end;
          if (a.rail === 'iron') ironRail(m, T, u, v, a.top + up + 0.03, cheap, fin);
          else steelRail(m, T, u, v, a.top + up + 0.03, cheap, fin, a.rail === 'baluster');
        }
        if (rl && !cheap) {
          const list = pools.get(run) ?? [];
          for (let k = poolFrom(list, a.s); k < list.length && list[k].s < z.s; k++) {
            if (!list[k].own) continue;
            const s = list[k].s - a.s, p = T.pos(s, 0.36, 0), c = T.at(s);
            if (gaps.some((g) => s > g[0] - 0.2 && s < g[1] + 0.2)) continue;
            use(m, H.led, 1, 1, 2.5); slab(m, p[0], p[2], -c[3], c[2], 0.24, 0.04, a.top + up + 1.0, a.top + up + 1.04, 0.005);
          }
        }
        if (a.under) return;
        for (const f of F.outfalls) if (f.run === run && f.s >= a.s && f.s < z.s) outfall(m, T, f.s - a.s, a.wy, cheap);
        if (!cheap && !stairs.some((f) => Math.abs(f.s - a.s) < 80)) for (let s = 40 - (a.s % 40); s < T.len - 1; s += 40) if (s > 1) outfall(m, T, s, a.wy, false);
      });
    }
    // stairs belong to the tile holding their head and may run past a chain's end
    for (const f of stairs) {
      const i = ids.find((k) => f.s >= st[k].s && f.s < st[k + 1].s);
      if (i === undefined) continue;
      const { T, s0 } = around(f), up = raised(i) ? UPSTAND : 0;
      C.add(st[i].x, st[i].z, (m, cheap) => recessedStair(m, T, f.s - s0, f.dir, st[i].top, st[i].top + up, st[i].wy, cheap));
    }
  }
}

const WALL = 0.08;
function wallRun(m: MeshBuilder, T: Track, chain: St[], cheap: boolean, from: number, to: number, up: number) {
  const a = chain[0], top = a.top + up, W = a.wy, seed = Math.round(a.s), ch = 0.3;
  const pieces: [number, number][] = [];
  let s0 = 0;
  const clip = (u: number, v: number) => { u = Math.max(u, from); v = Math.min(v, to); if (v - u > 0.05) pieces.push([u, v]); };
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], c = chain[i], n = chain[i + 1];
    const turn = n ? ((c.x - p.x) * (n.x - c.x) + (c.z - p.z) * (n.z - c.z)) / ((Math.hypot(c.x - p.x, c.z - p.z) * Math.hypot(n.x - c.x, n.z - c.z)) || 1) : 0;
    if (turn < 0.97) { clip(s0, T.cum[i]); s0 = T.cum[i]; }
  }
  const far = cheap || a.under;
  if (!far) {
    use(m, H.mortarWet, 1, 0.7);
    extrude(m, T, from, to, [[WALL + 0.03, W - 1.2], [WALL + 0.03, top - ch]], { caps: false });
  }
  pieces.forEach(([u, v], i) => {
    if (v - u < 0.05) return;
    const tint = up ? 1.2 : 1.1;
    masonry(m, T, u, v, WALL, -1, far ? W - 1 : W - 0.3, top - ch, { id: H.seawall, course: 0.38, len: 1.05, depth: 0.025, jitter: 0.015, vary: 0.24, seed: seed + i, cheap: far, foot: W - 5, backing: false, ends: false, tint });
    if (up) {
      // strip light tucked under the coping
      use(m, H.led, 1, 1, 3);
      extrude(m, T, u, v, [[-0.03, top - ch - 0.07], [-0.03, top - ch - 0.005]], { caps: false });
      // inner face and ends of the upstand
      masonry(m, T, u, v, 0.56, 1, a.top - 0.05, top - ch, { id: H.seawall, course: 0.38, len: 1.05, depth: 0.02, vary: 0.24, seed: seed + i + 3, cheap: far, foot: W - 5, ends: false, tint });
      use(m, H.coursesWet, tint);
      for (const [s, sg] of [[u, -1], [v, 1]]) { const q = T.at(s); quad(m, T.pos(s, WALL, a.top - 0.05), T.pos(s, 0.56, a.top - 0.05), T.pos(s, 0.56, top), T.pos(s, WALL, top), -q[3] * sg, 0, q[2] * sg, [0, a.top, 0.5, a.top, 0.5, top, 0, top]); }
    }
    if (far) { use(m, H.stone, 1.1); extrude(m, T, u, v, [[WALL, top - ch], [-0.06, top - ch], [-0.06, top + 0.03], [0.62, top + 0.03], [0.62, top - (up ? ch : 0.05)]], { caps: up > 0, foot: W - 5, ao: [0.6, 0.9, 1, 1, 0.8] }); return; }
    // string course under the coping
    course(m, T, u, v, [[WALL, top - ch - 0.16], [WALL - 0.05, top - ch - 0.12], [WALL - 0.05, top - ch]], H.seawall, 1.6, { seed: seed + i + 5, caps: false, foot: W - 5 });
    const prof = [[WALL, top - ch], [-0.06, top - ch], [-0.08, top - ch + 0.03], [-0.08, top - 0.02], [-0.04, top + 0.03], [0.6, top + 0.03], [0.62, top + 0.01], [0.62, top - (up ? ch : 0.05)]];
    course(m, T, u, v, prof, H.stone, 1.5, { seed: seed + i + 9, foot: W - 5, tint: 1.1, ao: [0.5, 0.7, 1, 1, 1, 1, 1, 0.8] });
  });
  if (far) return;
  use(m, H.mortar, 0.8, 0.6);
  extrude(m, T, from, to, [[WALL, top - ch + 0.01], [-0.05, top - ch + 0.01], [-0.05, top + 0.01], [0.6, top + 0.01]], { caps: false, foot: W - 5 });
}

/** Round tube along the track. */
export function tube(m: MeshBuilder, T: Track, s0: number, s1: number, l: number, y: number, r: number, n = 6) {
  const S = T.span(s0, s1), b = m.vertexCount;
  S.forEach((s, i) => {
    const q = T.at(s), k = Math.hypot(q[2], q[3]) || 1, nx = q[2] / k, nz = q[3] / k;
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
      m.v(q[0] + q[2] * l + nx * c * r, y + d * r, q[1] + q[3] * l + nz * c * r, nx * c, d, nz * c, s, a * r);
      if (i < S.length - 1 && j < n) { const v = b + i * (n + 1) + j; m.tri(v, v + n + 2, v + n + 1); m.tri(v, v + 1, v + n + 2); }
    }
  });
}

/** Stainless balustrade: bolted base plates, raked flat posts, round handrail and tensioned infill. */
export function steelRail(m: MeshBuilder, T: Track, s0: number, s1: number, y: number, cheap: boolean, end: boolean, plinth: boolean) {
  const l = 0.3, base = plinth ? y + 0.25 : y, h = y + 1.1;
  if (plinth) {
    if (cheap) { use(m, H.stone); extrude(m, T, s0, s1, [[0.1, y], [0.1, base], [0.5, base], [0.5, y]], { foot: y }); }
    else course(m, T, s0, s1, chamfer(0.1, 0.5, y, base, 0.03), H.stone, 1.5, { foot: y, tint: 1.2, seed: 3, ao: [0.7, 1, 1, 1, 1, 0.7] });
  }
  use(m, H.steel);
  if (cheap) { extrude(m, T, s0, s1, [[l, h - 0.12], [l, h], [l + 0.01, h], [l + 0.01, h - 0.12]], { caps: false }); extrude(m, T, s0, s1, [[l, h - 0.6], [l, h - 0.52], [l + 0.01, h - 0.52], [l + 0.01, h - 0.6]], { caps: false }); return; }
  tube(m, T, s0, s1, l - 0.06, h, 0.032, 6);
  const n = plinth ? 3 : 4;
  for (let i = 0; i < n; i++) tube(m, T, s0, s1, l - 0.02, base + 0.18 + (i * (h - base - 0.4)) / (n - 1), 0.011, 4);
  const U = units(s0, s1, 1.8);
  const posts = U.map((u) => u[0]); if (end) posts.push(s1);
  for (const s of posts) {
    const q = T.at(s), k = Math.hypot(q[2], q[3]) || 1, nx = q[2] / k, nz = q[3] / k, tx = -nz, tz = nx;
    const P = (o: number, yy: number, t = 0) => [q[0] + nx * (l + o) + tx * t, yy, q[1] + nz * (l + o) + tz * t];
    use(m, H.steel, 0.9, 0.85);
    const c = P(0, 0);
    slab(m, c[0], c[2], tx, tz, 0.14, 0.18, base, base + 0.015, 0.005);
    // tapered blade post leaning out over the water
    const w = 0.014, sec = [[0.05, base], [0.04, base + (h - base) * 0.5], [-0.03, h - 0.04]], dep = [0.05, 0.04, 0.025];
    for (let i = 0; i + 1 < sec.length; i++) {
      const A = sec[i], B = sec[i + 1], da = dep[i], db = dep[i + 1];
      const uv = [0, A[1], 0.1, A[1], 0.1, B[1], 0, B[1]];
      for (const sg of [-1, 1]) {
        quad(m, P(A[0] - da, A[1], sg * w), P(A[0] + da, A[1], sg * w), P(B[0] + db, B[1], sg * w), P(B[0] - db, B[1], sg * w), tx * sg, 0, tz * sg, uv);
        quad(m, P(A[0] + sg * da, A[1], -w), P(A[0] + sg * da, A[1], w), P(B[0] + sg * db, B[1], w), P(B[0] + sg * db, B[1], -w), nx * sg, 0, nz * sg, uv);
      }
    }
    m.tube(P(-0.03, h - 0.08), P(-0.06, h), 0.015, 0.015, 5);
  }
}

/** Dark cast balustrade on the river: moulded posts, close balusters and a broad top rail. */
export function ironRail(m: MeshBuilder, T: Track, s0: number, s1: number, y: number, cheap: boolean, end: boolean) {
  const l = 0.3, h = y + 1.05;
  use(m, H.iron);
  if (cheap) { extrude(m, T, s0, s1, [[l, h - 0.12], [l, h], [l + 0.01, h], [l + 0.01, h - 0.12]], { caps: false }); extrude(m, T, s0, s1, [[l, h - 0.6], [l, h - 0.52], [l + 0.01, h - 0.52], [l + 0.01, h - 0.6]], { caps: false }); return; }
  extrude(m, T, s0, s1, [[l - 0.03, h - 0.05], [l - 0.05, h - 0.03], [l - 0.05, h - 0.01], [l - 0.03, h], [l + 0.03, h], [l + 0.05, h - 0.01], [l + 0.05, h - 0.03], [l + 0.03, h - 0.05], [l - 0.03, h - 0.05]], { caps: end });
  for (const yy of [y + 0.12, h - 0.18]) extrude(m, T, s0, s1, [[l - 0.015, yy], [l - 0.015, yy + 0.035], [l + 0.015, yy + 0.035], [l + 0.015, yy]], { caps: false });
  const U = units(s0, s1, 2.2);
  for (const [a, b] of U) {
    const n = Math.round((b - a) / 0.2);
    for (let i = 1; i < n; i++) {
      const s = a + ((b - a) * i) / n, q = T.at(s), x = q[0] + q[2] * l, z = q[1] + q[3] * l, r = 0.012;
      const c = [[x + r, z], [x, z + r], [x - r, z], [x, z - r]];
      for (let k = 0; k < 4; k++) {
        const p0 = c[k], p1 = c[(k + 1) & 3];
        quad(m, [p0[0], y + 0.15, p0[1]], [p1[0], y + 0.15, p1[1]], [p1[0], h - 0.05, p1[1]], [p0[0], h - 0.05, p0[1]], (p0[0] + p1[0]) / 2 - x, 0, (p0[1] + p1[1]) / 2 - z, [0, 0, 0.02, 0, 0.02, 1, 0, 1]);
      }
    }
  }
  const posts = U.map((u) => u[0]); if (end) posts.push(s1);
  for (const s of posts) {
    const p = T.pos(s, l, 0);
    lathe(m, p[0], y, p[2], [[0.08, 0], [0.08, 0.05], [0.045, 0.1], [0.04, 0.95], [0.05, 1.0]], 6);
  }
}

/** Landing stair cut into the quay wall, descending from `s` in direction `dir`. `crest` is the top of the wall. */
function recessedStair(m: MeshBuilder, T: Track, s: number, dir: number, top: number, crest: number, W: number, cheap: boolean) {
  const low = W + 0.4, len = R_LEN, rise = (top - low) / STEPS, R = RECESS, foot = W - 5;
  const span = (d0: number, d1: number): [number, number] => (dir > 0 ? [s + d0, s + d1] : [s - d1, s - d0]);
  const P = (d: number, l: number, y: number) => T.pos(s + dir * d, l, y);
  const [u, v] = span(0, len), q = T.at(s + (dir * len) / 2), tx = -q[3] * dir, tz = q[2] * dir;
  // shaded back wall of the recess
  use(m, H.coursesWet, 0.3, 0.5);
  quad(m, T.pos(u, R, W - 1), T.pos(v, R, W - 1), T.pos(v, R, crest - 0.25), T.pos(u, R, crest - 0.25), -q[2], 0, -q[3], [u, W - 1, v, W - 1, v, crest - 0.25, u, crest - 0.25], [0.6, 0.6, 1, 1]);
  if (!cheap) masonry(m, T, u, v, R - 0.03, -1, low, crest - 0.25, { id: H.seawall, course: 0.38, len: 1.05, depth: 0.025, tint: 0.45, vary: 0.24, seed: 400, foot, backing: false, ends: false });
  // end wall facing back up the flight
  use(m, H.coursesWet, 0.4, 0.5);
  quad(m, P(len, WALL, W - 1), P(len, R, W - 1), P(len, R, crest), P(len, WALL, crest), -tx, 0, -tz, [0, W - 1, R, W - 1, R, crest, 0, crest]);
  // coping along the back and the end
  use(m, H.stone, 1.1);
  extrude(m, T, u, v, [[R, crest - 0.25], [R - 0.06, crest - 0.25], [R - 0.06, crest + 0.03], [R + 0.35, crest + 0.03], [R + 0.35, top - 0.05]], { foot });
  const [eu, ev] = span(len, len + 0.4);
  extrude(m, T, eu, ev, [[WALL, top - 0.05], [WALL, crest + 0.035], [R + 0.35, crest + 0.035], [R + 0.35, top - 0.05]], { foot });
  // treads
  for (let i = 0; i < STEPS; i++) {
    const t = top - (i + 1) * rise, [a, b] = span(i * R_GOING, i === STEPS - 1 ? len : (i + 1) * R_GOING + 0.01);
    use(m, H.seawall, 1.3 + hash(i, 8) * 0.15);
    extrude(m, T, a, b, cheap ? [[WALL, W - 0.8], [WALL, t], [R, t]] : [[WALL, W - 0.8], [WALL, t - 0.02], [WALL + 0.02, t], [R, t]], { foot, uo: i * 1.3, ao: [0.8, 0.9, 1, 0.7] });
  }
  // yellow handrail on the open side, heavy enough to read across the river
  use(m, H.paint, [2, 1.3, 0.1]);
  const r = 0.16, n = cheap ? 4 : 6, w = cheap ? 0.05 : 0.035;
  m.tube(P(-0.3, r, top + 0.95), P(0, r, top + 0.95), w, w, n);
  m.tube(P(0, r, top + 0.95), P(R_FLIGHT, r, low + 0.95), w, w, n);
  m.tube(P(R_FLIGHT, r, low + 0.95), P(R_FLIGHT + 0.5, r, low + 0.95), w, w, n);
  m.tube(P(0, r, top + 0.5), P(R_FLIGHT, r, low + 0.5), w * 0.7, w * 0.7, 4);
  for (let k = 0; k <= 4; k++) { const d = (R_FLIGHT * k) / 4, y = top - (rise * STEPS * k) / 4; m.tube(P(d, r, y - 0.2), P(d, r, y + 0.95), w * 0.8, w * 0.8, n); }
  m.tube(P(R_FLIGHT + 0.5, r, low), P(R_FLIGHT + 0.5, r, low + 0.95), w * 0.8, w * 0.8, n);
  // guard rail behind
  use(m, H.iron);
  const g = R + 0.15, y1 = crest + 1.08;
  m.tube(P(0, g, y1), P(len + 0.2, g, y1), 0.04, 0.04, 5);
  m.tube(P(len + 0.2, g, y1), P(len + 0.2, 0.3, y1), 0.04, 0.04, 5);
  m.tube(P(0, g, crest + 0.55), P(len + 0.2, g, crest + 0.55), 0.02, 0.02, 4);
  for (let k = 0; k <= 3; k++) m.tube(P(((len + 0.2) * k) / 3, g, crest), P(((len + 0.2) * k) / 3, g, y1), 0.035, 0.035, 5);
  // tyre fenders on the landing
  for (const d of [R_FLIGHT + 0.3, R_FLIGHT + 1.1]) {
    const c = P(d, WALL - 0.1, low - 0.05);
    use(m, H.rubber);
    const ring = (k: number) => { const a = (k / 8) * Math.PI * 2; return [c[0] + tx * Math.cos(a) * 0.26, c[1] + Math.sin(a) * 0.26, c[2] + tz * Math.cos(a) * 0.26]; };
    for (let k = 0; k < 8; k++) m.tube(ring(k), ring(k + 1), 0.1, 0.1, cheap ? 4 : 6);
  }
}

/** Stone landing stair built against the wall face, descending from `s` in direction `dir`. */
export function stair(m: MeshBuilder, T: Track, s: number, dir: number, top: number, W: number, cheap: boolean, out = -1.3) {
  const low = W + 0.45, rise = (top - low) / STEPS;
  const span = (d0: number, d1: number): [number, number] => (dir > 0 ? [s + d0, s + d1] : [s - d1, s - d0]);
  const solid = (d0: number, d1: number, t: number, k: number) => {
    const [u, v] = span(d0, d1);
    use(m, cheap ? H.coursesWet : H.seawall, 0.95 + hash(k, 8) * 0.15);
    extrude(m, T, u, v, cheap ? [[out, W - 0.8], [out, t], [0.12, t]] : chamfer(out, 0.12, W - 0.8, t, 0.02), { foot: W - 5, uo: k * 1.3 });
  };
  solid(-HEAD, 0, top + 0.02, 40);
  for (let i = 0; i < STEPS - 1; i++) solid(i * GOING, (i + 1) * GOING + 0.01, top - (i + 1) * rise, i);
  solid(FLIGHT - GOING, FLIGHT + FOOT, low, 41);
  if (!cheap) {
    // coursed facing on the open side, stepped under the treads
    const face = (d0: number, d1: number, t: number, k: number) => { const [u, v] = span(d0, d1); if (t - 0.12 > W) masonry(m, T, u, v, out - 0.03, -1, W - 0.3, t - 0.12, { id: H.seawall, course: 0.4, len: 0.9, depth: 0.03, seed: 300 + k, foot: W - 5 }); };
    face(-HEAD, 0, top, 0);
    for (let i = 0; i + 3 <= STEPS - 1; i += 3) face(i * GOING, (i + 3) * GOING, top - (i + 3) * rise, i + 1);
  }
  const P = (d: number, l: number, y: number) => T.pos(s + dir * d, l, y);
  // handrail on the open side
  use(m, H.iron, 1.5);
  const r = out + 0.06;
  m.tube(P(-HEAD + 0.1, r, top + 1), P(0, r, top + 1), 0.025, 0.025, 6);
  m.tube(P(0, r, top + 1), P(FLIGHT, r, low + 1), 0.025, 0.025, 6);
  for (const d of [-HEAD + 0.1, 0, FLIGHT / 3, (FLIGHT * 2) / 3, FLIGHT]) {
    const y = top - (Math.max(0, d) / FLIGHT) * (top - low);
    m.tube(P(d, r, y - 0.25), P(d, r, y + 1), 0.022, 0.022, 5);
  }
  if (cheap) return;
  // tyre fenders and yellow mooring posts on the landing
  for (const d of [FLIGHT + 0.3, FLIGHT + 1.3]) {
    const c = P(d, out - 0.08, low - 0.05), q = T.at(s + dir * d), tx = -q[3], tz = q[2];
    use(m, H.rubber);
    const ring = (k: number) => { const a = (k / 10) * Math.PI * 2; return [c[0] + tx * Math.cos(a) * 0.26, c[1] + Math.sin(a) * 0.26, c[2] + tz * Math.cos(a) * 0.26]; };
    for (let k = 0; k < 10; k++) m.tube(ring(k), ring(k + 1), 0.09, 0.09, 6);
    const b = P(d - 0.2, out + 0.2, low);
    use(m, H.paint, [1.4, 0.9, 0.1]);
    lathe(m, b[0], low, b[2], [[0.07, 0], [0.07, 0.55], [0.1, 0.58], [0.1, 0.64], [0, 0.68]], 8);
  }
}

export function outfall(m: MeshBuilder, T: Track, s: number, W: number, cheap: boolean, WALL = 0.08) {
  const q = T.at(s), l = WALL - 0.05;
  use(m, H.mortarWet, 0.12, 0.4);
  quad(m, T.pos(s - 0.4, l, W - 0.1), T.pos(s + 0.4, l, W - 0.1), T.pos(s + 0.4, l, W + 0.6), T.pos(s - 0.4, l, W + 0.6), -q[2], 0, -q[3], [0, 0, 1, 0, 1, 1, 0, 1]);
  if (cheap) return;
  use(m, H.seawall, 0.9);
  extrude(m, T, s - 0.6, s + 0.6, [[WALL, W + 0.6], [WALL - 0.12, W + 0.6], [WALL - 0.12, W + 0.82], [WALL, W + 0.85]], { foot: W - 5 });
  for (const d of [-0.6, 0.4]) extrude(m, T, s + d, s + d + 0.2, [[WALL - 0.1, W - 0.3], [WALL - 0.1, W + 0.6], [WALL, W + 0.6]], { foot: W - 5 });
}
