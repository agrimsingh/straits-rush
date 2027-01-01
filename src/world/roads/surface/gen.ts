// Carriageways, junctions, kerbs and footways.
import { CHUNK, COARSE, FINE } from '../kit/chunks';
import { isFitted } from '../kit/fullerton';
import { hash, hashStr, lerp } from '../kit/geom';
import type { LayerDef, Planting, TileCtx } from '../kit/layer';
import type { Rect } from '../kit/types';
import { cutInterval, decompose, hit, keep, overlaps, ringBox, segInside, subtract, widen, ST, type Ring } from './clip';
import { details } from './details';
import { Emitter, SID, STRIPED, noise } from './emit';
import { model, strips } from './footway';
import { ROAD_BASE } from './corners';
import { cutKerb } from './race-side';
import { isRich, kerbside, openDrain, streetKerb, TRENCH_FLOOR } from './kerbside';
import { blocksAt, G_TURF, Grime } from './grime';
import { kerbHedges, redMedians } from './hedges';
import { buildLanes } from './lanes';
import { buildTarmac } from './tarmac';
import { fittedCorners } from './fitted';
import { hasNarrowMedian } from './sites';
import { plantFullerton, treePits, yielded } from './trees';
import { inletHoles, kerbSpans, kerbStones, modelled, modelledKerb, SINK, type Hole } from './modelled';
import { KEEP_UP, raised, type Drop, type Model } from './layout';
import { rankOf, simplify } from './net';
import { F_BED, F_TRENCH, F_AIR, F_CORE, F_DECK, F_FLAT, F_FRONT, F_MARGIN, F_PATH, F_SOFT, F_UNDER, K_DECK, K_NONE, K_PAINT, Layer, sameLevel, topAt, type Kerb, type Piece } from './pieces';
import { roadMat } from './style';
import { M } from './verge';
import { inBand, zonesFor, type Zones } from './zones';

const PAD = 24;

interface Solid { r: Ring; b: Rect }
const solids = new WeakMap<object, Solid[]>();

export interface Scene {
  ctx: TileCtx; mod: Model; em: Emitter; roads: Layer<Piece>; verges: Layer<Piece>; zones: Zones; drops: Drop[];
  kerbs: KerbRun[];
  /** modelled inlets and the two levels of chunked detail, when this tile builds modelled kerbs */
  holes: Layer<Hole> | null;
  fine: Emitter | null; coarse: Emitter | null;
  /** soft shading and grime, on the high tiers */
  grime?: Grime | null;
}
/** A visible stretch of kerb. */
export interface KerbRun { ax: number; az: number; ay: number; bx: number; bz: number; by: number; oax: number; oaz: number; obx: number; obz: number; s: number; len: number; k: Kerb; top: number }

const grow = (r: Rect, d: number): Rect => ({ minX: r.minX - d, minZ: r.minZ - d, maxX: r.maxX + d, maxZ: r.maxZ + d });

function hidden(ctx: TileCtx, edge: number): boolean {
  if (edge < 0 || ctx.clear.empty) return false;
  const e = ctx.city.data.edges[edge];
  if (e.geo.length && e.geo.every((g) => ctx.clear.isReplaced(g))) return true;
  const st = ctx.city.data.structures[e.structure];
  return !!st && ctx.clear.skipped(st);
}

const layer: LayerDef = {
  id: 'surface',
  init(city) { model(city); },
  build(ctx) {
    if (ctx.lod === 2) return buildFar(ctx);
    const mod = model(ctx.city), R = grow(ctx.rect, PAD);
    const srcs = mod.sources(R);
    const roads = new Layer<Piece>(R), verges = new Layer<Piece>(R), own: Piece[] = [], kerbs: Kerb[] = [];
    for (const s of srcs) {
      if (hidden(ctx, s.pieces[0].edge)) continue;
      for (const p of s.pieces) {
        if (!hit(p.b, R)) continue;
        (p.road ? roads : verges).add(p);
        if (ctx.owns(p.cx, p.cz)) own.push(p);
      }
      for (const k of s.kerbs) if (ctx.owns((k.ax + k.bx) / 2, (k.az + k.bz) / 2)) kerbs.push(k);
    }
    mod.trim();
    buildLanes(ctx);
    buildTarmac(ctx);
    if (!own.length && !kerbs.length) return;
    const walls = new Layer<Solid>(R, 16);
    for (const b of ctx.city.buildingsIn(R)) {
      if (b.minHeight >= 4 || b.type === 'roof') continue;
      let s = solids.get(b);
      if (!s) solids.set(b, (s = decompose(b.ring, b.holes).map((r) => ({ r: widen(r), b: ringBox(r, 2) }))));
      for (const q of s) if (hit(q.b, R)) walls.add(q);
    }
    const zones = zonesFor(ctx.clear, R);
    const drops = ctx.lod === 0 ? mod.dropsIn(R) : [];
    const mesh = ctx.mesh('solid:flat');
    mesh.glow = 0;
    const em = new Emitter(mesh, ctx.lod === 0);
    const cand: Piece[] = [], wc: Solid[] = [];
    const lod1 = ctx.lod === 1;
    // gradients sampled on a 4 m lattice and blended, so they stay continuous and cheap
    const G = 4, grads = new Map<number, number[]>();
    const grad = (i: number, j: number, y: number) => {
      const key = ((i + 4096) * 8192 + j + 4096) * 64 + (Math.round(y / 4) + 16);
      let g = grads.get(key);
      if (!g) {
        const x = i * G, z = j * G, D = 2.5;
        let gx = (mod.net.height(x + D, z, y) - mod.net.height(x - D, z, y)) / (2 * D), gz = (mod.net.height(x, z + D, y) - mod.net.height(x, z - D, y)) / (2 * D);
        if (Math.abs(gx) > 0.2 || Math.abs(gz) > 0.2) gx = gz = 0;
        grads.set(key, (g = [gx, gz]));
      }
      return g;
    };
    em.slope = (x, z, y, o) => {
      if (!mod.net.varies(x, z)) { o[0] = 0; o[1] = 1; o[2] = 0; return; }
      const i = Math.floor(x / G), j = Math.floor(z / G), u = x / G - i, v = z / G - j;
      const a = grad(i, j, y), b = grad(i + 1, j, y), c = grad(i, j + 1, y), d = grad(i + 1, j + 1, y);
      const gx = lerp(lerp(a[0], b[0], u), lerp(c[0], d[0], u), v), gz = lerp(lerp(a[1], b[1], u), lerp(c[1], d[1], u), v);
      const l = Math.sqrt(gx * gx + 1 + gz * gz); o[0] = -gx / l; o[1] = 1 / l; o[2] = -gz / l;
    };

    const rich = ctx.lod === 0 && ctx.quality !== 'low';
    const holes = rich ? inletHoles(mod, R, roads, verges, (x, z, y) => ctx.clear.empty || !(ctx.clear.blocked('cut', x, z, 1.5, y, y + 0.3) || ctx.clear.blocked('edges', x, z, 1.5, y, y + 0.3) || ctx.clear.blocked('walks', x, z, 1.5, y, y + 0.3)), !isRich(ctx.quality)) : null;
    const holeIx = holes ? new Layer<Hole>(R) : null;
    for (const h of holes ?? []) holeIx!.add(h);
    const fine = rich ? new Emitter(ctx.mesh(FINE), true) : null, coarse = rich ? new Emitter(ctx.mesh(COARSE), true) : null;
    const grime = fine && isRich(ctx.quality) ? new Grime(ctx) : null;
    const trenches: [Piece, Ring][] = [], cutEdges: [Piece, Ring][] = [];
    for (const p of own) {
      if (lod1 && hiddenFar(ctx, p)) continue;
      let frags: Ring[] = [p.r];
      const cutBy = (r: Ring) => {
        if (frags.length === 1) { const f = frags[0]; if (overlaps(f, r)) { frags = []; subtract(f, r, frags); } return; }
        const o: Ring[] = [];
        const b = ringBox(r);
        for (const f of frags) { if (apart(f, b)) o.push(f); else subtract(f, r, o); }
        frags = o;
      };
      for (const q of roads.query(p.b, cand)) {
        if (q === p || (p.road && ((q.prio < p.prio || (q.prio === p.prio && q.grp < p.grp)) || q.grp === p.grp)) || !hit(p.b, q.b)) continue;
        if (lod1 && rankOf(ctx.city.data.edges[q.edge]) === 0 && hiddenFar(ctx, q)) continue;
        if (!sameLevel(p.y, q.y) && !touches(p, q)) continue;
        cutBy(q.r);
        if (!frags.length) break;
      }
      if (!frags.length) continue;
      if (!p.road) {
        for (const q of verges.query(p.b, cand)) {
          if (q === p || q.prio < p.prio || (q.prio === p.prio && q.grp < p.grp) || q.grp === p.grp || !hit(p.b, q.b) || !sameLevel(p.y, q.y)) continue;
          if (lod1 && hiddenFar(ctx, q)) continue;
          cutBy(q.r);
          if (!frags.length) break;
        }
        if (!frags.length) continue;
        if (!(p.f & (F_AIR | F_UNDER))) for (const w of walls.query(p.b, wc)) {
          if (!hit(p.b, w.b)) continue;
          cutBy(w.r);
          if (!frags.length) break;
        }
        for (const z of zones.nowalk) if (hit(p.b, z.b) && inBand(z, p.y)) cutBy(z.r);
        if (holes?.length) for (const h of holeIx!.query(p.b)) if (hit(p.b, h.b) && Math.abs(h.d.y - p.y) < 1.5) cutBy(h.r);
      }
      for (const z of zones.cut) if (hit(p.b, z.b) && inBand(z, p.y)) cutBy(z.r);
      if (!frags.length) continue;
      const sloped = mod.net.varies(p.cx, p.cz);
      if (sloped && p.road && (frags.length !== 1 || frags[0] !== p.r)) frags = frags.flatMap((f) => refine(mod, f, lod1 ? 7 : 4));
      if (sloped && !p.road && !(p.f & F_PATH)) frags = frags.flatMap((f) => refine(mod, f, 0, true));
      if (p.road) { for (const f of frags) em.ring(p, f, null); continue; }

      if (zones.flat.length) {
        let cut = false;
        for (const z of zones.flat) {
          if (!frags.length || !hit(p.b, z.b) || !inBand(z, p.y)) continue;
          const o: Ring[] = [], inn: Ring[] = [];
          for (const f of frags) subtract(f, z.r, o, inn);
          frags = o;
          if (inn.length) {
            // race corridors read as one drivable surface
            if (z.track) cut = true;
            const fl = { ...p, f: (p.f & ~(F_SOFT | F_TRENCH)) | F_FLAT, grp: -p.grp - 10, mat: z.track ? M.asphalt : p.mat };
            for (const f of inn) em.ring(fl, f, null);
          }
        }
        if (cut && rich && !(p.f & F_DECK)) for (const f of frags) cutEdges.push([p, f]);
      }
      for (const f of frags) {
        const near = drops.length ? drops.filter((d) => touchesDrop(d, f)) : null;
        if (near && near.length) dropped(mod, em, p, f, near, drops);
        else if (coarse && p.f & F_TRENCH) { em.ring({ ...p, grp: -8 }, f, liftAll(f, TRENCH_FLOOR)); trenches.push([p, f]); }
        else if (coarse && p.f & F_BED) {
          em.ring({ ...p, grp: -7 }, f, liftAll(f, KEEP_UP - SINK), M.graniteDark);
          for (const c of chunked(f)) coarse.ring({ ...p, grp: -7 }, c, liftAll(c, KEEP_UP));
        }
        else {
          em.ring(p, f, liftAll(f, KEEP_UP));
          if (grime && !(p.f & (F_UNDER | F_TRENCH))) {
            const k = p.mat === M.grass ? G_TURF : p.mat === M.granite || p.mat === M.pavers || p.mat === M.paversRed ? blocksAt(p.cx, p.cz, p.mat === M.granite) : -1;
            if (k >= 0) grime.ring(k, f, KEEP_UP, 1);
          }
        }
      }
    }

    const sc: Scene = { ctx, mod, em, roads, verges, zones, drops, kerbs: [], holes: holeIx, fine, coarse, grime };
    buildKerbs(sc, kerbs, cand);
    for (const [p, f] of trenches) openDrain(sc, p, f);
    for (const [p, f] of cutEdges) cutKerb(sc, p, f, isRich(ctx.quality));
    if (!lod1 && ctx.quality !== 'low' && own.some((p) => !p.road)) skirts(sc, own);
    if (holes) { modelled(sc, holes); kerbside(sc, own); }
    if (ctx.lod === 0) { details(sc); fittedCorners(sc); plant(sc); kerbHedges(ctx); redMedians(ctx); treePits(sc); }
    plantFullerton(ctx);
    mesh.use(0);
  },
};
export default layer;

function apart(f: Ring, b: Rect) {
  let l = true, r = true, t = true, d = true;
  for (let i = 0; i < f.length; i += ST) {
    const x = f[i], z = f[i + 1];
    if (x > b.minX) l = false; if (x < b.maxX) r = false; if (z > b.minZ) t = false; if (z < b.maxZ) d = false;
    if (!(l || r || t || d)) return false;
  }
  return true;
}

/** Detail left out beyond the near tiles. */
function hiddenFar(ctx: TileCtx, p: Piece) {
  if (p.f & (F_MARGIN | F_UNDER | F_PATH)) return true;
  return p.road && p.edge >= 0 && rankOf(ctx.city.data.edges[p.edge]) === 0 && ctx.city.data.edges[p.edge].length < 60;
}

/** Same-level test at the overlap for long pieces on slopes. */
function touches(p: Piece, q: Piece) {
  if (Math.abs(p.y - q.y) > 6) return false;
  const x = (Math.max(p.b.minX, q.b.minX) + Math.min(p.b.maxX, q.b.maxX)) / 2, z = (Math.max(p.b.minZ, q.b.minZ) + Math.min(p.b.maxZ, q.b.maxZ)) / 2;
  const near = (c: Piece) => { let best = Infinity, y = c.y; for (let i = 0; i < c.r.length; i += ST) { const d = (c.r[i] - x) ** 2 + (c.r[i + 1] - z) ** 2; if (d < best) { best = d; y = c.r[i + 2]; } } return y; };
  return sameLevel(near(p), near(q));
}

/** Split large sloped fragments and resample heights from the shared field so seams close. */
function refine(mod: Model, f: Ring, step: number, verge = false): Ring[] {
  const b = ringBox(f), out: Ring[] = [];
  // one world lattice, so neighbouring fragments break at the same points
  const split = (r: Ring, ax: 0 | 1, lo: number, hi: number, o: Ring[]) => {
    let c: Ring | null = r;
    for (let a = (Math.floor(lo / step) + 1) * step; c && a < hi; a += step) {
      const P = ax ? [0, a, 0, 1] : [a, 0, 1, 0];
      const part = keep(c, P[0], P[1], -P[2], -P[3]);
      if (part && part !== c) o.push(part);
      c = keep(c, P[0], P[1], P[2], P[3]);
    }
    if (c) o.push(c);
  };
  if (verge) out.push(f);
  else { const cols: Ring[] = []; split(f, 0, b.minX, b.maxX, cols); for (const c of cols) { const q = ringBox(c); split(c, 1, q.minZ, q.maxZ, out); } }
  return out.map((r0) => {
    const r = r0 === f ? f.slice() : r0;
    for (let i = 0; i < r.length; i += ST) {
      const w = verge ? 1 - r[i + 6] / 2 : 1;
      if (w <= 0) continue;
      r[i + 2] = lerp(r[i + 2], mod.net.height(r[i], r[i + 1], r[i + 2]), w);
    }
    return r;
  });
}

/** Cut a ring along the chunk grid. */
function chunked(f: Ring): Ring[] {
  const b = ringBox(f);
  let cells = [f];
  for (let c = (Math.floor(b.minX / CHUNK) + 1) * CHUNK; c < b.maxX; c += CHUNK) cells = sliceBy(cells, c, 0, 1, 0);
  for (let c = (Math.floor(b.minZ / CHUNK) + 1) * CHUNK; c < b.maxZ; c += CHUNK) cells = sliceBy(cells, 0, c, 0, 1);
  return cells;
}

const ysBuf: number[] = [];
function liftAll(f: Ring, h: number) { ysBuf.length = f.length / ST; for (let k = 0; k < ysBuf.length; k++) ysBuf[k] = f[k * ST + 2] + h; return ysBuf; }

function touchesDrop(d: Drop, f: Ring): boolean {
  let u0 = Infinity, u1 = -Infinity, l0 = Infinity, l1 = -Infinity;
  if (Math.abs(f[2] - d.y) > 2.5) return false;
  for (let i = 0; i < f.length; i += ST) {
    const px = f[i] - d.x, pz = f[i + 1] - d.z, u = px * d.dx + pz * d.dz, l = px * d.dz - pz * d.dx;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); l0 = Math.min(l0, l); l1 = Math.max(l1, l);
  }
  const w = d.half + d.flare;
  if (u0 >= w || u1 <= -w) return false;
  const hiL = d.kl + d.ramp, loL = -(d.kr + (d.through ? d.rr : d.ramp));
  return l0 < hiL && l1 > loL;
}

function sliceBy(list: Ring[], px: number, pz: number, nx: number, nz: number): Ring[] {
  const o: Ring[] = [];
  for (const r of list) {
    let a = false, b = false;
    for (let i = 0; i < r.length; i += ST) { const d = nx * (r[i] - px) + nz * (r[i + 1] - pz); if (d > 0.03) a = true; else if (d < -0.03) b = true; }
    if (a && b) { const A = keep(r, px, pz, nx, nz), B = keep(r, px, pz, -nx, -nz); if (A) o.push(A); if (B) o.push(B); } else o.push(r);
  }
  return o;
}

function dropped(mod: Model, em: Emitter, p: Piece, f: Ring, near: Drop[], all: Drop[]) {
  let cells = [f.slice()];
  for (const d of near.slice(0, 3)) {
    for (const o of [-d.half - d.flare, -d.half, d.half, d.half + d.flare]) cells = sliceBy(cells, d.x + d.dx * o, d.z + d.dz * o, d.dx, d.dz);
    const lx = d.dz, lz = -d.dx;
    const offs = d.tactile ? [d.kl + T0, d.kl + T1, d.kl + d.ramp, -d.kr - T0, -d.kr - T1, d.through ? -d.kr - d.rr : -d.kr - d.ramp] : [d.kl + d.ramp, -d.kr - d.ramp];
    if (d.drive || d.through || d.fitted) offs.push(d.kl, -d.kr);
    for (const o of offs) cells = sliceBy(cells, d.x + lx * o, d.z + lz * o, lx, lz);
  }
  const others = all.filter((d) => hit(d.b, p.b));
  for (const c of cells) {
    const n = c.length / ST;
    let cx = 0, cz = 0;
    for (let k = 0; k < n; k++) { const i = k * ST; ysBuf[k] = c[i + 2] + raised(mod.lift(c[i], c[i + 1], c[i + 2], others)); cx += c[i]; cz += c[i + 1]; }
    ysBuf.length = n; cx /= n; cz /= n;
    let mat = p.mat, q = p;
    for (const d of near) {
      if (!d.tactile) continue;
      const px = cx - d.x, pz = cz - d.z, u = px * d.dx + pz * d.dz, l = px * d.dz - pz * d.dx, v = l > 0 ? l - d.kl : -l - d.kr;
      if (Math.abs(u) < d.half && v > T0 && v < T1) {
        mat = M.tactile;
        for (let i = 0; i < c.length; i += ST) { const ax = c[i] - d.x, az = c[i + 1] - d.z; c[i + 3] = ax * d.dx + az * d.dz; c[i + 4] = ax * d.dz - az * d.dx; }
        q = { ...p, mat, f: F_FLAT, grp: -3 };
      } else if (p.f & F_SOFT && Math.abs(u) < d.half + d.flare) { mat = M.concrete; q = { ...p, f: p.f & ~F_SOFT, grp: -4 }; }
    }
    em.ring(q, c, ysBuf, mat);
  }
}
const T0 = 0.3, T1 = 0.9;

const iv = [0, 0];
function buildKerbs(sc: Scene, kerbs: Kerb[], cand: Piece[]) {
  const { ctx, zones } = sc, lod0 = ctx.lod === 0;
  const fine = lod0 && ctx.quality !== 'low';
  for (const k of kerbs) {
    const ex = k.bx - k.ax, ez = k.bz - k.az, L = Math.hypot(ex, ez);
    if (L < 0.05 || k.style & K_NONE || (!lod0 && rankOf(ctx.city.data.edges[k.edge]) < 2)) continue;
    let ox = (k.oax + k.obx) / 2, oz = (k.oaz + k.obz) / 2; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    let list = [0, 1];
    const y = (k.ay + k.by) / 2;
    for (const q of sc.roads.query(k.b, cand)) {
      if (q.grp === k.grp || (!lod0 && hiddenFar(ctx, q))) continue;
      if (q.b.minX > k.b.maxX + 0.1 || q.b.maxX < k.b.minX - 0.1 || q.b.minZ > k.b.maxZ + 0.1 || q.b.maxZ < k.b.minZ - 0.1) continue;
      if (!sameLevel(q.y, y) && !(q.f & F_CORE && Math.abs(q.y - y) < 2.5)) continue;
      const sh = 0.06;
      if (segInside(k.ax + ox * sh, k.az + oz * sh, k.bx + ox * sh, k.bz + oz * sh, q.r, 0.01, iv)) list = cutInterval(list, iv[0], iv[1]);
      if (!list.length) break;
    }
    for (const zl of [zones.cut, zones.flat]) for (const z of zl) if (list.length && hit(z.b, k.b) && inBand(z, y) && segInside(k.ax, k.az, k.bx, k.bz, z.r, 0, iv)) list = cutInterval(list, iv[0], iv[1]);
    const e = ctx.city.data.edges[k.edge];
    const whole = list.length === 2 && list[0] === 0 && list[1] === 1;
    for (let n = 0; n < list.length; n += 2) {
      const t0 = list[n], t1 = list[n + 1], len = (t1 - t0) * L;
      if (len < 0.08) continue;
      const run = span(k, t0, t1, L);
      const mx = (run.ax + run.bx) / 2, mz = (run.az + run.bz) / 2;
      // a kerb with carriageway on both sides, or none in front of it, is debris
      if (topAt(sc.roads, mx + ox * 0.3, mz + oz * 0.3, y) || topAt(sc.roads, mx + ox * 0.12, mz + oz * 0.12, y)) continue;
      if (!whole && len < 1.2) continue;
      if (!whole && k.prio < ROAD_BASE && len < 2.5 && !topAt(sc.verges, mx + ox * 0.4, mz + oz * 0.4, y)) continue;
      if (!topAt(sc.roads, mx - ox * 0.12, mz - oz * 0.12, y) && !topAt(sc.roads, mx - ox * 0.4, mz - oz * 0.4, y) && !(Math.abs(y - k.ay) > 0.9)) continue;
      if (sc.mod.net.varies(run.ax, run.az)) { run.ay = sc.mod.net.height(run.ax, run.az, run.ay); run.by = sc.mod.net.height(run.bx, run.bz, run.by); }
      if (k.style & K_DECK) {
        // decks: kerbs only where a walkway or median backs them; parapets belong to structures
        const mx = (run.ax + run.bx) / 2 + ox * 0.2, mz = (run.az + run.bz) / 2 + oz * 0.2;
        const back = topAt(sc.verges, mx, mz, y);
        if (!back || e.grade === 'tunnel') continue;
      }
      emitRun(sc, run, ox, oz, lod0, fine);
    }
  }
}

function span(k: Kerb | KerbRun, t0: number, t1: number, L: number): KerbRun {
  return { ax: lerp(k.ax, k.bx, t0), az: lerp(k.az, k.bz, t0), ay: lerp(k.ay, k.by, t0), bx: lerp(k.ax, k.bx, t1), bz: lerp(k.az, k.bz, t1), by: lerp(k.ay, k.by, t1),
    oax: lerp(k.oax, k.obx, t0), oaz: lerp(k.oaz, k.obz, t0), obx: lerp(k.oax, k.obx, t1), obz: lerp(k.oaz, k.obz, t1), s: k.s + t0 * L, len: (t1 - t0) * L, k: 'k' in k ? k.k : k, top: 1 };
}

function emitRun(sc: Scene, r: KerbRun, ox: number, oz: number, lod0: boolean, fine: boolean) {
  const { ctx, em } = sc;
  const textured = STRIPED >= 0;
  const painted = !!(r.k.style & K_PAINT) && (textured || (lod0 && ctx.quality !== 'low'));
  // kerb joints and stripes run along v
  em.swap = true;
  const cuts = [0, 1];
  const local = lod0 ? sc.drops.filter((d) => r.ax > d.b.minX - r.len && r.ax < d.b.maxX + r.len && r.az > d.b.minZ - r.len && r.az < d.b.maxZ + r.len) : [];
  for (const d of local) {
    const ua = (r.ax - d.x) * d.dx + (r.az - d.z) * d.dz, ub = (r.bx - d.x) * d.dx + (r.bz - d.z) * d.dz;
    if (Math.abs(ub - ua) < 1e-3) continue;
    for (const o of [-d.half - d.flare, -d.half, d.half, d.half + d.flare]) { const t = (o - ua) / (ub - ua); if (t > 0.01 && t < 0.99) cuts.push(t); }
  }
  if (sc.holes && modelledKerb(sc, r)) {
    em.swap = false;
    sc.kerbs.push(r);
    // split on the chunk grid so long kerbs switch level in step
    for (const [a, b] of [[r.ax, r.bx], [r.az, r.bz]]) for (let c = (Math.floor(Math.min(a, b) / CHUNK) + 1) * CHUNK; c < Math.max(a, b); c += CHUNK) { const t = (c - a) / (b - a); if (t * r.len > 0.3 && (1 - t) * r.len > 0.3) cuts.push(t); }
    cuts.sort((a, b) => a - b);
    const fitted = isFitted(ctx.city.data.edges[r.k.edge]);
    const up = (t: number) => !local.length || sc.mod.lift(lerp(r.ax, r.bx, t), lerp(r.az, r.bz, t), r.ay, local) === 1;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const t0 = cuts[i], t1 = cuts[i + 1];
      if ((t1 - t0) * r.len < 0.02) continue;
      const q = cuts.length === 2 ? r : span(r, t0, t1, r.len);
      if (!(up(t0) && up(t1) && up((t0 + t1) / 2))) { em.swap = true; plainRun(sc, q, ox, oz, lod0, fine, local, painted, em); r.top = Math.min(r.top, q.top); continue; }
      const spans = kerbSpans(q, sc.holes);
      if (fitted) kerbStones(sc, q, spans); else streetKerb(sc, q, spans);
      sc.coarse!.swap = true;
      for (const [a, b] of spans) plainRun(sc, a === 0 && b === q.len ? q : span(q, a / q.len, b / q.len, q.len), ox, oz, lod0, fine, [], painted, sc.coarse!);
    }
    em.swap = false;
    return;
  }
  sc.kerbs.push(r);
  plainRun(sc, r, ox, oz, lod0, fine, local, painted, em, cuts);
}

function plainRun(sc: Scene, r: KerbRun, ox: number, oz: number, lod0: boolean, fine: boolean, local: Drop[], painted: boolean, em: Emitter, cuts = [0, 1]) {
  const textured = STRIPED >= 0;
  const UNIT = 0.5;
  if (painted && !textured) for (let s = Math.ceil(r.s / UNIT) * UNIT; s < r.s + r.len; s += UNIT) { const t = (s - r.s) / r.len; if (t * r.len > 0.2 && (1 - t) * r.len > 0.2) cuts.push(t); }
  cuts.sort((a, b) => a - b);
  const at = (t: number, o: number, h: number) => {
    const vx = lerp(r.oax, r.obx, t), vz = lerp(r.oaz, r.obz, t);
    return [lerp(r.ax, r.bx, t) + vx * o, lerp(r.ay, r.by, t) + h, lerp(r.az, r.bz, t) + vz * o];
  };
  const liftAt = (t: number) => (local.length ? sc.mod.lift(lerp(r.ax, r.bx, t), lerp(r.az, r.bz, t), r.ay, local) : 1);
  let prev = 0, la = liftAt(0);
  const m = em.m, KW = 0.16, CAP = 0.008;
  let fa = 1;
  for (let i = 1; i < cuts.length; i++) {
    const t = cuts[i];
    if (t - prev < 1e-4) continue;
    const lb = liftAt(t);
    // the striped texture has 0.75 m units; compress them to 0.5 m
    const k = painted && textured && la > 0.5 && lb > 0.5 ? 1.5 : 1, u0 = (r.s + prev * r.len) * k, u1 = (r.s + t * r.len) * k;
    const ha = raised(la), hb = raised(lb);
    const g = 0.86 + 0.16 * noise(r.ax / 5 + t, r.az / 5, 9);
    if (painted && textured && la > 0.5 && lb > 0.5) { m.sid = STRIPED; m.r = m.g = m.b = 0.92 + 0.1 * (g - 0.86); }
    else if (painted && la > 0.95 && lb > 0.95) {
      const unit = Math.floor((u0 + u1) / 2 / UNIT);
      m.sid = SID[M.concrete];
      const v = (unit & 1 ? 0.09 : 1.5) * (0.9 + 0.15 * hash(unit, r.k.edge));
      m.r = m.g = m.b = v;
    } else { const v = local.some((d) => d.fitted) ? g * 1.5 : g; m.sid = SID[M.kerb]; m.r = v; m.g = v; m.b = v * 0.97; }
    if (fine && la > 0.95 && lb > 0.95 && (!painted || textured)) {
      em.quad(at(prev, -0.015, -0.02), at(t, -0.015, -0.02), at(t, 0, hb - 0.035), at(prev, 0, ha - 0.035), -ox, 0.12, -oz, u0, u1, -0.02, ha - 0.035, 0.55, 0.95);
      em.quad(at(prev, 0, ha - 0.035), at(t, 0, hb - 0.035), at(t, 0.035, hb + CAP), at(prev, 0.035, ha + CAP), -ox * 0.7, 0.7, -oz * 0.7, u0, u1, 0.12, 0.16);
      em.quad(at(prev, 0.035, ha + CAP), at(t, 0.035, hb + CAP), at(t, KW, hb + CAP), at(prev, KW, ha + CAP), 0, 1, 0, u0, u1, 0.16, 0.3);
    } else {
      em.quad(at(prev, 0, -0.02), at(t, 0, -0.02), at(t, 0, hb + (lod0 ? CAP : 0)), at(prev, 0, ha + (lod0 ? CAP : 0)), -ox, 0, -oz, u0, u1, -0.02, 0.15, 0.55, 1);
      if (lod0) em.quad(at(prev, 0, ha + CAP), at(t, 0, hb + CAP), at(t, KW, hb + CAP), at(prev, KW, ha + CAP), 0, 1, 0, u0, u1, 0.15, 0.31);
    }
    fa = Math.min(fa, la, lb);
    prev = t; la = lb;
  }
  em.swap = false;
  r.top = fa;
}

/** Close exposed outer edges of raised paving down to the ground. */
function skirts(sc: Scene, own: Piece[]) {
  const { em, ctx } = sc;
  for (const p of own) {
    if (p.road || p.f & F_UNDER || p.f & F_FRONT) continue;
    const r = p.r, n = r.length;
    for (let i = 0; i < n; i += ST) {
      const j = (i + ST) % n;
      if (r[i + 6] < 0.3 && r[j + 6] < 0.3) continue;
      const ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], L = Math.hypot(ex, ez);
      if (L < 0.1) continue;
      const ox = ez / L, oz = -ex / L;
      // sample exposure; split long edges only when partly covered
      const k = Math.max(1, Math.min(8, Math.ceil(L / 2.5)));
      let start = -1;
      for (let q = 0; q <= k; q++) {
        let open = false;
        if (q < k) {
          const t = (q + 0.5) / k, x = r[i] + ex * t + ox * 0.08, z = r[i + 1] + ez * t + oz * 0.08, y = lerp(r[i + 2], r[j + 2], t);
          open = !topAt(sc.verges, x, z, y) && !topAt(sc.roads, x, z, y)
            && topAt(sc.verges, x - ox * 0.16, z - oz * 0.16, y)?.grp === p.grp
            && (ctx.clear.empty || !(ctx.clear.blocked('cut', x, z, 0.2, y, y + 0.2) || ctx.clear.blocked('edges', x, z, 0.2, y, y + 0.2)));
        }
        if (open && start < 0) start = q;
        if (!open && start >= 0) {
          const a = start / k, b = q / k;
          const P = (t: number, dn: boolean) => {
            const x = r[i] + ex * t, z = r[i + 1] + ez * t, y = lerp(r[i + 2], r[j + 2], t);
            return [x, dn ? Math.min(y - 0.35, p.f & F_DECK ? y - 0.35 : ctx.city.ground(x, z) - 0.2) : y + raised(sc.mod.lift(x, z, y)), z];
          };
          em.m.sid = SID[p.f & F_SOFT ? M.concreteWeathered : p.mat]; em.m.r = em.m.g = em.m.b = 0.8;
          em.quad(P(a, true), P(b, true), P(b, false), P(a, false), ox, 0, oz, a * L, b * L, 0, 0.4, 0.6, 0.95);
          start = -1;
        }
      }
    }
  }
}

/** Low clipped hedges down some mulched medians; the vegetation renderer draws them. */
function plant(sc: Scene) {
  const { ctx } = sc, lines: NonNullable<Planting['lines']> = [];
  for (const s of strips(ctx.city, ctx.rect, (e) => e.grade === 'ground' && !hasNarrowMedian(e) && rankOf(e) >= 3 && rankOf(e) <= 5 && !!e.name && e.name !== 'Esplanade Drive' && (/^(Fullerton Road|Nicoll Highway|Bayfront Avenue)$/.test(e.name) || hash(hashStr(e.name), 17) < 0.6), 'median', (x, z, y) => topAt(sc.roads, x, z, y) ?? topAt(sc.verges, x, z, y))) {
    if (s.width < 1.2 || s.pts.length < 9) continue;
    let run: [number, number, number][] = [];
    const flush = () => { if (run.length > 2) lines.push({ species: 'hedge-low', points: run, opts: { seed: Math.floor(hash(run[0][0] | 0, run[0][2] | 0) * 1e6) } }); run = []; };
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = s.pts[i], y = s.pts[i + 1], z = s.pts[i + 2];
      // the fitted Fullerton median is grass with a palisade
      if ((x > -10 && x < 100 && z > -360 && z < -160) || yielded(x, z) || (!ctx.clear.empty && (['props', 'edges', 'cut'] as const).some((k) => ctx.clear.blocked(k, x, z, 1, y, y + 1)))) flush(); else run.push([x, y, z]);
    }
    flush();
  }
  if (lines.length) ctx.plant({ lines });
}

/** Far tiles: plain ribbons, no clipping. */
function buildFar(ctx: TileCtx) {
  const m = ctx.mesh('solid:flat'), c = ctx.city, mod = model(ctx.city);
  m.use('asphalt');
  for (const e of c.edgesIn(ctx.rect, 20)) {
    if (e.grade === 'tunnel' || (e.kind === 'service' && !e.name) || hidden(ctx, e.id)) continue;
    const id = simplify(e.pts, e.cum, 0.8, 0.3);
    const lift = 0.05 + (e.width / 200);
    m.use(roadMat(e) === M.asphaltWorn ? 'asphaltWorn' : 'asphalt');
    const out: number[] = [];
    // ensure long spans are split so ownership is local
    const pts: number[] = [];
    id.forEach((k, n) => {
      if (n) { const a = id[n - 1], q = Math.ceil((e.cum[k] - e.cum[a]) / 64); for (let i = 1; i < q; i++) { const t = i / q; pts.push(lerp(e.pts[a * 3], e.pts[k * 3], t), lerp(e.pts[a * 3 + 1], e.pts[k * 3 + 1], t), lerp(e.pts[a * 3 + 2], e.pts[k * 3 + 2], t)); out.push(lerp(e.cum[a], e.cum[k], t)); } }
      pts.push(e.pts[k * 3], e.pts[k * 3 + 1], e.pts[k * 3 + 2]); out.push(e.cum[k]);
    });
    const N = out.length, sec: number[] = [];
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
      const dx = pts[b] - pts[a], dz = pts[b + 2] - pts[a + 2], l = Math.hypot(dx, dz) || 1, h = mod.net.halfWidth(e, out[i]);
      sec.push(pts[i * 3] + (dz / l) * h, pts[i * 3 + 1] + lift, pts[i * 3 + 2] - (dx / l) * h, pts[i * 3] - (dz / l) * h, pts[i * 3 + 2] + (dx / l) * h);
    }
    let base = -1;
    for (let i = 0; i + 1 < N; i++) {
      const mx = (pts[i * 3] + pts[i * 3 + 3]) / 2, mz = (pts[i * 3 + 2] + pts[i * 3 + 5]) / 2;
      if (!ctx.owns(mx, mz) || (!ctx.clear.empty && ctx.clear.blocked('cut', mx, mz, 0, pts[i * 3 + 1], pts[i * 3 + 1] + 0.2))) { base = -1; continue; }
      const add = (k: number) => { const o = k * 5; const v = m.v(sec[o], sec[o + 1], sec[o + 2], 0, 1, 0, sec[o], -sec[o + 2]); m.v(sec[o + 3], sec[o + 1], sec[o + 4], 0, 1, 0, sec[o + 3], -sec[o + 4]); return v; };
      if (base < 0) base = add(i);
      const nx = add(i + 1);
      // left(0) right(1): travelling forward, up-facing is right, right', left'
      m.tri(base + 1, nx + 1, nx); m.tri(base + 1, nx, base);
      base = nx;
    }
  }
}
