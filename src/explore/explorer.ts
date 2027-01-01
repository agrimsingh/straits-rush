import * as THREE from 'three';
import { clamp, damp, forwardX, forwardZ, headingFrom, leftX, leftZ, wrapAngle, type Vec3 } from '../core/math';
import type { FrameInfo, RaceSession, RawInput, Traversal, WorldContext } from '../core/world-types';
import { clampInside, inBounds } from '../sim/race/edge/contain';
import type { EdgeService } from '../sim/race/edge/types';
import { WALKER, type Destination, type ExploreInput, type ExploreMode, type ExploreService, type Floor, type Interaction, type PlayerState, type Release, type RideOptions, type ViewMode, type ViewRig, type ViewRigOptions, type WalkOptions, type WalkPose, type WalkSpace } from './api';
import { Aerial } from './aerial';
import { City } from './city';
import { Devices, newControls, type Action, type Controls } from './controls';
import { FollowCam } from './follow';
import { boxContact } from './geom';
import { ExploreHud, type Hint } from './hud';
import { Interactions } from './interactions';
import { parseStart, type StartSpec } from './parse';
import { Walker } from './walker';
import { makeGround, WalkWorld } from './walkWorld';

const BASE_FOV = 62, FOOT_NEAR = 0.1;
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const dirV = new THREE.Vector3();
const v3 = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const timeout = (p: unknown, ms: number) => p && typeof (p as Promise<unknown>).then === 'function'
  ? new Promise<void>((res) => { const t = setTimeout(res, ms); Promise.resolve(p).then(() => {}, (e) => console.error('[explore]', e)).finally(() => { clearTimeout(t); res(); }); })
  : Promise.resolve();

interface Tween { from: THREE.Vector3; yaw: number; pitch: number; fov: number; t: number; dur: number; bow?: { x: number; z: number } }
interface DebugInput { forward?: number; left?: number; up?: number; yawRate?: number; pitchRate?: number; run?: boolean; gamepad?: boolean }

/** The parts of the optional 'ui' service used here. */
interface UiLike { capturing?: boolean; toast?(t: { text: string; duration: number }): void; settings?: { reducedMotion?: boolean } }

export const isFreeRoam = (r: RaceSession) => {
  const mode = r.sim.config.mode as string;
  return !!r.track.def.inCity && (mode === 'freeroam' || mode === 'lepak_cruise');
};

export class Explorer implements ExploreService {
  mode: ExploreMode = 'kart';
  active = false;
  readonly world = new WalkWorld();
  readonly walker = new Walker(this.world);
  private inter = new Interactions();
  private dev: Devices;
  private hud: ExploreHud;
  private ctl: Controls = newControls();
  private out: ExploreInput = { forward: 0, left: 0, up: 0, yaw: 0, pitch: 0, zoom: 0, run: false, jump: false, gamepad: false, interact: false };
  private race: RaceSession | null = null;
  private city: City | null = null;
  private air: Aerial;
  private airReturn: ExploreMode = 'kart';

  private yaw = 0; private pitch = 0;
  private lag = 0; private lagV = 0; private climb = 0;
  private phase = 0; private bob = 0; private stride = 0; private dip = 0; private dipV = 0; private roll = 0;
  private fov = BASE_FOV; private zoom = 1;
  private lastSafe: WalkPose = { pos: { x: 0, y: 0, z: 0 }, heading: 0 };
  private safeClock = 0; private prepClock = 0;
  private spaceId: string | null = null;
  private indoor = 0;
  private blend: Tween | null = null;
  private gaze: { target: Vec3; t: number; dur: number; bow?: { x: number; z: number } } | null = null;
  private saved = { near: 0.4, far: 8000, fov: 60 };
  private rideT: Traversal | null = null;
  private rideO: RideOptions = {};

  private loaders = new Set<(pos: Vec3, mode: ExploreMode) => void | Promise<void>>();
  private dests = new Map<string, Destination>();
  private holds = new Set<{ look?: boolean }>();
  private offKart: Release | null = null;
  private gen = 0;
  private busy = false;
  private veil = 0; private veilTarget = 0; private veilWait: (() => void)[] = [];
  private note = ''; private noteT = 0;
  private hintT = 0; private kartHintT = 0;
  private first = true;
  private dbg: DebugInput | null = null;
  private dbgPress = new Set<string>();
  private animateFades: boolean | null = null;
  private focusPos: Vec3 = { x: 0, y: 0, z: 0 };
  private g = makeGround();
  private motion: boolean;

  private host: Traversal = {
    id: 'explore', focus: this.focusPos, near: FOOT_NEAR,
    update: (f, input, cam) => { try { this.frame(f, input, cam); } catch (e) { this.crash(e); } },
    exit: () => { if (!this.leavingHost) this.reset(); },
  };
  private leavingHost = false;

  readonly debug = {
    input: (i: DebugInput | null) => { this.dbg = i; },
    press: (a: Action) => { this.dbgPress.add(a); },
    fades: (on: boolean | null) => { this.animateFades = on; },
    hints: (on: boolean) => { this.showHints = on; },
    view: (yaw: number, pitch = this.pitch) => { if (this.mode === 'aerial') { this.air.yaw = yaw; this.air.pitch = pitch; } else { this.yaw = yaw; this.pitch = pitch; } },
    state: () => ({ mode: this.mode, active: this.active, busy: this.busy, player: this.player(), prompt: this.inter.label(), spaces: this.world.ids(), waiting: this.walker.waiting }),
  };
  private showHints = true;

  constructor(private ctx: WorldContext, private course?: (at: Vec3) => Promise<WalkPose>) {
    this.dev = new Devices(ctx.renderer.domElement);
    this.hud = new ExploreHud(ctx.ui);
    this.hud.show(false);
    this.air = new Aerial((x, z) => ctx.world.groundHeight(x, z));
    let motion = ctx.params.raw.get('bob') !== '0';
    if (!ctx.params.raw.has('bob') && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) motion = false;
    this.motion = motion;
    if (ctx.params.raw.get('pov') === 'third') this.wantView = 'third';
    this.world.onError = (id, e) => ctx.events.emit('error', { source: `explore:${id}`, message: String((e as Error)?.message ?? e) });
    this.walker.onLand = (impact) => {
      this.dipV -= Math.min(1.1, impact * 0.16);
      ctx.events.emit('explore:land', { pos: v3(this.walker.pos), surface: this.walker.ground.surface, impact });
    };
    this.offLoaded = ctx.events.on('race:loaded', () => { this.loaded = true; });
    this.walker.onFall = () => this.recover(false);
    this.world.extraWall = (p, r) => {
      const k = this.kart;
      if (!k || Math.abs(p.x - k.pos.x) > 3 || Math.abs(p.z - k.pos.z) > 3 || Math.abs(p.y - k.pos.y) > 1.3) return null;
      return boxContact(p.x, p.z, r, k.pos.x, k.pos.z, 0.8, 1.05, k.heading);
    };
  }

  // ------------------------------------------------------------ lifecycle
  private get edge(): EdgeService | undefined { return this.race?.sim.services?.edge; }
  private get area() { const s = this.edge?.shape; return s?.mode === 'roam' ? s.bounds : null; }
  /** Move a requested start inside the playable area. */
  private keep<T extends { x: number; y?: number; z: number }>(p: T): T {
    const b = this.area;
    if (!p || inBounds(b, p, 2)) return p;
    const q = clampInside(b, { x: p.x, z: p.z }, 10);
    return { ...p, ...q };
  }
  private get kart() { return this.race ? this.race.sim.karts[this.race.focus] : null; }
  private get manual() { return (this.ctx.game as { manual?: boolean }).manual ?? this.ctx.params.manual; }

  start(race: RaceSession) {
    this.race = race; this.loaded = false;
    this.active = isFreeRoam(race);
    if (!this.active) return;
    this.city = new City(this.ctx.world, race.track);
    this.world.city = this.city;
    this.dev.setLayout('kart');
    this.kartHintT = race.config.options?.autoplay ? 0 : 6;
    this.offKart = this.inter.add({ id: 'explore:kart', pos: () => this.kart!.pos, radius: 2.8, label: 'Drive', priority: -1, enabled: () => !!this.kart, activate: () => void this.toKart(undefined, {}, true) });
    const k = this.kart!;
    const ready = this.city.prepare(k.pos);
    // Other systems register spaces and loaders in their own onRaceStart, so begin on the first frame.
    const q = this.ctx.params.raw, o = race.config.options ?? {};
    let go: (() => Promise<unknown>) | null = null;
    const w = o.walk ?? o.explore?.walk;
    if (w) go = () => { const at = w === true ? undefined : this.toPose(w); return this.walk(at && { ...at, pos: this.keep(at.pos) }, { fade: false, pitch: w.pitch }); };
    else if (o.fly) go = () => this.fly(o.fly === true ? undefined : { ...o.fly, pos: this.keep(o.fly.pos) });
    else if (this.first) {
      const ws = parseStart(q.get('walk'), q.get('pitch')), fs = ws ? null : parseStart(q.get('fly'), q.get('pitch'), true);
      if (ws) go = () => this.startWalk(ws);
      else if (fs) go = () => this.fly(fs.kind === 'at' ? { pos: this.keep({ x: fs.x!, y: fs.y!, z: fs.z! }), heading: fs.heading, pitch: fs.pitch } : undefined);
    }
    this.first = false;
    if (go) this.ctx.track(new Promise<void>((res) => { this.pending = () => { Promise.resolve(ready).then(go!).catch((e) => console.error('[explore]', e)).finally(res); }; this.cancelPending = res; }));
  }
  /** Frames can run while later systems are still starting; wait until all have registered. */
  private loaded = false; private offLoaded: Release;
  private pending: (() => void) | null = null;
  private cancelPending: (() => void) | null = null;
  private toPose(w: any): WalkPose { return w.pos ? w : { pos: { x: w.x, y: w.y ?? this.ctx.world.groundHeight(w.x, w.z), z: w.z }, heading: w.heading }; }

  private async startWalk(s: StartSpec) {
    if (s.kind === 'here') return this.walk(undefined, { fade: false });
    if (s.kind === 'id') {
      if (s.id === 'course' && this.course) {
        const k = this.kart!.pos, gy = this.ctx.world.groundHeight(k.x, k.z - 30);
        return this.walk(await this.course({ x: k.x, y: gy, z: k.z - 30 }), { fade: false, pitch: s.pitch });
      }
      if (!(await this.goTo(s.id!, false))) console.warn(`[explore] unknown destination '${s.id}'. Known: ${[...this.dests.keys()].join(', ')}`);
      return;
    }
    const { x, z } = this.keep({ x: s.x!, z: s.z! });
    await this.city?.prepare({ x, y: 0, z });
    const gy = this.ctx.world.groundHeight(x, z);
    await this.walk({ pos: { x, y: s.y ?? gy + 0.6, z }, heading: s.heading ?? 0 }, { fade: false, pitch: s.pitch });
    // Bring the kart along so the player can drive away from wherever they started.
    const k = this.kart;
    if (k && this.mode === 'foot' && dist(k.pos, this.walker.pos) > 30) {
      const spot = this.kartSpot(this.walker.pos, this.yaw, true);
      if (spot) this.ctx.game.teleport(k.id, spot);
    }
  }

  stop() {
    this.reset();
    this.cancelPending?.(); this.pending = this.cancelPending = null;
    this.offKart?.(); this.offKart = null;
    this.trail.length = 0;
    this.active = false; this.race = null; this.city = null; this.world.city = null;
    this.holds.clear();
    this.dev.setLayout('off'); this.hud.show(false);
  }
  dispose() { this.stop(); this.offLoaded(); this.dev.dispose(); this.hud.dispose(); }

  private crash(e: unknown) {
    console.error('[explore]', e);
    this.ctx.events.emit('error', { source: 'explore', message: String((e as Error)?.message ?? e) });
    this.switchTo('kart');
  }

  /** Drop all traversal state without ceremony. */
  private reset() {
    this.gen++; this.busy = false;
    this.veil = this.veilTarget = 0; this.hud.setVeil(0); this.flushVeil();
    this.dropRide();
    this.edge?.report?.(false);
    if (this.mode !== 'kart') { this.restoreCam(); const prev = this.mode; this.mode = 'kart'; this.ctx.events.emit('explore:mode', { mode: 'kart', prev }); }
    this.blend = null; this.gaze = null; this.setSpace(null);
    this.indoor = 0; this.writeIndoor();
    this.host.id = 'explore';
    this.dev.setLayout(this.active ? 'kart' : 'off');
  }

  // ------------------------------------------------------------ registration
  addSpace(s: WalkSpace) { return this.world.add(s); }
  addInteraction(i: Interaction) { return this.inter.add(i); }
  addLoader(fn: (pos: Vec3, mode: ExploreMode) => void | Promise<void>): Release { this.loaders.add(fn); return () => void this.loaders.delete(fn); }
  addDestination(d: Destination): Release { this.dests.set(d.id, d); return () => { if (this.dests.get(d.id) === d) this.dests.delete(d.id); }; }
  destinations() { return [...this.dests.values()].filter((d) => this.reachable(d)); }
  // Interiors entered directly, such as a station reached by train, may lie beyond the edge.
  private reachable(d: Destination) { return d.kind === 'debug' || d.kind === 'test' || !d.pos || (!!d.go && d.kind === 'station') || inBounds(this.area, d.pos); }
  async goTo(id: string, fade = true) {
    const d = this.dests.get(id);
    if (!d || !this.active || !this.reachable(d)) return false;
    if (d.go) await d.go(); else await this.walk({ pos: d.pos, heading: d.heading }, { fade });
    return true;
  }
  hold(opts: { look?: boolean } = {}): Release { const h = { ...opts }; this.holds.add(h); return () => void this.holds.delete(h); }
  lookAt(target: Vec3, seconds = 0.8) { this.gaze = { target: v3(target), t: 0, dur: Math.max(0.01, seconds) }; }
  private get ui() { return this.ctx.services.get('ui' as string) as UiLike | undefined; }
  notify(text: string, seconds = 3) {
    const ui = this.ui;
    if (ui?.toast) { try { ui.toast({ text, duration: seconds }); return; } catch { /* use our own */ } }
    this.note = text; this.noteT = seconds;
  }
  prompt() {
    const i = this.inter.current, label = this.busy || this.blend ? null : this.inter.label();
    return i && label ? { id: i.id, label } : null;
  }
  input() { return this.out; }
  floorAt(pos: Vec3, maxStep: number = WALKER.step): Floor | null {
    const g = this.world.groundAt(pos, maxStep, null, this.g);
    return g ? { y: g.y, surface: g.surface, ...(g.carrier ? { carrier: g.carrier } : {}), ...(g.flowX || g.flowZ ? { flow: { x: g.flowX, y: 0, z: g.flowZ } } : {}) } : null;
  }
  wallAt(pos: Vec3, radius: number = WALKER.radius, height: number = WALKER.height) {
    return this.world.wallAt(pos, radius, height, this.carrier, { nx: 0, nz: 0, depth: 0 });
  }
  ceilingAt(pos: Vec3) { const c = this.world.ceilingAt(pos, this.carrier); return Number.isFinite(c) ? c : null; }
  private get carrier() { return this.mode === 'foot' ? this.walker.frameId : null; }

  // ------------------------------------------------------------ third person
  private rig: { fn: ViewRig; o: ViewRigOptions } | null = null;
  private wantView: ViewMode = 'first';
  private follow = new FollowCam(this.world);
  private eye: Vec3 = { x: 0, y: 0, z: 0 };
  get view(): ViewMode { return this.rig ? this.wantView : 'first'; }
  private changeView(fn: () => void) {
    const was = this.view; fn();
    if (was === this.view) return;
    if (this.mode === 'foot') this.applyFootCam(this.ctx.camera, 0, true);
    this.ctx.events.emit('explore:view', { view: this.view });
  }
  setView(v: ViewMode) { this.changeView(() => { this.wantView = v === 'third' ? 'third' : 'first'; }); }
  setViewRig(fn: ViewRig, o: ViewRigOptions = {}): Release {
    const r = { fn, o };
    this.changeView(() => { this.rig = r; });
    return () => { if (this.rig === r) this.changeView(() => { this.rig = null; }); };
  }
  async prepare(pos: Vec3) { await timeout(this.city?.prepare(pos), 10000); }

  player(): PlayerState {
    const cam = this.ctx.camera;
    if (this.mode === 'foot') {
      const w = this.walker;
      return { pos: v3(w.pos), heading: wrapAngle(this.yaw), pitch: this.pitch, vel: { x: w.vel.x + w.carried.x, y: w.vel.y + w.carried.y, z: w.vel.z + w.carried.z }, carrier: w.frameId, eye: v3(this.eye), localVel: v3(w.vel), grounded: w.grounded, surface: w.grounded ? w.ground.surface : null, space: this.spaceId, indoor: this.indoor };
    }
    const none = { carrier: null, grounded: true, surface: null, space: null, indoor: this.indoor, eye: v3(cam.position) };
    if (this.mode === 'aerial') return { ...none, grounded: false, pos: v3(this.air.pos), heading: wrapAngle(this.air.yaw), pitch: this.air.pitch, vel: v3(this.air.vel) };
    cam.getWorldDirection(dirV);
    const view = { heading: headingFrom(dirV.x, dirV.z), pitch: Math.asin(clamp(dirV.y, -1, 1)) };
    if (this.mode === 'ride' && this.rideT) return { ...none, ...view, pos: v3(this.rideT.focus), vel: v3(this.rideVel) };
    const k = this.kart;
    if (!k) return { ...none, ...view, pos: v3(cam.position), vel: { x: 0, y: 0, z: 0 } };
    return { ...none, pos: v3(k.pos), heading: k.heading, pitch: view.pitch, vel: v3(k.vel), grounded: !k.airborne, surface: k.surface };
  }
  private rideVel: Vec3 = { x: 0, y: 0, z: 0 };

  // ------------------------------------------------------------ transitions
  private flushVeil() { const w = this.veilWait; this.veilWait = []; for (const f of w) f(); }
  private fadeVeil(to: number): Promise<void> {
    this.veilTarget = to;
    if (this.veil === to) return Promise.resolve();
    if (!(this.animateFades ?? !this.manual)) { this.veil = to; this.hud.setVeil(to); this.flushVeil(); return Promise.resolve(); }
    return new Promise((res) => {
      // Never strand a caller if frames stop arriving.
      const t = this.animateFades ? undefined : setTimeout(() => { this.veil = this.veilTarget; this.hud.setVeil(this.veil); this.flushVeil(); }, 4000);
      this.veilWait.push(() => { clearTimeout(t); res(); });
    });
  }

  private async transition(fade: boolean, body: (live: () => boolean) => Promise<void> | void) {
    const gen = ++this.gen, live = () => gen === this.gen && this.active;
    const animate = fade && (this.animateFades ?? !this.manual);
    this.busy = true;
    try {
      if (animate) await this.fadeVeil(1);
      if (!live()) return;
      await body(live);
    } catch (e) { console.error('[explore] transition failed', e); }
    if (gen !== this.gen) return;
    this.busy = false;
    this.ctx.events.emit('explore:prepare', { mode: this.mode });
    if (animate) await this.tickWait(2);
    if (gen === this.gen && this.veil > 0) await this.fadeVeil(0);
  }
  private ticks: { n: number; f: () => void }[] = [];
  private tickWait(n: number) { return new Promise<void>((f) => { this.ticks.push({ n, f }); if (!this.animateFades) setTimeout(f, 1500); }); }

  fade(mid: () => void | Promise<void>) {
    if (!this.active) return Promise.resolve(mid());
    return this.transition(true, () => mid());
  }

  private async load(pos: Vec3, mode: ExploreMode) {
    this.ctx.events.emit('explore:prepare', { mode });
    const jobs: unknown[] = [this.city?.prepare(pos)];
    for (const l of this.loaders) { try { jobs.push(l(v3(pos), mode)); } catch (e) { console.error('[explore] loader failed', e); } }
    await Promise.all(jobs.map((j) => timeout(j, 10000)));
  }

  private camPose() {
    const c = this.ctx.camera; c.getWorldDirection(dirV);
    return { from: c.position.clone(), yaw: headingFrom(dirV.x, dirV.z), pitch: Math.asin(clamp(dirV.y, -1, 1)), fov: c.fov };
  }
  private restoreCam() {
    const c = this.ctx.camera;
    c.near = this.saved.near; c.fov = this.saved.fov; c.rotation.order = 'XYZ'; c.up.set(0, 1, 0); c.updateProjectionMatrix();
  }
  private dropRide() {
    const t = this.rideT; this.rideT = null; this.rideO = {};
    try { t?.exit?.(); } catch (e) { console.error('[explore] ride exit failed', e); }
  }

  private switchTo(mode: ExploreMode, blend = 0) {
    const prev = this.mode, g = this.ctx.game, cam = this.ctx.camera;
    const from = this.camPose();
    if (prev === 'ride') { this.dropRide(); cam.up.set(0, 1, 0); cam.near = FOOT_NEAR; cam.far = this.saved.far; cam.updateProjectionMatrix(); }
    if (prev === 'kart' && mode !== 'kart') {
      this.saved = { near: cam.near, far: cam.far, fov: cam.fov };
      g.setTraversal(this.host);
    } else if (prev !== 'kart' && mode === 'kart') {
      this.restoreCam();
      this.leavingHost = true; g.setTraversal(null); this.leavingHost = false;
    }
    this.edge?.report?.(mode !== 'kart');
    this.mode = mode; this.gaze = null; this.zoom = 1; this.hintT = 0; this.inter.current = null;
    this.host.id = 'explore';
    this.blend = blend > 0 ? { ...from, t: 0, dur: blend } : null;
    this.dev.setLayout(mode);
    if (mode !== 'foot') this.setSpace(null);
    if (mode !== prev) this.ctx.events.emit('explore:mode', { mode, prev });
  }

  private exitSpot(k: { pos: Vec3; heading: number }): WalkPose {
    const h = k.heading, lx = leftX(h), lz = leftZ(h), fx = forwardX(h), fz = forwardZ(h);
    for (const [l, f] of [[1.6, 0], [-1.6, 0], [0, -2], [0, 2], [2.4, -1]]) {
      const q = { x: k.pos.x + lx * l + fx * f, y: k.pos.y, z: k.pos.z + lz * l + fz * f };
      const s = this.world.findSpot(q, 0, { up: 0.6, down: 0.8 });
      if (!s) continue;
      // Refuse a spot on the far side of a wall.
      const mid = { x: (q.x + k.pos.x) / 2 + lx * l * 0.1, y: s.pos.y, z: (q.z + k.pos.z) / 2 };
      if (this.city?.wallAt(mid, 0.15)) continue;
      return { pos: s.pos, heading: h };
    }
    const s = this.world.findSpot(k.pos, 30, { up: 2, down: 8 });
    return { pos: s?.pos ?? v3(k.pos), heading: h };
  }

  async walk(at?: WalkPose, opts: WalkOptions = {}) {
    if (!this.active || !this.kart) return;
    const k = this.kart, from = this.player().pos, prev = this.mode;
    const fade = opts.fade ?? (at ? dist(at.pos, from) > 25 || prev === 'aerial' : prev === 'aerial' || prev === 'ride');
    await this.transition(fade, async (live) => {
      let pose = at;
      if (opts.before) await timeout(opts.before(), 10000);
      if (pose) { await this.load(pose.pos, 'foot'); if (!live()) return; }
      else if (prev === 'aerial') {
        const p = { x: this.air.pos.x, y: this.air.pos.y, z: this.air.pos.z };
        await this.load(p, 'foot'); if (!live()) return;
        const s = this.world.findSpot(p, 80, { up: 0, down: 1200, accept: (g, q) => !g.carrier && (g.space ? !g.space.exclusive : !!this.city?.landable(q)) });
        if (!s) { this.notify('Nowhere to land here'); return; }
        pose = { pos: s.pos, heading: this.air.yaw };
      } else if (prev === 'ride') {
        await this.load(from, 'foot'); if (!live()) return;
        pose = { pos: from, heading: this.camPose().yaw };
      } else if (prev === 'foot') return;
      else {
        this.ctx.game.teleport(k.id, { pos: v3(k.pos), heading: k.heading });
        this.ctx.events.emit('explore:prepare', { mode: 'foot' });
        pose = this.exitSpot(k);
      }
      const besideKart = prev === 'kart' && !at;
      const blendIn = !fade && besideKart && !this.instant;
      this.switchTo('foot', blendIn ? 0.7 : 0);
      this.walker.place(pose.pos);
      if (this.blend) this.blend.bow = this.bow(this.blend.from, this.walker.pos);
      this.yaw = pose.heading ?? (prev === 'foot' ? this.yaw : k.heading);
      this.pitch = opts.pitch ?? -0.04;
      this.snapView();
      if (prev !== 'foot') this.hintT = 9;
      this.walkHint = prev !== 'kart' && this.walkHint;
    });
  }
  private bow(a: Vec3, b: Vec3) {
    const k = this.kart!.pos, dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const t = clamp(((k.x - a.x) * dx + (k.z - a.z) * dz) / l2, 0, 1), ox = a.x + dx * t - k.x, oz = a.z + dz * t - k.z, d = Math.hypot(ox, oz);
    const push = clamp(1.8 - d, 0, 0.9);
    return d > 0.05 ? { x: (ox / d) * push, z: (oz / d) * push } : undefined;
  }
  private get instant() { return !(this.animateFades ?? !this.manual); }

  private snapView() {
    const w = this.walker;
    this.lag = this.lagV = this.climb = 0; this.dip = this.dipV = this.roll = this.bob = this.stride = 0;
    this.fov = BASE_FOV;
    if (!w.frame && w.grounded) {
      this.lastSafe = { pos: v3(w.pos), heading: this.yaw };
      const last = this.trail[this.trail.length - 1];
      if (last && dist(last.pos, w.pos) > 25) this.trail.length = 0;
      this.mark();
    }
    Object.assign(this.focusPos, w.pos);
    this.indoor = this.world.indoorAt(w.pos, w.frameId, w.ground.space); this.writeIndoor();
    this.setSpace(w.ground.space?.id ?? null);
    this.applyFootCam(this.ctx.camera, 0, true);
  }

  private kartSpot(p: Vec3, heading: number, beside = false): { pos: Vec3; heading: number } | null {
    const conf = [...this.world.spacesAt(p, this.walker.frameId), ...(this.walker.ground.space ? [this.walker.ground.space] : [])];
    const shut = conf.some((s) => s.noKart || s.exclusive) || this.indoor > 0.3 || !!this.walker.frame;
    const ok = (g: { carrier: unknown; space: WalkSpace | null; y: number }, q: Vec3) => {
      if (g.carrier || g.space?.noKart || g.space?.exclusive || this.world.exclusiveAt(q)) return false;
      if (!this.city?.drivable(q)) return false;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047, t = { x: q.x + Math.cos(a) * 1.3, y: q.y, z: q.z + Math.sin(a) * 1.3 };
        const f = this.world.groundAt(t, 0.5, null, makeGround());
        if (!f || Math.abs(f.y - q.y) > 0.4) return false;
        const c = this.city.groundAt(t, 0.5);
        if (!c || Math.abs(c.y - q.y) > 0.4) return false;
      }
      return true;
    };
    const saved = this.world.extraWall; this.world.extraWall = null;
    try {
      if (!shut) {
        const c = beside ? { x: p.x - leftX(heading) * 2.2, y: p.y, z: p.z - leftZ(heading) * 2.2 } : p;
        const s = this.world.findSpot(c, 8, { r: 1.2, up: 1, down: 1.5, accept: ok });
        if (s) return { pos: s.pos, heading };
      }
      const exit = this.exitOf(conf, p);
      const base = exit?.pos ?? p;
      if (exit) { const s = this.world.findSpot(exit.pos, 12, { r: 1.2, up: 2, down: 3, accept: ok }); if (s) return { pos: s.pos, heading: exit.heading ?? heading }; }
      const road = this.city?.roadNear(base);
      if (road) { const s = this.world.findSpot(road.pos, 10, { r: 1.2, up: 3, down: 4, accept: ok }); if (s) return { pos: s.pos, heading: road.heading ?? heading }; }
      const gy = this.ctx.world.groundHeight(base.x, base.z);
      const s = this.world.findSpot({ x: base.x, y: gy, z: base.z }, 80, { r: 1.2, up: 2, down: 3, accept: ok });
      return s ? { pos: s.pos, heading } : null;
    } finally { this.world.extraWall = saved; }
  }

  drive(at?: WalkPose, opts: { fade?: boolean } = {}) { return this.toKart(at, opts, false); }
  private async toKart(at: WalkPose | undefined, opts: { fade?: boolean }, parked: boolean) {
    if (!this.active || !this.kart) return;
    const k = this.kart, prev = this.mode;
    const target = at?.pos ? at : undefined;
    if (prev === 'kart' && !target) return;
    const near = !target && (parked || prev === 'aerial' || (prev === 'foot' && dist(k.pos, this.walker.pos) < 7 && !this.walker.frame && !this.world.spacesAt(this.walker.pos).some((s) => s.noKart)));
    // Blend straight back only from behind or beside the kart; otherwise the camera would sweep through it.
    const behind = (this.walker.pos.x - k.pos.x) * forwardX(k.heading) + (this.walker.pos.z - k.pos.z) * forwardZ(k.heading) < 0.6;
    const smooth = near && prev === 'foot' && behind && Math.abs(wrapAngle(this.yaw - k.heading)) < 1.3 && dist(k.pos, this.walker.pos) < 5;
    const fade = opts.fade ?? !smooth;
    await this.transition(fade, async (live) => {
      let pose: { pos: Vec3; heading: number } | null = null;
      if (target) { await this.load(target.pos, 'kart'); pose = { pos: v3(target.pos), heading: target.heading ?? k.heading }; }
      else if (!near) {
        const p = this.player().pos;
        const exit = this.exitOf(this.world.spacesAt(p, this.walker.frameId), p);
        if (exit) await this.load(exit.pos, 'kart');
        await this.load(p, 'kart');
        if (!live()) return;
        pose = this.kartSpot(p, this.player().heading);
        if (!pose) this.notify('Your kart was waiting back where you left it');
      }
      if (!live()) return;
      if (pose) { await this.city?.prepare(pose.pos); if (!live()) return; this.ctx.game.teleport(k.id, pose); }
      this.switchTo('kart', !fade && !this.instant && prev === 'foot' ? 0.7 : 0);
      if (this.blend) this.blend.bow = this.bow(this.blend.from, { x: k.pos.x - forwardX(k.heading) * 5, y: k.pos.y, z: k.pos.z - forwardZ(k.heading) * 5 });
      this.indoor = 0; this.writeIndoor();
      this.kartHintT = 0;
    });
  }

  ride(t: Traversal, opts: RideOptions = {}) {
    if (!this.active) return;
    this.switchTo('ride');
    this.rideT = t; this.rideO = opts; this.host.id = t.id;
    if (t.near !== undefined) { this.ctx.camera.near = t.near; this.ctx.camera.updateProjectionMatrix(); }
    Object.assign(this.focusPos, t.focus);
    this.rideVel = { x: 0, y: 0, z: 0 };
    this.hintT = opts.leave ? 6 : 0;
  }

  async fly(at?: { pos: Vec3; heading?: number; pitch?: number }) {
    if (!this.active) return;
    const prev = this.mode;
    if (at) {
      await this.transition(dist(at.pos, this.ctx.camera.position) > 200, () => {
        if (prev !== 'aerial') this.airReturn = prev === 'ride' ? 'foot' : prev;
        this.switchTo('aerial');
        this.air.start(at.pos, at.heading ?? 0, at.pitch ?? -0.35, false);
        this.applyAirCam(this.ctx.camera, 0);
        this.hintT = 9;
      });
      return;
    }
    if (prev === 'aerial') return;
    const c = this.camPose();
    this.airReturn = prev === 'ride' ? 'foot' : prev;
    this.switchTo('aerial');
    this.fov = this.instant ? BASE_FOV : c.fov;
    this.air.start(c.from, c.yaw, c.pitch, true);
    this.hintT = 9;
  }

  private exitOf(spaces: WalkSpace[], p: Vec3): WalkPose | undefined {
    for (const s of spaces) { const e = s.exitAt?.(p) ?? s.exit; if (e) return e; }
    return undefined;
  }
  private trail: WalkPose[] = [];
  private sinceRecover = 99; private repeats = 0;
  private mark() {
    const p = this.walker.pos, last = this.trail[this.trail.length - 1];
    if (last && dist(last.pos, p) < 3) return;
    this.trail.push({ pos: v3(p), heading: this.yaw });
    if (this.trail.length > 12) this.trail.shift();
  }

  /** Escape a trap (`asked`) or the loss of the floor underfoot. Repeated calls reach further. */
  private recover(asked: boolean) {
    const to = this.refuge(asked);
    this.sinceRecover = 0;
    if (to) void this.walk({ pos: v3(to.pos), heading: to.heading }, { fade: true });
    else void this.toKart(undefined, { fade: true }, true);
  }
  private refuge(asked: boolean): WalkPose | null {
    const w = this.walker, W = this.world, p = w.pos, cid = w.frameId;
    this.repeats = this.sinceRecover < 20 ? this.repeats + 1 : 0;
    const n = this.repeats;
    if (n >= (asked ? 8 : 4)) return null;
    const valid = (t: WalkPose | undefined): WalkPose | null => {
      const s = t && W.findSpot(t.pos, 0, { up: 0.5, down: 0.6, accept: (g) => !g.carrier });
      return s ? { pos: s.pos, heading: t!.heading } : null;
    };
    const owners = [...W.spacesAt(p, cid), ...(w.ground.space ? [w.ground.space] : [])];
    const exit = valid(this.exitOf(owners, p));
    if (asked && n === 0 && cid) {
      const s = W.findSpot(p, 8, { up: 1.5, down: 4, carrier: cid, accept: (g) => g.carrier?.id === cid });
      if (s) {
        const car = s.ground.carrier!, mid = car.toWorld({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
        const m = W.findSpot(mid, 6, { up: 1, down: 1.5, carrier: cid, accept: (g) => g.carrier?.id === cid });
        return { pos: (m ?? s).pos, heading: this.yaw };
      }
    }
    const own = owners.find((s) => s.refugeAt);
    if (own && n < 6) { const t = valid(own.refugeAt!(p) ?? undefined); if (t) return t; }
    if (asked && exit && dist(exit.pos, p) > 3 && !owners.some((s) => s.exitAt || s.refugeAt)) return exit;
    const away = asked ? 5 + Math.min(n, 3) * 6 : 0;
    if (asked && n >= 3) {
      const s = W.findSpot(p, 30, { up: 2, down: 6, accept: (g, q) => !g.carrier && dist(q, p) >= 6 && W.roomy(q) });
      if (s && n < 6) return { pos: s.pos, heading: this.yaw };
    }
    if (n < 3) {
      if (!asked && n === 0) { const t = valid(this.lastSafe); if (t) return t; }
      for (let i = this.trail.length - 1; i >= 0; i--) {
        if (dist(this.trail[i].pos, p) < away) continue;
        const t = valid(this.trail[i]);
        if (t && (!asked || W.roomy(t.pos))) { this.trail.length = i + 1; return t; }
      }
      if (exit) return exit;
      if (n < 2) {
        const s = W.findSpot(p, 25, { up: 2, down: 6, accept: (g, q) => !g.carrier && dist(q, p) >= (asked ? 4 : 0) && W.roomy(q) });
        if (s) return { pos: s.pos, heading: this.yaw };
      }
    }
    const street = { x: p.x, y: this.ctx.world.groundHeight(p.x, p.z), z: p.z };
    const s = W.findSpot(street, 80, { up: 2, down: 3, accept: (g, q) => !g.space && dist(q, p) >= 4 && W.roomy(q) });
    return s ? { pos: s.pos, heading: this.yaw } : null;
  }

  private setSpace(id: string | null) {
    if (id === this.spaceId) return;
    const prev = this.spaceId; this.spaceId = id;
    this.ctx.events.emit('explore:space', { id, prev });
  }
  private writeIndoor() {
    const env = this.ctx.env as { indoor?: number; indoorBy?: Record<string, number> };
    if (!env.indoorBy && this.indoor === 0) return;
    const m = (env.indoorBy ??= {});
    if (m.explore === this.indoor) return;
    m.explore = this.indoor;
    env.indoor = Math.max(0, ...Object.values(m));
  }

  // ------------------------------------------------------------ per frame
  /** Runs before other living-city systems: reads devices and handles kart-mode actions. */
  update(f: FrameInfo) {
    if (!this.active) return;
    if (this.pending && this.loaded) { const p = this.pending; this.pending = null; p(); }
    const dt = f.dt;
    const ui = this.ui;
    this.calm = !this.motion || !!ui?.settings?.reducedMotion;
    const frozen = this.ctx.game.paused || !!ui?.capturing;
    // The key or button that closed a menu must not carry into play.
    if (frozen) { this.grace = 0.2; this.dev.releaseMouse(); } else this.grace = Math.max(0, this.grace - dt);
    const raw = (this.ctx.game as { rawOverride?: RawInput | null }).rawOverride ?? null;
    const c = (this.ctl = this.dev.poll(frozen ? 0 : dt, raw));
    if (frozen || this.grace > 0) this.clearControls();
    if (this.dbg) {
      const d = this.dbg;
      c.forward = d.forward ?? 0; c.left = d.left ?? 0; c.up = d.up ?? 0;
      c.yaw = (d.yawRate ?? 0) * dt; c.pitch = (d.pitchRate ?? 0) * dt; c.run = !!d.run; c.gamepad = !!d.gamepad;
    }
    for (const a of this.dbgPress) c.pressed.add(a as Action);
    if (dt > 0) this.dbgPress.clear(); else if (this.manual) c.pressed.clear();
    c.jump = c.pressed.has('jump');

    if (this.veil !== this.veilTarget && dt > 0) {
      const s = (dt / (this.veilTarget > this.veil ? 0.25 : 0.35)) * Math.sign(this.veilTarget - this.veil);
      this.veil = Math.abs(this.veilTarget - this.veil) <= Math.abs(s) ? this.veilTarget : this.veil + s;
      this.hud.setVeil(this.veil * this.veil * (3 - 2 * this.veil));
      if (this.veil === this.veilTarget) this.flushVeil();
    }
    if (this.ticks.length) { for (const t of this.ticks) if (--t.n <= 0) t.f(); this.ticks = this.ticks.filter((t) => t.n > 0); }
    this.noteT = Math.max(0, this.noteT - dt);

    const o = this.out;
    const held = this.busy || this.holds.size > 0;
    const lookHeld = (this.busy && this.veil > 0.5) || [...this.holds].some((h) => h.look === false);
    const zs = 1 / this.zoom;
    o.forward = held ? 0 : c.forward; o.left = held ? 0 : c.left; o.up = held ? 0 : c.up;
    o.yaw = lookHeld ? 0 : c.yaw * zs; o.pitch = lookHeld ? 0 : c.pitch * zs;
    o.zoom = c.zoom; o.run = c.run; o.jump = !held && c.jump; o.gamepad = c.gamepad; o.interact = false;

    if (this.mode === 'kart') this.kartActions(dt);
  }

  private calm = false; private grace = 0; private idle = 0; private walkHint = true;
  private clearControls() {
    const c = this.ctl;
    c.forward = c.left = c.up = c.yaw = c.pitch = c.zoom = 0;
    c.run = c.jump = c.zoomHeld = c.toggleDown = false; c.toggleUp = null; c.pressed.clear();
  }

  private kartActions(dt: number) {
    const k = this.kart!, c = this.ctl;
    this.kartHintT = Math.max(0, this.kartHintT - dt);
    // Offer the hint again whenever the kart sits idle.
    this.idle = Math.hypot(k.vel.x, k.vel.z) < 0.5 && !this.race?.config.options?.autoplay ? this.idle + dt : 0;
    if (this.walkHint && this.idle > 4 && this.kartHintT < 1) this.kartHintT = 1;
    if (k.kind !== 'player' || this.busy) { this.inter.current = null; return; }
    const it = this.inter.pick(k.pos, k.heading, 'kart');
    // A tap of L3 acts at once unless there is an interaction to tell apart from stepping out.
    let toggle = c.pressed.has('toggle'), act = c.pressed.has('interact');
    if (c.toggleDown && !it) { toggle = true; this.dev.setLayout('kart'); }
    else if (c.toggleUp === 0) { if (it) act = true; else toggle = true; }
    else if (c.toggleUp === 1) toggle = true;
    if (act && it) return this.activate();
    if (toggle) {
      if (k.mode === 'water' || k.surface === 'water') {
        const s = this.world.findSpot(k.pos, 40, { up: 6, down: 4 });
        if (s) void this.walk({ pos: s.pos, heading: k.heading }, { fade: true }); else this.notify('Head closer to shore to get out');
      } else if (k.airborne || k.mode === 'respawn') this.notify('Land first to get out');
      else if (Math.hypot(k.vel.x, k.vel.z) > 9) this.notify('Slow down to get out');
      else void this.walk(undefined);
    } else if (c.pressed.has('fly')) void this.fly();
  }

  private activate() {
    const a = this.inter.activate();
    if (a) this.ctx.events.emit('explore:interact', a);
  }

  private frame(f: FrameInfo, raw: Readonly<RawInput>, cam: THREE.PerspectiveCamera) {
    if (!this.active || this.ctx.game.traversal !== this.host) return;
    const dt = f.dt, c = this.ctl, o = this.out;
    this.hintT = Math.max(0, this.hintT - dt);
    if (dt > 0) {
      if (c.zoom) this.zoom = clamp(this.zoom * (1 + 0.25 * c.zoom), 1, 3);
      if (c.zoomHeld) this.zoom = 2.2; else if (this.padZoom) this.zoom = 1;
      this.padZoom = c.zoomHeld;
    }
    if (!this.busy) {
      const p = this.mode === 'foot' ? this.walker.pos : this.mode === 'aerial' ? this.air.pos : this.focusPos;
      const it = this.inter.pick(p, this.mode === 'foot' ? this.yaw : this.camPose().yaw, this.mode);
      const mode = this.mode;
      if (c.pressed.has('interact')) { if (it) this.activate(); else o.interact = true; }
      if (c.pressed.has('land')) { if (it) this.activate(); else void this.walk(undefined, { fade: true }); }
      if (c.pressed.has('toggle')) {
        if (mode === 'foot') void this.drive();
        else if (mode === 'ride') this.rideO.leave?.();
        else if (mode === 'aerial') this.leaveAir();
      } else if (c.pressed.has('fly')) {
        if (mode === 'aerial') this.leaveAir();
        else if (mode === 'foot') {
          if (this.walker.frame) this.notify('Step off to use the aerial camera');
          else if (this.indoor > 0.4 || this.world.exclusiveAt(this.walker.pos, this.walker.frameId)) this.notify('Step outside to use the aerial camera');
          else void this.fly();
        }
      } else if (c.pressed.has('recover')) { if (mode === 'foot') this.recover(true); }
      else if (c.pressed.has('recenter') && mode === 'foot') this.lookAt({ x: p.x + forwardX(this.yaw) * 10, y: p.y + WALKER.eye, z: p.z + forwardZ(this.yaw) * 10 }, 0.4);
      else if (c.pressed.has('view') && mode === 'foot' && this.rig) this.setView(this.view === 'third' ? 'first' : 'third');
    }
    const edge = this.edge, lim = edge?.shape.mode === 'roam' ? edge.shape.bounds : null;
    this.air.edge.bounds = lim;
    this.walker.edge.bounds = this.indoor < 0.3 && !this.holds.size && !this.busy ? lim : null;
    if (this.mode === 'foot') this.stepFoot(dt, cam);
    else if (this.mode === 'aerial') { this.air.update(dt, o); this.applyAirCam(cam, dt); }
    else if (this.mode === 'ride' && this.rideT) {
      const t = this.rideT;
      t.update(f, raw, cam);
      if (this.rideT !== t) return;
      if (dt > 0) {
        const d = dist(t.focus, this.focusPos) / dt;
        if (d < 200) this.rideVel = { x: (t.focus.x - this.focusPos.x) / dt, y: (t.focus.y - this.focusPos.y) / dt, z: (t.focus.z - this.focusPos.z) / dt };
      }
      Object.assign(this.focusPos, { x: t.focus.x, y: t.focus.y, z: t.focus.z });
      const i = this.rideO.indoor;
      this.indoor = damp(this.indoor, (typeof i === 'function' ? i() : i) ?? 0, 5, dt); this.writeIndoor();
    }
    if (this.mode !== 'kart') edge?.report?.(true, this.mode === 'foot' ? this.walker.edge.warning : this.mode === 'aerial' ? this.air.edge.warning : null);
  }
  private padZoom = false;

  private leaveAir() { void (this.airReturn === 'foot' ? this.walk({ pos: v3(this.walker.pos), heading: this.yaw }, { fade: true }) : this.drive()); }

  private stepFoot(dt: number, cam: THREE.PerspectiveCamera) {
    const w = this.walker, o = this.out;
    if (this.gaze) {
      const g = this.gaze, ey = w.pos.y + WALKER.eye;
      g.t += dt;
      const k = 1 - Math.exp((-5 / g.dur) * dt);
      this.yaw += wrapAngle(headingFrom(g.target.x - w.pos.x, g.target.z - w.pos.z) - this.yaw) * k;
      this.pitch += (Math.atan2(g.target.y - ey, Math.hypot(g.target.x - w.pos.x, g.target.z - w.pos.z)) - this.pitch) * k;
      if (g.t > g.dur || (g.t > 0.2 && Math.abs(o.yaw) + Math.abs(o.pitch) > 0.03)) this.gaze = null;
    }
    this.yaw += o.yaw; this.pitch = clamp(this.pitch + o.pitch, -1.45, 1.45);
    const fx = forwardX(this.yaw), fz = forwardZ(this.yaw), lx = leftX(this.yaw), lz = leftZ(this.yaw);
    // Backing up and strafing are a touch slower than walking forward.
    // In third person the body turns to face travel, so every direction is forward.
    const third = this.view === 'third';
    const back = third || o.forward >= 0 ? 1 : 0.75, strafe = third ? 1 : 0.9;
    w.pace = third ? this.rig!.o.walkSpeed ?? null : null;
    let cap = Infinity;
    if (third && this.rig!.o.maxSpeed) try { cap = this.rig!.o.maxSpeed(); } catch { /* ignore a failing cap */ }
    w.cap = cap >= 0 ? cap : Infinity;
    w.open = this.indoor < 0.3 && !w.frame && !w.ground.space?.exclusive;
    w.canSprint = this.indoor < 0.3 && !w.frame && (third || o.forward > 0.5);
    w.update(dt, { x: fx * o.forward * back + lx * o.left * strafe, z: fz * o.forward * back + lz * o.left * strafe, run: o.run && (third || o.forward > -0.1), jump: o.jump });
    this.yaw = wrapAngle(this.yaw + w.turn);
    if (w.frame) this.blend = null;

    if (w.waiting && w.waitSeconds > 5 && !this.busy) this.recover(false);
    const sp = w.speed;
    if (dt > 0) {
      // Spring follower for stair steps with a modest lead that trims steady trailing.
      this.lag = clamp(this.lag - w.stepped, -0.5, 0.5);
      this.climb = damp(this.climb, w.grounded ? w.stepped / dt : 0, 5, dt);
      const om = 12, lead = (this.climb * 2) / om * 0.35;
      this.lag -= lead;
      const e = Math.exp(-om * dt), j = (this.lagV + om * this.lag) * dt;
      this.lagV = (this.lagV - om * j) * e; this.lag = (this.lag + j) * e + lead;
      const e2 = Math.exp(-12 * dt), j2 = (this.dipV + 12 * this.dip) * dt;
      this.dipV = (this.dipV - 12 * j2) * e2; this.dip = (this.dip + j2) * e2;

      if (w.grounded && sp > 0.3) {
        const adv = (sp * dt) / (0.75 + sp * 0.13);
        const before = Math.floor(this.stride); this.stride += adv; this.phase += adv * Math.PI;
        if (Math.floor(this.stride) !== before) this.ctx.events.emit('explore:step', { pos: v3(w.pos), surface: w.ground.surface, speed: sp, indoor: this.indoor });
      }
      this.bob = damp(this.bob, w.grounded ? clamp(sp / 5, 0, 1.2) : 0, 8, dt);
      const side = (w.vel.x * lx + w.vel.z * lz) / WALKER.runSpeed;
      this.roll = damp(this.roll, !this.calm ? side * 0.008 : 0, 6, dt);
      const ind = this.world.indoorAt(w.pos, w.frameId, w.grounded ? w.ground.space : null);
      this.indoor = Math.abs(ind - this.indoor) < 0.003 ? ind : damp(this.indoor, ind, 5, dt);
      this.writeIndoor();
      if (w.grounded) this.setSpace(w.ground.space?.id ?? null);
      this.safeClock += dt; this.prepClock -= dt;
      this.sinceRecover += dt;
      if (this.safeClock > 1 && w.grounded && !w.frame) { this.safeClock = 0; this.lastSafe = { pos: v3(w.pos), heading: this.yaw }; this.mark(); }
      if (this.prepClock < 0) { this.prepClock = 1; void this.city?.prepare(w.pos); }
    }
    Object.assign(this.focusPos, w.pos);
    this.applyFootCam(cam, dt);
  }

  private place(cam: THREE.PerspectiveCamera, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, fov: number, dt: number) {
    const b = this.blend;
    cam.position.set(x, y, z);
    if (b) {
      b.t += dt;
      const u = clamp(b.t / b.dur, 0, 1), e = u * u * (3 - 2 * u);
      cam.position.lerpVectors(b.from, cam.position, e);
      // Bow gently away from the kart body during the hand-off.
      if (b.bow) { const s = Math.sin(u * Math.PI) ** 2; cam.position.x += b.bow.x * s; cam.position.z += b.bow.z * s; }
      yaw = b.yaw + wrapAngle(yaw - b.yaw) * e; pitch = b.pitch + (pitch - b.pitch) * e; fov = b.fov + (fov - b.fov) * e;
      if (u >= 1) this.blend = null;
    }
    cam.quaternion.setFromEuler(euler.set(pitch, yaw, roll, 'YXZ'));
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  private zoomed(base: number) { return this.zoom === 1 ? base : (2 * Math.atan(Math.tan((base * Math.PI) / 360) / this.zoom) * 180) / Math.PI; }

  private applyFootCam(cam: THREE.PerspectiveCamera, dt: number, snap = false) {
    const w = this.walker, sp = w.speed, m = !this.calm ? this.bob : 0;
    const want = this.zoomed(BASE_FOV + clamp((sp - 3) * 1.3, 0, 6));
    this.fov = dt > 0 ? damp(this.fov, want, 5, dt) : this.fov;
    const sway = Math.sin(this.phase) * 0.008 * m, lift = Math.cos(this.phase * 2) * 0.012 * m;
    const e = this.eye, rig = this.rig, third = this.view === 'third';
    e.x = w.pos.x + leftX(this.yaw) * sway; e.y = w.pos.y + WALKER.eye + this.lag + lift + this.dip; e.z = w.pos.z + leftZ(this.yaw) * sway;
    if (third) { e.x = w.pos.x; e.y = w.pos.y + WALKER.eye + this.lag; e.z = w.pos.z; }
    if (third && rig!.o.follow !== false) {
      const f = this.follow;
      f.update(w.pos, this.lag, this.yaw, this.pitch, this.indoor, w.frameId, dt, snap);
      this.place(cam, f.pos.x, f.pos.y, f.pos.z, this.yaw, f.pitch, 0, this.fov, dt);
    } else this.place(cam, e.x, e.y, e.z, this.yaw, this.pitch, third ? 0 : this.roll, this.fov, dt);
    if (!rig) return;
    try { rig.fn(this.player(), cam, dt, { view: this.view, distance: dist(cam.position, e) }); }
    catch (err) {
      console.error('[explore] view rig failed', err);
      this.world.onError('view', err);
      if (this.rig === rig) this.changeView(() => { this.rig = null; });
    }
  }
  private applyAirCam(cam: THREE.PerspectiveCamera, dt: number) {
    const a = this.air;
    this.fov = damp(this.fov, this.zoomed(BASE_FOV + (this.out.run ? 5 : 0)), 4, dt);
    this.indoor = damp(this.indoor, 0, 5, dt); this.writeIndoor();
    Object.assign(this.focusPos, a.pos);
    this.place(cam, a.pos.x, a.pos.y, a.pos.z, a.yaw, a.pitch, !this.calm ? a.roll : 0, this.fov, dt);
  }

  /** After the chase camera: blend back into it and refresh the HUD. */
  lateUpdate(f: FrameInfo) {
    if (!this.active) return;
    if (this.mode === 'kart' && this.blend) {
      const cam = this.ctx.camera, p = this.camPose();
      this.place(cam, p.from.x, p.from.y, p.from.z, p.yaw, p.pitch, 0, cam.fov, f.dt);
    }
    const free = !this.ctx.game.paused && !this.ui?.capturing, on = this.ctx.params.hud && free;
    if (!free) this.dev.releaseMouse();
    this.hud.show(on);
    if (!on) return;
    const pad = this.ctl.gamepad, label = this.busy || this.blend ? null : this.inter.label();
    this.hud.setDot(this.mode === 'foot' && this.view === 'first');
    const key = this.mode === 'kart' ? (pad ? 'L3' : 'E') : pad ? 'A' : this.mode === 'aerial' ? 'Enter' : 'E';
    this.hud.setPrompt(label ? [key, label] : null);
    let hints: Hint[] = [], a = 0;
    if (this.showHints && this.veil < 0.5) {
      if (this.mode === 'kart') {
        if (this.kartHintT > 0) { a = Math.min(1, this.kartHintT); hints = [[pad ? 'L3' : 'V', 'Get out and walk'], [pad ? 'D-pad ↓' : 'O', 'Aerial camera']]; }
      } else {
        a = this.hintT > 0 ? Math.min(1, this.hintT + 0.5) : 0.7;
        const more = this.hintT > 0, K = (kb: string, gp: string) => (pad ? gp : kb);
        if (this.mode === 'foot') {
          if (more) hints.push([K('WASD', 'Left stick'), 'Walk'], [K(this.dev.locked ? 'Mouse' : 'Click + mouse', 'Right stick'), 'Look'], [K('Shift', 'RT'), 'Run'], [K('O', 'D-pad ↓'), 'Aerial camera']);
          if (more && this.rig) hints.push([K('T', 'LB'), 'Switch view']);
          hints.push([K('V', 'L3'), 'Back to kart']);
        } else if (this.mode === 'aerial') {
          if (more) hints.push([K('WASD', 'Left stick'), 'Fly'], [K('Space / Q', 'RT / LT'), 'Up / down'], [K('Shift', 'RB'), 'Faster']);
          hints.push([K('Enter', 'A'), 'Land here'], [K('V', 'L3'), 'Return']);
        } else if (this.rideO.leave) hints.push([K('V', 'L3'), this.rideO.leaveLabel ?? 'Leave']);
      }
    }
    this.hud.setHints(hints, a);
    this.hud.setNote(this.note, Math.min(1, this.noteT * 2));
  }
}
