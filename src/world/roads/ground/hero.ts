import type { PitGround } from './pits';
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayAt } from '../kit/footway';
import { FORECOURT_RAMP, FORECOURT_RING, FORECOURT_RISE, forecourtRise, forecourtShare, fullertonFit, fullertonX, fullertonZ } from '../kit/fullerton';
import { bbox, hash, inRing, lerp, rectsOverlap, ringDist, signedArea } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { triangulate, type MeshBuilder, type MeshData } from '../kit/mesh';
import { occupied } from '../kit/occupied';
import type { Flat2, Rect } from '../kit/types';
import { garden, type Garden } from './beds';
import { addRing, type Edge } from './clip';
import { chamfer, chunkMesh, Chunks, circle, course, disc, extrude, lathe, masonry, quad, slab, Track, units } from './hero-kit';
import { backEdge, EAST_LAWN, NORTH_LAWN, TIP_LAWN, GARDEN_WALK, heroOn, HOTEL, MAYBANK_BED, ONE_N, ONE_S, PODIUM, REPLACED, TERRACE, WEST_LAWN, zoneAt, zoneEdges, zonesOf, type Zone } from './hero-plan';
import { H, H_LIFT, H_SITE, HERO_FLOOR, SITE_H, SITE_PX, SITE_W, STRETCH, use } from './hero-surf';
import { buildHeroShore, stairHoles } from './hero-shore';
import { plantVerge, treesOf, vergeRing, type Tree } from './hero-planting';
import type { Layout } from './layout';
import { visibleLawn, type Lawn } from './lawns';
import { poolsOf } from './pools';
import { DROP, type TileGround } from './terrain';

type V3 = [number, number, number];

/** A raised planter: outline, top of coping, and what grows in it. */
export interface Planter { ring: Flat2; top: number; style: 'ashlar' | 'render' | 'seat' | 'dark'; fill: 'mixed' | 'hedge' | 'lawn' | 'flowers'; seed: number; led?: boolean; front?: Flat2; apron?: number[] }
export interface Flight { a: number[]; b: number[]; n: number; rise: number; tread: number; landing: number; id: number }
interface Edging { pts: Flat2; closed: boolean }
interface Plan {
  y: number; zones: Zone[]; planters: Planter[]; flights: Flight[]; edging: Edging[]; covers: number[][];
  fountain: { x: number; z: number } | null;
  site: Uint8Array; paved: Float32Array; trees: Tree[];
}

const plans = new WeakMap<Clearance, WeakMap<City, Plan>>();
export function planOf(city: City, clear: Clearance, L: Layout): Plan {
  let m = plans.get(clear); if (!m) plans.set(clear, (m = new WeakMap()));
  let p = m.get(city); if (!p) m.set(city, (p = makePlan(city, clear, L)));
  return p;
}

const inBuilding = (city: City, x: number, z: number) => {
  if (inRing(HOTEL, x, z) || inRing(TERRACE, x, z) || inRing(PODIUM, x, z) || inRing(ONE_S, x, z) || inRing(ONE_N, x, z)) return true;
  const b = city.buildingAt(x, z);
  return !!b && !REPLACED.has(b.geo) && b.minHeight < 2;
};

/** Cameras of the shared review set stay clear. */
const EYES = [[72, -388], [52, -305], [16, -252], [110, -388], [74.7, -254.4]];

function makePlan(city: City, clear: Clearance, L: Layout): Plan {
  const y = L.groundY(10, -270), zones = zonesOf(city);
  const P: Plan = { y, zones, planters: [], flights: [], edging: [], covers: [], fountain: null, site: new Uint8Array(0), paved: new Float32Array(0), trees: [] };
  const free = (x: number, z: number, r: number) => {
    if (!L.land(x, z) || inBuilding(city, x, z) || footwayAt(city, x, z) || occupied(city, x, z, r + 0.2)) return false;
    for (const e of EYES) if (Math.hypot(e[0] - x, e[1] - z) < r + 2.5) return false;
    return clear.empty || (!clear.blocked('props', x, z, r, y, y + 1.5) && !clear.blocked('edges', x, z, r, y, y + 1) && !clear.blocked('cut', x, z, r));
  };

  /** Planter following the back of the footway, broken where something stands. */
  const along = (side: -1 | 1, z0: number, z1: number, depth: number | ((z: number) => number), lift: number, o: Omit<Planter, 'ring' | 'top' | 'front'>, gap = 0.15, maxLen = 24) => {
    const E = backEdge(city, side).filter((e) => e.z >= z0 && e.z <= z1);
    // smooth the traced edge, never moving into the footway
    const xs = E.map((e, i) => { let v = e.x; for (let k = -1; k <= 1; k++) { const q = E[i + k]; if (q && Math.abs(q.x - e.x) < 2) v = side < 0 ? Math.min(v, q.x) : Math.max(v, q.x); } return v; });
    const sm = xs.map((_, i) => { let s = 0, n = 0; for (let k = -1; k <= 1; k++) if (xs[i + k] !== undefined && Math.abs(xs[i + k] - xs[i]) < 2) { s += xs[i + k]; n++; } return s / n; });
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 6) {
        const parts = Math.ceil(run.length / maxLen), per = run.length / parts;
        for (let k = 0; k < parts; k++) {
          const ids = run.slice(Math.round(k * per) + (k ? 1 : 0), Math.round((k + 1) * per) - (k < parts - 1 ? 1 : 0));
          if (ids.length < 5) continue;
          const pick = ids.filter((_, i) => i % 3 === 0 || i === ids.length - 1);
          const A: number[] = [], B: number[] = [], apron: number[] = [];
          for (const i of pick) {
            const z = E[i].z, d = typeof depth === 'number' ? depth : depth(z), x = sm[i] + side * gap;
            A.push(x, z); B.unshift(x + side * d, z);
            apron.push(E[i].x - side * 0.4, z, E[i].y - 0.01);
          }
          const top = Math.max(...ids.map((i) => E[i].y)) + lift;
          P.planters.push({ ...o, seed: o.seed + k * 7 + ids[0], ring: [...A, ...B], top, front: A, apron });
        }
      }
      run = [];
    };
    E.forEach((e, i) => {
      const d = typeof depth === 'number' ? depth : depth(e.z), x = sm[i] + side * gap;
      let ok = i === 0 || (e.z - E[i - 1].z === 1 && Math.abs(sm[i] - sm[i - 1]) < 1.2);
      if (!ok) flush();
      ok = true;
      for (let t = 0.4; t <= d && ok; t += Math.min(1, d / 3)) ok = free(x + side * t, e.z, 0.35);
      ok ? run.push(i) : flush();
    });
    flush();
  };
  const fixed = (ring: Flat2, h: number, o: Omit<Planter, 'ring' | 'top'>) => {
    for (let i = 0; i < ring.length; i += 2) if (!free(ring[i], ring[i + 1], 0.2)) return false;
    const b = bbox(ring);
    if (!free((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 0.5)) return false;
    P.planters.push({ ...o, ring, top: y + h });
    return true;
  };
  /** Rectangle in a frame. */
  const rect = (cx: number, cz: number, dx: number, dz: number, hl: number, hw: number) => [cx - dx * hl + dz * hw, cz - dz * hl - dx * hw, cx + dx * hl + dz * hw, cz + dz * hl - dx * hw, cx + dx * hl - dz * hw, cz + dz * hl + dx * hw, cx - dx * hl - dz * hw, cz - dz * hl + dx * hw];

  // Hotel garden: coursed granite planter walls behind the footway.
  along(-1, -372, -364, 2.6, 0.55, { style: 'ashlar', fill: 'mixed', seed: 7, led: true }, 0.1, 22);
  along(-1, -352, -303, (z) => 3 + 1.5 * Math.sin((z + 352) / 16), 0.55, { style: 'ashlar', fill: 'mixed', seed: 1, led: true }, 0.1, 26);
  along(-1, -424, -392, 2.4, 0.45, { style: 'ashlar', fill: 'mixed', seed: 3 }, 0.1, 18);
  // Beds flanking the south portico.
  const sx = 0.9925, sz = -0.1219, S = (u: number, v: number) => [10 + sx * u - sz * v, -293.2 + sz * u + sx * v];
  for (const k of [-1, 1]) {
    const c = S(k * 11.5, 6.5);
    fixed(rect(c[0], c[1], sx, sz, 3.6, 1.6), 0.5, { style: 'seat', fill: 'flowers', seed: 10 + k });
  }
  // Steps up to the hotel terrace from the garden.
  {
    const f: Flight = { a: [51.5, -354.5], b: [51.5, -361.5], n: 3, rise: 0.18, tread: 0.45, landing: 3.2, id: H.buff };
    if (free(51, -358, 0.3) && !occupied(city, 50, -358, 3)) P.flights.push(f);
  }
  // Clifford Square: long planted border and the fountain.
  along(1, -198, -162, (z) => 3 + Math.max(0, (z + 198) * 0.12), 0.45, { style: 'seat', fill: 'mixed', seed: 5, led: true }, 0.3, 20);
  along(1, -216, -201, 3.2, 0.45, { style: 'seat', fill: 'mixed', seed: 8, led: true }, 0.3, 20);
  for (const [fx, fz] of [[58.5, -172], [57.5, -172], [56.5, -171], [59, -190], [57, -190], [55.5, -190], [60, -170]]) {
    let ok = true;
    for (let u = -5.5; u <= 5.5 && ok; u += 1.1) for (let v = -2.6; v <= 2.6 && ok; v += 1.3) ok = free(fx + v, fz + u, 0.4) && L.land(fx + v + 1.5, fz + u);
    if (ok) { P.fountain = { x: fx, z: fz }; break; }
  }
  // Rendered planter wall between the footway and the south end of One Fullerton.
  {
    let A: number[] = [], B: number[] = [], top = y;
    const flush = () => { if (A.length >= 8) P.planters.push({ ring: [...A, ...B], front: A, top: top + 0.5, style: 'render', fill: 'hedge', seed: 6 + A.length, led: true }); A = []; B = []; top = y; };
    for (let u = 118; u >= 84; u -= 1.5) {
      const at = (v: number) => [fullertonX(u, v), fullertonZ(u, v)];
      let v = 20, f = footwayAt(city, at(v)[0], at(v)[1]);
      if (!f) { flush(); continue; }
      let fy = f.y;
      for (; v < 40; v += 0.2) { const [x, z] = at(v); f = footwayAt(city, x, z) ?? footwayAt(city, at(v + 0.6)[0], at(v + 0.6)[1]); if (!f) break; fy = f.y; }
      v += 0.15;
      let room = 0;
      while (room < 2.6) { const [x, z] = at(v + room + 0.4); if (inBuilding(city, x, z) || footwayAt(city, x, z) || occupied(city, x, z, 0.3) || (!clear.empty && clear.blocked('cut', x, z))) break; room += 0.1; }
      if (room < 1.1) { flush(); continue; }
      A.push(...at(v)); B.unshift(...at(v + room)); top = Math.max(top, fy);
    }
    flush();
  }
  // Bayside promenade: seat-edged planters between the walk and the tenancies.
  {
    const dx = 0.3346, dz = -0.9424;
    for (let s = -96, k = 0; s < 50; s += 15, k++) {
      if (Math.abs(s) < 16) continue;
      const cx = 112.1 + dx * s - dz * 21.2, cz = -326.1 + dz * s + dx * 21.2;
      fixed(rect(cx, cz, dx, dz, 4.5, 0.9), 0.45, { style: 'seat', fill: k % 2 ? 'hedge' : 'flowers', seed: 30 + k, led: true });
    }
  }

  // Granite edging where lawns meet paving.
  const edge = (pts: Flat2, closed: boolean) => {
    const T = new Track(pts, closed);
    let cur: number[] = [];
    const flush = () => { if (cur.length >= 6) P.edging.push({ pts: cur, closed: false }); cur = []; };
    for (let s = 0; s <= T.len; s += 1) {
      const q = T.at(s);
      if (free(q[0], q[1], 0.1) && !P.planters.some((p) => inRing(p.ring, q[0], q[1]))) cur.push(q[0], q[1]); else flush();
    }
    flush();
  };
  edge(WEST_LAWN, true);
  edge(EAST_LAWN.slice(8).concat(EAST_LAWN.slice(0, 2)), false);
  {
    const T = new Track(GARDEN_WALK);
    for (const l of [-1.4, 1.4]) { const o: number[] = []; for (let s = 0; s <= T.len; s += 4) { const p = T.pos(s, l, 0); o.push(p[0], p[2]); } edge(o, false); }
  }
  // Service covers set into the paving.
  for (const [x, z] of [[4, -270], [18, -262], [26, -276], [8, -284], [-4, -264], [52, -200], [50, -166], [60, -204], [10, -425], [-30, -280], [62, -222], [58, -214], [54, -206], [36, -300]]) {
    if (free(x, z, 0.6) && !zoneAt(zones, x, z).soft) P.covers.push([x, z]);
  }
  if (fullertonFit(city.data)) P.trees = treesOf(city, clear, (x, z) => floorY(city, y, x, z));
  P.covers = P.covers.filter(([x, z]) => !P.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2));
  P.site = bakeSite(city, L, P);
  P.paved = new Float32Array([...pavedRects(city, L, zones), ...(P.flights.length ? [47, -363, 60, -353] : [])]);
  return P;
}

const pairs = (r: ArrayLike<number>) => { const o: [number, number][] = []; for (let i = 0; i < r.length; i += 2) o.push([Math.round(r[i] * 100) / 100, Math.round(r[i + 1] * 100) / 100]); return o; };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Planting areas of the stretch in world coordinates, for other teams to read. */
export function bedsOf(city: City, clear: Clearance, L: Layout) {
  const P = planOf(city, clear, L);
  return {
    beds: P.planters.map((p, i) => {
      const y = floorY(city, P.y, p.ring[0], p.ring[1]), top = p.top + y - P.y, rim = rimOf(p, top - y);
      return { id: `ground-bed-${i}`, fill: p.fill, soilY: r2(top - 0.07), copingY: r2(top), outline: pairs(p.ring), soil: pairs(inset(new Track(ccw(p.ring), true), rim)), front: p.front ? pairs(p.front) : null };
    }),
    verges: [{ id: 'ground-verge-collyer', outline: pairs(vergeRing(city)) }],
    lawns: [EAST_LAWN, WEST_LAWN, NORTH_LAWN, TIP_LAWN].map((r, i) => ({ id: `ground-lawn-${i}`, outline: pairs(r) })),
    raisedForecourt: { y: r2(city.ground(10, -270) + FORECOURT_RISE), outline: pairs(FORECOURT_RING) },
    standInTrees: P.trees.map((t) => ({ x: r2(t.x), y: r2(t.y), z: r2(t.z), species: t.species, height: t.h, crown: t.crown, pit: t.pit })),
  };
}

/** Height of the paved floor, raised on the hotel forecourt. */
export const floorY = (city: City, y: number, x: number, z: number) => { const r = forecourtRise(city.data, x, z); return r ? Math.max(y, city.ground(x, z) + r) : y; };

/** Contact occlusion, edge grime, own light and damp over the stretch. */
function bakeSite(city: City, L: Layout, P: Plan): Uint8Array {
  const n = SITE_W * SITE_H, occ = new Float32Array(n), grime = new Float32Array(n), light = new Float32Array(n), damp = new Float32Array(n);
  const each = (b: Rect, pad: number, f: (i: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((b.minX - pad - STRETCH.minX) / SITE_PX)), i1 = Math.min(SITE_W - 1, Math.ceil((b.maxX + pad - STRETCH.minX) / SITE_PX));
    const j0 = Math.max(0, Math.floor((b.minZ - pad - STRETCH.minZ) / SITE_PX)), j1 = Math.min(SITE_H - 1, Math.ceil((b.maxZ + pad - STRETCH.minZ) / SITE_PX));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * SITE_W + i, STRETCH.minX + (i + 0.5) * SITE_PX, STRETCH.minZ + (j + 0.5) * SITE_PX);
  };
  // stamp along each edge so cost follows the perimeter
  const edges = (r: Flat2, closed: boolean, reach: number, ao: number, dirt: number, glow = 0) => {
    const m = r.length;
    for (let k = 0; k < (closed ? m : m - 2); k += 2) {
      const ax = r[k], az = r[k + 1], bx = r[(k + 2) % m], bz = r[(k + 3) % m], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
      each({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) }, reach, (i, x, z) => {
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)), d = Math.hypot(x - ax - ex * t, z - az - ez * t);
        if (d >= reach) return;
        const w = 1 - d / reach, w2 = w * w;
        if (ao * w2 > occ[i]) occ[i] = ao * w2;
        if (dirt * w > grime[i]) grime[i] = dirt * w;
        if (glow * w2 > light[i]) light[i] = glow * w2;
      });
    }
  };
  const pool = (x: number, z: number, r: number, v: number, into = light) => each({ minX: x, maxX: x, minZ: z, maxZ: z }, r, (i, px, pz) => {
    const d = Math.hypot(px - x, pz - z) / r; if (d < 1) into[i] = Math.max(into[i], v * (1 - d * d) ** 2);
  });
  for (const r of [HOTEL, TERRACE, PODIUM, ONE_S, ONE_N]) edges(r, true, 2.5, 0.5, 0.8);
  for (const b of city.buildingsIn(STRETCH)) if (!REPLACED.has(b.geo) && b.minHeight < 2 && rectsOverlap(bbox(b.ring), STRETCH)) edges(b.ring, true, 2.5, 0.45, 0.7);
  for (const p of P.planters) { edges(p.ring, true, 1.4, 0.5, 0.8); if (p.led) edges(p.front ?? p.ring, !p.front, 2.2, 0, 0, 0.8); }
  for (const s of [-1, 1] as const) {
    const E = backEdge(city, s); let cur: number[] = [];
    E.forEach((e, i) => { if (i && e.z - E[i - 1].z > 1) { if (cur.length > 2) edges(cur, false, 1.2, 0.3, 0.7); cur = []; } if (i % 2 === 0) cur.push(e.x, e.z); });
    if (cur.length > 2) edges(cur, false, 1.2, 0.3, 0.7);
  }
  for (const e of P.edging) edges(e.pts, false, 1.0, 0.15, 0.8);
  edges(GARDEN_WALK, false, 2.6, 0, 0.9);
  if (P.fountain) {
    const { x, z } = P.fountain, r = [x - 2.4, z - 5.4, x + 2.4, z - 5.4, x + 2.4, z + 5.4, x - 2.4, z + 5.4];
    edges(r, true, 1.5, 0.45, 0.5, 0.5);
    for (let u = -5; u <= 5; u += 2.5) pool(x, z + u, 5, 0.8, damp);
  }
  for (const list of poolsOf(city, L).values()) for (const q of list) if (q.x > STRETCH.minX - 5 && q.x < STRETCH.maxX + 5 && q.z > STRETCH.minZ - 5 && q.z < STRETCH.maxZ + 5) pool(q.x, q.z, 3.2, 1);
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { out[i * 4] = 255 * (1 - occ[i]); out[i * 4 + 1] = 255 * grime[i]; out[i * 4 + 2] = 255 * light[i]; out[i * 4 + 3] = 255 * damp[i]; }
  return out;
}

/** Rectangles of paved ground off the footways, where city undergrowth is cleared. */
function pavedRects(city: City, L: Layout, zones: Zone[]) {
  const out: number[] = [], S = 4, bed = bbox(MAYBANK_BED);
  // no cell may reach into the strip kept for city planting
  const inBed = (x: number, z: number) => {
    if (x < bed.minX - S || x > bed.maxX + S || z < bed.minZ - S || z > bed.maxZ + S) return false;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (inRing(MAYBANK_BED, x + i * S / 4, z + j * S / 4)) return true;
    return false;
  };
  let open = new Map<number, number[]>();
  for (let z = STRETCH.minZ; z < STRETCH.maxZ; z += S) {
    const next = new Map<number, number[]>();
    let x0 = NaN;
    for (let x = -60; x <= 180; x += S) {
      const cx = x + S / 2, cz = z + S / 2;
      const ok = x < 180 && L.land(cx, cz) && !zoneAt(zones, cx, cz).soft && !footwayAt(city, cx, cz) && !inBuilding(city, cx, cz) && !inBed(cx, cz);
      if (ok && Number.isNaN(x0)) x0 = x;
      if (!ok && !Number.isNaN(x0)) {
        const k = (x0 + 1000) * 1000 + x + 500, r = open.get(k);
        if (r) { r[3] = z + S; open.delete(k); next.set(k, r); } else next.set(k, [x0, z, x, z + S]);
        x0 = NaN;
      }
    }
    for (const r of open.values()) out.push(...r);
    open = next;
  }
  for (const r of open.values()) out.push(...r);
  return new Float32Array(out);
}

export interface HeroChunk { x: number; z: number; near: MeshData; far: MeshData; half?: number; city?: boolean }
export interface HeroTile { hero: true; site: Uint8Array | null; paved: Float32Array; chunks: HeroChunk[]; hard?: Uint8Array; trees?: Tree[]; pits?: PitGround }

/** Returns whether a hero payload was emitted. */
export function buildHero(ctx: TileCtx, L: Layout, G: TileGround, pits?: PitGround): boolean {
  if (ctx.lod > 1 || !rectsOverlap(ctx.rect, STRETCH) || !heroOn(ctx.city)) return false;
  const P = planOf(ctx.city, ctx.clear, L), lod = ctx.lod;
  const floor = ctx.mesh(HERO_FLOOR), C = new Chunks(!lod && ctx.quality !== 'low', 32);

  const taken: Edge[] = G.mask.slice();
  for (const h of stairHoles(ctx, L)) addRing(taken, h, 1, 1);
  if (fullertonFit(ctx.city.data)) {
    const ed = taken.slice(), b = bbox(FORECOURT_RING), up = DROP + FORECOURT_RISE;
    addRing(ed, FORECOURT_RING);
    use(floor, H.forecourt + H_SITE);
    const uv = (x: number, zz: number, o: number[]) => { const u = x, v = zz + 150; o[0] = u * 0.3786 - v * 0.9255; o[1] = u * 0.9255 + v * 0.3786; };
    // the north end eases down to the surrounding ground
    const crest = b.minZ + FORECOURT_RAMP, lift = (_x: number, z: number) => up * forecourtShare(z);
    G.fill(floor, G.region(ed, { ...b, minZ: crest }, true), uv, true, up);
    G.fill(floor, G.region(ed, { ...b, maxZ: crest }, true), uv, true, lift);
    addRing(taken, FORECOURT_RING, 1, 1);
    // skirt around the raised slab, facing outward
    const T = new Track(ccw(FORECOURT_RING), true);
    use(floor, H.stone, 0.8);
    for (let i = 0; i + 1 < T.cum.length; i++) {
      const s0 = T.cum[i], s1 = T.cum[i + 1], q = T.at((s0 + s1) / 2);
      if (!ctx.owns(q[0], q[1])) continue;
      const a = T.at(s0), c = T.at(s1);
      if (a[1] >= crest && c[1] >= crest) { extrude(floor, T, s0, s1, [[0, P.y], [0, P.y + up]], { caps: false, foot: P.y }); continue; }
      if (a[1] <= b.minZ && c[1] <= b.minZ) continue;
      const k = (crest - a[1]) / (c[1] - a[1]), S = k > 0 && k < 1 ? [s0, lerp(s0, s1, k), s1] : [s0, s1];
      for (let j = 0; j + 1 < S.length; j++) {
        const A = T.pos(S[j], 0, P.y), B = T.pos(S[j + 1], 0, P.y), ha = lift(A[0], A[2]), hb = lift(B[0], B[2]);
        quad(floor, A, B, [B[0], P.y + hb, B[2]], [A[0], P.y + ha, A[2]], -q[2], 0, -q[3], [S[j], 0, S[j + 1], 0, S[j + 1], hb, S[j], ha], undefined, [0, 0, hb, ha]);
      }
    }
  }
  const lawns: Lawn[] = [], covered = lod ? [] : coveredBy(ctx, P);
  for (const z of P.zones) {
    if (!rectsOverlap(z.bb, ctx.rect)) continue;
    const ed = taken.slice(); zoneEdges(z, ed, 0);
    const b = { minX: Math.max(z.bb.minX, STRETCH.minX), maxX: Math.min(z.bb.maxX, STRETCH.maxX), minZ: Math.max(z.bb.minZ, STRETCH.minZ), maxZ: Math.min(z.bb.maxZ, STRETCH.maxZ) };
    use(floor, z.id + H_SITE);
    G.fill(floor, G.region(ed, b, true), (x, zz, o) => { const u = x - z.ox, v = zz - z.oz; o[0] = u * z.dx + v * z.dz; o[1] = -u * z.dz + v * z.dx; }, true);
    if (!lod && z.id === H.lawn) lawns.push(...visibleLawn(ctx, ed, b, (x, zz) => G.y(x, zz), covered));
    zoneEdges(z, taken, 1);
  }
  const g = garden();
  g.lawns.push(...lawns);
  for (const p of P.planters) {
    if (!ctx.owns(p.ring[0], p.ring[1])) continue;
    const y = floorY(ctx.city, P.y, p.ring[0], p.ring[1]), q = y > P.y ? { ...p, top: p.top + y - P.y } : p;
    C.add(p.ring[0], p.ring[1], (m, cheap) => planter(m, g, q, y, cheap));
  }
  for (const f of P.flights) if (ctx.owns(f.a[0], f.a[1])) C.add(f.a[0], f.a[1], (m, cheap) => flight(m, f, P.y, cheap));
  const F = P.fountain;
  if (F && ctx.owns(F.x, F.z)) C.add(F.x, F.z, (m, cheap) => fountain(m, F.x, P.y, F.z, cheap));
  P.edging.forEach((e, i) => {
    if (ctx.owns(e.pts[0], e.pts[1])) C.add(e.pts[0], e.pts[1], (m, cheap) => {
      if (cheap) return;
      const T = new Track(e.pts);
      course(m, T, 0, T.len, chamfer(-0.1, 0.1, P.y - 0.05, P.y + 0.08, 0.02), H.stone, 1.0, { foot: P.y, seed: i, tint: 0.95 });
    });
  });
  for (const [x, z] of P.covers) if (ctx.owns(x, z)) C.add(x, z, (m, cheap) => { if (!cheap) cover(m, x, floorY(ctx.city, P.y, x, z), z); });
  buildHeroShore(ctx, L, C);
  if (!lod && fullertonFit(ctx.city.data)) plantVerge(g, ctx.city, ctx.clear, ctx.owns);
  if (lod) {
    for (const c of C.map.values()) floor.append(c.far.build());
    return false;
  }
  const chunks: HeroChunk[] = [...C.map.values()].filter((c) => c.near.triCount || c.far.triCount).map((c) => ({ x: c.x, z: c.z, half: c.half, far: chunkMesh(c, false), near: chunkMesh(c, C.detail) }));
  ctx.emit({ hero: true, site: P.site, paved: P.paved, chunks, trees: P.trees, pits } satisfies HeroTile);
  if (g.lines.length || g.plants.length || g.lawns.length) ctx.plant(g);
  return true;
}
/** Footprints standing on the floor. */
function coveredBy(ctx: TileCtx, P: Plan): Flat2[] {
  const out: Flat2[] = [HOTEL, TERRACE, PODIUM, ONE_S, ONE_N, ...P.planters.map((p) => p.ring)];
  for (const b of ctx.city.buildingsIn(ctx.rect)) if (!REPLACED.has(b.geo) && b.minHeight < 2) out.push(b.ring);
  for (const f of P.flights) {
    const T = new Track([...f.a, ...f.b]), d = f.n * f.tread + f.landing, a = T.at(0), e = T.at(T.len);
    const c = (q: number[], o: number, l: number) => [q[0] - q[3] * o + q[2] * l, q[1] + q[2] * o + q[3] * l];
    out.push([...c(a, -0.5, 0), ...c(e, 0.5, 0), ...c(e, 0.5, d), ...c(a, -0.5, d)]);
  }
  return out;
}
/** Ring running counter-clockwise from above, so left is inward. */
function ccw(r: Flat2): Flat2 {
  if (signedArea(r) < 0) return r;
  const o: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o;
}
function inset(T: Track, d: number): Flat2 {
  const o: number[] = [];
  for (let i = 0; i < T.pts.length / 2; i++) { const p = T.pos(T.cum[i], d, 0); o.push(p[0], p[2]); }
  return o;
}
function capAt(m: MeshBuilder, ring: Flat2, y: number) {
  const { pts, tris } = triangulate({ ring, holes: [] }), b = m.vertexCount;
  for (let i = 0; i < pts.length; i += 2) m.v(pts[i], y, pts[i + 1], 0, 1, 0, pts[i], pts[i + 1]);
  for (let i = 0; i < tris.length; i += 3) m.tri(b + tris[i], b + tris[i + 1], b + tris[i + 2]);
}

const rimOf = (p: Planter, h: number) => (h < 0.36 ? 0.2 : p.style === 'seat' || p.style === 'dark' ? 0.45 : p.style === 'render' ? 0.25 : 0.36);

export function planter(m: MeshBuilder, g: Garden | null, p: Planter, y: number, cheap: boolean) {
  const ring = ccw(p.ring), T = new Track(ring, true), top = p.top, L = T.len;
  const low = top - y < 0.36, cap = low ? 0.08 : p.style === 'seat' ? 0.1 : 0.12, rim = rimOf(p, top - y), over = p.led ? 0.07 : 0.04;
  const wallTop = top - cap, soil = top - 0.07;
  // split at sharp corners so masonry stays planar
  const spans: [number, number][] = [];
  {
    const n = ring.length / 2; let s0 = 0;
    for (let i = 1; i <= n; i++) {
      const a = (i - 1) * 2, b = (i % n) * 2, c = ((i + 1) % n) * 2;
      const ux = ring[b] - ring[a], uz = ring[b + 1] - ring[a + 1], vx = ring[c] - ring[b], vz = ring[c + 1] - ring[b + 1];
      if (i === n || (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1) < 0.8) { spans.push([s0, T.cum[i]]); s0 = T.cum[i]; }
    }
  }
  const body = p.style === 'render' ? H.render : H.ashlar, dark = p.style === 'dark';
  if (cheap) {
    use(m, p.style === 'render' ? H.render : dark ? H.polished : H.courses, dark ? 1.6 : 1);
    extrude(m, T, 0, L, [[0, y - 0.05], [0, top], [rim, top], [rim, soil]], { caps: false, foot: y, ao: [0.7, 1, 1, 0.8] });
  } else {
    if (low) {
      use(m, H.mortar, 0.8, 0.6); extrude(m, T, 0, L, [[0.03, y - 0.05], [0.03, wallTop]], { caps: false, foot: y });
      spans.forEach(([a, b], i) => masonry(m, T, a, b, 0, -1, y - 0.03, wallTop, { id: H.stone, course: 1, len: 1.2, depth: 0.02, seed: p.seed * 13 + i, foot: y, tint: 1.0, vary: 0.12, jitter: 0.002, backing: false }));
    } else if (p.style === 'ashlar') {
      // plinth course, then coursed facing
      use(m, H.stone, 0.8);
      extrude(m, T, 0, L, [[-0.03, y - 0.05], [-0.03, y + 0.14], [0, y + 0.17], [0.05, y + 0.17]], { caps: false, foot: y, ao: [0.6, 0.9, 1, 0.8] });
      spans.forEach(([a, b], i) => masonry(m, T, a, b, 0, -1, y + 0.17, wallTop, { course: 0.28, len: 0.9, seed: p.seed * 13 + i, foot: y, tint: 1.15 }));
    } else {
      // recessed shadow gap at the foot under a smooth or panelled face
      use(m, H.mortar, 0.6, 0.5);
      extrude(m, T, 0, L, [[0.06, y - 0.05], [0.06, y + 0.1], [0, y + 0.1]], { caps: false, foot: y });
      if (p.style === 'render') {
        use(m, body);
        extrude(m, T, 0, L, [[0, y + 0.1], [0, y + 0.3], [0, wallTop]], { caps: false, foot: y, ao: [0.75, 1, 0.8] });
        // expressed joints
        use(m, H.mortar, 0.8);
        for (const [a] of units(0, L, 2.4).slice(1)) {
          const q = T.at(a);
          quad(m, T.pos(a - 0.01, -0.004, y + 0.1), T.pos(a + 0.01, -0.004, y + 0.1), T.pos(a + 0.01, -0.004, wallTop), T.pos(a - 0.01, -0.004, wallTop), -q[2], 0, -q[3], [0, 0, 0.02, 0, 0.02, 1, 0, 1]);
        }
      } else spans.forEach(([a, b], i) => masonry(m, T, a, b, 0, -1, y + 0.1, wallTop, { id: dark ? H.polished : H.stone, course: 1, len: 1.2, depth: 0.012, seed: p.seed * 13 + i, foot: y, tint: dark ? 1.4 : 0.75, vary: 0.1, jitter: 0.002 }));
    }
    // overhanging coping in separate units
    use(m, H.mortar, 0.7, 0.6);
    extrude(m, T, 0, L, [[0.02, wallTop], [-over + 0.03, wallTop], [-over + 0.03, top - 0.02], [rim - 0.03, top - 0.02]], { caps: false, foot: y });
    spans.forEach(([a, b], i) => course(m, T, a, b, chamfer(-over, rim, wallTop, top, 0.025, true), dark ? H.polished : H.stone, p.style === 'seat' ? 1.5 : 1.2, { foot: y - 1, seed: p.seed + i, tint: dark ? 1.8 : 1.15, vary: 0.1, ao: [0.6, 0.8, 1, 1, 1, 1, 0.7, 0.6] }));
    use(m, H.mortar, 1, 0.6);
    extrude(m, T, 0, L, [[rim - 0.03, wallTop + 0.01], [rim - 0.03, soil - 0.02]], { caps: false, foot: y });
    if (p.led) {
      const F = p.front ? new Track(p.front) : T;
      // which side of the front line is outside
      const mid = F.at(F.len / 2), out = inRing(ring, mid[0] + mid[2] * 0.3, mid[1] + mid[3] * 0.3) ? -1 : 1;
      use(m, H.led, 1, 1, 1.2);
      const S = F.span(0.2, F.len - 0.2), l = out * 0.03;
      for (let i = 0; i + 1 < S.length; i++) {
        const q = F.at(S[i]);
        quad(m, F.pos(S[i], l, wallTop - 0.045), F.pos(S[i + 1], l, wallTop - 0.045), F.pos(S[i + 1], l, wallTop - 0.015), F.pos(S[i], l, wallTop - 0.015), q[2] * out, -0.2, q[3] * out, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
  }
  if (p.apron && p.front) {
    // stone strip carrying the footway up to the foot of the wall
    const A = p.apron, F = p.front;
    use(m, H.stone, 0.85, 0.9);
    for (let i = 0; (i + 1) * 3 < A.length; i++) {
      const o = i * 3, n = o + 3, k = i * 2;
      const a = [F[k], A[o + 2], F[k + 1]], b = [F[k + 2], A[n + 2], F[k + 3]], c = [A[n], A[n + 2], A[n + 1]], d = [A[o], A[o + 2], A[o + 1]];
      quad(m, a, b, c, d, 0, 1, 0, [a[0], a[2], b[0], b[2], c[0], c[2], d[0], d[2]], [0.7, 0.7, 1, 1], [1, 1, 1, 1]);
    }
    for (const i of [0, A.length / 3 - 1]) {
      const o = i * 3, k = i * 2;
      quad(m, [F[k], y, F[k + 1]], [A[o], y, A[o + 1]], [A[o], A[o + 2], A[o + 1]], [F[k], A[o + 2], F[k + 1]], 0, 0, i ? 1 : -1, [0, 0, 1, 0, 1, 0.4, 0, 0.4]);
    }
  }
  const inner = inset(T, rim - 0.03);
  use(m, p.fill === 'lawn' ? H.lawn : H.bed, 1, 0.85);
  capAt(m, inner, soil);
  if (cheap || !g || p.fill === 'lawn') return;

  // planting
  const b = bbox(inner);
  const area = Math.abs(signedArea(inner));
  const depthGuess = (2 * area) / L;
  if (p.front) {
    const F = new Track(p.front), mid = F.at(F.len / 2), inn = inRing(ring, mid[0] + mid[2] * 0.3, mid[1] + mid[3] * 0.3) ? 1 : -1;
    // depth across the bed at station s
    const across = (s: number) => { let d = rim; while (d < 12) { const q = F.pos(s, inn * (d + 0.1), 0); if (!inRing(ring, q[0], q[2])) break; d += 0.1; } return d; };
    const midD = across(F.len / 2);
    const line = (d: (w: number) => number): V3[] => { const o: V3[] = []; for (let s = 0.8; s < F.len - 1.5; s += 2) o.push(F.pos(s, inn * d(across(s)), soil) as V3); o.push(F.pos(F.len - 0.8, inn * d(across(F.len - 0.8)), soil) as V3); return o; };
    const row = (d: (w: number) => number, gap: number, sp: string[], h: number) => {
      for (let s = rim + 0.5, k = 0; s < F.len - rim - 0.4; s += gap, k++) g.plants.push({ species: sp[Math.floor(hash(p.seed * 17 + k, d(3) * 10) * sp.length)], position: F.pos(s, inn * d(across(s)), soil) as V3, height: h * (0.85 + 0.3 * hash(p.seed + k, 5)) });
    };
    g.clearances.push({ corridor: line((w) => w / 2).map((q) => [q[0], q[2]]), halfWidth: midD / 2 + 0.5, affects: 'understory' });
    if (midD < 2.2) { row((w) => (w + rim) / 2, 0.6, ['ixora'], 0.6); return; }
    // low edging behind the coping so the stone stays in view
    row(() => rim + 0.45, 0.6, ['groundcover'], 0.25);
    const hd = (w: number) => Math.min(rim + 1.2, w - rim - 0.45);
    g.lines.push({ species: 'hedge-low', points: line(hd), opts: { seed: p.seed } });
    if (p.fill === 'hedge') return;
    if (midD > 3.0) row((w) => Math.min(hd(w) + 0.9, w - rim - 0.4), 0.8, ['ixora', 'heliconia', 'ti-plant', 'ornamental-grass'], 1.0);
    if (midD > 4.4) scatter(g, inner, b, soil, 'ixora', 1.1, 0.95, p.seed, (x, z) => ringDist(p.front!, x, z, false) > rim + 2.5);
    return;
  }
  if (p.fill === 'hedge') {
    // along the long axis
    const r = p.ring, a = [(r[0] + r[6]) / 2, (r[1] + r[7]) / 2], c = [(r[2] + r[4]) / 2, (r[3] + r[5]) / 2], F = new Track([...a, ...c]);
    g.lines.push({ species: 'hedge-low', points: [F.pos(0.8, 0, soil) as V3, F.pos(F.len - 0.8, 0, soil) as V3], opts: { seed: p.seed } });
    return;
  }
  if (p.ring.length === 8) {
    const r = p.ring, a: [number, number] = [(r[0] + r[6]) / 2, (r[1] + r[7]) / 2], c: [number, number] = [(r[2] + r[4]) / 2, (r[3] + r[5]) / 2];
    g.clearances.push({ corridor: [a, c], halfWidth: Math.hypot(r[0] - r[6], r[1] - r[7]) / 2, affects: 'understory' });
  }
  if (p.fill === 'flowers' && p.ring.length === 8 && depthGuess > 1.2) {
    // a clipped core keeps the bed full behind the flowering shrubs
    const r = p.ring, a = [(r[0] + r[6]) / 2, (r[1] + r[7]) / 2], c = [(r[2] + r[4]) / 2, (r[3] + r[5]) / 2], F = new Track([...a, ...c]);
    g.lines.push({ species: 'hedge-low', points: [F.pos(1.0, 0, soil) as V3, F.pos(F.len - 1.0, 0, soil) as V3], opts: { seed: p.seed } });
  }
  scatter(g, inner, b, soil, p.fill === 'flowers' ? 'ixora' : 'mix-shrub', 0.7, p.fill === 'flowers' ? 0.8 : 1.0, p.seed, () => true);
}

function scatter(g: Garden, ring: Flat2, b: Rect, y: number, species: string, gap: number, h: number, seed: number, ok: (x: number, z: number) => boolean) {
  let k = 0;
  for (let z = b.minZ + gap / 2; z < b.maxZ; z += gap * 0.87) for (let x = b.minX + gap / 2 + ((Math.round(z / gap) & 1) * gap) / 2; x < b.maxX; x += gap, k++) {
    const px = x + (hash(seed * 31 + k, 1) - 0.5) * gap * 0.5, pz = z + (hash(seed * 31 + k, 2) - 0.5) * gap * 0.5;
    if (!inRing(ring, px, pz) || ringDist(ring, px, pz) < 0.25 || !ok(px, pz)) continue;
    g.plants.push({ species, position: [px, y, pz], height: h * (0.8 + 0.4 * hash(seed * 31 + k, 3)) });
  }
}

/** Flight rising to the left of a->b, each tread in separate nosed units. */
export function flight(m: MeshBuilder, f: Flight, y: number, cheap: boolean) {
  const T = new Track([...f.a, ...f.b]);
  for (let i = 0; i < f.n; i++) {
    const l0 = i * f.tread, l1 = i === f.n - 1 ? l0 + f.tread + f.landing : l0 + f.tread + 0.05, t = y + (i + 1) * f.rise;
    if (cheap) { use(m, f.id); extrude(m, T, 0, T.len, [[l0, y - 0.05], [l0, t], [l1, t], [l1, y - 0.05]], { foot: y }); continue; }
    use(m, H.mortar, 1, 0.6);
    extrude(m, T, 0.01, T.len - 0.01, [[l0 + 0.04, y - 0.05], [l0 + 0.04, t - 0.01], [l1, t - 0.01]], { foot: y });
    // recessed riser under a nosed tread
    course(m, T, 0, T.len, [[l0 + 0.03, t - f.rise - 0.05], [l0 + 0.03, t - 0.06], [l0 + 0.1, t - 0.06]], f.id, 1.4, { foot: y, seed: 50 + i, tint: 0.85, half: i % 2 === 1, ao: [0.6, 0.8, 0.8] });
    course(m, T, 0, T.len, chamfer(l0, l1, t - 0.06, t, 0.015, true), f.id, 1.4, { foot: y - 1, seed: 60 + i, half: i % 2 === 0, ao: [0.6, 0.8, 1, 1, 0.7, 0.7, 0.7, 0.7] });
  }
  if (cheap) return;
  // cheek walls
  for (const s of [-0.25, T.len + 0.25]) {
    const q = T.at(Math.max(0, Math.min(T.len, s))), tx = -q[3], tz = q[2], off = s < 0 ? s : 0.25;
    const a = [q[0] + tx * off, q[1] + tz * off], d = f.n * f.tread + f.landing;
    const C = new Track([a[0], a[1], a[0] + q[2] * d, a[1] + q[3] * d]), top = y + f.n * f.rise + 0.35;
    for (const sd of [-1, 1]) masonry(m, C, 0, d, sd * 0.22, sd, y, top - 0.1, { id: H.buff, seed: 70 + sd + s, tint: 1.1 });
    const E = new Track([a[0] - tx * 0.22, a[1] - tz * 0.22, a[0] + tx * 0.22, a[1] + tz * 0.22]), en = E.at(0);
    masonry(m, E, 0, E.len, 0, en[2] * q[2] + en[3] * q[3] > 0 ? -1 : 1, y, top - 0.1, { id: H.buff, seed: 80 + s, tint: 1.1 });
    course(m, C, 0, d, chamfer(-0.26, 0.26, top - 0.1, top, 0.02, true), H.stone, 1.2, { foot: y - 1, tint: 1.15 });
  }
}

/** Flush service cover in a granite frame. */
export function cover(m: MeshBuilder, x: number, y: number, z: number, dx = 0.9925, dz = -0.1219) {
  use(m, H.stone + H_LIFT, 0.6); slab(m, x, z, dx, dz, 0.9, 0.9, y - 0.02, y + 0.008, 0.008);
  use(m, H.grate + H_LIFT * 2); slab(m, x, z, dx, dz, 0.7, 0.7, y - 0.02, y + 0.012, 0.005);
  use(m, H.grate + H_LIFT * 3, 1.6);
  for (let i = -3; i <= 3; i++) slab(m, x + dx * i * 0.09, z + dz * i * 0.09, -dz, dx, 0.56, 0.03, y, y + 0.018, 0.004);
}

/** Clifford Square fountain: a dark granite table of jets standing in a shallow trough. */
function fountain(m: MeshBuilder, x: number, y: number, z: number, cheap: boolean) {
  const R = (hl: number, hw: number) => new Track(ccw([x - hw, z - hl, x + hw, z - hl, x + hw, z + hl, x - hw, z + hl]), true);
  const O = R(5.4, 2.4), I = R(4.9, 1.9);
  // trough kerb
  if (cheap) { use(m, H.stone); extrude(m, O, 0, O.len, [[0, y], [0, y + 0.18], [0.22, y + 0.18], [0.22, y + 0.05]], { caps: false, foot: y }); }
  else {
    use(m, H.mortar, 0.6, 0.5); extrude(m, O, 0, O.len, [[0.03, y - 0.05], [0.03, y + 0.16], [0.2, y + 0.16], [0.2, y]], { caps: false, foot: y });
    for (let i = 0; i < 4; i++) course(m, O, O.cum[i], O.cum[i + 1], chamfer(0, 0.22, y - 0.05, y + 0.18, 0.02), H.stone, 1.35, { foot: y, seed: 90 + i, tint: 1.2, ao: [0.7, 1, 1, 1, 1, 0.6] });
  }
  use(m, H.water); capAt(m, inset(O, 0.21), y + 0.08);
  // table under a thin film of water
  const top = y + 0.6;
  use(m, H.polished);
  extrude(m, I, 0, I.len, [[0, y + 0.05], [0, top - 0.02], [0.02, top]], { caps: false, foot: y, ao: [0.7, 1, 1] });
  use(m, H.water); capAt(m, inset(I, 0.02), top);
  if (!cheap) {
    // water falling down the sides into the trough
    use(m, H.polished, 1.5);
    extrude(m, I, 0, I.len, [[-0.01, y + 0.08], [-0.01, top - 0.06]], { caps: false });
    use(m, H.foam, 0.9, 0.8);
    extrude(m, I, 0, I.len, [[-0.14, y + 0.085], [-0.01, y + 0.13]], { caps: false });
  }
  // aerated jets grouped in the middle of the table
  const rows = cheap ? 2 : 3, cols = cheap ? 6 : 10;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u = lerp(-3.1, 3.1, c / (cols - 1)) + (r % 2) * 0.2, v = lerp(-1.0, 1.0, r / (rows - 1));
    const k = r * 31 + c, mid = 1 - Math.abs(v) / 1.4;
    const h = 0.5 + mid * 0.45 + 0.15 * Math.sin(u * 1.3) + hash(k, 4) * 0.25;
    use(m, H.foam, 1.4 + hash(k, 7) * 0.1);
    if (cheap) { use(m, H.foam, 1.4); lathe(m, x + v, top, z + u, [[0.22, 0], [0.2, h * 0.8], [0, h]], 4); continue; }
    plume(m, x + v, top, z + u, h, 0.13 + hash(k, 8) * 0.04, k);
  }
}

/** Column of aerated water; the extra channel carries height fraction for the shader. */
function plume(m: MeshBuilder, x: number, y: number, z: number, h: number, w: number, seed: number) {
  const n = 8, rings = [[1.5, 0], [0.85, 0.08], [0.95, 0.3], [1.15, 0.55], [1.3, 0.75], [1.2, 0.88], [0.8, 0.96], [0, 1.0]], b = m.vertexCount;
  rings.forEach(([rw, t], j) => {
    m.glow = 1 + t;
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * Math.PI * 2, q = 0.8 + hash(seed * 97 + j * 11 + (i % n), 3) * 0.4, r = w * rw * q;
      const c = Math.cos(a), s = Math.sin(a), ny = j === 0 ? 0.8 : j > 5 ? 0.7 : 0.25, nr = Math.sqrt(1 - ny * ny);
      m.v(x + c * r, y + h * t + (j && j < 7 ? (q - 1) * 0.1 : 0), z + s * r, c * nr, ny, s * nr, (i / n) * 1.0 + seed * 0.37, h * t);
      if (j < rings.length - 1 && i < n) { const v = b + j * (n + 1) + i; m.tri(v, v + n + 1, v + n + 2); m.tri(v, v + n + 2, v + 1); }
    }
  });
  m.glow = 0;
}

/** Round tree pit with a bevelled granite collar. */
export function treePit(m: MeshBuilder) {
  const T = new Track(circle(0, 0, 1.05, 16), true);
  for (let i = 0; i < 8; i++) {
    use(m, H.stone, 0.6 + hash(i, 3) * 0.1);
    extrude(m, T, (i / 8) * T.len + 0.008, ((i + 1) / 8) * T.len - 0.008, [[0, -0.05], [0, 0.05], [0.03, 0.07], [0.22, 0.07], [0.22, 0]], { uo: i * 1.7, foot: -0.5, caps: false });
  }
  use(m, H.bed, 1, 0.8); disc(m, 0, 0.03, 0, 0.86, 16);
}
