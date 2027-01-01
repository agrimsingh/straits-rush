/** Local walkable world around the focus, prepared incrementally per 256 m tile. */
import { addRails } from './rails';
import { Rng } from '../../../core/rng';
import { CLIP } from '../shared/contract';
import { bounds, circle, headingOf, inRing, TAU, wrap, type Box, type R2 } from './geom';
import { HOTSPOTS, type Hotspot, type Pocket } from './hotspots';
import { AT, Edge, K_STAIRS, K_WALK, tileKey, type HotPlace, type SrcEdge } from './network';
import { P } from './profiles';
import { BLDG, COVER, DECKC, GREEN, mask, N, OPEN, PAVED, Raster, ROAD, VOID, WALKABLE, WATER, type Shape } from './raster';
import { SOFT_N, type Shelter } from './drawn';
import { WATCH } from './spectators';
import { findDeck, phaseFor, plinthFloor, type CitySource, type LandmarkDeck, type TileSrc } from './sources';

/** Candidate places for lingering people, generated in parties. */
export interface Haunt {
  box: Box; x: number; z: number;
  /** People at full activity. */
  n: number;
  profile: number; offShow: number; deck: boolean;
  slots: Slot[];
  /** Wanderers inside the ring. */
  roam: number; free: Float32Array; ring?: R2;
  y?: number;
  look?: readonly [number, number];
  /** Fills only for the evening show. */
  showOnly?: boolean;
  /** Confined to paving. */
  hard?: boolean;
  /** Commuters waiting at a bus stop. */
  stop?: boolean;
  curve?: Float32Array;
  used: number;
}
export interface Slot { x: number; y: number; z: number; party: SlotMember[]; taken: number }
export interface SlotMember { x: number; z: number; h: number; clip: number; seat: number }
export interface CityTile { lean?: boolean; key: number; tx: number; tz: number; r: Raster; edges: Edge[]; haunts: Haunt[]; plinths?: LandmarkDeck[] }

const KIND_P: Record<string, number> = { station: P.office, office: P.office, nightlife: P.nightlife, mall: P.market, hawker: P.market, dining: P.market, shopping: P.market, park: P.park, attraction: P.tourist, museum: P.civic, venue: P.civic };
const FREE = mask(OPEN, GREEN, PAVED, COVER, DECKC);
/** Tallest plinth edge people willingly step over. */
const LEDGE = 0.3;
const inGarden = (x: number, z: number) => x > 1000 && x < 1700 && z > -450 && z < 700;

export function regionProfile(x: number, z: number) {
  if (x > -800 && x < 450 && z > -330 && z < 900) return P.office;
  if (inGarden(x, z)) return P.tourist;
  if (x > -20 && x < 950 && z > -720 && z < 400 && Math.hypot(x - 380, z - 250) < 560) return P.tourist;
  if (x > -1400 && x < -800 && z > -250 && z < 300) return P.market;
  return P.street;
}

function baseDensity(e: SrcEdge, p: number) {
  let d = e.footClass === 'pedestrian' ? 0.05 : e.footClass === 'cycleway' ? 0.012 : e.footClass === 'footway' ? 0.014 : 0.006;
  if (e.kind === K_STAIRS) d *= 0.5;
  if (e.landmark) d = 0.12;
  if (p === P.office || p === P.market) d *= 1.6;
  if (p === P.tourist) d *= 1.5;
  return e.crossing ? d * 0.3 : d;
}

export class City {
  tiles = new Map<number, CityTile>();
  edges: (Edge | null | undefined)[];
  private last: CityTile | undefined;
  /** Ground classes come from what is drawn. */
  drawn = false;
  private places: HotPlace[];
  /** In races, only gatherings near the route are laid out. */
  focus: ((x: number, z: number) => boolean) | null = null;

  constructor(readonly src: CitySource, readonly ground: (x: number, z: number) => number, readonly hotspots: Hotspot[] = HOTSPOTS) {
    this.edges = new Array(src.graph.edges.length);
    // Places from geo data fill in wherever nothing was authored.
    this.places = (src.places ?? []).filter((p) => !hotspots.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < h.radius));
  }
  tileAt(x: number, z: number) {
    const tx = Math.floor(x / 256), tz = Math.floor(z / 256), l = this.last;
    if (l && l.tx === tx && l.tz === tz) return l;
    const t = this.tiles.get(tileKey(tx, tz));
    if (t) this.last = t;
    return t;
  }
  cell(x: number, z: number) { const t = this.tileAt(x, z); return t ? t.r.c[t.r.idx(x, z)] : -1; }
  onDeck(x: number, z: number) { const t = this.tileAt(x, z); return !!t && t.r.deck[t.r.idx(x, z)] === 1; }
  free(x: number, z: number) { const c = this.cell(x, z); return c >= 0 && WALKABLE(c); }
  edge(i: number) { return this.edges[i]; }

  drop(key: number) {
    const t = this.tiles.get(key); if (!t) return;
    this.tiles.delete(key); this.last = undefined;
    const held = new Set<Edge>();
    for (const o of this.tiles.values()) for (const e of o.edges) held.add(e);
    const walked = this.walked?.() ?? new Set<Edge>();
    for (const e of t.edges) {
      if (held.has(e)) continue;
      if (e.cross) { e.cross.release?.(); e.cross.release = null; e.live = false; this.edges[e.src] = undefined; }
      else if (walked.has(e)) this.orphans.add(e);
      else this.release(e);
    }
    for (const e of this.orphans) {
      if (held.has(e)) this.orphans.delete(e);
      else if (!walked.has(e)) { this.orphans.delete(e); this.release(e); }
    }
  }
  /** Edges somebody is walking on; they outlive their tile until left. */
  walked: (() => Set<Edge>) | null = null;
  private orphans = new Set<Edge>();
  private goneDecks = new Set<number>();
  private release(e: Edge) {
    if (this.edges[e.src] !== e) return;
    this.edges[e.src] = undefined;
    if (e.deck && this.src.graph.edges[e.src]?.deck) this.goneDecks.add(e.src);
    this.released?.(e);
  }
  released: ((e: Edge) => void) | null = null;

  /** Generator so the work can be spread across frames. */
  *build(tx: number, tz: number, d: TileSrc): Generator<void, CityTile> {
    const r = new Raster(tx, tz), key = tileKey(tx, tz);
    const box: Box = { minX: r.x0, minZ: r.z0, maxX: r.x0 + 256, maxZ: r.z0 + 256 };
    const over = (s: Shape) => { const b = bounds(s.ring); return b.maxX > box.minX && b.minX < box.maxX && b.maxZ > box.minZ && b.minZ < box.maxZ; };
    const G = d.drawn;
    if (G) this.drawn = true;
    if (G) {
      const k = N / SOFT_N;
      for (let j = 0; j < SOFT_N; j++) {
        const o = j * k * N;
        for (let i = 0; i < SOFT_N; i++) r.c.fill(G.soft[j * SOFT_N + i] ? GREEN : PAVED, o + i * k, o + (i + 1) * k);
        for (let q = 1; q < k; q++) r.c.copyWithin(o + q * N, o, o + N);
      }
      yield;
      for (const p of G.paths) { r.stroke(p.pts, p.half, PAVED); yield; }
      for (const ring of G.pave) { r.fill({ ring }, PAVED); yield; }
    } else {
      for (const s of d.green) r.fill(s, GREEN);
      for (const s of d.paved) r.fill(s, PAVED);
    }
    yield;
    for (const h of this.hotspots) {
      if (Math.hypot(h.x - box.minX - 128, h.z - box.minZ - 128) > 450) continue;
      for (const p of h.pockets) if (over({ ring: p.ring })) if (p.deck) r.fill({ ring: p.ring }, 1, r.deck); else if (!G) r.fill({ ring: p.ring }, PAVED);
    }
    for (const s of d.closed) r.fill(s, VOID);
    if (G) for (const ring of G.ledges) r.fill({ ring }, VOID);
    for (const s of d.water) { r.fill(s, WATER); yield; }
    for (const s of d.decks) r.fill(s, 1, r.deck);
    // Street-level landmark plazas and piers are ground, even where the map shows water.
    if (G) for (const ring of G.ledges) r.fill({ ring }, VOID, r.c, mask(WATER));
    for (const k of this.src.decks) if (k.flush && k.box.maxX > box.minX && k.box.minX < box.maxX && k.box.maxZ > box.minZ && k.box.minZ < box.maxZ) { r.fill(k, PAVED); r.fill(k, 0, r.deck); }
    for (const k of this.src.decks) if (k.step && over(k)) { r.fill(k, VOID); r.fill(k, 0, r.deck); }
    for (const l of d.deckLines) { r.stroke(l.pts, l.half, 1, r.deck); r.stroke(l.pts, l.half, DECKC, r.c, mask(WATER)); yield; }
    yield;
    for (const s of d.cover) r.fill(s, COVER, r.c, FREE);
    for (const s of this.src.shelters) if (over(s)) r.fill(s, COVER, r.c, FREE);
    let k = 0;
    for (const s of d.buildings) { r.fill(s, BLDG); if (++k % 8 === 0) yield; }
    for (const s of this.src.solids) if (over(s)) { r.fill(s, BLDG); if (++k % 8 === 0) yield; }
    yield;
    for (const rd of d.roads) {
      if (++k % 3 === 0) yield;
      if (rd.deck) r.stroke(rd.pts, rd.half + 2.5, 0, r.deck);
    else r.stroke(rd.pts, rd.half + (rd.minor ? -0.8 : 0.3), rd.minor ? VOID : ROAD, r.c, rd.minor ? mask(OPEN, GREEN, PAVED, COVER, DECKC) : mask(OPEN, GREEN, PAVED, COVER, DECKC, VOID, WATER));
    }
    // Trunks narrow paths and keep gatherings off them. Ones standing on a mapped centreline are ignored.
    if (d.trunks?.length) {
      // Segments bucketed on an 8 m grid.
      const cells = new Map<number, number[]>();
      for (const i of this.src.graph.byTile.get(key) ?? []) {
        const e = this.src.graph.edges[i], p = e.pts;
        if (e.deck || e.dead) continue;
        for (let q = 0; q + 5 < p.length; q += 3) {
          const ax = p[q], az = p[q + 2], bx = p[q + 3], bz = p[q + 5];
          for (let u = Math.floor((Math.min(ax, bx) - 2) / 8); u <= Math.floor((Math.max(ax, bx) + 2) / 8); u++) for (let v = Math.floor((Math.min(az, bz) - 2) / 8); v <= Math.floor((Math.max(az, bz) + 2) / 8); v++) {
            const c = u * 8192 + v; let l = cells.get(c); if (!l) cells.set(c, (l = [])); l.push(ax, az, bx - ax, bz - az);
          }
        }
      }
      yield;
      for (const t of d.trunks) {
        if (++k % 200 === 0) yield;
        const l = cells.get(Math.floor(t.x / 8) * 8192 + Math.floor(t.z / 8));
        let hit = false;
        if (l) for (let q = 0; q < l.length && !hit; q += 4) {
          const dx = l[q + 2], dz = l[q + 3], u = Math.max(0, Math.min(1, ((t.x - l[q]) * dx + (t.z - l[q + 1]) * dz) / (dx * dx + dz * dz || 1)));
          hit = (l[q] + dx * u - t.x) ** 2 + (l[q + 1] + dz * u - t.z) ** 2 < 1.7;
        }
        if (!hit) r.stroke([[t.x, t.z], [t.x + 0.01, t.z]], Math.max(0.4, t.r + 0.2), VOID, r.c, mask(OPEN, GREEN, PAVED, COVER));
      }
    }
    yield;
    const F = this.focus, want = (x: number, z: number) => own(box, x, z) && (!F || F(x, z));
    const tile: CityTile = { lean: !!F, key, tx, tz, r, edges: [], haunts: [], plinths: this.src.decks.filter((k) => k.flush && k.box.maxX > box.minX - 4 && k.box.minX < box.maxX + 4 && k.box.maxZ > box.minZ - 4 && k.box.minZ < box.maxZ + 4) };
    this.tiles.set(key, tile);
    for (const i of this.src.graph.byTile.get(key) ?? []) {
      const s = this.src.graph.edges[i];
      if (s.dead) { this.edges[i] = null; continue; }
      if (this.edges[i] !== undefined) { const e = this.edges[i]; if (e) tile.edges.push(e); continue; }
      const e = this.prepare(i, s);
      this.edges[i] = e;
      if (e) tile.edges.push(e);
      yield;
    }
    const rng = new Rng(key * 7919 + 13);
    for (const h of this.hotspots) {
      const theirs = h.fitted ? [] : anchorsFor(this.src, h);
      // Keep the middle of busy paths through a gathering clear.
      let lanes: number[] | undefined;
      if (h.fitted) {
        lanes = [];
        for (const e of tile.edges) if (!e.deck && e.density > 0.05) for (let d = 0; d < e.len; d += 1.5) { e.at(d); if (Math.hypot(AT.x - h.x, AT.z - h.z) < 90) lanes.push(AT.x, AT.z); }
      }
      for (const p of h.pockets) {
        const ring = this.ringOf(h, p), b = bounds(ring), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        if (!want(cx, cz) || (theirs.length && (p.deck || theirs.some((a) => Math.hypot(a.x - cx, a.z - cz) < a.r + 10)))) continue;
        if (p.offShow !== undefined && p.look && !p.deck && P[h.profile] === P.show) {
          tile.haunts.push((yield* this.pocket(ring, p.n * p.offShow * (p.calm ?? 1), P[h.profile], rng, { look: p.look, roam: p.calm ? p.roam : Math.min(0.6, (p.roam ?? 0.4) + 0.1), act: p.act, even: p.even, lanes, edgewise: p.edgewise, shade: d.shade })));
          yield;
          const aud = (yield* this.pocket(ring, p.n * (1 - p.offShow) * 1.6, P[h.profile], rng, { look: p.look, roam: 0, offShow: 0, rows: true }));
          aud.showOnly = true; tile.haunts.push(aud);
        } else tile.haunts.push((yield* this.pocket(ring, p.n, P[h.profile], rng, { look: p.look, roam: p.roam, act: p.act, deck: p.deck, offShow: p.offShow, seat: p.seat, even: p.even, lanes, edgewise: p.edgewise, shade: d.shade })));
        yield;
      }
      for (const w of h.rows) {
        const b = bounds(w.line);
        if (theirs.length && (w.deck || w.pose === 'sit')) continue;
        if (want((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)) { tile.haunts.push(this.row(w.line, w.n, P[h.profile], rng, w.look, w.pose ?? 'view', w.seat ?? 0.45, !!w.deck, w.offShow)); yield; }
      }
    }
    for (const k of this.src.decks) if (k.step) {
      const S0 = k.step, m = S0.line[S0.line.length >> 1];
      if (!want(m[0], m[1])) continue;
      const hs = this.hotspots.find((q) => q.landmark === k.landmark && Math.hypot(q.x - m[0], q.z - m[1]) < q.radius);
      const prof = hs ? P[hs.profile] : P.tourist, look = hs?.pockets[0]?.look ?? [m[0] + (S0.front[S0.line.length >> 1][0] - m[0]) * 100, m[1] + (S0.front[S0.line.length >> 1][1] - m[1]) * 100];
      const y = k.y(m[0], m[1]), lift = (h: Haunt) => { for (const s of h.slots) s.y = y; tile.haunts.push(h); return h; };
      lift(this.row(S0.front, S0.k % 2 ? 5 : 14, prof, rng, look, 'view', 0.45, true));
      if (prof === P.show) lift(this.row(S0.line, 60, prof, rng, look, 'view', 0.45, true, 0)).showOnly = true;
      yield;
    }
    for (const a of this.src.anchors) if (want(a.x, a.z)) {
      const hs = this.hotspots.find((q) => q.landmark === a.landmark && Math.hypot(q.x - a.x, q.z - a.z) < q.radius * 0.8);
      if (this.src.decks.some((k) => k.step && k.landmark === a.landmark && inRing(a.x, a.z, k.ring))) continue;
      if (hs?.fitted && a.y - this.ground(a.x, a.z) < 1) continue;
      // Suggested amounts are modest; near an authored hotspot scale them toward its authored level.
      const total = hs ? anchorsFor(this.src, hs).reduce((t, q) => t + q.n, 0) : 0;
      const boost = hs && a.kind === 'crowd' && total > 0 ? Math.min(3.5, Math.max(1, (hs.pockets.reduce((t, q) => t + q.n, 0) * 0.7) / total)) : 1;
      const look: [number, number] | undefined = a.kind !== 'entrance' && a.heading !== 0 ? [a.x - Math.sin(a.heading) * 200, a.z - Math.cos(a.heading) * 200] : undefined;
      const elev = a.y - this.ground(a.x, a.z) > 1;
      const r = a.r * (elev ? 1 : Math.sqrt(boost));
      const show = !!hs && a.show && P[hs.profile] === P.show, ring = a.ring ?? circle(a.x, a.z, r);
      if (show && !elev && look) {
        tile.haunts.push((yield* this.pocket(ring, a.n * boost * 0.5, P.show, rng, { look, roam: 0.45 })));
        yield;
        const aud = (yield* this.pocket(ring, a.n * boost * 0.9, P.show, rng, { look, roam: 0, offShow: 0, rows: true }));
        aud.showOnly = true; tile.haunts.push(aud);
      } else tile.haunts.push((yield* this.pocket(ring, a.n * boost, hs ? P[hs.profile] : P.tourist, rng, { look, deck: elev, y: elev ? a.y : undefined, offShow: show ? 0.6 : 1, roam: elev ? 0 : a.kind === 'crowd' && !a.show ? 0.4 : 0.15, act: a.kind === 'entrance' ? { stand: 2, chat: 1, phone: 1 } : undefined })));
      yield;
    }
    if (!F) for (const s of d.seats.slice(0, 20)) if (want(s.x, s.z) && this.free(s.x, s.z)) tile.haunts.push(this.single(s.x, s.z, s.h, CLIP.sit, 0.45, 0.5));
    if (!F) for (const s of d.shelters ?? []) if (want(s.x, s.z)) tile.haunts.push(this.shelter(s, rng));
    if (!F) for (const s of d.waiting.slice(0, 16)) if (want(s.x, s.z) && !d.shelters?.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 45)) tile.haunts.push((yield* this.pocket(circle(s.x, s.z, 4), s.n ?? 5, P.street, rng, { look: s.look, roam: 0, act: { phone: 2, stand: 4, chat: 0.5 }, wait: true })));
    let generic = 0;
    for (const s of d.paved) {
      const b = bounds(s.ring), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
      if (generic > 6 || !want(cx, cz) || (b.maxX - b.minX) * (b.maxZ - b.minZ) < 500) continue;
      if (this.hotspots.some((h) => h.pockets.length && Math.hypot(h.x - cx, h.z - cz) < 120)) continue;
      tile.haunts.push((yield* this.pocket(s.ring, Math.min(30, ((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 90), regionProfile(cx, cz), rng, { roam: 0.5 })));
      generic++; yield;
    }
    // People lingering at the edge of wider footpaths.
    let extra = 0;
    for (const e of tile.edges) {
      if (e.cross || e.kind !== K_WALK || e.len < 20 || e.density < 0.03 || extra > 30) continue;
      const m = e.n >> 1;
      if (!want(e.x[m], e.z[m]) || e.wl[m] + e.wr[m] < 3.4) continue;
      extra++;
      const b: Box = { minX: e.x[m], maxX: e.x[m], minZ: e.z[m], maxZ: e.z[m] };
      for (let i = 0; i < e.n; i++) { b.minX = Math.min(b.minX, e.x[i]); b.maxX = Math.max(b.maxX, e.x[i]); b.minZ = Math.min(b.minZ, e.z[i]); b.maxZ = Math.max(b.maxZ, e.z[i]); }
      const h = this.newHaunt(b, Math.min(14, e.len * e.density * 0.25), e.profile, e.deck);
      let made = 0;
      const hubs = Array.from({ length: Math.max(1, Math.round(e.len / 40)) }, () => rng.range(3, e.len - 3));
      for (let q = 0; q < 40 && made < h.n * 1.3; q++) {
        const s = Math.min(e.len - 2, Math.max(1.5, hubs[q % hubs.length] + rng.range(-6, 6))), f = e.at(s);
        let side = rng.chance(0.5) ? 1 : -1;
        if (!Number.isNaN(e.view)) { const vx = -Math.sin(e.view), vz = -Math.cos(e.view); side = vx * f.tz - vz * f.tx > 0 ? 1 : -1; }
        const lat = side > 0 ? f.wl - 0.3 : -(f.wr - 0.3);
        const g = e.at(s, lat), x = g.x, y = g.y, z = g.z, ox = g.tz * side, oz = -g.tx * side;
        if (!this.ok(x, z, e.deck, e)) continue;
        const tx = f.tx, tz = f.tz;
        const members: SlotMember[] = [];
        const cnt = rng.chance(0.6) ? 2 : 1;
        if (!Number.isNaN(e.view)) for (let c = 0; c < cnt; c++) members.push({ x: x + tx * c * 0.85, z: z + tz * c * 0.85, h: e.view + rng.range(-0.4, 0.4), clip: c ? WATCH : rng.pick([WATCH, WATCH, WATCH, CLIP.photo, CLIP.selfie]), seat: 0 });
        else if (cnt === 2) this.chat(members, x - ox * 0.4, z - oz * 0.4, 2, rng);
        else members.push({ x, z, h: headingOf(-ox, -oz) + rng.range(-1, 1), clip: rng.pick([CLIP.phone, CLIP.stand, CLIP.wait]), seat: 0 });
        if (members.every((q2) => this.ok(q2.x, q2.z, e.deck, e)) && !h.slots.some((o) => Math.hypot(o.x - x, o.z - z) < 2.5)) { h.slots.push({ x, y, z, party: members, taken: 0 }); made += members.length; }
      }
      if (h.slots.length) { h.curve = e.curve; h.n = Math.min(h.n, made); tile.haunts.push(h); }
      yield;
    }
    return tile;
  }

  private shelter(s: Shelter, rng: Rng): Haunt {
    const c = Math.cos(s.h), sn = Math.sin(s.h), W = (u: number, v: number): [number, number] => [s.x + u * c + v * sn, s.z - u * sn + v * c];
    const L = s.len / 2 - 0.8, h = this.newHaunt(bounds([W(-L, s.front), W(L, s.front), W(L, s.back), W(-L, s.back)]), s.n, P.office, false);
    h.stop = true; h.curve = STOP_CURVE;
    const back = Math.max(s.front + 0.3, s.back);
    for (let t = 0; t < 80 && h.slots.length < s.n * 1.3; t++) {
      // People gather toward the upstream end where the bus pulls in.
      const u = L - rng.next() ** 1.5 * 2 * L, [x, z] = W(u, rng.range(s.front + 0.1, back));
      if (h.slots.some((q) => Math.hypot(q.x - x, q.z - z) < 0.85)) continue;
      h.slots.push({ x, y: s.y, z, party: [{ x, z, h: s.h + rng.range(-0.2, 0.7), clip: rng.pick([CLIP.wait, CLIP.phone, CLIP.phone, CLIP.stand, CLIP.wait]), seat: 0 }], taken: 0 });
    }
    return h;
  }
  private ringOf(h: Hotspot, p: Pocket): R2 { return (p.surface && this.src.decks.find((d) => d.landmark === h.landmark && d.id === p.surface)?.ring) || p.ring; }
  private ok(x: number, z: number, deck: boolean, e?: Edge) {
    if (deck) {
      if (e?.authored) return true;
      const c = this.cell(x, z);
      return c < 0 ? false : (c !== BLDG || !!e) && (this.onDeck(x, z) || !!e || WALKABLE(c));
    }
    return this.free(x, z) && !this.src.onRoad?.(x, this.ground(x, z), z) && this.free(x + 0.4, z) && this.free(x - 0.4, z) && this.free(x, z + 0.4) && this.free(x, z - 0.4);
  }

  private prepare(i: number, s: SrcEdge): Edge | null {
    const L = s.pts.length;
    const mx = (s.pts[0] + s.pts[L - 3]) / 2, mz = (s.pts[2] + s.pts[L - 1]) / 2;
    let profile = regionProfile(mx, mz), dens = baseDensity(s, profile), spread = 0, best = 0;
    for (const h of this.hotspots) {
      const d = Math.hypot(h.x - mx, h.z - mz);
      if (d > h.radius) continue;
      const w = 1 - (d / h.radius) ** 2;
      const cls = h.mainOnly && s.footClass !== 'pedestrian' && !s.landmark ? 0.1 : s.footClass === 'pedestrian' ? 1.2 : s.kind === K_STAIRS ? 0.3 : s.footClass === 'footway' ? 0.6 : 0.7;
      dens = Math.max(dens, (h.flow / 100) * w * cls * (s.crossing ? 0.3 : 1));
      spread = Math.max(spread, (h.spread ?? 0) * w);
      if (w > best) { best = w; profile = P[h.profile]; }
    }
    let curve: Float32Array | undefined;
    if (best === 0) for (const p of this.places) {
      if (Math.abs(p.x - mx) > p.r || Math.abs(p.z - mz) > p.r) continue;
      const d = Math.hypot(p.x - mx, p.z - mz);
      if (d > p.r) continue;
      const v = Math.min(0.22, 0.03 + p.n / 6000) * (1 - (d / p.r) ** 2) * (s.crossing ? 0.3 : 1);
      if (v > dens) { dens = v; profile = KIND_P[p.kind] ?? P.street; curve = profile === P.office || regionProfile(mx, mz) === P.office ? undefined : p.curve; if (!curve) profile = P.office; }
    }
    const half = Math.max(0.6, s.width / 2);
    let pts = s.pts, cutA = false, cutB = false;
    if (this.src.onRoad && !s.deck && !s.landmark && !s.crossing && !s.street) [pts, cutA, cutB] = this.trimEnds(s.pts);
    const e = new Edge(pts.map((v, k) => (k % 3 === 1 && Number.isNaN(v) ? this.ground(pts[k - 1], pts[k + 1]) : v)), half - 0.25, false, 4);
    e.src = i; e.a = cutA ? -1 : s.a; e.b = cutB ? -1 : s.b; e.kind = s.kind; e.deck = s.deck; e.covered = s.covered || s.passage; e.authored = !!s.landmark;
    e.both = !s.oneway; e.density = dens; e.profile = profile; e.curve = curve;
    const onRoadQ = this.src.onRoad;
    if (s.deck && !s.landmark) for (let k = 0; k < e.n; k++) {
      const y = (this.src.decks.length ? findDeck(this.src, e.x[k], e.y[k], e.z[k], 12) : undefined) ?? this.src.deckY?.(e.x[k], e.y[k], e.z[k], Number.isNaN(s.pts[1]) ? 14 : 2);
      if (y !== undefined) e.y[k] = y;
    }
    if (this.src.decks.length && !s.landmark && !s.deck) for (let k = 0; k < e.n; k++) e.y[k] = plinthFloor(this.src, e.x[k], e.y[k], e.z[k]);
    if (s.landmark && this.src.decks.length) for (let k = 0; k < e.n; k++) if (Math.abs(e.y[k] - this.ground(e.x[k], e.z[k])) < 0.7) e.y[k] = Math.max(e.y[k], this.floor(e.x[k], e.z[k]));
    if (s.landmark) { for (let k = 0; k < e.n; k++) e.wl[k] = e.wr[k] = Math.max(0.2, half - 0.35); addRails(e, s.id); return e; }

    // Classify the centreline.
    let onRoad = 0, inB = 0, wet = 0, known = 0, r0 = -1, r1 = -1;
    for (let k = 0; k <= 16; k++) {
      const st = (e.len * k) / 16;
      e.at(st);
      let c = this.cell(AT.x, AT.z);
      if (c < 0) continue;
      known++;
      if (onRoadQ && !s.deck && c !== VOID && c !== ROAD && onRoadQ(AT.x, AT.y, AT.z)) c = ROAD;
      if (c === ROAD) { onRoad++; if (r0 < 0) r0 = st; r1 = st; }
      else if (c === BLDG) inB++;
      else if (c === WATER || c === DECKC) wet++;
    }
    const fr = (v: number) => (known ? v / known : 0);
    if (!s.deck && wet > 0 && fr(wet) > 0.2) {
      // Boardwalks and piers mapped as ordinary paths.
      e.at(e.len / 2);
      const kind = this.src.surface?.(AT.x, AT.y, AT.z);
      if (this.onDeck(AT.x, AT.z) || kind === 'walk' || kind === 'footbridge' || this.src.isWater?.(AT.x, AT.z) === false || (!this.src.surface && (spread > 0 || s.footClass === 'pedestrian'))) e.deck = true; else return null;
    }
    if (!e.deck) {
      const roadLen = r1 - r0;
      if (s.crossing || (onRoad > 0 && e.len < 45 && roadLen < 30 && !(s.street))) {
        if (onRoad > 0 || s.crossing) this.makeCross(e, s, r0, r1, mx, mz);
        for (let k = 0; k < e.n; k++) e.wl[k] = e.wr[k] = Math.max(0.8, Math.min(1.8, half));
        if (e.cross) return e;
      } else if ((fr(onRoad) > 0.35 || (onRoadQ && roadLen > 15)) && !s.street) return null;
      if (fr(inB) > 0.4) {
        if (!s.passage && !s.covered && !s.street) return null;
        e.deck = true; // pass through as a fixed corridor
      }
      if (s.street && onRoad > 0) e.deck = true;
    }
    if (!e.deck && !s.street) {
      if (this.drawn) this.toPaving(e);
      const wide = Math.min(10, Math.max(half * 1.5, spread, 2));
      const ledges = !!this.tileAt(e.x[e.n >> 1], e.z[e.n >> 1])?.plinths?.length;
      for (let k = 0; k < e.n; k++) {
        let nearPaved = false;
        const lx = e.tz[k], lz = -e.tx[k];
        const reach = (sg: number) => {
          let d = 0.25, lim = Math.max(half, inGarden(e.x[k], e.z[k]) ? 2 : 0);
          if (spread > 0) lim = Math.max(lim, spread);
          for (; d <= 10; d += 0.5) {
            const c = this.cell(e.x[k] + lx * d * sg, e.z[k] + lz * d * sg);
            if (c < 0) return Math.min(d > 0.5 ? d : lim, lim + 0.5);
            if (!WALKABLE(c)) break;
            if (ledges && this.ledge(e.x[k] + lx * (d - 0.5) * sg, e.z[k] + lz * (d - 0.5) * sg, e.x[k] + lx * d * sg, e.z[k] + lz * d * sg)) break;
            if (this.drawn && c === GREEN && d > Math.min(lim, 1.25)) break;
            if (onRoadQ && d > lim * 0.5 && onRoadQ(e.x[k] + lx * d * sg, e.y[k], e.z[k] + lz * d * sg)) break;
            if (c === PAVED) nearPaved = true;
            if (!nearPaved && d >= lim) break;
            if (d >= Math.max(wide, 8)) break;
          }
          return Math.max(0.1, d - 0.55);
        };
        e.wl[k] = reach(1); nearPaved = false; e.wr[k] = reach(-1);
      }
      // Limit how fast width changes so walkers don't clip corners.
      for (const w of [e.wl, e.wr]) {
        for (let k = 1; k < e.n; k++) w[k] = Math.min(w[k], w[k - 1] + (e.s[k] - e.s[k - 1]) * 0.8 + 0.3);
        for (let k = e.n - 2; k >= 0; k--) w[k] = Math.min(w[k], w[k + 1] + (e.s[k + 1] - e.s[k]) * 0.8 + 0.3);
      }
    } else for (let k = 0; k < e.n; k++) e.wl[k] = e.wr[k] = Math.max(0.3, half - 0.4);

    const m = e.n >> 1;
    for (const sg of [1, -1]) for (let d = 6; d <= 24; d += 6) {
      const ox = e.tz[m] * sg, oz = -e.tx[m] * sg;
      if (this.cell(e.x[m] + ox * d, e.z[m] + oz * d) === WATER) { e.view = headingOf(ox, oz); break; }
    }
    if (e.deck && ((regionProfile(mx, mz) === P.tourist && e.len > 60) || dens > 0.1)) {
      const ox = e.tz[m], oz = -e.tx[m], sg = ox * (380 - mx) + oz * (-250 - mz) > 0 ? 1 : -1;
      e.view = headingOf(ox * sg, oz * sg);
    }
    return e;
  }

  /** Slide stations that fall on lawn or terraces onto nearby paving. */
  private toPaving(e: Edge) {
    const off = new Float32Array(e.n);
    let any = false, prev = 0;
    const hard = (x: number, z: number) => { const c = this.cell(x, z); return c === PAVED || c === COVER || c === OPEN; };
    for (let k = 1; k < e.n - 1; k++) {
      const x = e.x[k], z = e.z[k], lx = e.tz[k], lz = -e.tx[k], c = this.cell(x, z);
      if (c !== GREEN && c !== VOID) { prev = 0; continue; }
      const find = (sg: number) => {
        for (let d = 0.5; d <= 9; d += 0.5) {
          const q = this.cell(x + lx * d * sg, z + lz * d * sg);
          // Never hop a wall or a carriageway to reach paving.
          if (q === BLDG || q === ROAD || q < 0) return 0;
          if (hard(x + lx * d * sg, z + lz * d * sg) && hard(x + lx * (d + 1.5) * sg, z + lz * (d + 1.5) * sg)) return sg * (d + 1.5);
        }
        return 0;
      };
      const l = find(1), r = find(-1);
      // Stay on the side the previous station chose.
      off[k] = !l ? r : !r ? l : prev > 0 && l < -r + 3 ? l : prev < 0 && -r < l + 3 ? r : l <= -r ? l : r;
      prev = off[k];
      if (off[k]) any = true;
    }
    if (!any) return;
    // Ease in and out of each shift.
    for (let pass = 0; pass < 2; pass++) for (let q = 1; q < e.n - 1; q++) {
      const k = pass ? e.n - 1 - q : q, j = pass ? k + 1 : k - 1, step = Math.abs(e.s[k] - e.s[j]) * 0.6, o = off[j];
      if (Math.abs(o) - step > Math.abs(off[k])) off[k] = o - Math.sign(o) * step;
    }
    for (let k = 1; k < e.n - 1; k++) {
      // Taper into the fixed ends.
      const lim = Math.min(e.s[k], e.len - e.s[k]) * 0.7, o = Math.max(-lim, Math.min(lim, off[k]));
      const x = e.x[k] + e.tz[k] * o, z = e.z[k] - e.tx[k] * o;
      if (!o || !this.free(x, z)) continue;
      e.x[k] = x; e.z[k] = z;
    }
    let len = 0;
    for (let k = 0; k < e.n - 1; k++) {
      const dx = e.x[k + 1] - e.x[k], dz = e.z[k + 1] - e.z[k], l = Math.hypot(dx, dz);
      if (l > 1e-4) { e.tx[k] = dx / l; e.tz[k] = dz / l; }
      e.s[k] = len; len += l;
    }
    e.s[e.n - 1] = len; e.len = Math.max(len, 1e-3);
    e.tx[e.n - 1] = e.tx[e.n - 2]; e.tz[e.n - 1] = e.tz[e.n - 2];
  }

  /** Cut back the ends of longer paths that run out onto a carriageway. */
  private trimEnds(p: number[]): [number[], boolean, boolean] {
    const road = (x: number, y: number, z: number) => this.src.onRoad!(x, Number.isNaN(y) ? this.ground(x, z) : y, z);
    const m = p.length - 3;
    let len = 0; for (let i = 3; i <= m; i += 3) len += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]);
    if (len < 45) return [p, false, false];
    const trim = (q: number[]) => {
      if (!road(q[0], q[1], q[2])) return q;
      let run = 0;
      for (let i = 3; i < q.length; i += 3) {
        const L = Math.hypot(q[i] - q[i - 3], q[i + 2] - q[i - 1]);
        for (let d = 1; d <= L + 1; d += 1) {
          const t = Math.min(1, d / (L || 1)), x = q[i - 3] + (q[i] - q[i - 3]) * t, y = q[i - 2] + (q[i + 1] - q[i - 2]) * t, z = q[i - 1] + (q[i + 2] - q[i - 1]) * t;
          if (run + d > 20) return q;
          if (!road(x, y, z)) return t < 1 ? [x, y, z, ...q.slice(i)] : q.slice(i);
        }
        run += L;
      }
      return q;
    };
    const flip = (q: number[]) => { const o: number[] = []; for (let i = q.length - 3; i >= 0; i -= 3) o.push(q[i], q[i + 1], q[i + 2]); return o; };
    const a = trim(p);
    if (!road(p[m], p[m + 1], p[m + 2])) return [a.length >= 6 ? a : p, a !== p && a.length >= 6, false];
    const r = flip(a), b = trim(r);
    return b.length >= 6 ? [b === r ? a : flip(b), a !== p, b !== r] : [p, false, false];
  }

  private makeCross(e: Edge, s: SrcEdge, r0: number, r1: number, mx: number, mz: number) {
    let s0 = r0, s1 = r1;
    if (s.kerbs) {
      const mid = { x: (s.kerbs.a.x + s.kerbs.b.x) / 2, z: (s.kerbs.a.z + s.kerbs.b.z) / 2 }, half = Math.hypot(s.kerbs.a.x - s.kerbs.b.x, s.kerbs.a.z - s.kerbs.b.z) / 2;
      const c = e.project(mid.x, mid.z, 0, e.n).s;
      s0 = Math.max(0, c - half); s1 = Math.min(e.len, c + half);
    } else {
      if (r0 < 0) return;
      const road = () => this.cell(AT.x, AT.z) === ROAD || !!this.src.onRoad?.(AT.x, AT.y, AT.z);
      for (let st = 0; st <= e.len; st += 0.5) { e.at(st); if (road()) { s0 = st; break; } }
      for (let st = e.len; st >= 0; st -= 0.5) { e.at(st); if (road()) { s1 = st; break; } }
    }
    if (s1 - s0 < 2) return;
    e.at(s0); const a = { x: AT.x, y: AT.y, z: AT.z };
    e.at(s1); const b = { x: AT.x, y: AT.y, z: AT.z };
    e.cross = { id: 'crowds:' + s.id, a, b, half: s.kerbs?.half ?? 2, s0, s1, signal: s.signal, phase: phaseFor(mx, mz), ref: s.ref, committed: 0, open: false, checked: -1, shared: false, release: null };
    this.src.bindSignal?.(e.cross);
  }

  private newHaunt(b: Box, n: number, profile: number, deck: boolean): Haunt {
    return { box: b, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, n, profile, offShow: 1, deck, slots: [], roam: 0, free: new Float32Array(0), used: 0 };
  }
  private single(x: number, z: number, h: number, clip: number, seat: number, n: number): Haunt {
    const H = this.newHaunt({ minX: x - 1, maxX: x + 1, minZ: z - 1, maxZ: z + 1 }, n, regionProfile(x, z), false);
    H.slots.push({ x, y: this.floor(x, z), z, party: [{ x, z, h, clip, seat }], taken: 0 });
    return H;
  }
  private chat(out: SlotMember[], x: number, z: number, n: number, rng: Rng) {
    const a0 = rng.range(0, TAU), r = n === 2 ? 0.55 : n === 3 ? 0.65 : n === 4 ? 0.8 : 0.9;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rng.range(-0.15, 0.15), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      out.push({ x: px, z: pz, h: headingOf(x - px, z - pz), clip: CLIP.talk, seat: 0 });
    }
  }
  /** Ground height including low landmark plinths. Sampled at build time only. */
  /** Height for feet moving near a low plinth; `y` is returned away from any. */
  footing(x: number, y: number, z: number) {
    const P = this.tileAt(x, z)?.plinths;
    if (!P || !P.length) return y;
    let top = -Infinity, near = false;
    for (let i = 0; i < P.length; i++) {
      const d = P[i], b = d.box;
      if (x < b.minX - 4 || x > b.maxX + 4 || z < b.minZ - 4 || z > b.maxZ + 4) continue;
      near = true;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(x, z, d.ring)) { const h = d.y(x, z); if (h > top) top = h; }
    }
    if (!near) return y;
    if (top > -Infinity) return Math.abs(top - y) < 0.7 ? top : y;
    const g = this.ground(x, z);
    if (!(y > g && y - g < 0.7)) return y;
    // Step down only off a plinth: dips in the terrain beside one are bridged by the way itself.
    for (let i = 0; i < P.length; i++) {
      const d = P[i], b = d.box;
      if (x < b.minX - 4 || x > b.maxX + 4 || z < b.minZ - 4 || z > b.maxZ + 4) continue;
      if (y <= d.y(x, z) + 0.1) return g;
    }
    return y;
  }
  /** Whether a straight walk crosses a plinth edge taller than a comfortable step. */
  ledge(x0: number, z0: number, x1: number, z1: number) {
    const P = this.tileAt(x0, z0)?.plinths;
    if (!P || !P.length) return false;
    let near = false;
    for (let i = 0; i < P.length && !near; i++) {
      const b = P[i].box;
      near = Math.max(x0, x1) > b.minX && Math.min(x0, x1) < b.maxX && Math.max(z0, z1) > b.minZ && Math.min(z0, z1) < b.maxZ;
    }
    if (!near) return false;
    const n = Math.min(40, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.6));
    let y = this.floor(x0, z0);
    for (let k = 1; k <= n; k++) {
      const q = this.floor(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
      if (Math.abs(q - y) > LEDGE) return true;
      y = q;
    }
    return false;
  }
  floor(x: number, z: number) { const g = this.ground(x, z); return this.src.decks.length ? plinthFloor(this.src, x, g, z) : g; }
  private heightFor(x: number, z: number, y?: number) {
    const g = this.ground(x, z);
    if (y !== undefined) return findDeck(this.src, x, y, z, 2) ?? (y - g < 3 ? g : y);
    const d = this.src.decks.length ? findDeck(this.src, x, g, z, 12) : undefined;
    if (d !== undefined) return d;
    // Otherwise ride at the height of the nearest walkway deck.
    let best = 400, h = g;
    for (const i of this.src.graph.byTile.get(tileKey(Math.floor(x / 256), Math.floor(z / 256))) ?? []) {
      let e = this.edges[i];
      // A deck released with its tile still lends its height to a neighbour.
      if (e === undefined && this.goneDecks.has(i)) e = this.prepare(i, this.src.graph.edges[i]);
      if (e?.deck) for (let k = 0; k < e.n; k++) { const q = (e.x[k] - x) ** 2 + (e.z[k] - z) ** 2; if (q < best && this.src.graph.edges[i].deck) { best = q; h = e.y[k]; } }
    }
    return h;
  }

  *pocket(ring: R2, n: number, profile: number, rng: Rng, o: { edgewise?: boolean; shade?: number[]; look?: readonly [number, number]; roam?: number; act?: Record<string, number | undefined>; deck?: boolean; offShow?: number; seat?: number; y?: number; wait?: boolean; rows?: boolean; even?: number; lanes?: number[] }): Generator<void, Haunt> {
    const b = bounds(ring), h = this.newHaunt(b, n, profile, !!o.deck);
    h.roam = o.roam ?? 0.4; h.offShow = o.offShow ?? 1; h.ring = ring; h.y = o.y; h.look = o.look;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, size = Math.sqrt((b.maxX - b.minX) * (b.maxZ - b.minZ));
    const known = o.y !== undefined && findDeck(this.src, cx, o.y, cz, 2) !== undefined;
    const onSurface = (x: number, z: number) => !known || findDeck(this.src, x, o.y!, z, 2) !== undefined || o.y! - this.ground(x, z) < 2;
    let hardOnly = false;
    const valid = (x: number, z: number) => inRing(x, z, ring) && (o.y !== undefined && o.deck ? onSurface(x, z) : o.deck ? this.cell(x, z) !== BLDG : (!hardOnly || this.cell(x, z) !== GREEN) && this.ok(x, z, false));
    const floor = (x: number, z: number) => (o.deck ? this.heightFor(x, z, o.y) : this.floor(x, z));
    const free: number[] = [];
    for (let i = 0; i < 400 && free.length < 180; i++) {
      if (i % 60 === 59) yield;
      const x = rng.range(b.minX, b.maxX), z = rng.range(b.minZ, b.maxZ);
      if (valid(x, z)) free.push(x, floor(x, z), z);
    }
    if (this.drawn && !o.deck && free.length) {
      // Where there is enough paving, people keep off the lawn.
      const hard: number[] = [];
      for (let i = 0; i < free.length; i += 3) if (this.cell(free[i], free[i + 2]) !== GREEN) hard.push(free[i], free[i + 1], free[i + 2]);
      if (hard.length >= Math.min(free.length * 0.3, 60)) {
        hardOnly = true; h.hard = true;
        for (let i = 0; i < 300 && hard.length < 180; i++) { if (i % 60 === 59) yield; const x = rng.range(b.minX, b.maxX), z = rng.range(b.minZ, b.maxZ); if (valid(x, z)) hard.push(x, floor(x, z), z); }
        free.length = 0; free.push(...hard);
      }
    }
    h.free = new Float32Array(free);
    if (!free.length) { h.n = 0; return h; }
    const act: Record<string, number | undefined> = { ...(o.act ?? (o.look ? { photo: 2, look: 4, selfie: 0.7, chat: 3, stand: 2 } : { chat: 4, phone: 2, stand: 2 })) };
    const keys = Object.keys(act), tot = keys.reduce((t, k) => t + (act[k] ?? 0), 0);
    const want = Math.ceil(n * (1 - h.roam) * 1.2) + 2;
    const F = free.length / 3, small = size < 9 || !!o.wait;
    const grid = new Spots();
    let made = 0, work = 0;

    // Pull toward the viewing edge: find where each line of sight leaves the walkable ground.
    let fx = 0, fz = 0;
    if (o.look) { const l = Math.hypot(o.look[0] - cx, o.look[1] - cz) || 1; fx = (o.look[0] - cx) / l; fz = (o.look[1] - cz) / l; }
    const quick = (x: number, z: number) => (o.deck ? valid(x, z) : this.free(x, z) && (!hardOnly || this.cell(x, z) !== GREEN) && inRing(x, z, ring));
    const toEdge = (x: number, z: number) => {
      let d = 0;
      while (d < size && quick(x + fx * (d + 1), z + fz * (d + 1))) d += 1;
      return d;
    };
    // A few attractors, favouring the front, leave open ground between them.
    const even = o.even ?? 0;
    const nAtt = small ? 1 : Math.max(2, Math.min(9 + Math.round(even * 9), Math.round(size / (9 - even * 3))));
    const att: { x: number; z: number; r: number; w: number }[] = [];
    for (let a = 0; a < nAtt; a++) {
      let best = -1, bs = -Infinity;
      for (let t = 0; t < 8; t++) {
        const q = rng.int(0, F) * 3, x = free[q], z = free[q + 2];
        let sep = size; for (const p of att) sep = Math.min(sep, Math.hypot(p.x - x, p.z - z));
        const front = o.look ? ((x - cx) * fx + (z - cz) * fz) / size : 0;
        const sc = front * 1.6 * (1 - even) + Math.min(sep, size * (0.4 - even * 0.15)) / size * (2 + even * 3) + rng.next() * 0.6;
        if (sc > bs) { bs = sc; best = q; }
      }
      let x = free[best], z = free[best + 2];
      const r = small ? size * 0.5 : Math.max(2.5, Math.min(7, Math.sqrt(want / nAtt) * (1.05 + even * 0.5)));
      if (o.look && !small && a < nAtt * (0.6 - even * 0.35)) { const d = Math.max(0, toEdge(x, z) - r * 0.6); x += fx * d; z += fz * d; }
      att.push({ x, z, r, w: (a / nAtt) * (1 - even * 0.8) });
    }
    const ranked: { s: Slot; k: number }[] = [];
    const place = (x: number, z: number, k: string, rank: number, tight: boolean) => {
      const m: SlotMember[] = [];
      const face = o.look ? headingOf(o.look[0] - x, o.look[1] - z) + rng.range(-0.3, 0.3) * (tight ? 0.4 : 1) : rng.range(-3.14, 3.14);
      if (k === 'chat') this.chat(m, x, z, rng.chance(0.5) ? 2 : rng.chance(0.65) ? 3 : rng.chance(0.7) ? 4 : 5, rng);
      else {
        const u = rng.next(), cnt = k === 'phone' ? (u < 0.8 ? 1 : 2) : u < 0.18 ? 1 : u < 0.62 ? 2 : u < 0.85 ? 3 : 4;
        const rx = Math.cos(face), rz = -Math.sin(face), gapX = tight ? 0.75 : 0.85;
        for (let c = 0; c < cnt; c++) {
          const off = (c - (cnt - 1) / 2) * gapX + rng.range(-0.05, 0.08), fw = rng.range(-0.25, 0.25) - (c === 3 ? 0.75 : 0);
          const side = c === 3 ? off - gapX * 1.5 : off;
          let clip: number = k === 'photo' ? CLIP.photo : k === 'selfie' ? CLIP.selfie : k === 'look' ? WATCH : k === 'phone' ? CLIP.phone : k === 'sit' ? (rng.chance(0.25) ? CLIP.sitphone : CLIP.sit) : k === 'browse' ? CLIP.browse : o.wait ? CLIP.wait : CLIP.stand;
          if (c > 0 && (k === 'photo' || k === 'selfie')) clip = rng.chance(0.7) ? WATCH : CLIP.stand;
          // Companions turn slightly toward each other.
          const inward = cnt > 1 ? (side > 0 ? 1 : -1) * rng.range(0.05, 0.4) : 0;
          m.push({ x: x + rx * side - Math.sin(face) * fw, z: z + rz * side - Math.cos(face) * fw, h: face + inward + rng.range(-0.12, 0.12), clip, seat: k === 'sit' ? o.seat ?? 0.45 : 0 });
        }
      }
      const gap = tight ? 0.75 : o.edgewise ? 1.6 : 1.3, L = o.lanes, keep = o.edgewise ? 9 : 4.5;
      if (L && !small) for (let q = 0; q < L.length; q += 2) if ((L[q] - x) ** 2 + (L[q + 1] - z) ** 2 < keep) return;
      for (const q of m) if (!(o.deck ? valid(q.x, q.z) : this.free(q.x, q.z) && (!hardOnly || this.cell(q.x, q.z) !== GREEN)) || !grid.clear(q.x, q.z, gap)) return;
      for (const q of m) grid.add(q.x, q.z);
      ranked.push({ s: { x, y: floor(x, z), z, party: m, taken: 0 }, k: rank });
      made += m.length;
    };
    const pick = () => { let r = rng.next() * tot; for (const q of keys) { r -= act[q] ?? 0; if (r <= 0) return q; } return keys[0]; };

    if (o.rows && o.look && !small) {
      // Show audience: dense, slightly ragged rows packed against the front.
      const span = size * 0.75, rowsWant = want;
      const phase = rng.range(0, 10);
      for (let row = 0; row < 14 && made < rowsWant; row++) for (let u = -span; u < span && made < rowsWant; u += rng.range(1.3, 2.2)) {
        if (++work % 6 === 0) yield;
        // Aisles through the rows.
        if (Math.sin(u * 0.45 + phase) > 0.93) continue;
        const bx = cx - fz * u - fx * span * 0.3, bz = cz + fx * u - fz * span * 0.3;
        let s0 = 0; while (s0 < span && !valid(bx + fx * s0, bz + fz * s0)) s0 += 2;
        if (s0 >= span) continue;
        const sx = bx + fx * s0, sz = bz + fz * s0;
        let front = toEdge(sx, sz);
        // Step over benches and other thin obstacles.
        for (let g = 2; g <= 5; g++) if (valid(sx + fx * (front + g), sz + fz * (front + g))) { front += g + toEdge(sx + fx * (front + g), sz + fz * (front + g)); break; }
        const d = front - 0.6 - row * 1.05 + rng.range(-0.2, 0.2);
        const x = sx + fx * d, z = sz + fz * d;
        if (!valid(x, z) || rng.chance(0.08 + row * 0.03)) continue;
        place(x, z, rng.chance(0.2) ? 'photo' : rng.chance(0.75) ? 'look' : 'stand', row * 0.1 + Math.abs(u) / span * 0.3 + rng.next() * 0.25, true);
      }
    } else if (o.edgewise && !small) {
      // People stop where there is a reason to: at the railing, facing the view, or in shade at the sides.
      const hubs: { x: number; z: number; w: number; front: boolean }[] = [];
      const shaded = (x: number, z: number) => {
        if (this.cell(x, z) === COVER) return true;
        const S0 = o.shade;
        if (S0) for (let q = 0; q < S0.length; q += 3) if ((S0[q] - x) ** 2 + (S0[q + 1] - z) ** 2 < S0[q + 2] ** 2) return true;
        for (let q = 0; q < 8; q++) if (this.cell(x + Math.cos(q * 0.785) * 5, z + Math.sin(q * 0.785) * 5) === BLDG) return true;
        return false;
      };
      const nHub = Math.max(3, Math.min(14, Math.round(want / 7)));
      for (let a = 0; a < nHub * 3 && hubs.length < nHub; a++) {
        if (a % 6 === 5) yield;
        const q = rng.int(0, F) * 3;
        let x = free[q], z = free[q + 2];
        const front = !!o.look && (a % 3 !== 2 || !shaded(x, z));
        if (front) { const d = Math.max(0, toEdge(x, z) - rng.range(0.8, 3.2)); x += fx * d; z += fz * d; }
        else if (!shaded(x, z)) { const d = Math.max(0, toEdge(x, z) - rng.range(5, 8)); x += fx * d; z += fz * d; }
        if (hubs.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
        hubs.push({ x, z, w: rng.next(), front });
      }
      for (let tries = 0; tries < want * 12 && made < want; tries++) {
        if (tries % 25 === 24) yield;
        const A = hubs[tries % hubs.length], grow = 1 + tries / (want * 6);
        const u = rng.range(-4.5, 4.5) * grow, v = (A.front ? rng.range(-3.5, 2) : rng.range(-2.5, 2.5)) * grow;
        const x = A.x - fz * u + fx * v, z = A.z + fx * u + fz * v;
        if (!quick(x, z)) continue;
        let k = pick();
        if (!A.front && (k === 'look' || k === 'stand')) k = rng.chance(0.7) ? 'chat' : 'phone';
        if (A.front && k === 'stand') k = 'look';
        place(x, z, k, A.w + Math.abs(v) * 0.08 + rng.next() * 0.4, false);
      }
    } else {
      for (let tries = 0; tries < want * 10 && made < want; tries++) {
        if (tries % 25 === 24) yield;
        if (even && tries > want * 7) break;
        const A = att[Math.floor(rng.next() ** (1.3 - even * 0.3) * att.length)];
        let x: number, z: number, rank: number;
        if (tries > want * 6 || rng.chance(0.12)) { const q = rng.int(0, F) * 3; x = free[q]; z = free[q + 2]; rank = 1.2 + rng.next(); }
        else {
          const a = rng.range(0, TAU), d = A.r * Math.sqrt(rng.next()) * (0.6 + tries / (want * 4));
          x = A.x + Math.cos(a) * d; z = A.z + Math.sin(a) * d; rank = A.w * 0.7 + (d / A.r) * 0.5 + rng.next() * 0.3;
        }
        if (!valid(x, z)) continue;
        let k = pick();
        // Near the view people look out; further back they chat.
        if (o.look && !small && (even ? toEdge(x, z) > 10 : rank > 0.8) && (k === 'photo' || k === 'selfie') && rng.chance(0.6)) k = 'chat';
        place(x, z, k, rank, small);
      }
    }
    ranked.sort((p, q) => p.k - q.k);
    h.slots = ranked.map((q) => q.s);
    h.n = Math.min(n, made + (h.roam > 0 ? n * h.roam : 0) * 1.5);
    return h;
  }

  row(line: R2, n: number, profile: number, rng: Rng, look: readonly [number, number], pose: 'view' | 'sit' | 'lean', seat: number, deck: boolean, offShow = 1): Haunt {
    const h = this.newHaunt(bounds(line), n, profile, deck);
    h.offShow = offShow; h.look = look;
    const flat: number[] = [];
    for (const p of line) flat.push(p[0], 0, p[1]);
    const e = new Edge(flat, 1);
    const ranked: { s: Slot; k: number }[] = [];
    let made = 0;
    const ph = rng.range(0, 20), grid = new Spots();
    for (let s = rng.range(0.3, 2); s < e.len - 0.8;) {
      // Clumps of company with breathing room between them.
      const field = 0.5 + 0.5 * Math.sin(s * 0.35 + ph) * Math.cos(s * 0.13 + ph * 2);
      if (rng.next() > field + 0.35) { s += rng.range(2.5, 6); continue; }
      const cnt = rng.chance(0.25) ? 1 : rng.chance(0.65) ? 2 : 3;
      e.at(s);
      const x0 = AT.x, z0 = AT.z, tx = AT.tx, tz = AT.tz;
      s += cnt * 0.8 + rng.range(0.3, 1.6);
      let x = x0, z = z0, lx = tz, lz = -tx;
      if (lx * (look[0] - x) + lz * (look[1] - z) < 0) { lx = -lx; lz = -lz; }
      const base = headingOf(lx, lz);
      if (!deck) {
        // Walk toward the barrier, then step back to a standing distance.
        let d = -3; while (d < 6 && !this.free(x + lx * d, z + lz * d)) d += 0.5;
        if (d >= 6) continue;
        if (pose !== 'sit') { let q = d; while (q < d + 8 && this.free(x + lx * (q + 0.5), z + lz * (q + 0.5))) q += 0.5; if (q < d + 8) d = Math.max(d, q - 0.4); else d = this.free(x, z) ? 0 : d; }
        else if (this.free(x, z)) d = 0;
        x += lx * d; z += lz * d;
      }
      const y = deck ? this.heightFor(x, z) : this.floor(x, z);
      const m: SlotMember[] = [], shooter = rng.chance(0.45), turn = wrap(headingOf(look[0] - x, look[1] - z) - base) * 0.4;
      for (let c = 0; c < cnt; c++) {
        const back = rng.range(0, 0.25), px = x + tx * c * 0.85 - lx * back, pz = z + tz * c * 0.85 - lz * back;
        if ((!deck && !this.free(px, pz)) || !grid.clear(px, pz, 0.8)) continue;
        const clip = pose === 'sit' ? (rng.chance(0.3) ? CLIP.sitphone : CLIP.sit) : pose === 'lean' ? CLIP.lean : c === 0 && shooter ? (rng.chance(0.75) ? CLIP.photo : CLIP.selfie) : rng.chance(0.8) ? WATCH : CLIP.stand;
        const face = pose === 'view' ? base + turn : pose === 'lean' ? base + Math.PI : base;
        m.push({ x: px, z: pz, h: face + rng.range(-0.25, 0.25), clip, seat: pose === 'sit' ? seat : 0 });
      }
      if (m.length) { for (const q of m) grid.add(q.x, q.z); ranked.push({ s: { x, y, z, party: m, taken: 0 }, k: 1 - field + rng.next() * 0.5 }); made += m.length; }
    }
    ranked.sort((p, q) => p.k - q.k);
    h.slots = ranked.map((q) => q.s);
    h.n = Math.min(n, made);
    return h;
  }
}
const STOP_CURVE = Float32Array.from([0.15, 0.05, 0.03, 0.03, 0.05, 0.2, 0.5, 0.8, 1, 0.9, 0.65, 0.7, 0.75, 0.75, 0.75, 0.8, 0.8, 0.85, 1, 0.95, 0.75, 0.6, 0.5, 0.35]);
class Spots {
  private m = new Map<number, number[]>();
  add(x: number, z: number) { const k = Math.floor(x / 2) * 65536 + Math.floor(z / 2); const l = this.m.get(k); if (l) l.push(x, z); else this.m.set(k, [x, z]); }
  clear(x: number, z: number, g: number) {
    const i = Math.floor(x / 2), j = Math.floor(z / 2);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = this.m.get((i + a) * 65536 + j + b);
      if (l) for (let k = 0; k < l.length; k += 2) if ((l[k] - x) ** 2 + (l[k + 1] - z) ** 2 < g * g) return false;
    }
    return true;
  }
}
const anchorsFor = (src: CitySource, h: Hotspot) => (h.landmark ? src.anchors.filter((a) => a.landmark === h.landmark && a.kind === 'crowd' && Math.hypot(a.x - h.x, a.z - h.z) < h.radius * 0.8) : []);
function own(b: Box, x: number, z: number) { return x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ; }
