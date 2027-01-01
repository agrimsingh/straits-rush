/** Placed groups behind the public placement service. */
import { Rng } from '../../../core/rng';
import { CROWD_POSES, type CrowdGroup, type CrowdHandle, type CrowdSpot } from '../api';
import { CLIP, poseClip, styleIndex, type LightZone } from '../shared/contract';
import { bounds, clamp, headingOf, inRing, ringArea, TAU, type Box, type R2 } from './geom';
import { Edge, K_ESC, K_RUN, K_STAIRS, K_WALK } from './network';
import { Bystanders, companyFor, fitLane, gather, partySize, patch, startAlong, type Company, type Room } from './company';
import { MIX, S } from './profiles';

export const isSeated = (c: number) => (c >= CLIP.sit && c <= CLIP.kneel && c !== CLIP.drinkStand) || c === CLIP.sitCheer;
const KNOWN = new Set<string>(CROWD_POSES);

export function clipFor(pose: string | undefined, seat: number | undefined, style: number, r: number): number {
  if (pose !== undefined && !KNOWN.has(pose)) return CLIP.stand;
  if (pose === undefined && seat === undefined) {
    if (style === S.worship) return CLIP.pray;
    if (style === S.spectator) return r < 0.5 ? CLIP.cheer : CLIP.clap;
    if (style === S.commuter) return r < 0.5 ? CLIP.wait : CLIP.phone;
    if (style === S.staff) return CLIP.stand;
    return r < 0.6 ? CLIP.stand : MIX[style].idle[Math.floor(r * 97) % MIX[style].idle.length];
  }
  return poseClip(pose, seat !== undefined && seat > 0);
}

/** Footprints of seats, including legroom, that walkers keep out of. */
export class Seats {
  private m = new Map<number, number[]>();
  n = 0;
  add(p: Place) {
    const fx = -Math.sin(p.h), fz = -Math.cos(p.h);
    this.disc(p.x, p.y, p.z, 0.75); this.disc(p.x + fx * 0.5, p.y, p.z + fz * 0.5, 0.7);
  }
  private disc(x: number, y: number, z: number, r: number) {
    this.n++;
    const k = Math.floor(x / 4) * 65536 + Math.floor(z / 4); let l = this.m.get(k); if (!l) this.m.set(k, (l = [])); l.push(x, y, z, r);
  }
  hit(x: number, y: number, z: number, pad = 0) {
    if (!this.n) return false;
    const i = Math.floor(x / 4), j = Math.floor(z / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = this.m.get((i + a) * 65536 + j + b);
      if (l) for (let k = 0; k < l.length; k += 4) { const r = l[k + 3] + pad; if ((l[k] - x) ** 2 + (l[k + 2] - z) ** 2 < r * r && Math.abs(l[k + 1] - y) < 1.5) return true; }
    }
    return false;
  }
}

/** Bend a walking path around seats and narrow it beside them. */
export function clearSeats(src: Edge, seats: Seats): Edge {
  if (src.kind !== K_WALK && src.kind !== K_RUN) return src;
  const flat: number[] = [];
  for (let i = 0; i < src.n; i++) flat.push(src.x[i], src.y[i], src.z[i]);
  const half = src.wl[0], e = new Edge(flat, half, src.loop, 1);
  let near = false;
  for (let i = 0; i < e.n && !near; i++) for (let l = -half; l <= half + 0.01 && !near; l += Math.max(0.4, half / 4)) near = seats.hit(e.x[i] + e.tz[i] * l, e.y[i], e.z[i] - e.tx[i] * l);
  if (!near) return src;
  const off = new Float32Array(e.n);
  let side = 0;
  for (let i = 1; i < e.n - 1; i++) {
    const at = (l: number) => seats.hit(e.x[i] + e.tz[i] * l, e.y[i], e.z[i] - e.tx[i] * l, 0.15);
    if (!at(0)) continue;
    for (let d = 0.25; d <= 4; d += 0.25) {
      const sg = side ? (at(side * d) ? 0 : side) : !at(d) ? 1 : !at(-d) ? -1 : 0;
      if (sg) { off[i] = sg * d; side = sg; break; }
    }
  }
  // Ease in and out of each detour.
  for (const sg of [1, -1]) {
    for (let i = 1; i < e.n; i++) if (off[i - 1] * sg - 0.6 > off[i] * sg && off[i] * sg >= 0) off[i] = off[i - 1] - 0.6 * sg;
    for (let i = e.n - 2; i >= 0; i--) if (off[i + 1] * sg - 0.6 > off[i] * sg && off[i] * sg >= 0) off[i] = off[i + 1] - 0.6 * sg;
  }
  const bent: number[] = [];
  for (let i = 0; i < e.n; i++) { const o = i === 0 || i === e.n - 1 ? 0 : off[i]; bent.push(e.x[i] + e.tz[i] * o, e.y[i], e.z[i] - e.tx[i] * o); }
  const out = new Edge(bent, half, src.loop, 1);
  Object.assign(out, { kind: src.kind, both: src.both, recycle: src.recycle, speed: src.speed, weight: src.weight, authored: true });
  for (let i = 0; i < out.n; i++) for (const sg of [1, -1]) {
    let d = 0;
    while (d < half && !seats.hit(out.x[i] + out.tz[i] * (d + 0.2) * sg, out.y[i], out.z[i] - out.tx[i] * (d + 0.2) * sg)) d += 0.2;
    (sg > 0 ? out.wl : out.wr)[i] = Math.min(half, d);
  }
  return out;
}

export interface Area {
  ring: R2; holes: readonly R2[]; box: Box; y: number | Float32Array | null; roam: number;
  clip: number; heading: number | undefined;
  free: Float32Array; size: number;
  /** Optional extra validity (city raster). */
  test?: (x: number, z: number) => boolean;
}
export function inArea(a: Area, x: number, z: number) {
  const b = a.box;
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
  if (a.test && !a.test(x, z)) return false;
  if (!inRing(x, z, a.ring)) return false;
  for (let i = 0; i < a.holes.length; i++) if (inRing(x, z, a.holes[i])) return false;
  return true;
}
export function lineInArea(a: Area, x0: number, z0: number, x1: number, z1: number) {
  const n = Math.min(12, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1));
  for (let i = 1; i < n; i++) if (!inArea(a, x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n)) return false;
  return true;
}

export interface Place {
  ord: number; kind: 0 | 1 | 2; pinned: boolean;
  x: number; y: number; z: number; h: number; clip: number; seat: number; style: number; seed: number;
  ref: number; s: number; dir: number; body: number;
  agent: number;
  /** Place in a party, 0 for its leader. */
  k: number; clan: number;
  /** Leader of a walking party. */
  lead: Place | null;
  /** Size of the tour group this place belongs to. */
  tour?: number;
}

export class Group {
  index = -1;
  count: number;
  style: number;
  edges: Edge[] = [];
  edgeAgents: number[] = [];
  areas: Area[] = [];
  spots: Place[] = [];
  movers: Place[] = [];
  nSpots: number;
  box: Box;
  minY = Infinity; maxY = -Infinity;
  visible = true; active = false; released = false;
  live = 0; target = 0; quota = 0; dist = 0;
  agents: number[] = [];
  light: LightZone | null = null;
  zone = 0;
  indoor: boolean;
  parented: boolean;
  mat = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  yaw = 0; parentHidden = false;
  rng: Rng;
  handle!: CrowdHandle;
  fresh = true;
  underground = false;
  cheerT = 0;
  /** Seats of this group, occupied or not. */
  seated: Place[] = [];
  /** Paths as authored, before detours around seats. */
  base: Edge[] = [];

  /** People here gather and walk in parties. */
  social: boolean;
  /** Multiplier on the requested count. */
  boost: number;
  private movers0: number | undefined;

  room: Room | null;
  private aisle: number;
  /** Extra half width that the venue's paths leave unused. */
  private spare: number;

  constructor(readonly def: CrowdGroup, ground: (x: number, z: number) => number, co: Company = companyFor(def, styleIndex(def.style), null, () => undefined)) {
    this.boost = co.scale; this.movers0 = co.movers; this.room = co.room; this.aisle = co.aisle; this.spare = co.bench ? 0.7 : 0.3;
    this.count = Math.max(0, def.count || 0) * this.boost;
    this.style = styleIndex(def.style);
    const social = (this.social = co.social), bunch = co.bunch;
    this.indoor = !!def.indoor;
    this.parented = !!def.parent;
    const rng = (this.rng = new Rng(def.seed ?? def.id));
    this.light = lightOf(def);
    const b: Box = (this.box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity });
    const grow = (x: number, y: number, z: number) => { b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z); this.minY = Math.min(this.minY, y); this.maxY = Math.max(this.maxY, y); };

    const spots: { p: Place; k: number }[] = [];
    for (const s of co.spots ?? def.spots ?? ([] as CrowdSpot[])) {
      if (!s?.pos) continue;
      const st = s.style ? styleIndex(s.style) : this.style;
      const clip = clipFor(s.pose, s.seatHeight, st, rng.next());
      grow(s.pos.x, s.pos.y, s.pos.z);
      spots.push({ k: rng.next(), p: this.place(0, { x: s.pos.x, y: s.pos.y, z: s.pos.z, h: s.heading || 0, clip, seat: s.seatHeight ?? 0.45, style: st, pinned: !!s.pinned }) });
    }
    spots.sort((a, c) => (a.p.pinned === c.p.pinned ? a.k - c.k : a.p.pinned ? -1 : 1));

    const pathW: number[] = [];
    for (const p of co.paths ?? def.paths ?? []) {
      if (!p?.points || p.points.length < 2) continue;
      const kind = p.kind === 'stairs' ? K_STAIRS : p.kind === 'escalator' ? K_ESC : p.kind === 'run' ? K_RUN : K_WALK;
      const flat: number[] = [];
      for (const q of p.points) { flat.push(q.x, q.y, q.z); grow(q.x, q.y, q.z); }
      const w = p.width ?? (kind === K_ESC ? 1 : 2);
      const e = new Edge(flat, Math.max(0, w / 2 - 0.3), !!p.loop, 6);
      e.kind = kind; e.both = !!p.both && kind !== K_ESC; // Short two-way flights have nowhere to vanish, so people turn back unless recycling was asked for.
      e.recycle = p.recycle ?? !(e.both && kind !== K_ESC && e.len < 15);
      e.speed = p.speed ?? (kind === K_ESC ? 0.5 : 0);
      e.weight = Math.max(0, p.weight ?? Math.max(1, e.len) * (kind === K_ESC ? 0.6 : clamp(w / 2, 0.6, 3)));
      if (kind === K_ESC) { e.wl.fill(w > 0.9 ? Math.min(0.22, w / 4) : 0); e.wr.fill(0); }
      e.authored = true;
      this.edges.push(e); this.base.push(e); this.edgeAgents.push(0); pathW.push(e.weight);
    }
    let list = spots.map((q) => q.p);
    if (social && list.length > 3) {
      list = gather(def, this.style, list, this.edges, co, rng.fork('parties'), (o) => this.place(0, o));
    }
    this.spots = list.map((p, i) => { p.ord = i; return p; });
    this.nSpots = this.spots.length;
    this.seated = this.spots.filter((p) => isSeated(p.clip) && p.clip !== CLIP.kneel);

    const areaW: number[] = [];
    for (const a of def.areas ?? []) {
      if (!a?.ring || a.ring.length < 3) continue;
      const ar: Area = { ring: a.ring, holes: a.holes ?? [], box: bounds(a.ring), y: a.y, roam: clamp(a.roam ?? MIX[this.style].roam, 0, 1), clip: a.pose !== undefined ? clipFor(a.pose, undefined, this.style, 0) : -1, heading: a.heading, free: new Float32Array(0), size: 1 };
      ar.size = Math.max(0.5, ringArea(a.ring) - ar.holes.reduce((t, h) => t + ringArea(h), 0));
      grow(ar.box.minX, a.y, ar.box.minZ); grow(ar.box.maxX, a.y, ar.box.maxZ);
      const f: number[] = [];
      for (let i = 0; i < 2000 && f.length < 768; i++) {
        const x = rng.range(ar.box.minX + 0.3, ar.box.maxX - 0.3), z = rng.range(ar.box.minZ + 0.3, ar.box.maxZ - 0.3);
        if (inArea(ar, x, z)) f.push(x, a.y, z);
      }
      if (!f.length) continue;
      ar.free = new Float32Array(f);
      this.areas.push(ar);
      areaW.push(Math.max(4, ar.size / 6) * (pathW.length && !co.platform ? 3 : 1));
    }
    // Weighted interleave so any prefix keeps proportions.
    const ws = [...pathW, ...areaW], tot = ws.reduce((t, w) => t + w, 0), used = ws.map(() => 0);
    const taken = this.areas.map(() => new Occupied()), tried = this.areas.map(() => 0);
    const cluster: ({ x: number; z: number; n: number; k: number; pts: [number, number][] } | null)[] = this.areas.map(() => null);
    let misses = 0, hasMoves = tot > 0;
    const wave = social ? rng.u32() & 0xffff : 0, parties = ws.map(() => 0);
    let lead: Place | null = null, left = 0, member = 0;
    // Tour groups set out spread along the longest way, all in one direction.
    let tourOn = -1, tours = 0;
    if (social && co.tours) this.edges.forEach((e, i) => { if (e.kind === K_WALK && (tourOn < 0 || (e.loop && !this.edges[tourOn].loop) || (e.loop === this.edges[tourOn].loop && e.len > this.edges[tourOn].len))) tourOn = i; });
    this.grow = (cap: number) => {
      cap = Math.min(cap, 1800);
      while (hasMoves && this.movers.length < cap && misses < 200) {
        if (lead && left > 0) {
          left--; used[lead.kind === 1 ? lead.ref : this.edges.length + lead.ref]++;
          this.movers.push(this.place(lead.kind, { ref: lead.ref, s: lead.s, dir: lead.dir, style: lead.style, x: lead.x, y: lead.y, z: lead.z, h: lead.h, k: ++member, clan: lead.clan, lead, ...(lead.tour ? { tour: lead.tour } : {}) }));
          continue;
        }
        if (tours < co.tours && tourOn >= 0) {
          const e = this.edges[tourOn], n = 6 + rng.int(0, 3);
          lead = this.place(1, { ref: tourOn, s: ((tours + 0.5 + rng.range(-0.15, 0.15)) / co.tours) * e.len, dir: 1, clan: this.movers.length + 1, tour: n });
          tours++; used[tourOn] += n * 0.5; left = n - 1; member = 0;
          this.movers.push(lead);
          continue;
        }
        let bi = 0, bv = Infinity;
        for (let i = 0; i < ws.length; i++) { if (ws[i] <= 0) continue; const v = (used[i] + 0.5 + rng.next() * 0.5) / ws[i]; if (v < bv) { bv = v; bi = i; } }
        used[bi]++;
        if (bi < this.edges.length) {
          const e = this.edges[bi], k = used[bi] - 1;
          if (social && e.kind === K_WALK && e.len > 6) {
            const n = partySize(rng, co.group, co.platform ? 2 : e.wl[0] * 2 < 0.5 ? 2 : 4), q = parties[bi]++;
            let dir = e.both && (q < 2 ? (q + bi) & 1 : rng.chance(0.5)) ? -1 : 1;
            // Narrow aisles flow one way, alternating from aisle to aisle.
            if (co.aisle && e.both) dir = bi & 1 ? -1 : 1;
            if (bi === tourOn && tours) dir = rng.chance(0.7) ? 1 : dir;
            lead = this.place(1, { ref: bi, s: startAlong(rng, e.len, wave + bi, co.platform ? 0 : e.wl[0] < 0.25 ? bunch * 0.6 : bunch, q), dir, clan: this.movers.length + 1 });
            left = n - 1; member = 0;
            this.movers.push(lead);
            continue;
          }
          // Low-discrepancy spacing keeps any count evenly spread.
          const s = (((k * 0.6180339887 + bi * 0.31 + 0.17) % 1) * 0.96 + 0.02) * e.len;
          this.movers.push(this.place(1, { ref: bi, s, dir: e.both && (k & 1) ? -1 : 1, style: e.kind === K_RUN && def.style === undefined ? S.jogger : this.style }));
          continue;
        }
        const ai = bi - this.edges.length, ar = this.areas[ai], T = taken[ai], F = ar.free.length / 3;
        let c = cluster[ai];
        if (c && c.k < c.n) { const [x, z] = c.pts[c.k++]; const q = this.linger(ar, ai, x, z, c.x, c.z); if (social) { q.k = c.k - 1; q.clan = this.movers.length; } this.movers.push(q); continue; }
        let x = 0, z = 0, ok = false;
        const walk = rng.chance(ar.roam);
        const seated = ar.clip >= 0 && isSeated(ar.clip);
        const n = seated || ar.heading !== undefined ? 1 : social ? partySize(rng, co.group, walk ? 3 : 4) : walk ? 1 : rng.chance(MIX[this.style].group) ? (rng.chance(0.65) ? 2 : rng.chance(0.8) ? 3 : 4) : 1;
        const gap = social ? (n > 1 ? 1.6 : walk ? 0.9 : 1.0) : n > 1 ? 2.1 : walk ? 0.9 : 1.1;
        for (let t = 0; t < 14 && !ok; t++) {
          const q = rng.int(0, F) * 3; x = ar.free[q] + rng.range(-0.2, 0.2); z = ar.free[q + 2] + rng.range(-0.2, 0.2);
          if (!inArea(ar, x, z)) continue;
          if (social && !walk && t < 8 && rng.next() > 0.25 + 1.5 * patch(wave, x / 7, z / 7) ** 2) continue;
          ok = true;
          ok = T.clear(x, z, gap);
        }
        if (!ok) {
          if (!T.clear(x, z, 0.8)) x = NaN;
          const fails = ++tried[ai];
          if (fails > 60) { ws[bi] = 0; hasMoves = ws.some((w) => w > 0); }
          if (Number.isNaN(x) || !inArea(ar, x, z)) continue;
        } else tried[ai] = 0;
        if (walk) {
          T.push(x, z); const w = this.place(2, { ref: ai, x, y: a0(ar), z, h: rng.range(-3, 3), dir: 1 }); this.movers.push(w);
          if (social && n > 1) { lead = w; w.clan = this.movers.length; left = n - 1; member = 0; }
          continue;
        }
        const r = social ? (n === 2 ? 0.46 : n === 3 ? 0.56 : 0.68) : n === 2 ? 0.55 : n === 3 ? 0.62 : 0.75, a = rng.range(0, TAU);
        c = { x, z, n, k: 0, pts: [] };
        for (let i = 0; i < n; i++) {
          const ai2 = a + (i / n) * TAU + (social ? rng.range(-0.18, 0.18) : 0), ri = social ? r + rng.range(0, 0.12) : r;
          const px = n === 1 ? x : x + Math.cos(ai2) * ri, pz = n === 1 ? z : z + Math.sin(ai2) * ri;
          if (inArea(ar, px, pz)) { c.pts.push([px, pz]); T.push(px, pz); }
        }
        c.n = c.pts.length;
        if (!c.n) { misses++; continue; }
        cluster[ai] = c;
        const [px, pz] = c.pts[c.k++];
        this.movers.push(this.linger(ar, ai, px, pz, x, z));
      }
    };
    this.spotMoves = hasMoves;
    this.grow(this.count * 1.2);
    if (b.minX === Infinity) { b.minX = b.maxX = b.minZ = b.maxZ = 0; this.minY = this.maxY = 0; }
    if (!this.parented) this.underground = this.maxY < ground((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) - 2.5;
    this.radius = def.radius ?? 120;
  }
  avoid(seats: Seats | null) {
    for (let i = 0; i < this.base.length; i++) this.edges[i] = seats ? clearSeats(this.base[i], seats) : this.base[i];
    const room = this.room;
    if (this.social && room && !this.parented) {
      const B = new Bystanders(), lim = Math.ceil(this.count * 1.4 * (1 - (this.movers0 ?? 0.4)));
      for (let i = 0; i < Math.min(lim, this.nSpots); i++) if (!isSeated(this.spots[i].clip)) B.add(this.spots[i]);
      for (let i = 0; i < this.base.length; i++) {
        const b = this.base[i];
        if (b.kind !== K_WALK) continue;
        const f = fitLane(b, this.aisle || Math.max(b.wl[0], Math.min(1.3, b.wl[0] + this.spare)), room, (x, y, z) => !!seats?.hit(x, y, z, -0.1) || B.hit(x, y, z));
        if (f !== b) this.edges[i] = f;
      }
    }
    for (const a of this.areas) { const y = a0(a); a.test = seats ? (x, z) => !seats.hit(x, y, z) : undefined; }
  }
  spotMoves: boolean;
  grow: (n: number) => void;
  radius: number;
  /** Current assignment of how many spots are used. */
  wantSpots = 0; wantMovers = 0;

  private place(kind: 0 | 1 | 2, o: Partial<Place>): Place {
    const seed = this.rng.u32();
    return { ord: 0, kind, pinned: false, x: 0, y: 0, z: 0, h: 0, clip: CLIP.stand, seat: 0.45, style: this.style, seed, ref: 0, s: 0, dir: 0, body: -1, agent: -1, k: 0, clan: 0, lead: null, ...o };
  }
  private linger(ar: Area, ai: number, x: number, z: number, cx: number, cz: number) {
    const clustered = x !== cx || z !== cz;
    const idle = MIX[this.style].idle;
    let clip = ar.clip >= 0 ? ar.clip : clustered && this.style !== S.worship ? CLIP.talk : idle[this.rng.int(0, idle.length)];
    if (clip === CLIP.talk && !clustered) clip = CLIP.stand;
    const h = ar.heading !== undefined ? ar.heading + this.rng.range(-0.15, 0.15) : clustered ? headingOf(cx - x, cz - z) : this.rng.range(-3.14, 3.14);
    if (this.social && clustered && ar.clip < 0 && this.rng.chance(0.4)) clip = this.rng.pick([CLIP.stand, CLIP.look, CLIP.watch]);
    return this.place(2, { ref: ai, x, y: a0(ar), z, h, clip, dir: 0 });
  }

  /** Prefer spots near the focus when the global cap bites. Order is stable within 24 m bands. */
  reorder(x: number, z: number) {
    if (Math.hypot(x - this.ox, z - this.oz) < 20) return;
    this.ox = x; this.oz = z;
    for (const p of this.spots) p.s = Math.floor(Math.hypot(p.x - x, p.z - z) / 24);
    // Companions stay in one band.
    if (this.social) { const band = new Map<number, number>(); for (const p of this.spots) if (p.clan) { const b = band.get(p.clan); if (b === undefined) band.set(p.clan, p.s); else p.s = b; } }
    this.spots.sort(byNear);
  }
  private ox = 1e9; private oz = 1e9;
  /** Split n people between spots and movers. */
  split(n: number) {
    n = Math.max(0, Math.round(n));
    if (!this.spotMoves) { this.wantSpots = Math.min(n, this.nSpots); this.wantMovers = 0; return; }
    let pinned = 0; while (pinned < this.nSpots && this.spots[pinned].pinned) pinned++;
    let s = Math.min(this.nSpots, Math.max(Math.min(pinned, n), Math.round(n * (this.movers0 === undefined ? 0.6 : 1 - this.movers0))));
    const m = Math.min(this.movers.length, n - s);
    s = Math.min(this.nSpots, n - m);
    this.wantSpots = s; this.wantMovers = m;
  }
  capacity(n: number) { return Math.min(n, this.nSpots + this.movers.length); }

  syncParent(): boolean {
    const p: any = this.def.parent;
    if (!p) return true;
    p.updateWorldMatrix?.(true, false);
    const e = p.matrixWorld?.elements;
    if (e) { for (let i = 0; i < 16; i++) this.mat[i] = e[i]; this.yaw = Math.atan2(e[8], e[10]); }
    let hid = false;
    for (let o = p; o; o = o.parent) if (o.visible === false) { hid = true; break; }
    this.parentHidden = hid;
    return !hid;
  }
  toWorld(x: number, y: number, z: number, o: { x: number; y: number; z: number }) {
    const m = this.mat;
    o.x = m[0] * x + m[4] * y + m[8] * z + m[12]; o.y = m[1] * x + m[5] * y + m[9] * z + m[13]; o.z = m[2] * x + m[6] * y + m[10] * z + m[14];
    return o;
  }
  toLocal(x: number, y: number, z: number, o: { x: number; y: number; z: number }) {
    const m = this.mat, dx = x - m[12], dy = y - m[13], dz = z - m[14];
    o.x = m[0] * dx + m[1] * dy + m[2] * dz; o.y = m[4] * dx + m[5] * dy + m[6] * dz; o.z = m[8] * dx + m[9] * dy + m[10] * dz;
    return o;
  }
}
const byNear = (a: Place, b: Place) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : a.s - b.s || a.ord - b.ord);
const a0 = (a: Area) => (typeof a.y === 'number' ? a.y : 0);

export function lightOf(g: CrowdGroup): LightZone | null {
  const l = g.lighting;
  if (!l && !g.indoor) return null;
  const indoor = clamp(l?.indoor ?? (g.indoor ? 1 : 0), 0, 1), irr = l?.irradiance ?? (g.indoor ? [1.3, 1.3, 1.3] : [0, 0, 0]);
  return { indoor, skyVis: clamp(l?.skyVis ?? 1 - indoor, 0, 1), r: irr[0], g: irr[1], b: irr[2] };
}

class Occupied {
  private m = new Map<number, number[]>();
  push(x: number, z: number) { const k = Math.floor(x / 2.5) * 65536 + Math.floor(z / 2.5); let l = this.m.get(k); if (!l) this.m.set(k, (l = [])); l.push(x, z); }
  clear(x: number, z: number, gap: number) {
    const cx = Math.floor(x / 2.5), cz = Math.floor(z / 2.5);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.m.get((cx + i) * 65536 + cz + j);
      if (l) for (let k = 0; k < l.length; k += 2) { const dx = l[k] - x, dz = l[k + 1] - z; if (dx * dx + dz * dz < gap * gap) return false; }
    }
    return true;
  }
}
