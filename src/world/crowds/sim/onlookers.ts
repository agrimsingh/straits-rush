/** Informal onlookers behind the barriers, derived from the live route wherever the kit placed no stand. */
import { Rng } from '../../../core/rng';
import type { RouteSample, TrackRuntime } from '../../../sim/trackTypes';
import type { CrowdSpot } from '../api';
import type { City, CityTile } from './city';
import type { Corridor } from './clearance';
import { bounds, hash01, headingOf, inRing, segDist2 } from './geom';
import { barrierLine } from './barrierline';
import { crowdHotspots, hotspotAt, type Hotspot, type SignShadow } from './crowdplan';
import { branchesOf, routeHints, type Branch, type RouteHints } from './routehints';
import type { LandmarkDeck } from './sources';
import { Planting } from './planting';
import type { DrawnFloor } from './drawnfloor';
import { BLDG, DECKC, GREEN, ROAD, VOID, WATER } from './raster';

const STEP = 22;

/** A derived spot that remembers its party and how readily it gives way under budget. */
export interface LineSpot extends CrowdSpot { party?: number; rank?: number; lean?: boolean; stool?: boolean; /** Outward direction and depth behind the front line. */ ox?: number; oz?: number; d?: number; chat?: boolean; keen?: boolean; walk?: number }

/** Occupancy of trackside geometry on a 1 m grid, so onlookers keep out of masts, signs and hoardings. */
export class Occupancy {
  private cells = new Set<number>();
  private static key(i: number, j: number) { return (i + 32768) * 65536 + j + 32768; }
  mark(x: number, z: number) { this.cells.add(Occupancy.key(Math.floor(x), Math.floor(z))); }
  /** Only the cell under the point. */
  exact(x: number, z: number) { return this.cells.has(Occupancy.key(Math.floor(x), Math.floor(z))); }
  has(x: number, z: number) {
    const i = Math.floor(x - 0.5), j = Math.floor(z - 0.5);
    return this.cells.has(Occupancy.key(i, j)) || this.cells.has(Occupancy.key(i + 1, j)) || this.cells.has(Occupancy.key(i, j + 1)) || this.cells.has(Occupancy.key(i + 1, j + 1));
  }
  /** Rasterise the footprint of triangles that reach into body height. */
  addTriangles(pos: ArrayLike<number>, idx: ArrayLike<number> | null, ground: (x: number, z: number) => number) {
    const n = idx ? idx.length : pos.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
      const ax = pos[a], az = pos[a + 2], bx = pos[b] - ax, bz = pos[b + 2] - az, cx = pos[c] - ax, cz = pos[c + 2] - az;
      const lo = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]), hi = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
      const g = ground(ax, az);
      if (lo > g + 2 || hi < g + 0.3) continue;
      const k = Math.min(24, Math.ceil(Math.max(Math.hypot(bx, bz), Math.hypot(cx, cz)) / 0.8));
      if (k <= 1) { this.mark(ax, az); continue; }
      for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) this.mark(ax + (bx * u + cx * v) / k, az + (bz * u + cz * v) / k);
    }
  }
}

export interface OnlookerSite {
  rt: TrackRuntime; cor: Corridor; city: City;
  /** True near stands, lines and props the kit already placed. */
  taken: (x: number, z: number, s: number, side: number, route?: string) => boolean;
  blocked: (x: number, y: number, z: number) => boolean;
  /** The same test without the margin of the coarse grid, for standing close to a barrier. */
  tight?: (x: number, y: number, z: number) => boolean;
  zoned?: (x: number, y: number, z: number) => boolean;
  hints?: RouteHints;
  bare?: boolean;
  /** Fuller crowds on the high quality tiers. */
  rich?: number;
  branches?: { b: Branch; hints: RouteHints }[];
  hotspots?: Hotspot[];
  signs?: SignShadow | null;
  /** Measures what is drawn around candidate spots. */
  measure?: (spots: { x: number; y: number; z: number }[]) => Generator<void, DrawnFloor | null>;
}

interface Frame { x: number; y: number; z: number; ox: number; oz: number; tx: number; tz: number; w: number; wet: boolean; high: boolean; open: boolean }

export function onlookers(site: OnlookerSite, t: CityTile): CrowdSpot[] {
  const g = onlookersOver(site, t);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** The same work in slices, so it can be spread over several frames. */
export function* onlookersOver(site: OnlookerSite, t: CityTile): Generator<void, CrowdSpot[]> {
  const out: CrowdSpot[] = [], cache: { plants: Planting | null } = { plants: null };
  yield* line(site, t, out, cache, null, (site.hints ??= routeHints(site.rt, site.bare)));
  site.branches ??= branchesOf(site.rt).map((b) => ({ b, hints: routeHints(site.rt, site.bare, b.index) }));
  for (const { b, hints } of site.branches) if (b.box[2] > t.r.x0 - 70 && b.box[0] < t.r.x0 + 326 && b.box[3] > t.r.z0 - 70 && b.box[1] < t.r.z0 + 326) yield* line(site, t, out, cache, b, hints);
  if (!out.length || !site.measure) return out;
  yield;
  const D = yield* site.measure(out.map((s) => s.pos));
  if (!D) return out;
  const kept: CrowdSpot[] = [], city = site.city;
  const clear = (x: number, y: number, z: number) => {
    const c = city.cell(x, z);
    return !D.blocked(x, z) && (city.free(x, z) || c === ROAD) && !cache.plants?.at(x, z) && Math.abs(city.floor(x, z) - y) <= 0.3 && !(site.tight ?? site.blocked)(x, y, z) && !site.cor.nearBarrier(x, y, z, 0.3);
  };
  const roomy = (i: number, x: number, z: number, r2: number) => {
    for (let q = Math.max(0, i - 60); q < Math.min(out.length, i + 60); q++) if (q !== i && (out[q].pos.x - x) ** 2 + (out[q].pos.z - z) ** 2 <= r2) return false;
    return true;
  };
  // The track keeps a wide margin around its barriers; where the drawn barrier is known, step up to it.
  for (let i = 0; i < out.length; i++) {
    if (i % 24 === 23) yield;
    const o = out[i] as LineSpot, p = o.pos;
    if (o.ox === undefined || o.oz === undefined || D.blocked(p.x, p.z)) continue;
    const back = o.d ?? 0, fx = p.x - o.ox * back, fz = p.z - o.oz * back;
    let step = 0, hit = false;
    for (let r = 0.25; r <= 2.25; r += 0.25) {
      const x = fx - o.ox * r, z = fz - o.oz * r;
      if (D.blocked(x, z)) { hit = true; break; }
      const c = city.cell(x, z);
      if (!(city.free(x, z) || c === ROAD) || cache.plants?.at(x, z) || site.cor.nearDrive(x, p.y, z, 1.1) || site.zoned?.(x, p.y, z) || Math.abs(D.floor(x, p.y, z) - D.floor(p.x, p.y, p.z)) > 0.25) break;
      step = r;
    }
    if (!hit || step <= 0) continue;
    const x = p.x - o.ox * step, z = p.z - o.oz * step;
    if (!D.blocked(x, z) && !cache.plants?.at(x, z) && roomy(i, x, z, 0.26)) { p.x = x; p.z = z; }
  }
  for (let i = 0; i < out.length; i++) {
    if (i % 24 === 23) yield;
    const o = out[i] as LineSpot, p = o.pos, h = o.heading ?? 0, bx = o.ox ?? Math.sin(h), bz = o.oz ?? Math.cos(h);
    if (o.walk) {
      // A stroll needs level, open ground end to end.
      const wx = -Math.sin(h), wz = -Math.cos(h), y0 = D.floor(p.x, p.y, p.z);
      let ok = !D.blocked(p.x, p.z);
      for (let r = -o.walk; r <= o.walk && ok; r += 0.5) { const x = p.x + wx * r, z = p.z + wz * r; ok = !D.blocked(x, z) && Math.abs(D.floor(x, p.y, z) - y0) < 0.12; }
      if (!ok) continue;
      p.y = y0; kept.push(o); continue;
    }
    if (D.blocked(p.x, p.z)) {
      // Step back from a railing or planter when there is room, staying as close as it allows.
      const flat = Math.abs(city.floor(p.x, p.z) - p.y) < 0.3;
      let moved = false;
      for (let k = 0; flat && k < 8 && !moved; k++) {
        const a = headingOf(-bx, -bz) + Math.PI + (k < 4 ? 0 : k % 2 ? 1.57 : -1.57), r = k < 4 ? 0.35 + k * 0.4 : k < 6 ? 0.7 : 1.3, x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r;
        if (clear(x, p.y, z) && roomy(i, x, z, 0.28)) { p.x = x; p.z = z; moved = true; }
      }
      if (!moved) continue;
    }
    if (site.signs?.hides(p.x, p.y, p.z, bx, bz)) continue;
    p.y = D.floor(p.x, p.y, p.z);
    kept.push(o);
    // Somebody sits on a low ledge or step just behind, or leans back on a wall there.
    const roll = hash01(Math.floor(p.x * 8) * 7919 + Math.floor(p.z * 8));
    if (roll < 0.5 && !o.chat && !o.keen && Math.abs(city.floor(p.x, p.z) - p.y) < 0.5) for (let r = 1; r <= 2.2; r += 0.4) {
      const x = p.x + bx * r, z = p.z + bz * r;
      if (cache.plants?.at(x, z) || site.cor.nearBarrier(x, p.y, z, 1)) break;
      const top = D.ledge(x, p.y, z);
      if (top === top) {
        const fx = x - bx * 0.55, fz = z - bz * 0.55;
        if (!D.blocked(fx, fz) && Math.abs(D.floor(fx, p.y, fz) - p.y) < 0.1 && roomy(i, x, z, 0.8) && roomy(i, fx, fz, 0.3) && !kept.some((q, n) => n > kept.length - 20 && q.seatHeight && (q.pos.x - x) ** 2 + (q.pos.z - z) ** 2 < 0.8))
          kept.push({ pos: { x, y: p.y, z }, heading: headingOf(-bx, -bz), pose: 'sit', seatHeight: top - p.y, party: o.party, rank: 0 } as LineSpot);
        break;
      }
      if (D.blocked(x, z)) {
        const wx = x - bx * 0.4, wz = z - bz * 0.4;
        if (roll < 0.2 && r > 1.2 && clear(wx, p.y, wz) && roomy(i, wx, wz, 0.8) && D.blocked(x + bz * 0.6, z - bx * 0.6) && D.blocked(x - bz * 0.6, z + bx * 0.6))
          kept.push({ pos: { x: wx, y: D.floor(wx, p.y, wz), z: wz }, heading: headingOf(-bx, -bz), pose: 'lean', party: o.party, rank: 0.2 } as LineSpot);
        break;
      }
    }
  }
  return kept;
}


function* line(site: OnlookerSite, t: CityTile, out: CrowdSpot[], cache: { plants: Planting | null }, br: Branch | null, hints: RouteHints): Generator<void, void> {
  const { rt, cor, city } = site, rich = site.rich ?? 0, x0 = t.r.x0, z0 = t.r.z0, L = br ? br.length : rt.length, before = out.length;
  const inside = (x: number, z: number) => x >= x0 && x < x0 + 256 && z >= z0 && z < z0 + 256;
  const at = (s: number): RouteSample => br ? rt.sampleAt(br.main(Math.max(1, Math.min(L - 1, s))), br.id) : rt.sampleAt(rt.loop ? ((s % L) + L) % L : Math.max(0, Math.min(L, s)));
  const edgeOf = (q: RouteSample, side: number) => { const e = side > 0 ? q.left : q.right; return (e?.halfWidth ?? q.halfWidth) + Math.max(0, e?.runoff ?? 0); };
  const wetAt = (q: RouteSample) => q.traversal === 'water' || (q.surface === 'water' && (!q.traversal || q.traversal === 'road'));
  const watchable = (q: RouteSample) => wetAt(q) || !q.traversal || q.traversal === 'road';
  // Lanes of the same street left outside the barriers are closed for the race and hold spectators too.
  const open = (x: number, z: number) => city.free(x, z) || city.cell(x, z) === ROAD;
  const up = { y: 0, kind: 0 };
  const raised = (x: number, z: number, y: number, d: number) => (city.src.raised?.(x, y, z, up) && y - up.y < 1.8 && up.y - y < 1 && (up.kind === 1 || d < 8) ? up.y : NaN);
  const roofs: LandmarkDeck[] = city.src.decks.filter((k) => !k.flush && !k.step && k.box.maxX > x0 - 60 && k.box.minX < x0 + 316 && k.box.maxZ > z0 - 60 && k.box.minZ < z0 + 316);
  const onRoof = (x: number, y: number, z: number) => {
    for (const k of roofs) {
      if (x < k.box.minX || x > k.box.maxX || z < k.box.minZ || z > k.box.maxZ || !inRing(x, z, k.ring)) continue;
      const h = k.y(x, z);
      if (Math.abs(h - y) < 1.5 && !k.solids?.some((r) => inRing(x, z, r))) return h;
    }
    return NaN;
  };
  // No cheering crowds on the grounds of places of worship.
  const shrines = [...(city.src.shrines?.values() ?? [])].filter((r) => { const b = bounds(r); return b.maxX > x0 - 60 && b.minX < x0 + 316 && b.maxZ > z0 - 60 && b.minZ < z0 + 316; });
  const hallowed = (x: number, z: number) => shrines.some((r) => r.some((a, i) => { const b = r[(i + 1) % r.length]; return segDist2(x, z, a[0], a[1], b[0], b[1]) < 22 * 22; }));
  let onDeck = false;
  /** Standing height `d` metres behind the barrier, or NaN. */
  const ground = (q: Frame, x: number, z: number, d: number) => {
    onDeck = false;
    const y = q.y;
    if (q.high) {
      // Rooftops and skyways: only on a published deck, clear of its edge.
      const h = onRoof(x, y, z);
      if (Number.isNaN(h) || Number.isNaN(onRoof(x + 1.2, y, z)) || Number.isNaN(onRoof(x - 1.2, y, z)) || Number.isNaN(onRoof(x, y, z + 1.2)) || Number.isNaN(onRoof(x, y, z - 1.2))) return NaN;
      onDeck = true; return h;
    }
    const c = city.cell(x, z);
    if (c < 0) return NaN;
    if (q.wet) {
      // Quays and banks above the water.
      if (c === DECKC || c === ROAD || !city.free(x, z) || city.onDeck(x, z)) return NaN;
      const g = city.floor(x, z);
      return g - y > 0.2 && g - y < 7 ? g : NaN;
    }
    const flat = c !== DECKC && open(x, z) && !city.onDeck(x, z), g = flat ? city.floor(x, z) : NaN;
    if (Math.abs(g - y) <= 1.2) return g;
    // Footways and closed lanes of the bridge the track runs over.
    const r = raised(x, z, y, d);
    if (!Number.isNaN(r)) { onDeck = true; return r; }
    if (roofs.length && y - city.ground(x, z) > 1.2) {
      const h = onRoof(x, y, z);
      if (!Number.isNaN(h) && !Number.isNaN(onRoof(x + 0.8, y, z)) && !Number.isNaN(onRoof(x - 0.8, y, z))) { onDeck = true; return h; }
    }
    // A quay above a slipway.
    if (g - y > 1.2 && g - y < 4 && c !== ROAD) return g;
    // Beside a raised approach people watch from the ground below, never from under a deck.
    return y - g > 0 && y - g < 3.2 && c !== ROAD && city.src.deckY?.(x, y, z, 1.5) === undefined ? g : NaN;
  };
  const spot = (q: Frame, d: number, j: number) => {
    const x = q.x + q.ox * (q.w + d) - q.oz * j, z = q.z + q.oz * (q.w + d) + q.ox * j;
    const y = ground(q, x, z, d);
    if (Number.isNaN(y)) return null;
    // Lower ground has to sit further out for heads to clear the barrier.
    if (q.y - y > 1.2 && d < 1.5 + (q.y - y) * (onDeck ? 2.5 : 1.3)) return null;
    if (!onDeck) {
      if (cache.plants?.at(x, z)) return null;
      if (!open(x + 0.6, z) || !open(x - 0.6, z) || !open(x, z + 0.6) || !open(x, z - 0.6)) return null;
      if ((d > 9 || q.wet) && city.src.onRoad?.(x, y, z)) return null;
    }
    // Nobody hidden behind a building.
    if (!onDeck && d > 3) for (let k = 1; k < d - 0.5; k += 1.5) if (city.cell(q.x + q.ox * (q.w + k) - q.oz * j, q.z + q.oz * (q.w + k) + q.ox * j) === BLDG) return null;
    if ((site.tight && site.measure && d < 6 ? site.tight : site.blocked)(x, y, z) || cor.nearBarrier(x, y, z, q.open ? 1.5 : 0.3)) return null;
    if (site.signs?.hides(x, y, z, q.ox, q.oz)) return null;
    // Keep a clear view of the track.
    if (cache.plants && !onDeck) for (let k = 2.5; k < d - 1; k += 0.75) if (cache.plants.at(q.x + q.ox * (q.w + k) - q.oz * j, q.z + q.oz * (q.w + k) + q.ox * j) === 3) return null;
    return { x, y, z };
  };
  const frame = (s: number, side: number): Frame | null => {
    const p = at(s);
    if (!watchable(p)) return null;
    const e = side > 0 ? p.left : p.right, l = Math.hypot(p.tangent.x, p.tangent.z) || 1, tx = p.tangent.x / l, tz = p.tangent.z / l, wet = wetAt(p);
    return { x: p.center.x, y: p.center.y, z: p.center.z, ox: tz * side, oz: -tx * side, tx, tz, w: edgeOf(p, side), wet, high: !wet && p.center.y - city.ground(p.center.x, p.center.z) > 30, open: !wet && e?.kind === 'verge' };
  };
  const spots = br ? [] : (site.hotspots ??= crowdHotspots(rt));
  // Hotspots take one long stretch; ordinary stretches keep clear of them.
  const stops: number[] = [];
  for (const h of spots) if (h.side) stops.push(h.s);
  for (let s = br ? 30 : STEP / 2; s < L - (br ? 25 : STEP / 4); s += STEP) if (!spots.some((h) => h.side && Math.abs(h.s - s) < 28)) stops.push(s);
  stops.sort((a, b) => a - b);
  for (const s of stops) {
    const q = at(s), c = { x: q.center.x, z: q.center.z }, tx = q.tangent.x, tz = q.tangent.z;
    if (c.x < x0 - 70 || c.x > x0 + 326 || c.z < z0 - 70 || c.z > z0 + 326 || !watchable(q)) continue;
    const wet = wetAt(q), high = !wet && q.center.y - city.ground(c.x, c.z) > 30;
    if (high && !roofs.length) continue;
    const sides = [1, -1].map((sd) => ({ e: sd > 0 ? q.left : q.right, w: edgeOf(q, sd) }));
    let curve = 0;
    for (const d of [-30, -15, 0, 15, 30]) { const k = at(s + d).curvature; if (Math.abs(k) > Math.abs(curve)) curve = k; }
    const bend = Math.abs(curve) > 0.007;
    const start = !br && (s < 260 || s > L - 200);
    yield;
    for (const side of [1, -1]) {
      const rng = new Rng(Math.floor(s) * 31 + (side > 0 ? 7 : 19) + (br ? br.index * 104729 : 0));
      const { e: edge, w: hw } = sides[side > 0 ? 0 : 1];
      if (edge && edge.kind !== 'wall' && edge.kind !== 'verge') continue;
      const hint = hints(s, side), { wanted, hushed, park } = hint, share = hint.share * (br && !wanted ? br.share : 1);
      // Furniture on rooftops is rarely mapped, so a request for no crowd holds there.
      if (share <= 0 || (high && hushed)) continue;
      const lx = tz * side, lz = -tx * side;
      let shore = wet;
      for (let d = 12; d <= 60 && !shore && !high; d += 12) shore = city.cell(c.x + lx * (hw + d), c.z + lz * (hw + d)) === WATER || !!city.src.isWater?.(c.x + lx * (hw + d), c.z + lz * (hw + d));
      const H = hotspotAt(spots, rt, s);
      if (!rng.chance((wanted || H ? 1 : start || bend || rich ? 1 : shore ? 0.9 : 0.85) * Math.min(1, share * (2.2 + rich * 0.5)))) continue;
      const quiet = share < 0.6 || high || (!!park && !wanted), corner = Math.abs(curve) > 0.014;
      // How much of a draw this stretch is; it drifts slowly along the route.
      const draw = hash01(Math.floor(s / 110) * 131 + (side > 0 ? 3 : 11) + (br ? br.index * 977 : 0));
      const hot = !quiet && !wet && (wanted || !!H || (Math.abs(curve) > 0.02 && draw > 0.3) || (share > 1.1 && draw > 0.6));
      const busy = hot ? 2 : quiet ? (park ? 1.4 : 0.8) + rich * 0.3 : wet ? 0.9 : draw < 0.45 && !start && !bend ? 0.4 : 1 + draw * 0.4;
      const rear = hot ? (!H || (H.side && H.side !== side) ? 2 : 3 + rng.int(0, 2)) + Math.round(rich) : (corner && !quiet) || (rich && busy > 0.8) ? 1 : 0;
      const long = !!H?.side && H.s === s;
      const base = long ? s : s + rng.range(-2, 2), len = (long ? (hot ? 36 : 22) : hot ? 22 : rng.range(13, 20)) + rich;
      const first0 = edge?.kind === 'verge' && !wet ? 5 : 1.6;
      for (const shift of long ? [0, 8, -8, 16, -16] : [0, 5, -5, 9]) {
        const mid = base + shift, m = frame(mid, side);
        if (!m || hints(mid, side).share <= 0) continue;
        // Beside water, look outward for the bank.
        let from = first0;
        if (m.wet) {
          from = -1;
          for (let d = 1; d <= 40; d += 1.5) { const cc = city.cell(m.x + m.ox * (m.w + d), m.z + m.oz * (m.w + d)); if (cc >= 0 && cc !== WATER && cc !== VOID && cc !== DECKC) { from = d + 0.8; break; } }
          if (from < 0) continue;
        }
        const cx = m.x + m.ox * (m.w + from + 3), cz = m.z + m.oz * (m.w + from + 3);
        // The cluster belongs to the tile holding its centre.
        if (!inside(cx, cz) || (shrines.length && hallowed(cx, cz)) || site.taken(cx, cz, mid, side, br?.id)) continue;
        if (br) { let clash = false; for (let q = 0; q < before && !clash; q += 3) clash = (out[q].pos.x - cx) ** 2 + (out[q].pos.z - cz) ** 2 < 400; if (clash) continue; }
        yield;
        if (!cache.plants && !m.high && city.src.plants) { cache.plants = new Planting(city.src.plants, t.tx, t.tz, city.ground); yield; }
        // First clear ground behind the barrier, preferring hard standing.
        let back = -1, soft = -1;
        const reach = from + (m.wet ? 6 : 10.4);
        for (let d = from; d <= reach && back < 0 && (soft < 0 || d - soft < 2.4); d += 0.4) for (const u of [0, -3, 3, -7, 7]) {
          const p = spot(m, d, u);
          if (!p) continue;
          if (onDeck || city.cell(p.x, p.z) !== GREEN) { back = d; break; }
          if (soft < 0) soft = d;
        }
        if (back < 0) back = soft;
        if (back < 0) continue;
        // No crowds on a narrow strip with another barrier close behind.
        if (!m.wet && !onDeck) {
          let hemmed = false;
          for (let d = back + 2; d < back + 9 && !hemmed; d += 2) hemmed = cor.nearBarrier(m.x + m.ox * (m.w + d), m.y, m.z + m.oz * (m.w + d), 0);
          if (hemmed) continue;
        }
        const first = out.length, clan = rng.u32() & 0xfffff;
        // The front line follows the nearest clear ground along the barrier.
        const cols: ({ f: Frame; d: number } | null | undefined)[] = [];
        const col = (u: number) => {
          const i = Math.round(u + 6);
          if (cols[i] !== undefined) return cols[i]!;
          const at2 = mid + i - 6 - len / 2, f = hints(at2, side).share > 0 ? frame(at2, side) : null;
          let c2: { f: Frame; d: number } | null = null;
          if (f) for (let d = Math.max(from, back - 1.2); d <= back + 2.4; d += 0.4) if (spot(f, d, 0)) { c2 = { f, d }; break; }
          return (cols[i] = c2);
        };
        const places = barrierLine(rng, { len, busy, rear, rich, most: park ? 5 : undefined });
        for (let n = 0; n < places.length; n++) {
          if (n % 20 === 19) yield;
          const q = places[n], c2 = col(q.u);
          if (!c2) continue;
          const p = c2.f, j = (q.u - Math.round(q.u)) * side;
          const pos = spot(p, c2.d + 0.1 + q.d, j) ?? (q.row === 0 ? spot(p, c2.d + 0.5, j) : null);
          if (!pos) continue;
          if (q.walk) {
            if (onDeck || p.wet || p.high || Math.abs(pos.y - p.y) > 1.2) continue;
            let ok = true;
            for (let r = -q.walk; r <= q.walk && ok; r += 1) { const w = spot(p, c2.d + 0.1 + q.d, j + r); ok = !!w && !onDeck && Math.abs(w.y - pos.y) < 0.2; }
            if (!ok) continue;
          }
          let free = true;
          for (let k = Math.max(before, first - 80); k < out.length && free; k++) free = (out[k].pos.x - pos.x) ** 2 + (out[k].pos.z - pos.z) ** 2 > 0.27;
          if (!free) continue;
          // Turn a little toward the oncoming karts, unless talking or walking.
          const lean = q.chat || q.walk ? 0 : 0.3, ct = Math.cos(q.turn), st = Math.sin(q.turn);
          const o: LineSpot = { pos, heading: headingOf((-p.ox - p.tx * lean) * ct + p.tx * st, (-p.oz - p.tz * lean) * ct + p.tz * st), party: clan + q.party, rank: q.rank, lean: q.row === 0 && !q.chat && !p.open && !p.wet, chat: q.chat, keen: q.keen, walk: q.walk };
          if (!p.open && !p.wet && !onDeck && !p.high && Math.abs(pos.y - p.y) < 1.2) { o.ox = p.ox; o.oz = p.oz; o.d = q.d; }
          // Here and there somebody has brought a folding stool, in the looser parts of the line.
          if (!p.wet && !p.high && !q.chat && !q.keen && !q.walk && (q.row === 0 || q.row === 6) && hash01(clan * 31 + n) < (quiet ? 0.1 : 0.05)) { o.pose = 'sit'; o.seatHeight = 0.4; o.stool = true; o.lean = false; o.rank = 0; }
          out.push(o);
        }
        if (out.length - first >= (quiet ? 2 : 3)) break;
        out.length = first;
      }
    }
  }
}
