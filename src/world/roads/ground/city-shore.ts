import type { City } from '../kit/city';
import { hash, lerp } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { chamfer, course, extrude, lathe, masonry, quad, Track, units, type Chunks } from './hero-kit';
import { heroShore, ironRail, outfall, stair, STAIR_HEAD, STAIR_LEN, tube } from './hero-shore';
import { H, use, type Tint } from './hero-surf';
import { insetShape, isInset, isRubble, lowY, segKind, type Edge3, type Layout, type Rail, type Run, type St } from './layout';
import { poolFrom, poolsOf } from './pools';
import { RAILS } from './rails';
import { nearRoute, routeDist } from './routes';

const blocked = (ctx: TileCtx, kind: 'cut' | 'props' | 'furniture' | 'edges', x: number, y: number, z: number, r = 0) => !ctx.clear.empty && ctx.clear.blocked(kind, x, z, r, y - 1, y + 1.2);
const plainWall = (k: Edge3) => k === 'promenade' || k === 'quay' || k === 'wall' || k === 'canal';
const river = (o: St) => o.front === 'boatquay' || o.front === 'clarkequay' || o.front === 'robertson';
/** Working quays with landings and moorings: the south bank of Boat Quay and Clarke Quay. */
const working = (o: St) => (o.front === 'boatquay' && o.paveMat === 'brick') || o.front === 'clarkequay';

/** Whether the modelled waterfront takes over this segment at LOD0. */
export function cityShore(ctx: TileCtx, run: Run, i: number) {
  const a = run.st[i], b = run.st[i + 1], k = segKind(a, b);
  if (run.own || !(plainWall(k) || isInset(k)) || b.s - a.s < 0.3) return false;
  if (a.top - a.wy < 0.8 || a.top - a.wy > 6 || Math.abs(a.top - b.top) > 0.15) return false;
  if (isInset(k) && Math.abs(a.d - b.d) > 0.01) return false;
  const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
  // race surfaces cut the static ground, so leave that in place beneath them
  return !blocked(ctx, 'cut', x, a.top, z, 1) && !blocked(ctx, 'edges', x, a.top, z, 1);
}
/** True when the modelled wall replaces the static profile. */
export const replacesWall = (k: Edge3) => plainWall(k);

function railed(ctx: TileCtx, st: St[], i: number) {
  if (i < 0 || i + 1 >= st.length) return false;
  const a = st[i], b = st[i + 1];
  if (a.rail === 'none' || b.rail === 'none' || (a.kind !== b.kind && isInset(segKind(a, b)))) return false;
  return !blocked(ctx, 'furniture', (a.x + b.x) / 2 + a.nx * 0.25, a.top, (a.z + b.z) / 2 + a.nz * 0.25, 0.5);
}

// ---- landing stairs along the river
interface Stair { s: number; dir: number; i: number }
export function stairsOf(city: City, L: Layout) {
  return city.memo('ground.cityStairs', () => {
    const out = new Map<Run, Stair[]>();
    for (const run of L.runs) {
      const st = run.st;
      let last = -1e9;
      for (let i = 2; i + 3 < st.length; i++) {
        const a = st[i];
        const low = a.kind === 'lowwalk';
        // the museum bank opposite Boat Quay is an unbroken wall
        if (!river(a) || (a.front === 'boatquay' && !working(a)) || a.s - last < (working(a) ? 42 : 110) || a.s < 30) continue;
        if (low && !working(a)) continue;
        const dir = hash(Math.round(a.x), Math.round(a.z)) < 0.5 ? 1 : -1;
        const lo = a.s - (dir > 0 ? STAIR_HEAD : STAIR_LEN) - 4, hi = a.s + (dir > 0 ? STAIR_LEN : STAIR_HEAD) + 4;
        let i0 = i, i1 = i;
        while (i0 > 0 && st[i0].s > lo) i0--;
        while (i1 < st.length - 1 && st[i1].s < hi) i1++;
        if (st[i0].s > lo || st[i1].s < hi) continue;
        let ok = true;
        for (let k = i0; k <= i1 && ok; k++) {
          const o = st[k];
          ok = o.kind === (low ? 'lowwalk' : 'quay') && o.d === a.d && o.open && !o.under && o.rail !== 'none' && o.room >= 3 && o.top - o.wy > 2.4 && o.top - o.wy < 3.6 && o.nx * a.nx + o.nz * a.nz > (working(a) ? 0.95 : 0.985) && !heroShore(o, o);
        }
        if (!ok) continue;
        // keep clear of race lines on the water and of the opposite bank
        for (const d of [0, STAIR_LEN / 2, STAIR_LEN]) {
          const k = st.findIndex((o, n) => n >= i0 && o.s >= a.s + dir * d - 0.1);
          const o = st[Math.max(i0, k)], x = o.x - o.nx * 1.5, z = o.z - o.nz * 1.5;
          if (routeDist(x, z) < 12 || L.land(o.x - o.nx * 12, o.z - o.nz * 12) || L.pierAt(x, z, 6)) ok = false;
        }
        if (!ok) continue;
        last = a.s;
        let l = out.get(run); if (!l) out.set(run, (l = []));
        l.push({ s: a.s, dir, i });
      }
    }
    return out;
  });
}

/** Track following the stations at an inland offset. */
const trackAt = (st: St[], off: number) => new Track(st.flatMap((o) => [o.x + o.nx * off, o.z + o.nz * off]));

export function buildCityShore(ctx: TileCtx, L: Layout, C: Chunks) {
  const byRun = new Map<Run, number[]>();
  for (const { r, i } of L.segsIn(ctx.rect)) {
    const a = r.st[i], b = r.st[i + 1];
    if (!ctx.owns((a.x + b.x) / 2, (a.z + b.z) / 2) || heroShore(a, b) || !cityShore(ctx, r, i)) continue;
    let l = byRun.get(r); if (!l) byRun.set(r, (l = [])); l.push(i);
  }
  if (!byRun.size) return;
  const pools = poolsOf(ctx.city, L), allStairs = stairsOf(ctx.city, L);
  for (const [run, ids] of byRun) {
    ids.sort((p, q) => p - q);
    const st = run.st;
    const stairs = (allStairs.get(run) ?? []).filter((f) => !blocked(ctx, 'props', st[f.i].x - st[f.i].nx, st[f.i].top, st[f.i].z - st[f.i].nz, 4) && !blocked(ctx, 'props', st[f.i].x - st[f.i].nx * 1.5, st[f.i].wy + 1, st[f.i].z - st[f.i].nz * 1.5, 6));
    for (let q = 0; q < ids.length;) {
      let e = q;
      const i0 = ids[q], a = st[i0], kind = segKind(a, st[i0 + 1]), rl = railed(ctx, st, i0);
      while (e + 1 < ids.length && ids[e + 1] === ids[e] + 1) {
        const n = st[ids[e + 1]], m = st[ids[e + 1] + 1];
        if (segKind(n, m) !== kind || railed(ctx, st, ids[e + 1]) !== rl || n.rail !== a.rail || n.under !== a.under || n.front !== a.front || m.s - a.s > 28 || Math.abs(m.top - a.top) > 0.2) break;
        e++;
      }
      const last = ids[e], chain = st.slice(i0, last + 2), z = chain[chain.length - 1], mid = chain[chain.length >> 1];
      q = e + 1;
      const T = trackAt(chain, 0), end = !railed(ctx, st, last + 1);
      const rich = nearRoute(mid.x, mid.z) || river(a) || !!a.pr;
      const gaps = stairs.map((f) => [f.s - a.s - (f.dir > 0 ? STAIR_HEAD : 0), f.s - a.s + (f.dir > 0 ? 0 : STAIR_HEAD)]).filter((g) => g[1] > 0 && g[0] < T.len);
      const inset = isInset(kind);
      C.add(mid.x, mid.z, (m, cheap) => {
        if (inset) { if (!cheap) insetDetail(m, T, chain, kind, rich); else if (isRubble(a)) insetFar(m, T, chain, kind); }
        else wallRun(m, T, chain, kind, cheap, rich);
        if (rl && a.rail !== 'none') {
          const y = inset ? lowY(a, kind) : a.top + 0.03;
          let u = 0;
          for (const g of gaps) { rail(m, T, u, Math.min(g[0], T.len), y, a.rail, cheap, true, inset); u = Math.max(u, g[1]); }
          rail(m, T, u, T.len, y, a.rail, cheap, end, inset);
          if (!cheap) {
            const list = pools.get(run) ?? [], R = RAILS[a.rail];
            for (let k = poolFrom(list, a.s); k < list.length && list[k].s < z.s; k++) {
              if (!list[k].own) continue;
              const s = list[k].s - a.s, c = T.at(s), l = (inset ? 0.2 : 0.3) + 0.07, h = y + R.h - 0.07;
              use(m, H.led, 1, 1, 2.5);
              quad(m, T.pos(s - 0.12, l, h - 0.04), T.pos(s + 0.12, l, h - 0.04), T.pos(s + 0.12, l, h), T.pos(s - 0.12, l, h), c[2], -0.3, c[3], [0, 0, 1, 0, 1, 1, 0, 1]);
            }
          }
        }
        if (a.under || kind === 'canal' || kind === 'steps' || a.top - a.wy < 1.8) return;
        const edge = inset ? lowY(a, kind) : a.top, face = inset ? -0.04 : WALL, riv = river(a);
        if (working(a)) {
          // mooring points between the landings
          for (let k = Math.ceil((a.s + 1.5) / 16); k * 16 < z.s - 1.5; k++) {
            if (stairs.some((f) => Math.abs(f.s - k * 16) < 11) || routeDist(mid.x, mid.z) < 10) continue;
            mooring(m, T, k * 16 - a.s, edge, a.wy, face, cheap, k);
          }
          return;
        }
        const every = riv ? 36 : 60, k = Math.floor((z.s - 1) / every);
        if (k > Math.floor(a.s / every)) {
          const s = k * every - a.s;
          if (s > 1 && s < T.len - 1 && !stairs.some((f) => Math.abs(f.s - k * every) < 14)) {
            if (!riv && hash(k, 7) < 0.5) { if (!cheap) ladder(m, T, s, edge, a.wy); } else if (riv) culvert(m, T, s, a.wy, face, cheap);
            else if (!cheap && !inset) outfall(m, T, s, a.wy, false, WALL);
          }
        }
      }, a.lit);
    }
    for (const f of stairs) {
      if (!ids.includes(f.i)) continue;
      let i0 = f.i, i1 = f.i + 1;
      while (i0 > 0 && st[i0].s > f.s - 12) i0--;
      while (i1 < st.length - 1 && st[i1].s < f.s + 12) i1++;
      const T = trackAt(st.slice(i0, i1 + 1), 0);
      const o = st[f.i];
      C.add(o.x, o.z, (m, cheap) => (o.kind === 'lowwalk' ? landing(m, T, f.s - st[i0].s, f.dir, lowY(o, 'lowwalk'), o.wy, cheap) : stair(m, T, f.s - st[i0].s, f.dir, o.top, o.wy, cheap, -1.2)), true);
    }
  }
}

/** Split a chain at bends so facing blocks stay planar. */
function pieces(T: Track, chain: St[], tol = 0.995) {
  const out: [number, number][] = [];
  let s0 = 0;
  for (let i = 1; i < chain.length; i++) {
    const p = chain[i - 1], c = chain[i], n = chain[i + 1];
    const turn = n ? ((c.x - p.x) * (n.x - c.x) + (c.z - p.z) * (n.z - c.z)) / ((Math.hypot(c.x - p.x, c.z - p.z) * Math.hypot(n.x - c.x, n.z - c.z)) || 1) : 0;
    if (turn < tol) { out.push([s0, T.cum[i]]); s0 = T.cum[i]; }
  }
  return out;
}

const WALL = 0.06;
function wallRun(m: MeshBuilder, T: Track, chain: St[], kind: Edge3, cheap: boolean, rich: boolean) {
  const a = chain[0], top = a.top, W = a.wy, seed = Math.round(a.s);
  const plain = kind === 'canal' || kind === 'wall';
  const stone = kind === 'quay' || a.front === 'clifford' || a.front === 'merlion' || a.front === 'esplanade';
  const ch = plain ? 0.2 : 0.3, cop = plain ? H.concrete : a.front === 'olympic' ? H.polished : H.stone;
  const copT: Tint = a.front === 'olympic' ? 1.6 : plain ? 1.05 : 1.1, foot = W - 5;
  const rubble = isRubble(a), face = stone ? H.seawall : H.concreteWet, faceT: Tint = stone ? 1 : [0.95, 0.95, 0.97];
  const far = cheap || a.under;
  if (rubble) {
    // one continuous rubble face under a slim pale coping
    use(m, H.rubble, rubbleTint(a));
    extrude(m, T, 0, T.len, [[WALL, W - 1.2], [WALL, top - 0.18]], { caps: false, foot, uo: a.s % 512 });
    const prof = [[WALL, top - 0.18], [-0.04, top - 0.18], [-0.04, top + 0.03], [0.52, top + 0.03]];
    if (far) { use(m, H.stone, 1.3); extrude(m, T, 0, T.len, prof, { caps: false, foot, ao: [0.6, 0.9, 1, 1] }); }
    else course(m, T, 0, T.len, prof, H.stone, 1.5, { seed: seed + 9, foot, tint: 1.3, vary: 0.1, ao: [0.5, 0.8, 1, 1], gap: 0.006 });
    return;
  }
  // backing doubles as the distant wall
  use(m, far ? (stone ? H.coursesWet : H.concreteWet) : H.mortarWet, far ? faceT : 1, far ? 1 : 0.7);
  const back = far ? WALL : WALL + 0.04;
  extrude(m, T, 0, T.len, [[back, W - 1.2], [back, top - ch]], { caps: false, foot, uo: a.s });
  if (far) {
    use(m, cop, copT); extrude(m, T, 0, T.len, [[WALL, top - ch], [-0.05, top - ch], [-0.05, top + 0.03], [0.52, top + 0.03]], { caps: false, foot, ao: [0.6, 0.9, 1, 1] });
    return;
  }
  const y0 = W - 0.25, y1 = top - ch - (stone && rich ? 0.14 : 0);
  pieces(T, chain).forEach(([u, v], i) => {
    if (v - u < 0.1) return;
    if (stone) masonry(m, T, u, v, WALL, -1, y0, y1, { id: face, course: rich ? 0.45 : 0.6, len: rich ? 1.4 : 1.8, depth: 0.035, jitter: 0.02, vary: 0.3, seed: seed + i, foot, backing: false });
    else masonry(m, T, u, v, WALL, -1, y0, y1, { id: face, tint: faceT, course: plain ? 9 : 1.5, len: 3, depth: 0.03, jitter: 0.01, vary: 0.14, seed: seed + i, foot, backing: false });
  });
  if (stone && rich) course(m, T, 0, T.len, [[WALL, y1 - 0.02], [WALL - 0.05, y1 + 0.02], [WALL - 0.05, top - ch]], H.seawall, 2, { seed: seed + 5, caps: false, foot });
  use(m, H.mortar, 0.8, 0.6);
  extrude(m, T, 0, T.len, [[WALL + 0.04, top - ch + 0.01], [-0.04, top - ch + 0.01], [-0.04, top + 0.01], [0.5, top + 0.01]], { caps: false, foot });
  const prof = [[WALL, top - ch], [-0.07, top - ch], [-0.07, top - 0.01], [-0.03, top + 0.03], [0.52, top + 0.03]];
  course(m, T, 0, T.len, prof, cop, plain ? 3 : 1.5, { seed: seed + 9, foot, tint: copT, vary: 0.12, ao: [0.5, 0.8, 1, 1, 1], gap: 0.012 });
}

/** Facing and nosed treads laid over the static profile of a lowered reach. */
function insetDetail(m: MeshBuilder, T: Track, chain: St[], kind: Edge3, rich: boolean) {
  const a = chain[0], y0 = lowY(a, kind), W = a.wy, top = a.top, { floor, n } = insetShape(a, kind), run = a.d - floor, seed = Math.round(a.s);
  const deck = a.front === 'bayfront';
  // lower wall
  if (isRubble(a)) { use(m, H.rubble, rubbleTint(a)); extrude(m, T, 0, T.len, [[-0.04, W - 1], [-0.04, y0 - 0.15]], { caps: false, foot: W - 5, uo: a.s % 512 }); }
  else if (y0 - W > 0.5) pieces(T, chain).forEach(([u, v], i) => masonry(m, T, u, v, -0.035, -1, W - 0.2, y0 - 0.15, { id: deck ? H.concreteWet : H.seawall, course: deck ? 9 : 0.4, len: deck ? 3 : 1.3, depth: 0.035, jitter: 0.015, vary: 0.28, seed: seed + i, foot: W - 5, backing: false }));
  course(m, T, 0, T.len, [[0, y0 - 0.15], [-0.07, y0 - 0.15], [-0.07, y0 - 0.01], [-0.04, y0 + 0.02], [0.36, y0 + 0.02]], H.stone, 1.5, { seed: seed + 3, foot: W - 5, tint: 1.05, ao: [0.5, 0.8, 1, 1, 1] });
  for (let i = 0; i < n; i++) {
    const off = floor + (run * i) / n, ya = lerp(y0, top, i / n), yb = lerp(y0, top, (i + 1) / n), S = trackAt(chain, off);
    const last = i === n - 1, id = deck && !last ? H.timber : H.stone, depth = last ? run / n + 0.4 : Math.min(run / n, 0.45);
    if (!deck && kind === 'lowwalk' && rich) pieces(S, chain, 0.99).forEach(([u, v], k) => masonry(m, S, u, v, -0.02, -1, ya, yb - 0.08, { id: H.ashlar, course: 0.35, len: 1.1, depth: 0.02, seed: seed + i * 7 + k, foot: ya, tint: 1.05, backing: false }));
    else if (!deck) course(m, S, 0, S.len, [[-0.01, ya], [-0.01, yb - 0.08]], H.stone, 1.5, { seed: seed + i, foot: ya, tint: 0.85, caps: false, ao: [0.65, 0.85] });
    // nosed tread
    course(m, S, 0, S.len, [[-0.01, yb - 0.08], [-0.05, yb - 0.08], [-0.05, yb], [-0.03, yb + 0.025], [depth, yb + 0.025]], id, deck ? 2.4 : 1.5, { seed: seed + 20 + i, foot: W - 5, tint: deck ? 1.1 : 1.05, half: i % 2 === 1, ao: [0.5, 0.8, 1, 1, 1] });
  }
}

/** Boat Quay's lower walls are darker and damper than the museum bank. */
const rubbleTint = (o: St) => (o.paveMat === 'brick' ? 0.95 : 1.15);

/** Distant rubble facing over the static profile of a lowered reach. */
function insetFar(m: MeshBuilder, T: Track, chain: St[], kind: Edge3) {
  const a = chain[0], y0 = lowY(a, kind);
  use(m, H.rubble, rubbleTint(a));
  extrude(m, T, 0, T.len, [[-0.04, a.wy - 1], [-0.04, y0 - 0.15]], { caps: false, foot: a.wy - 5, uo: a.s % 512 });
  use(m, H.stone, 1.2);
  extrude(m, T, 0, T.len, [[-0.04, y0 - 0.15], [-0.08, y0 - 0.15], [-0.08, y0 + 0.02], [0.36, y0 + 0.02]], { caps: false, foot: a.wy - 5 });
}

/** Square storm outfall in a pale concrete surround. */
function culvert(m: MeshBuilder, T: Track, s: number, W: number, face: number, cheap: boolean) {
  const q = T.at(s), l = face - 0.03, w = 0.55, h = W + 1.0;
  use(m, H.concreteWet, 1.5);
  if (cheap) quad(m, T.pos(s - w - 0.3, l, W - 0.3), T.pos(s + w + 0.3, l, W - 0.3), T.pos(s + w + 0.3, l, h + 0.3), T.pos(s - w - 0.3, l, h + 0.3), -q[2], 0, -q[3], [0, 0, 1.7, 0, 1.7, 1.6, 0, 1.6]);
  else {
    extrude(m, T, s - w - 0.3, s + w + 0.3, [[face, h], [face - 0.12, h], [face - 0.12, h + 0.28], [face, h + 0.32]], { foot: W - 5 });
    for (const d of [-w - 0.3, w]) extrude(m, T, s + d, s + d + 0.3, [[face - 0.12, W - 0.4], [face - 0.12, h], [face, h]], { foot: W - 5 });
  }
  use(m, H.rubber, 0.5, 0.3);
  const k = l - 0.03;
  quad(m, T.pos(s - w, k, W - 0.3), T.pos(s + w, k, W - 0.3), T.pos(s + w, k, h), T.pos(s - w, k, h), -q[2], 0, -q[3], [0, 0, 1, 0, 1, 1, 0, 1]);
}

function tyre(m: MeshBuilder, T: Track, s: number, l: number, y: number, cheap: boolean) {
  const n = cheap ? 6 : 10, ring = (k: number) => { const a = (k / n) * Math.PI * 2; return T.pos(s + Math.cos(a) * 0.3, l, y + Math.sin(a) * 0.3); };
  use(m, H.rubber);
  for (let k = 0; k < n; k++) m.tube(ring(k), ring(k + 1), 0.11, 0.11, cheap ? 3 : 6);
}
function bollard(m: MeshBuilder, p: number[], cheap: boolean) {
  use(m, H.iron, 1.4);
  lathe(m, p[0], p[1], p[2], cheap ? [[0.13, 0], [0.11, 0.3], [0.17, 0.36], [0, 0.42]] : [[0.2, 0], [0.2, 0.04], [0.12, 0.08], [0.11, 0.3], [0.17, 0.34], [0.17, 0.39], [0, 0.43]], cheap ? 5 : 10);
}

/** Mooring point: a timber fender pile or a pair of hanging tyres, with a ring on the wall. */
function mooring(m: MeshBuilder, T: Track, s: number, top: number, W: number, face: number, cheap: boolean, k: number) {
  const y = Math.min(top - 0.5, W + 0.65);
  if (k % 2) {
    use(m, H.timber, 0.8);
    for (const d of [-0.9, 0.9]) m.tube(T.pos(s + d, face - 0.14, W - 0.8), T.pos(s + d, face - 0.14, top + 0.1), 0.14, 0.13, cheap ? 5 : 8, true);
  } else for (const d of [-0.8, 0.8]) {
    tyre(m, T, s + d, face - 0.12, y, cheap);
    use(m, H.iron);
    m.tube(T.pos(s + d, face - 0.1, y + 0.3), T.pos(s + d, face - 0.02, top - 0.1), 0.025, 0.025, 3);
  }
  if (cheap) return;
  // mooring ring on a bolted plate
  use(m, H.steel, 0.7);
  extrude(m, T, s - 0.15, s + 0.15, [[face - 0.03, y + 0.2], [face - 0.03, y + 0.45], [face, y + 0.45]], { foot: W - 5 });
  const ring = (i: number) => { const a = (i / 8) * Math.PI * 2; return T.pos(s + Math.cos(a) * 0.13, face - 0.06, y + 0.18 + Math.sin(a) * 0.13); };
  for (let i = 0; i < 8; i++) m.tube(ring(i), ring(i + 1), 0.02, 0.02, 4);
}

/** Short landing stair from a lowered riverwalk, with bollards and fenders at its foot. */
function landing(m: MeshBuilder, T: Track, s: number, dir: number, top: number, W: number, cheap: boolean) {
  const low = W + 0.35, n = 6, going = 0.36, flight = n * going, len = STAIR_LEN, rise = (top - low) / n, out = -1.3;
  const span = (d0: number, d1: number): [number, number] => (dir > 0 ? [s + d0, s + d1] : [s - d1, s - d0]);
  const P = (d: number, l: number, y: number) => T.pos(s + dir * d, l, y);
  const solid = (d0: number, d1: number, t: number, k: number) => {
    const [u, v] = span(d0, d1);
    use(m, H.concreteWet, 1.8 + hash(k, 8) * 0.15);
    extrude(m, T, u, v, cheap ? [[out, W - 0.8], [out, t], [0.05, t]] : chamfer(out, 0.05, W - 0.8, t, 0.02), { foot: W, uo: k * 1.3 });
  };
  solid(-STAIR_HEAD, 0, top + 0.02, 40);
  for (let i = 0; i < n - 1; i++) solid(i * going, (i + 1) * going + 0.01, top - (i + 1) * rise, i);
  solid(flight - going, len, low, 41);
  use(m, H.steel);
  const r = out + 0.06, w = cheap ? 0.04 : 0.028, seg = cheap ? 4 : 6;
  m.tube(P(-STAIR_HEAD + 0.1, r, top + 1), P(0, r, top + 1), w, w, seg);
  m.tube(P(0, r, top + 1), P(flight, r, low + 1), w, w, seg);
  m.tube(P(-STAIR_HEAD + 0.1, -0.05, top + 1), P(-STAIR_HEAD + 0.1, r, top + 1), w, w, seg);
  for (const d of [-STAIR_HEAD + 0.1, 0, flight / 2, flight]) { const y = top - (Math.max(0, d) / flight) * (top - low); m.tube(P(d, r, y - 0.2), P(d, r, y + 1), w, w, seg); }
  for (const d of [flight + 0.8, len - 0.8]) { bollard(m, P(d, out + 0.35, low), cheap); tyre(m, T, s + dir * d, out - 0.12, low - 0.05, cheap); }
}

function ladder(m: MeshBuilder, T: Track, s: number, top: number, W: number) {
  use(m, H.paint, [1.2, 0.85, 0.15]);
  const l = WALL - 0.14;
  for (const d of [-0.24, 0.24]) {
    m.tube(T.pos(s + d, l, W - 0.5), T.pos(s + d, l, top - 0.4), 0.025, 0.025, 5);
    for (const y of [W + 0.4, top - 0.5]) m.tube(T.pos(s + d, l, y), T.pos(s + d, WALL, y), 0.02, 0.02, 4);
  }
  for (let y = W + 0.15; y < top - 0.45; y += 0.3) m.tube(T.pos(s - 0.24, l, y), T.pos(s + 0.24, l, y), 0.016, 0.016, 4);
}

/** Modelled version of each waterfront railing. Water lies to the right of travel. */
export function rail(m: MeshBuilder, T: Track, s0: number, s1: number, y: number, kind: Exclude<Rail, 'none'>, cheap: boolean, end: boolean, inset = false, at?: number) {
  if (s1 - s0 < 0.5) return;
  const R = RAILS[kind], l = at ?? (inset ? 0.2 : 0.3), h = y + R.h;
  if (kind === 'iron' && !inset && at === undefined) { ironRail(m, T, s0, s1, y, cheap, end); return; }
  const plinth = R.plinth && !inset && at === undefined ? R.plinth : null, base = y + (plinth ? plinth[0] : 0);
  if (plinth) {
    const hw = plinth[1] / 2, c = Math.max(l, hw - 0.05), id = R.dark ? H.polished : H.stone, t = R.dark ? 1.6 : 1.15;
    if (cheap) { use(m, id, t); extrude(m, T, s0, s1, [[c - hw, y - 0.05], [c - hw, base], [c + hw, base], [c + hw, y - 0.05]], { foot: y, caps: end }); }
    else {
      use(m, H.mortar, 0.8, 0.6); extrude(m, T, s0, s1, [[c - hw + 0.02, y - 0.05], [c - hw + 0.02, base - 0.02], [c + hw - 0.02, base - 0.02], [c + hw - 0.02, y - 0.05]], { foot: y, caps: false });
      if (plinth[0] > 0.5) {
        // parapet: a recessed body under an overhanging cap
        course(m, T, s0, s1, chamfer(c - hw + 0.03, c + hw - 0.03, y - 0.05, base - 0.12, 0.01), H.ashlar, 1.5, { foot: y, tint: 1.15, seed: 4, ao: [0.7, 0.9, 0.9, 0.9, 0.9, 0.7] });
        course(m, T, s0, s1, chamfer(c - hw - 0.03, c + hw + 0.03, base - 0.12, base, 0.025, true), id, 1.5, { foot: y - 1, tint: t, seed: 5, half: true });
      } else course(m, T, s0, s1, chamfer(c - hw, c + hw, y - 0.05, base, 0.03), id, 1.5, { foot: y, tint: t, seed: 3, ao: [0.7, 1, 1, 1, 1, 0.7] });
    }
  }
  const metal = () => kind === 'baluster' ? use(m, H.paint, 1.6) : kind === 'iron' ? use(m, H.iron, 1.3) : use(m, H.steel, kind === 'pipe' ? 0.8 : 1);
  const lean = (v: number) => -((R.bow ? R.bow * Math.sin(Math.PI * Math.min(1, v / R.h) * 0.85) : 0) + (R.rake ? (R.rake * v) / R.h : 0));
  metal();
  if (cheap) {
    const c = l + lean(R.h);
    extrude(m, T, s0, s1, [[c, h - 0.1], [c, h], [c + 0.01, h], [c + 0.01, h - 0.1]], { caps: false });
    const b = y + R.bars[R.bars.length >> 1];
    extrude(m, T, s0, s1, [[c, b - 0.04], [c, b + 0.04], [c + 0.01, b + 0.04], [c + 0.01, b - 0.04]], { caps: false });
    return;
  }
  const c = l + lean(R.h);
  if (kind === 'slab' || kind === 'baluster') {
    const w = R.top[0] / 2;
    extrude(m, T, s0, s1, [[c - w, h - 0.05], [c - w, h - 0.01], [c - w + 0.01, h], [c + w - 0.01, h], [c + w, h - 0.01], [c + w, h - 0.05], [c - w, h - 0.05]], { caps: end });
  } else tube(m, T, s0, s1, c, h, 0.03, 6);
  if (kind === 'bowed') { use(m, H.timber, 1.1); extrude(m, T, s0, s1, [[c - 0.05, h + 0.01], [c - 0.04, h + 0.05], [c + 0.04, h + 0.05], [c + 0.05, h + 0.01]], { caps: end }); metal(); }
  const bars = kind === 'cable' ? [0.35, 0.5, 0.65, 0.8, 0.95] : kind === 'steel' ? [0.25, 0.45, 0.65, 0.85] : R.bars;
  for (const b of bars) tube(m, T, s0, s1, l + lean(b), y + b, kind === 'cable' ? 0.01 : kind === 'pipe' ? 0.022 : 0.014, 4);
  const U = units(s0, s1, kind === 'cable' ? 2.0 : R.gap);
  if (R.pickets) for (const [p, q] of U) {
    const n = Math.round((q - p) / 0.18);
    for (let i = 1; i < n; i++) { const o = T.pos(p + ((q - p) * i) / n, l, 0); m.tube([o[0], base, o[2]], [o[0], h - 0.04, o[2]], 0.012, 0.012, 3); }
  }
  const posts = U.map((u) => u[0]); if (end) posts.push(s1);
  for (const s of posts) {
    const q = T.at(s), k = Math.hypot(q[2], q[3]) || 1, nx = q[2] / k, nz = q[3] / k, tx = -nz, tz = nx;
    const P = (o: number, yy: number, t = 0) => [q[0] + nx * (l + o) + tx * t, yy, q[1] + nz * (l + o) + tz * t];
    const f = P(0, base);
    if (kind === 'pipe' || kind === 'baluster') {
      m.tube(f, [f[0], h, f[2]], 0.03, 0.03, 6);
      m.tube(f, [f[0], base + 0.03, f[2]], 0.07, 0.06, 6);
      continue;
    }
    lathe(m, f[0], base, f[2], [[0.08, 0], [0.07, 0.02], [0, 0.025]], 6);
    const b0 = base - y, hs = R.bow ? [b0, 0.4, 0.75, R.h] : [b0, R.h];
    for (let i = 0; i + 1 < hs.length; i++) {
      const A = hs[i], B = hs[i + 1], da = lerp(0.05, 0.025, A / R.h), db = lerp(0.05, 0.025, B / R.h), w = 0.015, oa = lean(A), ob = lean(B);
      const uv = [0, A, 0.1, A, 0.1, B, 0, B];
      for (const sg of [-1, 1]) {
        quad(m, P(oa - da, y + A, sg * w), P(oa + da, y + A, sg * w), P(ob + db, y + B, sg * w), P(ob - db, y + B, sg * w), tx * sg, 0, tz * sg, uv);
        quad(m, P(oa + sg * da, y + A, -w), P(oa + sg * da, y + A, w), P(ob + sg * db, y + B, w), P(ob + sg * db, y + B, -w), nx * sg, 0, nz * sg, uv);
      }
    }
  }
}
