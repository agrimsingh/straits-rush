// Lepak Cruise: errands, collectibles, track entries and the waypoint.
import type { TimedSimEvent } from '../../../events';
import type { SimApi } from '../../../sim';
import type { KartState, SimEntity } from '../../../types';
import type { Rect2 } from '../../../../core/geo';
import { allInside, clampInside, inBounds, waypointInside, type SnapRoads } from '../../edge/contain';
import { EDGE } from '../../edge/tuning';
import { headingOf, type Vec3 } from '../../kart';
import { forkRng } from '../../rng';
import { CHARACTERS } from '../../roster';
import { isObj, isTime, type ModeStore } from '../storage';
import { MODES_TUNING } from '../tuning';
import { RoamProgress } from './progress';
import { rewardsFor, type Reward } from './rewards';
import { bursting, burstStep, claimLeg, easeFor, goldFor, idleBurst, launchCap, startBurst, type Burst } from './targets';
import type { ClaimDriver, CollectibleDef, RivalDef, DistrictTotal, EntryDef, ErrandDef, ErrandKind, ErrandResult, ErrandState, FailReason, Grade, ObjectiveDef, RoamContent, Spot, StartSpot, StuntKind, Waypoint } from './types';

const R = MODES_TUNING.roam;

declare module '../../../events' {
  interface SimEventMap {
    'errand:discovered': { id: string; name: string; kind: ErrandKind; district: string };
    /** The player entered (id) or left (null) a start marker. */
    'errand:offer': { id: string | null };
    'errand:start': { id: string; name: string; kind: ErrandKind; limit: number; gold: number | null; retry: boolean };
    'errand:count': { id: string; count: number };
    'errand:progress': { id: string; progress: number; goal: number; index: number; pos: Vec3; stunt?: StuntKind };
    /** A rival claimed a zone first. */
    'errand:lost': { id: string; index: number; pos: Vec3 };
    /** The claim rival began holding a zone. */
    'errand:contest': { id: string; index: number; pos: Vec3 };
    'errand:knock': { id: string; knocks: number; penalty: number };
    'errand:end': ErrandResult;
    'roam:collected': { id: string; name: string; district: string; collected: number; total: number; pos: Vec3 };
    'roam:district': DistrictTotal;
    'roam:entry': { trackId: string | null; name: string; modes: string[] };
    'roam:waypoint': { waypoint: Waypoint | null; arrived: boolean };
    'roam:unlock': { id: string; name: string; kind: string };
  }
}

/** Map marker in the shape the UI's `freeroam` service expects. */
export interface RoamMarker {
  id: string; kind: 'track' | 'errand' | 'collectible'; name: string; x: number; z: number;
  description?: string; district?: string; travel?: boolean; arrive?: { x: number; y?: number; z: number; heading?: number };
  trackId?: string; difficulty?: number; done?: boolean | 'gold'; radius?: number; errand?: ErrandKind; ref: string;
}

export interface RoamObjective { title: string; detail: string; time?: number; progress: number; goal: number; done: number }

export interface RoamOptions {
  world: string;
  store: ModeStore;
  /** Speed scale actually applied to the kart; leave at 1 while free roam ignores speed classes. */
  scale?: number;
  countdown?: number;
  /** Ground height for spots without y. */
  ground?: (x: number, z: number) => number;
  autoStart?: boolean;
  /** Driving waypoints between two spots, for claim rivals without stored legs. */
  route?: (a: Spot, b: Spot) => Spot[] | null;
  /** Lay out a duel from a meeting point. Null keeps the stored one. */
  duel?: (base: ErrandDef, at: StartSpot) => ErrandDef | null;
  /** Entries whose track is unavailable are left out. */
  hasTrack?: (id: string) => boolean;
  /** Playable area. Content reaching outside is left out and waypoints are moved inside. */
  bounds?: Rect2 | null;
  /** Streets that moved waypoints snap to. */
  roads?: SnapRoads | null;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const finite = (s?: Spot) => isObj(s) && Number.isFinite(s.x) && Number.isFinite(s.z) && (s.y === undefined || Number.isFinite(s.y)) && (s.radius === undefined || isTime(s.radius)) && (s.height === undefined || isTime(s.height));
const line = (p: unknown, n = 2) => Array.isArray(p) && p.length >= n && p.every(finite);
const validDriver = (d: ClaimDriver | undefined) => d === undefined || (isObj(d) && finite(d.from) && isTime(d.speed) && (d.hold === undefined || isTime(d.hold)) && (d.legs === undefined || (isObj(d.legs) && Object.values(d.legs).every((l) => line(l, 0)))));

export function validErrand(e: ErrandDef): boolean {
  if (!e || typeof e.id !== 'string' || !finite(e.start) || !isTime(e.time) || !isObj(e.objective)) return false;
  if (e.route !== undefined && !line(e.route)) return false;
  if ((e.gold !== undefined && e.gold !== null && !isTime(e.gold)) || (e.par !== undefined && !isTime(e.par)) || (e.grip !== undefined && !isTime(e.grip))) return false;
  const o = e.objective;
  switch (o.type) {
    case 'reach': return finite(o.goal);
    case 'collect': return Array.isArray(o.points) && o.points.length > 0 && o.points.every(finite) && (o.count === undefined || isTime(o.count));
    case 'gates': return Array.isArray(o.gates) && o.gates.length > 0 && o.gates.every(finite);
    case 'chase': return Array.isArray(o.path) && o.path.length > 1 && o.path.every(finite) && [o.speed, o.lead, o.radius, o.burst, o.share].every((v) => v === undefined || isTime(v)) && (o.catches === undefined || (Number.isInteger(o.catches) && o.catches >= 1 && o.catches <= 20)) && (o.profile === undefined || (Array.isArray(o.profile) && o.profile.length === o.path.length && o.profile.every(isTime)));
    case 'shadow': return Array.isArray(o.path) && o.path.length > 1 && o.path.every(finite) && isTime(o.hold) && [o.speed, o.lead, o.radius].every((v) => v === undefined || isTime(v));
    case 'claim': return Array.isArray(o.zones) && o.zones.length > 0 && o.zones.every(finite) && isTime(o.hold) && [o.count, o.rival].every((v) => v === undefined || isTime(v)) && validDriver(o.driver);
    case 'stunts': return isTime(o.target) && (o.area === undefined || finite(o.area)) && (o.line === undefined || line(o.line)) && (o.window === undefined || isTime(o.window));
    default: return ((_: never) => false)(o);
  }
}

export function goldOf(e: ErrandDef): number | null {
  if (e.gold === null) return null;
  if (e.gold !== undefined) return e.gold;
  if (e.objective.type === 'stunts') return Math.round((e.objective.target * R.goldScore) / 10) * 10;
  const cap = Math.round(e.time * R.goldTime * 10) / 10;
  if (e.par !== undefined) {
    return Math.min(cap, goldFor(e.par, e.difficulty, e.grip));
  }
  if (e.objective.type === 'chase') {
    // Gold for closing the starting gap at a modest margin.
    const v = e.objective.speed ?? 28 * R.chaseSpeed;
    return Math.min(cap, Math.round(((e.objective.lead ?? R.chaseLead) / Math.max(2, (28 - v) * 0.8) + 4) * 10) / 10);
  }
  return cap;
}

export const ENTRY_MODES = ['race', 'timetrial'];

class Path {
  cum = [0];
  constructor(readonly p: Spot[]) { for (let i = 1; i < p.length; i++) this.cum.push(this.cum[i - 1] + d2(p[i - 1], p[i])); }
  get length() { return this.cum[this.cum.length - 1]; }
  at(s: number, i0 = 0): { i: number; u: number; heading: number; x: number; z: number } {
    let i = i0;
    while (i < this.p.length - 2 && this.cum[i + 1] < s) i++;
    const a = this.p[i], b = this.p[i + 1], u = Math.max(0, Math.min(1, (s - this.cum[i]) / Math.max(1e-6, this.cum[i + 1] - this.cum[i])));
    return { i, u, x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, heading: headingOf(b.x - a.x, b.z - a.z) };
  }
}

interface Mover { path: Path; s: number; i: number }
interface Driver extends Mover { ent: SimEntity; at: number; to: number; held: number; v: number }
interface Cruiser extends Mover { def: RivalDef; ent: SimEntity | null; rest: number }
interface Run { guides: { e: SimEntity; s: number }[]; guide: Path | null; driver: Driver | null; along: number; def: ErrandDef; st: ErrandState; ents: (SimEntity | null)[]; chase: { path: Path; s: number; i: number; speed: number; lead: number; burst: Burst } | null; held: number[]; rivalT: number; comboT: number; knockT: number; shown: number; lastScore: number }

export class FreeRoam {
  readonly kart: number;
  readonly errands: ErrandDef[];
  readonly collectibles: CollectibleDef[];
  readonly entries: EntryDef[];
  readonly rivals: RivalDef[];
  private cruisers: Cruiser[];
  private lastDuel = '';
  private duelBase = new Map<string, ErrandDef>();
  private rematchOf(v: RivalDef) { return v.rematch && validErrand(v.rematch) && this.fits(v.rematch) ? v.rematch : null; }
  private fits(v: unknown) { return allInside(this.o.bounds, v, EDGE.activityInset); }
  private via(a: Spot, b: Spot) { const l = this.o.route?.(a, b); return l && this.fits(l) ? l : null; }
  /** The challenge a rival currently offers. */
  duelOf(v: RivalDef): ErrandDef { const again = this.rematchOf(v); return again && this.progress.peek(v.duel.id)?.grade ? again : v.duel; }
  readonly progress: RoamProgress;
  readonly store: ModeStore;
  /** Errand whose marker the player is in. */
  offer: string | null = null;
  /** Track entry the player has stopped in. */
  entry: EntryDef | null = null;
  waypoint: Waypoint | null = null;
  waypointDistance = 0;
  /** Radians from the kart's heading to the waypoint, + left. */
  waypointBearing = 0;
  last: ErrandResult | null = null;
  /** Ids of content moved onto clear ground, or left out, when the session started. */
  placement: { repaired: string[]; dropped: string[] } = { repaired: [], dropped: [] };
  /** For measuring tools: keep running after the rival has taken too many zones. */
  holdOpen = false;
  /** Errands whose targets are estimates for want of a measured run. */
  unmeasured: string[] = [];
  /** Bumps whenever markers or totals change. */
  revision = 0;

  private names: Record<string, string>;
  private byId: Map<string, ErrandDef>;
  private run: Run | null = null;
  private world = new Map<string, SimEntity>();
  private lastAt = -Infinity;
  private cooldown = false;
  private scale: number;

  constructor(private sim: SimApi, content: RoamContent, private o: RoamOptions) {
    this.kart = (sim.karts.find((k) => k.kind === 'player' || k.ext.autoplay) ?? sim.karts[0])?.id ?? 0;
    this.errands = (content.errands ?? []).filter((e) => validErrand(e) && this.fits(e));
    this.byId = new Map(this.errands.map((e) => [e.id, e]));
    this.rivals = (Array.isArray(content.rivals) ? content.rivals : []).filter((v) => isObj(v) && typeof v.id === 'string' && line(v.patrol) && validErrand(v.duel) && this.fits([v.patrol, v.duel]) && !this.byId.has(v.duel.id) && (v.speed === undefined || isTime(v.speed)));
    for (const v of this.rivals) for (const d of [v.duel, this.rematchOf(v)]) if (d) { const own = this.byId.get(d.id) ?? d; this.byId.set(d.id, own); this.duelBase.set(d.id, own); }
    this.cruisers = this.rivals.map((def) => {
      const p = def.patrol, path = new Path(d2(p[0], p[p.length - 1]) > 1 ? [...p, p[0]] : p);
      return { def, path, s: forkRng(5, 'rival', def.id).next() * path.length, i: 0, ent: null, rest: 0 };
    });
    this.collectibles = (content.collectibles ?? []).filter((c) => finite(c) && typeof c.id === 'string' && this.fits(c));
    this.entries = (content.entries ?? []).filter((e) => finite(e) && typeof e.trackId === 'string' && inBounds(o.bounds, e, EDGE.activityInset))
      .map((e) => ((e.exit && !finite(e.exit)) || (e.aliases !== undefined && !Array.isArray(e.aliases)) ? { ...e, exit: finite(e.exit) ? e.exit : undefined, aliases: Array.isArray(e.aliases) ? e.aliases : undefined } : e))
      .filter((e) => !o.hasTrack || [e.trackId, ...(e.aliases ?? [])].some((id) => o.hasTrack!(id)));
    this.names = content.districts ?? {};
    this.store = o.store;
    this.progress = new RoamProgress(o.store, o.world);
    this.scale = isTime(o.scale) ? o.scale : 1;
    for (const e of sim.entities) if (e.data.modes) sim.destroyEntity(e);
  }

  private get k(): KartState { return this.sim.karts[this.kart]; }
  get active(): ErrandState | null { return this.run?.st ?? null; }
  get def(): ErrandDef | null { return this.run?.def ?? null; }
  get canRetry(): boolean { return !!this.run || (!!this.last && this.sim.time - this.lastAt < R.retryWindow); }
  get credits(): number { return this.progress.data.credits; }
  private bucket(e: ErrandDef) { return this.scale !== 1 && e.objective.type !== 'stunts' ? String(this.scale) : ''; }
  errand(id: string) { return this.byId.get(id); }

  private y(s: Spot): number {
    if (s.y !== undefined) return s.y;
    const g = this.o.ground?.(s.x, s.z) ?? this.k.pos.y;
    const hit = this.sim.track.groundAt({ x: s.x, y: g + 3, z: s.z }, 30);
    return hit?.y ?? g;
  }
  private pos(s: Spot): Vec3 { return { x: s.x, y: this.y(s), z: s.z }; }
  private inside(s: Spot, r: number, h = R.height): boolean {
    const p = this.k.pos;
    return d2(p, s) <= (s.radius ?? r) && (s.y === undefined || Math.abs(p.y - s.y) <= (s.height ?? h));
  }
  private spawn(type: string, s: Spot, radius: number, data: Record<string, unknown>, heading = 0): SimEntity {
    return this.sim.spawnEntity({ type, pos: this.pos(s), radius: s.radius ?? radius, heading, data: { modes: 1, ...data } });
  }
  status(id: string): ErrandDef & { found: boolean; grade: Grade | null; best: number | null } | null {
    const e = this.byId.get(id);
    if (!e) return null;
    const s = this.progress.peek(id);
    return { ...e, found: !!s?.found || !!e.revealed, grade: s?.grade ?? null, best: s ? this.progress.best(s, this.bucket(e)) : null };
  }
  private touch() { this.revision++; }

  headingFor(e: ErrandDef): number {
    if (e.start.heading !== undefined) return e.start.heading;
    const o = e.objective;
    const t = o.type === 'reach' ? o.goal : o.type === 'collect' ? o.points[0] : o.type === 'gates' ? o.gates[0] : o.type === 'chase' || o.type === 'shadow' ? o.path[1] : o.type === 'claim' ? o.zones[0] : o.type === 'stunts' && o.line ? o.line[1] : null;
    return t ? headingOf(t.x - e.start.x, t.z - e.start.z) : this.k.heading;
  }

  // ------------------------------------------------------------ control

  /** Start an errand. Defaults to the one on offer. */
  start(id: string | null = this.offer, retry = false): boolean {
    let def = id ? this.byId.get(id) : undefined;
    if (!def) return false;
    const host = this.cruisers.find((c) => c.def.duel.id === id || c.def.rematch?.id === id);
    if (host) {
      const base = this.duelBase.get(id!)!;
      if (!(retry && this.lastDuel === id)) {
        def = base;
        if (host.def.local && host.ent && this.o.duel) {
          const near = this.o.duel(base, { ...host.ent.pos, heading: host.ent.heading });
          if (near && validErrand(near) && this.fits(near)) def = { ...near, id: base.id };
        }
        this.byId.set(base.id, def);
      }
      this.lastDuel = base.id;
    }
    if (this.run) this.end('quit', 'quit');
    this.clearOffer();
    const o = def.objective, sc = o.type === 'stunts' ? 1 : this.scale;
    const limit = def.time / sc;
    const g = goldOf(def), gold = g === null ? null : g / sc;
    const goal = o.type === 'collect' ? Math.min(o.points.length, o.count ?? o.points.length) : o.type === 'gates' ? o.gates.length : o.type === 'chase' ? (o.catches ?? 1) : o.type === 'shadow' ? o.hold : o.type === 'claim' ? Math.min(o.zones.length, o.count ?? o.zones.length) : o.type === 'stunts' ? o.target : 1;
    const countdown = this.o.countdown ?? R.countdown;
    this.place(def.start, this.headingFor(def));
    const st: ErrandState = { id: def.id, name: def.name, kind: o.type, status: countdown > 0 ? 'countdown' : 'running', countdown, elapsed: 0, remaining: limit, limit, progress: 0, goal, gold, onGold: gold !== null && o.type !== 'stunts', knocks: 0, combo: 1, target: null, targetDistance: 0, taken: [] };
    const run: Run = (this.run = { guides: [], guide: null, driver: null, along: 0, def, st, ents: [], chase: null, held: [], rivalT: 0, comboT: 0, knockT: 0, shown: countdown + 1, lastScore: 0 });
    this.build(run, o);
    const s = this.progress.of(def.id);
    s.found = true; s.tries++;
    this.progress.save(); this.touch();
    this.last = null;
    this.sim.emit('errand:start', { id: def.id, name: def.name, kind: o.type, limit, gold, retry });
    this.aim(run);
    this.syncWorld();
    return true;
  }

  retry(): boolean { const id = this.run?.def.id ?? this.last?.id; return id ? this.start(id, true) : false; }
  /** Abandon the running errand where the player is. */
  quit(): boolean { if (!this.run) return false; this.end('quit', 'quit'); return true; }

  private place(s: Spot, heading: number) { this.sim.teleport(this.kart, { pos: this.pos(s), heading }); }

  private build(run: Run, o: ObjectiveDef) {
    const ref = run.def.id;
    switch (o.type) {
      case 'reach': run.ents.push(this.spawn('errandGoal', o.goal, R.goalRadius, { ref })); break;
      case 'collect': o.points.forEach((p, index) => { run.st.taken.push(false); run.ents.push(this.spawn('errandPickup', p, R.pickupRadius, { ref, index })); }); break;
      case 'gates': o.gates.forEach((p, index) => {
        const a = index ? o.gates[index - 1] : run.def.start;
        run.st.taken.push(false);
        run.ents.push(this.spawn('errandGate', p, R.gateRadius, { ref, index, next: index === 0, last: index === o.gates.length - 1 }, headingOf(p.x - a.x, p.z - a.z)));
      }); break;
      case 'chase': case 'shadow': {
        const path = new Path(o.path), sh = o.type === 'shadow';
        const lead = Math.min(o.lead ?? (sh ? R.shadowLead : R.chaseLead), path.length * 0.5);
        run.chase = { path, s: lead, i: 0, speed: (o.speed ?? (sh ? R.shadowSpeed : 28 * R.chaseSpeed)) * this.scale, lead, burst: idleBurst() };
        const q = path.at(run.chase.s);
        run.chase.i = q.i;
        run.ents.push(this.spawn('errandTarget', { x: q.x, z: q.z, y: this.chaseY(path, q.i, q.u, q.x, q.z) }, o.radius ?? (sh ? R.shadowRadius : R.chaseRadius), { ref, ...this.cast(ref, o), speed: 0, minimap: true, ...(sh ? { shadow: true, inside: false } : {}) }, q.heading));
        break;
      }
      case 'claim':
        o.zones.forEach((p, index) => { run.st.taken.push(false); run.held.push(0); run.ents.push(this.spawn('errandZone', p, R.claimRadius, { ref, index, fill: 0 })); });
        if (o.driver) {
          const ent = this.spawn('errandTarget', { ...o.driver.from, radius: 3 }, 3, { ref, ...this.cast(ref, o.driver), speed: 0, minimap: true, rival: true, role: 'claimRival', zone: -1, claiming: 0, claimed: 0 });
          run.ents.push(ent);
          run.driver = { ent, at: -1, to: -1, held: 0, v: 0, path: new Path([o.driver.from, o.driver.from]), s: 0, i: 0 };
          this.seek(run, o.driver, o.zones);
          ent.heading = run.driver.path.at(0).heading;
          run.st.rival = { zone: run.driver.to, fill: 0, claimed: 0, pos: ent.pos };
        }
        break;
      case 'stunts': {
        if (o.area) run.ents.push(this.spawn('errandArea', o.area, 100, { ref }));
        if (o.line) {
          // Guide gates show the suggested line; passing them is optional.
          const g = (run.guide = new Path(o.line)), rail = run.def.theme === 'rail';
          const marks: number[] = [];
          if (rail) { marks.push(Math.max(10, g.cum[1] ?? 30)); if (g.cum[2] !== undefined) marks.push(g.cum[2]); }
          else for (let s = 60; s < g.length - 10; s += R.guideGap) marks.push(s);
          marks.forEach((s, index) => {
            const q = g.at(s);
            const e = this.spawn('errandGate', { x: q.x, z: q.z, y: this.chaseY(g, q.i, q.u, q.x, q.z), radius: rail ? 4 : 9 }, 9, { ref, index, next: index === 0, last: index === marks.length - 1, guide: true }, q.heading);
            run.ents.push(e); run.guides.push({ e, s });
          });
        }
        break;
      }
      default: ((_: never) => undefined)(o);
    }
  }

  private cast(ref: string, o: { racerId?: string; kartId?: string }) {
    const c = forkRng(7, 'chase', ref).pick(CHARACTERS.filter((x) => x.id !== this.k.racerId));
    return { racerId: o.racerId ?? c.id, kartId: o.kartId ?? c.favoredKarts[0] };
  }

  private leg(d: ClaimDriver, zones: Spot[], from: number, to: number): Spot[] {
    const pts = claimLeg(d, zones, from, to);
    if (pts.length > 2 || d.legs || !this.o.route) return pts;
    const via = this.via(pts[0], pts[1]);
    return via?.length ? [pts[0], ...via, pts[1]] : pts;
  }

  /** Send the claim rival to the free zone it reaches soonest, shying away from the player's. */
  private seek(run: Run, d: ClaimDriver, zones: Spot[]) {
    const v = run.driver!, p = this.k.pos;
    let best: Path | null = null, cost = Infinity, to = -1;
    zones.forEach((z, i) => {
      if (run.st.taken[i] || (d.backward && v.at >= 0 && i >= v.at)) return;
      const path = new Path(this.leg(d, zones, v.at, i));
      const c = d.backward ? -i : path.length + (run.held[i] > 0 ? 400 : 0) + Math.max(0, 80 - d2(p, z)) * 2;
      if (c < cost) { cost = c; best = path; to = i; }
    });
    v.to = to; v.held = 0; v.s = 0; v.i = 0;
    v.path = best ?? new Path([{ ...v.ent.pos }, { ...v.ent.pos }]);
    v.ent.data.zone = to; v.ent.data.claiming = 0; v.ent.data.burst = false;
    if (run.st.rival) { run.st.rival.zone = to; run.st.rival.fill = 0; }
  }

  private move(m: Mover, e: SimEntity, v: number, dt: number) {
    m.s += v * dt;
    const q = m.path.at(m.s, m.i);
    m.i = q.i;
    e.pos.y = this.chaseY(m.path, q.i, q.u, q.x, q.z, e.pos.y);
    e.pos.x = q.x; e.pos.z = q.z;
    if (m.path.length > 0.5) e.heading = q.heading;
    e.vel.x = -Math.sin(e.heading) * v; e.vel.z = -Math.cos(e.heading) * v; e.data.speed = v;
  }

  /** Returns the zone the rival just claimed, or -1. */
  private stepDriver(run: Run, d: ClaimDriver, zones: Spot[], hold: number, dt: number): number {
    const v = run.driver!;
    if (v.to < 0) return -1;
    if (run.st.taken[v.to]) {
      // Turn off from here toward another zone.
      const was = v.to;
      this.seek(run, d, zones);
      if (v.to >= 0) {
        const here = { ...v.ent.pos }, rest = this.via(here, zones[v.to]);
        const via = rest?.length ? rest : [...v.path.p.slice(v.i + 1), ...this.leg(d, zones, was, v.to).slice(1, -1)];
        v.path = new Path([here, ...via, zones[v.to]]);
      }
      return -1;
    }
    const z = zones[v.to], left = v.path.length - v.s - (z.radius ?? R.claimRadius) * 0.4;
    if (left > 0) {
      const top = Math.min(d.speed * this.scale, Math.sqrt(2 * 8 * left) + 3);
      v.v = Math.min(top, v.v + 10 * dt);
      this.move(v, v.ent, v.v, dt);
      return -1;
    }
    v.v = 0; this.move(v, v.ent, 0, dt);
    if (v.held === 0) this.sim.emit('errand:contest', { id: run.st.id, index: v.to, pos: this.pos(z) });
    v.held += dt;
    const need = (d.hold ?? hold) / this.scale, e = run.ents[v.to];
    if (e) e.data.rival = Math.min(1, v.held / need);
    v.ent.data.claiming = Math.min(1, v.held / need);
    v.ent.data.burst = true;
    if (e) e.data.contested = true;
    if (run.st.rival) run.st.rival.fill = v.ent.data.claiming;
    if (v.held < need) return -1;
    v.at = v.to; v.ent.data.claiming = 0;
    v.ent.data.claimed++;
    if (run.st.rival) run.st.rival.claimed++;
    return v.at;
  }

  private chaseY(path: Path, i: number, u: number, x: number, z: number, near?: number): number {
    const a = path.p[i], b = path.p[i + 1];
    if (a.y !== undefined && b.y !== undefined) return a.y + (b.y - a.y) * u;
    const g = near ?? this.o.ground?.(x, z) ?? this.k.pos.y;
    return this.sim.track.groundAt({ x, y: g + 1, z }, 4)?.y ?? g;
  }

  // ------------------------------------------------------------ stepping

  /** Hold the kart during the countdown. */
  pre(): void { if (this.run?.st.status === 'countdown') this.k.mods.canDrive = false; }

  event(e: TimedSimEvent): void {
    const run = this.run;
    if (!run || run.st.status !== 'running' || (e as { kart?: number }).kart !== this.kart) return;
    switch (e.type) {
      case 'wallHit': if (e.impact >= R.knockImpact) this.knock(run); break;
      case 'hit': if (!e.blocked) this.knock(run); break;
      case 'fall': this.knock(run); break;
      case 'trick': this.stunt(run, 'trick', R.score.trick, true); break;
      case 'driftEnd': if (e.level > 0) this.stunt(run, 'drift', R.score.driftLevel[e.level - 1], true); break;
    }
  }

  private knock(run: Run) {
    if (run.knockT > 0) return;
    run.knockT = 1;
    const o = run.def.objective, st = run.st;
    st.knocks++; st.combo = 1; run.comboT = 0;
    const penalty = o.type === 'reach' ? (o.knockPenalty ?? 0) : 0;
    st.remaining -= penalty; st.elapsed += penalty;
    this.sim.emit('errand:knock', { id: st.id, knocks: st.knocks, penalty });
    if (o.type === 'reach' && o.maxKnocks !== undefined && st.knocks > o.maxKnocks) this.end('failed', 'knocks');
  }

  private stunt(run: Run, kind: StuntKind, pts: number, burst = false) {
    const o = run.def.objective, st = run.st, S = R.score;
    if (o.type !== 'stunts' || (o.kinds && !o.kinds.includes(kind)) || (o.area && !this.inside(o.area, 100, 200))) return;
    if (burst && run.comboT > 0) st.combo = Math.min(S.comboMax, st.combo + S.comboStep);
    run.comboT = o.window ?? S.comboWindow;
    st.progress += pts * (o.weights?.[kind] ?? 1) * st.combo;
    if (burst || st.progress - run.lastScore >= 250) {
      run.lastScore = st.progress;
      this.sim.emit('errand:progress', { id: st.id, progress: Math.floor(st.progress), goal: st.goal, index: -1, pos: { ...this.k.pos }, stunt: kind });
    }
  }

  step(dt: number): void {
    if (!this.k) return;
    if (this.run) this.stepRun(this.run, dt);
    if (this.cruisers.length) this.cruise(dt);
    if (this.sim.tick % 6 === 0) this.scan();
    if (this.sim.tick % 30 === 0) this.syncWorld();
    if (this.waypoint) {
      const p = this.k.pos, w = this.waypoint;
      this.waypointDistance = d2(p, w);
      const b = headingOf(w.x - p.x, w.z - p.z) - this.k.heading;
      this.waypointBearing = Math.atan2(Math.sin(b), Math.cos(b));
      if (this.waypointDistance < R.waypointRadius) { const done = w; this.waypoint = null; this.sim.emit('roam:waypoint', { waypoint: done, arrived: true }); }
    }
  }

  private take(run: Run, index: number, s: Spot) {
    const st = run.st;
    st.taken[index] = true; st.progress++;
    const e = run.ents[index];
    if (e) { this.sim.destroyEntity(e); run.ents[index] = null; }
    this.sim.emit('errand:progress', { id: st.id, progress: st.progress, goal: st.goal, index, pos: this.pos(s) });
  }

  private aim(run: Run) {
    const o = run.def.objective, st = run.st, p = this.k.pos;
    let t: Spot | null = null;
    if (o.type === 'reach') t = o.goal;
    else if (o.type === 'gates') t = o.gates[st.progress] ?? null;
    else if (o.type === 'stunts') {
      t = o.area ?? null;
      if (o.line) {
        const L = o.line;
        for (let j = run.along; j < Math.min(L.length, run.along + 6); j++) if (d2(p, L[j]) < d2(p, L[run.along])) run.along = j;
        let j = run.along, ahead = 0;
        while (j < L.length - 1 && ahead < 40) { ahead += d2(L[j], L[j + 1]); j++; }
        t = L[j];
        if (run.guides.length) {
          // Advance past every guide the player has reached or driven beyond.
          const g = run.guide!, passed = run.along > 0 ? g.cum[run.along] : 0;
          while (run.guides.length && (d2(p, run.guides[0].e.pos) < 22 || passed > run.guides[0].s + 10 || (run.guides[1] && d2(p, run.guides[1].e.pos) < 22))) {
            const { e } = run.guides.shift()!;
            this.sim.destroyEntity(e); run.ents[run.ents.indexOf(e)] = null;
            if (run.guides[0]) run.guides[0].e.data.next = true;
          }
          if (run.guides[0]) t = run.guides[0].e.pos;
        }
      }
    }
    else if (o.type === 'chase') t = run.ents[0]?.pos ?? null;
    else if (o.type === 'shadow') t = st.progress >= st.goal ? o.path[o.path.length - 1] : (run.ents[0]?.pos ?? null);
    else {
      const pts = o.type === 'claim' ? o.zones : o.points;
      for (let i = 0; i < pts.length; i++) if (!st.taken[i] && (!t || d2(p, pts[i]) < d2(p, t))) t = pts[i];
    }
    st.target = t ? { x: t.x, y: t.y ?? p.y, z: t.z } : null;
    st.targetDistance = t ? d2(p, t) : 0;
  }

  private stepRun(run: Run, dt: number) {
    const st = run.st, o = run.def.objective, k = this.k;
    if (st.status === 'countdown') {
      const n = Math.ceil(st.countdown - 1e-9);
      if (n < run.shown) { run.shown = n; this.sim.emit('errand:count', { id: st.id, count: n }); }
      st.countdown -= dt;
      if (st.countdown <= 1e-9) { st.countdown = 0; st.status = 'running'; this.sim.emit('errand:count', { id: st.id, count: 0 }); }
      return;
    }
    st.elapsed += dt; st.remaining -= dt;
    run.knockT -= dt;
    run.comboT -= dt;
    if (run.comboT <= 0) st.combo = 1;
    let won = false;
    switch (o.type) {
      case 'reach':
        if (this.inside(o.goal, R.goalRadius)) { st.progress = 1; won = true; }
        break;
      case 'collect':
        for (let i = 0; i < o.points.length; i++) if (!st.taken[i] && this.inside(o.points[i], R.pickupRadius)) this.take(run, i, o.points[i]);
        won = st.progress >= st.goal;
        break;
      case 'gates': {
        const i = st.progress;
        if (this.inside(o.gates[i], R.gateRadius) && (!o.requireDrift || k.drift.active || i === o.gates.length - 1)) {
          this.take(run, i, o.gates[i]);
          if (o.extend && st.progress < st.goal) { st.remaining += o.extend; st.limit += o.extend; }
          const n = run.ents[i + 1];
          if (n) n.data.next = true;
        }
        won = st.progress >= st.goal;
        break;
      }
      case 'chase': {
        const c = run.chase!, e = run.ents[0]!;
        const gap = d2(k.pos, e.pos);
        if (!bursting(c.burst) && this.inside({ ...e.pos, radius: o.radius ?? R.chaseRadius }, R.chaseRadius)) {
          st.progress++;
          if (st.progress >= st.goal) { won = true; break; }
          startBurst(c.burst, o.burst ?? R.burst);
          e.data.catches = st.progress;
          this.sim.emit('errand:progress', { id: st.id, progress: st.progress, goal: st.goal, index: st.progress - 1, pos: { ...e.pos } });
        }
        let v = c.speed, ease = easeFor(gap, undefined);
        if (o.profile) {
          const cum = c.path.cum, a = c.i;
          const u = clamp((c.s - cum[a]) / Math.max(1e-6, cum[a + 1] - cum[a]), 0, 1);
          v = Math.min((o.profile[a] + (o.profile[a + 1] - o.profile[a]) * u) * this.scale, launchCap(st.elapsed) * this.scale);
          ease = easeFor(gap, c.lead);
        }
        v *= ease;
        v += burstStep(c.burst, v, dt, this.scale, o.share);
        if (st.goal > 1) e.data.burst = bursting(c.burst);
        if (!this.advance(run, v, dt)) return;
        break;
      }
      case 'shadow': {
        const c = run.chase!, e = run.ents[0]!, end = o.path[o.path.length - 1];
        const near = st.progress < st.goal && this.inside({ ...e.pos, radius: o.radius ?? R.shadowRadius }, R.shadowRadius);
        e.data.inside = near;
        if (near) {
          const was = Math.floor(st.progress);
          st.progress = Math.min(st.goal, st.progress + dt);
          if (Math.floor(st.progress) > was || st.progress >= st.goal) this.sim.emit('errand:progress', { id: st.id, progress: Math.floor(st.progress), goal: st.goal, index: -1, pos: { ...e.pos } });
          if (st.progress >= st.goal) { e.data.inside = false; e.data.done = true; run.ents.push(this.spawn('errandGoal', end, R.goalRadius, { ref: st.id })); }
        }
        if (st.progress >= st.goal && this.inside(end, R.goalRadius)) { won = true; break; }
        if (!this.advance(run, Math.min(c.speed, launchCap(st.elapsed) * this.scale), dt)) return;
        break;
      }
      case 'claim': {
        o.zones.forEach((z, i) => {
          if (st.taken[i] || !this.inside(z, R.claimRadius)) return;
          run.held[i] += dt;
          const e = run.ents[i];
          if (e) e.data.fill = Math.min(1, run.held[i] / o.hold);
          if (run.held[i] >= o.hold) this.take(run, i, z);
        });
        if (st.progress >= st.goal) { won = true; break; }
        let far = -1;
        if (o.driver) far = this.stepDriver(run, o.driver, o.zones, o.hold, dt);
        else if (o.rival !== undefined && (run.rivalT += dt) >= o.rival) {
          run.rivalT = 0;
          // The rival takes the free zone farthest from the player.
          o.zones.forEach((z, i) => { if (!st.taken[i] && (far < 0 || d2(k.pos, z) > d2(k.pos, o.zones[far]))) far = i; });
        }
        if (far >= 0) {
          st.taken[far] = true;
          const e = run.ents[far];
          if (e) { this.sim.destroyEntity(e); run.ents[far] = null; }
          this.sim.emit('errand:lost', { id: st.id, index: far, pos: this.pos(o.zones[far]) });
          if (!this.holdOpen && st.taken.filter((x) => !x).length < st.goal - st.progress) { this.end('failed', 'outclaimed'); return; }
          if (o.driver) this.seek(run, o.driver, o.zones);
        }
        break;
      }
      case 'stunts': {
        const S = R.score;
        if (k.drift.active && k.speed > 8) this.stunt(run, 'drift', S.drift * (1 + k.drift.level * 0.5) * dt);
        else if (k.mode === 'rail') this.stunt(run, 'rail', S.rail * dt);
        else if (k.mode === 'wall') this.stunt(run, 'wall', S.wall * dt);
        else if (k.mode === 'glide') this.stunt(run, 'glide', S.glide * dt);
        else if (k.mode === 'air' && k.airTime > 0.4) this.stunt(run, 'air', S.air * dt);
        st.onGold = st.gold !== null && st.progress >= st.gold;
        won = st.gold !== null ? st.onGold : st.progress >= st.goal;
        break;
      }
      default: {
        ((_: never) => undefined)(o);
      }
    }
    if (o.type !== 'stunts') st.onGold = st.gold !== null && st.elapsed <= st.gold;
    this.aim(run);
    if (won) this.end('passed', null);
    else if (st.remaining <= 0) this.end(o.type === 'stunts' && st.progress >= st.goal ? 'passed' : 'failed', 'time');
  }

  /** Move the chased or shadowed target on. False when it escaped and the run ended. */
  private advance(run: Run, v: number, dt: number): boolean {
    const c = run.chase!, e = run.ents[0]!;
    c.s += v * dt;
    const q = c.path.at(c.s, c.i);
    c.i = q.i;
    e.pos.y = this.chaseY(c.path, q.i, q.u, q.x, q.z, e.pos.y);
    e.pos.x = q.x; e.pos.z = q.z; e.heading = q.heading;
    e.vel.x = -Math.sin(q.heading) * v; e.vel.z = -Math.cos(q.heading) * v; e.data.speed = v;
    if (c.s >= c.path.length) { this.end('failed', 'escaped'); return false; }
    return true;
  }

  private end(status: 'passed' | 'failed' | 'quit', reason: FailReason | null) {
    const run = this.run!, st = run.st, stunt = st.kind === 'stunts';
    this.run = null;
    st.status = status;
    for (const e of run.ents) if (e) this.sim.destroyEntity(e);
    let grade: Grade | null = null, first = false, improved = false, credits = 0;
    const w = 0.5 + 0.5 * (run.def.difficulty ?? 1);
    const had = status === 'passed' ? this.unlocked() : null;
    for (const c of this.cruisers) if (c.def.duel.id === st.id || c.def.rematch?.id === st.id) c.rest = R.rivalRest;
    if (status === 'passed') {
      reason = null;
      grade = st.onGold ? 'gold' : 'pass';
      const s = this.progress.of(st.id), score = stunt ? Math.floor(st.progress) : Math.round(st.elapsed * 1000) / 1000;
      if (!s.grade) { first = true; credits += R.credits.pass * w; }
      if (grade === 'gold' && s.grade !== 'gold') credits += R.credits.gold * w;
      const b = this.bucket(run.def), was = this.progress.best(s, b);
      improved = was === null || (stunt ? score > was : score < was);
      if (improved) this.progress.setBest(s, score, b);
      if (s.grade !== 'gold') s.grade = grade;
      this.progress.data.credits += credits;
      this.progress.save();
    }
    const res: ErrandResult = { id: st.id, status, grade, reason, time: st.elapsed, score: stunt ? Math.floor(st.progress) : st.progress, first, improved, credits };
    this.last = res; this.lastAt = this.sim.time; this.cooldown = true;
    this.touch();
    this.sim.emit('errand:end', res);
    if (had) this.announce(had);
    if (first) { const d = this.districts().find((x) => x.id === run.def.district); if (d?.complete) this.sim.emit('roam:district', d); }
    this.syncWorld();
  }

  // ------------------------------------------------------------ world

  private clearOffer() { if (this.offer) { this.offer = null; this.sim.emit('errand:offer', { id: null }); } }

  private scan() {
    const p = this.k.pos;
    if (this.run) return this.setEntry(null);
    let offer: ErrandDef | null = null;
    for (const e of this.errands) {
      const d = d2(p, e.start);
      if (d > R.discover) continue;
      if (!this.progress.peek(e.id)?.found) {
        this.progress.of(e.id).found = true; this.progress.save(); this.touch();
        this.sim.emit('errand:discovered', { id: e.id, name: e.name, kind: e.objective.type, district: e.district });
      }
      if (this.inside(e.start, R.startRadius, R.markerHeight)) offer = e;
    }
    let near = offer?.id ?? null;
    if (!near) for (const c of this.cruisers) if (c.ent && c.rest <= 0 && this.inside(c.ent.pos, R.rivalOffer, R.markerHeight)) { near = this.duelOf(c.def).id; break; }
    if (!near) this.cooldown = false;
    const id = this.cooldown ? null : near;
    if (id !== this.offer) {
      this.offer = id;
      this.sim.emit('errand:offer', { id });
      if (id && this.o.autoStart) return void this.start(id);
    }
    for (const c of this.collectibles) {
      if (this.progress.has(c.id) || !this.inside(c, R.pickupRadius)) continue;
      const had = this.unlocked();
      this.progress.data.collected.push(c.id);
      this.progress.data.credits += R.credits.collectible;
      this.progress.save(); this.touch();
      const t = this.districts().find((x) => x.id === c.district)!;
      this.sim.emit('roam:collected', { id: c.id, name: c.name, district: c.district, collected: t.collected, total: t.collectibles, pos: this.pos(c) });
      this.announce(had);
      this.syncWorld();
    }
    const en = this.entries.find((x) => this.inside(x, R.entryRadius)) ?? null;
    this.setEntry(en && (en === this.entry || Math.abs(this.k.speed) <= R.entrySpeed) ? en : null);
  }

  /** Move roaming rivals along their loops, easing off near the player so a challenge can be offered. */
  private cruise(dt: number) {
    const p = this.k.pos;
    for (const c of this.cruisers) {
      if (!this.run && c.rest > 0) c.rest -= dt;
      const top = c.def.speed ?? R.rivalSpeed, L = c.path.length;
      if (L < 1) continue;
      if (!c.ent) {
        c.s = (c.s + top * dt) % L;
        if (this.sim.tick % 30 || this.run) continue;
        const q = c.path.at(c.s);
        if (d2(p, q) > R.rivalRange) continue;
        c.i = q.i;
        c.ent = this.spawn('errandTarget', { x: q.x, z: q.z, y: this.chaseY(c.path, q.i, q.u, q.x, q.z), radius: 3 }, 3, { ref: this.duelOf(c.def).id, ...this.cast(c.def.duel.id, c.def), speed: top, rival: true, role: 'roamingRival', difficulty: this.duelOf(c.def).difficulty ?? 1, roaming: true, name: c.def.name }, q.heading);
      }
      const d = d2(p, c.ent.pos);
      if (d > R.rivalRange + 60 || this.run) { this.sim.destroyEntity(c.ent); c.ent = null; continue; }
      const v = c.rest <= 0 && d < R.rivalOffer * 2.5 ? Math.min(top, Math.max(4, Math.abs(this.k.speed) * 0.8)) : top;
      if (c.s + v * dt >= L) { c.s -= L; c.i = 0; }
      this.move(c, c.ent, v, dt);
    }
  }

  private setEntry(e: EntryDef | null) {
    if (e === this.entry) return;
    this.entry = e;
    this.sim.emit('roam:entry', { trackId: e?.trackId ?? null, name: e?.name ?? '', modes: e ? [...ENTRY_MODES] : [] });
  }

  private syncWorld() {
    const p = this.k.pos, want = new Set<string>();
    const keep = (key: string, s: Spot, make: () => SimEntity) => {
      if (d2(p, s) > R.spawnRange) return null;
      want.add(key);
      let e = this.world.get(key);
      if (!e) this.world.set(key, (e = make()));
      e.active = !this.run;
      return e;
    };
    for (const d of this.errands) {
      const e = keep(`e:${d.id}`, d.start, () => this.spawn('errandStart', d.start, R.startRadius, { ref: d.id, name: d.name, kind: d.objective.type, difficulty: d.difficulty ?? 1, district: d.district }, this.headingFor(d)));
      if (e) { const s = this.progress.peek(d.id); e.data.grade = s?.grade ?? null; e.data.found = !!s?.found; }
    }
    for (const c of this.collectibles) if (!this.progress.has(c.id)) keep(`c:${c.id}`, c, () => this.spawn('collectible', c, R.pickupRadius, { ref: c.id, name: c.name, district: c.district }));
    for (const x of this.entries) keep(`t:${x.trackId}`, x, () => this.spawn('trackEntry', x, R.entryRadius, { ref: x.trackId, trackId: x.trackId, name: x.name }));
    for (const [key, e] of this.world) if (!want.has(key)) { this.sim.destroyEntity(e); this.world.delete(key); }
  }

  // ------------------------------------------------------------ travel

  entryFor(trackId: string): EntryDef | undefined { return this.entries.find((e) => e.trackId === trackId || e.aliases?.includes(trackId)); }

  /** Drop-off pose outside an entry. */
  exitOf(e: EntryDef): StartSpot & { heading: number } {
    const out = { ...(e.exit ?? { x: e.x + (e.radius ?? R.entryRadius) + 10, y: e.y, z: e.z }), heading: e.exit?.heading ?? 0 };
    return inBounds(this.o.bounds, out, EDGE.activityInset) ? out : clampInside(this.o.bounds, out);
  }

  /** Place the player just outside the entry of `trackId`. */
  arriveFrom(trackId: string): boolean {
    const e = this.entryFor(trackId);
    if (!e) return false;
    const x = this.exitOf(e);
    this.place(x, x.heading);
    return true;
  }

  setWaypoint(w: Waypoint | string | null): boolean {
    if (typeof w === 'string') {
      const en = this.entryFor(w), er = this.byId.get(w), t = en ?? er?.start;
      if (!t) return false;
      w = { x: t.x, y: t.y, z: t.z, label: (en ?? er)!.name, ref: w };
    }
    if (w && this.o.bounds && !(Number.isFinite(w.x) && Number.isFinite(w.z))) return false;
    if (w) w = waypointInside(this.o.bounds, w, this.o.roads);
    this.waypoint = w ? { ...w } : null;
    this.waypointDistance = w ? d2(this.k.pos, w) : 0;
    this.sim.emit('roam:waypoint', { waypoint: this.waypoint ? { ...this.waypoint } : null, arrived: false });
    return true;
  }

  // ------------------------------------------------------------ read models

  districts(): DistrictTotal[] {
    const m = new Map<string, DistrictTotal>();
    const get = (id: string) => m.get(id) ?? (m.set(id, { id, name: this.names[id] ?? id, errands: 0, passed: 0, gold: 0, discovered: 0, collectibles: 0, collected: 0, complete: false }), m.get(id)!);
    for (const e of this.errands) {
      const t = get(e.district), s = this.progress.peek(e.id);
      t.errands++;
      if (s?.found || e.revealed) t.discovered++;
      if (s?.grade) t.passed++;
      if (s?.grade === 'gold') t.gold++;
    }
    for (const c of this.collectibles) { const t = get(c.district); t.collectibles++; if (this.progress.has(c.id)) t.collected++; }
    for (const t of m.values()) t.complete = t.errands > 0 && t.passed === t.errands;
    return [...m.values()];
  }

  markers(): RoamMarker[] {
    const out: RoamMarker[] = [];
    for (const e of this.entries) out.push({ id: `track:${e.trackId}`, ref: e.trackId, kind: 'track', name: e.name, x: e.x, z: e.z, district: e.district && (this.names[e.district] ?? e.district), trackId: e.trackId, travel: true, arrive: this.exitOf(e) });
    for (const e of this.errands) {
      const s = this.progress.peek(e.id);
      if (!s?.found && !e.revealed) continue;
      out.push({ id: `errand:${e.id}`, ref: e.id, kind: 'errand', errand: e.objective.type, name: e.name, description: e.description, x: e.start.x, z: e.start.z, district: this.names[e.district] ?? e.district, difficulty: e.difficulty ?? 1, travel: true, done: s?.grade === 'gold' ? 'gold' : !!s?.grade, arrive: { x: e.start.x, y: e.start.y, z: e.start.z, heading: this.headingFor(e) } });
    }
    const tot = new Map(this.districts().map((t) => [t.id, t]));
    for (const c of this.collectibles) {
      const t = tot.get(c.district)!;
      if (this.progress.has(c.id)) { out.push({ id: `collectible:${c.id}`, ref: c.id, kind: 'collectible', name: c.name, x: c.x, z: c.z, district: t.name, done: true, travel: false }); continue; }
      if (t.collected < t.collectibles * R.hintShare) continue;
      const rng = forkRng(11, 'hint', c.id);
      out.push({ id: `collectible:${c.id}`, ref: c.id, kind: 'collectible', name: 'Postcard nearby', x: c.x + rng.range(-0.6, 0.6) * R.hintRadius, z: c.z + rng.range(-0.6, 0.6) * R.hintRadius, radius: R.hintRadius, district: t.name, done: false, travel: false });
    }
    return out;
  }

  /** HUD objective in the UI's shape. */
  objective(): RoamObjective | null {
    const st = this.active;
    if (!st) return null;
    const m = `${Math.round(st.targetDistance)} m`;
    const gold = st.gold === null || !st.onGold ? '' : ' · Gold pace';
    const base = { title: st.name, time: Math.max(0, st.remaining), goal: st.goal, done: Math.floor(st.progress), progress: Math.min(1, st.progress / st.goal) };
    switch (st.kind) {
      case 'reach': return { ...base, detail: `Reach the goal · ${m}${gold}` };
      case 'collect': return { ...base, detail: `Collect ${base.done}/${st.goal}${gold}` };
      case 'gates': return { ...base, detail: `Gate ${base.done}/${st.goal}${gold}` };
      case 'chase': return { ...base, detail: st.goal > 1 ? `Catch the courier ${base.done}/${st.goal} · ${m}${gold}` : `Catch the courier · ${m}${gold}` };
      case 'shadow': return { ...base, detail: st.progress >= st.goal ? `Beat them to the stop · ${m}${gold}` : `Stay close ${base.done}/${st.goal} s · ${m}${gold}` };
      case 'claim': {
        const v = st.rival, left = `${st.taken.length - st.taken.filter(Boolean).length} left`;
        const foe = !v ? '' : v.fill > 0 ? ` · Rival claiming ${Math.round(v.fill * 100)}%` : v.claimed ? ` · Rival has ${v.claimed}` : '';
        return { ...base, detail: `Claim ${base.done}/${st.goal} · ${left}${foe}${gold}` };
      }
      case 'stunts': return { ...base, detail: `${base.done} / ${st.gold !== null && st.progress >= st.goal ? st.gold : st.goal} points` };
      default: return ((_: never) => ({ ...base, detail: '' }))(st.kind);
    }
  }

  /** Cosmetic rewards and progress toward each. */
  rewards(): Reward[] { return rewardsFor(this.districts(), this.credits); }
  private unlocked() { return new Set(this.rewards().filter((r) => r.unlocked).map((r) => r.id)); }
  private announce(had: Set<string>) { for (const r of this.rewards()) if (r.unlocked && !had.has(r.id)) this.sim.emit('roam:unlock', { id: r.id, name: r.name, kind: r.kind }); }

  /** Wear an unlocked reward. Liveries and paints share a slot; null clears a slot. */
  equip(id: string | null, slot?: 'body' | 'trim' | 'horn'): boolean {
    const eq = (this.progress.data.equipped ??= {});
    if (id === null) { if (!slot) return false; delete eq[slot]; }
    else {
      const r = this.rewards().find((x) => x.id === id);
      if (!r?.unlocked) return false;
      eq[r.kind === 'trim' || r.kind === 'horn' ? r.kind : 'body'] = id;
    }
    this.progress.save(); this.touch();
    return true;
  }
  /** Colours and horn of the equipped rewards. */
  loadout(): { livery: { primary?: string; secondary?: string; trim?: string }; horn: string | null; equipped: Record<string, string> } {
    const eq = this.progress.data.equipped ?? {}, all = new Map(this.rewards().filter((r) => r.unlocked).map((r) => [r.id, r]));
    const get = (s: string) => (Object.hasOwn(eq, s) ? all.get(eq[s]) : undefined);
    return { livery: { ...get('body')?.livery, ...get('trim')?.livery }, horn: get('horn')?.horn ?? null, equipped: { ...eq } };
  }

  resetProgress() { this.quit(); this.progress.reset(); this.last = null; this.touch(); this.syncWorld(); }
}
