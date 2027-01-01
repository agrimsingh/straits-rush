/** Deterministic pedestrian simulation. No three.js or DOM. */
import { authored, claimedBy } from './crowdplan';
import type { CrowdStandIn } from '../shared/standin';
import { Rng } from '../../../core/rng';
import type { CrowdGroup, CrowdHandle, CrowdPerson, CrowdRelease, CrowdStats, CrowdZone, CrowdsService } from '../api';
import { BLEND_TIME, BODY, BODY_PACE, BODY_RADIUS, CLIP, CLIPS, CrowdBuffer, FLAG, MAX_ZONES, styleIndex, type LightZone } from '../shared/contract';
import { Berth, RUNNING } from './berth';
import type { City, Haunt, Slot } from './city';
import { companyFor, laidAround, type SpacesAt } from './company';
import { distinctSeed, lookOf, type Look } from './wardrobe';
import { inZone, zoneVol, type Corridor, type ZoneVol } from './clearance';
import { boxDist, clamp, hash01, headingOf, wrap, type Box } from './geom';
import { inMask, maskApplies, type Exclusion } from '../../../core/masks';
import { Group, inArea, isSeated, lineInArea, Seats, type Area, type Place } from './groups';
import { AT, Edge, K_ESC, K_RUN, K_STAIRS, K_WALK, type Vec } from './network';
import { activity, activityOf, jogShare, MIX, P, pickBody, S, showLevel, streetStyle, styleProfile } from './profiles';
import { BLDG, COVER, GREEN, WALKABLE } from './raster';
import { LANE, laneOf, railNear } from './rails';
import { fallbackSignal } from './sources';
import { isGrandstand, Spectators, WATCH, type RouteLike } from './spectators';

/** Relative share of joggers per activity profile. */
const JOG: readonly number[] = [0.6, 0.15, 1.2, 1.0, 0.8, 0.3, 0.15, 1.6];

const M_DEAD = 0, M_IDLE = 1, M_PATH = 2, M_ROAM = 3, M_RIDE = 4, M_FOLLOW = 5;
// sub-states
const W_GO = 0, W_PAUSE = 1, W_KERB = 2, W_DODGE = 3, W_BACK = 4, W_SETTLE = 5, W_LEAVE = 6;
const TICK = 0.1;
/** Gradient above which any way is climbed as stairs. */
const STEEP = 0.3;
/** Slowest pace anyone walks at; below it they stand. */
const CREEP = 0.4;
/** Closest two bodies come, as a share of their combined radii. */
const FIRM = 0.93;
/** Centre-to-centre distance strangers keep when passing one another. */
const PASS = 1.15;
/** Seconds to fade from standing into a walk. */
const SET_OFF = 0.25;
const HC = 3, HN = 4096;

export interface Kart { x: number; y: number; z: number; vx: number; vz: number; heading: number; hl: number; hw: number }
export interface Walker { x: number; y: number; z: number; vx: number; vz: number }
export interface TrafficLike {
  occupied?(a: Vec, b: Vec, w: number): boolean;
  approaching?(a: Vec, b: Vec, w: number, s: number): boolean;
  yieldTo?(id: string, a: Vec, b: Vec): () => void;
}
export interface CrowdOpts {
  seed?: number; capacity?: number; tier?: number;
  ground?: (x: number, z: number) => number;
  emit?: (type: 'crowds:avoid' | 'crowds:cheer', payload: any) => void;
  clock?: () => number;
}

const TIER_SCALE = [0.5, 1, 1.4, 1.8], TIER_CAP = [500, 900, 1300, 1700], TIER_R = [105, 135, 170, 200];

export class CrowdSim {
  buf: CrowdBuffer;
  readonly cap: number;
  rng: Rng;
  time = 0; hour = 12; rain = 0; sun = 1;
  fx = 0; fy = 0; fz = 0; dirX = 0; dirZ = -1;
  city: City | null = null;
  masks: Exclusion[] = [];
  corridor: Corridor | null = null;
  racing = false;
  ambientOn = true;
  ambientScale = 1;
  traffic: TrafficLike | undefined;
  karts: Kart[] = []; nk = 0;
  walker: Walker = { x: 0, y: 0, z: 0, vx: 0, vz: 0 }; hasWalker = false;
  /** Sight line of the third-person camera, and the walk spaces of venues. */
  readonly berth = new Berth();
  spaces: SpacesAt | null = null;
  groups: (Group | null)[] = [];
  private byId = new Map<string, Group>();
  zones: ZoneVol[] = [];
  scale = 1; limit = 900; radius = 150; tier = 1;
  ground: (x: number, z: number) => number;
  cpuMs = 0; renderStats = { visible: 0, draws: 0, triangles: 0 };
  minClear = Infinity; dodges = 0; nudges = 0;
  unlimited = false;

  // ---- agent storage
  mode: Uint8Array; sub: Uint8Array;
  x: Float64Array; y: Float32Array; z: Float64Array; vx: Float32Array; vz: Float32Array;
  dvx: Float32Array; dvz: Float32Array; h: Float32Array; goalH: Float32Array; turn: Float32Array;
  pace: Float32Array; rad: Float32Array; travel: Float64Array; slope: Float32Array;
  s: Float32Array; lane: Float32Array; av: Float32Array; dir: Int8Array; seg: Int32Array; per: Float32Array; slow: Float32Array;
  tx: Float64Array; tz: Float64Array; hx: Float64Array; hz: Float64Array; hh: Float32Array;
  timer: Float32Array; age: Float32Array; fade: Float32Array; fadeDir: Int8Array;
  grp: Int32Array; party: Int32Array; lead: Int32Array; kids: Int8Array; slotN: Uint8Array;
  idle: Uint8Array; clip: Uint8Array; prev: Uint8Array; ct: Float32Array; pt: Float32Array; bl: Float32Array;
  seed: Uint32Array; uid: Uint32Array; style: Uint8Array; body: Uint8Array; base: Uint8Array; look: Float32Array; seat: Float32Array;
  committed: Uint8Array; nextT: Float32Array; deck: Uint8Array; cover: Uint8Array; bias: Int8Array; biasT: Float32Array; spd: Float32Array; gx: Float64Array; gz: Float64Array; gv: Float32Array;
  edge: (Edge | null)[]; area: (Area | null)[]; haunt: (Haunt | null)[]; slot: (Slot | null)[]; place: (Place | null)[];
  n = 0; ambientN = 0;
  private freeL: Int32Array; private nFree = 0; private hi = 0; private nextUid = 1;

  /** Buffer slot to agent index, valid after update(). */
  out: Int32Array;
  private head = new Int32Array(HN); private nxt: Int32Array;
  private acc = 0; private popT = 0; private avoidT = -9; private cheerT = 0;
  private spawnE: Edge[] = []; private spawnC: number[] = []; private spawnH: Haunt[] = []; private spawnHC: number[] = [];
  want = 0; private wantW = 0; private wantH = 0; private nW = 0;
  private warm = true; private lastX = 1e9; private lastZ = 1e9; private lastHour = -99; private lastRain = 0;
  private o: Vec = { x: 0, y: 0, z: 0 };
  private crossings = new Set<Edge>();
  /** Race crowds from trackside, kept outside the agent pool. */
  readonly fans = new Spectators();
  /** Centre of the ambient population; runs ahead of the focus in races. */
  px = 0; pz = 0;
  aheadX = 0; aheadZ = 0;
  readonly service: CrowdsService;

  constructor(readonly opts: CrowdOpts = {}) {
    const N = (this.cap = opts.capacity ?? 2048);
    this.buf = new CrowdBuffer(N); this.out = new Int32Array(N);
    this.rng = new Rng(opts.seed ?? 7);
    this.ground = opts.ground ?? (() => 0);
    const f = () => new Float32Array(N), d = () => new Float64Array(N), u = () => new Uint8Array(N), i8 = () => new Int8Array(N), i32 = () => new Int32Array(N);
    const nil = <T>() => new Array<T | null>(N).fill(null);
    this.mode = u(); this.sub = u(); this.x = d(); this.y = f(); this.z = d(); this.vx = f(); this.vz = f(); this.dvx = f(); this.dvz = f();
    this.h = f(); this.goalH = f(); this.turn = f(); this.pace = f(); this.rad = f(); this.travel = d(); this.slope = f(); this.stay = f(); this.ghost = f(); this.lag = f(); this.jam = f(); this.hold = f(); this.holdT = f();
    this.s = f(); this.lane = f(); this.av = f(); this.dir = i8(); this.seg = i32(); this.per = f(); this.slow = f();
    this.tx = d(); this.tz = d(); this.hx = d(); this.hz = d(); this.hh = f(); this.timer = f(); this.age = f(); this.fade = f(); this.fadeDir = i8();
    this.grp = i32().fill(-1); this.party = i32(); this.lead = i32().fill(-1); this.kids = i8(); this.slotN = u();
    this.idle = u(); this.clip = u(); this.prev = u(); this.ct = f(); this.pt = f(); this.bl = f();
    this.seed = new Uint32Array(N); this.uid = new Uint32Array(N); this.style = u(); this.body = u(); this.base = u(); this.look = f(); this.seat = f();
    this.committed = u(); this.nextT = f(); this.deck = u(); this.cover = u(); this.bias = i8(); this.biasT = f(); this.spd = f(); this.gx = d(); this.gz = d(); this.gv = f(); this.nxt = i32(); this.freeL = i32();
    this.ty = f(); this.fh = f(); this.way = i8(); this.wayT = f(); this.wayR = f(); this.linger = f(); this.press = f(); this.swerve = f(); this.rest = f(); this.stuck = f(); this.edgeSide = i8(); this.tilt = f(); this.pass = i8(); this.passT = f(); this.file = f(); this.arc = i8(); this.railAt = f();
    this.edge = nil(); this.area = nil(); this.haunt = nil(); this.slot = nil(); this.place = nil();
    this.fans.claims = () => {
      const defs: CrowdGroup[] = [];
      for (const d of this.fans.defs()) if (authored(d)) defs.push(d);
      for (const g of this.groups) if (g && authored(g.def)) defs.push(g.def);
      const taken = claimedBy(defs), zones = this.zones.slice();
      return taken || zones.length ? (x, y, z) => zones.some((v) => inZone(v, x, y, z)) || !!taken?.(x, y, z) : null;
    };
    this.fans.onCheer = (pos, count) => this.opts.emit?.('crowds:cheer', { pos, count });
    this.setTier(opts.tier ?? 1);
    this.service = {
      place: (g) => this.place_(g),
      suppress: (id, z) => this.suppress(id, z),
      densityAt: (x, z, r) => this.density(x, 0, z, r, Infinity),
      densityIn: (x, y, z, r, band = 3) => this.density(x, y, z, r, band),
      near: (x, y, z, r, max = 16) => this.near(x, y, z, r, max),
      setAmbientScale: (s) => { this.ambientScale = Number.isFinite(s) ? clamp(s, 0, 4) : 1; this.popT = 0; },
      stats: (): CrowdStats => this.stats(),
      standIn: (s) => { this.standIn = s; },
      everyone: () => { const B = this.buf; return Array.from({ length: B.count }, (_, i) => ({ x: B.x[i], y: B.y[i], z: B.z[i], heading: B.heading[i], energy: B.energy[i] })); },
    };
  }

  standIn: CrowdStandIn | null = null;
  private swapped() { const s = this.standIn; return s ? s.shown() - s.hidden : 0; }
  stats(): CrowdStats {
    let g = 0; for (const q of this.groups) if (q && q.active) g++;
    return { simulated: this.n + this.fans.shown + this.swapped(), visible: this.renderStats.visible + (this.standIn?.shown() ?? 0), groups: g + this.fans.activeSets(), draws: this.renderStats.draws, triangles: this.renderStats.triangles, cpuMs: this.cpuMs };
  }
  setTier(t: number) {
    this.tier = clamp(Math.round(t), 0, 3);
    this.scale = TIER_SCALE[this.tier]; this.limit = Math.min(this.cap, TIER_CAP[this.tier]); this.radius = TIER_R[this.tier];
    this.fans.scale = this.scale; this.fans.rich = [0, 0, 1, 1.5][this.tier]; this.fans.setLimit([700, 1500, 1800, 2100][this.tier], [150, 210, 260, 310][this.tier]);
    this.popT = 0;
  }
  setCity(c: City | null) {
    this.clearAmbient(); this.city = c; this.warm = true;
    if (c) {
      c.walked = () => { const s = new Set<Edge>(); for (let i = 0; i < this.hi; i++) { const e = this.edge[i]; if (e && this.mode[i]) s.add(e); } return s; };
      c.released = (e) => { this.clearance.delete(e); };
    }
  }
  /** Room for spectators beyond the agent pool. */
  growBuffer(n: number) { if (n > this.buf.capacity) { const z = this.buf.zones; this.buf = new CrowdBuffer(n); this.buf.zones = z; this.out = new Int32Array(n); } }
  setRace(on: boolean, c: Corridor | null, route: RouteLike | null = null) {
    this.racing = on; this.corridor = c; this.filterMasks(); this.clearAmbient();
    this.fans.setRace(route, c ? (x, y, z) => c.onSurface(x, y, z) : null);
    this.aheadX = this.aheadZ = 0; this.clearance.clear(); this.sight.clear();
    for (const g of this.groups) if (g) this.deactivate(g);
    this.warm = true; this.popT = 0;
  }
  setMasks(list: readonly Exclusion[]) {
    this.allMasks = list;
    this.filterMasks(); this.popT = Math.min(this.popT, 0.05); this.cullBlocked();
  }
  private allMasks: readonly Exclusion[] = [];
  private filterMasks() {
    const live = !!this.corridor?.track;
    this.masks = this.allMasks.filter((e) => maskApplies(e, 'crowds') && (e.ring.length > 2 || e.corridor) && !(live && e.owner.startsWith('track:')));
  }
  rewarm() { this.clearAmbient(); this.warm = true; this.popT = 0; }

  // ---------------------------------------------------------------- service
  private place_(def: CrowdGroup): CrowdHandle {
    const old = this.byId.get(def.id);
    if (old) this.release(old);
    if (def && isGrandstand(def)) return this.fans.add(def);
    this.fans.remove(def.id);
    const g = new Group(def, this.ground, companyFor(def, styleIndex(def.style), this.spaces, (id, all) => (all ? this.byId.get(id)?.def : this.staffed(id))));
    let i = this.groups.indexOf(null);
    if (i < 0) i = this.groups.length;
    g.index = i; this.groups[i] = g; this.byId.set(def.id, g);
    if (authored(def)) this.fans.giveWayDirty = true;
    this.seatDirty = true;
    g.handle = {
      setCount: (n) => { if (!g.released) { g.count = Math.max(0, Number.isFinite(n) ? n : 0) * g.boost; this.balance(); if (g.active) this.fill(g); } },
      release: () => this.release(g),
      get active() { return g.live; },
      setVisible: (on) => { g.visible = !!on; if (!on) this.deactivate(g); else this.popT = 0; },
    };
    if (this.lastX < 1e8) { this.balance(); if (g.active) this.fill(g); }
    this.popT = 0;
    for (const o of this.groups) if (o && o !== g && laidAround(o.def.id, def.id)) {
      const n = o.count / o.boost, vis = o.visible;
      this.refill(o.def.id, (d) => ({ ...d, count: n }));
      if (!vis) o.handle.setVisible?.(false);
    }
    return g.handle;
  }
  /** Swap a group's content while the caller's handle stays valid. */
  refill(id: string, fn: (def: CrowdGroup) => CrowdGroup | null) {
    const old = this.byId.get(id), def = old && fn(old.def);
    if (!old || !def) return;
    this.release(old);
    const h = this.place_(def), o = old.handle!;
    o.setCount = h.setCount; o.release = h.release; o.setVisible = h.setVisible;
    Object.defineProperty(o, 'active', { get: () => h.active });
  }
  private release(g: Group) {
    if (g.released) return;
    this.deactivate(g); g.released = true;
    if (authored(g.def)) this.fans.giveWayDirty = true;
    this.groups[g.index] = null;
    if (this.byId.get(g.def.id) === g) this.byId.delete(g.def.id);
    this.assignZones(); this.popT = 0;
    if (g.seated.length) this.seatDirty = true;
  }
  private seatDirty = false;
  private seats = new Seats();
  /** Route walkers of placed groups around the seats of every group sharing their space. */
  private routeAroundSeats() {
    this.seatDirty = false;
    const all = new Seats();
    for (const g of this.groups) if (g && !g.parented) for (const p of g.seated) all.add(p);
    this.seats = all;
    for (const g of this.groups) {
      if (!g || !g.spotMoves) continue;
      let S0 = all;
      if (g.parented) { if (!g.seated.length) continue; S0 = new Seats(); for (const p of g.seated) S0.add(p); }
      const was = g.edges.slice();
      g.avoid(S0.n ? S0 : null);
      for (const i of g.agents) { const e = this.edge[i], k = e ? was.indexOf(e) : -1; if (k >= 0 && g.edges[k] !== e) { const n = g.edges[k]; this.edge[i] = n; n.project(this.x[i], this.z[i], 0, n.n); this.s[i] = clamp(AT.s, 0, n.len); this.seg[i] = AT.i; } }
    }
  }
  private suppress(id: string, z: CrowdZone): CrowdRelease {
    const v = zoneVol(id, z.ring, z.minY, z.maxY);
    this.zones = this.zones.filter((q) => q.id !== id); this.zones.push(v);
    this.cullBlocked(); this.popT = 0; this.fans.giveWayDirty = true;
    return () => { const i = this.zones.indexOf(v); if (i >= 0) { this.zones.splice(i, 1); this.popT = 0; this.fans.giveWayDirty = true; } };
  }
  private world(i: number): Vec {
    const g = this.grp[i];
    if (g >= 0) { const G = this.groups[g]!; if (G.parented) return G.toWorld(this.x[i], this.y[i], this.z[i], this.o); }
    this.o.x = this.x[i]; this.o.y = this.y[i]; this.o.z = this.z[i];
    return this.o;
  }
  density(x: number, y: number, z: number, r: number, band: number) {
    if (!(r > 0)) return 0;
    let c = 0;
    for (let i = 0; i < this.hi; i++) {
      if (!this.mode[i]) continue;
      const p = this.world(i), dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= r * r && (band === Infinity || Math.abs(p.y - y) <= band) && !this.standIn?.hides(p.x, p.y, p.z)) c++;
    }
    const S = this.standIn;
    if (S) {
      c += S.within(x, y, z, r, band);
      if (this.fans.shown) this.fans.each((f, i) => { const dx = f.x[i] - x, dz = f.z[i] - z; if (dx * dx + dz * dz <= r * r && (band === Infinity || Math.abs(f.y[i] - y) <= band) && !S.hides(f.x[i], f.y[i], f.z[i])) c++; });
    } else if (this.fans.shown) c += this.fans.count(x, y, z, r, band);
    return (c * 100) / (Math.PI * r * r);
  }
  near(x: number, y: number, z: number, r: number, max: number): CrowdPerson[] {
    const L: { d: number; p: CrowdPerson }[] = [];
    for (let i = 0; i < this.hi; i++) {
      if (!this.mode[i]) continue;
      const p = this.world(i), d = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (d > r) continue;
      const g = this.grp[i] >= 0 ? this.groups[this.grp[i]] : null;
      L.push({ d, p: { pos: { x: p.x, y: p.y, z: p.z }, heading: wrap(this.h[i] + (g?.yaw ?? 0)), speed: this.mode[i] === M_RIDE ? 0 : Math.hypot(this.vx[i], this.vz[i]), pose: poseName(this.clip[i]), group: g ? g.def.id : null } });
    }
    if (this.fans.shown) this.fans.each((s, i) => { const d = Math.hypot(s.x[i] - x, s.y[i] - y, s.z[i] - z); if (d <= r) L.push({ d, p: { pos: { x: s.x[i], y: s.y[i], z: s.z[i] }, heading: s.h[i], speed: 0, pose: poseName(s.clip[i]), group: s.id } }); });
    return L.sort((a, b) => a.d - b.d).slice(0, Math.max(0, max)).map((q) => q.p);
  }

  // ---------------------------------------------------------------- clearance
  blocked(x: number, y: number, z: number, ambient = true): boolean {
    if (this.corridor && this.corridor.has(x, y, z)) return true;
    if (!ambient) return false;
    for (let i = 0; i < this.zones.length; i++) if (inZone(this.zones[i], x, y, z)) return true;
    for (let i = 0; i < this.masks.length; i++) if (inMask(this.masks[i], x, z, y)) return true;
    return false;
  }
  private cullBlocked() {
    for (let i = 0; i < this.hi; i++) if (this.mode[i] && this.grp[i] < 0 && this.blocked(this.x[i], this.y[i], this.z[i])) this.fadeDir[i] = -1;
  }

  // ---------------------------------------------------------------- agents
  private spawn(mode: number, x: number, y: number, z: number, h: number, style: number, body: number, clip: number, seed: number): number {
    let i: number;
    if (this.nFree) i = this.freeL[--this.nFree]; else if (this.hi < this.cap) i = this.hi++; else return -1;
    this.n++;
    this.mode[i] = mode; this.sub[i] = W_GO;
    this.x[i] = this.hx[i] = this.tx[i] = x; this.z[i] = this.hz[i] = this.tz[i] = z; this.y[i] = y;
    this.vx[i] = this.vz[i] = this.dvx[i] = this.dvz[i] = 0; this.h[i] = this.goalH[i] = this.hh[i] = h; this.turn[i] = 0;
    this.seed[i] = seed >>> 0; this.uid[i] = this.nextUid++; this.style[i] = style; this.body[i] = body; this.rad[i] = BODY_RADIUS[body];
    const pr = BODY_PACE[body];
    this.pace[i] = (pr[0] + (pr[1] - pr[0]) * hash01(seed + 11)) * MIX[style].pace;
    this.travel[i] = hash01(seed + 3) * 10; this.slope[i] = 0; this.av[i] = 0; this.lane[i] = 0; this.dir[i] = 1; this.seg[i] = 0; this.s[i] = 0; this.slow[i] = 0;
    this.timer[i] = 2 + hash01(seed + 5) * 20; this.age[i] = 0; this.fade[i] = 1; this.fadeDir[i] = 0;
    this.grp[i] = -1; this.party[i] = this.uid[i]; this.lead[i] = -1; this.kids[i] = 0; this.slotN[i] = 0;
    const idle = MIX[style].idle;
    this.idle[i] = mode === M_IDLE || mode === M_RIDE ? clip : idle[(seed >>> 8) % idle.length];
    if (this.idle[i] === CLIP.talk && mode !== M_IDLE) this.idle[i] = CLIP.stand;
    if (mode !== M_IDLE && mode !== M_RIDE && (this.idle[i] === CLIP.photo || this.idle[i] === CLIP.selfie) && hash01(seed + 21) < 0.6) this.idle[i] = WATCH;
    this.clip[i] = this.prev[i] = clip; this.ct[i] = this.pt[i] = hash01(seed + 7) * 8; this.bl[i] = 1;
    this.base[i] = (mode === M_PATH || mode === M_ROAM || mode === M_FOLLOW) && body !== BODY.child && hash01(seed + 13) < MIX[style].phone ? FLAG.phoneWalk : 0;
    if (this.base[i] & FLAG.phoneWalk) this.pace[i] *= 0.85;
    this.look[i] = 0; this.seat[i] = 0.45; this.committed[i] = 0; this.deck[i] = 0; this.cover[i] = 0; this.bias[i] = 0; this.spd[i] = 0;
    this.ty[i] = y; this.fh[i] = h; this.way[i] = 0; this.wayT[i] = -9; this.wayR[i] = 0; this.linger[i] = this.press[i] = 0; this.swerve[i] = this.rest[i] = this.stuck[i] = this.edgeSide[i] = 0; this.tilt[i] = NaN; this.pass[i] = 0; this.passT[i] = -9; this.file[i] = 0; this.arc[i] = 0; this.railAt[i] = NaN;
    this.stay[i] = 1e9; this.ghost[i] = 0; this.lag[i] = this.hold[i] = this.jam[i] = 0; this.holdT[i] = -9;
    this.nextT[i] = (i % 8) * (TICK / 8); this.per[i] = this.nextT[i];
    this.edge[i] = null; this.area[i] = null; this.haunt[i] = null; this.slot[i] = null; this.place[i] = null;
    return i;
  }

  kill(i: number) {
    if (!this.mode[i]) return;
    this.uncommit(i);
    const g = this.grp[i];
    if (g >= 0) {
      const G = this.groups[g]!;
      G.live--;
      const k = G.agents.lastIndexOf(i); if (k >= 0) { G.agents[k] = G.agents[G.agents.length - 1]; G.agents.pop(); }
      const p = this.place[i]; if (p && p.agent === i) p.agent = -1;
    } else {
      this.ambientN--;
      const H = this.haunt[i];
      if (H) H.used--; else this.nW--;
      const sl = this.slot[i]; if (sl) sl.taken--;
    }
    const L = this.lead[i]; if (L >= 0) this.kids[L]--;
    if (this.kids[i] > 0) for (let j = 0; j < this.hi; j++) if (this.mode[j] === M_FOLLOW && this.lead[j] === i) {
      // Promote: orphaned followers carry on independently.
      this.lead[j] = -1; this.mode[j] = this.edge[j] ? M_PATH : this.area[j] ? M_ROAM : M_IDLE; this.sub[j] = W_GO;
      if (this.edge[j]) { this.s[j] = this.edge[j]!.project(this.x[j], this.z[j], this.seg[i], 4).s; this.seg[j] = AT.i; }
      this.fh[j] = this.h[j]; this.way[j] = this.way[i]; this.wayT[j] = this.wayT[i]; this.wayR[j] = this.wayR[i];
      this.tx[j] = this.tx[i]; this.tz[j] = this.tz[i]; this.lane[j] = clamp(this.lane[i] - 0.3 * this.slotN[j], -1, 1);
    }
    this.kids[i] = 0;
    this.mode[i] = M_DEAD; this.lead[i] = -1; this.grp[i] = -1;
    this.edge[i] = null; this.area[i] = null; this.haunt[i] = null; this.slot[i] = null; this.place[i] = null;
    this.freeL[this.nFree++] = i; this.n--;
    if (this.n === 0) { this.hi = 0; this.nFree = 0; }
  }
  clearAmbient() {
    for (let i = this.hi - 1; i >= 0; i--) if (this.mode[i] && this.grp[i] < 0) this.kill(i);
    this.releaseCrossings();
  }
  releaseCrossings() { for (const e of this.crossings) this.dropYield(e); this.crossings.clear(); }

  setClip(i: number, c: number) {
    if (c === this.clip[i]) return;
    this.prev[i] = this.clip[i]; this.pt[i] = this.ct[i]; this.clip[i] = c; this.ct[i] = 0; this.bl[i] = 0;
  }

  // ---------------------------------------------------------------- groups
  private deactivate(g: Group) {
    while (g.agents.length) this.kill(g.agents[g.agents.length - 1]);
    g.active = false; g.fresh = true;
  }
  private groupAllowed(g: Group) {
    if (!this.racing) return true;
    if (g.def.inRaces !== undefined) return g.def.inRaces;
    return !(g.indoor || g.parented || g.underground || g.style === S.commuter);
  }
  private balance() {
    if (this.seatDirty) this.routeAroundSeats();
    const act: Group[] = [];
    let total = 0;
    for (const g of this.groups) {
      if (!g) continue;
      g.target = 0;
      if (!g.visible || !this.groupAllowed(g)) { if (g.active) this.deactivate(g); continue; }
      let b: Box = g.box;
      if (g.parented) {
        if (!g.syncParent()) { if (g.active) this.deactivate(g); continue; }
        const p = g.toWorld((b.minX + b.maxX) / 2, g.minY, (b.minZ + b.maxZ) / 2, this.o), e = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
        b = { minX: p.x - e, maxX: p.x + e, minZ: p.z - e, maxZ: p.z + e };
      }
      g.dist = boxDist(b, this.fx, this.fz);
      if (g.dist > g.radius * (g.active ? 1.1 : 1)) { if (g.active) this.deactivate(g); continue; }
      let t = g.def.fixedCount ? g.count : g.count * this.scale;
      if (g.def.ambient) {
        t *= activity(styleProfile(g.style), this.hour);
        if (!g.indoor) t *= 1 - 0.45 * this.rain;
      }
      if (this.racing && !g.def.fixedCount && g.def.inRaces === undefined) t *= 0.6;
      t = Math.round(t); if (g.count >= 1 && t < 1 && !g.def.ambient) t = 1;
      g.grow(t); t = g.capacity(t);
      g.target = t; total += t; act.push(g);
    }
    const budget = this.racing ? Math.min(this.cap - 48, Math.round(this.limit * 1.6)) : this.limit;
    // In races spend the budget ahead of the camera.
    const ax = this.racing ? this.fx + this.dirX * 60 : this.fx, az = this.racing ? this.fz + this.dirZ * 60 : this.fz;
    const over = total > budget && !this.unlimited;
    if (over) for (const g of act) if (g.nSpots > 20 && !g.parented) {
      // Rank by the distance to the nearest few spots so sprawling groups order fairly.
      let best = Infinity;
      for (let k = 0; k < g.nSpots; k += Math.ceil(g.nSpots / 40)) { const p = g.spots[k], d = (p.x - ax) ** 2 + (p.z - az) ** 2; if (d < best) best = d; }
      g.dist = this.racing ? Math.sqrt(best) : Math.max(g.dist, Math.sqrt(best));
      g.reorder(ax, az);
    }
    act.sort((a, b) => a.dist - b.dist || a.index - b.index);
    let left = this.unlimited ? this.cap : budget;
    for (const g of act) {
      g.quota = Math.min(g.target, Math.max(0, left)); left -= g.quota;
      if (!g.active && g.quota > 0) { g.active = true; g.fresh = true; }
    }
    this.assignZones();
  }
  private assignZones() {
    const zs: LightZone[] = [OUT];
    for (const g of this.groups) {
      if (!g || !g.active || !g.light) { if (g) g.zone = 0; continue; }
      let best = 0, bd = Infinity;
      for (let k = 1; k < zs.length; k++) { const a = zs[k], b = g.light, d = Math.abs(a.indoor - b.indoor) + Math.abs(a.skyVis - b.skyVis) + Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b); if (d < bd) { bd = d; best = k; } }
      if (bd < 1e-3 || zs.length >= MAX_ZONES) g.zone = best; else { g.zone = zs.length; zs.push(g.light); }
    }
    this.fans.zone = 0;
    if (this.racing && zs.length < MAX_ZONES) { this.fans.zone = zs.length; zs.push(this.flood); }
    this.buf.zones = zs;
  }
  /** Spill from circuit floodlights onto the spectators. */
  readonly flood: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };
  private fill(g: Group) {
    g.split(g.quota);
    const instant = g.fresh; g.fresh = false;
    this.fillList(g, g.spots, g.wantSpots, instant);
    this.fillList(g, g.movers, g.wantMovers, instant);
  }
  private fillList(g: Group, list: Place[], want: number, instant: boolean) {
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      if (k < want) {
        if (p.agent >= 0) { if (this.fadeDir[p.agent] < 0 && !this.blocked2(p.agent)) this.fadeDir[p.agent] = 1; continue; }
        this.spawnPlaced(g, p, instant);
      } else if (p.agent >= 0) {
        if (instant) this.kill(p.agent); else this.fadeDir[p.agent] = -1;
      }
    }
  }
  private blocked2(i: number) {
    if (!this.corridor) return false;
    const p = this.world(i); return this.outside(this.groups[this.grp[i]]!, p.x, p.y, p.z, 1);
  }
  private outside(g: Group, x: number, y: number, z: number, pad = 0) {
    const c = this.corridor;
    if (!c) return false;
    return g.def.inRaces ? c.onSurface(x, y, z) : c.has(x, y, z, pad);
  }
  private spawnPlaced(g: Group, p: Place, instant: boolean) {
    let body = p.style === S.jogger ? BODY.kit : pickBody(p.style, g.style === S.family || p.style === S.family ? (p.seed & 1) : (p.seed % 3 === 0 ? 0 : 1), hash01(p.seed));
    // In company the leader is grown up, so no child wanders alone.
    if (g.social && p.style !== S.jogger) { body = pickBody(p.style, p.k, hash01(p.seed)); if (body === BODY.child && p.style !== S.family && hash01(p.seed + 17) < 0.4) body = BODY.adult; }
    const L0 = p.lead ? p.lead.agent : -1;
    if (p.style === S.staff || (p.kind === 1 && g.edges[p.ref].kind === K_ESC && body === BODY.child)) body = BODY.adult;
    if (p.kind === 0 && (p.clip === CLIP.work || p.clip === CLIP.hold) && body === BODY.child) body = BODY.adult;
    let x = p.x, y = p.y, z = p.z, h = p.h, mode = M_IDLE, clip: number = p.clip, e: Edge | null = null, seg = 0, lane = 0, start = 0;
    if (p.kind === 1) {
      e = g.edges[p.ref];
      const s0 = !instant && !e.loop && e.recycle ? (p.dir > 0 ? 0.1 : e.len - 0.1) : Math.min(p.s, e.len);
      lane = e.both ? 0.15 + 0.7 * hash01(p.seed + 1) : hash01(p.seed + 1) * 1.6 - 0.8;
      if (this.leads(p, g)) lane = e.both ? 0.6 + 0.35 * hash01(p.seed + 1) : 0.2 + 0.5 * hash01(p.seed + 1);
      e.at(s0); seg = AT.i;
      const L = lane * p.dir, lat = e.kind === K_ESC ? AT.wl : L * (L > 0 ? AT.wl : AT.wr);
      e.at(s0, lat, seg); x = AT.x; y = AT.y; z = AT.z; h = headingOf(AT.tx * p.dir, AT.tz * p.dir);
      mode = e.kind === K_ESC ? M_RIDE : M_PATH;
      clip = this.gait(e, this.grade(e, seg) * p.dir);
      start = s0;
    } else if (p.kind === 2 && p.dir) { mode = M_ROAM; clip = CLIP.walk; }
    if (p.kind === 2 && !inArea(g.areas[p.ref], x, z)) {
      const a = g.areas[p.ref]; let q = (p.seed % (a.free.length / 3)) * 3, t = 0;
      while (t++ < 20 && !inArea(a, a.free[q], a.free[q + 2])) q = (q + 3) % a.free.length;
      if (!inArea(a, a.free[q], a.free[q + 2])) return;
      x = a.free[q]; z = a.free[q + 2];
    }
    if (L0 >= 0 && (this.mode[L0] === M_PATH || this.mode[L0] === M_ROAM) && this.fadeDir[L0] >= 0) {
      e = this.edge[L0];
      if (e) { this.beside(L0, p.k, p.seed); start = AT.s; seg = AT.i; y = AT.y; lane = this.lane[L0]; }
      else { this.formation(L0, p.k, 6); this.o.x += this.x[L0]; this.o.z += this.z[L0]; if (!inArea(g.areas[p.ref], this.o.x, this.o.z)) { this.o.x = this.x[L0] + 0.3; this.o.z = this.z[L0]; } }
      x = this.o.x; z = this.o.z; h = this.h[L0]; mode = M_FOLLOW; clip = this.clip[L0];
    }
    if (this.corridor) {
      if (g.parented) g.toWorld(x, y, z, this.o); else { this.o.x = x; this.o.y = y; this.o.z = z; }
      if (this.outside(g, this.o.x, this.o.y, this.o.z, 1)) return;
    }
    if (g.social && p.clan && p.body < 0) this.dress(g, p, body);
    const i = this.spawn(mode, x, y, z, h, p.style, body, clip, p.seed);
    if (i < 0) return;
    p.agent = i; this.place[i] = p; this.grp[i] = g.index; g.live++; g.agents.push(i);
    this.seat[i] = p.seat;
    if (mode === M_IDLE) this.timer[i] = 1 + hash01(p.seed + 5) * 8;
    if (g.indoor) this.base[i] |= FLAG.sheltered | FLAG.close;
    else if (g.parented || (g.dist === 0 && g.def.owner !== 'crowds' && p.kind === 0)) this.base[i] |= FLAG.close;
    if (mode === M_FOLLOW) {
      const keep = this.base[i] & ~FLAG.phoneWalk;
      if (e) this.onEdge(i, e, start, this.dir[L0], seg, lane); else { this.area[i] = this.area[L0]; this.tx[i] = this.tx[L0]; this.tz[i] = this.tz[L0]; }
      this.link(i, L0, p.k); this.slope[i] = this.slope[L0]; this.base[i] = keep; this.base[L0] &= ~FLAG.phoneWalk;
      if (this.sub[L0] === W_GO) this.launch(i);
      if (!instant) { this.fade[i] = 0; this.fadeDir[i] = 1; }
      return;
    }
    if (e) {
      this.onEdge(i, e, start, p.dir, seg, lane);
      if (e.kind === K_RUN) this.pace[i] = e.speed ? e.speed * (0.9 + 0.2 * hash01(p.seed + 2)) : 2.4 + hash01(p.seed + 2);
      else if (e.kind !== K_ESC && e.speed) this.pace[i] = e.speed * (this.pace[i] / 1.3);
      else if (e.kind === K_STAIRS) this.pace[i] = 0.55 + 0.25 * hash01(p.seed + 2) * (body === BODY.senior ? 0.5 : 1);
      this.slope[i] = this.grade(e, seg) * p.dir;
      if (this.leads(p, g)) this.pace[i] *= p.tour ? 0.8 : 0.94;
    } else if (p.kind === 2) {
      this.area[i] = g.areas[p.ref];
      if (mode === M_ROAM) { this.pace[i] *= 0.8; this.pickTarget(i); this.faceTarget(i); }
    }
    if (mode === M_PATH || mode === M_ROAM) this.launch(i);
    if (!instant) { this.fade[i] = 0; this.fadeDir[i] = 1; }
  }
  /** A placed group, limited to the spots it fills. */
  private staffed(id: string): CrowdGroup | undefined {
    const g = this.byId.get(id);
    if (!g || g.count >= g.nSpots) return g?.def;
    return { ...g.def, spots: g.spots.slice(0, Math.round(g.count)).map((p) => ({ pos: { x: p.x, y: p.y, z: p.z }, heading: p.h, pose: CLIPS[p.clip] })) };
  }
  /** Choose a seed whose clothes differ from those of the companions already placed. */
  private dress(g: Group, p: Place, body: number) {
    p.body = body;
    if (!p.k) return;
    const list = p.kind === 0 ? g.spots : g.movers, at = list.indexOf(p), others: Look[] = [];
    for (let q = at - 1; q >= 0 && q >= at - 3; q--) {
      const o = list[q];
      if (o.clan !== p.clan || o.kind !== p.kind) break;
      if (o.agent >= 0) others.push(lookOf(this.seed[o.agent], this.style[o.agent], this.body[o.agent]));
    }
    p.seed = distinctSeed(p.seed, p.style, body, others);
  }
  /** Whether a walking party has companions. */
  private leads(p: Place, g: Group) { return !!p.clan && g.movers[p.clan]?.lead === p; }
  /** Where member k walks beside leader L on an authored path, kept inside its width. Result in `o` and AT. */
  private beside(L: number, k: number, seed: number) {
    const e = this.edge[L]!, d = this.dir[L], s = this.s[L];
    e.project(this.x[L], this.z[L], this.seg[L], 2);
    const here = AT.lat * d;
    e.at(s, 0, this.seg[L]);
    const left = d > 0 ? AT.wl : AT.wr, right = d > 0 ? AT.wr : AT.wl, w = left + right;
    const j = hash01(seed + 31), u = hash01(seed + 37), tour = this.place[L]?.tour ?? 0;
    // Leaders keep left, so companions fall in on their right.
    let side: number, back: number;
    if (tour) {
      // A loose straggle of ones and twos behind the guide.
      const cols = w > 1.6 ? 2 : 1, row = Math.floor((k - 1) / cols), col = (k - 1) % cols;
      side = (cols > 1 ? (col ? 0.85 : 0.05) + ((row & 1) ? 0.3 : -0.1) : (row & 1) * 0.4) + (u - 0.5) * 0.4;
      back = 1.1 + row * 1.25 + col * 0.45 + j * 0.6;
    } else {
      const gap = w < 1.2 ? 0.7 : 0.7 + 0.35 * u;
      if (w <= 0.55) { side = (k & 1) * 0.15; back = k * (1 + 0.4 * j); }
      else if (k === 1) { side = gap; back = 0.1 + 0.55 * j; }
      // Further companions walk a step or two behind, each at their own offset.
      else if (k === 2) { side = (this.seed[L] & 1) && w > 2.4 ? gap + 0.55 + 0.3 * u : 0.25 + 0.5 * u; back = side > gap + 0.4 ? 0.7 + 0.5 * j : 1.0 + 0.6 * j; }
      else { side = (k & 1 ? 0.9 : 0.1) + 0.3 * u; back = 1.3 + (k - 3) * 0.9 + 0.7 * j + (k === 3 ? 0.6 : 0); }
    }
    const lat = clamp(here - side, -right - 0.12, left + 0.12);
    // Where there is no room abreast, drop in behind.
    if (k === 1 && !tour && w > 0.55 && Math.abs(lat - here) < 0.5) back = 0.9 + 0.3 * j;
    const at = s - d * back;
    e.at(at, lat * d, this.seg[L]);
    const over = e.loop ? 0 : at < 0 ? at : at > e.len ? at - e.len : 0;
    this.o.x = AT.x + AT.tx * over; this.o.z = AT.z + AT.tz * over;
    AT.s = e.loop ? ((at % e.len) + e.len) % e.len : clamp(at, 0, e.len);
  }
  private gait(e: Edge, slope: number): number {
    if (e.kind === K_ESC) return CLIP.ride;
    if (e.kind === K_STAIRS && !(e.src >= 0 && Math.abs(slope) < 0.1)) return slope < 0 || (slope === 0 && e.climb < 0) ? CLIP.stairsDown : CLIP.stairsUp;
    if (e.kind !== K_STAIRS && Math.abs(slope) > STEEP) return slope < 0 ? CLIP.stairsDown : CLIP.stairsUp;
    return e.kind === K_RUN ? CLIP.run : CLIP.walk;
  }
  /** Gradient of segment k, with the rise of a single kerb counted as level. */
  private grade(e: Edge, k: number) {
    const rise = e.y[k + 1] - e.y[k], l = e.s[k + 1] - e.s[k];
    if (l <= 0) return 0;
    const g = rise / l;
    return e.kind !== K_STAIRS && Math.abs(g) > STEEP && Math.abs(rise) < 0.35 ? Math.sign(g) * (STEEP - 0.1) : g;
  }
  /** Whether the stretch around station s is too steep to stop on. */
  private steepNear(e: Edge, s: number, k: number, reach: number) {
    for (let q = k; q >= 0 && e.s[q + 1] > s - reach; q--) if (Math.abs(this.grade(e, q)) > STEEP) return true;
    for (let q = k + 1; q < e.n - 1 && e.s[q] < s + reach; q++) if (Math.abs(this.grade(e, q)) > STEEP) return true;
    return false;
  }
  private onEdge(i: number, e: Edge, s: number, dir: number, seg: number, lane: number) {
    this.edge[i] = e; this.s[i] = s; this.dir[i] = dir; this.seg[i] = seg; this.lane[i] = lane; this.deck[i] = e.deck || this.grp[i] >= 0 ? 1 : 0;
  }
  private launch(i: number) { this.spd[i] = this.pace[i]; this.dvx[i] = this.vx[i] = -Math.sin(this.h[i]) * this.pace[i]; this.dvz[i] = this.vz[i] = -Math.cos(this.h[i]) * this.pace[i]; }
  private faceTarget(i: number) { const dx = this.tx[i] - this.x[i], dz = this.tz[i] - this.z[i]; if (dx * dx + dz * dz > 0.01) this.h[i] = this.goalH[i] = this.fh[i] = headingOf(dx, dz); }
  private pickTarget(i: number, away = false) {
    const a = this.area[i]!, F = a.free.length / 3;
    this.way[i] = 0;
    for (let k = 0; k < (away ? 16 : 8); k++) {
      const q = this.rng.int(0, F) * 3, x = a.free[q], z = a.free[q + 2], d = Math.hypot(x - this.x[i], z - this.z[i]);
      if (d < (this.grp[i] < 0 && k < 5 ? 10 : k < 4 ? 4 : 2) || (d > 40 && k < 6) || (a.test && !a.test(x, z))) continue;
      if (this.grp[i] < 0 && k < 6 && this.crossesEye(i, x, z)) continue;
      if (this.hasWalker && (k < 7 || away) && this.crossesWalker(i, x, z, away ? 1 : 0)) continue;
      if (this.grp[i] < 0 && k < 6 && !this.deck[i] && this.city?.ledge(this.x[i], this.z[i], x, z)) continue;
      if (lineInArea(a, this.x[i], this.z[i], x, z)) { this.tx[i] = x; this.tz[i] = z; return; }
    }
    this.tx[i] = this.hx[i]; this.tz[i] = this.hz[i];
    if (this.strolling() && this.age[i] > 0 && (this.walker.x - this.x[i]) ** 2 + (this.walker.z - this.z[i]) ** 2 < 400) {
      // Nowhere clear to go: wait a moment where there is room rather than head into the player.
      this.ring(i);
      if (this.ringDist(this.x[i], this.z[i]) > 1.6) {
        this.tx[i] = this.x[i]; this.tz[i] = this.z[i];
        this.sub[i] = W_PAUSE; this.timer[i] = 1.5 + this.rng.next() * 2; this.dvx[i] = this.dvz[i] = 0; this.goalH[i] = this.h[i]; this.stuck[i] = this.slow[i] = 0;
      }
    }
  }
  private crossesEye(i: number, x: number, z: number) {
    if (!this.eyeOn(this.y[i])) return false;
    const ax = this.x[i], az = this.z[i], dx = x - ax, dz = z - az, t = clamp(((this.eye.x - ax) * dx + (this.eye.z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return (ax + dx * t - this.eye.x) ** 2 + (az + dz * t - this.eye.z) ** 2 < 16;
  }

  // ---------------------------------------------------------------- ambient population
  private demand() {
    this.spawnE.length = this.spawnC.length = this.spawnH.length = this.spawnHC.length = 0;
    this.want = this.wantW = this.wantH = 0;
    const c = this.city;
    if (!c || !this.ambientOn) return;
    const R = this.effR(), k = this.scale * this.ambientScale * (this.racing ? 0.85 : 1), cor = this.corridor;
    if (k <= 0) return;
    const show = showLevel(this.hour), wet = clamp((this.rain - 0.05) / 0.6, 0, 1), rainK = 1 - 0.78 * wet;
    let W = 0, H = 0;
    this.seen.clear();
    for (const t of c.tiles.values()) {
      this.tb.minX = t.r.x0; this.tb.minZ = t.r.z0; this.tb.maxX = t.r.x0 + 256; this.tb.maxZ = t.r.z0 + 256;
      if (boxDist(this.tb, this.px, this.pz) > R) continue;
      for (const e of t.edges) {
        if (this.seen.has(e)) continue;
        this.seen.add(e);
        let inside = 0;
        if (cor && !this.edgeSeen(e)) continue;
        for (let q = 0; q < e.n; q += 1) { const dx = e.x[q] - this.px, dz = e.z[q] - this.pz; if (dx * dx + dz * dz < R * R) inside++; }
        if (!inside) continue;
        let open = 1;
        if (cor) {
          if (e.cross) continue;
          open = this.openShare(e, e) * (e.deck ? 1.5 : 1);
          if (open <= 0) continue;
        }
        const w = open * (inside / e.n) * e.len * e.density * activityOf(e, this.hour) * (e.covered ? 1 - 0.4 * wet : rainK) * k;
        if (w <= 0) continue;
        W += w; this.spawnE.push(e); this.spawnC.push(W);
      }
      for (const h of t.haunts) {
        if (h.n <= 0 || boxDist(h.box, this.px, this.pz) > R) continue;
        if (h.showOnly && show < 0.05) continue;
        if (cor && (Math.abs((h.slots[0]?.y ?? h.free[1] ?? this.fy) - this.fy) > 30 || !this.seenFromTrack(h.x, h.z))) continue;
        const open = cor ? (h.stop ? 0 : this.openShare(h, h)) : 1;
        if (open <= 0) continue;
        const w = open * h.n * activityOf(h, this.hour) * (h.offShow + (1 - h.offShow) * show) * (h.stop ? 1 - 0.3 * wet : 1 - 0.88 * wet) * k;
        if (w < 0.25) continue;
        H += w; this.spawnH.push(h); this.spawnHC.push(H);
      }
    }
    const room = this.unlimited ? this.cap - (this.n - this.ambientN) : Math.max(0, (this.racing ? this.limit * (this.fans.hosted() ? 0.12 : 0.2) : this.limit) - (this.n - this.ambientN));
    // Quieter districts still show some life beside a race.
    const lift = this.racing && !this.unlimited && W + H > 0 && W + H < 90 ? Math.min(3, 90 / (W + H)) : 1;
    W *= lift; H *= lift;
    const sc = W + H > room ? room / (W + H) : 1;
    this.wantW = W * sc; this.wantH = H * sc; this.want = (W + H) * sc; this.hScale = sc;
  }
  /** In races, ambient people matter only near the route and in front of the driver. */
  private seenFromTrack(x: number, z: number) {
    const dx = x - this.fx, dz = z - this.fz;
    if (dx * this.dirX + dz * this.dirZ < -30) return false;
    const k = Math.floor(x / 16) * 8192 + Math.floor(z / 16);
    let v = this.sight.get(k);
    if (v === undefined) {
      const cx = Math.floor(x / 16) * 16 + 8, cz = Math.floor(z / 16) * 16 + 8;
      v = this.corridor!.within(cx, cz, 55);
      this.sight.set(k, v);
    }
    return v;
  }
  private edgeSeen(e: Edge) {
    const n = Math.min(6, Math.ceil(e.len / 80));
    for (let k = 0; k < n; k++) { const i = Math.min(e.n - 1, Math.round(((k + 0.5) / n) * (e.n - 1))); if (Math.abs(e.y[i] - this.fy) <= 30 && this.seenFromTrack(e.x[i], e.z[i])) return true; }
    return false;
  }
  private sight = new Map<number, boolean>();
  private clearance = new Map<unknown, number>();
  /** Share of an edge or haunt outside the race corridor, cached per race. */
  private openShare(key: unknown, o: Edge | Haunt) {
    let v = this.clearance.get(key);
    if (v !== undefined) return v;
    const c = this.corridor!;
    let ok = 0, n = 0;
    if (o instanceof Edge) for (let q = 0; q < 5; q++) { const i = Math.min(o.n - 1, Math.floor(((q + 0.5) / 5) * o.n)); n++; if (!c.has(o.x[i], o.y[i], o.z[i], 1)) ok++; }
    else {
      const stepN = Math.max(1, Math.ceil(o.slots.length / 6));
      for (let q = 0; q < o.slots.length; q += stepN) { const s = o.slots[q]; n++; if (!c.has(s.x, s.y, s.z, 1)) ok++; }
      for (let q = 0; n < 4 && q < o.free.length; q += 30) { n++; if (!c.has(o.free[q], o.free[q + 1], o.free[q + 2], 1)) ok++; }
    }
    v = n ? ok / n : 0;
    this.clearance.set(key, v);
    return v;
  }
  private seen = new Set<Edge>();
  private tb: Box = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
  effR() { return this.unlimited ? this.radius : this.radius * (this.racing ? 0.95 : 1) + clamp((this.fy - this.gY - 20) * 0.5, 0, 100); }
  private gT = 0; private gY = 0;
  private pickC(C: number[]) {
    let r = this.rng.next() * C[C.length - 1], lo = 0, hi = C.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < r) lo = m + 1; else hi = m; }
    return lo;
  }
  private canPlace(x: number, y: number, z: number, warm: boolean, R: number) {
    const dx = x - this.px, dz = z - this.pz, d = Math.sqrt(dx * dx + dz * dz);
    if (d > R || d < (this.racing ? 3.5 : 5) || this.nearEye(x, y, z, 1)) return false;
    if (!warm && !this.unseen(x, y, z, d, R)) return false;
    if (this.blocked(x, y, z) || (this.corridor && this.corridor.has(x, y, z, 2))) return false;
    if (this.nk && this.nearKart(x, z, warm)) return false;
    if (this.hasWalker && (this.walker.x - x) ** 2 + (this.walker.z - z) ** 2 < 4) return false;
    return true;
  }
  private nearKart(x: number, z: number, warm: boolean) {
    for (let k = 0; k < this.nk; k++) {
      const K = this.karts[k], rx = x - K.x, rz = z - K.z;
      if (rx * rx + rz * rz < 196) return true;
      const v2 = K.vx * K.vx + K.vz * K.vz;
      if (v2 > 1) { // keep the path ahead clear of newcomers
        const t = clamp((rx * K.vx + rz * K.vz) / v2, 0, 3), ex = rx - K.vx * t, ez = rz - K.vz * t;
        if (ex * ex + ez * ez < 36) return true;
      } else {
        // Leave room to react in front of a kart that has just been placed.
        const al = -rx * Math.sin(K.heading) - rz * Math.cos(K.heading);
        if (warm && al > 0 && al < 30 && Math.abs(rx * Math.cos(K.heading) - rz * Math.sin(K.heading)) < 5) return true;
      }
    }
    return false;
  }
  /** Eye-level camera that people give a little room. */
  private eye = { x: 0, y: -1e9, z: 0 };
  setEye(x: number, y: number, z: number, cuts = true) {
    const E = this.eye;
    // A cut to a new viewpoint repopulates around it.
    if (cuts && E.y > -1e8 && !this.racing && (x - E.x) ** 2 + (z - E.z) ** 2 > 100 && this.city && y - this.ground(x, z) < 6) this.rewarm();
    E.x = x; E.y = y; E.z = z;
  }
  private eyeOn(y: number) { const h = this.eye.y - y; return !this.racing && h > 0.4 && h < 4; }
  /** Inside the clear patch around and just ahead of the camera. */
  private nearEye(x: number, y: number, z: number, k: number) {
    if (!this.eyeOn(y)) return false;
    const dx = x - this.eye.x, dz = z - this.eye.z, R = (this.rain > 0.15 ? 6 : 4.5) * k;
    if (dx * dx + dz * dz < R * R) return true;
    const al = dx * this.dirX + dz * this.dirZ;
    return al > 0 && al < R * 2.2 && Math.abs(dx * this.dirZ - dz * this.dirX) < 1.2 + al * 0.3;
  }
  /** Outside warm-up, newcomers appear only where the viewer is unlikely to notice. */
  private unseen(x: number, y: number, z: number, _d: number, R: number) {
    const dx = x - this.fx, dz = z - this.fz, d = Math.sqrt(dx * dx + dz * dz), al = dx * this.dirX + dz * this.dirZ;
    if (d < 22) return false;
    // Behind or well beside the camera.
    if (!this.racing && (al < d * -0.1 || (al < d * 0.35 && d > 35))) return true;
    if (d > (this.racing ? (this.aheadX || this.aheadZ ? Math.max(150, R) : 110) : Math.max(85, R * 0.68))) return true;
    if (Math.abs(y - this.fy) > 25 && d > 60) return true;
    // After a sudden clear-out, refill from mid distance.
    if (!this.racing && d > 45 && this.ambientN < this.want * 0.4) return true;
    // Hidden behind buildings.
    const c = this.city;
    if (!c || d < 40) return false;
    let hits = 0;
    for (let q = 1; q < 12; q++) if (c.cell(this.fx + (dx * q) / 12, this.fz + (dz * q) / 12) === BLDG && ++hits > 1 && y - this.fy < 6) return true;
    return false;
  }
  private crowdedAt(x: number, z: number, gap = 0) {
    const g2 = gap ? gap * gap : this.rain > 0.15 ? 3.2 : 1.6;
    const cx = Math.floor(x / HC), cz = Math.floor(z / HC);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      for (let j = this.head[hkey(cx + a, cz + b)]; j >= 0; j = this.nxt[j]) {
        if (!this.mode[j]) continue;
        const dx = this.x[j] - x, dz = this.z[j] - z; if (dx * dx + dz * dz < g2) return true;
      }
    return false;
  }
  private hashAdd(i: number) { const k = hkey(Math.floor(this.x[i] / HC), Math.floor(this.z[i] / HC)); this.nxt[i] = this.head[k]; this.head[k] = i; }
  private rehash() { this.head.fill(-1); for (let i = 0; i < this.hi; i++) if (this.mode[i]) this.hashAdd(i); }

  private popAmbient(warm: boolean) {
    if (this.want <= 0 && this.ambientN === 0) return;
    const R = this.effR();
    this.rehash();
    const boost = this.racing ? 3 : 1;
    let tries = warm ? Math.ceil(this.want * 4) + 20 : 14 * boost, made = 0;
    const limitH = this.wantH;
    let hIdx = 0;
    while (tries-- > 0 && this.ambientN - this.nW < limitH && this.spawnH.length && (warm || made < 6 * boost)) {
      const idx = warm && tries % 2 ? hIdx++ % this.spawnH.length : this.pickC(this.spawnHC);
      const h = this.spawnH[idx], q = this.hQuota(idx);
      if (h.used >= q) continue;
      made += this.spawnHaunt(h, warm, R);
    }
    if (warm) this.wantW = Math.max(this.wantW, Math.min(this.wantW * 1.5, this.want - this.ambientN));
    tries = warm ? Math.ceil(this.wantW * 3) + 20 : 12 * boost;
    let m2 = 0;
    while (tries-- > 0 && this.nW < this.wantW && this.spawnE.length && (warm || m2 < 5 * boost)) {
      const e = this.spawnE[this.pickC(this.spawnC)];
      if (e.cross) continue;
      m2 += this.spawnParty(e, warm, R);
    }
  }
  private hQuota(i: number) { return (this.spawnHC[i] - (i ? this.spawnHC[i - 1] : 0)) * this.hScale; }
  hScale = 1;

  private partySize(style: number) {
    const r = this.rng;
    if (style === S.family) return r.int(2, 5);
    if (!r.chance(MIX[style].group)) return 1;
    const q = r.next(); return q < 0.68 ? 2 : q < 0.9 ? 3 : 4;
  }
  private amb(mode: number, x: number, y: number, z: number, h: number, st: number, body: number, clip: number, warm: boolean) {
    if (this.n >= this.cap) return -1;
    const i = this.spawn(mode, x, y, z, h, st, body, clip, this.rng.u32());
    this.ambientN++;
    if (!warm) { this.fade[i] = 0; this.fadeDir[i] = 1; }
    this.hashAdd(i);
    return i;
  }
  private link(i: number, L: number, k: number) { this.lead[i] = L; this.slotN[i] = k; this.party[i] = this.party[L]; this.kids[L]++; this.pace[i] = this.pace[L]; this.base[i] = 0; this.av[i] = 0; }

  spawnParty(e: Edge, warm: boolean, R: number, fixedS = -1, fixedDir = 0, fixedN = 0, fixedStyle = -1): number {
    const r = this.rng, s = fixedS >= 0 ? fixedS : r.range(0, e.len);
    const jog = fixedS < 0 && this.rain <= 0.15 && e.kind === K_WALK && r.chance(jogShare(this.hour, this.rain) * JOG[e.profile]);
    const st = fixedStyle >= 0 ? fixedStyle : jog ? S.jogger : streetStyle(e.profile, this.hour, r.next());
    const n = fixedN || Math.min(this.partySize(st), this.rain > 0.3 ? 2 : 9, Math.max(1, Math.ceil(e.len / 2)), this.cap - this.n);
    if (n <= 0 || (e.len < 1 && fixedS < 0)) return 0;
    const dir = fixedDir || (!e.both || r.chance(0.5) ? 1 : -1);
    e.at(s);
    const seg = AT.i, wl = AT.wl, wr = AT.wr;
    const lane = fixedS >= 0 ? 0.15 : n > 1 ? r.range(0.2, 0.85) : r.chance(0.8) ? r.range(0.05, 0.95) : r.range(-0.6, 0.2);
    const L = lane * dir;
    let lat = L * (L > 0 ? wl : wr);
    const rail = railNear(e, s, dir, 1);
    let span = wl + wr;
    if (rail) { laneOf(rail, dir * 1.5); span = LANE.hi - LANE.lo; lat = n < 2 ? (LANE.lo + LANE.hi) / 2 : dir > 0 ? LANE.hi - 0.15 : LANE.lo + 0.15; }
    e.at(s, lat, seg);
    const x = AT.x, y = AT.y, z = AT.z, h = headingOf(AT.tx * dir, AT.tz * dir), grade = this.grade(e, seg) * dir, clip = e.kind === K_STAIRS || Math.abs(grade) > STEEP ? this.gait(e, grade) : jog ? CLIP.run : CLIP.walk;
    if (fixedS < 0 && (!this.canPlace(x, y, z, warm, R) || !this.walkable(e, x, z) || this.crowdedAt(x, z))) return 0;
    const body = pickBody(st, 0, r.next());
    const i = this.amb(M_PATH, x, y, z, h, st, body, clip, warm);
    if (i < 0) return 0;
    this.nW++; this.onEdge(i, e, s, dir, seg, lane); this.slope[i] = grade; if (rail) this.railAt[i] = lat; this.plant(i); this.slotN[i] = r.chance(0.3) && fixedS < 0 ? 9 : 0;
    if (fixedS >= 0) { this.pace[i] = Math.min(1.25, fixedStyle === S.seniors ? 1.05 : 1.25); this.timer[i] = 1e3; }
    if (jog) this.pace[i] = r.range(2.4, 3.4); else if (e.kind === K_STAIRS && Math.abs(e.climb) > 0.5) this.pace[i] *= 0.7;
    else if (n > 1) this.pace[i] *= 0.92;
    this.launch(i);
    let made = 1;
    for (let k = 1; k < n; k++) {
      let b = pickBody(st, k, r.next());
      if (fixedS >= 0 && b === BODY.child && st !== S.family) b = st === S.seniors ? BODY.senior : BODY.adult;
      if (b === BODY.child && fixedS < 0) this.pace[i] = Math.min(this.pace[i], 1.15);
      this.formation(i, k, span);
      const fx = x + this.o.x, fz = z + this.o.z;
      if (fixedS < 0 && (!this.walkable(e, fx, fz) || this.blocked(fx, y, fz) || this.crowdedAt(fx, fz, 0.68))) continue;
      const j = this.amb(M_FOLLOW, fx, y, fz, h, st, b, clip, warm);
      if (j < 0) break;
      this.nW++; this.onEdge(j, e, s, dir, seg, lane); this.slope[j] = grade; this.plant(j); this.link(j, i, k); this.launch(j); made++;
    }
    return made;
  }
  /** Offset of member k from leader, written to o.x/o.z. */
  private formation(L: number, k: number, width: number) {
    const h = this.fh[L], fx = -Math.sin(h), fz = -Math.cos(h);
    const loose = this.slotN[L] === 9;
    const abreast = this.rain > 0.15 ? (width > 3 ? 2 : 1) : width > 3.4 ? 3 : width > 1.3 ? 2 : 1;
    // Leaders keep left, so companions fall in on the right.
    const col = k % abreast, row = Math.floor(k / abreast);
    const wet = this.rain > 0.15;
    const side = -col * (wet ? 1.4 : loose ? 1.0 : 0.8) - (row % 2) * 0.2;
    const back = -row * (wet ? 1.7 : loose ? 1.4 : 1.1) - (wet ? 0.5 * col : loose ? 0.35 * col : 0.05 * col);
    this.o.x = fx * back + fz * side; this.o.z = fz * back - fx * side;
  }
  walkable(e: Edge | null, x: number, z: number) {
    if (!this.city) return true;
    if (e && (e.deck || e.cross)) return true;
    const c = this.city.cell(x, z);
    return c >= 0 && WALKABLE(c);
  }

  private spawnHaunt(h: Haunt, warm: boolean, R: number): number {
    const r = this.rng;
    let st = streetStyle(h.profile, this.hour, r.next());
    if (h.stop) st = r.chance(0.55) ? S.commuter : r.chance(0.6) ? S.office : S.mixed;
    if (h.free.length && h.roam > 0 && (r.chance(h.roam) || !h.slots.length)) {
      const a = this.hauntArea(h), q = r.int(0, h.free.length / 3) * 3, x = h.free[q], y = h.free[q + 1], z = h.free[q + 2];
      if (!this.canPlace(x, y, z, warm, R) || this.crowdedAt(x, z)) return 0;
      const i = this.amb(M_ROAM, x, y, z, 0, st, pickBody(st, 0, r.next()), CLIP.walk, warm);
      if (i < 0) return 0;
      this.haunt[i] = h; h.used++; this.area[i] = a; this.deck[i] = h.deck ? 1 : 0; this.pace[i] *= 0.9;
      this.pickTarget(i);
      const d0 = (this.tx[i] - x) ** 2 + (this.tz[i] - z) ** 2;
      this.hx[i] = x; this.hz[i] = z;
      if (d0 < 1) this.sub[i] = W_PAUSE;
      this.faceTarget(i); this.plant(i);
      if (this.sub[i] === W_GO) this.launch(i); else this.clip[i] = this.prev[i] = this.idle[i];
      let made = 1;
      if (this.partySize(st) > 1 && this.n < this.cap) {
        this.formation(i, 1, 9);
        const fx = x + this.o.x, fz = z + this.o.z;
        if (inArea(a, fx, fz) && !this.blocked(fx, y, fz) && !this.crowdedAt(fx, fz, 0.68)) {
          const j = this.amb(M_FOLLOW, fx, y, fz, this.h[i], st, pickBody(st, 1, r.next()), this.clip[i], warm);
          this.haunt[j] = h; h.used++; this.area[j] = a; this.deck[j] = this.deck[i]; this.sub[j] = this.sub[i]; this.link(j, i, 1); this.plant(j);
          if (this.sub[i] === W_GO) this.launch(j); made++;
        }
      }
      return made;
    }
    const S0 = h.slots.length;
    if (!S0) return 0;
    // Slots are ranked, so the favoured spots fill first.
    let q = Math.floor(r.next() ** 1.6 * S0), sl: Slot | null = null;
    for (let t = 0; t < Math.min(S0, 12); t++, q = (q + 1) % S0) if (!h.slots[q].taken) { sl = h.slots[q]; break; }
    if (!sl || sl.party.length > this.cap - this.n) return 0;
    let ax = 0, az = 0, arrive = false;
    if (!warm && !this.racing && !h.deck && !h.stop && !sl.party[0].seat && this.routeFrom(sl.x, sl.y, sl.z)) {
      if (this.blocked(sl.x, sl.y, sl.z) || this.nearKart(this.o.x, this.o.z, false) || this.nearKart(sl.x, sl.z, false)) return 0;
      ax = this.o.x - sl.x; az = this.o.z - sl.z; arrive = true;
    } else if (!this.canPlace(sl.x, sl.y, sl.z, warm, R)) return 0;
    if (this.nearEye(sl.x, sl.y, sl.z, 1.3) || this.crowdedAt(sl.x, sl.z)) return 0;
    const wet = this.rain > 0.15 && !h.stop;
    if (wet && sl.party[0].seat) return 0;
    for (let k = 1; k < sl.party.length; k++) if (this.crowdedAt(sl.party[k].x, sl.party[k].z, wet ? 1.6 : 0.75)) return 0;
    if (sl.party.length >= 3 && (st === S.tourist || st === S.mixed) && r.chance(0.35)) st = S.family;
    let pid = 0, made = 0;
    const showOn = h.offShow < 1 && showLevel(this.hour) > 0.5;
    const stay = h.deck || h.stop || sl.party[0].seat ? 1e9 : (showOn ? 60 : 20) + r.next() * (warm ? 70 : 60) + (warm ? 0 : 20);
    const pace = 1.0 + r.next() * 0.3;
    for (let k = 0; k < sl.party.length; k++) {
      const m = sl.party[k];
      // One umbrella per party member, spread far enough apart for their canopies.
      let mx = m.x, mz = m.z;
      if (wet && k > 0) {
        const o = sl.party[0], d = Math.hypot(m.x - o.x, m.z - o.z) || 1, g = Math.max(1, 1.5 / d);
        mx = o.x + ((m.x - o.x) / d) * d * g; mz = o.z + ((m.z - o.z) / d) * d * g;
        if (k > 1 || (!h.deck && !this.city?.free(mx, mz)) || this.crowdedAt(mx, mz, 1.4)) continue;
      }
      let clip = m.clip;
      if (showOn && clip === CLIP.stand) clip = WATCH;
      const body = pickBody(st, k, r.next());
      const i = this.amb(M_IDLE, mx, sl.y, mz, m.h, st, body, clip, warm);
      if (!pid) pid = this.party[i]; this.party[i] = pid;
      this.haunt[i] = h; h.used++; this.slot[i] = sl; sl.taken++; this.deck[i] = h.deck ? 1 : 0;
      if (m.seat) this.seat[i] = m.seat;
      this.stay[i] = stay + k * 0.25; this.pace[i] = pace;
      if (arrive) {
        this.x[i] = mx + ax; this.z[i] = mz + az; this.sub[i] = W_BACK; this.timer[i] = 25;
        this.h[i] = this.goalH[i] = headingOf(-ax, -az); this.clip[i] = this.prev[i] = CLIP.walk; this.launch(i); this.plant(i);
        if (this.hidden(this.x[i], this.z[i])) { this.fade[i] = 1; this.fadeDir[i] = 0; }
      } else if ((clip === CLIP.photo || clip === CLIP.selfie) && r.chance(0.6)) { this.clip[i] = this.prev[i] = WATCH; }
      this.timer[i] = arrive ? 25 : 0.5 + r.next() * 5;
      if (!arrive && k > 0 && (clip === WATCH || clip === CLIP.stand) && r.chance(0.55)) this.clip[i] = this.prev[i] = r.chance(0.6) ? (clip === WATCH ? CLIP.stand : WATCH) : CLIP.phone;
      if (h.stop || (this.city && !h.deck && this.city.cell(m.x, m.z) === COVER)) this.cover[i] = 1;
      made++;
    }
    return made;
  }
  private hidden(x: number, z: number) { const dx = x - this.fx, dz = z - this.fz; return dx * this.dirX + dz * this.dirZ < -6; }
  /** A reachable point some way off for arriving or leaving, preferring unseen ones. Result in `o`. */
  private routeFrom(x: number, y: number, z: number) {
    const c = this.city; if (!c) return false;
    let best = -1;
    for (let t = 0; t < 6; t++) {
      const a = this.rng.range(0, 6.283), L = this.rng.range(12, 22), ux = Math.cos(a), uz = Math.sin(a);
      const hard = c.drawn && c.cell(x, z) !== GREEN;
      let d = 1; while (d <= L && c.free(x + ux * d, z + uz * d) && !(hard && c.cell(x + ux * d, z + uz * d) === GREEN)) d += 1;
      if (d < 9) continue;
      d -= 1;
      const ex = x + ux * d, ez = z + uz * d;
      if (this.nearEye(ex, y, ez, 2) || Math.abs(this.ground(ex, ez) - y) > 0.6 || c.ledge(x, z, ex, ez) || (this.corridor && this.corridor.has(ex, y, ez, 2))) continue;
      const dx = ex - this.fx, dz = ez - this.fz, dist = Math.sqrt(dx * dx + dz * dz);
      const sc = d * 0.05 + dist / 30 + (dx * this.dirX + dz * this.dirZ < 0 ? 2 : 0) + (this.rain > 0.15 && c.cell(ex, ez) === COVER ? 3 : 0);
      if (sc > best) { best = sc; this.o.x = ex; this.o.z = ez; }
    }
    return best >= 0;
  }
  /** Send a lingering party off on foot. */
  private leave(i: number) {
    const sl = this.slot[i];
    if (!sl || this.deck[i] || isSeated(this.idle[i]) || !this.routeFrom(this.x[i], this.y[i], this.z[i])) { this.stay[i] = 15; return false; }
    const ax = this.o.x - sl.x, az = this.o.z - sl.z, pid = this.party[i];
    for (let j = 0; j < this.hi; j++) if (this.mode[j] === M_IDLE && this.party[j] === pid && this.sub[j] === W_GO) {
      this.sub[j] = W_LEAVE; this.tx[j] = this.x[j] + ax; this.tz[j] = this.z[j] + az; this.timer[j] = 30; this.look[j] = 0; this.nextT[j] = 0;
      if (this.slot[j]) { this.slot[j]!.taken--; this.slot[j] = null; }
    }
    return true;
  }
  private areas = new WeakMap<Haunt, Area>();
  private hauntArea(h: Haunt): Area {
    let a = this.areas.get(h);
    if (!a) {
      const c = this.city!;
      a = { ring: h.ring!, holes: [], box: h.box, y: h.free[1], roam: h.roam, clip: -1, heading: undefined, free: h.free, size: 100, test: h.deck ? undefined : h.hard ? (x, z) => c.free(x, z) && c.cell(x, z) !== GREEN : (x, z) => c.free(x, z) };
      this.areas.set(h, a);
    }
    return a;
  }

  // ---------------------------------------------------------------- frame
  setFocus(x: number, y: number, z: number, dx = 0, dz = -1) {
    if (this.lastX < 1e8 && (x - this.fx) ** 2 + (z - this.fz) ** 2 > 80 * 80) { this.rewarm(); this.fans.refresh(); }
    if (this.gT-- <= 0) { this.gT = 30; this.gY = this.ground(x, z); }
    this.fx = x; this.fy = y; this.fz = z;
    this.px = x + this.aheadX; this.pz = z + this.aheadZ;
    const l = Math.hypot(dx, dz) || 1; this.dirX = dx / l; this.dirZ = dz / l;
  }
  setEnv(hour: number, rain: number, sun: number) {
    this.hour = hour; this.rain = rain; this.sun = sun;
    if (this.lastHour > -90) {
      const d = Math.abs(wrap(((hour - this.lastHour) / 24) * Math.PI * 2)) * (24 / (Math.PI * 2));
      if (d > 1 || Math.abs(rain - this.lastRain) > 0.3 || (rain > 0.15) !== (this.lastRain > 0.15) && Math.abs(rain - this.lastRain) > 0.1) this.rewarm();
    }
  }
  /** Populate immediately. */
  prewarm() {
    this.warm = false; this.lastX = this.px; this.lastZ = this.pz; this.lastHour = this.hour; this.lastRain = this.rain;
    this.balance();
    for (const g of this.groups) if (g?.active) this.fill(g);
    this.shed = false; this.demand(); this.popAmbient(true); this.popT = 0.5;
    this.rehash();
  }
  private wdt = 0;
  get needsWarm() { return this.warm; }

  private owed = 0;
  update(dt: number) {
    // Races advance the crowd at 30 Hz.
    if (this.racing && dt > 0 && !this.warm && !this.fans.unsettled()) {
      dt += this.owed;
      if (dt < 1 / 40) { this.owed = dt; return; }
    }
    this.owed = 0;
    if (this.warm) this.prewarm();
    for (let g = 0; g < this.groups.length; g++) {
      const G = this.groups[g];
      if (G && G.parented && G.active && !G.syncParent()) { this.deactivate(G); this.assignZones(); }
    }
    if (dt > 0) {
      const n = Math.min(60, Math.ceil(dt / 0.12 - 1e-6));
      const h = Math.min(dt, 7.2) / n;
      for (let k = 0; k < n; k++) this.step(h);
    } else if (this.nk) this.guardKarts(0);
    if (this.fans.waitingAny()) { this.fans.rain = this.rain; this.fans.update(dt, this.fx, this.fy, this.fz, this.dirX, this.dirZ, this.buf.capacity - this.n - 50); }
    this.wdt = dt;
    this.write();
  }

  private step(dt: number) {
    this.time += dt;
    this.popT -= dt;
    if (this.popT <= 0) this.manage();
    this.acc += dt;
    if (this.acc >= TICK * 0.5) { this.rehash(); this.acc = 0; this.updateCrossings(); }
    const hi = this.hi;
    for (let i = 0; i < hi; i++) {
      const m = this.mode[i];
      if (!m) continue;
      const fd = this.fadeDir[i];
      if (fd !== 0) {
        this.fade[i] += fd * dt * 1.6;
        if (this.fade[i] >= 1) { this.fade[i] = 1; this.fadeDir[i] = 0; }
        else if (this.fade[i] <= 0) { this.kill(i); continue; }
      }
      this.ct[i] += dt;
      // The renderer lowers bodies on a slope, so the slope it sees changes gradually.
      const sl = this.grp[i] < 0 && Math.abs(this.slope[i]) < 0.1 ? 0 : this.slope[i], tl = this.tilt[i];
      if (tl !== sl) this.tilt[i] = tl !== tl || this.age[i] < 0.1 ? sl : tl + clamp(sl - tl, -0.8 * dt, 0.8 * dt);
      if (this.bl[i] < 1) { this.pt[i] += dt; const b = this.bl[i] + dt / (this.clip[i] === CLIP.walk && (this.prev[i] === 0 || this.prev[i] > 4) ? SET_OFF : BLEND_TIME); this.bl[i] = b > 1 ? 1 : b; }
      this.age[i] += dt;
      this.nextT[i] -= dt;
      if (this.nextT[i] <= 0) {
        const el = Math.min(0.5, this.per[i] - this.nextT[i]);
        const ex = this.x[i] - this.fx, ez = this.z[i] - this.fz;
        this.per[i] = m === M_IDLE && this.sub[i] === W_GO ? (this.racing ? 1.2 : 0.4) : this.grp[i] < 0 && ex * ex + ez * ez > (this.racing ? 2500 : 8100) ? TICK * (this.racing ? 3 : 2) : TICK;
        this.nextT[i] = this.per[i] + this.nextT[i] * 0.5;
        this.think(i, el);
        if (!this.mode[i]) continue;
        if (this.sub[i] !== W_DODGE && (this.dvx[i] !== 0 || this.dvz[i] !== 0)) this.clear(i, el); else this.swerve[i] = 0;
      }
      if (m === M_IDLE && this.sub[i] === W_GO) { if (this.y[i] !== this.ty[i]) this.settleY(i, 0, dt); continue; }
      if (m === M_RIDE) { this.ride(i, dt); continue; }
      const ox = this.x[i], oz = this.z[i];
      this.move(i, dt);
      if (this.y[i] !== this.ty[i] && ox === this.x[i] && oz === this.z[i]) this.settleY(i, 0, dt);
    }
    if (this.nk) this.guardKarts(dt);
    if (this.hasWalker) this.guardWalker(dt);
  }

  private manage() {
    this.popT = this.racing ? 0.4 : 0.6;
    this.balance();
    for (const g of this.groups) if (g?.active) this.fill(g);
    const moved = Math.hypot(this.px - this.lastX, this.pz - this.lastZ);
    if (moved > (this.racing ? 24 : 12) || this.time - this.demT > 4 || this.forceDem) { this.demand(); this.lastX = this.px; this.lastZ = this.pz; this.demT = this.time; this.forceDem = false; this.lastHour = this.hour;
      // A gradual onset still sends the surplus home.
      if (Math.abs(this.rain - this.lastRain) > 0.12) { if (this.rain > this.lastRain) this.shed = true; this.lastRain = this.rain; } }
    const R2 = (this.effR() * 1.15) ** 2;
    let extraW = this.nW - this.wantW * 1.1 - 6, extraH = this.ambientN - this.nW - this.wantH * 1.1 - 6, cut = 8;
    for (let i = 0; i < this.hi; i++) {
      if (!this.mode[i] || this.grp[i] >= 0 || this.fadeDir[i] < 0 || this.edge[i]?.src === -1) continue;
      const d2 = (this.x[i] - this.px) ** 2 + (this.z[i] - this.pz) ** 2, dx = this.x[i] - this.fx, dz = this.z[i] - this.fz;
      const away = dx * this.dirX + dz * this.dirZ < -10;
      if (d2 > R2 || (this.corridor && away && dx * this.dirX + dz * this.dirZ < -40)) { if (away) this.kill(i); else this.fadeDir[i] = -1; continue; }
      if (this.shed && (this.haunt[i] ? extraH > 0 : extraW > 0) && this.lead[i] < 0 && !this.cover[i] && this.rng.chance(0.3)) {
        if (this.mode[i] === M_IDLE && this.sub[i] === W_GO && this.leave(i)) extraH -= 2;
        else if (this.mode[i] !== M_IDLE || this.sub[i] !== W_LEAVE) { this.fadeDir[i] = -1; if (this.haunt[i]) extraH -= 1 + this.kids[i]; else extraW -= 1 + this.kids[i]; }
        continue;
      }
      if (cut > 0 && (dx * dx + dz * dz > 8100 || away)) {
        if (this.haunt[i] ? extraH > 0 : extraW > 0) { this.fadeDir[i] = -1; cut--; if (this.haunt[i]) extraH--; else extraW--; }
      }
      if (this.corridor && this.blocked(this.x[i], this.y[i], this.z[i])) this.fadeDir[i] = -1;
    }
    if (extraH <= 0 && extraW <= 0) this.shed = false;
    for (const g of this.groups) if (g?.active && g.style === S.spectator && g.live > 4 && this.time > g.cheerT && g.dist < 60) {
      if (this.time - this.cheerT < 1.5) continue;
      g.cheerT = this.time + 5; this.cheerT = this.time;
      const p = this.world(g.agents[0]); this.opts.emit?.('crowds:cheer', { pos: { x: p.x, y: p.y, z: p.z }, count: g.live });
    }
    this.popAmbient(false);
  }
  private shed = false;
  private demT = 0; forceDem = false;
  tilesChanged() { this.forceDem = true; this.popT = 0; }

  // ---------------------------------------------------------------- decisions
  private think(i: number, dt: number) {
    const m = this.mode[i];
    if (this.grp[i] < 0 && (this.zones.length || this.masks.length || this.corridor) && m !== M_IDLE) {
      if (this.blocked(this.x[i], this.y[i], this.z[i])) { if (this.corridor && this.corridor.onSurface(this.x[i], this.y[i], this.z[i])) { this.kill(i); return; } this.fadeDir[i] = -1; }
      else if (m === M_PATH && this.sub[i] === W_GO && this.blocked(this.x[i] + this.vx[i] * 1.5, this.y[i], this.z[i] + this.vz[i] * 1.5)) this.reverse(i);
    } else if (this.grp[i] >= 0 && this.corridor && m !== M_IDLE) {
      const p = this.world(i);
      if (this.outside(this.groups[this.grp[i]]!, p.x + this.vx[i], p.y, p.z + this.vz[i])) {
        if (this.outside(this.groups[this.grp[i]]!, p.x, p.y, p.z)) { this.kill(i); return; }
        if (m === M_PATH) this.reverse(i); else if (m === M_ROAM) this.pickTarget(i); else this.fadeDir[i] = -1;
      }
    }
    let sub = this.sub[i];
    if (sub === W_DODGE) { this.dodge(i, dt); return; }
    if (m === M_IDLE) { this.idleThink(i, dt); return; }
    if (m === M_RIDE) return;
    if (m === M_FOLLOW) { this.follow(i, dt); return; }
    if (sub === W_PAUSE) {
      this.timer[i] -= dt; this.dvx[i] = this.dvz[i] = 0;
      if (this.rainy(i) && !this.cover[i]) this.timer[i] -= dt * 4;
      if (this.timer[i] <= 0) {
        this.sub[i] = W_GO; this.timer[i] = 15 + this.rng.next() * 40;
        if (m === M_ROAM) { this.pickTarget(i); if (this.sub[i] === W_PAUSE) return; }
      } else { this.ambientLook(i, dt); return; }
      sub = W_GO;
    }
    if (m === M_ROAM) this.roamThink(i, dt); else this.pathThink(i, dt);
    // The party's formation swings round more calmly than its leader.
    if (this.kids[i] > 0 && (this.dvx[i] !== 0 || this.dvz[i] !== 0)) {
      const d = wrap(headingOf(this.dvx[i], this.dvz[i]) - this.fh[i]), r = 1.6 * dt;
      this.fh[i] = wrap(this.fh[i] + clamp(d * Math.min(1, dt * 3), -r, r));
    }
  }

  private rainy(i: number) { return this.rain > 0.15 && !(this.base[i] & FLAG.sheltered); }
  private uv(i: number) { return (this.seed[i] >>> 16) / 65536; }

  private ambientLook(i: number, dt: number) {
    const ph = Math.floor((this.time + (this.seed[i] & 255)) / (2.2 + ((this.seed[i] >>> 8) & 7) * 0.3)), t = (hash01(this.seed[i] + ph) - 0.5) * (this.clip[i] === CLIP.photo ? 0.1 : 1.5);
    this.look[i] += (t * (ph % 3 ? 1 : 0.2) - this.look[i]) * Math.min(1, dt * 3);
    this.watcher(i);
  }
  private watcher(i: number) {
    if (!this.hasWalker) return false;
    const p = this.walkerLocal(i), dx = p.x - this.x[i], dz = p.z - this.z[i];
    if (dx * dx + dz * dz > 16 || Math.abs(p.y - this.y[i]) > 2) return false;
    if (this.mode[i] === M_IDLE && (i & 1) && !isSeated(this.clip[i])) this.look[i] = clamp(wrap(headingOf(dx, dz) - this.h[i]), -1.1, 1.1) * 0.7;
    return true;
  }
  private wl: Vec = { x: 0, y: 0, z: 0 };
  private walkerLocal(i: number) {
    const W = this.walker, g = this.grp[i];
    if (g >= 0 && this.groups[g]!.parented) return this.groups[g]!.toLocal(W.x, W.y, W.z, this.wl);
    this.wl.x = W.x; this.wl.y = W.y; this.wl.z = W.z; return this.wl;
  }

  private idleThink(i: number, dt: number) {
    if (this.sub[i] === W_SETTLE) return;
    if (this.sub[i] === W_BACK) {
      const dx = this.hx[i] - this.x[i], dz = this.hz[i] - this.z[i], d = Math.sqrt(dx * dx + dz * dz);
      if (d < 0.15) { this.sub[i] = W_GO; this.vx[i] = this.vz[i] = this.dvx[i] = this.dvz[i] = 0; this.goalH[i] = this.hh[i]; this.setClip(i, this.idle[i] === CLIP.photo || this.idle[i] === CLIP.selfie ? WATCH : this.idle[i]); this.sub[i] = W_SETTLE; this.timer[i] = 2 + this.rng.next() * 4; return; }
      this.timer[i] -= dt;
      if (this.timer[i] < 0) { this.hx[i] = this.x[i]; this.hz[i] = this.z[i]; return; }
      // Wait aside while the player or the follow camera's view covers home.
      if (this.hasWalker && d < 4 && this.space(i) < 0 && Math.abs(this.walker.y - this.y[i]) < 2) {
        const rx = this.hx[i] - this.walker.x, rz = this.hz[i] - this.walker.z;
        if (rx * rx + rz * rz < 1.2 || this.berth.covers(rx, rz, 0.2)) { this.dvx[i] = this.dvz[i] = 0; this.timer[i] = Math.max(this.timer[i], 3); return; }
      }
      const v = Math.min(this.pace[i] * 0.9, d * 1.5 + CREEP);
      if (d > 2.5) this.steer(i, this.hx[i], this.hz[i], v, dt, 2, 2);
      else { this.dvx[i] = (dx / d) * v; this.dvz[i] = (dz / d) * v; }
      return;
    }
    if (this.sub[i] === W_LEAVE) {
      const dx = this.tx[i] - this.x[i], dz = this.tz[i] - this.z[i], d = Math.sqrt(dx * dx + dz * dz);
      this.timer[i] -= dt;
      if (d < 1.5 || this.timer[i] < 0 || this.slow[i] > 3) {
        if (this.hidden(this.x[i], this.z[i])) { this.kill(i); return; }
        this.fadeDir[i] = -1;
      }
      if (d > 0.3) this.steer(i, this.tx[i], this.tz[i], this.pace[i] * 0.95, dt, 2, 2);
      return;
    }
    this.ambientLook(i, dt);
    if (this.grp[i] >= 0) {
      this.timer[i] -= dt;
      if (this.timer[i] <= 0) this.shift(i);
      return;
    }
    this.stay[i] -= dt;
    if (this.rainy(i) && !this.cover[i] && !this.hasUmbrella(i) && !this.racing && this.stay[i] > 4) this.stay[i] = 0.5 + this.rng.next() * 3;
    if (this.stay[i] <= 0 && !this.racing) { if (this.leave(i)) return; }
    this.timer[i] -= dt;
    if (this.timer[i] <= 0) {
      this.shift(i);
      if (this.rainy(i) && !this.cover[i] && !this.hasUmbrella(i)) this.fadeDir[i] = -1;
    }
  }
  /** Move on to another idle pose, avoiding what the nearest neighbour is doing. */
  private shift(i: number) {
    const c = this.idle[i], now = this.clip[i], r = this.rng.next(), u = this.rng.next();
    this.timer[i] = 3 + u * 5;
    let next = c;
    if (c === CLIP.photo || c === CLIP.selfie) {
      if (now === c) { next = r < 0.6 ? WATCH : r < 0.85 ? CLIP.stand : CLIP.phone; this.timer[i] = 6 + u * 12; }
      else if (now === WATCH || r < 0.5) { next = c; this.timer[i] = 2.5 + u * 3; }
      else next = WATCH;
      if (this.rainy(i) && next === c) next = CLIP.stand;
    } else if (c === CLIP.talk) next = now === c ? (r < 0.6 ? CLIP.stand : r < 0.8 ? CLIP.look : CLIP.phone) : c;
    else if (c === CLIP.stand || c === WATCH || c === CLIP.look || c === CLIP.wait || c === CLIP.phone) {
      const placed = this.grp[i] >= 0;
      if (now !== c && r < 0.6) next = c;
      else if (c === CLIP.phone) next = r < 0.5 ? CLIP.stand : WATCH;
      else if (r < 0.12 && !placed && this.body[i] !== BODY.child && !this.rainy(i) && c !== CLIP.wait) { next = CLIP.photo; this.timer[i] = 2.5 + u * 2.5; }
      else {
        const alt = [CLIP.stand, WATCH, CLIP.phone, CLIP.wait, CLIP.look];
        const other = this.neighbourClip(i);
        let k = Math.floor(u * alt.length);
        for (let t = 0; t < alt.length && (alt[k] === now || alt[k] === other); t++) k = (k + 1) % alt.length;
        next = alt[k];
      }
      // Shift weight onto a slightly different facing.
      if (!placed && this.slot[i]) { this.goalH[i] = wrap(this.hh[i] + (r - 0.5) * 0.7); this.sub[i] = W_SETTLE; }
    } else if (c === CLIP.sit) { if (now !== c || r < 0.3) next = now === c ? CLIP.sitphone : c; }
    else if (c === CLIP.sitphone) next = now === c && r < 0.5 ? CLIP.sit : c;
    this.setClip(i, next);
  }
  private neighbourClip(i: number) {
    const cx = Math.floor(this.x[i] / HC), cz = Math.floor(this.z[i] / HC);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[hkey(cx + a, cz + b)]; j >= 0; j = this.nxt[j])
      if (j !== i && this.mode[j] === M_IDLE && (this.x[j] - this.x[i]) ** 2 + (this.z[j] - this.z[i]) ** 2 < 4) return this.clip[j];
    return -1;
  }

  private reverse(i: number) {
    if (this.edge[i]!.cross && this.committed[i]) return;
    this.dir[i] = -this.dir[i]; this.av[i] = 0; this.way[i] = 0; this.pass[i] = 0;
    if (this.kids[i] > 0 && this.grp[i] < 0) this.fh[i] = wrap(this.fh[i] + Math.PI);
  }

  private pathThink(i: number, dt: number) {
    let e = this.edge[i]!;
    if (!e.live) { this.fadeDir[i] = -1; return; }
    e.project(this.x[i], this.z[i], this.seg[i], 3);
    let s = AT.s; this.seg[i] = AT.i;
    if (e.loop) { s = ((s % e.len) + e.len) % e.len; this.seg[i] = e.seg(s, this.seg[i]); }
    else if (AT.d > 8 && this.grp[i] < 0 && !e.deck) { this.fadeDir[i] = -1; }
    this.s[i] = s;
    let dir = this.dir[i];
    const left = dir > 0 ? e.len - s : s;

    // Crossing gate.
    if (e.cross) {
      const c = e.cross, toKerb = dir > 0 ? c.s0 - s : s - c.s1;
      if (this.committed[i]) { if (toKerb < -(c.s1 - c.s0) - 0.8) this.uncommit(i); }
      else if (toKerb < 0.9 + Math.max(0, this.spd[i] - 1.3) * 0.6 + (this.slotN[i] & 1) * 0.2 + ((this.seed[i] >>> 4) & 3) * 0.35 && toKerb > -(c.s1 - c.s0)) {
        this.evalCross(e);
        if (c.open) { this.commit(i); this.sub[i] = W_GO; }
        else {
          if (this.sub[i] !== W_KERB) { this.sub[i] = W_KERB; this.goalH[i] = headingOf(e.tx[this.seg[i]] * dir, e.tz[this.seg[i]] * dir); this.idle[i] = (this.seed[i] & 3) === 0 ? CLIP.phone : CLIP.wait; }
          this.dvx[i] = this.dvz[i] = 0; return;
        }
      }
    }

    if (!e.loop && left < (this.grp[i] >= 0 ? 0.25 : Math.min(1.2, e.len * 0.3))) {
      if (this.grp[i] >= 0) {
        if (e.recycle) { this.recycle(i); return; }
        this.reverse(i); dir = this.dir[i];
      } else {
        this.chooseNext(i, e, dir > 0 ? e.b : e.a);
        e = this.edge[i]!; dir = this.dir[i]; s = this.s[i];
      }
    }

    // Occasional pauses.
    if (this.grp[i] < 0 && !e.cross && e.kind === K_WALK && this.pace[i] < 2) {
      this.timer[i] -= dt;
      if (this.timer[i] <= 0) {
        this.timer[i] = 18 + this.rng.next() * 30;
        e.at(s, 0, this.seg[i]);
        const L0 = this.lane[i] * dir, lat0 = L0 * (L0 > 0 ? AT.wl : AT.wr) + this.av[i] * dir, edgeRoom = lat0 > 0 ? AT.wl - lat0 : AT.wr + lat0;
        // Step aside first; stop once near the edge of the way. Nobody stops on a flight of steps.
        if (this.steepNear(e, s, this.seg[i], 2.5) || this.way[i]) this.timer[i] = 3;
        else if (edgeRoom > 0.8 && !this.rainy(i) && e.len > 10 && AT.wl + AT.wr > 2.5) { this.av[i] += (lat0 >= 0 ? 1 : -1) * dir * Math.min(1.2, edgeRoom); this.timer[i] = 1.5; }
        else if (!this.rainy(i) && e.len > 10 && AT.wl + AT.wr > 2.5) {
          this.sub[i] = W_PAUSE; this.timer[i] = 4 + this.rng.next() * 8; this.dvx[i] = this.dvz[i] = 0;
          if (!Number.isNaN(e.view)) { this.goalH[i] = e.view; this.idle[i] = this.rng.chance(0.3) ? CLIP.photo : WATCH; }
          else { this.goalH[i] = this.h[i]; this.idle[i] = this.kids[i] ? CLIP.talk : CLIP.phone; }
          return;
        }
      }
    }

    let v = this.pace[i];
    // Ease off so a companion held up behind can rejoin.
    if (this.kids[i] && this.lag[i] > 1.2 && !this.committed[i]) v *= clamp(1 - (this.lag[i] - 1.2) * 0.35, 0.6, 1);
    else if (this.kids[i] && !this.way[i] && this.time - this.wayT[i] < 5 && this.lag[i] > 0.5) v *= 0.8;
    this.lag[i] *= 0.8;
    if (e.cross) v *= 1.12;
    if ((e.kind === K_STAIRS && this.grp[i] < 0 && Math.abs(this.slope[i]) > 0.1) || (e.kind !== K_STAIRS && Math.abs(this.slope[i]) > STEEP)) v = Math.min(v, 0.95);
    if (this.rainy(i) && v < 2 && !this.cover[i]) v *= this.hasUmbrella(i) ? 1.1 : 1.9;
    // Progress is measured from an anchor, so shuffling on the spot counts as a jam too.
    let held = false;
    if (this.grp[i] < 0) {
      if ((this.x[i] - this.hx[i]) ** 2 + (this.z[i] - this.hz[i]) ** 2 > 1.5) { this.hx[i] = this.x[i]; this.hz[i] = this.z[i]; this.jam[i] = 0; }
      else if ((this.jam[i] += dt) > 3) {
        if (this.jam[i] > 6.5) { this.jam[i] = 0; this.hx[i] = this.x[i]; this.hz[i] = this.z[i]; this.slow[i] = 0; this.reverse(i); dir = this.dir[i]; }
        else { held = true; this.ghost[i] = 1; this.av[i] = 0; }
      }
    } else if (this.stuck[i] > 5) {
      // No way through on a venue's path: turn back.
      this.stuck[i] = 0; this.slow[i] = 0;
      if (e.both && !this.way[i]) { this.reverse(i); dir = this.dir[i]; }
    }
    const ahead = clamp(v * 1.8, 1.8, 4);
    const gs = s + dir * ahead;
    e.at(gs, 0, this.seg[i]);
    const wl = AT.wl, wr = AT.wr;
    const L = this.lane[i] * dir;
    // `av` is metres of avoidance offset, positive to the walker's left.
    let lat = held ? 0 : clamp(L * (L > 0 ? wl : wr) + this.av[i] * dir, -wr, wl);
    let lo = -wr, hi = wl;
    const rail = e.rails ? railNear(e, s, dir, 4) : null;
    if (rail) {
      if (this.railAt[i] !== this.railAt[i]) { e.project(this.x[i], this.z[i], this.seg[i], 2); this.railAt[i] = Math.abs(AT.lat) > 0.8 ? AT.lat : dir * 1.5; }
      laneOf(rail, this.railAt[i]); lo = LANE.lo; hi = LANE.hi;
      lat = clamp(this.kids[i] ? (dir > 0 ? hi - 0.15 : lo + 0.15) : (lo + hi) / 2 + clamp(lat, -1, 1) * 0.2, lo, hi);
    } else this.railAt[i] = NaN;
    // Close to a standing player the way round them decides.
    if (this.way[i] || (this.hasWalker && (this.walker.x - this.x[i]) ** 2 + (this.walker.z - this.z[i]) ** 2 < 100)) { this.pass[i] = 0; this.file[i] = 0; }
    else lat = this.stream(i, e, s, dir, lat, lo, hi, v, dt, !!rail);
    e.at(gs, lat, this.seg[i]);
    const over = e.loop ? 0 : gs > e.len ? gs - e.len : gs < 0 ? -gs : 0;
    let gx = AT.x + AT.tx * dir * over, gz = AT.z + AT.tz * dir * over, fx0 = gx, fz0 = gz;
    if (this.hasWalker && (this.way[i] || (this.walker.x - gx) ** 2 + (this.walker.z - gz) ** 2 < 196)) {
      // Look past the player so the route round them is chosen early and held.
      const fs = s + dir * 9;
      e.at(fs, lat, this.seg[i]);
      const o2 = e.loop ? 0 : fs > e.len ? fs - e.len : fs < 0 ? -fs : 0;
      fx0 = AT.x + AT.tx * dir * o2; fz0 = AT.z + AT.tz * dir * o2;
      if (this.way[i]) { gx = fx0; gz = fz0; }
      else if (this.time - this.wayT[i] < 0.15) {
        // Carry on from where the detour came out.
        e.project(this.x[i], this.z[i], this.seg[i], 2);
        const here = AT.lat; e.at(s, 0, this.seg[i]);
        this.av[i] = clamp((here - L * (L > 0 ? AT.wl : AT.wr)) * dir, -4, 4);
      }
    }
    e.at(s, 0, this.seg[i]);
    this.slope[i] = this.grade(e, AT.i) * dir;
    if (this.grp[i] < 0) this.cover[i] = e.covered || (this.city && this.city.cell(this.x[i], this.z[i]) === COVER) ? 1 : 0;
    const roomL = dir > 0 ? hi - lat : lat - lo, roomR = dir > 0 ? lat - lo : hi - lat;
    this.steer(i, gx, gz, v, dt, roomL, roomR, fx0, fz0);
  }

  /**
   * Oncoming parties draw apart early into separate streams. Returns the lateral station to aim for.
   * `lo` and `hi` bound the usable width.
   */
  private stream(i: number, e: Edge, s: number, dir: number, lat: number, lo: number, hi: number, v: number, dt: number, railed: boolean) {
    const x = this.x[i], z = this.z[i], k = this.seg[i], fx = e.tx[k] * dir, fz = e.tz[k] * dir, me = this.party[i], yi = this.y[i];
    const reach = clamp(v * 7, 6, 11);
    let n = 0, first = Infinity, who = -1, myL = 0, myR = 0;
    const cx = Math.floor((x + fx * reach * 0.45) / HC), cz = Math.floor((z + fz * reach * 0.45) / HC), R = 2;
    const spc = this.space(i);
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let j = this.head[hkey(cx + a, cz + b)]; j >= 0; j = this.nxt[j]) {
      if (j === i || !this.mode[j] || this.mode[j] === M_RIDE) continue;
      const rx = this.x[j] - x, rz = this.z[j] - z, al = rx * fx + rz * fz, sd = rx * fz - rz * fx;
      if (this.party[j] === me) { if (al > -3 && al < 3 && sd > -3 && sd < 3) { if (sd > myL) myL = sd; if (sd < myR) myR = sd; } continue; }
      if (al < -1.5 || al > reach || sd > 4 || sd < -4 || n === 32 || (this.y[j] - yi) ** 2 > 9 || this.space(j) !== spc) continue;
      const mj = this.mode[j];
      if (mj === M_IDLE && this.sub[j] === W_GO) continue;
      const J = this.lead[j] >= 0 ? this.lead[j] : j;
      // Heading of the other party, even while it stands.
      const je = this.edge[J];
      const jx = je && this.mode[J] === M_PATH ? je.tx[this.seg[J]] * this.dir[J] : -Math.sin(this.h[J]), jz = je && this.mode[J] === M_PATH ? je.tz[this.seg[J]] * this.dir[J] : -Math.cos(this.h[J]);
      if (jx * fx + jz * fz > -0.6) continue;
      ON[n * 3] = al; ON[n * 3 + 1] = sd; ON[n * 3 + 2] = this.party[j]; n++;
      if (al < first && sd < myL + PASS + 1 && sd > myR - PASS - 1) { first = al; who = j; }
    }
    const holding = this.pass[i] !== 0 && this.time - this.passT[i] < 1.5;
    if (who < 0) {
      if (!holding) { this.pass[i] = 0; this.file[i] = Math.max(0, this.file[i] - dt * 0.8); }
      return lat;
    }
    const other = this.party[who];
    let oL = -9, oR = 9;
    for (let q = 0; q < n; q++) if (ON[q * 3 + 2] === other) { oL = Math.max(oL, ON[q * 3 + 1]); oR = Math.min(oR, ON[q * 3 + 1]); }
    e.project(x, z, k, 2);
    const here = AT.lat * dir;
    let top = dir > 0 ? hi : -lo, bot = dir > 0 ? -lo : -hi;
    // On open ground a party may step a little beyond its way to let another pass.
    if (!railed && this.grp[i] < 0 && !this.deck[i] && !e.cross) { top += 0.8; bot -= 0.8; }
    const J = this.lead[who] >= 0 ? this.lead[who] : who;
    const width = top - bot, mine = this.kids[i] > 0 ? 0.85 : 0, theirs = this.kids[J] > 0 ? 0.85 : 0;
    let gap = PASS;
    // Too wide to pass abreast: close up into file.
    const tight = this.kids[i] > 0 && width < mine + theirs + PASS;
    if (tight) this.file[i] = Math.min(1, this.file[i] + dt * 1.5);
    if (width < PASS) gap = Math.max(0.75, width);
    // Keep left unless the other party is clearly on that side already.
    const mid = (oL + oR) / 2 - (myL + myR) / 2;
    let sg = holding ? this.pass[i] : mid > 0.9 ? -1 : 1;
    if (!holding && this.pass[J] && this.time - this.passT[J] < 1) sg = this.pass[J];
    const need = (q: number) => {
      // Shift that clears the other party; each side takes its share of what is missing.
      const inner = tight ? 0 : q > 0 ? myR : myL, outer = q > 0 ? oL : oR;
      return Math.max(0, gap - q * (inner - outer));
    };
    const roomFor = (q: number) => (q > 0 ? top - here - myL : here + myR - bot);
    const theirRoom = (q: number) => (q > 0 ? here + oR - bot : top - here - oL);
    if (!holding && !railed && need(sg) > Math.max(0, roomFor(sg)) + Math.max(0, theirRoom(sg)) + 0.2 && need(-sg) < need(sg)) sg = -sg;
    const miss = need(sg);
    if (miss <= 0 && !holding) { this.file[i] = Math.max(0, this.file[i] - dt * 0.5); return lat; }
    this.pass[i] = sg; this.passT[i] = this.time;
    const share = clamp(miss - Math.min(miss / 2, Math.max(0, theirRoom(sg))), 0, miss);
    const want = here + sg * share;
    // Never aim back toward the other stream while passing.
    let t = lat * dir;
    if (sg * (want - t) > 0) t = want;
    t = clamp(t, Math.min(bot, here), Math.max(top, here));
    if (!railed) {
      const L = this.lane[i] * dir; e.at(s, 0, k);
      this.av[i] = clamp((t * dir - L * (L > 0 ? AT.wl : AT.wr)) * dir, -4, 4);
      this.bias[i] = sg; this.biasT[i] = this.time;
    }
    return t * dir;
  }

  private chooseNext(i: number, e: Edge, node: number) {
    const g = this.city?.src.graph;
    if (!g || node < 0) { this.reverse(i); return; }
    const adj = g.nodes[node].adj, d = this.dir[i], k = d > 0 ? e.n - 2 : 0, ix = e.tx[k] * d, iz = e.tz[k] * d;
    let total = 0, pick: Edge | null = null;
    for (let q = 0; q < adj.length; q++) {
      const c = this.city!.edges[adj[q]];
      if (c === e) continue;
      if (c === undefined) { if (Math.hypot(this.x[i] - this.fx, this.z[i] - this.fz) > 60) this.fadeDir[i] = -1; continue; }
      if (!c || !c.live) continue;
      const cd = c.a === node ? 1 : -1;
      if (cd < 0 && !c.both) continue;
      // Decks whose ends stop short of the ground are not joined.
      if (Math.abs(c.y[cd > 0 ? 0 : c.n - 1] - e.y[d > 0 ? e.n - 1 : 0]) > 1) continue;
      const ck = cd > 0 ? 0 : c.n - 2;
      const dot = (c.tx[ck] * ix + c.tz[ck] * iz) * cd;
      if (this.blocked(c.x[c.n >> 1], c.y[c.n >> 1], c.z[c.n >> 1])) continue;
      const w = (0.15 + Math.max(0, dot + 0.3) ** 2) * Math.sqrt(c.density + 0.002) * (c.cross ? 0.5 : 1) * (c.covered && this.rain > 0.2 ? 6 : 1);
      total += w;
      if (this.rng.next() * total < w) pick = c;
    }
    if (!pick) { this.uncommit(i); this.reverse(i); return; }
    this.uncommit(i);
    const nd = pick.a === node ? 1 : -1;
    this.edge[i] = pick; this.dir[i] = nd; this.seg[i] = nd > 0 ? 0 : pick.n - 2; this.s[i] = nd > 0 ? 0 : pick.len; this.deck[i] = pick.deck ? 1 : 0;
    if (this.fadeDir[i] < 0 && this.fade[i] >= 1) this.fadeDir[i] = 0;
  }

  private recycle(i: number) {
    const e = this.edge[i]!, d = this.dir[i];
    let s = d > 0 ? 0.05 : e.len - 0.05;
    if (e.kind === K_WALK && this.grp[i] >= 0 && this.groups[this.grp[i]]!.social) {
      // Start far enough along for companions to fit behind, and clear of anyone already there.
      let lead = this.kids[i] > 0 ? Math.min(e.len * 0.2, 0.7 * this.kids[i]) : 0;
      for (let t = 0; t < 4; t++) { e.at(d > 0 ? lead : e.len - lead); if (!this.crowdedAt(AT.x, AT.z, 1.2)) break; lead += 1.5; }
      s = d > 0 ? 0.05 + lead : e.len - 0.05 - lead;
      this.stuck[i] = this.slow[i] = this.file[i] = this.pass[i] = this.arc[i] = 0;
    }
    e.at(s);
    const L = this.lane[i] * d, lat = e.kind === K_ESC ? AT.wl : L * (L > 0 ? AT.wl : AT.wr);
    e.at(s, lat);
    this.x[i] = this.hx[i] = AT.x; this.z[i] = this.hz[i] = AT.z; this.y[i] = AT.y; this.s[i] = s; this.seg[i] = AT.i; this.av[i] = 0;
    this.h[i] = this.goalH[i] = this.fh[i] = headingOf(AT.tx * d, AT.tz * d); this.turn[i] = 0; this.age[i] = 0; this.ty[i] = AT.y; this.way[i] = 0;
    this.slope[i] = e.kind === K_ESC ? AT.slope * d : this.grade(e, AT.i) * d;
    this.uid[i] = this.nextUid++;
    if (this.mode[i] !== M_RIDE) this.launch(i);
    this.bl[i] = 1;
    if (this.kids[i] > 0 && this.grp[i] >= 0) {
      this.party[i] = this.uid[i];
      for (const j of this.groups[this.grp[i]]!.agents) if (this.lead[j] === i && this.mode[j] === M_FOLLOW) {
        this.beside(i, this.slotN[j], this.seed[j]);
        this.x[j] = this.hx[j] = this.o.x; this.z[j] = this.hz[j] = this.o.z; this.y[j] = AT.y; this.s[j] = AT.s; this.seg[j] = AT.i;
        this.h[j] = this.goalH[j] = this.fh[j] = this.h[i]; this.ty[j] = AT.y; this.way[j] = 0; this.slope[j] = this.slope[i]; this.turn[j] = 0; this.age[j] = 0; this.sub[j] = W_GO; this.hold[j] = this.stuck[j] = this.slow[j] = this.arc[j] = 0;
        this.uid[j] = this.nextUid++; this.party[j] = this.party[i]; this.launch(j);
      }
    }
  }

  private roamThink(i: number, dt: number) {
    const dx = this.tx[i] - this.x[i], dz = this.tz[i] - this.z[i], d = Math.sqrt(dx * dx + dz * dz);
    if (this.hasWalker && d < 6 && d >= 0.6 && this.crossesWalker(i, this.tx[i], this.tz[i], 0)) { this.pickTarget(i); if (this.sub[i] === W_PAUSE) return; }
    else if (d < 0.6 || this.slow[i] > 4) {
      this.slow[i] = 0;
      if (this.rng.chance(this.grp[i] < 0 ? 0.15 : 0.55)) {
        this.sub[i] = W_PAUSE; this.timer[i] = 3 + this.rng.next() * 9; this.dvx[i] = this.dvz[i] = 0;
        const a = this.area[i]!;
        this.goalH[i] = a.heading ?? this.h[i];
        return;
      }
      this.pickTarget(i);
      if (this.sub[i] === W_PAUSE) return;
    }
    if (this.grp[i] < 0 && this.city) this.cover[i] = this.city.cell(this.x[i], this.z[i]) === COVER ? 1 : 0;
    let v = this.pace[i] * clamp(d / 1.2, 0.5, 1);
    if (this.kids[i]) {
      if (this.lag[i] > 1.2) v *= clamp(1 - (this.lag[i] - 1.2) * 0.35, 0.55, 1);
      this.lag[i] *= 0.8;
    }
    this.steer(i, this.tx[i], this.tz[i], v, dt, 3, 3);
  }

  /** Compute desired velocity toward (gx, gz) with anticipatory avoidance. (fx0, fz0) is a farther point on the same course. */
  private steer(i: number, gx: number, gz: number, v: number, dt: number, roomL: number, roomR: number, fx0 = gx, fz0 = gz) {
    const x = this.x[i], z = this.z[i];
    let fx = gx - x, fz = gz - z; const fl = Math.sqrt(fx * fx + fz * fz);
    this.rounded = false;
    if (fl < 1e-4) { this.dvx[i] = this.dvz[i] = 0; return; }
    fx /= fl; fz /= fl;
    let calm = this.strolling();
    let round = false;
    if (calm) {
      if (this.mode[i] === M_FOLLOW) {
        const W = this.walkerLocal(i);
        if ((W.x - x) ** 2 + (W.z - z) ** 2 < 64 && Math.abs(W.y - this.y[i]) < 2) {
          this.ring(i);
          const R = Math.min(1.05, Math.max(0.9, this.wayR[i] - 0.2));
          // A companion cut off on the far side of the sight line crosses it to rejoin.
          const L0 = this.lead[i];
          if (RING.l > 0 && this.ringGap(x, z, this.x[L0], this.z[L0]) < 0.5 && (this.x[L0] - x) ** 2 + (this.z[L0] - z) ** 2 > 2) { RING.bx = RING.ax; RING.bz = RING.az; RING.l = 0; }
          if (this.ringGap(x, z, x + fx * 2.5, z + fz * 2.5) < R) {
            if (!this.way[i] || this.time - this.wayT[i] > 1) {
              // Pass on the leader's side of the player.
              const L = this.lead[i]; this.ringDist(x, z);
              const side = (this.x[L] - RING.qx) * fz - (this.z[L] - RING.qz) * fx, mine = (x - RING.qx) * fz - (z - RING.qz) * fx;
              this.way[i] = mine * 2 + clamp(side, -1, 1) * 0.6 >= 0 ? 1 : -1;
            }
            this.wayT[i] = this.time;
            const keep = this.wayR[i]; this.wayR[i] = R; this.bend(i, this.way[i], fx, fz); this.wayR[i] = keep; fx = RING.fx; fz = RING.fz; round = true;
          }
        } else calm = false;
      } else {
        const r = this.detour(i, fx0, fz0);
        if (r > 0) { fx = RING.fx; fz = RING.fz; round = true; roomL = roomR = 1; }
        else if (r < 0) { if (this.turnAway(i)) { this.dvx[i] = this.dvz[i] = 0; return; } calm = false; }
      }
    } else this.way[i] = 0;
    const lx = fz, lz = -fx, ri = this.rad[i];
    const cx = Math.floor(x / HC), cz = Math.floor(z / HC);
    let push = 0, scale = 1, seen = 0;
    AV.who = 0;
    const me = this.party[i], yi = this.y[i], space = this.space(i);
    const mvx = fx * v, mvz = fz * v;
    for (let a = -1; a <= 1 && seen < 16; a++) for (let b = -1; b <= 1; b++) {
      for (let j = this.head[hkey(cx + a, cz + b)]; j >= 0; j = this.nxt[j]) {
        if (j === i || !this.mode[j] || this.party[j] === me) continue;
        const rx = this.x[j] - x, rz = this.z[j] - z, d2 = rx * rx + rz * rz;
        if (d2 > 16) continue;
        const al = rx * fx + rz * fz;
        if (al < -0.3 || (this.y[j] - yi) ** 2 > 3 || this.space(j) !== space) continue;
        seen++;
        this.avoidOne(i, rx, rz, al, Math.sqrt(d2), this.vx[j], this.vz[j], mvx, mvz, fx, fz, ri + this.rad[j] + (this.rain > 0.15 && this.grp[i] < 0 ? 0.7 : 0.22), roomL, roomR);
        push += AV.push; if (AV.scale < scale) { scale = AV.scale; AV.who = this.party[j]; }
      }
    }
    this.rounded = round;
    if (round) {
      if (scale < 0.5 || this.slow[i] > 0.5) this.ghost[i] = Math.max(this.ghost[i], 0.6);
      if (this.spd[i] < 0.3) this.slow[i] += dt * 1.5;
      scale = Math.max(scale, 0.7);
    }
    if (this.hasWalker && !calm) {
      const W = this.walkerLocal(i), rx = W.x - x, rz = W.z - z, d2 = rx * rx + rz * rz;
      const ws = Math.min(10, Math.sqrt(this.walker.vx * this.walker.vx + this.walker.vz * this.walker.vz)), reach = 6 + ws * 1.5;
      if (d2 < Math.max(64, reach * reach) && Math.abs(W.y - yi) < 2) {
        const al = rx * fx + rz * fz;
        const g = this.grp[i] >= 0 ? this.groups[this.grp[i]]!.yaw : 0, c = Math.cos(g), s = Math.sin(g);
        const wvx = this.walker.vx * c - this.walker.vz * s, wvz = this.walker.vx * s + this.walker.vz * c;
        // The faster the player comes, the wider the berth, also when overtaken from behind.
        if (d2 < reach * reach && (al > -0.3 || (ws > 1 && -(rx * wvx + rz * wvz) > 0))) {
          this.avoidOne(i, rx, rz, al, Math.sqrt(d2), wvx, wvz, mvx, mvz, fx, fz, ri + 0.75 + Math.min(0.6, ws * 0.12), roomL + 0.5, roomR + 0.5);
          push += AV.push * (1.5 + Math.min(0.8, ws * 0.15)); if (AV.scale < scale) { scale = AV.scale; AV.who = -1; }
        }
        // Steer around the stretch between the follow camera and the player.
        if (this.berth.on && space < 0 && d2 < 64) {
          push += this.berth.steer(-rx, -rz, fx, fz, roomL, roomR, this.slow[i] < 2.5);
          if (this.berth.hold) { scale = Math.min(scale, 0.15); AV.who = -1; }
        }
      }
    }
    if (this.grp[i] < 0 && !round && this.eyeOn(yi)) {
      // Walkers curve gently around the camera.
      const rx = this.eye.x - x, rz = this.eye.z - z, d2 = rx * rx + rz * rz, R = this.rain > 0.15 ? 4 : 2.8;
      if (d2 < 64) {
        const al = rx * fx + rz * fz, side = rx * lx + rz * lz;
        if (al > -0.5 && Math.abs(side) < R) {
          let sg = side > 0 ? -1 : 1;
          if (sg > 0 ? roomL < 0.3 && roomR > 0.6 : roomR < 0.3 && roomL > 0.6) sg = -sg;
          push += sg * (1 - Math.abs(side) / R) * 1.6;
        }
      }
    }
    // Relax avoidance when nearly stopped for long so jams dissolve.
    if (scale < 0.35) this.slow[i] += dt; else this.slow[i] = Math.max(0, this.slow[i] - dt * 0.5);
    if (this.ghost[i] > 0) { this.ghost[i] -= dt; if (AV.who !== -1) scale = Math.max(scale, 0.8); }
    else if (this.slow[i] > 0.7 && this.mode[i] !== M_FOLLOW && AV.who !== -1) {
      // One side gives way. The lower party id holds a moment longer; the other slips past.
      const yields = this.party[i] < AV.who && this.slow[i] < 2.2;
      if (!yields) {
        this.ghost[i] = 1.8; this.slow[i] = 0.3; scale = Math.max(scale, 0.7);
        if (this.mode[i] === M_PATH && (roomL > 0.2 || roomR > 0.2)) this.av[i] += (this.bias[i] || (roomL > roomR ? 1 : -1)) * 0.5;
      }
    }
    push = round ? clamp(push, -0.4, 0.4) : clamp(push, -1.2, 1.2);
    let sp = v * scale;
    let side: number;
    if (this.mode[i] === M_PATH) {
      let av = this.av[i];
      if (push !== 0) { if ((push > 0 && roomL > 0.05) || (push < 0 && roomR > 0.05)) av += push * dt * 1.8; }
      // Hold the new line for a moment after passing, then drift back.
      else if (this.time - this.biasT[i] > 1.2) av *= Math.max(0, 1 - dt * 0.18);
      this.av[i] = clamp(av, -4, 4);
      side = push * (this.hasWalker && (this.walker.x - x) ** 2 + (this.walker.z - z) ** 2 < 144 ? 0.45 : 0.2);
    } else {
      // Smoothed lateral bias for free steering.
      this.av[i] += (push - this.av[i]) * Math.min(1, dt * 4);
      side = this.av[i] * 0.8;
    }
    // Walk or stand: avoidance bends the course into an arc and never slides anyone sideways.
    const going = this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i] > 0.04, least = Math.min(CREEP, v);
    let bend = clamp(side, -0.9, 0.9);
    if (sp < least) {
      if (sp > least * (going ? 0.5 : 0.8)) sp = least;
      else if (Math.abs(push) > 0.3 && this.mode[i] !== M_FOLLOW && AV.who !== -1 && this.ghost[i] <= 0 && (push > 0 ? roomL : roomR) > 0.3) { sp = Math.max(least, 0.5); bend = Math.sign(push) * 1.6; }
      else sp = 0;
    }
    if (sp === 0) {
      this.dvx[i] = this.dvz[i] = 0;
      if (this.mode[i] !== M_FOLLOW) this.goalH[i] = headingOf(fx, fz);
    } else {
      const ux = fx + lx * bend, uz = fz + lz * bend, k = sp / Math.sqrt(ux * ux + uz * uz);
      this.dvx[i] = ux * k; this.dvz[i] = uz * k;
    }
    this.look[i] *= Math.max(0, 1 - dt * 3);
  }
  /** With no way past the player, head somewhere else once and for all. */
  private turnAway(i: number) {
    const m = this.mode[i];
    if (m === M_ROAM) { this.pickTarget(i, true); return true; }
    if (m === M_PATH && !this.committed[i] && !(this.grp[i] >= 0 && !this.edge[i]!.both)) { this.reverse(i); return true; }
    return false;
  }
  private space(i: number) { const g = this.grp[i]; return g >= 0 && this.groups[g]!.parented ? g : -1; }

  private avoidOne(i: number, rx: number, rz: number, al: number, d: number, ovx: number, ovz: number, mvx: number, mvz: number, fx: number, fz: number, R: number, roomL: number, roomR: number) {
    AV.push = 0; AV.scale = 1;
    const rvx = ovx - mvx, rvz = ovz - mvz, rv2 = rvx * rvx + rvz * rvz;
    let t = rv2 > 1e-4 ? -(rx * rvx + rz * rvz) / rv2 : 0;
    t = t < 0 ? 0 : t > 1.8 ? 1.8 : t;
    const qx = rx + rvx * t, qz = rz + rvz * t, q2 = qx * qx + qz * qz;
    const side = rx * fz - rz * fx; // other's offset to my left
    if (q2 < R * R * 1.3) {
      const qs = (qx * fz - qz * fx) * 0.6 + side * 0.4;
      let sg = qs > 0.08 ? -1 : 1; // pass on the left by default
      const prev = this.time - this.biasT[i] < 1.5 ? this.bias[i] : 0;
      if (prev !== 0 && Math.abs(qs) < 0.3) sg = prev;
      if (sg > 0 && roomL < 0.25 && roomR > 0.4) sg = -1; else if (sg < 0 && roomR < 0.25 && roomL > 0.4) sg = 1;
      this.bias[i] = sg; this.biasT[i] = this.time;
      AV.push = sg * (1 - t / 2.2);
    }
    // Follow / yield behind.
    const along = ovx * fx + ovz * fz, mine = mvx * fx + mvz * fz;
    if (al > 0 && Math.abs(side) < R * 0.9 && d < 2.2) {
      const gap = d - R;
      const cross = Math.abs(ovx * fz - ovz * fx);
      const lim = (Math.max(0, along) + gap * 1.1 - (cross > 0.6 ? 0.4 : 0)) / (mine || 1);
      AV.scale = clamp(lim, 0, 1);
    }
  }

  private follow(i: number, dt: number) {
    const L = this.lead[i];
    if (this.fadeDir[L] < 0) this.fadeDir[i] = -1;
    const e = this.edge[L];
    if (e !== this.edge[i]) this.seg[i] = this.seg[L];
    this.edge[i] = e; this.dir[i] = this.dir[L]; this.deck[i] = this.deck[L];
    this.cover[i] = this.cover[L];
    if (e?.cross && this.committed[L] && !this.committed[i]) this.commit(i); else if (this.committed[i] && !e?.cross) this.uncommit(i);
    const ls = this.sub[L], placed = !!e && this.grp[i] >= 0;
    if (placed) {
      this.beside(L, this.slotN[i], this.seed[i]);
      this.o.x -= this.x[L]; this.o.z -= this.z[L];
    } else {
      if (e) e.at(this.s[L], 0, this.seg[L]);
      const rail = e?.rails && this.railAt[L] === this.railAt[L] ? railNear(e, this.s[L], this.dir[L], 4) : null;
      if (rail) laneOf(rail, this.railAt[L]);
      this.formation(L, this.slotN[i], rail ? LANE.hi - LANE.lo : e && e.cross ? 3 : e ? AT.wl + AT.wr : 6);
    }
    if (e) {
      // Each companion stands on the stretch under their own feet.
      e.project(this.x[i], this.z[i], this.seg[i], 3);
      if (AT.d > 6) e.project(this.x[i], this.z[i], this.seg[L], 3);
      this.seg[i] = AT.i; this.s[i] = e.loop ? ((AT.s % e.len) + e.len) % e.len : clamp(AT.s, 0, e.len);
      this.slope[i] = this.grade(e, AT.i) * this.dir[i];
    } else this.slope[i] = this.slope[L];
    const talk = ls === W_PAUSE && this.idle[L] === CLIP.talk;
    if (!placed && talk) {
      const rx = Math.cos(this.fh[L]), rz = -Math.sin(this.fh[L]), k = this.slotN[i];
      this.o.x = rx * (0.9 + (k > 1 ? -0.45 : 0)) - Math.sin(this.fh[L]) * (k > 1 ? (k - 1.5) * 1.6 : 0);
      this.o.z = rz * (0.9 + (k > 1 ? -0.45 : 0)) - Math.cos(this.fh[L]) * (k > 1 ? (k - 1.5) * 1.6 : 0);
    }
    const around = this.together(i, L, dt);
    if (ls === W_GO && (this.spd[L] > 0.5 || around)) {
      // When held up, tuck in behind the leader to slip through the same gap.
      const lagD = Math.hypot(this.x[L] + this.o.x - this.x[i], this.z[L] + this.o.z - this.z[i]);
      const tuck = Math.max(clamp((this.hold[i] - 0.4) * 1.5, 0, 1), around ? 0 : this.file[L]);
      if (tuck > 0) {
        const back = (around ? 0.8 : 0.95) * Math.min(3, this.slotN[i]);
        this.o.x += (Math.sin(this.fh[L]) * back - this.o.x) * tuck; this.o.z += (Math.cos(this.fh[L]) * back - this.o.z) * tuck;
      }
      if (lagD > this.lag[L]) this.lag[L] = lagD;
    }
    let gx = this.x[L] + this.o.x, gz = this.z[L] + this.o.z;
    if (e?.rails && this.railAt[L] === this.railAt[L]) {
      // Stay on the leader's side of a handrail.
      const rail = railNear(e, this.s[L], this.dir[L], 4);
      if (rail) {
        laneOf(rail, this.railAt[L]);
        e.project(gx, gz, this.seg[L], 2);
        const q = AT.s, t = AT.lat, c = clamp(t, LANE.lo, LANE.hi);
        if (c !== t) {
          e.project(this.x[L], this.z[L], this.seg[L], 2);
          const back = Math.abs(c - AT.lat) < 0.6 ? 1.0 * this.slotN[i] : 0;
          e.at(back ? this.s[L] - this.dir[L] * back : q, back ? clamp(AT.lat, LANE.lo, LANE.hi) : c, this.seg[L]); gx = AT.x; gz = AT.z;
        }
      }
    }
    // A place in the party that lies off the way moves in toward the leader.
    if (!placed && !this.allowed(i, gx, gz)) { gx = this.x[L] + this.o.x * 0.5; gz = this.z[L] + this.o.z * 0.5; if (!this.allowed(i, gx, gz)) { gx = this.x[L]; gz = this.z[L]; } }
    const dx = gx - this.x[i], dz = gz - this.z[i], d = Math.sqrt(dx * dx + dz * dz);
    if (d > 10) this.fadeDir[i] = -1;
    const going = this.dvx[i] !== 0 || this.dvz[i] !== 0;
    if (ls === W_KERB || ls === W_PAUSE) {
      if (d < 0.3 || (this.sub[i] === ls && d < 0.8)) {
        this.sub[i] = ls; this.dvx[i] = this.dvz[i] = 0;
        this.goalH[i] = talk ? headingOf(this.x[L] - this.x[i], this.z[L] - this.z[i]) : this.goalH[L];
        this.idle[i] = talk ? CLIP.talk : this.idle[L] === CLIP.photo || this.idle[L] === CLIP.phone ? (ls === W_KERB ? CLIP.wait : CLIP.look) : this.idle[L];
        this.ambientLook(i, dt);
        return;
      }
      this.sub[i] = W_GO; this.ghost[i] = 0;
      const v = Math.min(this.pace[i], d * 1.4 + CREEP);
      this.dvx[i] = (dx / d) * v; this.dvz[i] = (dz / d) * v;
      return;
    }
    this.sub[i] = W_GO;
    const mix = ls !== W_DODGE && (this.dvx[L] !== 0 || this.dvz[L] !== 0);
    const lvx = ls === W_DODGE ? this.vx[L] : mix ? this.vx[L] * 0.6 + this.dvx[L] * 0.4 : this.dvx[L], lvz = ls === W_DODGE ? this.vz[L] : mix ? this.vz[L] * 0.6 + this.dvz[L] * 0.4 : this.dvz[L];
    const lsp = Math.sqrt(lvx * lvx + lvz * lvz), max = this.pace[i] * 1.35 + 0.2;
    let vx = 0, vz = 0;
    if (lsp > 0.2 && d < 2.5 && !(this.arc[L] && !around)) {
      // Keep pace along the leader's course and close any gap in a gentle arc.
      const ux = lvx / lsp, uz = lvz / lsp, al = dx * ux + dz * uz, lat = dx * uz - dz * ux;
      let fwd = Math.min(max, lsp + al * 1.4);
      // A little ahead of their place, companions amble on rather than stop.
      if (fwd < (going ? (around ? 0.1 : -1) : 0.3)) fwd = 0;
      else {
        fwd = Math.max(fwd, Math.min(CREEP, lsp));
        const lim = fwd * (0.6 + Math.max(0, d - 0.8)), side = clamp(lat * 0.9, -lim, lim);
        vx = ux * fwd + uz * side; vz = uz * fwd - ux * side;
      }
    } else if (mix && this.arc[L] && !around) {
      // Turn about together with the leader.
      const sp2 = Math.max(0.8, lsp);
      vx = (this.dvx[L] / (Math.hypot(this.dvx[L], this.dvz[L]) || 1)) * sp2; vz = (this.dvz[L] / (Math.hypot(this.dvx[L], this.dvz[L]) || 1)) * sp2;
    } else if (d > (going ? 0.25 : 0.7)) {
      const v = Math.min(max, Math.max(0.6, lsp + d));
      vx = (dx / d) * v; vz = (dz / d) * v;
    }
    let sp = Math.sqrt(vx * vx + vz * vz);
    if (sp > max) { vx *= max / sp; vz *= max / sp; sp = max; }
    // A little steering of our own against strangers.
    if (sp > 0.2) {
      this.av[i] = 0;
      const was = this.slow[i];
      if (this.arc[L] && !around && mix) { this.dvx[i] = vx; this.dvz[i] = vz; return; }
      if (this.way[i]) this.steer(i, this.x[i] + vx, this.z[i] + vz, sp, dt, 1.5, 1.5);
      else this.steer(i, this.x[i] + lvx * 0.6 + vx * 0.6, this.z[i] + lvz * 0.6 + vz * 0.6, sp, dt, 1.5, 1.5);
      if (this.slow[i] > was && d > 0.7) { this.hold[i] = Math.min(2, this.hold[i] + dt); this.holdT[i] = this.time; }
      else if (this.time - this.holdT[i] > 2.5 && !around) this.hold[i] = Math.max(0, this.hold[i] - dt * 0.5);
      if ((this.hold[i] > 1.2 && d > 1.2) || (this.slow[i] > 1 && d > 1)) this.ghost[i] = 1;
      const keep = (this.way[i] && d > 0.6) || (around && this.hold[i] > 0.7) ? 0.8 : this.hold[i] > 0.7 ? 0.7 : this.slow[i] > 0 ? (d > 0.5 ? 0.6 : 0.3) : 0.4;
      let mx = this.dvx[i] * 0.6 + vx * keep, mz = this.dvz[i] * 0.6 + vz * keep;
      if (this.rounded) { mx = this.dvx[i]; mz = this.dvz[i]; }
      const ms = Math.sqrt(mx * mx + mz * mz);
      if (ms < (going ? 0.2 : 0.3)) mx = mz = 0; else if (ms < CREEP) { mx *= CREEP / ms; mz *= CREEP / ms; }
      this.dvx[i] = mx; this.dvz[i] = mz;
      if (this.slow[i] > 2) this.slow[i] = 0;
    } else { this.dvx[i] = this.dvz[i] = 0; this.goalH[i] = lsp > 0.2 ? headingOf(lvx, lvz) : this.goalH[L]; this.ghost[i] = 0; }
  }

  private steerHead(i: number, dt: number, rate: number) {
    const d = wrap(this.goalH[i] - this.h[i]);
    if (d > -0.005 && d < 0.005) { this.turn[i] = 0; this.h[i] = this.goalH[i]; return true; }
    const want = clamp(d * 3.2, -rate, rate);
    this.turn[i] += (want - this.turn[i]) * Math.min(1, dt * 6);
    let st = this.turn[i] * dt;
    if (Math.abs(st) > Math.abs(d) && st * d > 0) st = d;
    this.h[i] = wrap(this.h[i] + st);
    return false;
  }

  private ride(i: number, dt: number) {
    const e = this.edge[i]!;
    this.s[i] += e.speed * dt * this.dir[i];
    if (!e.loop && (this.s[i] > e.len || this.s[i] < 0)) { this.recycle(i); return; }
    if (e.loop) this.s[i] = ((this.s[i] % e.len) + e.len) % e.len;
    e.at(this.s[i], 0, this.seg[i]); e.at(this.s[i], AT.wl, AT.i);
    this.seg[i] = AT.i; this.x[i] = AT.x; this.y[i] = this.ty[i] = AT.y; this.z[i] = AT.z; this.slope[i] = AT.slope;
  }

  private allowed(i: number, x: number, z: number): boolean {
    if (this.grp[i] >= 0) {
      const m = this.mode[i], a = m === M_ROAM || m === M_FOLLOW ? this.area[i] : null;
      if (a) return inArea(a, x, z);
      return !this.seats.n || (m !== M_PATH && m !== M_FOLLOW) || this.groups[this.grp[i]]!.parented || !this.seats.hit(x, this.y[i], z, -0.25);
    }
    if (this.deck[i] || !this.city) return true;
    const e = this.edge[i];
    if (e && e.cross) return true;
    const c = this.city.cell(x, z);
    return c < 0 || WALKABLE(c);
  }

  private move(i: number, dt: number) {
    const sub = this.sub[i], m = this.mode[i];
    if (sub === W_SETTLE) { if (this.steerHead(i, dt, 2.2)) { this.sub[i] = W_GO; this.turn[i] = 0; } return; }
    if ((sub === W_PAUSE || sub === W_KERB) && this.press[i] === 0 && this.dvx[i] === 0 && this.dvz[i] === 0 && this.vx[i] === 0 && this.vz[i] === 0 && this.turn[i] === 0 && this.clip[i] === this.idle[i]) return;
    if (sub !== W_DODGE) { this.walk(i, dt); return; }
    // Dodging karts and runners moves at once in any direction.
    let ax = this.dvx[i] - this.vx[i], az = this.dvz[i] - this.vz[i];
    const al = Math.sqrt(ax * ax + az * az), amax = 9 * dt;
    if (al > amax) { ax *= amax / al; az *= amax / al; }
    let vx = (this.vx[i] += ax), vz = (this.vz[i] += az);
    const sp = Math.sqrt(vx * vx + vz * vz);
    if (sp < 0.03 && this.dvx[i] === 0 && this.dvz[i] === 0) vx = vz = this.vx[i] = this.vz[i] = 0;
    const ox = this.x[i], oz = this.z[i];
    let nx = ox + vx * dt, nz = oz + vz * dt;
    if (!this.allowed(i, nx, nz)) {
      if (this.allowed(i, nx, oz) && nx !== ox) { nz = oz; this.vz[i] *= 0.5; }
      else if (this.allowed(i, ox, nz) && nz !== oz) { nx = ox; this.vx[i] *= 0.5; }
      else if (this.allowed(i, ox, oz)) { nx = ox; nz = oz; this.vx[i] *= 0.5; this.vz[i] *= 0.5; }
    }
    this.displace(i, nx, nz, dt);

    const mvx = (nx - ox) / dt, mvz = (nz - oz) / dt, ms = Math.sqrt(mvx * mvx + mvz * mvz);
    this.spd[i] += (ms - this.spd[i]) * Math.min(1, dt * 10);
    const v = this.spd[i];
    this.steerHead(i, dt, 5);
    const loco = (this.clip[i] >= 1 && this.clip[i] <= 4) || this.clip[i] === CLIP.sidestep;
    if (v > (loco ? 0.18 : 0.3)) {
      const fh = Math.abs(wrap(headingOf(mvx, mvz) - this.h[i]));
      this.setClip(i, fh > 0.9 && fh < 2.3 ? CLIP.sidestep : v > 2 ? CLIP.run : CLIP.walk);
    } else if (this.bl[i] > 0.4 || !loco) this.setClip(i, CLIP.stand);
  }

  /** Ordinary walking: the body turns toward where it is going and travels the way it faces. */
  private walk(i: number, dt: number) {
    const sub = this.sub[i], m = this.mode[i], e = this.edge[i];
    const ox = this.x[i], oz = this.z[i];
    let wx = this.dvx[i], wz = this.dvz[i];
    const clearing = this.press[i] > 0;
    if (clearing) { wx = this.gx[i]; wz = this.gz[i]; }
    let want = Math.sqrt(wx * wx + wz * wz);
    let cur = Math.sqrt(this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i]);
    const loco = (this.clip[i] >= 1 && this.clip[i] <= 4) || this.clip[i] === CLIP.sidestep;

    // Off the walkable ground after a crossing or at a spawn edge: head back to the centreline.
    let recover = false;
    if (m !== M_IDLE && e && this.grp[i] < 0 && !this.deck[i] && !e.cross && this.city && !this.allowed(i, ox, oz)) {
      e.at(Math.min(e.len - 1, Math.max(1, this.s[i] + this.dir[i] * 2)), 0, this.seg[i]);
      const ux = AT.x - ox, uz = AT.z - oz, ul = Math.sqrt(ux * ux + uz * uz) || 1;
      wx = (ux / ul) * 1.4; wz = (uz / ul) * 1.4; want = 1.4; recover = true;
      if (!this.allowed(i, AT.x, AT.z)) { this.slow[i] += dt; if (this.slow[i] > 1.5) this.fadeDir[i] = -1; }
    }

    // Corridor of decks, crossings and authored paths: (cx, cz) points back inside.
    let cx = 0, cz = 0, out = 0;
    if (e && (this.deck[i] || e.cross) && (want > 0 || cur > 0)) {
      e.project(ox, oz, this.seg[i], 1);
      const k = AT.i, lim = 0.3;
      const hiL = Math.max(e.wl[k], e.wl[k + 1]) + lim, hiR = Math.max(e.wr[k], e.wr[k + 1]) + lim;
      const ex = AT.lat > hiL ? AT.lat - hiL : AT.lat < -hiR ? AT.lat + hiR : 0;
      if (ex !== 0 && AT.d < 3 && (e.loop || (AT.s > 0 && AT.s < e.len)) && !(this.grp[i] >= 0 && this.stuck[i] > 0.8)) {
        const sg = ex > 0 ? -1 : 1;
        cx = e.tz[k] * sg; cz = -e.tx[k] * sg; out = Math.abs(ex);
        if (want > 0) {
          const inward = (wx * cx + wz * cz) / want, need = Math.min(0.8, 0.25 + out * 1.5);
          if (inward < need) {
            let tx = wx / want - cx * inward, tz = wz / want - cz * inward, tl = Math.sqrt(tx * tx + tz * tz);
            if (tl < 0.2) { tx = e.tx[k] * this.dir[i]; tz = e.tz[k] * this.dir[i]; tl = 1; }
            const f = Math.sqrt(1 - need * need) / tl;
            wx = (tx * f + cx * need) * want; wz = (tz * f + cz * need) * want;
          }
        }
      }
    }

    // Keep to open ground: bend the course along an edge that lies across it.
    if (want > 0.02 && !recover && !this.allowed(i, ox + (wx / want) * 0.3, oz + (wz / want) * 0.3) && this.allowed(i, ox, oz)) {
      const g = headingOf(wx, wz), first = this.edgeSide[i] || (wrap(this.h[i] - g) >= 0 ? 1 : -1);
      let walled = true;
      for (let k = 0; k < 14 && walled; k++) {
        const sg = k < 7 ? first : -first, a = g + ((k % 7) + 1) * 0.25 * sg, ux = -Math.sin(a), uz = -Math.cos(a);
        if (this.allowed(i, ox + ux * 0.3, oz + uz * 0.3) && this.allowed(i, ox + ux * 0.1, oz + uz * 0.1)) { wx = ux * want; wz = uz * want; walled = false; this.edgeSide[i] = sg; }
      }
      if (walled) {
        this.slow[i] += dt * 2;
        if (m === M_ROAM && this.slow[i] > 1) { this.slow[i] = 0; this.pickTarget(i); }
        if (m === M_PATH && this.grp[i] < 0) { this.jam[i] += dt; this.slow[i] = 0; } else if (m === M_PATH && this.slow[i] > 5) { this.slow[i] = 0; this.reverse(i); }
        want = 0;
      }
    } else if (this.edgeSide[i] && want > 0.02 && this.allowed(i, ox + wx / want, oz + wz / want)) this.edgeSide[i] = 0;
    if (this.rest[i] > 0) this.rest[i] -= dt;

    let goal = 0, stray = 0, wait = false;
    const near = this.hasWalker && (this.way[i] !== 0 || (this.walker.x - ox) ** 2 + (this.walker.z - oz) ** 2 < 64);
    const fading = !near && this.bl[i] < 1 && this.prev[i] !== this.clip[i] && (this.prev[i] >= 1 && this.prev[i] <= 4) !== (this.clip[i] >= 1 && this.clip[i] <= 4);
    if (want > 0.02) {
      const g = headingOf(wx, wz), err = wrap(g - this.goalH[i]);
      let off = wrap(g - this.h[i]), a = Math.abs(off);
      // About-turns are walked round a short arc where there is room.
      if (this.arc[i] && (a < 0.45 || near || clearing)) {
        this.arc[i] = 0;
        // Carry on from where the turn came out.
        if (m === M_PATH && e && a < 0.45) { e.project(ox, oz, this.seg[i], 2); const here = AT.lat; e.at(AT.s, 0, AT.i); const L = this.lane[i] * this.dir[i]; this.av[i] = clamp((here - L * (L > 0 ? AT.wl : AT.wr)) * this.dir[i], -4, 4); }
      }
      else if (!this.arc[i] && a > 1.7 && !near && !clearing && !recover && this.rest[i] <= 0 && (loco ? cur > 0.3 : this.bl[i] > 0.7)) this.arc[i] = this.arcSide(i, off);
      if (this.arc[i]) {
        const sg = this.arc[i];
        this.goalH[i] = a > 1.2 || off * sg < 0 ? wrap(this.h[i] + sg * 1.2) : g;
        this.turnTo(i, dt, 2.5);
        goal = Math.min(want, 0.85);
        stray = clamp(wrap(g - this.h[i]), -0.15, 0.15);
      } else if (!loco && ((this.rest[i] > 0 && !near) || (wait = this.stuck[i] > 0.1 && a < 1.2 && !clearing && (m === M_PATH || m === M_ROAM) && this.headroom(g, this.gather(i, 0.9), dt, this.give(i)) < 0.3))) {
        // Blocked: stand still until there is a way on.
        this.turn[i] *= Math.max(0, 1 - dt * 8);
      } else {
        // Small corrections are taken up slowly; real turns stay prompt.
        this.goalH[i] = cur > 0.4 && err > -0.5 && err < 0.5 ? wrap(this.goalH[i] + err * Math.min(1, dt * 3)) : g;
        // Hold the facing steadier while one pose fades into another.
        this.turnTo(i, dt, fading ? 0.6 : this.pace[i] > 2 ? 3.2 : near ? 2.8 : loco ? 2.6 : 2.4);
        off = wrap(g - this.h[i]); a = Math.abs(off);
        // Ease off in a turn and pivot on the spot for a sharp one. Set off only once facing the way.
        goal = want * (a < 0.5 ? 1 : clamp((loco && !near ? 1.8 : 1.5) - a, 0, 1));
        if (!loco && !near && a > 0.6) goal = 0;
        if (goal < 0.2 && cur < 0.2) goal = 0;
        stray = clamp(off, -0.3, 0.3);
      }
    } else {
      this.arc[i] = 0;
      // Someone held up on their way keeps facing as they were.
      if (sub === W_GO && m !== M_IDLE && cur < 0.3 && !clearing && (this.stuck[i] > 0 || this.slow[i] > 0 || Math.abs(wrap(this.goalH[i] - this.h[i])) < 0.5)) this.turn[i] = Math.abs(this.turn[i]) < 0.05 ? 0 : this.turn[i] * Math.max(0, 1 - dt * 8);
      else this.steerHead(i, dt, fading ? 1 : cur > 0.3 ? 2.4 : 1.9);
    }

    // Bodies nearby.
    const solid = !recover && !(sub === W_BACK && this.grp[i] >= 0 && (this.hx[i] - ox) ** 2 + (this.hz[i] - oz) ** 2 < 2);
    const nb = solid && (goal > 0 || cur > 0 || clearing || this.press[i] < 0 || ((i + Math.floor(this.time * 30)) & 7) === 0) ? this.gather(i, 0.9) : 0;
    let deep = 0, px = 0, pz = 0;
    for (let q = 0; q < nb; q++) {
      const o = q * 8, d = NB[o + 2], pen = NB[o + 3] - d;
      if (pen > 0) { if (pen > deep) deep = pen; px -= (NB[o] / (d || 1)) * pen; pz -= (NB[o + 1] / (d || 1)) * pen; }
    }
    let dirH = this.h[i] + stray, cap = Infinity;
    const give = nb ? this.give(i) : FIRM;
    if (nb && (goal > 0 || cur > 0)) {
      const v0 = Math.max(goal, cur);
      cap = this.headroom(dirH, nb, dt, give);
      if (cap < v0) {
        // Take the nearest line inside the stride that stays clear.
        let best = cap, bh = dirH;
        for (let k = 0; k < 4; k++) {
          const a = this.h[i] + FAN[k], c = Math.min(v0, this.headroom(a, nb, dt, give)) - Math.abs(FAN[k] - stray) * 0.2;
          if (c > best + 0.05) { best = c; bh = a; }
        }
        if (bh !== dirH) { dirH = bh; cap = this.headroom(dirH, nb, dt, give); }
      }
    }
    const held = goal > 0 && cap < Math.min(goal, 0.3);
    if (held || wait) { this.stuck[i] += dt; this.slow[i] += dt; this.arc[i] = 0; } else if (this.stuck[i] > 0 && cap > 0.5) this.stuck[i] = Math.max(0, this.stuck[i] - dt * 0.5);
    if (cap < goal) goal = cap < 0.3 ? 0 : cap;

    // Feet stay planted until the walk has begun.
    if (goal > 0 && !loco) {
      if (near ? this.bl[i] > 0.3 : this.bl[i] > 0.7 && goal > 0.25) { this.setClip(i, this.stride(i, Math.max(goal, this.spd[i]))); if (near) cur = Math.max(cur, Math.min(goal, 0.25)); }
      else { goal = 0; cur = 0; }
    }
    const acc = (sub === W_KERB ? 8 : this.pace[i] > 2 ? 4.5 : goal < cur ? 3.2 : fading ? 1.8 : 3) * dt;
    let sp = cur + clamp(goal - cur, -acc, acc);
    if (goal === 0 && sp < 0.15) sp = 0;
    if (sp > cap) sp = cap;
    const vx = -Math.sin(dirH) * sp, vz = -Math.cos(dirH) * sp;

    // Someone left standing in another person's space walks a step clear of it.
    if (clearing) { this.press[i] = Math.max(0, this.press[i] - dt); if (held && this.stuck[i] > 0.3) this.press[i] = 0; }
    else if (nb || this.press[i] < 0) {
      if (this.spd[i] < 0.15 && deep > 0.05 && (m === M_PATH || m === M_ROAM || m === M_FOLLOW) && (sub === W_GO || sub === W_PAUSE) && !this.way[i]
        && !(this.hasWalker && (this.walker.x - ox) ** 2 + (this.walker.z - oz) ** 2 < 64)) {
        if ((this.press[i] -= this.press[i] < 0 ? dt : dt * 8) < -0.6) {
          const pl = Math.sqrt(px * px + pz * pz) || 1, ux = px / pl, uz = pz / pl;
          this.press[i] = 0;
          if (this.allowed(i, ox + ux * 0.5, oz + uz * 0.5)) {
            this.press[i] = 1.4; this.gx[i] = ux * 0.7; this.gz[i] = uz * 0.7; this.ghost[i] = 0; this.stuck[i] = 0;
            if (sub === W_PAUSE && m === M_ROAM) { this.sub[i] = W_GO; this.pickTarget(i); }
          }
        }
      } else this.press[i] = 0;
    }

    let nx = ox + vx * dt, nz = oz + vz * dt;
    this.vx[i] = vx; this.vz[i] = vz;
    if (this.hasWalker) {
      const W = this.walkerLocal(i), rx = nx - W.x, rz = nz - W.z, R = this.rad[i] + 0.32, d2 = rx * rx + rz * rz;
      if (d2 < R * R && d2 > 1e-6 && Math.abs(W.y - this.y[i]) < 1.5) { const d = Math.sqrt(d2), c = Math.min(R - d, 3 * dt) / d; nx += rx * c; nz += rz * c; }
      else if (d2 < 0.72 && Math.abs(W.y - this.y[i]) < 1.5 && d2 < (ox - W.x) ** 2 + (oz - W.z) ** 2 && this.strolling() && this.slow[i] < 3) {
        // Close to a standing player, stop short until turned clear.
        nx = ox; nz = oz; this.vx[i] = this.vz[i] = 0; this.slow[i] += dt;
      }
    }
    if (!recover && (nx !== ox || nz !== oz) && !this.allowed(i, nx, nz)) {
      // Follow an edge only while it runs close to the way we face.
      const hx = -Math.sin(this.h[i]), hz = -Math.cos(this.h[i]), l = sp * dt;
      let found = false;
      for (let k = 0; k < 4 && !found; k++) {
        const a = this.h[i] + FAN[k], qx = ox - Math.sin(a) * l, qz = oz - Math.cos(a) * l;
        if (this.allowed(i, qx, qz) && (!nb || this.headroom(a, nb, dt, give) >= sp)) { nx = qx; nz = qz; this.vx[i] = (nx - ox) / dt; this.vz[i] = (nz - oz) / dt; found = true; }
      }
      if (found) { /* kept inside the stride */ }
      else if (Math.abs(hx) > 0.9 && this.allowed(i, ox + Math.sign(hx) * l, oz) && !nb) { nx = ox + Math.sign(hx) * l; nz = oz; this.vx[i] = (nx - ox) / dt; this.vz[i] = 0; }
      else if (Math.abs(hz) > 0.9 && this.allowed(i, ox, oz + Math.sign(hz) * l) && !nb) { nx = ox; nz = oz + Math.sign(hz) * l; this.vx[i] = 0; this.vz[i] = (nz - oz) / dt; }
      else if (this.allowed(i, ox, oz)) {
        nx = ox; nz = oz; this.vx[i] = this.vz[i] = 0;
        this.slow[i] += dt * 2;
        if (m === M_ROAM && this.slow[i] > 1) { this.slow[i] = 0; this.pickTarget(i); }
        if (m === M_PATH && this.grp[i] < 0) { this.jam[i] += dt; this.slow[i] = 0; } else if (m === M_PATH && this.slow[i] > 5) { this.slow[i] = 0; this.reverse(i); }
      }
    }
    if (e && e.cross && !this.committed[i] && (nx !== ox || nz !== oz)) {
      const c = e.cross, lo = c.s0 - 0.6, hi = c.s1 + 0.6;
      e.project(ox, oz, this.seg[i], 1);
      const was = AT.s;
      if (was <= lo + 0.01 || was >= hi - 0.01) {
        e.project(nx, nz, AT.i, 2);
        const over = was <= lo + 0.01 ? Math.max(0, AT.s - lo) : Math.min(0, AT.s - hi);
        if (over !== 0) { nx -= e.tx[AT.i] * over; nz -= e.tz[AT.i] * over; this.vx[i] = (nx - ox) / dt; this.vz[i] = (nz - oz) / dt; }
      }
    }
    if (out > 0.5) {
      // Well outside the corridor, as after a dodge: never drift further out.
      const o = (nx - ox) * cx + (nz - oz) * cz;
      if (o < 0) { nx -= cx * o; nz -= cz * o; }
    }
    this.displace(i, nx, nz, dt);

    const mvx = (nx - ox) / dt, mvz = (nz - oz) / dt, ms = Math.sqrt(mvx * mvx + mvz * mvz);
    this.spd[i] += (ms - this.spd[i]) * Math.min(1, dt * 10);
    const v = this.spd[i], now = (this.clip[i] >= 1 && this.clip[i] <= 4) || this.clip[i] === CLIP.sidestep;
    if (ms > 0.1) {
      const c = this.stride(i, v);
      if (c !== this.clip[i] && (!now || this.bl[i] > 0.5)) this.setClip(i, c);
    } else if (now && goal > 0 && (v > 0.05 || this.ct[i] < 0.3)) return;
    else if (this.bl[i] > 0.6 || !now) {
      this.vx[i] = this.vz[i] = 0;
      if (now && !near && sub === W_GO && m !== M_IDLE) this.rest[i] = 0.7;
      this.setClip(i, sub === W_GO && m !== M_IDLE ? CLIP.stand : this.idle[i]);
    }
  }
  /** Side to walk an about-turn round, or 0 when there is no room for one. */
  private arcSide(i: number, off: number) {
    // A leader turns away from the companions on their right, and they turn the same way.
    const h = this.h[i], x = this.x[i], z = this.z[i], L = this.lead[i], kin = L >= 0 && this.arc[L] !== 0, first = kin ? this.arc[L] : this.kids[i] > 0 && Math.abs(off) > 2.4 ? 1 : off >= 0 ? 1 : -1;
    const n = this.gather(i, 2);
    for (let t = 0; t < 2; t++) {
      const sg = t ? -first : first;
      if (t && (kin || Math.abs(off) < 2.6)) break;
      // The far side of the arc lies about 0.7 m to that side.
      const ax = x - Math.sin(h) * 0.4 - Math.cos(h) * sg * 0.7, az = z - Math.cos(h) * 0.4 + Math.sin(h) * sg * 0.7;
      if (!this.open(i, ax, az) || !this.open(i, x - Math.sin(h) * 0.5, z - Math.cos(h) * 0.5)) continue;
      let free = true;
      for (let q = 0; q < n && free; q++) if (!(kin && NB[q * 8 + 6]) && (x + NB[q * 8] - ax) ** 2 + (z + NB[q * 8 + 1] - az) ** 2 < 0.6) free = false;
      if (free) return sg;
    }
    return 0;
  }
  /** Collect bodies within `reach` into NB: offset, distance, combined radii, velocity. */
  private gather(i: number, reach: number) {
    const x = this.x[i], z = this.z[i], ri = this.rad[i], spc = this.space(i), yi = this.y[i], r2 = reach * reach;
    const x0 = Math.floor((x - reach) / HC), x1 = Math.floor((x + reach) / HC), z0 = Math.floor((z - reach) / HC), z1 = Math.floor((z + reach) / HC);
    let n = 0;
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++)
      for (let j = this.head[hkey(a, b)]; j >= 0; j = this.nxt[j]) {
        if (j === i) continue;
        const rx = this.x[j] - x, rz = this.z[j] - z, d2 = rx * rx + rz * rz;
        if (d2 >= r2 || !this.mode[j] || this.mode[j] === M_RIDE) continue;
        if (Math.abs(this.y[j] - yi) > 1.5 || this.space(j) !== spc) continue;
        const o = n * 8;
        NB[o] = rx; NB[o + 1] = rz; NB[o + 2] = Math.sqrt(d2); NB[o + 3] = ri + this.rad[j]; NB[o + 4] = this.vx[j]; NB[o + 5] = this.vz[j]; NB[o + 6] = this.party[j] === this.party[i] ? 1 : 0;
        if (++n === 24) return n;
      }
    return n;
  }
  /** Held up on the way round the player, people squeeze past shoulder to shoulder. */
  private give(i: number) {
    if (this.way[i] || this.time - this.wayT[i] < 1.5) return this.ghost[i] > 0 || this.stuck[i] > 0.15 ? 0.68 : FIRM;
    // On a venue's path a walker held up for a while squeezes through.
    if (this.grp[i] >= 0 && this.stuck[i] > 0.8) return this.stuck[i] > 2 ? 0.68 : 0.8;
    return FIRM;
  }
  /** Fastest one may walk along heading `a` without closing inside another body. */
  private headroom(a: number, n: number, dt: number, give: number) {
    const ux = -Math.sin(a), uz = -Math.cos(a);
    let cap = Infinity;
    for (let q = 0; q < n; q++) {
      const o = q * 8, d = NB[o + 2];
      if (d < 1e-3) continue;
      const c = (ux * NB[o] + uz * NB[o + 1]) / d;
      if (c <= 0.02) continue;
      const gap = d - NB[o + 3] * give;
      // Ease up to the limit; never cross it.
      const lim = gap <= 0 ? 0 : Math.min(gap / (c * dt), (gap * 6 + Math.max(0, (NB[o + 4] * NB[o] + NB[o + 5] * NB[o + 1]) / d) * 0.8 + 0.1) / c);
      if (lim < cap) cap = lim;
    }
    return cap;
  }
  /** Time until the course (vx, vz) meets one of the gathered bodies. */
  private meet(vx: number, vz: number, n: number, T: number, pad: number) {
    let t = T;
    for (let q = 0; q < n; q++) {
      const o = q * 8, rx = NB[o], rz = NB[o + 1], d = NB[o + 2];
      const wx = vx - NB[o + 4], wz = vz - NB[o + 5], b = rx * wx + rz * wz;
      if (b <= 0) continue;
      const R = NB[o + 3] + (NB[o + 6] ? -0.02 : pad), c = d * d - R * R;
      if (c <= 0) { if ((rx * vx + rz * vz) > 0.1 * d * Math.sqrt(vx * vx + vz * vz)) return 0; continue; }
      const a = wx * wx + wz * wz, disc = b * b - a * c;
      if (disc <= 0) continue;
      const hit = (b - Math.sqrt(disc)) / a;
      if (hit < t) t = hit;
    }
    return t;
  }
  /** Bend the wanted course onto the nearest clear one, so nobody has to be pushed aside. */
  private clear(i: number, dt: number) {
    const was = this.swerve[i];
    this.swerve[i] = 0;
    if (this.sub[i] === W_BACK && (this.hx[i] - this.x[i]) ** 2 + (this.hz[i] - this.z[i]) ** 2 < 1) return;
    const vx = this.dvx[i], vz = this.dvz[i], v = Math.sqrt(vx * vx + vz * vz);
    if (v < 0.1) return;
    const n = this.gather(i, 2.6);
    if (!n) return;
    const give = this.give(i), T = 1.1, pad = give < FIRM ? (give - 1) * 0.6 + 0.03 : this.grp[i] < 0 ? 0.18 : 0.08, t0 = this.meet(vx, vz, n, T, pad);
    if ((t0 >= T || (this.mode[i] === M_FOLLOW && t0 > 0.6 && !this.way[i])) && was === 0) return;
    const g = headingOf(vx, vz), round = this.way[i] !== 0, wide = round ? (this.stuck[i] > 0.2 ? 4 : 3) : this.stuck[i] > 0.4 || this.ghost[i] > 0 ? 6 : 4;
    let best = t0 / T - (was !== 0 ? 0.05 : 0), pick = 0, bt = t0;
    const first = was !== 0 ? Math.sign(was) : this.time - this.biasT[i] < 1.5 && this.bias[i] ? this.bias[i] : 1;
    for (let k = 1; k <= wide * 2; k++) {
      const a = ((k + 1) >> 1) * 0.3 * (k & 1 ? first : -first);
      if (1 - Math.abs(a) * 0.35 <= best) break;
      const ux = -Math.sin(g + a), uz = -Math.cos(g + a), t = this.meet(ux * v, uz * v, n, T, pad);
      const sc = t / T - Math.abs(a) * 0.35 - Math.abs(a - was) * 0.15;
      if (sc <= best + 0.05) continue;
      const reach = Math.min(1, 0.4 + t * v);
      if (!this.open(i, this.x[i] + ux * reach, this.z[i] + uz * reach)) continue;
      best = sc; pick = a; bt = t;
    }
    let sp = v;
    if (bt < 0.5 && !round) sp = Math.min(v, Math.max(CREEP, v * (0.4 + bt * 1.2)));
    if (pick !== 0) {
      this.swerve[i] = pick;
      if (this.mode[i] === M_PATH && !round) this.av[i] = clamp(this.av[i] + pick * dt * 1.5, -4, 4);
    }
    if (bt < 0.15 && !round && this.mode[i] === M_FOLLOW) { this.hold[i] = Math.min(2, this.hold[i] + dt); this.holdT[i] = this.time; }
    this.dvx[i] = -Math.sin(g + pick) * sp; this.dvz[i] = -Math.cos(g + pick) * sp;
  }
  private open(i: number, x: number, z: number) {
    if (!this.allowed(i, x, z)) return false;
    const e = this.edge[i];
    if (e?.rails && !this.way[i]) {
      const L = this.lead[i] >= 0 ? this.lead[i] : i;
      if (this.railAt[L] === this.railAt[L]) { e.project(x, z, this.seg[i], 1); const r = railNear(e, AT.s, this.dir[i], 0); if (r) { laneOf(r, this.railAt[L]); if (AT.lat < LANE.lo - 0.15 || AT.lat > LANE.hi + 0.15) return false; } }
    }
    if (e && this.mode[i] !== M_IDLE && (this.deck[i] || e.cross)) {
      e.project(x, z, this.seg[i], 1);
      const k = AT.i;
      if (AT.lat > Math.max(e.wl[k], e.wl[k + 1]) + 0.25 || -AT.lat > Math.max(e.wr[k], e.wr[k + 1]) + 0.25) return (this.way[i] !== 0 || (this.grp[i] >= 0 && this.stuck[i] > 0.8)) && this.passable(i, x, z);
    }
    if (this.hasWalker && this.strolling()) { this.ring(i); const g = this.ringDist(x, z); if (g < 0.95 && g < this.ringDist(this.x[i], this.z[i])) return false; }
    return true;
  }
  private stride(i: number, v: number): number {
    const e = this.edge[i], c = this.clip[i], sl = this.slope[i];
    if (e && e.kind === K_STAIRS) return this.gait(e, sl);
    if (e && Math.abs(sl) > (c === CLIP.stairsUp || c === CLIP.stairsDown ? STEEP - 0.08 : STEEP)) return sl < 0 ? CLIP.stairsDown : CLIP.stairsUp;
    return ((e && e.kind === K_RUN) || this.pace[i] > 2.2 ? v > (c === CLIP.run ? 1.3 : 1.6) || this.age[i] < 0.5 : v > (c === CLIP.run ? 1.8 : 2.1) && this.mode[i] !== M_FOLLOW) ? CLIP.run : CLIP.walk;
  }
  /** Quicker, still eased turn used while walking. */
  private turnTo(i: number, dt: number, rate: number) {
    const d = wrap(this.goalH[i] - this.h[i]);
    if (d > -0.005 && d < 0.005) { this.turn[i] = 0; this.h[i] = this.goalH[i]; return; }
    const small = d > -0.4 && d < 0.4, want = clamp(d * (small ? 2.4 : 4.5), -rate, rate);
    this.turn[i] += (want - this.turn[i]) * Math.min(1, dt * (small ? 6 : 9));
    let st = this.turn[i] * dt;
    if (Math.abs(st) > Math.abs(d) && st * d > 0) st = d;
    this.h[i] = wrap(this.h[i] + st);
  }

  /** Move and account the exact distance in `travel`. */
  private displace(i: number, nx: number, nz: number, dt = 0) {
    const dx = nx - this.x[i], dz = nz - this.z[i];
    if (dx === 0 && dz === 0) return;
    const d = Math.sqrt(dx * dx + dz * dz), fwd = -Math.sin(this.h[i]) * dx - Math.cos(this.h[i]) * dz;
    this.travel[i] += fwd < -0.6 * d ? -d : d;
    this.x[i] = nx; this.z[i] = nz;
    const e = this.edge[i];
    if (e && this.mode[i] !== M_IDLE) {
      // Follow the lie of the way every frame.
      const k = this.seg[i] < e.n - 1 ? this.seg[i] : e.n - 2;
      e.at(this.s[i] + dx * e.tx[k] + dz * e.tz[k], 0, k);
      this.s[i] = clamp(this.s[i] + dx * e.tx[k] + dz * e.tz[k], e.loop ? -1e9 : -1, e.loop ? 1e9 : e.len + 1);
      this.ty[i] = AT.y;
    }
    if (this.grp[i] < 0 && this.city && (!this.deck[i] || e?.authored) && !e?.cross) this.ty[i] = this.city.footing(nx, this.ty[i], nz);
    if (this.y[i] !== this.ty[i]) this.settleY(i, d, dt || 1 / 60);
  }
  /** Carry height along a slope and ease it over a step or ledge. */
  private settleY(i: number, d: number, dt: number) {
    const err = this.ty[i] - this.y[i], a = Math.abs(err);
    const lim = Math.max(Math.min(1.2, Math.abs(this.slope[i])) * d * 1.4 + 0.004, Math.min(1.1, 0.5 + a * 2.5) * dt);
    this.y[i] = a <= lim ? this.ty[i] : this.y[i] + (err > 0 ? lim : -lim);
  }
  /** Set a newcomer straight onto the ground underfoot. */
  private plant(i: number) {
    const e = this.edge[i];
    if (this.city && (!this.deck[i] || e?.authored) && !e?.cross) this.y[i] = this.ty[i] = this.city.footing(this.x[i], this.y[i], this.z[i]);
  }

  // ---------------------------------------------------------------- karts
  setKart(k: number, x: number, y: number, z: number, vx: number, vz: number, heading: number, radius = 1) {
    const K = (this.karts[k] ??= { x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0, hl: 1, hw: 1 });
    K.x = x; K.y = y; K.z = z; K.vx = vx; K.vz = vz; K.heading = heading;
    K.hl = 1.15 * radius; K.hw = 0.85 * radius;
    this.nk = Math.max(this.nk, k + 1);
  }

  private scanT = 0;
  private guardKarts(dt: number) {
    this.scanT -= dt;
    const scan = this.scanT <= 0 && dt > 0;
    if (scan) this.scanT = 0.08;
    for (let k = 0; k < this.nk; k++) {
      const K = this.karts[k], sp = Math.sqrt(K.vx * K.vx + K.vz * K.vz);
      const bx = -Math.sin(K.heading), bz = -Math.cos(K.heading);
      const mx = sp > 1 ? K.vx / sp : bx, mz = sp > 1 ? K.vz / sp : bz;
      const horizon = Math.min(55, sp > 1 ? Math.max(sp * 2.6, 16) : 0) + K.hl + 2.2, reach = scan ? horizon + 1 : 4, r2 = reach * reach;
      for (let i = 0; i < this.hi; i++) {
        const m = this.mode[i];
        if (!m) continue;
        let x = this.x[i], z = this.z[i], y = this.y[i], G: Group | null = null;
        const g = this.grp[i];
        if (g >= 0 && this.groups[g]!.parented) { G = this.groups[g]!; const p = G.toWorld(x, y, z, this.o); x = p.x; y = p.y; z = p.z; }
        const rx = x - K.x, rz = z - K.z;
        if (rx * rx + rz * rz > r2 || y - K.y > 2.5 || K.y - y > 2.5) continue;
        const r = this.rad[i];
        if (scan && !G && m !== M_RIDE && !(g >= 0 && m === M_IDLE && isSeated(this.idle[i]))) {
          const al = rx * mx + rz * mz, lat = rx * mz - rz * mx;
          const clear = K.hw + r + (sp > 1 ? 1.2 : 0.5);
          if (al > -K.hl - 0.6 && al < horizon && Math.abs(lat) < clear + Math.max(0, al - K.hl) * 0.03) {
            if (this.sub[i] !== W_DODGE) {
              const myLat = this.vx[i] * mz - this.vz[i] * mx, L = this.lead[i];
              const ref = L >= 0 && Math.abs(lat) < 0.8 && sp < 10 ? (this.x[L] - K.x) * mz - (this.z[L] - K.z) * mx : lat;
              let sg = ref + myLat * 0.4 >= 0 ? 1 : -1;
              const out = clear + 0.7, tHit = Math.max(0.3, (al - K.hl) / Math.max(sp, 1.5));
              let dist = out - sg * lat;
              let fwd = 0;
              if (!this.clearRun(i, x, z, mz * sg * dist, -mx * sg * dist)) {
                const other = out + sg * lat;
                if (other / tHit < 3 && this.clearRun(i, x, z, -mz * sg * other, mx * sg * other)) { sg = -sg; dist = other; }
                else {
                  // Hemmed in: look for a diagonal way out, or take whichever side has more room.
                  let found = false;
                  for (let q = 0; q < 6 && !found; q++) {
                    const s2 = q & 1 ? -sg : sg, f2 = (q >> 1) === 0 ? 1.5 : (q >> 1) === 1 ? -1.5 : 3.5, d2 = out - s2 * lat;
                    if (d2 / tHit < 3.6 && this.clearRun(i, x, z, mz * s2 * d2 + mx * f2, -mx * s2 * d2 + mz * f2)) { sg = s2; dist = d2; fwd = f2; found = true; }
                  }
                  if (!found && this.room(i, x, z, -mz * sg, mx * sg) - sg * lat > this.room(i, x, z, mz * sg, -mx * sg) + sg * lat) { sg = -sg; dist = other; }
                }
              }
              this.startDodge(i, x + mz * sg * dist + mx * fwd, z - mx * sg * dist + mz * fwd, clamp((dist * 1.4) / tHit + 0.9, 1.8, 4.4));
              this.dodges++;
              if (sp > 2 && this.time - this.avoidT > 0.6) { this.avoidT = this.time; this.opts.emit?.('crowds:avoid', { pos: { x, y, z }, strength: clamp(sp / 25, 0.1, 1) }); }
            } else {
              const left = Math.hypot(this.gx[i] - x, this.gz[i] - z), gl = (this.gx[i] - K.x) * mz - (this.gz[i] - K.z) * mx;
              if (left < 0.3 || (Math.abs(gl) < clear && sp > 1) || (sp > 1 && this.spd[i] < 0.4 && dt > 0 && this.timer[i] < 1.15 && !this.clearRun(i, x, z, (this.gx[i] - x) * 0.5, (this.gz[i] - z) * 0.5))) {
                let sg = lat >= 0 ? 1 : -1, dist = clear + 0.7 - sg * lat;
                if (!this.clearRun(i, x, z, mz * sg * dist, -mx * sg * dist) && this.clearRun(i, x, z, -mz * sg * (clear + 0.7 + sg * lat), mx * sg * (clear + 0.7 + sg * lat))) { sg = -sg; dist = clear + 0.7 - sg * lat; }
                this.gx[i] = x + mz * sg * dist; this.gz[i] = z - mx * sg * dist; this.gv[i] = 3.4;
              } else if (sp > 1) this.gv[i] = Math.max(this.gv[i], Math.min(4.4, (left * 1.4) / Math.max(0.3, (al - K.hl) / sp) + 0.6));
            }
            this.timer[i] = 1.2;
            if (this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i] < 0.3) this.goalH[i] = headingOf(-rx, -rz);
          }
        }
        // Hard guarantee against the oriented footprint.
        const fa = rx * bx + rz * bz, fl = rx * bz - rz * bx;
        const ea = Math.abs(fa) - K.hl, el = Math.abs(fl) - K.hw;
        const gap = Math.hypot(Math.max(ea, 0), Math.max(el, 0)) - r;
        const safeR = r + 0.25;
        if (G || m === M_RIDE) continue;
        if (gap < 0.25 && ea < safeR && el < safeR) {
          // Step out sideways, or off the end of a parked kart when standing square in front.
          let na = fa, nl = (fl >= 0 ? 1 : -1) * (K.hw + safeR);
          if (sp < 1 && ea > el + 0.3 && Math.abs(fl) < K.hw * 0.5) { nl = fl; na = (fa >= 0 ? 1 : -1) * (K.hl + safeR); }
          const nx = K.x + bx * na + bz * nl, nz = K.z + bz * na - bx * nl;
          if (this.sub[i] !== W_DODGE) this.startDodge(i, nx + (nx - x) * 2, nz + (nz - z) * 2, 2.5);
          else if (Math.hypot(this.gx[i] - x, this.gz[i] - z) < 0.4) { const dd = Math.hypot(nx - x, nz - z) || 1; this.gx[i] = nx + ((nx - x) / dd) * 0.8; this.gz[i] = nz + ((nz - z) / dd) * 0.8; }
          this.timer[i] = 1.2;
          this.displace(i, nx, nz); this.nudges++;
          this.spd[i] = Math.max(this.spd[i], 1.5);
          if (this.clip[i] !== CLIP.sidestep && this.clip[i] !== CLIP.run) this.setClip(i, CLIP.sidestep);
        }
        const qa = (this.x[i] - K.x) * bx + (this.z[i] - K.z) * bz, ql = (this.x[i] - K.x) * bz - (this.z[i] - K.z) * bx;
        const g2 = Math.hypot(Math.max(Math.abs(qa) - K.hl, 0), Math.max(Math.abs(ql) - K.hw, 0)) - r;
        if (g2 < this.minClear) this.minClear = g2;
      }
    }
  }
  private clearRun(i: number, x: number, z: number, dx: number, dz: number) {
    return this.allowed(i, x + dx, z + dz) && this.allowed(i, x + dx * 0.5, z + dz * 0.5) && this.allowed(i, x + dx * 0.25, z + dz * 0.25) && this.allowed(i, x + dx * 0.75, z + dz * 0.75);
  }
  private room(i: number, x: number, z: number, ux: number, uz: number) { let d = 0; while (d < 4 && this.allowed(i, x + ux * (d + 0.4), z + uz * (d + 0.4))) d += 0.4; return d; }
  private startDodge(i: number, x: number, z: number, v: number) {
    this.way[i] = 0; this.press[i] = 0;
    this.sub[i] = W_DODGE; this.gx[i] = x; this.gz[i] = z; this.gv[i] = v; this.timer[i] = 1.2; this.nextT[i] = 0;
    this.dodge(i, 0);
  }
  private dodge(i: number, dt: number) {
    this.timer[i] -= dt;
    const dx = this.gx[i] - this.x[i], dz = this.gz[i] - this.z[i], d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.15) {
      const v = Math.min(this.gv[i], d * 3 + 0.4);
      this.dvx[i] = (dx / d) * v; this.dvz[i] = (dz / d) * v;
      const h = headingOf(dx, dz), off = Math.abs(wrap(h - this.h[i]));
      // Short steps are sidesteps; longer ones turn into the direction of travel.
      if (d > 1.4 || this.gv[i] > 2.4 || off < 0.9) this.goalH[i] = h;
      if (this.timer[i] < -2) { this.gx[i] = this.x[i]; this.gz[i] = this.z[i]; }
      return;
    }
    this.dvx[i] = this.dvz[i] = 0;
    if (this.timer[i] > 0) return;
    const m = this.mode[i];
    if (m === M_IDLE) { this.sub[i] = W_BACK; this.timer[i] = 10; return; }
    this.sub[i] = W_GO;
    this.timer[i] = 10;
    // Keep the destination when it still lies clear ahead.
    if (m === M_ROAM && ((this.tx[i] - this.x[i]) ** 2 + (this.tz[i] - this.z[i]) ** 2 < 4 || this.crossesWalker(i, this.tx[i], this.tz[i], 0) || !lineInArea(this.area[i]!, this.x[i], this.z[i], this.tx[i], this.tz[i]))) this.pickTarget(i);
    if (m === M_PATH) {
      const e = this.edge[i]!;
      e.project(this.x[i], this.z[i], this.seg[i], 6); this.seg[i] = AT.i;
      const lat = AT.lat, s = AT.s; e.at(s, 0, AT.i);
      const L = this.lane[i] * this.dir[i];
      this.av[i] = clamp((lat - L * (L > 0 ? AT.wl : AT.wr)) * this.dir[i], -4, 4);
    }
  }

  // ---------------------------------------------------------------- on-foot player
  /** Whether someone can step aside to (x, z) without leaving their way. */
  private stepFree(i: number, x: number, z: number) {
    if (!this.allowed(i, x, z)) return false;
    const g = this.grp[i], e = this.edge[i];
    if (g < 0) {
      if (this.blocked(x, this.y[i], z)) return false;
      if (!e || !(this.deck[i] || e.cross)) return true;
    } else if (this.seats.n && this.seats.hit(x, this.y[i], z, -0.1)) return false;
    const room = g >= 0 ? this.groups[g]!.room : null;
    if (e) {
      e.project(x, z, this.seg[i], 2);
      const k = AT.i, over = Math.max(AT.lat - e.wl[k], -AT.lat - e.wr[k]);
      // Narrow aisles allow a little more where the venue's floor is open.
      if (over < 0.3) return !room?.wall(x, this.y[i], z, 0.25);
      return !!room && over < 0.9 && room.free(x, this.y[i], z, 0.3);
    }
    if (this.area[i]) return !room?.wall(x, this.y[i], z, 0.25);
    return !!room?.free(x, this.y[i], z, 0.28);
  }
  /** Whether someone else stands, or is stepping, at (x, z). */
  private crowded(i: number, x: number, z: number) {
    for (let a = Math.floor((x - 2) / HC); a <= Math.floor((x + 2) / HC); a++) for (let b = Math.floor((z - 2) / HC); b <= Math.floor((z + 2) / HC); b++)
      for (let j = this.head[hkey(a, b)]; j >= 0; j = this.nxt[j]) {
        if (j === i || !this.mode[j] || Math.abs(this.y[j] - this.y[i]) > 1.5) continue;
        const going = this.sub[j] === W_DODGE;
        if (!going && this.spd[j] > 0.5) continue;
        const dx = (going ? this.gx[j] : this.x[j]) - x, dz = (going ? this.gz[j] : this.z[j]) - z;
        if (dx * dx + dz * dz < 0.5) return true;
      }
    return false;
  }
  private stepTo(i: number, ux: number, uz: number, want: number) {
    let d = 0;
    while (d < want - 1e-3) { const n = Math.min(want, d + 0.25); if (!this.stepFree(i, this.x[i] + ux * n, this.z[i] + uz * n)) break; d = n; }
    return d;
  }
  private kin = 0;
  private rounded = false;
  /** `rush` keeps someone from crossing a runner's line or changing their mind halfway. */
  private giveWay(i: number, ux: number, uz: number, lat: number, out: number, v: number, rush = false) {
    let sg = this.kin || (lat >= 0 ? 1 : -1);
    this.kin = 0;
    const held = rush && this.sub[i] === W_DODGE;
    if (held) sg = (this.gx[i] - this.x[i]) * ux + (this.gz[i] - this.z[i]) * uz >= 0 ? 1 : -1;
    const want = out - sg * lat;
    let d = this.stepTo(i, ux * sg, uz * sg, want);
    if (!held && d < want - 0.2 && (!rush || d + sg * lat < out * 0.55)) {
      const o = this.stepTo(i, -ux * sg, -uz * sg, out + sg * lat);
      if (o - sg * lat > d + sg * lat + (rush ? 0.5 : 0.2)) { sg = -sg; d = o; }
    }
    if (d < 0.2) return false;
    let x = this.x[i] + ux * sg * d, z = this.z[i] + uz * sg * d;
    // Don't pile onto someone already standing there.
    if (!rush && this.crowded(i, x, z)) for (let k = 0; k < 6; k++) {
      const along = (0.75 + 0.6 * (k >> 1)) * ((k + i) & 1 ? 1 : -1), qx = x - uz * along, qz = z + ux * along;
      if (this.stepFree(i, qx, qz) && !this.crowded(i, qx, qz)) { x = qx; z = qz; break; }
    }
    // Someone standing aside waits beyond the lane that walkers take around the player.
    if (!rush && this.mode[i] === M_IDLE && this.berth.on) {
      const B = this.berth, W = this.walker, al = (x - W.x) * B.ux + (z - W.z) * B.uz;
      for (let k = 0; k < 8; k++) {
        const far = k < 4 ? 2.6 : 2.1, along = [0, 1.2, -1.2, 2.4][k & 3], qx = W.x + B.ux * (al + along) + ux * sg * far, qz = W.z + B.uz * (al + along) + uz * sg * far;
        if (this.stepFree(i, qx, qz) && this.stepFree(i, (qx + this.x[i]) / 2, (qz + this.z[i]) / 2) && !this.crowded(i, qx, qz)) { x = qx; z = qz; break; }
      }
    }
    if (this.sub[i] === W_DODGE) { this.gx[i] = x; this.gz[i] = z; this.gv[i] = v; } else this.startDodge(i, x, z, v);
    this.timer[i] = 0.8;
    return true;
  }
  private guardWalker(dt: number) {
    const W = this.walker, B = this.berth;
    B.aim(W, this.dirX, this.dirZ);
    if ((B.scan -= dt) > 0) return;
    B.scan = 0.08;
    const sp = Math.sqrt(W.vx * W.vx + W.vz * W.vz), fast = sp > RUNNING && sp < 20;
    if (!fast && !B.on) return;
    const mx = fast ? W.vx / sp : 0, mz = fast ? W.vz / sp : 0, horizon = fast ? Math.min(11, sp * 1.4) : 0;
    const reach = Math.max(horizon, 6) + 2;
    for (let i = 0; i < this.hi; i++) {
      const m = this.mode[i];
      if (!m || m === M_RIDE) continue;
      const rx = this.x[i] - W.x, rz = this.z[i] - W.z;
      if (rx * rx + rz * rz > reach * reach || Math.abs(this.y[i] - W.y) > 2) continue;
      const sub = this.sub[i], g = this.grp[i];
      if (g >= 0 && this.groups[g]!.parented) continue;
      if (m === M_IDLE && (isSeated(this.idle[i]) || this.idle[i] === CLIP.work || this.idle[i] === CLIP.pray || this.idle[i] === CLIP.hold || this.idle[i] === CLIP.lean || this.place[i]?.pinned)) continue;
      if (sub === W_KERB || sub === W_LEAVE || this.edge[i]?.kind === K_STAIRS) continue;
      if (fast) {
        const al = rx * mx + rz * mz;
        if (al > -0.2 && al < horizon) {
          const t = Math.max(0.25, al / sp), lat = (rx + this.vx[i] * t * 0.7) * mz - (rz + this.vz[i] * t * 0.7) * mx, now = rx * mz - rz * mx;
          const clear = this.rad[i] + 1.1 + (sp - RUNNING) * 0.06;
          if (Math.abs(lat) < clear || (Math.abs(now) < clear && t < 0.8)) {
            if (sub === W_DODGE && Math.abs((this.gx[i] - W.x) * mz - (this.gz[i] - W.z) * mx) >= clear) { this.timer[i] = 0.8; continue; }
            const ref = Math.abs(now) > 0.15 ? now : lat >= 0 ? 0.01 : -0.01;
            // Companions step to the same side as their leader.
            const L = this.lead[i];
            this.kin = L >= 0 && this.sub[L] === W_DODGE && Math.abs(now) < 0.8 ? Math.sign((this.gx[L] - W.x) * mz - (this.gz[L] - W.z) * mx) : 0;
            if (this.giveWay(i, mz, -mx, ref, clear + 0.35, clamp(((clear + 0.35 - Math.abs(ref)) / t) * 1.3 + 0.5, 1.5, 2.8), true)) continue;
          }
        }
      }
      if (B.on) {
        const al = rx * B.ux + rz * B.uz, lat = rx * B.uz - rz * B.ux;
        if (al < -0.2 || al > B.len + 0.6 || Math.abs(lat) > 1.8) continue;
        if (sub === W_DODGE) {
          // Walkers carry on once they have stepped aside.
          if (Math.abs((this.gx[i] - W.x) * B.uz - (this.gz[i] - W.z) * B.ux) > 1 && (m === M_IDLE || sp >= 2.5 || this.nk)) this.timer[i] = Math.max(this.timer[i], 0.6);
          continue;
        }
        // Walkers on their way round carry on; only one stuck there for a while is moved aside.
        if (m !== M_IDLE && sub === W_GO && sp < 2.5) {
          if (this.spd[i] > 0.3 || Math.abs(lat) > 1.05) { if (this.spd[i] > 0.3) this.linger[i] = 0; continue; }
          if ((this.linger[i] += 0.08) < 1.5) continue;
          this.linger[i] = 0;
        }
        // Anyone lingering between the camera and the player moves out of the way.
        if (Math.abs(lat) < 1.05 && (m === M_IDLE || this.spd[i] < 0.5 || (sp < 0.5 && Math.abs(this.vx[i] * B.ux + this.vz[i] * B.uz) > 0.6 * this.spd[i]))) this.giveWay(i, B.uz, -B.ux, lat, 1.5, 1.5);
      }
    }
  }

  // ---------------------------------------------------------------- around a standing player
  /** Whether the on-foot player stands or strolls, so people walk one settled route around them. */
  private strolling() { const W = this.walker; return this.hasWalker && W.vx * W.vx + W.vz * W.vz < 6.25; }
  /** Lay out the ground kept clear around the player in agent i's frame. */
  private ring(i: number) {
    const W = this.walkerLocal(i), B = this.berth, l = B.on && this.space(i) < 0 ? B.len : 0;
    RING.ax = W.x; RING.az = W.z; RING.bx = W.x + B.ux * l; RING.bz = W.z + B.uz * l; RING.y = W.y; RING.l = l;
  }
  /** Distance from (x, z) to that ground's axis; the nearest axis point is left in RING. */
  private ringDist(x: number, z: number) {
    const ex = RING.bx - RING.ax, ez = RING.bz - RING.az, t = RING.l > 0 ? clamp(((x - RING.ax) * ex + (z - RING.az) * ez) / (RING.l * RING.l), 0, 1) : 0;
    RING.qx = RING.ax + ex * t; RING.qz = RING.az + ez * t;
    return Math.sqrt((x - RING.qx) ** 2 + (z - RING.qz) ** 2);
  }
  /** Closest approach of the walk from (x0, z0) to (x1, z1). */
  private ringGap(x0: number, z0: number, x1: number, z1: number) {
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1e-6;
    let best = Math.min(this.ringDist(x0, z0), this.ringDist(x1, z1));
    const n = RING.l > 0 ? 4 : 0;
    for (let k = 0; k <= n; k++) {
      const px = RING.ax + ((RING.bx - RING.ax) * k) / 4, pz = RING.az + ((RING.bz - RING.az) * k) / 4;
      const t = clamp(((px - x0) * dx + (pz - z0) * dz) / l2, 0, 1), d = Math.sqrt((x0 + dx * t - px) ** 2 + (z0 + dz * t - pz) ** 2);
      if (d < best) best = d;
    }
    return best;
  }
  /** Heading that skirts the cleared ground on side `sg` at radius R. */
  private skirt(x: number, z: number, sg: number, R: number) {
    this.ringDist(x, z);
    const ref = headingOf(RING.qx - x, RING.qz - z), n = RING.l > 0 ? 6 : 0;
    let best = -9;
    for (let k = 0; k <= n; k++) {
      const dx = RING.ax + ((RING.bx - RING.ax) * k) / 6 - x, dz = RING.az + ((RING.bz - RING.az) * k) / 6 - z, d = Math.sqrt(dx * dx + dz * dz) || 1e-3;
      const a = sg * wrap(headingOf(dx, dz) - ref) + (d > R ? Math.asin(R / d) : Math.PI / 2 + Math.min(0.6, ((R - d) / R) * 2));
      if (a > best) best = a;
    }
    return wrap(ref + sg * best);
  }
  private passable(i: number, x: number, z: number) {
    if (this.grp[i] >= 0 && this.edge[i]) return this.stepFree(i, x, z);
    return this.allowed(i, x, z) && (this.grp[i] >= 0 || !this.blocked(x, this.y[i], z)) && (this.grp[i] >= 0 || !this.deck[i] || !this.edge[i] || this.stepFree(i, x, z));
  }
  /** Cost of going round on side `sg`, or Infinity when there is no room. */
  private wayCost(i: number, sg: number, R: number, ux: number, uz: number) {
    const x = this.x[i], z = this.z[i];
    let lx = uz * sg, lz = -ux * sg;
    // The outermost point of the cleared ground on that side.
    const ea = RING.ax * lx + RING.az * lz, eb = RING.bx * lx + RING.bz * lz;
    let px = (ea >= eb ? RING.ax : RING.bx) + lx * R, pz = (ea >= eb ? RING.az : RING.bz) + lz * R;
    const roam = this.mode[i] === M_ROAM;
    if (!this.passable(i, px, pz) || !this.passable(i, (x + px) / 2, (z + pz) / 2) || !this.passable(i, px + ux, pz + uz)) {
      // Walking along a narrow way, the gap beside the player lies square to the sight line.
      if (!roam || RING.l <= 0) return Infinity;
      const B = this.berth, al = ux * B.ux + uz * B.uz;
      if (Math.abs(al) < 0.6) return Infinity;
      const q = (al > 0 ? 1 : -1) * sg;
      lx = B.uz * q; lz = -B.ux * q;
      px = RING.ax + lx * R; pz = RING.az + lz * R;
      if (!this.passable(i, px, pz) || !this.passable(i, (RING.ax + RING.bx) / 2 + lx * R, (RING.az + RING.bz) / 2 + lz * R)) return Infinity;
    }
    let c = Math.max(0, (px - x) * lx + (pz - z) * lz);
    // Room for one only: whoever comes the other way has it.
    const single = roam && !this.passable(i, px + lx * 0.8, pz + lz * 0.8);
    // Avoid the lane that oncoming walkers have taken.
    for (let a = Math.floor((px - 4) / HC); a <= Math.floor((px + 4) / HC); a++) for (let b = Math.floor((pz - 4) / HC); b <= Math.floor((pz + 4) / HC); b++)
      for (let j = this.head[hkey(a, b)]; j >= 0; j = this.nxt[j]) {
        if (this.lead[j] >= 0 || this.party[j] === this.party[i]) continue;
        if (!this.way[j]) {
          if (!single || this.mode[j] !== M_ROAM || this.sub[j] !== W_GO) continue;
          const rx = this.x[j] - px, rz = this.z[j] - pz, al = rx * ux + rz * uz;
          if (al > -1 && al < 3.5 && Math.abs(rx * lx + rz * lz) < 0.8 && this.vx[j] * ux + this.vz[j] * uz < -0.3) return Infinity;
          continue;
        }
        const jx = -Math.sin(this.h[j]), jz = -Math.cos(this.h[j]);
        if (jx * ux + jz * uz < -0.3 && (this.x[j] - RING.ax) * lx + (this.z[j] - RING.az) * lz > 0.2) { if (single) return Infinity; c += 0.8; }
      }
    // Rather pass in front of the player than behind the camera.
    if (RING.l > 0 && eb > ea + 0.5) c += 0.4;
    if (this.crowded(i, px, pz)) c += 1;
    return c;
  }
  /**
   * Commit to one way around a standing player and bend the course onto it.
   * Returns 0 when the way is clear, 1 when RING.fx/fz holds the course, -1 when there is no way round.
   */
  private detour(i: number, gx: number, gz: number) {
    const x = this.x[i], z = this.z[i], W = this.walkerLocal(i);
    if ((W.x - x) ** 2 + (W.z - z) ** 2 > 144 || Math.abs(W.y - this.y[i]) > 2) { this.way[i] = 0; return 0; }
    this.ring(i);
    let dx = gx - x, dz = gz - z; const dl = Math.sqrt(dx * dx + dz * dz);
    if (dl < 1e-3) return 0;
    dx /= dl; dz /= dl;
    const here = this.ringDist(x, z), R0 = this.rad[i] + 0.95;
    // Companions walk on the leader's right, so a party needs more room on that side.
    const inner = this.kids[i] > 0 ? 0.8 : 0, wide = this.kids[i] > 2 ? 0.5 : 0;
    let sg = this.way[i];
    if (!sg) {
      if (here > 7) return 0;
      const ahead = (RING.qx - x) * dx + (RING.qz - z) * dz, right = (RING.qx - x) * dz - (RING.qz - z) * dx < 0;
      if (here > R0 * 0.8) { if (ahead < 0.2 || this.ringGap(x, z, gx, gz) > R0 - 0.1 + (right ? inner + wide : 0)) return 0; }
      else if (this.ringGap(x + dx, z + dz, gx, gz) > here + 0.3) return 0;
      let best = Infinity;
      // Take the nearer side, closing into file there rather than crossing in front of the player.
      for (let q = -1; q <= 1; q += 2) {
        const wideR = R0 + (q > 0 ? inner : 0);
        let R = wideR, c = this.wayCost(i, q, R, dx, dz);
        if (c === Infinity && q > 0 && inner) { R = R0; c = this.wayCost(i, q, R, dx, dz) + 0.3; }
        if (c === Infinity) { R = this.rad[i] + 0.6; c = this.wayCost(i, q, R, dx, dz) + 1.2; }
        c += q < 0 ? 0.1 : 0;
        if (c < best) { best = c; sg = q; this.wayR[i] = R; }
      }
      if (!sg) return -1;
      this.way[i] = sg;
    } else {
      const R = this.wayR[i];
      // A route that stays blocked is given up.
      if (this.slow[i] > (this.mode[i] === M_ROAM && !this.kids[i] ? 1.5 : 2.5)) { this.slow[i] = 0; this.way[i] = 0; this.wayT[i] = this.time; return -1; }
      if (here < 0.8) this.ghost[i] = 0.6;
      if (this.ringGap(x, z, gx, gz) > R - 0.12 && (RING.qx - x) * dx + (RING.qz - z) * dz < 0.3) { this.way[i] = 0; this.wayT[i] = this.time; return 0; }
      if (this.ringGap(x + dx * 0.5, z + dz * 0.5, gx, gz) > here + 0.3 && here < R) { this.way[i] = 0; this.wayT[i] = this.time; return 0; }
    }
    this.wayT[i] = this.time;
    this.bend(i, sg, dx, dz);
    return 1;
  }
  private bend(i: number, sg: number, dx: number, dz: number) {
    const x = this.x[i], z = this.z[i], g = headingOf(dx, dz);
    let h = this.skirt(x, z, sg, this.wayR[i] || this.rad[i] + 0.95);
    // Never turn back across the cleared ground while the straight course already clears it.
    if (sg * wrap(h - g) < 0 && this.ringDist(x, z) > this.wayR[i] * 0.8) h = g;
    RING.fx = -Math.sin(h); RING.fz = -Math.cos(h);
  }
  /** Keep a companion on the leader's way round. Returns whether the party is going round the player. */
  private together(i: number, L: number, dt: number) {
    const on = this.hasWalker && (this.way[L] !== 0 || this.time - this.wayT[L] < 1.5) && this.sub[L] === W_GO;
    if (!on) {
      if (this.time - this.wayT[i] > 1) this.way[i] = 0;
      // Back alongside soon after passing.
      if (this.time - this.wayT[i] < 5 && this.hold[i] > 0) this.hold[i] = Math.max(0, this.hold[i] - dt * 1.2);
      return false;
    }
    if (this.way[L]) { this.way[i] = this.way[L]; this.wayR[i] = this.wayR[L]; }
    this.wayT[i] = this.time;
    this.ring(i);
    // On a path the way on is known, so companions come back alongside as soon as there is room.
    const path = !!this.edge[L], sx = this.x[L] + this.o.x, sz = this.z[L] + this.o.z, R = path ? 1.1 : 1.4;
    // Fall in behind unless there is room to stay abreast on the same side.
    if ((!path || this.way[L] || this.time - this.wayT[L] < 0.3) && (this.ringGap(this.x[L], this.z[L], sx, sz) < R || this.ringGap(this.x[i], this.z[i], this.x[L], this.z[L]) < 0.7 || !this.passable(i, sx, sz))) {
      this.hold[i] = Math.min(path ? 1.2 : 1.6, Math.max(this.hold[i], 0.4) + dt * 1.5); this.holdT[i] = this.time;
    } else if (path) this.hold[i] = Math.max(0, this.hold[i] - dt * 1.2);
    return true;
  }
  /** Whether a destination or the walk to it runs into the standing player. */
  private crossesWalker(i: number, x: number, z: number, pad: number) {
    if (!this.strolling()) return false;
    const W = this.walkerLocal(i);
    if ((W.x - this.x[i]) ** 2 + (W.z - this.z[i]) ** 2 > 400 || Math.abs(W.y - this.y[i]) > 2) return false;
    this.ring(i);
    return pad > 0 ? this.ringGap(this.x[i], this.z[i], x, z) < pad : this.ringDist(x, z) < 2.2;
  }

  // ---------------------------------------------------------------- crossings
  private evalCross(e: Edge) {
    const c = e.cross!;
    if (this.time - c.checked < 0.25 && c.checked >= 0) return;
    c.checked = this.time;
    const t = this.opts.clock ? this.opts.clock() : this.time;
    let open = true;
    c.shared = false;
    if (c.signal || c.ref !== undefined) {
      const v = this.city?.src.signal ? this.city.src.signal(c, t) : -1;
      if (v >= 0) { c.shared = true; open = v === 1; } else open = fallbackSignal(c, t);
    }
    if (open && this.traffic) {
      try {
        const T = this.traffic;
        if (T.approaching ? T.approaching(c.a, c.b, c.half, 2.5) : T.occupied?.(c.a, c.b, c.half)) open = false;
      } catch { /* provider failed; carry on without it */ }
    }
    c.open = open;
  }
  private commit(i: number) {
    const e = this.edge[i]!, c = e.cross!;
    this.uncommit(i); this.committed[i] = 1; this.crossOf[i] = e; c.committed++; this.crossings.add(e);
    // Turning traffic can cross a walk phase too, so every occupied crossing asks vehicles to wait.
    if (!c.release && this.traffic?.yieldTo) {
      try { c.release = this.traffic.yieldTo(c.id, c.a, c.b) ?? null; } catch { c.release = null; }
    }
  }
  crossOf: (Edge | null)[] = [];
  /** Smoothed slope shown by the renderer; side taken past oncoming walkers and when; how far a party has closed into file; turn direction of an about-turn; lane held between handrails. */
  tilt: Float32Array; pass: Int8Array; passT: Float32Array; file: Float32Array; arc: Int8Array; railAt: Float32Array;
  /** Angle the course is bent off the wanted one to clear someone, seconds before setting off again and seconds held up by contact. */
  edgeSide: Int8Array; swerve: Float32Array; rest: Float32Array; stuck: Float32Array;
  /** Height of the ground underfoot, which `y` eases toward; the party's heading; time spent overlapping (<0) or stepping clear (>0). */
  ty: Float32Array; fh: Float32Array; press: Float32Array; linger: Float32Array;
  /** Side taken around a standing player (+1 left), when it was last in use, and the clearance kept. */
  way: Int8Array; wayT: Float32Array; wayR: Float32Array;
  lag: Float32Array; jam: Float32Array; hold: Float32Array; holdT: Float32Array;
  /** Seconds left before a lingering party moves on. */
  stay: Float32Array; ghost: Float32Array;
  private uncommit(i: number) {
    if (!this.committed[i]) return;
    this.committed[i] = 0;
    const e = this.crossOf[i]; this.crossOf[i] = null;
    if (e?.cross && --e.cross.committed <= 0) { e.cross.committed = 0; this.dropYield(e); this.crossings.delete(e); }
  }
  private dropYield(e: Edge) { const c = e.cross!; if (c.release) { try { c.release(); } catch { /* ignore */ } c.release = null; } }
  private updateCrossings() { if (this.crossings.size) for (const e of this.crossings) this.evalCross(e); }

  hasUmbrella(i: number) {
    if (this.base[i] & FLAG.sheltered || this.cover[i] || isSeated(this.clip[i])) return false;
    if (this.body[i] === BODY.kit && !(this.rain > 0.15 && this.grp[i] < 0)) return false;
    const u = this.uv(i);
    if (this.rain > 0.15) {
      // Everyone out in steady rain carries one; companions walk far enough apart for theirs.
      if (this.grp[i] < 0) return this.rain > 0.3 || u < 0.6 + this.rain;
      return u < 0.2 + this.rain * 0.8 && u < 0.82;
    }
    return this.sun > 0.6 && this.hour > 10.8 && this.hour < 15.8 && this.body[i] !== BODY.child && u < (this.style[i] === S.tourist ? 0.16 : 0.1) && this.clip[i] !== CLIP.photo;
  }

  private write() {
    const B = this.buf;
    let o = 0;
    for (let i = 0; i < this.hi; i++) {
      const m = this.mode[i];
      if (!m) continue;
      let zone = 0, f = this.fade[i];
      const g = this.grp[i];
      B.x[o] = this.x[i]; B.y[o] = this.y[i]; B.z[o] = this.z[i]; B.heading[o] = this.h[i];
      if (g >= 0) {
        const G = this.groups[g]!;
        zone = G.zone;
        if (G.parented) { const p = G.toWorld(this.x[i], this.y[i], this.z[i], this.o); B.x[o] = p.x; B.y[o] = p.y; B.z[o] = p.z; B.heading[o] = wrap(this.h[i] + G.yaw); }
        const e = this.edge[i];
        if (e && e.recycle && !e.loop) {
          const w = Math.min(1.2, e.len / 4), s = this.s[i];
          f = Math.min(f, clamp(Math.min(s, e.len - s) / w, 0, 1));
        }
      }
      let fl = this.base[i];
      if (this.cover[i]) fl |= FLAG.sheltered;
      if (this.hasUmbrella(i)) fl |= FLAG.umbrella;
      if (m !== M_PATH && m !== M_ROAM) fl &= ~FLAG.phoneWalk;
      B.flags[o] = fl; B.zone[o] = zone; B.fade[o] = f;
      B.uid[o] = this.uid[i]; B.seed[o] = this.seed[i]; B.style[o] = this.style[i]; B.body[o] = this.body[i];
      B.speed[o] = m === M_RIDE || (m === M_IDLE && this.sub[i] === W_GO) ? 0 : this.spd[i];
      B.travel[o] = this.travel[i]; B.turn[o] = this.turn[i]; B.slope[o] = this.tilt[i] === this.tilt[i] && this.age[i] >= 0.1 ? this.tilt[i] : this.grp[i] < 0 && Math.abs(this.slope[i]) < 0.1 ? 0 : this.slope[i];
      B.clip[o] = this.clip[i]; B.clipTime[o] = this.ct[i]; B.prevClip[o] = this.prev[i]; B.prevTime[o] = this.pt[i]; B.blend[o] = this.bl[i];
      B.seat[o] = this.seat[i]; B.lookYaw[o] = this.look[i];
      this.out[o] = i;
      o++;
    }
    B.count = this.fans.shown ? this.fans.write(B, o, this.out, this.wdt) : o;
  }
  
  /** Debugging census. */
  census() {
    const byClip: Record<string, number> = {};
    let walk = 0, kids = 0, umb = 0, overlaps = 0, deep = 0, offPath = 0;
    for (let i = 0; i < this.buf.count; i++) {
      const c = CLIPS[this.buf.clip[i]]; byClip[c] = (byClip[c] ?? 0) + 1;
      if (this.buf.speed[i] > 0.2) walk++;
      if (this.buf.body[i] === BODY.child) kids++;
      if (this.buf.flags[i] & FLAG.umbrella) umb++;
    }
    this.rehash();
    for (let i = 0; i < this.hi; i++) {
      if (!this.mode[i]) continue;
      if (this.grp[i] < 0 && this.city && !this.allowed(i, this.x[i], this.z[i])) offPath++;
      const cx = Math.floor(this.x[i] / HC), cz = Math.floor(this.z[i] / HC);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let j = this.head[hkey(cx + a, cz + b)]; j >= 0; j = this.nxt[j]) {
        if (j <= i || Math.abs(this.y[i] - this.y[j]) > 1.5 || this.space(i) !== this.space(j)) continue;
        if (Math.floor(this.x[j] / HC) !== cx + a || Math.floor(this.z[j] / HC) !== cz + b) continue;
        const d = Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]), R = this.rad[i] + this.rad[j];
        if (d < R * 0.9) overlaps++;
        if (d < R * 0.6) deep++;
      }
    }
    return { people: this.n + this.fans.shown + this.swapped(), spectators: this.fans.shown + this.swapped(), walking: walk, children: kids, umbrellas: umb, overlaps, deepOverlaps: deep, offWalkable: offPath, crossingsHeld: this.crossings.size, dodges: this.dodges, lastResortSteps: this.nudges, minKartClearance: Number.isFinite(this.minClear) ? this.minClear : null, want: Math.round(this.want), byClip };
  }
}

const hkey = (a: number, b: number) => ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0) & (HN - 1);
const AV = { push: 0, scale: 1, who: 0 };
const ON = new Float64Array(32 * 3);
const NB = new Float64Array(24 * 8), FAN = [0.15, -0.15, 0.42, -0.42];
const RING = { ax: 0, az: 0, bx: 0, bz: 0, y: 0, l: 0, qx: 0, qz: 0, fx: 0, fz: 0 };
const OUT: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };
const poseName = (c: number) => (c === CLIP.drinkStand ? 'drink' : CLIPS[c]);
