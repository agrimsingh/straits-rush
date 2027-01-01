import * as THREE from 'three';
import { DEFAULT_WATER_Y } from '../../../../core/geo';
import type { AudioApi } from '../../../../audio/api';
import { clamp, headingFrom, wrapAngle, type Vec3 } from '../../../../core/math';
import type { FrameInfo, RaceSession, Traversal, WorldContext } from '../../../../core/world-types';
import type { ExploreService, Release } from '../../../../explore/api';
import { boxContact } from '../../../../explore/geom';
import { prewarm } from '../../../../perf/precompile';
import { yieldFrame } from '../../kit/atlas';
import { cabinOf } from './cabin';
import { approachCurve, boardingCurve, RideCamera, viewsFor } from './camera';
import { conflict, corridor } from './clearance';
import { BAGS, buildFittings } from './fittings';
import { cityGround } from './ground';
import { RideHud } from './hud';
import { setDetail } from './geo';
import { jettySteps, quaySide, type Jetty } from './jetty';
import { berthLanding, layoutSteps, shoreNear, standable, type Ground, type Layout } from './landing';
import { glassLook, signLook } from './material';
import { Models, type Model } from './models';
import { BoatPath, builtinRoute, newPose, usableRoute } from './path';
import { LANDINGS } from './routeData';
import { Signs } from './signs';
import type { BoatRoute, CrowdHandle, CrowdSpot, CrowdsService, TrafficLike } from './types';
import { DWELL, Voyage, type VoyageEvent } from './voyage';

interface Stop {
  path: BoatPath; call: number; id: string; name: string; berth: Vec3; heading: number;
  quay: Vec3; layout: Layout | null;
  art: THREE.Group | null; crowd: CrowdHandle | null; offs: Release[]; job: Generator<void, Layout | null> | null; build?: Generator<void, void> | null; ready: boolean;
}
interface VegLike { addClearance?(c: { polygon?: [number, number][]; corridor?: [number, number][]; halfWidth?: number; affects: 'understory' }): { remove(): void } }
const PACES: [number, string][] = [[-1, 'Slow'], [0, 'Cruise'], [1, 'Fast']];
interface UiLike { capturing?: boolean; announce?(t: string, s?: string): void; settings?: { reducedMotion?: boolean } }

const NEAR = 320, FAR = 400, ART = 220, FOOT_R = 7, KART_R = 70, DETAIL = 55;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class BumboatRide {
  readonly root = new THREE.Group();
  readonly paths: BoatPath[] = [];
  readonly stops: Stop[] = [];
  readonly source: 'traffic' | 'builtin';
  readonly waterY: number;
  voyage: Voyage | null = null;
  cam: RideCamera | null = null;
  /** Multiplies voyage time; for testing. */
  timeScale = 1;
  cpuMs = 0;

  private traffic: TrafficLike | undefined;
  private models: Models;
  private ground: Ground;
  private hero: Model | null = null;
  private loading: Promise<Model | null> | null = null;
  private moored: Stop | null = null;
  private signs: Signs | null = null;
  private signLook: ReturnType<typeof signLook> | null = null;
  private fittings: THREE.Group | null = null;
  private glass: THREE.Material | null = null;
  private preparing = new Set<Stop>();
  private warming: Promise<void> = Promise.resolve();
  private pace = 1; private paceHeld = true;
  private hud: RideHud | null = null;
  private offs: Release[] = [];
  private rideOffs: Release[] = [];
  private passengers: CrowdHandle | null = null;
  private zone: { off: Release; s0: number; len: number; path: BoatPath } | null = null;
  private watch = 0;
  private note = ''; private noteT = 0;
  private focus: Vec3 = { x: 0, y: 0, z: 0 };
  private busy = false; private dead = false;
  private scan = 0; private time = 0; private hintT = 0; private sideHeld = false; private legLen = 1;
  private bank = 0; private leaveAt = -1;
  private calmPref: boolean;
  private pose = newPose();
  private visited: string[] = []; private bridges: string[] = [];

  private traversal: Traversal & { audio: string } = {
    id: 'bumboat', audio: 'boat', focus: this.focus, near: 0.12,
    update: (f, _raw, cam) => this.rideFrame(f, cam),
    exit: () => this.endRide(),
  };

  constructor(private ctx: WorldContext, private ex: ExploreService, private race: RaceSession) {
    const geo = ctx.world.services.get('geo') as { waterY?: number } | undefined;
    this.waterY = typeof geo?.waterY === 'number' ? geo.waterY : DEFAULT_WATER_Y;
    this.traffic = ctx.services.get('traffic' as string) as TrafficLike | undefined;
    let routes: BoatRoute[] = [];
    try { routes = (this.traffic?.boatRoutes?.() ?? []).filter(usableRoute); } catch (e) { console.warn('[bumboat] traffic routes unavailable', e); }
    this.source = routes.length ? 'traffic' : 'builtin';
    if (!routes.length) routes = [builtinRoute(this.waterY, (x, z) => ctx.world.groundHeight(x, z))];
    for (const r of routes) {
      const p = new BoatPath(r);
      if (!p.calls.length) continue;
      this.paths.push(p);
      p.calls.forEach((c, call) => {
        if (this.stops.some((s) => s.id === c.stop.id)) return;
        const l = c.stop.landing;
        this.stops.push({ path: p, call, id: c.stop.id, name: c.stop.name, berth: c.stop.pos, heading: c.heading, quay: { x: l.x, y: Math.max(l.y, ctx.world.groundHeight(l.x, l.z)), z: l.z }, layout: null, art: null, crowd: null, offs: [], job: null, ready: !ex.prepare });
      });
    }
    this.models = new Models(this.traffic);
    this.ground = cityGround(ctx.world, race.track, (p, s) => ex.floorAt(p, s), ex.wallAt && ((p, r) => (ex.wallAt!(p, r)?.depth ?? 0) > 0.01));
    this.calmPref = ctx.params.raw.get('bob') === '0' || (!ctx.params.raw.has('bob') && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.root.name = 'bumboat-ride'; this.root.userData.perfLayer = 'interiors'; this.root.userData.surface = true;
    ctx.cityRoot.add(this.root);
    this.register();
  }

  private get ui() { return this.ctx.services.get('ui' as string) as UiLike | undefined; }
  private get crowds() { return this.ctx.services.get('crowds' as string) as CrowdsService | undefined; }
  private get calm() { return this.calmPref || !!this.ui?.settings?.reducedMotion; }
  private get instant() { return !!(this.ctx.game as { manual?: boolean }).manual; }
  get home() { return this.stops.find((s) => s.id === 'clarke-quay') ?? this.stops[0]; }
  stop(id: string) { return this.stops.find((s) => s.id === id); }
  private stopOf(path: BoatPath, call: number) { return this.stops.find((s) => s.path === path && s.call === call) ?? this.stop(path.calls[call].stop.id); }

  // ------------------------------------------------------------ registration
  private register() {
    const ex = this.ex, free = () => !this.busy && !this.voyage;
    for (const s of this.stops) {
      const pos = () => s.quay;
      this.offs.push(
        ex.addInteraction({ id: `bumboat:${s.id}`, pos, radius: FOOT_R, heightTolerance: 4, label: 'Board the bumboat', enabled: free, activate: () => void this.board(s.id) }),
        ex.addInteraction({ id: `bumboat:${s.id}:kart`, pos, radius: KART_R, heightTolerance: 12, modes: ['kart'], priority: -0.5, label: `Ride the bumboat from ${s.name}`, enabled: free, activate: () => void this.board(s.id) }),
        ex.addDestination(this.destination(`bumboat-${s.id}`, `Bumboat: ${s.name}`, s)),
      );
    }
    if (this.home) this.offs.push(ex.addDestination(this.destination('bumboat', `Bumboat ride (${this.home.name})`, this.home)));
    this.offs.push(ex.addLoader(async (p) => {
      const near = this.stops.filter((s) => dist(s.berth, p) < NEAR);
      if (!near.length) return;
      for (const s of near) if (dist(s.berth, p) < 80 || dist(s.quay, p) < 80) this.check(s);
      await this.ensureHero();
    }));
  }

  private destination(id: string, name: string, s: Stop) {
    const self = this;
    return {
      id, name, kind: 'boat',
      get pos() { return s.quay; },
      get heading() { return self.arrivalHeading(s); },
      go: () => self.arrive(s),
    };
  }

  private async arrive(s: Stop) {
    await this.ensureHero();
    if (!this.voyage) this.moor(s);
    await this.stepAshore(s, s.quay, true);
  }

  private *survey(s: Stop): Generator<void, Layout | null> {
    this.ground.reset?.();
    const o = LANDINGS[s.id], own = o && Math.hypot(o[0] - s.berth.x, o[1] - s.berth.z) < 8 ? standable(this.ground, o[2], o[3], this.waterY, false, true) : null;
    const p = own ?? berthLanding(this.ground, s.path.calls[s.call].stop.landing, s.berth, this.waterY) ?? shoreNear(this.ground, s.berth, this.waterY);
    yield;
    return p ? yield* layoutSteps(this.ground, p, s.berth, this.waterY, s.heading, !!own) : null;
  }
  private adopt(s: Stop, L: Layout | null) {
    s.job = null;
    if (L) { this.dropArt(s); s.build = null; s.layout = L; s.quay = L.stand; }
  }
  /** Load the city's collision around a stop so its survey sees the same ground every time. */
  private async prepare(s: Stop) {
    try { await this.ex.prepare?.(s.berth); } catch { /* survey what is there */ }
    s.ready = true;
  }

  /** Validate a stop's landing against the walker's floor. */
  private check(s: Stop, force = false) {
    if (s.layout && (!force || standable(this.ground, s.quay.x, s.quay.z, this.waterY, false, true))) return s.quay;
    const it = (s.layout ? null : s.job) ?? this.survey(s);
    for (;;) { const r = it.next(); if (r.done) { this.adopt(s, r.value); return s.quay; } }
  }

  private arrivalHeading(s: Stop) { return s.layout?.heading ?? headingFrom(s.berth.x - s.quay.x, s.berth.z - s.quay.z); }

  private async stepAshore(s: Stop | null, at: Vec3, faceBoat: boolean) {
    const from = { x: this.focus.x, z: this.focus.z };
    const pose = { pos: { ...at }, heading: 0 };
    const aim = () => { pose.heading = faceBoat && s ? this.arrivalHeading(s) : wrapAngle(headingFrom(from.x - pose.pos.x, from.z - pose.pos.z) + 1.9); };
    aim();
    const opts = {
      fade: true, pitch: faceBoat ? s?.layout?.pitch ?? -0.2 : -0.05,
      before: async () => { if (s) { if (!s.layout) await this.prepare(s); pose.pos = { ...this.check(s, true) }; aim(); if (faceBoat && s.layout) opts.pitch = s.layout.pitch; } },
    };
    await this.ex.walk(pose, opts);
  }

  // ------------------------------------------------------------ models
  private ensureHero() {
    if (this.hero) return Promise.resolve(this.hero);
    return (this.loading ??= this.ctx.track((async () => {
      try {
        const m = await this.models.create();
        if (this.dead) { m.dispose(); return null; }
        m.root.visible = false;
        try { this.fit(m); } catch (err) { console.warn('[bumboat] fittings skipped', err); }
        try { await prewarm(m.root, { timeoutMs: 1500 }); } catch { /* compiled on first draw */ }
        if (this.dead) { m.dispose(); return null; }
        this.root.add(m.root); this.hero = m;
        return m;
      } catch (e) { console.error('[bumboat] model failed', e); return null; } finally { this.loading = null; }
    })()));
  }

  private place(x: number, z: number, h: number, speed: number) {
    const m = this.hero!;
    m.root.position.set(x, this.waterY, z);
    m.root.rotation.set(0, h, this.bank, 'YXZ');
    m.root.updateMatrixWorld(true);
    m.update(this.time, speed, this.ctx.env.night, this.calm && !!this.voyage);
    m.root.updateMatrixWorld(true);
  }

  private moor(s: Stop) {
    this.moored = s; this.bank = 0;
    if (!this.hero) return;
    this.hero.root.visible = true;
    this.place(s.berth.x, s.berth.z, s.heading, 0);
  }

  private get art() {
    if (!this.signs) {
      this.signs = new Signs(this.stops.map((q) => ({ id: q.id, name: q.name, route: q.path.calls.map((c) => c.stop.name) })));
      this.signLook = signLook(this.signs.texture);
    }
    return this.signs;
  }

  private meshes(g: { body: THREE.BufferGeometry | null; text: THREE.BufferGeometry | null; glass?: THREE.BufferGeometry | null }, shadow: boolean) {
    const grp = new THREE.Group();
    if (g.body) { const m = new THREE.Mesh(g.body, this.models.material.mat); m.receiveShadow = true; m.castShadow = shadow; if (shadow) m.userData.shadowCascades = 1; grp.add(m); }
    if (g.text) { const m = new THREE.Mesh(g.text, this.signLook!.mat); m.receiveShadow = true; grp.add(m); }
    if (g.glass) { const m = new THREE.Mesh(g.glass, (this.glass ??= glassLook())); m.userData.nearOnly = true; grp.add(m); }
    return grp;
  }
  /** Full relief near the camera, a lighter cut of the same mesh beyond. Cabin detail shows aboard or close alongside. */
  private detail(g: THREE.Object3D | null, d: number, range = DETAIL) {
    if (!g) return;
    const was = g.userData.near as boolean | undefined, near = d < range + (was ? 8 : 0);
    if (was === near) return;
    g.userData.near = near;
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.userData.nearOnly) m.visible = near; else setDetail(m.geometry, near); });
  }

  private fit(m: Model) {
    const c = cabinOf(m.data);
    if (!c) return;
    const eyes = [1, -1].flatMap((o) => viewsFor(m.data, o)).filter((v) => !v.outside).map((v) => v.eye);
    this.fittings = this.meshes(buildFittings(this.art, c, eyes), false);
    this.fittings.name = 'bumboat-fittings';
    m.hull.add(this.fittings);
  }

  /** Builds a stop's furniture a slice per frame. */
  private *buildArt(s: Stop): Generator<void, void> {
    const L = s.layout, g = new THREE.Group();
    if (L) {
      let j: Jetty = { body: null, text: null, glass: null, solids: [] };
      try { const it = jettySteps(this.art, s.id, L); yield; j = yield* it; } catch (err) { console.warn('[bumboat] jetty skipped', err); }
      yield;
      g.add(this.meshes(j, true));
      g.position.set(L.stand.x, L.stand.y, L.stand.z);
      const veg = this.ctx.services.get('vegetation' as string) as VegLike | undefined;
      for (const [i, q] of j.solids.entries()) {
        const c = Math.cos(q.h), sn = Math.sin(q.h);
        const ring = (m: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = a * (q.hw + m), z = b * (q.hd + m); return [q.x + x * c + z * sn, q.z - x * sn + z * c] as [number, number]; });
        s.offs.push(this.ex.addSpace({ id: `bumboat:${s.id}:${i}`, ring: ring(1), minY: q.y - 1, maxY: q.y + 3, groundAt: () => null, wallAt: (p, r) => boxContact(p.x, p.z, r, q.x, q.z, q.hw, q.hd, q.h) }));
        try { const h = veg?.addClearance?.({ polygon: ring(0.4), affects: 'understory' }); if (h) s.offs.push(() => h.remove()); } catch { /* optional */ }
        // Keep shrubs out of the arrival view.
        try { const h = veg?.addClearance?.({ corridor: [[L.stand.x, L.stand.z], [q.x, q.z]], halfWidth: 1.2, affects: 'understory' }); if (h) s.offs.push(() => h.remove()); } catch { /* optional */ }
      }
    }
    s.art = g;
    // Keep the stop out of the scene until its shaders are compiled, so first sight does not stall a frame.
    const show = () => { if (s.art === g && !this.dead) this.root.add(g); };
    if (!g.children.length) show();
    else {
      g.updateMatrixWorld(true);
      this.warming = prewarm(g, { timeoutMs: 1500 }).catch(() => null).then(show);
      void this.ctx.track(this.warming);
    }
    const cr = this.crowds;
    if (cr && L?.wait.length) {
      const spots: CrowdSpot[] = L.wait.map((p, i) => ({ pos: { x: p.x, y: p.y, z: p.z }, heading: p.h + (i === 0 && L.sign?.kiosk ? 0 : (i - 1) * 0.4), pose: i === 0 && L.sign?.kiosk ? 'wait' : ['photo', 'wait', 'phone'][i % 3] }));
      try { s.crowd = cr.place({ id: `interiors:bumboat-${s.id}`, owner: 'interiors', count: spots.length, style: 'tourist', spots, radius: 90 }); } catch { /* optional */ }
    }
  }

  private dropArt(s: Stop) {
    if (s.art) { s.art.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); s.art.removeFromParent(); s.art = null; }
    s.offs.splice(0).forEach((f) => f());
    s.crowd?.release(); s.crowd = null;
  }

  private dropZone() { this.zone?.off(); this.zone = null; }

  /**
   * Clear ambient boats from the path ahead, only once one is about to foul it.
   * Each change to traffic's zones costs several milliseconds, so zones are long and rare.
   */
  private keepClear(path: BoatPath, s: number, from: number, to: number, extra: number) {
    const t = this.traffic;
    if (!t?.suppress || !t.near) return;
    const z = this.zone;
    if (z && z.path === path) { const d = path.delta(z.s0, s); if (d >= 0 && d + to <= z.len) return; }
    const p = path.pose(s + (from + to) / 2, this.pose);
    try {
      if (conflict(path, s, from, to, t.near(p.x, p.z, (to - from) / 2 + 20, 'boat')) === null) return;
      const len = Math.min(path.length * 0.5, to - from + extra), s0 = s + from;
      const off = t.suppress('bumboat', { ring: corridor(path, s0, s0 + len, 2), minY: this.waterY + 0.5, maxY: this.waterY + 1.5 });
      z?.off();
      this.zone = { off, s0: path.wrap(s0), len, path };
    } catch { /* optional */ }
  }
  private clearAhead() {
    const v = this.voyage;
    if (v) this.keepClear(v.path, v.s, -20, 60 + v.v * 8, 350);
  }

  // ------------------------------------------------------------ boarding and leaving
  async board(id: string, opts: { instant?: boolean } = {}) {
    const s = this.stop(id);
    if (!s || this.busy || this.voyage || this.dead) return;
    this.busy = true;
    try {
      const m = await this.ensureHero();
      if (!m || this.dead || !this.ex.active) { if (!m) this.ex.notify('The bumboat is not running right now'); return; }
      const fromKart = this.ex.mode === 'kart', cam = this.ctx.camera;
      if (fromKart) { const k = this.race.sim.karts[this.race.focus]; this.ctx.game.teleport(k.id, { pos: { ...k.pos }, heading: k.heading }); }
      const views = viewsFor(m.data, -quaySide(s.berth, s.heading, s.quay));
      let curve: THREE.CatmullRomCurve3 | null = null, target: THREE.Vector3 | undefined;
      if (!opts.instant && !fromKart && !this.instant && !this.calm && dist(cam.position, s.berth) < 32) {
        this.moor(s);
        const y = this.ex.player().pos.y;
        const land = (x: number, z: number) => { const f = this.ground.floor({ x, y, z }, 0.5); return !!f && f.surface !== 'water' && f.y > y - 1; };
        for (const route of [0, 1]) {
          curve = boardingCurve(m.data, m.hull.matrixWorld, cam.position, views[0].eye, y, land, route);
          if (!curve || this.clearPath(curve, s)) break;
          curve = null;
        }
        // From ahead of the boat, or with the way astern blocked, drift toward it and fade into the seat.
        for (let route = 0; !curve && route < 2; route++) {
          curve = approachCurve(m.hull.matrixWorld, cam.position, route);
          if (curve && this.clearPath(curve, s, false)) target = new THREE.Vector3(0, 1.4, 0).applyMatrix4(m.hull.matrixWorld);
          else curve = null;
        }
      }
      const glide = !!curve;
      const start = () => {
        if (this.dead) return;
        this.moor(s);
        this.voyage = new Voyage(s.path, s.call, (e) => this.onVoyage(e));
        this.cam = new RideCamera(views, (x, z) => (this.ground.wet ? this.ground.wet(x, z) : true));
        Object.assign(this.focus, { x: s.berth.x, y: this.waterY + (m.data.deckY ?? 0.4), z: s.berth.z });
        this.visited = []; this.bridges = []; this.noteT = 0; this.hintT = 12; this.sideHeld = true; this.pace = 1; this.paceHeld = true; this.leaveAt = -1;
        if (curve) this.cam.board(cam, curve, target);
        this.sound('step.wood', 0.7); this.sound('step.wood', 0.6, 0.45);
        this.ex.ride(this.traversal, { leave: () => void this.leave(), leaveLabel: 'Leave boat' });
        this.rideOffs.push(this.ex.addInteraction({
          id: 'bumboat:stop', pos: () => this.focus, radius: 30, heightTolerance: 20, modes: ['ride'],
          enabled: () => !!this.voyage && this.voyage.call >= 0 && !this.busy && !this.cam?.gliding,
          label: () => this.label(), activate: () => this.act(),
        }));
        this.detail(this.fittings, 0);
        this.seatPassengers();
        this.clearAhead();
        this.hud ??= new RideHud(this.ctx.ui);
        if (!glide) this.cut();
        this.cam.update(cam, 0, { yaw: 0, pitch: 0, zoom: 0 }, m.root, m.hull, s.heading, 0);
      };
      if (glide || opts.instant) start(); else await this.ex.fade(start);
    } finally { this.busy = false; }
  }

  /** True when the glide stays clear of buildings, trees and the stop's own furniture. */
  private clearPath(c: THREE.CatmullRomCurve3, s: Stop, aboard = true) {
    const p = new THREE.Vector3(), n = 40;
    const end = aboard ? c.points[c.points.length - 7] : null;
    for (let i = 1; i <= n; i++) {
      c.getPointAt(i / n, p);
      if (end && dist(p, end) < 1.5) break;
      const q = s.layout?.sign, ring = s.layout?.ring;
      if (q && p.y < q.y + 3.3 && boxContact(p.x, p.z, 0.35, q.x, q.z, q.kiosk ? 1.7 : 0.5, q.kiosk ? 1.0 : 0.2, q.h)) return false;
      if (ring && p.y < ring.y + 2.2 && dist(p, ring) < 0.9) return false;
      if (this.ground.solid?.(p) || this.ground.clutter?.(p, 0.1)) return false;
    }
    return true;
  }

  private sound(cue: string, volume: number, delay = 0) {
    try { const a = this.ctx.services.get('audio' as string) as Partial<AudioApi> | undefined; if (a?.has?.(cue)) a.play?.(cue, { volume, delay }); } catch { /* optional */ }
  }

  private cut() {
    this.cam?.cut();
    (this.ctx.services.get('render' as string) as { pipeline?: { post?: { resetHistory?(): void } } } | undefined)?.pipeline?.post?.resetHistory?.();
  }

  private seatPassengers() {
    const cr = this.crowds, m = this.hero, seats = m?.data.seats;
    if (!cr || !m || !seats || !this.cam) return;
    const eyes = this.cam.views.filter((v) => !v.outside);
    // Leave the seats around the rider empty and spread the rest through the cabin.
    const e0 = eyes[0].eye;
    const cab = cabinOf(m.data), bay = cab ? (cab.z1 - cab.z0) / cab.bays : 1.2;
    const spots: CrowdSpot[] = seats.filter((s, i) => !eyes.some((v) => v.seat === i || Math.hypot(s.pos.x - v.eye.x, s.pos.z - v.eye.z) < (v.seat < 0 ? (cab ? 1.5 : 3.2) : 1.25) || (v === eyes[1] && cab && s.pos.x * v.eye.x > 0 && s.pos.z < v.eye.z && s.pos.z > v.eye.z - 2))
      // Keep the line of sight ahead of the rider open and the benches with belongings free.
      && !(s.pos.z > e0.z - 2 && s.pos.z < e0.z + 2 && s.pos.x * e0.x > 0) && Math.abs(s.pos.z - e0.z) > 0.8
      && !(cab?.kind === 'traffic' && BAGS.some(([x, r]) => Math.hypot(s.pos.x - x, s.pos.z - cab.z0 - (r + 1.55) * bay) < 0.3)))
      // Passengers across the aisle ahead and behind, and the rest spread through the cabin, as in photographs taken aboard.
      .map((s, i) => ({ s, k: (i * 0.618) % 1 + (s.pos.z < e0.z - 0.8 ? -2 : s.pos.z < e0.z + 2 ? -1 : 0) })).sort((a, b) => a.k - b.k).slice(0, 9)
      .map(({ s }, i) => ({ pos: { ...s.pos }, heading: s.heading, pose: i % 4 === 1 ? 'sitphone' : 'sit', seatHeight: s.seatHeight ?? 0.45 }));
    try { this.passengers = cr.place({ id: 'interiors:bumboat-passengers', owner: 'interiors', count: spots.length, style: 'tourist', indoor: true, lighting: { indoor: 0, skyVis: 0.75 }, parent: m.hull, spots, radius: 60, seed: 7 }); } catch { /* optional */ }
  }

  private label() {
    const v = this.voyage!, n = v.current.stop.name;
    return v.phase === 'docked' ? `Get off at ${n}` : v.requested ? `Stay aboard past ${n}` : v.remaining > DWELL.approach ? `Ask to stop at ${n}` : `Get off at ${n}`;
  }
  private act() {
    const v = this.voyage; if (!v || this.busy) return;
    if (v.phase === 'docked') void this.leave();
    else this.say(v.toggleRequest() ? 'You will get off here' : 'Staying aboard');
  }

  private onVoyage(e: VoyageEvent) {
    const v = this.voyage; if (!v) return;
    const name = (c: number) => v.path.calls[c].stop.name;
    switch (e.type) {
      case 'depart': this.legLen = Math.max(1, v.remaining); break;
      case 'approach': if (this.legLen > 400) this.hintT = Math.max(this.hintT, 5); break;
      case 'arrive':
        this.visited.push(v.path.calls[e.call].stop.id);
        if (v.requested) this.leaveAt = 0.8;
        else this.announce(name(e.call), 'Bumboat stop');
        break;
      case 'bridge': this.bridges.push(e.name); this.announce(e.name); break;
      case 'end': setTimeout(() => { if (this.voyage === v) void this.skip(); }, 0); break;
    }
  }
  private announce(t: string, sub?: string) {
    const ui = this.ui;
    if (ui?.announce) { try { ui.announce(t, sub); return; } catch { /* fall through */ } }
    this.say(t);
  }
  private say(t: string) { this.note = t; this.noteT = 2.5; }

  async skip(call?: number) {
    const v = this.voyage;
    if (!v || this.busy || this.leaveAt >= 0 || !v.plan(call)) return;
    this.busy = true;
    this.noteT = 0;
    let sight = '';
    try {
      await this.ex.fade(async () => {
        if (this.voyage !== v) return;
        const was = v.call, p = v.skip(call); this.noteT = 0; this.bank = 0;
        if (p?.kind === 'sight') sight = p.sight.name;
        if (v.call !== was || this.legLen < v.remaining) this.legLen = Math.max(1, v.remaining);
        this.sync(0); this.clearAhead(); this.cut();
        this.cam!.update(this.ctx.camera, 0, { yaw: 0, pitch: 0, zoom: 0 }, this.hero!.root, this.hero!.hull, v.pose.heading, v.v);
        if (!this.instant) await Promise.race([this.ctx.streamer.settle(2500), new Promise((r) => setTimeout(r, 2600))]).catch(() => {});
      });
    } finally { this.busy = false; }
    if (sight && this.voyage === v) { this.announce(sight); this.hintT = Math.max(this.hintT, 5); }
  }

  private skipLabel() {
    const v = this.voyage!, p = v.plan();
    if (!p) return '';
    return p.kind === 'sight' ? `Skip to ${p.sight.name}` : p.kind === 'berth' ? `Go straight to ${v.current.stop.name}` : `Skip to ${v.path.calls[p.call].stop.name}`;
  }

  /** Leave at the current berth, or from mid-river onto the nearest safe quay. */
  async leave() {
    const v = this.voyage;
    if (!v || this.busy) return;
    this.busy = true;
    try {
      let s: Stop | null = v.phase === 'docked' ? this.stopOf(v.path, v.call) ?? null : null, at: Vec3 | null = s?.quay ?? null;
      if (!s) {
        const here = { x: v.pose.x, z: v.pose.z };
        const nearest = [...this.stops].sort((a, b) => dist(a.quay, here) - dist(b.quay, here))[0];
        const shore = shoreNear(this.ground, here, this.waterY);
        if (shore && dist(shore, here) + 30 < dist(nearest.quay, here)) at = shore; else { s = nearest; at = nearest.quay; }
      }
      await this.stepAshore(s, at!, false);
    } finally { this.busy = false; }
  }

  private endRide() {
    const v = this.voyage;
    if (!v) return;
    this.voyage = null; this.cam = null; this.leaveAt = -1;
    this.rideOffs.splice(0).forEach((f) => f());
    this.passengers?.release(); this.passengers = null;
    this.dropZone();
    this.hud?.show(false); this.hud?.veil(0);
    const here = { x: v.pose.x, z: v.pose.z };
    const s = v.phase === 'docked' ? this.stopOf(v.path, v.call) : [...this.stops].sort((a, b) => dist(a.berth, here) - dist(b.berth, here))[0];
    if (s && !this.dead) this.moor(s);
    this.scan = 0;
  }

  // ------------------------------------------------------------ per frame
  private sync(dt: number) {
    const v = this.voyage!;
    const want = this.calm ? 0 : clamp(-v.pose.curv * v.v * 0.06, -0.015, 0.015);
    this.bank = dt > 0 ? this.bank + (want - this.bank) * (1 - Math.exp(-1.5 * dt)) : want;
    this.place(v.pose.x, v.pose.z, v.pose.heading, v.v);
    this.focus.x = v.pose.x; this.focus.z = v.pose.z; this.focus.y = this.waterY + (this.hero!.data.deckY ?? 0.4);
    if (this.cam) {
      let gap = 60;
      for (const c of v.path.crossings) gap = Math.min(gap, Math.abs(v.path.delta(v.s, c.s)));
      this.cam.roof = 0.3 + 5.7 * clamp((gap - 30) / 30, 0, 1);
    }
  }

  private rideFrame(f: FrameInfo, camera: THREE.PerspectiveCamera) {
    const v = this.voyage, c = this.cam, m = this.hero;
    if (!v || !c || !m) return;
    const t0 = performance.now(), dt = f.dt, i = this.ex.input();
    if (dt > 0) {
      this.time += dt;
      v.hold = c.gliding || this.busy || this.leaveAt >= 0;
      // Each push forward or back steps the cruising pace, which then holds.
      const push = Math.abs(i.forward) > 0.6 && Math.abs(i.forward) > Math.abs(i.left) ? Math.sign(i.forward) : 0;
      if (push && !this.paceHeld && !c.gliding && !this.busy) {
        this.pace = clamp(this.pace + push, 0, 2); this.say(`${PACES[this.pace][1]} speed`); this.hintT = Math.max(this.hintT, 3);
      }
      if (push) this.paceHeld = true; else if (Math.abs(i.forward) < 0.3) this.paceHeld = false;
      const throttle = i.run ? 1 : PACES[this.pace][0];
      if (!this.busy) for (let k = 0, n = Math.max(1, Math.ceil(this.timeScale)); k < n; k++) v.update((dt * this.timeScale) / n, throttle);
      const side = Math.abs(i.left) > 0.6 && Math.abs(i.left) > Math.abs(i.forward);
      if (side && !this.sideHeld && !c.gliding && !this.busy) { c.setView(c.view + (i.left > 0 ? -1 : 1)); this.cut(); this.say(c.current.name); this.hintT = Math.max(this.hintT, 3); }
      if (side) this.sideHeld = true; else if (Math.abs(i.left) < 0.3) this.sideHeld = false;
      if (i.jump && !c.gliding) void this.skip();
      // Wait out any fade in progress; leaving is refused while busy.
      if (this.leaveAt >= 0 && !this.busy && (this.leaveAt -= dt) < 0) {
        this.leaveAt = -1;
        void this.leave().then(() => { if (this.voyage === v) this.leaveAt = 1; });
      }
      this.hintT = Math.max(0, this.hintT - dt);
      this.noteT -= dt;
      this.sync(dt);
      if ((this.watch -= dt) <= 0) { this.watch = 0.5; this.clearAhead(); }
    }
    c.update(camera, dt, i, m.root, m.hull, v.pose.heading, v.v);
    if (c.jumped) this.cut();
    this.hud?.veil(c.veil);
    this.drawHud(i.gamepad);
    this.cpuMs += (performance.now() - t0 - this.cpuMs) * 0.05;
  }

  private drawHud(pad: boolean) {
    const v = this.voyage!, h = this.hud; if (!h) return;
    h.show(!this.cam!.gliding && this.ctx.params.hud && !this.ctx.game.paused && !this.ui?.capturing);
    const docked = v.phase === 'docked', N = v.path.calls.length;
    const next = v.path.calls[(v.call + 1) % N].stop.name;
    const d = v.remaining, far = d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(d / 10) * 10)} m`;
    h.set({
      kicker: docked ? 'Now at' : v.requested ? 'Getting off at' : 'Next stop',
      title: v.call < 0 ? v.path.name : v.current.stop.name,
      sub: this.noteT > 0 ? this.note : docked ? (v.requested ? 'Arrived' : `Next: ${next}`) : `${far} · ${Math.round(v.v * 3.6)} km/h${this.pace === 1 ? '' : ` · ${PACES[this.pace][1]}`}`,
      stops: N, at: v.call, fill: docked ? 1 : 1 - d / Math.max(this.legLen, d), requested: v.requested,
    });
    h.setKeys(pad, this.hintT > 0 || docked ? 1 : 0, this.skipLabel());
  }

  update(f: FrameInfo) {
    if (this.dead) return;
    if (!this.voyage) {
      this.time += f.dt;
      if (this.hero?.root.visible && this.moored && f.dt > 0) this.place(this.moored.berth.x, this.moored.berth.z, this.moored.heading, 0);
    }
    if (f.dt <= 0 || (this.scan -= f.dt) > 0) return;
    this.scan = 0.5;
    this.refresh(f.focus);
  }

  refresh(p: Vec3) {
    if (this.signLook) { this.signLook.setNight(this.ctx.env.night); this.models.material.setNight(this.ctx.env.night); }
    let best: Stop | null = null, bd = Infinity, built = false;
    for (const s of this.stops) {
      const d = Math.min(dist(s.berth, p), dist(s.quay, p));
      if (d < bd) { bd = d; best = s; }
      if (d < ART && !s.layout && !s.ready) {
        if (!this.preparing.has(s)) { this.preparing.add(s); void this.prepare(s).then(() => { this.preparing.delete(s); this.scan = 0; }); }
      } else if (d < ART && !s.art && !built) {
        built = true; this.scan = 0.001;
        if (!s.layout) {
          // Spread the search over several frames.
          const it = (s.job ??= this.survey(s)), t0 = performance.now();
          for (;;) { const r = it.next(); if (r.done) { this.adopt(s, r.value); break; } if (performance.now() - t0 > 3) break; }
          continue;
        }
        if ((s.build ??= this.buildArt(s)).next().done) s.build = null;
      }
      else if (d > ART + 60 && s.art) this.dropArt(s);
      if (s.art && s.layout) { const at = s.layout.sign ?? s.layout.ring ?? s.quay; this.detail(s.art, Math.min(dist(at, p), dist(at, this.ctx.camera.position))); }
    }
    if (this.hero) this.detail(this.fittings, this.voyage ? 0 : Math.min(dist(this.hero.root.position, p), dist(this.hero.root.position, this.ctx.camera.position)), 10);
    if (this.voyage || this.busy || !best) return;
    if (bd > FAR) { if (this.hero) this.hero.root.visible = false; this.dropZone(); return; }
    if (bd > NEAR && !this.hero?.root.visible) return;
    if (!this.hero) { void this.ensureHero().then(() => { this.scan = 0; }); return; }
    // The waiting boat moves to whichever jetty the player is heading for.
    const cur = this.moored;
    if (!cur || !this.hero.root.visible || (cur !== best && bd < 45 && dist(cur.quay, p) > bd + 15)) this.moor(best);
    const m = this.moored!;
    if (this.zone && (cur !== m || this.zone.path !== m.path)) this.dropZone();
    this.keepClear(m.path, m.path.calls[m.call].s, -40, 40, 0);
  }

  /** Debug and test surface. */
  debug() {
    return {
      state: () => {
        const v = this.voyage;
        return { source: this.source, riding: !!v, busy: this.busy, moored: this.moored?.id ?? null, visible: !!this.hero?.root.visible, shared: this.hero?.shared ?? null,
          view: this.cam?.current.name ?? null, look: this.cam?.yaw ?? 0, phase: v?.phase, stop: v && v.call >= 0 ? v.current.stop.id : null, s: v?.s, speed: v?.v, remaining: v?.remaining,
          requested: v?.requested, pace: PACES[this.pace][1], note: this.noteT > 0 ? this.note : '', skipTo: v ? this.skipLabel() : '', zoom: this.cam?.zoom, gliding: !!this.cam?.gliding, pos: { ...this.focus }, heading: v?.pose.heading, visited: [...this.visited], bridges: [...this.bridges], cpuMs: this.cpuMs, clearing: !!this.zone };
      },
      stops: () => this.stops.map((s) => ({ id: s.id, name: s.name, route: s.path.id, call: s.call, s: s.path.calls[s.call].s, berth: s.berth, heading: s.heading, quay: this.check(s, true), valid: !!s.layout, sign: s.layout?.sign ?? null, ring: s.layout?.ring ?? null, look: s.layout ? [s.layout.heading, s.layout.pitch] : null })),
      sights: () => this.paths.flatMap((p) => p.sights.map((c) => ({ route: p.id, ...c }))),
      crossings: () => this.paths.flatMap((p) => p.crossings.map((c) => ({ route: p.id, ...c }))),
      board: (id: string) => this.board(id, { instant: true }),
      skip: (id?: string) => this.skip(id ? this.stop(id)?.call : undefined),
      leave: () => this.leave(),
      place: (s: number, speed = 6) => { if (this.voyage) { this.voyage.place(s, speed); this.legLen = this.voyage.remaining; this.sync(0); this.clearAhead(); this.cut(); } },
      view: (i: number, yaw = 0, pitch?: number) => { if (this.cam) { this.cam.setView(i); this.cam.yaw = yaw; if (pitch !== undefined) this.cam.pitch = pitch; } },
      speed: (k: number) => { this.timeScale = k; },
      refresh: async (x: number, z: number) => { await this.ensureHero(); for (const s of this.stops) if (dist(s.berth, { x, z }) < ART) { await this.prepare(s); this.check(s); }
        for (let i = 0; i < 40; i++) { this.refresh({ x, y: 0, z }); await yieldFrame(); } await this.warming; },
    };
  }

  dispose() {
    this.dead = true;
    this.endRide();
    this.offs.splice(0).forEach((f) => f());
    for (const s of this.stops) this.dropArt(s);
    this.dropZone();
    this.fittings?.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.fittings = null;
    this.hero?.dispose(); this.hero = null;
    this.models.dispose(); this.signs?.texture.dispose(); this.signLook?.mat.dispose(); this.glass?.dispose();
    this.hud?.dispose(); this.root.removeFromParent();
  }
}
