/** Runtime glue shared by the city system and the service sandbox. */
import * as THREE from 'three';
import { shadowReceiveOn } from '../../../render/lighting/sun/receive';
import { hashString } from '../../../core/rng';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { worldClock } from '../../../sim/world';
import { Edge } from './network';
import type { CrowdEvents, CrowdSpot, CrowdsService } from '../api';
import { CLIPS, STYLES, styleIndex, type CrowdRenderer, type CrowdRendererFactory, type CrowdRenderFrame } from '../shared/contract';
import { clearsFor, corridorFor } from './clearance';
import { CrowdSim, type TrafficLike } from './crowd';
import { headingOf } from './geom';
import { Occupancy, onlookersOver, type OnlookerSite } from './onlookers';
import { SceneFloor } from './scenefloor';
import { ROAD } from './raster';
import { routeHints } from './routehints';
import { SignShadow } from './crowdplan';
import { tileKey } from './network';
import { OWN, keenLook, tintSpectators, type KitArea } from './spectators';
import { inMask } from '../../../core/masks';
import { refillStand, type StandArea } from './stands';
import { CityStream, type StreamLease } from './stream';


/** The renderer drawing each world's crowds, for layers that wrap it for one race. */
export const crowdRenderers = new WeakMap<WorldContext, CrowdRenderer>();
/** The host of each world's crowds, for layers that read where people may stand. */
export const crowdHosts = new WeakMap<WorldContext, CrowdHost>();

const factories = import.meta.glob<{ createCrowdRenderer?: CrowdRendererFactory }>('../people/index.ts');

const looks = import.meta.glob<{ makeLook?: (seed: number, style: number, body: number, fan?: boolean) => { top: number; idle?: number; phase?: number; carry?: boolean } }>('../people/looks.ts');

const views = import.meta.glob('../../../tracks/*/view.ts');

const FLOOD = 0.42;
interface KitLike { spectators?: KitArea[]; layers?: Record<string, THREE.Object3D[]>; group?: THREE.Object3D; madeGround?: (x: number, z: number) => number }
interface ExploreLike { mode?: string; player?(): { pos: { x: number; y: number; z: number }; vel?: { x: number; z: number } } }
interface Pass { ax: number; az: number; y: number; bx: number; bz: number; speed: number; t: number; len: number; loop: boolean; delay: number; mesh: THREE.Object3D }

export class CrowdHost {
  readonly sim: CrowdSim;
  renderer: CrowdRenderer | null = null;
  readonly root = new THREE.Group();
  stream: CityStream | null = null;
  rendererKind = 'none';
  private frame: CrowdRenderFrame;
  private dir = new THREE.Vector3();
  private pass: Pass | null = null;
  private loading: Promise<void> | null = null;
  private maskV = -1;
  private lastMs = 0; maxMs = 0;
  focusOverride: { x: number; y: number; z: number } | null = null;
  onWarm: (() => void) | null = null;
  goto: (id: string) => unknown = () => false;
  disposed = false;
  private wasOn = true;

  constructor(readonly ctx: WorldContext, opts: { ground?: (x: number, z: number) => number } = {}) {
    const seed = ctx.params.seed;
    this.sim = new CrowdSim({
      seed: typeof seed === 'number' ? seed : hashString(String(seed ?? 1)), capacity: 2048, tier: ctx.quality.level,
      ground: opts.ground ?? ((x, z) => ctx.world.groundHeight(x, z)), clock: worldClock,
      emit: (t: keyof CrowdEvents, p) => ctx.events.emit(t as any, p),
    });
    // Room for the fuller crowds of the high tiers, also when quality is raised later.
    this.sim.growBuffer(3072);
    const scale = Number(ctx.params.raw.get('crowdScale'));
    if (ctx.params.raw.has('crowdScale') && Number.isFinite(scale)) this.sim.ambientScale = scale;
    this.root.name = 'crowds'; this.root.userData.perfLayer = 'crowds';
    (ctx.inCity ? ctx.cityRoot : ctx.scene).add(this.root);
    this.frame = { time: 0, dt: 0, camera: ctx.camera, budget: 1, rain: 0, indoor: 0 };
    ctx.services.provide('crowds', this.sim.service satisfies CrowdsService);
    crowdHosts.set(ctx, this);
    ctx.track(this.loadRenderer());
  }

  place(inCity: boolean) {
    const p = inCity ? this.ctx.cityRoot : this.ctx.scene;
    if (this.root.parent !== p) p.add(this.root);
  }

  private async loadRenderer() {
    const load = Object.values(factories)[0];
    let r: CrowdRenderer | null = null;
    if (load && this.ctx.params.raw.get('crowdDebug') !== '1') {
      try {
        const f = (await load()).createCrowdRenderer;
        if (f) { r = await f(this.ctx, { capacity: this.sim.buf.capacity }); this.rendererKind = 'people'; }
        const mk = (await Object.values(looks)[0]?.().catch(() => null))?.makeLook;
        if (mk) { let idle = 0, keen = false; tintSpectators((seed, style, body) => { const l = mk(seed, style, body, true); idle = l.idle ?? seed % 10; keen = !l.carry && l.phase !== undefined && keenLook(l.phase, idle); return l.top; }, () => idle, () => keen); }
      } catch (err) { console.warn('[crowds] renderer failed; crowds stay hidden', err); return; }
    }
    if (!r) { r = (await import('../shared/debugRenderer')).createDebugCrowdRenderer(this.sim.buf.capacity); this.rendererKind = 'debug'; }
    if (this.disposed) { r.dispose(); return; }
    r.object.userData.perfLayer = 'crowds';
    crowdRenderers.set(this.ctx, r);
    r.setQuality(this.ctx.quality);
    this.renderer = r; this.root.add(r.object);
    this.draw(this.frame.time, 0);
  }

  expose(extra: Record<string, unknown> = {}) {
    const sim = this.sim;
    (window as any).__crowds = {
      service: sim.service,
      stats: () => ({ ...sim.stats(), ...sim.census(), renderer: this.rendererKind, source: sim.city?.src.origin ?? 'none', tiles: sim.city?.tiles.size ?? 0, maxMs: this.maxMs, prepMs: this.prepMs, maxSliceMs: this.stream?.maxSlice ?? 0, hour: sim.hour, racing: sim.racing }),
      goto: (id: string) => this.goto(id),
      hotspots: () => [],
      sample: (n = 10) => {
        const b = sim.buf, out = [], stride = Math.max(1, Math.floor(b.count / Math.max(1, n)));
        for (let i = 0; i < b.count && out.length < n; i += stride) out.push({ uid: b.uid[i], x: +b.x[i].toFixed(2), y: +b.y[i].toFixed(2), z: +b.z[i].toFixed(2), heading: +b.heading[i].toFixed(3), speed: +b.speed[i].toFixed(2), travel: +b.travel[i].toFixed(3), clip: CLIPS[b.clip[i]], style: STYLES[b.style[i]], body: b.body[i], flags: b.flags[i], zone: b.zone[i], fade: +b.fade[i].toFixed(2) });
        return out;
      },
      kartPass: (a: [number, number], b: [number, number], speed = 10, opts: { loop?: boolean; y?: number; delay?: number } = {}) => this.kartPass(a, b, speed, opts),
      stopKart: () => this.stopPass(),
      spawnParty: (pts: [number, number][], n = 3, width = 6, style = 'tourist') => {
        const e = new Edge(pts.flatMap((p) => [p[0], sim.city ? sim.city.floor(p[0], p[1]) : sim.ground(p[0], p[1]), p[1]]), width / 2);
        e.deck = true; return sim.spawnParty(e, true, 1e9, 0.5, 1, n, styleIndex(style));
      },
      clearNear: (x: number, z: number, r: number) => { for (let i = 0; i < sim.cap; i++) if (sim.mode[i] && Math.hypot(sim.x[i] - x, sim.z[i] - z) < r) sim.kill(i); },
      resetMetrics: () => { this.maxMs = 0; sim.minClear = Infinity; sim.dodges = 0; sim.nudges = 0; sim.cpuMs = 0; },
      rewarm: () => { if (sim.racing && this.ctx.race) { this.lineRoute(this.ctx.race, true); sim.fans.refresh(); } sim.rewarm(); sim.update(0); this.draw(this.frame.time, 0); },
      sim, host: this,
      ...extra,
    };
  }

  kartPass(a: [number, number], b: [number, number], speed = 10, o: { loop?: boolean; y?: number; delay?: number } = {}) {
    this.stopPass();
    const mesh = kartProxy(this.ctx);
    this.root.add(mesh);
    this.pass = { ax: a[0], az: a[1], bx: b[0], bz: b[1], y: o.y ?? this.sim.ground(a[0], a[1]), speed, t: 0, len: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, loop: !!o.loop, delay: o.delay ?? 0, mesh };
    this.sim.minClear = Infinity; this.sim.dodges = 0;
  }
  stopPass() { if (this.pass) { this.pass.mesh.removeFromParent(); this.pass = null; this.sim.nk = 0; } }

  raceStart(race: NonNullable<WorldContext['race']>) {
    const def = race.track.def, clear = clearsFor(race.config.mode ?? race.sim.config.mode, { layout: def.layout, inCity: true });
    const F = this.sim.fans, kit = this.ctx.services.get<{ spectators?: KitArea[] }>('trackside');
    F.kit = clear && Array.isArray(kit?.spectators) ? kit!.spectators! : null;
    this.sim.setRace(clear, clear ? corridorFor(race.track) : null, clear ? race.track : null);
    this.routeS = -1; this.dropOnlookers();
    for (const off of this.offs.splice(0)) off();
    if (clear) {
      const at = (k: number) => (race.pose(Math.max(0, k)) ?? race.pose(0))?.pos ?? { x: this.sim.fx, y: 0, z: this.sim.fz };
      const burst = (k: number, level: number, r: number, dur: number) => { const p = at(k), me = at(race.focus); if (Math.hypot(p.x - me.x, p.z - me.z) < 150) F.excite(p.x, p.z, level, r, dur); };
      this.offs.push(
        race.onType('raceStart', () => burst(race.focus, 1.3, 220, 5)),
        race.onType('overtake', (e) => burst(e.kart, e.kart === race.focus ? 1.1 : 0.8, e.kart === race.focus ? 110 : 60, 3)),
        race.onType('lap', (e) => { if (e.final) burst(e.kart, 1, 150, 4); }),
        race.onType('finish', (e) => { if (e.kart === race.focus || e.place === 1) { const p = at(e.kart); F.excite(p.x, p.z, 1.4, 260, 8); if (e.kart === race.focus) F.base = 0.55; } }),
      );
    }
    this.place(!!def.inCity);
    // Grandstands read the kit's rows directly; this covers any that stayed ordinary groups.
    for (const a of F.kit ?? []) this.sim.refill(`tracks:${a.id}`, (d) => refillStand(d, a as StandArea));
    this.sim.ambientOn = !!def.inCity;
  }
  prepMs = 0;
  /** Prepare every tile along the route before the race shows, so driving never waits on loading. */
  async prepareRace(race: NonNullable<WorldContext['race']>) {
    const st = this.stream, sim = this.sim, cor = sim.corridor;
    if (!st || !cor || !sim.racing || !race.track.def.inCity || this.ctx.params.raw.get('crowdPreload') === '0') return;
    const t0 = performance.now(), keys = new Map<number, [number, number]>();
    for (const p of cor.along(40)) {
      if (p.y - sim.ground(p.x, p.z) > 60 && !st.city.src.decks.some((k) => p.x > k.box.minX - 40 && p.x < k.box.maxX + 40 && p.z > k.box.minZ - 40 && p.z < k.box.maxZ + 40 && Math.abs(k.y(p.x, p.z) - p.y) < 10)) continue;
      for (const k of st.keys(p.x, p.z, 70)) keys.set(tileKey(k[0], k[1]), k);
    }
    if (!keys.size || keys.size > 60) return;
    st.city.focus = (x, z) => cor.within(x, z, 80);
    await st.hold([...keys.values()]);
    if (this.disposed || this.ctx.race !== race) return;
    const p = race.pose(Math.max(0, race.focus))?.pos;
    if (p) { sim.setFocus(p.x, p.y, p.z); this.lineRoute(race, true, true); }
    this.prepMs = performance.now() - t0;
  }
  private offs: (() => void)[] = [];
  private routeS = -1;
  raceEnd() { if (this.stream?.held) { this.stream.city.focus = null; this.stream.release(); } this.dropOnlookers(); this.sim.fans.plants = null; this.sim.fans.footing = null; this.sim.fans.fit = null; this.sim.fans.signs = null; for (const off of this.offs.splice(0)) off(); this.sim.fans.kit = null; this.sim.setRace(false, null); this.sim.nk = 0; this.sim.ambientOn = this.ctx.inCity; this.place(this.ctx.inCity); }

  // ---- onlookers derived from the route
  private site: OnlookerSite | null = null;
  private lined = new Set<number>();
  private keepOut: { occupies?(x: number, y: number, z: number): boolean } | undefined;
  private props: { g: THREE.BufferGeometry; box: THREE.Box3 }[] = [];
  private verges: unknown;
  private dropOnlookers() { this.verges = undefined; this.sim.fans.dropOwn(); this.site = null; this.lined.clear(); this.props = []; this.lining = null; this.scene = null; }
  private lineRoute(race: NonNullable<WorldContext['race']>, all: boolean, whole = false) {
    const sim = this.sim, F = sim.fans, city = sim.city, cor = sim.corridor;
    if (!city || !cor || !sim.ambientOn || this.ctx.params.raw.get('crowdOnlookers') === '0') return;
    // Verge dressing may land after the first clusters were placed.
    const verges = this.ctx.services.get<{ root?: THREE.Object3D }>('lookdevVerges');
    if (this.site && verges && verges !== this.verges) this.dropOnlookers();
    const kit = this.ctx.services.get<KitLike>('trackside');
    if (this.site && this.bare && kit) this.dropOnlookers();
    // Onlookers keep out of road closures placed by the edge visuals.
    const edge = this.ctx.services.get<{ occupies?(x: number, y: number, z: number): boolean }>('edgeView');
    if (edge !== this.keepOut) { this.keepOut = edge; F.dropOwn(); this.lined.clear(); this.lining = null; }
    if (!this.site) {
      this.verges = verges;
      // A track with no view of its own gets no kit, so its spectators are all derived here.
      const bare = !kit && !F.hosted() && !views[`../../../tracks/${race.track.def.id}/view.ts`];
      if (!bare && !F.hosted() && !Array.isArray(kit?.spectators)) return;
      this.bare = bare;
      const occ = new Occupancy(), L = race.track.length;
      for (const [name, list] of Object.entries(kit?.layers ?? {})) if (/^(solid|detail|sign|fence)$/.test(name)) for (const o of list) {
        const g = (o as THREE.Mesh).geometry;
        if (g?.attributes?.position && g.boundingBox) this.props.push({ g, box: g.boundingBox });
      }
      // Set pieces a track adds beside the kit.
      const known = new Set<THREE.Object3D>(Object.values(kit?.layers ?? {}).flat());
      const I = new THREE.Matrix4();
      kit?.group?.updateMatrixWorld(true);
      for (const o of kit?.group?.children ?? []) if (!known.has(o)) o.traverse((m) => {
        const mesh = m as THREE.Mesh, g = mesh.geometry, a = g?.attributes?.position as THREE.BufferAttribute | undefined;
        if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !a || a.itemSize !== 3 || a.count > 60000 || !(a.array instanceof Float32Array) || a.array.length !== a.count * 3) return;
        if (!mesh.matrixWorld.equals(I) || (mesh.material as THREE.Material)?.transparent) return;
        if (!g.boundingBox) g.computeBoundingBox();
        if (g.boundingBox) this.props.push({ g, box: g.boundingBox });
      });
      for (const o of verges?.root?.children ?? []) {
        const g = (o as THREE.Mesh).geometry;
        if (g?.attributes?.position && g.boundingBox && !/decal/.test(o.name)) this.props.push({ g, box: g.boundingBox });
      }
      this.occ = occ;
      this.made = kit?.madeGround;
      const solid = [...['solid', 'detail', 'feature', 'fence', 'sign'].flatMap((n) => kit?.layers?.[n] ?? []), ...(kit?.group?.children ?? []).filter((o) => !known.has(o)), ...(verges?.root ? [verges.root] : [])];
      const scene = (this.scene = this.ctx.params.raw.get('crowdFloor') === '0' ? null : new SceneFloor(this.ctx.cityRoot, solid));
      if (!F.footing) {
        const src = city.src, signs = (F.signs = new SignShadow());
        try {
          for (const o of kit?.layers?.sign ?? []) {
            const g = (o as THREE.Mesh).geometry, a = g?.attributes?.position as THREE.BufferAttribute | undefined;
            if (a && a.array instanceof Float32Array && a.array.length === a.count * 3) signs.addQuads(a.array, g.index ? g.index.array : null);
          }
        } catch (err) { console.warn('[crowds] signs skipped', err); }
        F.fit = scene ? (spots) => scene.measure(spots, 4, false) : null;
        F.setGround(src.plants ?? null, (x, y, z) => {
          const c = city.cell(x, z), g = city.floor(x, z);
          if (Math.abs(g - y) > 0.5 || (c >= 0 && c !== ROAD && !city.free(x, z)) || (c < 0 && src.isWater?.(x, z))) return NaN;
          return cor.nearBarrier(x, g, z, 0.3) ? NaN : g;
        });
      }
      const areas = (F.kit ?? []).filter((a) => a && a.kind !== 'marshal');
      this.site = {
        rt: race.track, cor, city, rich: F.rich, signs: F.signs, hints: routeHints(race.track, bare), bare, measure: scene ? (s) => scene.over(s, 2.4) : undefined,
        taken: (x, z, s, side, route) => areas.some((a) => {
          const same = route ? a.path === route : !a.path || a.path === 'main' || a.path === race.track.def.main.id;
          if (same && a.side === side && a.s0 !== undefined && a.s1 !== undefined) for (const k of [s, s + L]) if (k > a.s0 - 25 && k < a.s1 + 25) return true;
          return !!a.footprint?.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 30 * 30);
        }) || F.hostedNear(x, z, 25),
        zoned: (x, y, z) => sim.masks.some((m) => inMask(m, x, z, y)),
        tight: (x, y, z) => occ.exact(x, z) || sim.masks.some((m) => inMask(m, x, z, y)),
        blocked: (x, y, z) => occ.has(x, z) || sim.masks.some((m) => inMask(m, x, z, y)),
      };
    }
    const lease = all ? null : this.stream?.lease, slice = lease ? Math.min(0.5, lease.remainingMs()) : 0.5;
    if (!all && this.stream && this.stream.reach <= 0) return;
    const t0 = performance.now(), site = this.site;
    const advance = () => {
      const j = this.lining!;
      try {
        for (;;) {
          const r = j.it.next();
          if (r.done) {
            this.lining = null;
            const spots = edge?.occupies ? r.value.filter((p) => !edge.occupies!(p.pos.x, p.pos.y, p.pos.z)) : r.value;
            // Stand on embankments the track built over the terrain.
            const made = this.made;
            if (made) for (const { pos } of spots) { const y = made(pos.x, pos.z); if (y > pos.y) pos.y = y; }
            if (spots.length) F.add({ id: OWN + j.key, owner: 'crowds', count: spots.length, style: 'spectator', inRaces: true, spots });
            return;
          }
          if (!all && performance.now() - t0 >= slice) return;
        }
      } catch (err) { this.lining = null; console.warn('[crowds] onlookers skipped', err); }
      finally { lease?.take(performance.now() - t0); }
    };
    if (this.lining) { advance(); if (!all) return; }
    // Nearest tile first.
    let next: { t: Parameters<typeof onlookersOver>[1]; d: number }[] = [];
    for (const t of city.tiles.values()) {
      if (this.lined.has(t.key) || this.stream?.busy(t.key)) continue;
      const x0 = t.r.x0, z0 = t.r.z0, d = Math.hypot(Math.max(x0 - sim.px, 0, sim.px - x0 - 256), Math.max(z0 - sim.pz, 0, sim.pz - z0 - 256));
      if (whole || d <= F.far + 40) next.push({ t, d });
    }
    if (!next.length) return;
    next = next.sort((a, b) => a.d - b.d);
    for (const { t } of next) {
      const x0 = t.r.x0, z0 = t.r.z0;
      this.lined.add(t.key);
      try {
        this.props = this.props.filter(({ g, box }) => {
          if (box.max.x < x0 - 30 || box.min.x > x0 + 286 || box.max.z < z0 - 30 || box.min.z > z0 + 286) return true;
          this.occ!.addTriangles(g.attributes.position.array, g.index ? g.index.array : null, city.ground);
          return false;
        });
      } catch (err) { console.warn('[crowds] onlookers skipped', err); }
      this.lining = { key: t.key, it: onlookersOver(site, t) };
      if (all || performance.now() - t0 < slice) advance();
      if (!all) break;
    }
  }
  private lining: { key: number; it: Generator<void, CrowdSpot[]> } | null = null;
  scene: SceneFloor | null = null;
  private occ: Occupancy | null = null;
  private bare = false;
  private made: KitLike['madeGround'];

  /** Feed karts to the spectators and push the ambient centre down the road. */
  private trackRace(race: NonNullable<WorldContext['race']>, px: number, py: number, pz: number) {
    const sim = this.sim, F = sim.fans, ks = race.sim.karts;
    if (!F.kit) { const kit = this.ctx.services.get<{ spectators?: KitArea[] }>('trackside'); if (Array.isArray(kit?.spectators)) F.kit = kit!.spectators!; }
    F.clearKarts();
    const me = ks[race.focus];
    if (me) { const p = race.pose(race.focus).pos; F.kart(p.x, p.y, p.z, me.vel.x, me.vel.z); }
    for (let i = 0; i < ks.length; i++) if (i !== race.focus && ks[i].kind !== 'ghost' && (ks[i].pos.x - px) ** 2 + (ks[i].pos.z - pz) ** 2 < 200 * 200) { const k = ks[i]; F.kart(k.pos.x, k.pos.y, k.pos.z, k.vel.x, k.vel.z); }
    const ph = race.sim.status.phase;
    if (ph === 'countdown') F.base = 0.45; else if (F.base === 0.45) F.base = 0;
    if (--this.routeS > 0 && (px - sim.fx) ** 2 + (pz - sim.fz) ** 2 < 6400) return;
    this.routeS = 10;
    try {
      const q = race.track.project({ x: px, y: py, z: pz }), a = race.track.sampleAt(race.track.loop ? q.s + 60 : Math.min(race.track.length, q.s + 60)).center;
      const l = Math.hypot(a.x - px, a.z - pz), g = l > 70 ? 70 / l : 1;
      sim.aheadX = (a.x - px) * g; sim.aheadZ = (a.z - pz) * g;
    } catch { sim.aheadX = sim.aheadZ = 0; }
  }

  private gather(dt: number) {
    const sim = this.sim, ctx = this.ctx;
    sim.traffic = ctx.services.get<TrafficLike>('traffic') ?? (ctx.world.services.get('traffic') as TrafficLike | undefined);
    sim.nk = 0; sim.hasWalker = false;
    const ex = ctx.services.get<ExploreLike>('explore');
    let mode = 'kart';
    if (ex) try {
      mode = ex.mode ?? 'kart';
      if (mode === 'foot') { const p = ex.player?.(); if (p?.pos) { const w = sim.walker; w.x = p.pos.x; w.y = p.pos.y; w.z = p.pos.z; w.vx = p.vel?.x ?? 0; w.vz = p.vel?.z ?? 0; sim.hasWalker = true; } }
    } catch { mode = 'kart'; }
    const race = ctx.race;
    if (race && !sim.racing) {
      const ks = race.sim.karts;
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i]; if (k.kind === 'ghost') continue;
        const pose = race.pose(i);
        sim.setKart(sim.nk, pose.pos.x, pose.pos.y, pose.pos.z, k.vel.x, k.vel.z, pose.heading, Math.min(1.6, Math.max(0.8, k.radius || 1)));
      }
    }
    const P = this.pass;
    if (P) {
      P.t += dt;
      let d = Math.max(0, P.t - P.delay) * P.speed;
      if (P.loop) d %= P.len;
      if (d > P.len) { this.stopPass(); return; }
      const ux = (P.bx - P.ax) / P.len, uz = (P.bz - P.az) / P.len, x = P.ax + ux * d, z = P.az + uz * d, h = headingOf(ux, uz);
      P.mesh.position.set(x, P.y, z); P.mesh.rotation.y = h;
      sim.setKart(sim.nk, x, P.y, z, ux * P.speed, uz * P.speed, h);
    }
  }

  update(f: FrameInfo) {
    const t0 = performance.now(), sim = this.sim, ctx = this.ctx, env = ctx.env;
    const cam = ctx.camera.position;
    let p: { x: number; y: number; z: number } = this.focusOverride ?? f.focus;
    this.seen.copy(cam); this.held = f.focus;
    if (!this.focusOverride && (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 > 60 * 60) p = cam;
    ctx.camera.getWorldDirection(this.dir);
    if (sim.racing && ctx.race && ctx.race.sim.karts.length) this.trackRace(ctx.race, p.x, p.y, p.z);
    const jump = (p.x - sim.fx) ** 2 + (p.z - sim.fz) ** 2 > 6400;
    this.cut = f.dt <= 0 && ((p.x - sim.fx) ** 2 + (p.z - sim.fz) ** 2 > 1 || this.dir.x * sim.dirX + this.dir.z * sim.dirZ < 0.98 * Math.hypot(this.dir.x, this.dir.z));
    if (this.cut && sim.racing && ctx.race) { this.routeS = -1; this.trackRace(ctx.race, p.x, p.y, p.z); }
    sim.setFocus(p.x, p.y, p.z, this.dir.x || 1e-6, this.dir.z);
    sim.setEye(cam.x, cam.y, cam.z, !ctx.race && !this.pass);
    sim.ambientOn = ctx.inCity && !ctx.sandbox && ctx.surfaceVisible !== false;
    if (!sim.ambientOn && sim.ambientN) sim.clearAmbient();
    else if (sim.ambientOn && !this.wasOn) sim.rewarm();
    this.wasOn = sim.ambientOn;
    sim.setEnv(env.timeOfDay, env.rain, (1 - env.cloud * 0.8) * (1 - env.night));
    if (this.maskV !== ctx.exclusions.version) { this.maskV = ctx.exclusions.version; sim.setMasks(ctx.exclusions.all()); }
    this.gather(f.dt);
    const st = this.stream;
    if (st && sim.ambientOn) {
      st.radius = sim.racing && sim.fans.rich ? Math.max(260, sim.fans.far + 60) : Math.min(260, sim.effR() + (sim.racing ? 130 : 10));
      if (!st.lease && !this.leased) {
        const pool = ctx.services.get<{ join?(id: string): StreamLease }>('streamBudget');
        if (pool?.join) { this.leased = true; st.lease = pool.join('crowds'); }
      }
      st.reach = this.streamReach(p, cam.y, f.dt, jump);
      if (sim.needsWarm || jump) void this.warmAt(p.x, p.z);
      else st.update(sim.px, sim.pz, sim.racing && !sim.fans.rich ? 0.8 : 1.2);
    }
    const warming = sim.needsWarm;
    if (sim.racing && ctx.race) this.lineRoute(ctx.race, warming || jump || (f.dt <= 0 && this.cut));
    sim.update(f.dt);
    if (!warming && !jump) { this.lastMs = performance.now() - t0; sim.cpuMs = sim.cpuMs ? sim.cpuMs + (this.lastMs - sim.cpuMs) * 0.05 : this.lastMs; if (f.dt > 0 && this.lastMs > this.maxMs) this.maxMs = this.lastMs; }
    this.frame.dt = f.dt;
  }

  private leased = false;
  private pace = 0; private lx = 0; private lz = 0;
  /** Fewer tiles while racing past or flying high, where people are barely seen. */
  private streamReach(p: { x: number; y: number; z: number }, eye: number, dt: number, jump: boolean) {
    if (dt > 0) {
      const v = Math.hypot(p.x - this.lx, p.z - this.lz) / dt;
      this.pace = jump ? 0 : this.pace + (Math.min(v, 300) - this.pace) * Math.min(1, dt * 3);
      this.lx = p.x; this.lz = p.z;
    }
    if (this.pace > 100) return 0;
    const up = eye - this.ctx.world.groundHeight(p.x, p.z);
    // Rooftop races keep their tiles.
    if (!this.sim.racing && up > 250) return 0;
    return this.pace > 70 || (!this.sim.racing && up > 120) ? 0.5 : 1;
  }

  /** Prepare tiles around a point and repopulate once they land. */
  warmAt(x: number, z: number): Promise<void> {
    const st = this.stream;
    if (!st) return Promise.resolve();
    if (this.loading) return this.loading;
    if (st.ready(x, z)) return Promise.resolve();
    this.loading = this.ctx.track(st.ensure(x, z).then(() => {
      this.loading = null;
      const s = this.sim;
      if (this.disposed) return;
      if (s.racing && this.ctx.race) this.lineRoute(this.ctx.race, true);
      this.syncEye(); s.rewarm(); s.update(0); this.draw(this.frame.time, 0); this.onWarm?.();
      if (Math.hypot(s.fx - x, s.fz - z) > 80) void this.warmAt(s.fx, s.fz);
    }, () => { this.loading = null; }));
    return this.loading;
  }

  /** Read the camera before populating outside a frame. */
  syncEye() {
    const c = this.ctx.camera, p = c.position, s = this.sim;
    c.getWorldDirection(this.dir);
    s.setFocus(s.fx, s.fy, s.fz, this.dir.x || 1e-6, this.dir.z);
    s.setEye(p.x, p.y, p.z, false);
  }
  get time() { return this.frame.time; }
  private seen = new THREE.Vector3(); private held: { x: number; y: number; z: number } | null = null; private cut = false;
  /** Catch up when the camera cut after this frame's update, as it does right after a teleport. */
  followCut() {
    const c = this.ctx.camera, cam = c.position, s = this.sim, f = this.held;
    if (!f || !s.racing || !this.ctx.race || this.focusOverride) return;
    c.getWorldDirection(this.dir);
    const l = Math.hypot(this.dir.x, this.dir.z) || 1;
    if ((cam.x - this.seen.x) ** 2 + (cam.z - this.seen.z) ** 2 < 15 * 15 && (this.dir.x * s.dirX + this.dir.z * s.dirZ) / l > 0.3) return;
    const p = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2 > 60 * 60 ? cam : f;
    this.seen.copy(cam);
    this.routeS = -1; this.trackRace(this.ctx.race, p.x, p.y, p.z);
    s.setFocus(p.x, p.y, p.z, this.dir.x || 1e-6, this.dir.z);
    s.setEye(cam.x, cam.y, cam.z, false);
    this.lineRoute(this.ctx.race, true);
    s.fans.refresh(); s.update(0);
  }
  draw(time: number, dt: number) {
    const r = this.renderer;
    if (!r) return;
    const fr = this.frame, env = this.ctx.env;
    const fl = this.sim.flood, lit = Math.min(1, Math.max(env.night, (0.2 - env.sunDir.y) / 0.2)) * FLOOD; fl.r = lit; fl.g = lit * 0.96; fl.b = lit * 0.9;
    fr.time = time; fr.dt = dt; fr.budget = this.sim.racing && !this.sim.fans.rich ? 0.9 : 1; fr.race = this.sim.racing; fr.rain = env.rain; fr.indoor = env.indoor ?? 0;
    const S = this.sim.standIn;
    if (S) {
      const B = this.sim.buf, keep = this.kept; keep.length = 0;
      for (let i = 0; i < B.count; i++) if (S.hides(B.x[i], B.y[i], B.z[i])) { keep.push(i, B.fade[i]); B.fade[i] = 0; }
      S.hidden = keep.length / 2;
      try { r.update(B, fr); } finally { for (let k = 0; k < keep.length; k += 2) B.fade[keep[k]] = keep[k + 1]; }
    } else r.update(this.sim.buf, fr);
    this.drawStools();
    const s = r.stats();
    this.sim.renderStats.visible = s.visible; this.sim.renderStats.draws = s.draws; this.sim.renderStats.triangles = s.triangles;
  }

  private kept: number[] = [];
  private stools: THREE.InstancedMesh | null = null;
  private stoolM = new THREE.Matrix4();
  private drawStools() {
    const F = this.sim.fans;
    if (!this.stools && !F.shown) return;
    if (!this.stools) {
      const parts = [new THREE.BoxGeometry(0.36, 0.04, 0.32).translate(0, 0.4, 0.02), ...[-0.15, 0.15].flatMap((x) => [-0.7, 0.7].map((a) => new THREE.BoxGeometry(0.03, 0.5, 0.03).rotateX(a).translate(x, 0.2, 0.02)))];
      const pos: number[] = [], nor: number[] = [];
      for (const g of parts) { const q = g.toNonIndexed(); pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      this.stools = new THREE.InstancedMesh(geo, this.ctx.materials.get('fabric', { color: 0x3d4a5c }), 96);
      this.stools.name = 'crowds:stools'; this.stools.receiveShadow = shadowReceiveOn; this.stools.frustumCulled = false; this.root.add(this.stools);
    }
    const M = this.stools, m = this.stoolM;
    let n = 0;
    if (F.shown) F.eachStool((x, y, z, h) => { if (n < 96 && !this.sim.standIn?.hides(x, y, z)) M.setMatrixAt(n++, m.makeRotationY(h).setPosition(x, y, z)); });
    M.count = n; M.visible = n > 0;
    if (n) M.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.stools?.geometry.dispose(); this.disposed = true;
    this.disposed = true; this.stream?.dispose(); this.sim.releaseCrossings();
    this.renderer?.dispose(); this.root.removeFromParent();
    if ((window as any).__crowds?.sim === this.sim) delete (window as any).__crowds;
  }
}

/** Simple stand-in kart for scripted passes. */
export function kartProxy(ctx: WorldContext) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 2.2), ctx.materials.get('paint', { color: 0xd8452f }));
  body.position.y = 0.35; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), ctx.materials.get('paint', { color: 0xf2f2f2 }));
  head.position.set(0, 1.0, 0.2); g.add(head);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.35), ctx.materials.get('paint', { color: 0x2d4a7a }));
  torso.position.set(0, 0.7, 0.25); g.add(torso);
  const wg = new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12).rotateZ(Math.PI / 2), wm = ctx.materials.get('rubber', { color: 0x1c1c1c });
  for (const [x, z] of [[-0.72, -0.75], [0.72, -0.75], [-0.72, 0.75], [0.72, 0.75]]) { const w = new THREE.Mesh(wg, wm); w.position.set(x, 0.2, z); g.add(w); }
  g.traverse((o) => { o.castShadow = true; });
  return g;
}
