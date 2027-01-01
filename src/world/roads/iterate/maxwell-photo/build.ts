// Lays the photographic streetscape behind the race edge on Banda Street, Maxwell Road and the end of Cross Street.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import { getBuildingIndex } from '../../../buildings/api';
import type { CrowdSpot } from '../../../crowds/api';
import { Route } from '../../../lookdev/photo/core/route';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { addClearance, plant, registry, trunksNear, type PlantSpec, type ResolvedPlant } from '../../../vegetation/api';
import type { Roads } from '../../sim/api';
import { openFit } from '../maxwell-fit/fit';
import { ATLAS } from './atlas';
import { Frame, Geo, Rng, add, mul, noise, norm, sub, toned, type Surf, type V } from './geo';
import { BANDA, BOLLARDS, DIVIDER, EDGES, GUARDED, PROPS, RAILS, SPANS, TREES, VERGES, WALKS, WATCHED, type Ground, type Verge } from './layout';
import { loadAtlas, photoMaterial, tune } from './material';
import type { Variant } from './plan';
import { bed, drift, sample, type Station } from './plants';
import { M, bollard, cabinet, discSign, edging, ends, face, floor, nameSign, plateSign, railing, signpost, slab, stakes, wall } from './props';

export const OWNER = 'roads-it:maxwell-photo';
type XZ = [number, number];
export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

const CELL = 70;
/** Top of the kit's plinth, which stays. */
const PLINTH = 0.25;
/** Height of the planter wall above the plinth. */
const WALL = 0.45;
const GROUND: Record<Ground, Surf> = { mulch: M.mulch, grass: M.grass, sparse: M.sparse, brick: M.brick, tiles: M.tiles, concrete: M.concrete, paving: M.paving };

export async function buildStreetscape(ctx: WorldContext, race: RaceSession, t: Track, variant: Variant): Promise<Live | null> {
  const t0 = performance.now();
  const ts = ctx.services.get<Trackside>('trackside');
  const buf = await assetIO.tryRead(ATLAS);
  if (!buf || !ts?.cut) return null;
  const map = await loadAtlas(buf, Math.min(16, ctx.renderer.capabilities.getMaxAnisotropy()));
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const closure = ctx.services.get<{ occupies?(x: number, y: number, z: number): boolean }>('edgeView');
  const blds = getBuildingIndex();
  const routes = SPANS.map(([a, b]) => new Route(t, a, b));
  const R = (s: number) => (s < 1700 ? routes[0]! : routes[1]!);
  const y0 = routes[0]!.point(1100)[1];
  const rich = ctx.quality.tier !== 'medium', railed = variant === 'railed';
  const undo: (() => void)[] = [() => map.dispose()];
  const band = { minY: y0 - 2, maxY: y0 + 6 };

  const out = (s: number, side: number, o: number, h = 0): V => { const r = R(s); return r.point(s, side * (r.edge(s, side) + o), h); };
  const outDir = (s: number, side: number): V => { const d = sub(out(s, side, 1), out(s, side, 0)); return norm([d[0], 0, d[2]]); };
  const fwd = (s: number): V => { const d = sub(R(s).point(s + 1), R(s).point(s - 1)); return norm([d[0], 0, d[2]]); };
  const locate = (x: number, z: number) => {
    const r = x < -600 ? routes[0]! : routes[1]!, l = r.locate(x, z);
    return l && l.s > r.s0 - 20 && l.s < r.s1 + 20 ? { s: l.s, side: l.lateral > 0 ? 1 : -1, o: Math.abs(l.lateral) - l.edge, y: l.y } : null;
  };
  const ground = (x: number, z: number) => { const h = roads?.surfaceAt(x, z, y0)?.y ?? ctx.world.groundHeight(x, z); return Math.abs(h - y0) < 0.8 ? h : y0; };
  const solid = (x: number, z: number, r = 0.2, h = 1.5) => !!blds?.resolveCircle(x, y0 + 0.3, z, r, h).hit;
  const branch = t.data.paths.findIndex((p) => p.id === 'arcade');
  /** Metres outside the arcade branch. */
  const offBranch = (x: number, z: number) => (branch > 0 && x < -900 ? t.locateOn(branch, x, y0, z).outside : 99);
  const kindAt = (x: number, z: number) => roads?.surfaceKind(x, z, y0) ?? '';

  // ---- what already stands here
  const fixed: [number, number, number][] = [];
  const cues: { s: number; side: number }[] = [];
  const posts = (ts.edgeCover?.posts ?? []).filter((p) => locate(p.x, p.z));
  for (const p of posts) fixed.push([p.x, p.z, 0.5]);
  for (const f of ts.footprints ?? []) if (f.kind) { const l = locate(f.x, f.z); if (l) { fixed.push([f.x, f.z, Math.min(f.r, 1)]); if (f.kind !== 'lamp') cues.push(l); } }
  const pieces = ts.group.getObjectByName('chinatown-set-pieces');
  const seen = new Set<number>();
  for (const name of ['event-sweep', 'event-start', 'arcade-yard', 'arcade']) {
    const P = (pieces?.getObjectByName(name) as THREE.Mesh | undefined)?.geometry.attributes.position;
    if (!P) continue;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (y < y0 + 0.2 || y > y0 + 2.5 || !((x < -880 && x > -1090 && z > 150 && z < 410) || (x > -400 && x < -250 && z > 130 && z < 240))) continue;
      const c = (Math.round(x) + 4096) * 8192 + Math.round(z) + 4096;
      if (seen.has(c)) continue;
      seen.add(c); fixed.push([x, z, 0.6]);
    }
  }
  const trunks: [number, number, number][] = [];
  for (const [a, b] of SPANS) for (let s = a; s < b + 40; s += 50) {
    const p = R(a).point(Math.min(s, b));
    for (const q of trunksNear(p[0], p[2], 45)) if (!trunks.some(([x, z]) => x === q.x && z === q.z)) trunks.push([q.x, q.z, Math.max(0.4, q.radius)]);
  }
  const near = (l: [number, number, number][], x: number, z: number, r: number) => l.some(([a, b, c]) => Math.abs(a - x) < c + r && Math.hypot(a - x, b - z) < c + r);
  const blocked = (x: number, z: number, r: number) => !!closure?.occupies?.(x, y0 + 0.5, z) || near(fixed, x, z, r) || near(trunks, x, z, r);

  // Spectators: the kit's lines, the track's loose groups and the places derived onlookers gather.
  const fans: { s: number; side: number; o: number }[] = [];
  for (const p of (pieces?.userData.fans ?? []) as CrowdSpot[]) { const l = locate(p.pos.x, p.pos.z); if (l && l.o < 8) fans.push(l); }
  for (const a of ts.spectators ?? []) for (const row of a.rows) for (const p of row.points) { const l = locate(p.x, p.z); if (l && l.o < 8) fans.push(l); }
  for (const [a, b, side, o] of WATCHED) for (let s = a; s <= b; s += 2) fans.push({ s, side, o });
  /** Distance out to the nearest spectator beside s, or Infinity. */
  const crowdAt = (s: number, side: number, reach = 2.5) => { let o = Infinity; for (const f of fans) if (f.side === side && Math.abs(f.s - s) < reach) o = Math.min(o, f.o); return o; };

  // ---- the boundary along the edge: a railing wherever spectators stand, on corners and at crossings
  const inRun = (l: [number, number, number][], s: number, side: number) => l.some(([a, b, d]) => d === side && s > a && s < b);
  const bounds = EDGES.map(([a, b, side]) => {
    const on: boolean[] = [];
    for (let s = a; s < b; s++) on.push(railed || inRun(GUARDED, s + 0.5, side) || crowdAt(s + 0.5, side, 3) < 7);
    // Close short stretches of wall.
    for (let i = 0; i < on.length;) {
      let j = i; while (j < on.length && on[j] === on[i]) j++;
      if (!on[i] && j - i < 6) on.fill(true, i, j);
      i = j;
    }
    return { a, b, side: side as number, on };
  });
  /** How far planting rises behind a planter wall at s. */
  const lift = (s: number, side: number) => {
    if (railed) return 0;
    const r = bounds.find((q) => q.side === side && s >= q.a && s < q.b);
    if (!r) return 0;
    let k = 0;
    for (let d = -1; d <= 1; d++) if (r.on[Math.floor(s - r.a) + d] === false) k++;
    return (k / 3) * 0.6;
  };

  // ---- cells
  const cells = new Map<number, { near: Geo; far: Geo }>();
  const cell = (s: number) => { const k = Math.floor(s / CELL); let c = cells.get(k); if (!c) { cells.set(k, (c = { near: new Geo(), far: new Geo() })); c.near.drift = c.far.drift = drift; } return c; };
  const both = (s: number, f: Frame | null, draw: (g: Geo, far: boolean) => void) => {
    const c = cell(s);
    for (const [g, far] of [[c.near, false], [c.far, true]] as const) { if (f) g.f = f; draw(g, far); }
  };
  const cellsOf = (a: number, b: number, draw: (c0: number, c1: number) => void) => {
    for (let c0 = a; c0 < b - 0.01;) {
      let c1 = Math.min(b, (Math.floor((c0 + 0.01) / CELL) + 1) * CELL);
      if (b - c1 < 6) c1 = b;
      draw(c0, c1); c0 = c1;
    }
  };

  const unplant = (ring: XZ[]) => { const h = addClearance({ polygon: ring, affects: 'understory', clearGrass: false, margin: 0.3 }); undo.push(() => h.remove()); };
  const mask = (ring: XZ[]) => ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['furniture'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  const strip = (a: number, b: number, side: number, o0: number, o1: number | ((s: number) => number)): XZ[] => {
    const r = R(a), O = typeof o1 === 'number' ? () => o1 : o1;
    return side > 0 ? r.ring(a, b, (s) => r.edge(s, 1) + o0, (s) => r.edge(s, 1) + O(s), 4) : r.ring(a, b, (s) => -r.edge(s, -1) - O(s), (s) => -r.edge(s, -1) - o0, 4);
  };
  const placed: string[] = [];
  const step = rich ? 0.45 : 0.7, farStep = 2;

  /** Stations from a to b; widths and heights may vary along the run. Level is `y` above the route. */
  const stations = (a: number, b: number, side: number, o: number, w: number | ((s: number) => number), h: number | ((s: number) => number), st: number, y: number | ((s: number) => number)): Station[] => {
    const n = Math.max(1, Math.ceil((b - a) / st)), list: Station[] = [];
    const val = (v: number | ((s: number) => number), s: number) => (typeof v === 'number' ? v : v(s));
    let d = a, prev: V | null = null;
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n, dir = outDir(s, side), p = out(s, side, o);
      p[1] += val(y, s);
      if (prev) d += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
      prev = p;
      list.push({ at: (x, yy) => [p[0] + dir[0] * x, p[1] + yy, p[2] + dir[2] * x], out: dir, d, width: val(w, s), height: val(h, s) });
    }
    return list;
  };
  /** Free depth behind `o` at s. */
  const room = (s: number, side: number, o: number, max: number, overRoad: boolean, things = true) => {
    for (let e = 0; e <= max + 0.01; e += 0.4) {
      const p = out(s, side, o + e);
      if (solid(p[0], p[2]) || (s > 950 && s < 1120 && offBranch(p[0], p[2]) < 0.6) || closure?.occupies?.(p[0], y0 + 0.5, p[2])) return e - 0.4;
      if (things && o + e > 2.2 && near(fixed, p[0], p[2], 0) && !posts.some((q) => Math.hypot(q.x - p[0], q.z - p[2]) < 1.5)) return e - 0.4;
      if (!overRoad && o + e > 1.2) { const k = kindAt(p[0], p[2]); if (k === 'road' || k === 'junction') return e - 0.4; }
    }
    return max;
  };
  /** Level of the ground above the route along a run. */
  const level = (s: number, side: number, o: number) => { const p = out(s, side, o); return ground(p[0], p[2]) - p[1]; };

  // Surfaces laid so far, for seating furniture.
  const laid: { s0: number; s1: number; side: number; o0: number; o1: number; y: number; bed: boolean }[] = [];
  const seat = (s: number, side: number, o: number): V => {
    const p = out(s, side, o), q = laid.find((l) => l.side === side && s >= l.s0 && s <= l.s1 && o >= l.o0 && o <= l.o1);
    p[1] = q ? p[1] + q.y : ground(p[0], p[2]);
    return p;
  };

  // ---- furniture spots first, so planting leaves room
  const spots: { p: (typeof PROPS)[number]; s: number }[] = [];
  const holes: { s0: number; s1: number; side: number }[] = [];
  for (const p of PROPS) {
    const half = p.kind === 'dir' ? 1.1 : p.kind === 'cab' ? 0.7 : 0.3;
    for (const ds of [0, 1, -1, 2, -2, 3, -3]) {
      const s = p.s + ds, q = out(s, p.side, p.at);
      if (blocked(q[0], q[2], half * 0.6) || solid(q[0], q[2], 0.3) || offBranch(q[0], q[2]) < 0.6) continue;
      if (p.kind === 'cab' && crowdAt(s, p.side, half + 0.6) < p.at + 1) continue;
      spots.push({ p, s });
      if (p.kind === 'cab') holes.push({ s0: s - 1, s1: s + 1, side: p.side });
      break;
    }
  }

  const fit = openFit({ ctx, t, ts, y0, rich, railed, out, outDir, fwd, locate, ground, solid, offBranch, kindAt, blocked, crowdAt, both, stations, room, level, seat, strip, unplant, mask, fans, cues, trunks, fixed, laid, holes, placed, undo });

  // ---- paved footways
  for (const [a, b, side, o, w, g0, tactile] of WALKS) {
    const W = (s: number) => Math.max(0.8, room(s, side, o, w, true, false));
    const lv = level((a + b) / 2, side, o + 1), y = fit?.low(lv) ?? Math.max(0.12, Math.min(PLINTH, lv + 0.06));
    fit?.walk(a, b, side, o, y, GROUND[g0]);
    const st = stations(a, b, side, o, W, 0, 1.5, y);
    // Ease sudden steps in width.
    for (let i = 1; i < st.length; i++) st[i]!.width = Math.min(st[i]!.width, st[i - 1]!.width + 1.5);
    for (let i = st.length - 2; i >= 0; i--) st[i]!.width = Math.min(st[i]!.width, st[i + 1]!.width + 1.5);
    both(a, null, (g) => { slab(g, GROUND[g0], st, 0); if (tactile) floor(g, M.tactile, st, 0.15, 0.6, 0.012); });
    laid.push({ s0: a, s1: b, side, o0: o, o1: o + w, y, bed: false });
    unplant(strip(a, b, side, o, o + w));
  }

  // ---- planted verges
  let metres = 0;
  const verge = (V0: Verge) => {
    const o = V0.at ?? 0.3, side = V0.side, rise = V0.rise ?? 0.12, back = o > 2 || !!V0.full;
    // Depth available every metre.
    const prof: number[] = [];
    for (let s = V0.s0; s <= V0.s1 + 0.01; s += 1) {
      let d = room(s, side, o, V0.depth + 0.4, !!V0.overRoad);
      d = Math.min(V0.depth, d);
      const c = crowdAt(s, side, 2);
      if (back && !V0.full && c < o + d + 0.4 && c > o - 0.5) d = 0;
      prof.push(d);
    }
    const minD = Math.min(1.0, V0.depth * 0.7);
    let i0 = -1;
    const runs: [number, number][] = [];
    for (let i = 0; i <= prof.length; i++) {
      const ok = i < prof.length && prof[i]! >= minD;
      if (ok && i0 < 0) i0 = i; else if (!ok && i0 >= 0) { if (i - 1 - i0 >= 3) runs.push([i0, i - 1]); i0 = -1; }
    }
    for (const [ia, ib] of runs) {
      const a = V0.s0 + ia, b = V0.s0 + ib, seed = Math.round(a * 7 + o * 3 + side), rng = new Rng(seed);
      const sm = prof.slice(ia, ib + 1).map((_, k, arr) => Math.min(...arr.slice(Math.max(0, k - 2), k + 3)));
      const D = (s: number) => {
        const u = Math.min(sm.length - 1.001, Math.max(0, s - a)), i = Math.floor(u), d = sm[i]! + (sm[i + 1]! - sm[i]!) * (u - i);
        const tp = V0.taper ?? 0;
        if (!tp) return d;
        const e = Math.min(1, Math.min(s - a, b - s) / tp);
        return d * (0.25 + 0.75 * Math.sqrt(1 - (1 - e) ** 2));
      };
      let base = -1;
      for (let s = a; s <= b; s += 3) base = Math.max(base, level(s, side, o + 0.8));
      const y = (o < 0.4 ? fit?.low(base) : undefined) ?? Math.max(rise, Math.min(0.4, base + 0.05));
      const inset = V0.edged ? 0.15 : 0;
      cellsOf(a, b, (c0, c1) => both(c0 + 0.1, null, (g, far) => {
        const st = stations(c0, c1, side, o, D, 0, far ? 3 : V0.taper ? 0.8 : 1.5, y);
        floor(g, GROUND[V0.ground], st, 0, (q) => q.width, 0, 0.8, 0.9, 0.05);
        if (!railed && o <= 2 && !V0.full) {
          // Soil banked up behind the planter wall.
          const up = stations(c0, c1, side, o, D, (q) => lift(q, side) * 0.6, far ? 3 : 1, y);
          if (up.some((q) => q.height > 0)) {
            const soil = up.map((q) => ({ ...q, at: (x: number, yy: number) => q.at(x, yy + q.height) }));
            floor(g, GROUND[V0.ground], soil, 0, (q) => q.width, 0, 0.8, 0.9, 0.05);
            face(g, M.render, soil, (q) => q.width, -0.3, 0, 1);
          }
        }
        face(g, M.render, st, 0, -0.6, 0, -1); face(g, M.render, st, (q) => q.width, -0.6, 0, 1);
        ends(g, M.render, st, -0.6, 0);
        if (V0.edged) { edging(g, st, () => 0, 0.15, 0.08, far, seed); edging(g, st, (q) => q.width - 0.15, 0.15, 0.08, far, seed + 1); }
        else if (V0.walk) edging(g, st, (q) => q.width - 0.1, 0.12, 0.04, far, seed);
      }));
      laid.push({ s0: a, s1: b, side, o0: o, o1: o + V0.depth, y, bed: true });
      fit?.run(V0, a, b, o, y, D);
      // Where spectators stand in the verge, the soil gives way to a paved bay.
      if (!back) {
        let p0 = -1;
        const bay = (p1: number) => {
          if (p0 >= 0 && p1 - p0 >= 1) both(p0, null, (g) => floor(g, V0.walk ? GROUND[V0.walk[0]] : M.paving, stations(p0, p1, side, o, D, 0, 1, y), 0.95, (q) => q.width, 0.055));
          p0 = -1;
        };
        for (let q = a; q <= b; q += 0.5) { const busy = crowdAt(q, side, 1.2) < o + D(q) + 0.3; if (busy && p0 < 0) p0 = q; else if (!busy) bay(q - 0.5); }
        bay(b);
      }
      const ring = strip(a, b, side, o - 0.1, (s) => o + D(s) + 0.2);
      unplant(ring); mask(ring);
      metres += b - a;
      placed.push(`v${a | 0}-${b | 0}${side > 0 ? 'L' : 'R'}`);

      V0.layers.forEach((L, li) => {
        let s = a + (V0.taper ? V0.taper * (li ? 0.8 : 0.4) : 0.15) + (li ? rng.r(0, 1) : 0);
        const end = b - (V0.taper ? V0.taper * (li ? 0.8 : 0.4) : 0.15);
        let k = Math.floor(rng.f() * L.kinds.length);
        while (s < end - 1) {
          let e = L.len ? Math.min(end, s + rng.r(...L.len)) : end;
          if (end - e < 1.5) e = end;
          const kind = L.kinds[k++ % L.kinds.length]!, hk = rng.r(0.9, 1.1), bs = seed + k * 13 + li;
          // Break around furniture and where the verge narrows.
          let p0 = -1;
          const flush = (p1: number) => {
            if (p0 >= 0 && p1 - p0 >= 1.2) {
              const w0 = L.w0 + inset * 0.5;
              const W = (q: number) => Math.max(0.3, Math.min(L.w1, D(q) - 0.08 - inset * 0.5, back ? 99 : Math.max(w0 + 0.5, crowdAt(q, side, 1.4) - o - 0.5)) - w0);
              const H = (q: number) => {
                const c = crowdAt(q, side, 3);
                let h = L.h * hk * (railed && !back && s > 1080 ? 1.15 : 1) * (1 + noise(q * 0.15, li + side * 5) * 0.08);
                if (!back && c < o + L.w1 + 0.3) h = Math.min(h, 0.4);
                if (!back && c > o && c < o + 6) h = Math.min(h, 0.6);
                return h;
              };
              cellsOf(p0, p1, (c0, c1) => both(c0 + 0.1, null, (g, far) => bed(g, stations(c0, c1, side, o + w0, W, H, far ? farStep : step, railed || o > 2 ? y - 0.02 : (q) => y - 0.02 + (V0.full ? 0 : lift(q, side) * 0.6)), { kind, far, seed: bs })));
            }
            p0 = -1;
          };
          for (let q = s; q <= e + 0.01; q += 0.5) {
            const c = back ? Infinity : crowdAt(q, side, 1.4);
            const ok = D(q) - L.w0 > Math.min(0.5, (L.w1 - L.w0) * 0.6) && (li === 0 ? c > o + 0.6 : c > o + L.w1 + 0.3) && (back ? !fit?.gap(q, side, o) : !holes.some((h) => h.side === side && q > h.s0 && q < h.s1));
            if (ok && p0 < 0) p0 = q; else if (!ok) flush(q - 0.5);
          }
          flush(e);
          s = e + (L.gap ? rng.r(...L.gap) : 0);
        }
      });

      if (V0.walk) {
        const [wg, ww] = V0.walk;
        // The footway follows the back of the verge wherever there is room.
        let p0 = -1;
        const flush = (p1: number) => {
          if (p0 >= 0 && p1 - p0 >= 4) {
            const n = Math.ceil((p1 - p0) / 1.5), st: Station[] = [];
            for (let i = 0; i <= n; i++) {
              const q = p0 + ((p1 - p0) * i) / n, dir = outDir(q, side), p = out(q, side, o + D(q));
              p[1] += Math.max(0.06, Math.min(y - 0.04, level(q, side, o + D(q) + 1) + 0.06));
              st.push({ at: (x, yy) => [p[0] + dir[0] * x, p[1] + yy, p[2] + dir[2] * x], out: dir, d: q, width: ww, height: 0 });
            }
            both(p0, null, (g) => slab(g, GROUND[wg], st, 0));
            unplant(strip(p0, p1, side, o + V0.depth - 0.5, o + V0.depth + ww));
          }
          p0 = -1;
        };
        for (let q = a; q <= b; q += 1) {
          const ok = room(q, side, o + D(q), ww, true, false) >= ww - 0.01;
          if (ok && p0 < 0) p0 = q; else if (!ok) flush(q - 1);
        }
        flush(b);
      }
    }
  };
  // The track's own hedge rows give way inside these verges.
  for (const l of [...registry.plants] as ResolvedPlant[][]) {
    const q = l[0];
    if (!q || (q.species !== 'hedge-low' && q.species !== 'bed-layered')) continue;
    const w = locate(q.x, q.z);
    if (w && w.o > 2 && w.o < 6 && VERGES.some((v) => v.side === w.side && w.s > v.s0 - 3 && w.s < v.s1 + 3)) {
      registry.plants.delete(l); registry.version++;
      undo.push(() => { registry.plants.add(l); registry.version++; });
    }
  }
  for (const v of fit ? fit.verges(VERGES) : VERGES) verge(v);
  const islandTrees: V[] = [];

  // ---- the Banda Street island, along the outer edge where the arcade branch leaves
  if (branch > 0) {
    const line: { p: V; dir: V; s: number }[] = [];
    for (let s = BANDA.s0; s <= BANDA.s1; s += 1) {
      let e = 0;
      while (e < 30) { const q = out(s, 1, e); if (e > 0.6 && offBranch(q[0], q[2]) > 0.7) break; e += 0.25; }
      line.push({ p: out(s, 1, e), dir: outDir(s, 1), s });
    }
    // Smooth the line and turn each station square to it.
    const sm = line.map((_, i) => { const w = line.slice(Math.max(0, i - 2), i + 3); return mul(w.reduce((a, q) => add(a, q.p), [0, 0, 0] as V), 1 / w.length); });
    // Keep clear of the parked cars of the authored stretch.
    const L = Math.hypot(0.87, 0.49), nx = 0.87 / L, nz = 0.49 / L;
    const inLot = (x: number, z: number) => { const dx = x + 1012, dz = z - 200, u = dx * nz - dz * nx, w = dx * nx + dz * nz; return (w > -9 && u > -7.5) || (w > -3 && u > -15.5); };
    const n = sm.length, D: number[] = [], dirs: V[] = [];
    for (let i = 0; i < n; i++) {
      const f = norm(sub(sm[Math.min(n - 1, i + 2)]!, sm[Math.max(0, i - 2)]!)), dir: V = [f[2], 0, -f[0]];
      dirs.push(dir);
      let d = 0;
      for (; d < BANDA.depth; d += 0.25) { const q = add(sm[i]!, dir, d); if (inLot(q[0], q[2]) || near(fixed, q[0], q[2], 0.3)) break; }
      const e = Math.min(1, Math.min(i, n - 1 - i) / 4);
      D.push(Math.max(0.6, d) * (0.3 + 0.7 * Math.sqrt(1 - (1 - e) ** 2)));
    }
    const y = 0.16;
    const run = (i0: number, i1: number, w0: number, w1: number, h: number, every = 1): Station[] => {
      const list: Station[] = []; let d = 0;
      for (let i = i0; i <= i1; i += every) {
        const p = add(sm[i]!, dirs[i]!, w0); p[1] = y0 + y;
        if (i > i0) d += Math.hypot(sm[i]![0] - sm[i - every]![0], sm[i]![2] - sm[i - every]![2]);
        const dir = dirs[i]!;
        list.push({ at: (x, yy) => [p[0] + dir[0] * x, p[1] + yy, p[2] + dir[2] * x], out: dir, d, width: Math.max(0.3, Math.min(w1, D[i]!) - w0), height: h });
      }
      return list;
    };
    const all = run(0, n - 1, 0, 99, 0);
    fit?.island(all, run);
    if (!fit) both(BANDA.s0, null, (g, far) => {
      floor(g, M.grass, all, 0, (q) => q.width, 0, 0.9, 1, 0.04);
      edging(g, all, () => 0, 0.16, 0.03, far, 91, M.render, true);
      face(g, M.render, all, (q) => q.width, -0.5, 0, 1); ends(g, M.render, all, -0.5, 0);
      floor(g, toned(M.concrete, 1.6), run(2, n - 3, 1.9, 3.7, 0), 0, (q) => q.width, 0.05);
      bed(g, run(n - 15, n - 4, 0.3, 1.8, 0.9, far ? 2 : 1), { kind: 'ixora', far, seed: 5, tone: 0.9 });
      bed(g, run(5, 12, 0.35, 1.75, 0.8, far ? 2 : 1), { kind: 'ixora', far, seed: 6, tone: 0.9 });
      bed(g, run(6, n - 6, 3.9, 5.3, 0.95, far ? 2 : 1), { kind: 'clip', far, seed: 7, tone: 0.85 });
      const q = all[16]!, p = q.at(1.1, 0), f = fwd(BANDA.s0 + 16), dir = norm(add(mul(q.out, -1), f, -2.2));
      g.f = Frame.facing(p, dir[0], dir[2]);
      plateSign(g, 'park', 0.6, 0.75, 2.1, far);
    });
    unplant([...all.map((q) => q.at(0, 0)), ...[...all].reverse().map((q) => q.at(q.width, 0))].map((p) => [p[0], p[2]] as XZ));
    for (const i of fit ? [] : [10, 22]) if (i < n - 3) { const p = add(sm[i]!, dirs[i]!, 1.1); islandTrees.push([p[0], y0 + y - 0.05, p[2]]); }
    placed.push(`banda${Math.round(Math.max(...D) * 10) / 10}`);
  }

  // ---- the concrete divider right of Maxwell Road, hedged at its far end
  {
    const { s0, s1, width, hedge, y = 0.32 } = (fit?.dividerSpan ?? DIVIDER) as typeof DIVIDER & { y?: number }, off: number[] = [];
    for (let s = s0; s <= s1; s++) {
      let e = 0.3;
      while (e < 6) { const q = out(s, -1, e); if (offBranch(q[0], q[2]) > 0.25) break; e += 0.1; }
      off.push(e);
    }
    const line = (a: number, b: number, inset: number, h: number, y: number): Station[] => {
      const list: Station[] = [];
      for (let s = a; s <= b; s++) {
        const i = s - s0, e = Math.max(...off.slice(Math.max(0, i - 2), i + 3)), dir = outDir(s, -1), p = out(s, -1, e + inset, y);
        const nose = Math.min(1, (s - s0) / 2.5), w = width * (0.4 + 0.6 * nose);
        list.push({ at: (x, yy) => [p[0] + dir[0] * x, p[1] + yy, p[2] + dir[2] * x], out: dir, d: s, width: w - inset * 2, height: h });
      }
      return list;
    };
    const top = toned(M.concrete, 1.9);
    both(s0, null, (g, far) => {
      const st = line(s0, s1, 0, 0, y);
      slab(g, top, st, 0);
      if (!fit?.edged) edging(g, st, () => 0, 0.16, 0.02, far, 77, M.render, true);
      edging(g, st, (q) => q.width - 0.16, 0.16, 0.02, far, 79);
      floor(g, M.mulch, line(hedge, s1, 0.2, 0, y), 0, (q) => q.width, 0.01);
      bed(g, line(hedge, s1, 0.2, 0.7, y - 0.02), { kind: 'clip', far, seed: 78 });
    });
    fit?.divider(line(s0, s1, 0, 0, y));
    metres += s1 - s0;
    placed.push(`divider${s0}`);
  }

  // ---- furniture
  for (const { p, s } of spots) {
    const d = outDir(s, p.side), f = fwd(s), dir = norm(add(mul(d, -1), f, -(p.turn ?? 0) * 2.2));
    const fr = Frame.facing(seat(s, p.side, p.kind === 'cab' ? p.at - 0.25 : p.at), dir[0], dir[2]);
    placed.push(`${p.kind}@${s}${p.side > 0 ? 'L' : 'R'}`);
    both(s, fr, (g, far) => {
      switch (p.kind) {
        case 'cab': return cabinet(g, p.tile ?? 'cab1', 1.0, 1.2, 0.55, far, 0xa8aaa6);
        case 'dir': return signpost(g, far);
        case 'name': return nameSign(g, p.tile ?? 'n_maxwell', far);
        case 'disc': return discSign(g, p.tile ?? 'nowalk', far, p.above);
        case 'park': return plateSign(g, 'park', 0.6, 0.75, 2.1, far);
        default: { const never: never = p.kind; return never; }
      }
    });
  }
  for (const [a, b, side, o] of BOLLARDS) {
    const m = Math.max(2, Math.round((b - a) / 1.6));
    for (let i = 0; i < m; i++) {
      const s = a + ((b - a) * (i + 0.5)) / m, p = seat(s, side, o);
      if (blocked(p[0], p[2], 0.1) || laid.some((l) => l.bed && l.side === side && s > l.s0 && s < l.s1 && o < l.o1)) continue;
      both(s, new Frame(p, fwd(s), outDir(s, side)), (g, far) => bollard(g, 0, 0, far));
    }
  }
  for (const [a, b, side, o] of RAILS) {
    const y = seat((a + b) / 2, side, o)[1] - out((a + b) / 2, side, o)[1];
    both(a, null, (g, far) => railing(g, stations(a, b, side, o, 0.3, 1, 2, y), far, 0, 0, 1.0));
  }

  // ---- young trees
  const trees: PlantSpec[] = islandTrees.map((p, i) => ({ species: 'young-street-tree', position: p, height: 5.5 + i * 0.5, crown: 3 }));
  const rng = new Rng(1100);
  for (const [a, b, side, o, gap, species, h, staked] of TREES) for (let s0 = a; s0 <= b; s0 += gap * rng.r(0.85, 1.15)) {
    for (const ds of [0, 1.5, -1.5, 3]) {
      const s = s0 + ds, p = seat(s, side, o);
      if (!laid.some((l) => l.bed && l.side === side && s > l.s0 + 1 && s < l.s1 - 1 && o > l.o0 && o < l.o1)) continue;
      if (blocked(p[0], p[2], 0.8) || solid(p[0], p[2], 1, 5) || near(trunks, p[0], p[2], 3.5) || offBranch(p[0], p[2]) < 1.2) continue;
      if (cues.some((q) => q.side === side && s > q.s - 12 && s < q.s + 2.5)) continue;
      if (crowdAt(s, side, 2) < o + 1.2 || spots.some((q) => q.p.side === side && Math.abs(q.s - s) < 2.5 && Math.abs(q.p.at - o) < 1.5)) continue;
      if (fans.some((f) => f.side === side && f.s > s && f.s < s + 6 && f.o > o && f.o < o + 3)) continue;
      trunks.push([p[0], p[2], 0.4]);
      trees.push({ species, position: [p[0], p[1] - 0.1, p[2]], height: h * rng.r(0.9, 1.15), crown: h * 0.5 });
      if (staked) both(s, null, (g, far) => stakes(g, p, Math.round(s * 10), far));
      break;
    }
  }
  fit?.build(trees);
  if (trees.length) { const h = plant(trees); undo.push(() => h.remove()); }

  // ---- the kit's railing gives way above its plinth
  const signs = posts.filter((p) => p.sign);
  const cuts: (() => void)[] = [];
  for (const r of routes) {
    const cut: TracksideCut = {
      layers: ['solid', 'detail', 'fence'], box: r.box.clone().expandByScalar(16),
      hit: (x, y, z) => {
        if (y < y0 + PLINTH + 0.02 || y > y0 + 2.2) return false;
        const l = locate(x, z);
        return !!l && y > l.y + PLINTH + 0.02 && y < l.y + 1.3 && l.o > -0.1 && l.o < 0.5 && inRun(EDGES, l.s, l.side) && !signs.some((p) => Math.hypot(p.x - x, p.z - z) < 0.4);
      },
    };
    cuts.push(ts.cut(cut));
  }
  undo.push(() => cuts.forEach((c) => c()));
  for (const { a, b, side, on } of bounds) {
    const kept = (i: number) => !!fit?.edged && fit.covered(out(a + i + 0.5, side, 0));
    for (let i = 0; i < on.length;) {
      if (kept(i)) { i++; continue; }
      let j = i; while (j < on.length && on[j] === on[i] && !kept(j)) j++;
      const rail = on[i];
      const c0 = a + i, c1 = Math.min(b, a + j);
      if (fit?.open && rail) {
        const line = stations(c0, c1, side, 0, 0.3, 1, 1, 0), end = line[line.length - 1]!.d;
        fit.open.line({ side, d0: c0, d1: end, at: (d) => sample(line, d), ground: () => PLINTH, bed: (d) => laid.some((l) => l.bed && l.side === side && l.o0 < 0.6 && d >= l.s0 && d <= l.s1),
          barred: (p, q) => (g, far) => railing(g, stations(p, q, side, 0, 0.3, 1, far ? 4 : 2, 0), far, 0.15, PLINTH, 0.8) });
        i = j; continue;
      }
      cellsOf(a + i, Math.min(b, a + j), (c0, c1) => both(c0 + 0.1, null, (g, far) => {
        const st = stations(c0, c1, side, 0, 0.3, 1, far ? 4 : 2, 0);
        if (rail) railing(g, st, far, 0.15, PLINTH, 0.8); else wall(g, st, far, PLINTH, WALL);
      }));
      i = j;
    }
  }

  fit?.open?.draw(cell);

  // ---- meshes
  const mat = photoMaterial(map); undo.push(() => mat.dispose());
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';
  const mesh = (g: Geo, cast: boolean) => {
    const geo = g.build(), m = new THREE.Mesh(geo, mat);
    m.name = 'roads-it-maxwell-photo'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = cast && !!ctx.quality.shadows; m.userData.shadowCascades = 1; m.userData.noReflection = true;
    root.add(m); undo.push(() => geo.dispose());
    return m;
  };
  let tris = 0, farTris = 0;
  const byCell = new Map<number, { near: THREE.Mesh; far: THREE.Mesh }>();
  const live = [...cells].filter(([, c]) => c.near.tris).map(([k, c]) => {
    tris += c.near.tris; farTris += c.far.tris;
    const n = mesh(c.near, rich), f = mesh(c.far, false);
    byCell.set(k, { near: n, far: f });
    return { near: n, far: f, box: n.geometry.boundingBox! };
  });
  if (fit?.open) undo.push(fit.open.bind(cells, byCell, (s) => Math.floor(s / CELL)));
  race.root.add(root);
  const reach = rich ? 90 : 55;
  const update = (cam: THREE.Camera) => {
    for (const l of live) { const d = l.box.distanceToPoint(cam.position); l.near.visible = d < reach; l.far.visible = d >= reach && d < 400; }
  };
  update(ctx.camera);
  return {
    stats: { variant, tris, farTris, cells: live.length, trees: trees.length, fans: fans.length, metres, placed: placed.join(' '), buildMs: Math.round(performance.now() - t0), tune },
    update,
    dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); },
  };
}
