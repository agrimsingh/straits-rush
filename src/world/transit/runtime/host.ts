/** Owns the transit service, resident content and the link to walking. */
import type { CameraPose, FrameInfo, RaceSession, WorldContext } from '../../../core/world-types';
import type { Vec3 } from '../../../core/math';
import type { ExploreService, Release, WalkPose } from '../../../explore/api';
import type { TransitArrival, TransitExit, TransitLine, TransitLocation, TransitService, TransitStation, TransitTrain } from '../api';
import { serviceTime } from '../dispatch';
import { makeShared, type Shared } from '../kit/material';
import { LAYER_COUNT } from '../kit/scans';
import { makeSurfaces } from '../kit/surfaces';
import { Network, crowding, type TrainState } from '../network';
import { BUILDERS } from '../stations';
import { ENTRANCE_BUILDERS } from '../stations/entrances';
import { ENTRANCES } from '../stations/entrances/site';
import type { Site, SurfaceExit } from '../stations/site';
import { SITES, nearestSite, partFrame, siteOf } from '../stations/sites';
import type { BudgetLease } from '../../engine/stream/budget';
import { exteriorSteps, loadExterior, type Exterior } from './exterior';
import { cabinMemory, watchCabinMemory } from './cabin/index';
import { Station, type Host, type Track } from './station';
import { textureBytes } from './texture';
import { ExploreWalker, FallbackWalker, type Walker } from './walker';

const LOAD_R = 260, DROP_R = 380;
/** On foot, an interior loads within this distance of one of its exits. */
const FOOT_R = 110, FOOT_DROP = 170;
const MB = 1048576;
const STREET = [...SITES, ...ENTRANCES], EXTERIORS = { ...BUILDERS, ...ENTRANCE_BUILDERS };

export class TransitHost implements Host {
  readonly net = new Network();
  readonly service: TransitService;
  private surfaces: ReturnType<typeof makeSurfaces> | null = null;
  private shared: Shared | null = null;
  private ext = new Map<string, Exterior>();
  private extJobs = new Map<string, AbortController>();
  private surfSize = 0; private lease: BudgetLease | null = null; private pinned = false; private holdUntil = 0;
  private extWarming = new Set<unknown>();
  /** Resident parts of one station. */
  parts: Station[] = [];
  private site: Site | null = null;
  private loading: Promise<Station[]> | null = null;
  carrying = false;
  private walkerI: Walker | null = null;
  private bound: Walker | null = null;
  private releases: Release[] = [];
  private exits: SurfaceExit[];
  private tod = -1; private t0 = 0; private time = 0; private skew = 0;
  private list: TransitStation[] = []; private lineList: TransitLine[] = [];
  private trainCache: { t: number; v: TransitTrain[] } = { t: -1, v: [] };
  private here: TransitLocation | null = null;
  private hid = false;
  private allowInside = false;
  private p = { x: 0, z: 0 }; private q = { x: 0, z: 0 };

  constructor(private ctx: WorldContext) {
    const g = (x: number, z: number) => ctx.world.groundHeight(x, z);
    this.exits = SITES.flatMap((s) => s.parts.flatMap((p) => p.exits(partFrame(p, g))));
    for (const s of this.net.stations.values()) {
      if (s.x === undefined || !s.exits) continue;
      const exits: TransitExit[] = s.exits.map(([id, x, z, heading, street]) => {
        const e = this.exits.find((q) => q.station === s.id && q.id === id);
        return e ? { id, pos: e.frame.w(e.arrive[0], 0, e.arrive[1]), heading: e.arriveH + e.frame.h, kind: 'street', open: true }
          : { id, pos: { x, y: g(x, z), z }, heading, kind: street ? 'street' : 'link', open: false };
      });
      const names: Record<string, string> = { en: s.name };
      if (s.zh) names.zh = s.zh; if (s.ta) names.ta = s.ta;
      this.list.push({ id: s.id, name: s.name, names, codes: s.codes, lines: s.lines, pos: { x: s.x, y: g(s.x, s.z!), z: s.z! }, interior: this.built(s.id), exits, crowding: 0 });
    }
    for (const l of this.net.lines) {
      const r = this.net.routes.filter((q) => q.line === l.id).sort((a, b) => b.length - a.length)[0];
      const points: Vec3[] = []; for (let i = 0; r && i < r.path.length; i += 2) points.push({ x: r.path[i], y: g(r.path[i], r.path[i + 1]), z: r.path[i + 1] });
      this.lineList.push({ id: l.id, name: l.name, color: l.color, points, loop: l.loop, stations: l.stations.map(([id, code]) => ({ id, code, name: this.net.stations.get(id)?.name ?? id })) });
    }
    this.service = {
      clock: () => this.clock(), stations: () => { const t = this.clock(); for (const s of this.list) s.crowding = crowding(this.net.stations.get(s.id)!, t); return this.list; },
      lines: () => this.lineList, trains: () => this.trains(), where: () => (this.here ? { ...this.here } : null),
      visit: (id) => this.visit(id), arrivals: (id, n = 6) => this.arrivals(id, n),
    };
  }

  clock() {
    const e = this.ctx.env;
    if (e.timeScale) this.tod = -1;
    else if (this.tod !== e.timeOfDay) { this.tod = e.timeOfDay; this.t0 = this.time; this.skew = 0; }
    const t = e.timeOfDay * 3600 + (e.timeScale ? 0 : this.time - this.t0) + this.skew;
    return ((t % 86400) + 86400) % 86400;
  }

  private trains(): TransitTrain[] {
    const t = this.clock();
    if (Math.abs(t - this.trainCache.t) < 0.1) return this.trainCache.v;
    const v: TransitTrain[] = [];
    for (const r of this.net.routes) {
      const tracked = this.parts.flatMap((q) => q.tracks).find((k) => k.d.route === r);
      for (const s of r.active(serviceTime(t), [], 0)) {
        if (tracked?.d.offset && (s.id === tracked.d.state?.id || Math.abs(tracked.d.along(s)) < tracked.d.reach)) continue;
        v.push(this.describe(s));
      }
      if (tracked?.d.offset && tracked.d.state) v.push(this.describe(tracked.d.state));
    }
    this.trainCache = { t, v };
    return v;
  }
  private describe(s: TrainState): TransitTrain {
    const r = s.route, k = this.parts.flatMap((q) => q.tracks).find((q) => q.d.state?.id === s.id && q.train);
    const stop = r.stops[Math.min(s.stop, r.stops.length - 1)], dep = this.net.stations.get(stop.station)?.depth ?? 18;
    let pos: Vec3, heading: number;
    if (k) { const f = k.train!.frame; pos = { x: f.x, y: f.y, z: f.z }; heading = f.h; }
    else { const a = r.at(s.s, this.p), b = r.at(s.s + 5, this.q); pos = { x: a.x, y: this.ctx.world.groundHeight(a.x, a.z) - dep, z: a.z }; heading = Math.atan2(a.x - b.x, a.z - b.z); }
    return { id: s.id, line: r.line, pos, heading, next: stop.station, speed: s.speed, headsign: s.head, dwelling: s.dwelling };
  }
  private arrivals(id: string, n: number): TransitArrival[] {
    const out: TransitArrival[] = [], t = this.clock();
    for (const r of this.net.routes) {
      const k = r.stopIndex(id); if (k < 0 || k === r.stops.length - 1) continue;
      const tr = this.site?.id === id ? this.parts.flatMap((q) => q.tracks).find((q) => q.d.route === r) : undefined;
      for (const c of tr ? tr.d.next(t, 2) : r.nextAt(k, serviceTime(t), 2)) out.push({ train: `${r.id}#${c.trip}`, line: r.line, headsign: r.trips[c.trip].head, next: r.stops[k + 1].station, platform: r.stops[k].platform || null, eta: Math.max(0, c.eta) });
    }
    return out.sort((a, b) => a.eta - b.eta).slice(0, n);
  }

  walker() { return this.walkerI; }

  /** Surfaces are 256 px for the street and full size while an interior is resident. */
  private gfx(full = false): Shared {
    const size = full && this.ctx.quality.level ? 512 : 256;
    if (!this.shared) { this.surfaces = makeSurfaces(this.ctx.renderer, size); this.shared = makeShared(this.surfaces); this.surfSize = size; this.report(); }
    else if (size > this.surfSize) this.resize(size);
    return this.shared;
  }
  private resize(size: number) {
    const old = this.surfaces!, sh = this.shared!;
    this.surfaces = makeSurfaces(this.ctx.renderer, size); this.surfSize = size;
    sh.uAlb.value = this.surfaces.albedo; sh.uNrm.value = this.surfaces.normal;
    if (sh.fields) { sh.fields.set = this.surfaces; sh.fields.held.clear(); sh.fields.of.clear(); }
    old.dispose(); this.report();
  }
  private join() {
    this.lease = this.ctx.services.get('streamBudget')?.join('transit', {
      // Room for one interior; the outdoor row alone would keep the lease under pressure.
      memoryMB: 180,
      reclaim: () => { if (!this.loading && !this.ext.size && !this.extJobs.size && this.surfaces) { this.surfaces.dispose(); this.surfaces = null; this.shared = null; this.surfSize = 0; } this.report(); },
    }) ?? null;
    watchCabinMemory(() => this.report());
    this.report();
  }
  memoryChanged() { this.report(); }
  private report() {
    if (!this.lease) return;
    let tex = this.surfSize * this.surfSize * LAYER_COUNT * 8 * 1.33, all = tex;
    for (const p of this.parts) { const b = p.bakedMemory(); tex += b.texBytes; all += b.bytes; }
    for (const e of this.ext.values()) { tex += e.texBytes; all += e.bytes; }
    // 45 MB covers each station's atlas and train displays; dressing artwork marked `counted` comes on top.
    let own = 0; for (const t of new Set(this.parts.flatMap((p) => p.dressTextures))) own += textureBytes(t);
    tex += this.parts.length * 45 * MB + own; all += this.parts.length * 75 * MB + own;
    const cab = cabinMemory(); tex += cab.tex; all += cab.bytes;
    this.lease.report(all, tex);
  }
  private streamExterior(key: string, g: Generator<void, Exterior>) {
    const ctl = new AbortController(); this.extJobs.set(key, ctl);
    const self = this;
    function* run() { const e = yield* g; self.extJobs.delete(key); self.adopt(key, e, true); }
    void this.ctx.streamer.schedule!(run(), { signal: ctl.signal, label: 'transit-exit' }).finally(() => { if (this.extJobs.get(key) === ctl) this.extJobs.delete(key); });
  }
  private adopt(key: string, e: Exterior, warm: boolean) {
    const ctx = this.ctx;
    this.ext.set(key, e); e.root.visible = ctx.surfaceVisible; this.report();
    // Keep exits hidden until their shaders are compiled, so arriving in range doesn't stall a frame.
    const gate = ctx.services?.get<{ prewarm(o: unknown, opts: { timeoutMs: number }): Promise<unknown> }>('perfPrewarm');
    if (gate && warm) {
      this.extWarming.add(e); e.root.visible = false;
      void ctx.track(gate.prewarm(e.root, { timeoutMs: 1000 }).catch(() => {}).then(() => { this.extWarming.delete(e); if (this.ext.get(key) === e) e.root.visible = ctx.surfaceVisible; }));
    }
  }
  /** Distance from a point to the nearest way into a site. */
  private reachOf(site: Site, x: number, z: number) {
    let d = Infinity;
    for (const e of this.exits) if (e.station === site.id) { const [ex, ez] = e.frame.xz(e.arrive[0], e.arrive[1]); d = Math.min(d, Math.hypot(x - ex, z - ez)); }
    if (d === Infinity) for (const p of site.parts) d = Math.min(d, Math.hypot(x - p.x, z - p.z));
    return d;
  }

  built(id: string) { return !!siteOf(id); }
  part(key: string) { return this.parts.find((p) => p.key === key) ?? null; }
  /** The part holding the player or camera. */
  get station(): Station | null { return this.parts.find((p) => p.riding) ?? this.parts.find((p) => p.primary) ?? this.parts[0] ?? null; }

  private load(site: Site, sliced: boolean): Promise<Station[]> {
    if (this.loading && this.site === site) return this.loading;
    if (this.loading) this.unload();
    this.site = site;
    const g = (x: number, z: number) => this.ctx.world.groundHeight(x, z);
    const made: Station[] = [];
    let p!: Promise<Station[]>;
    p = (async () => {
      await null;
      for (const part of site.parts) {
        const st = new Station(this.ctx, this.net, this.gfx(true), this, part.key, BUILDERS[part.key].interior, BUILDERS[part.key].dress);
        made.push(st);
        await st.load(partFrame(part, g).y, sliced);
        if (this.loading !== p) throw new Error('cancelled');
      }
      for (const st of made) { st.peers = made.filter((q) => q !== st); st.primary = st === made[0]; }
      this.parts = made; this.report(); return made;
    })();
    this.loading = p;
    p.catch((e) => { for (const st of made) if (st.def) st.dispose(); if (this.loading === p) console.error('[transit] station failed to load', e); });
    return this.ctx.track(p);
  }
  private unload() {
    this.loading = null; this.site = null;
    for (const st of this.parts) st.dispose();
    const had = this.parts.length > 0;
    this.parts = []; this.bound = null; this.pinned = false;
    if (had && this.shared && this.surfSize > 256) { if (this.ext.size || this.extJobs.size) this.resize(256); else { this.surfaces!.dispose(); this.surfaces = null; this.shared = null; this.surfSize = 0; } }
    this.report();
    this.enclose(0, false);
  }

  onRaceStart(r: RaceSession) {
    this.allowInside = r.config.mode === 'freeroam' && !!r.track.def.inCity;
    if (!this.allowInside) { this.unload(); return; }
    const ex = this.ctx.services.get<ExploreService>('explore');
    const w: Walker = (this.walkerI = ex ? new ExploreWalker(ex) : new FallbackWalker(this.ctx));
    for (const e of this.exits) {
      const site = siteOf(e.station)!, pos = e.frame.w(e.arrive[0], 0, e.arrive[1]), heading = e.arriveH + e.frame.h + Math.PI;
      if (ex) this.releases.push(ex.addDestination?.({ id: `${e.station}-${e.id}`, name: `${site.name} MRT (Exit ${e.id})`, kind: 'station', pos, heading }) ?? (() => {}));
      else this.releases.push(w.addInteraction({ id: `enter${e.station}${e.id}`, pos, radius: 40, heightTolerance: 12, modes: ['kart'], label: `Enter ${site.name} MRT (Exit ${e.id})`, activate: () => void this.enter(w, site, { pos, heading }) }));
    }
    if (ex) {
      this.releases.push(ex.addLoader?.(async (pos, mode) => {
        if (mode !== 'foot' || this.carrying) return;
        const n = nearestSite(pos.x, pos.z); if (n.d < LOAD_R && (this.site === n.site || this.reachOf(n.site, pos.x, pos.z) < FOOT_R)) await this.ready(n.site);
      }) ?? (() => {}));
      for (const s of SITES) {
        const m = s.parts[0];
        this.releases.push(ex.addDestination?.({ id: s.id, name: `${s.name} MRT platforms`, kind: 'station', pos: { x: m.x, y: this.ctx.world.groundHeight(m.x, m.z), z: m.z }, go: () => this.visit(s.id) }) ?? (() => {}));
      }
    } else if (this.ctx.params.raw.has('transit')) { const v = this.ctx.params.raw.get('transit') ?? ''; void this.visit(this.built(v) ? v : SITES[0].id); }
  }
  onRaceEnd() {
    for (const r of this.releases) r(); this.releases = [];
    for (const st of this.parts) st.unbind();
    this.bound = null; this.walkerI?.dispose(); this.walkerI = null;
    this.allowInside = false; this.unload(); this.setHere(null);
  }
  private async ready(site: Site, sliced = false) {
    if (!sliced) this.holdUntil = this.time + 3;
    const parts = await this.load(site, sliced); const w = this.walkerI;
    if (!sliced) this.holdUntil = this.time + 3;
    if (w && this.bound !== w && this.parts === parts) {
      const e = this.exits.find((q) => q.station === site.id), m = parts[0];
      const exit = e ? { pos: e.frame.w(e.arrive[0], 0, e.arrive[1]), heading: e.arriveH + e.frame.h } : { pos: { x: m.f.x, y: m.f.y, z: m.f.z }, heading: 0 };
      for (const st of parts) st.bindWalking(w, exit);
      this.bound = w;
    }
    return parts;
  }
  private async enter(w: Walker, site: Site, at: WalkPose) { await this.ready(site); if (this.walkerI === w) await w.walk(at, true); }

  async visit(id: string) {
    const w = this.walkerI, s = this.list.find((q) => q.id === id);
    if (!w || !s) return;
    const site = siteOf(id);
    if (site) { const [st] = await this.ready(site); if (this.walkerI === w) await w.walk({ pos: st.pose(st.def.spawn.p), heading: st.def.spawn.h + st.f.h }, true); }
    else await this.surface(id);
  }
  async rideOn(t: Track, k: number, seat: { p: Vec3; h: number }) {
    const w = this.walkerI, state = t.d.state; if (!w || !state) return;
    const route = t.d.route, site = siteOf(route.stops[k].station)!, side = t.train!.side;
    this.carrying = true;
    try {
      await w.transfer(async () => {
        this.unload();
        const parts = await this.ready(site);
        for (const st of parts) {
          const q = st.tracks.find((c) => c.d.route === route || c.face.accepts === route.id); if (!q) continue;
          const trip = q.d.route === route ? state.trip : q.d.turnback(route, state.trip); if (trip < 0) continue;
          // keep the rider on the same side relative to the platform
          const flip = (q.face.dirZ > 0 ? q.face.side : -q.face.side) === side ? 1 : -1;
          const at = st.receive(q, trip, this.clock(), { p: { x: Math.max(-0.6, Math.min(0.6, seat.p.x * flip)), y: 0, z: seat.p.z }, h: seat.h });
          if (at) { w.notify(`Arriving at ${site.name}`); return at; }
        }
        const st = parts[0];
        return { pos: st.pose(st.def.spawn.p), heading: st.def.spawn.h + st.f.h };
      });
    } finally { this.carrying = false; }
  }
  async surface(id: string) {
    const w = this.walkerI; if (!w) return;
    const n = this.net.stations.get(id); if (n?.x === undefined || n.z === undefined) return;
    const ex = n.exits?.find((e) => e[4]) ?? n.exits?.[0];
    const x = ex ? ex[1] : n.x, z = ex ? ex[2] : n.z, at = { pos: { x, y: this.ctx.world.groundHeight(x, z), z }, heading: ex?.[3] ?? 0 };
    if (w.shared) { await w.walk(at, true); w.notify(`${n.name} MRT${ex ? `, Exit ${ex[0]}` : ''}`); }
    else await w.fade(() => { this.ctx.game.setTraversal(null); const r = this.ctx.race; if (r) this.ctx.game.teleport(r.focus, at); });
  }

  private setHere(h: TransitLocation | null) {
    const o = this.here;
    if (o === h || (o && h && o.station === h.station && o.train === h.train && o.level === h.level)) return;
    this.here = h; this.ctx.events.emit('transit:location', h ?? { station: null, train: null, level: null });
  }
  private enclose(v: number, hide: boolean) {
    const env = this.ctx.env;
    if ((env.indoorBy?.transit ?? 0) !== v) { const m = (env.indoorBy ??= {}); m.transit = v; env.indoor = Math.max(0, ...Object.values<number>(m)); }
    if (hide !== this.hid) { this.hid = hide; this.ctx.setSurfaceVisible(!hide); }
  }

  update(fi: FrameInfo) {
    this.time = fi.time;
    const ctx = this.ctx; if (!ctx.inCity) return;
    const spectate = !ctx.race && ctx.params.mode === 'spectate';
    const cam = ctx.camera.position;
    const feet = this.walkerI?.feet();
    const focus = feet ?? (ctx.race ? fi.focus : cam);
    const reach = 900 * ctx.quality.distanceScale;
    const settled = fi.dt === 0 || ctx.params.manual || fi.frame < 5;
    if (!this.lease) this.join();
    for (const s of STREET) for (const p of s.parts) {
      const make = EXTERIORS[p.key]?.exterior; if (!make) continue;
      const d = Math.hypot(cam.x - p.x, cam.z - p.z); let e = this.ext.get(p.key);
      if (!e && d < reach) {
        const job = this.extJobs.get(p.key);
        if (job && !settled) continue;
        job?.abort(); this.extJobs.delete(p.key);
        const args = [ctx, this.net, this.gfx(), partFrame(p, (x, z) => ctx.world.groundHeight(x, z)).y, s.id, make, EXTERIORS[p.key].dressExterior] as const;
        if (settled || !ctx.streamer?.schedule) { e = loadExterior(...args); this.adopt(p.key, e, fi.frame >= 5); }
        else { this.streamExterior(p.key, exteriorSteps(...args)); continue; }
      }
      else if (e && d > reach * 1.3 && ctx.surfaceVisible) { e.dispose(); this.ext.delete(p.key); this.report(); continue; }
      if (e && ctx.surfaceVisible && !this.extWarming.has(e)) e.root.visible = true;
    }
    if (this.shared) this.shared.uTime.value = fi.time;

    const riding = this.parts.some((q) => q.riding);
    if ((this.allowInside || spectate) && !this.carrying && !riding) {
      const n = nearestSite(focus.x, focus.z), inside = this.parts.some((q) => q.watching);
      // Drivers never see inside, so only walkers and free cameras pull an interior in.
      const walker = spectate || !!feet || !this.walkerI?.shared;
      const near = n.d < LOAD_R && (spectate || !this.walkerI?.shared || this.reachOf(n.site, focus.x, focus.z) < FOOT_R);
      if (walker && near && (!this.loading || (this.site !== n.site && this.parts.length))) void this.ready(n.site, !settled).catch(() => {});
      else if (this.site && this.parts.length && !inside && !this.pinned && this.time > this.holdUntil) {
        const far = Math.min(...this.site.parts.map((p) => Math.hypot(focus.x - p.x, focus.z - p.z))) > DROP_R;
        if (far || (this.walkerI?.shared && !spectate && (!feet || this.reachOf(this.site, focus.x, focus.z) > FOOT_DROP))) this.unload();
      }
    }
    const clock = this.clock();
    if (this.parts.length) {
      if (this.walkerI && this.bound !== this.walkerI && this.site) void this.ready(this.site);
      for (const q of this.parts) q.update(fi, clock);
      const R = this.station?.riding, p = feet ?? (spectate ? cam : null);
      let lvl: string | null = null;
      if (p && !R) for (const q of [this.station!, ...this.parts]) { lvl = q.levelAt({ x: p.x, y: spectate ? p.y - 1.6 : p.y, z: p.z }); if (lvl) break; }
      const id = this.site!.id;
      this.setHere(R ? { station: R.d.at(R.d.state) ? id : null, train: R.d.state?.id ?? null, level: 'train' } : lvl ? { station: id, train: null, level: lvl } : null);
    } else this.setHere(null);
    this.walkerI?.update(fi);
  }
  late(fi: FrameInfo) {
    if (!this.parts.length || !this.ctx.inCity) return;
    const cam = this.ctx.camera.position;
    if (this.parts.length > 1) {
      const cur = this.parts.find((q) => q.primary);
      const holds = (q: Station) => q.def.build.walk.groundAt({ x: cam.x, y: cam.y - 1.6, z: cam.z }, 0.5) !== null;
      const next = this.parts.find((q) => q.riding) ?? (cur && holds(cur) ? cur : this.parts.find(holds) ?? (cur?.deepAt(cam) ? cur : this.parts.find((q) => q.deepAt(cam)) ?? cur));
      for (const q of this.parts) q.primary = q === next;
    }
    let v = 0, hide = false;
    for (const q of this.parts) { v = Math.max(v, q.late(fi)); hide ||= q.enclosed; }
    // Explore reports enclosure for a walking player; cover every other camera.
    const w = this.walkerI, mine = !(w?.shared && w.onFoot());
    this.enclose(mine ? v : 0, hide);
  }

  get debug() {
    const pick = async (key?: string) => {
      if (key) { const s = SITES.find((q) => q.parts.some((p) => p.key === key)); if (!s) throw new Error(`no station ${key}`); const st = (await this.ready(s)).find((q) => q.key === key)!; this.pinned = true; return st; }
      if (this.station) return this.station;
      const c = this.ctx.camera.position, [st] = await this.ready(nearestSite(c.x, c.z).site); this.pinned = true; return st;
    };
    const view = async (name: string | number[], fov?: number, key?: string): Promise<CameraPose> => {
      const st = await pick(key); const V = typeof name === 'string' ? st.def.views[name] : { p: name.slice(0, 3) as any, t: name.slice(3, 6) as any, fov };
      return { pos: st.pose(V.p), target: st.pose(V.t), fov: fov ?? V.fov ?? 62 };
    };
    return {
      station: () => this.station, parts: () => this.parts, load: (key?: string) => pick(key), view,
      /** Move local service so platform `i` sees an arrival in `secs` seconds (negative: already dwelling). */
      summon: (i: number, secs = 10, key?: string) => { const t = (key ? this.part(key) : this.station)?.tracks[i]; if (!t) return; t.hurried = true; t.d.hurry(this.clock(), -1e9, secs); },
      walkAt: async (x: number, y: number, z: number, h = 0, key?: string) => { const st = await pick(key); await this.walkerI?.walk({ pos: st.pose([x, y, z]), heading: h + st.f.h }, false); },
      frame: () => this.station?.f,
    };
  }

  dispose() {
    for (const j of this.extJobs.values()) j.abort(); this.extJobs.clear();
    this.onRaceEnd(); watchCabinMemory(null); this.lease?.leave(); this.lease = null; for (const e of this.ext.values()) e.dispose(); this.ext.clear(); this.surfaces?.dispose(); this.surfaces = null; this.shared = null; this.surfSize = 0;
  }
}
