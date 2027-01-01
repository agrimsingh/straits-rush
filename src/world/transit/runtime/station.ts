/** A loaded station: meshes, moving parts, trains and walking. */
import * as THREE from 'three';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import type { Vec3 } from '../../../core/math';
import type { Interaction, Release, WalkSpace } from '../../../explore/api';
import type { TransitEvent } from '../api';
import { Dispatch, doorsOpening } from '../dispatch';
import { Atlas } from '../kit/atlas';
import { marksOf } from '../kit/baked/marks';
import { attachBaked } from '../kit/baked/runtime';
import type { Esc, Face, Mover } from '../kit/build';
import { bindField, dropField, makeGlass, makeMaterial, ownField, toGeometry, type Shared } from '../kit/material';
import { gateFlap, psdLeaf, stepGeo } from '../kit/moving';
import { platDisplay } from '../kit/signs';
import type { V3 } from '../kit/mesh';
import { MouthPortal } from './portal';
import { crowding, type Network, type TrainState } from '../network';
import type { InteriorBuilder, StationDef } from '../stations/types';
import type { Frame, Rect, WalkModel } from '../walk';
import { CabinReflections } from './cabin';
import { TransitIndoor } from './indoor';
import { stationGroup, trainGroup, type CrowdHandle, type CrowdsService } from './crowds';
import { awaitReady, dress, type Dressing } from './dress';
import { FloorMirror } from './mirror';
import { Probes } from './probe';
import { addTunnels } from './ride-materials';
import { canvasTexture } from './texture';
import { TrainModel, clearTrainCache } from './train';
import type { Walker } from './walker';

const CROWD = 170;
const _m = new THREE.Matrix4(), SCALE = new THREE.Vector3(), _l: Vec3 = { x: 0, y: 0, z: 0 };

export interface Track { i0: number; face: Face; d: Dispatch; train: TrainModel | null; open: number; was: { id: string; dwell: boolean; doors: boolean; open: number }; crowd: CrowdHandle | null; seating?: number; hurried: boolean; text: string }
interface Steps { e: Esc; mesh: number; i0: number; n: number }

export interface Host {
  walker(): Walker | null;
  /** Take the player out at another station. */
  surface(station: string): Promise<void>;
  /** Whether a station has a built interior. */
  built(station: string): boolean;
  /** Carry the rider on to stop `k` of the same trip. `seat` is the rider's place in the car. */
  rideOn(t: Track, k: number, seat: { p: Vec3; h: number }): Promise<void>;
  /** Another resident part of the same station. */
  part(key: string): Station | null;
  /** True while a rider is being moved between stations. */
  carrying: boolean;
  /** Memory held by a station changed after it loaded. */
  memoryChanged?(): void;
}

const eta = (s: number) => (s <= 0.01 ? 'Arrived' : s < 20 ? 'Arriving' : `${Math.max(1, Math.round(s / 60))} min`);

export class Station {
  readonly root = new THREE.Group();
  readonly inner = new THREE.Group();
  def!: StationDef; f!: Frame;
  private shared: Shared;
  private owned: { dispose(): void }[] = [];
  private chunks = new Map<string, THREE.Group>();
  private releases: Release[] = [];
  tracks: Track[] = [];
  private steps: Steps[] = []; private stepMeshes: THREE.InstancedMesh[] = [];
  private psd: THREE.InstancedMesh[] = []; private flaps!: THREE.InstancedMesh;
  private tex!: THREE.CanvasTexture;
  private mirror: FloorMirror | null;
  private cabin: CabinReflections | null = null; private look!: TransitIndoor;
  private crowds: { h: CrowdHandle; level: string; on?: boolean }[] = [];
  riding: Track | null = null;
  private rideStart = 0; private leaving = false;
  private tick = 0; private lastClock = -1;
  enclosed = false;
  noTrains = false;
  watching = false;

  constructor(private ctx: WorldContext, private net: Network, base: Shared, private host: Host, readonly key: string, private builder: InteriorBuilder, private dressing?: Dressing) {
    this.shared = {
      ...base, uAtlas: { value: base.uAtlas.value }, uAxis: { value: new THREE.Vector2(1, 0) },
      uRefl: { value: base.uRefl.value }, uReflM: { value: new THREE.Matrix4() }, uMirror: { value: new THREE.Vector4() },
      uProbe: { value: null }, uProbeAt: { value: new THREE.Vector4() }, uProbeBox: { value: new THREE.Vector4(8, 1.6, 2, 30) },
    };
    ownField(this.shared);
    this.root.userData.perfLayer = 'transit'; this.root.userData.reflection = false; this.root.name = 'transit-station';
    this.root.add(this.inner);
    this.mirror = ctx.quality.reflections && ctx.quality.level >= 1 ? new FloorMirror(this.shared) : null;
  }
  private own<T extends { dispose(): void }>(o: T) { this.owned.push(o); return o; }

  async load(ground: number, sliced: boolean) {
    let t0 = performance.now();
    const breathe = async () => { if (sliced && performance.now() - t0 > 6) { await new Promise((r) => requestAnimationFrame(r)); t0 = performance.now(); } };
    const atlas = new Atlas(2048, 3072);
    const gen = this.builder(atlas, this.net, ground, (i) => this.tracks[i]?.open ?? 0);
    let r = gen.next();
    while (!r.done) { await breathe(); r = gen.next(); }
    const def = (this.def = r.value), B = def.build, f = (this.f = B.f);
    this.shared.uAxis.value.set(f.c, f.s);
    this.inner.position.set(f.x, f.y, f.z); this.inner.rotation.y = f.h;
    this.look = this.own(new TransitIndoor(def.id, B.bakes, f, () => this.peers.map((q) => q.look)));
    if (this.ctx.quality.level >= 1) this.cabin = this.own(new CabinReflections(this.shared));
    this.tex = this.own(canvasTexture(atlas.canvas)); this.shared.uAtlas.value = this.tex;
    const inside = this.own(makeMaterial(this.shared)), glass = this.own(makeGlass(this.shared)), open = this.own(makeMaterial(this.shared));
    inside.defines = { ...inside.defines, SR_NO_DIRECT: '' }; open.defines = { ...open.defines, SR_NO_DIRECT: '' }; glass.defines = { ...glass.defines, SR_NO_DIRECT: '' };
    for (const m of [inside, glass, open]) dress(m, this.dressing);
    const shaft = new Set(def.mouths.map((m) => m.chunk));
    B.bakes.fieldSize = this.shared.fields?.set.fieldSize ?? 0;
    for (const [name, c] of B.chunks) {
      const g = new THREE.Group(); g.name = name; this.chunks.set(name, g); this.inner.add(g);
      for (const [buf, mat] of [[c.o, shaft.has(name) ? open : inside], [c.g, glass]] as const) {
        if (!buf.count) continue;
        const a = buf.build();
        const bk = B.bakes.bake(a, 4000); while (!bk.next().done) await breathe();
        const m = new THREE.Mesh(this.own(toGeometry(a)), mat); bindField(m.geometry, mat);
        m.matrixAutoUpdate = false;
        g.add(m);
      }
    }
    B.chunks.clear();
    this.own(addTunnels(B, this.chunks, this.shared, inside));
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, parent: THREE.Object3D = this.inner) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.frustumCulled = false; parent.add(m); this.own(m); return m;
    };
    // escalators
    const sg = this.own(toGeometry(stepGeo()));
    const byChunk = new Map<string, Esc[]>();
    for (const e of B.escs) { const k = def.escChunk(e); (byChunk.get(k) ?? byChunk.set(k, []).get(k)!).push(e); }
    for (const [k, list] of byChunk) {
      let n = 0; const mesh = this.stepMeshes.length;
      for (const e of list) { const c = Math.floor((Math.abs(e.p1 - e.p0) + 2 * e.flat) / 0.4); this.steps.push({ e, mesh, i0: n, n: c }); n += c; }
      const m = inst(sg, k ? open : inside, n, k ? this.chunks.get(k)! : this.inner);
      this.stepMeshes.push(m);
    }
    this.moveSteps(0);
    // doors and gates
    const L = psdLeaf(), nd = B.faces.reduce((n, q) => n + q.doors.length * 2, 0);
    this.psd = [inst(this.own(toGeometry(L.o)), inside, nd, this.chunks.get('core')), inst(this.own(toGeometry(L.g)), glass, nd, this.chunks.get('core'))];
    this.flaps = inst(this.own(toGeometry(gateFlap())), inside, B.gates.length * 2, this.chunks.get('concourse'));
    this.moveFlaps();
    let i0 = 0;
    this.tracks = B.faces.map((face) => {
      const d = new Dispatch(this.net.route(face.route)!, def.id, def.tunnel + 30); d.clear = Math.max(1, face.half / 38);
      const t: Track = { i0, face, d, train: null, open: 0, was: { id: '', dwell: false, doors: false, open: 0 }, crowd: null, hurried: false, text: '' };
      i0 += face.doors.length * 2; return t;
    });
    this.tracks.forEach((_, i) => this.movePsd(i));
    this.placePortals();
    const host = { ctx: this.ctx, parent: this.inner, chunk: (n: string) => this.chunks.get(n) ?? this.inner, frame: f, shared: this.shared };
    const extra = this.dressing?.attach?.(host);
    if (extra) this.extra = this.own(extra);
    const halls = marksOf(B);
    if (halls.length) this.baked = this.own(attachBaked({ ...host, visible: (c, x, y, z) => (this.chunks.has(c) && !shaft.has(c) ? def.chunkVisible(c, y, z) : null), changed: () => this.host.memoryChanged?.() }, halls));
    await Promise.all([awaitReady(extra?.ready), awaitReady(this.baked?.ready)]);
    if (def.probes && this.ctx.quality.level >= 1) this.probes = this.own(new Probes(this.shared, f, def.probes));
    this.ctx.cityRoot.add(this.root); this.root.updateMatrixWorld(true);
    for (const t of this.tracks) if (!t.train) { await breathe(); this.trainFor(t).root.visible = false; }
  }

  /** Textures of this station's dressing that count toward the streaming lease. */
  get dressTextures(): THREE.Texture[] { return Object.values(this.dressing?.uniforms ?? {}).map((u) => u.value as THREE.Texture).filter((t) => t?.isTexture && t.userData.counted); }

  private extra: { update?(fi: FrameInfo): void } | null = null;
  private probes: Probes | null = null;
  private captureProbe() {
    const was = [...this.chunks].map(([n, g]) => [n, g, g.visible] as const);
    this.probes!.capture(this.ctx.renderer, this.root, (at) => { for (const [n, g] of was) g.visible = this.def.chunkVisible(n, at[1] - 1.6, at[2]); });
    for (const [, g, v] of was) g.visible = v;
  }

  private portals: MouthPortal[] = [];
  private placePortals() {
    for (const m of this.def.mouths) { const p = this.own(new MouthPortal(m.r, 0.08, this.chunks.get(m.chunk)!, this.ctx.camera)); this.inner.add(p.mesh); this.portals.push(p); }
  }

  private trainFor(t: Track) {
    if (!t.train) {
      const side = t.face.dirZ > 0 ? t.face.side : -t.face.side;
      t.train = new TrainModel(t.d.route.line, this.net.line(t.d.route.line)?.cars ?? 3, side, `transit:${this.key}:${t.face.plat.letter}`, this.shared, this.net, this.ctx.quality.level >= 1);
      this.root.add(t.train.root);
    }
    return t.train;
  }

  private moveSteps(time: number) {
    const touched = new Set<number>();
    for (const s of this.steps) {
      const m = this.stepMeshes[s.mesh]; if (!m.visible) continue;
      const e = s.e, sg = Math.sign(e.p1 - e.p0), run = Math.abs(e.p1 - e.p0), len = s.n * 0.4;
      const off = (((time * e.speed * e.dir) % len) + len) % len, x = (e.r[0] + e.r[2]) / 2;
      for (let i = 0; i < s.n; i++) {
        const d = ((i * 0.4 + off) % len) - e.flat, u = Math.max(0, Math.min(1, (d + 0.2) / run));
        _m.makeRotationY(sg > 0 ? 0 : Math.PI).setPosition(x, e.y0 + (e.y1 - e.y0) * u + 0.02, e.p0 + sg * d);
        m.setMatrixAt(s.i0 + i, _m);
      }
      touched.add(s.mesh);
    }
    for (const i of touched) this.stepMeshes[i].instanceMatrix.needsUpdate = true;
  }
  private movePsd(i: number) {
    const t = this.tracks[i], F = t.face, x = F.psdX + F.side * 0.09;
    F.doors.forEach((d, j) => {
      for (let k = 0; k < 2; k++) {
        const sg = k ? -1 : 1;
        _m.makeRotationY(k ? Math.PI : 0).setPosition(x, F.y, d - sg * (1 + t.open * 0.95));
        for (const m of this.psd) m.setMatrixAt(t.i0 + j * 2 + k, _m);
      }
    });
    for (const m of this.psd) m.instanceMatrix.needsUpdate = true;
  }
  private moveFlaps() {
    this.def.build.gates.forEach((g, i) => {
      for (let k = 0; k < 2; k++) {
        const sw = g.axis === 'z', o = (k ? 1 : -1) * (g.w / 2 + 0.03);
        _m.makeRotationY((k ? Math.PI - g.open * 1.5 : g.open * 1.5) + (sw ? -Math.PI / 2 : 0));
        _m.scale(SCALE.set((g.w / 2 + 0.02) / 0.46, 1, 1)).setPosition(g.x + (sw ? 0 : o), g.y, g.z + (sw ? o : 0));
        this.flaps.setMatrixAt(i * 2 + k, _m);
      }
    });
    this.flaps.instanceMatrix.needsUpdate = true;
  }

  // ---------- walking ----------
  bindWalking(w: Walker, exit: { pos: Vec3; heading: number }) {
    this.unbind();
    const def = this.def, f = this.f, B = def.build, W = B.walk;
    // Parts of one station answer as a single floor, so walking between them is seamless.
    const all: WalkModel[] = [W, ...this.peers.map((q) => q.def.build.walk)];
    const groundAt = all.length === 1 ? (p: Vec3, s: number) => W.groundAt(p, s) : (p: Vec3, s: number) => {
      let best: ReturnType<WalkModel['groundAt']> = null;
      for (const m of all) { const q = m.groundAt(p, s); if (q && (!best || q.y > best.y + 0.01)) best = q; }
      return best;
    };
    const wallAt = all.length === 1 ? (p: Vec3, r: number, h: number) => W.wallAt(p, r, h) : (p: Vec3, r: number, h: number) => {
      let best: ReturnType<WalkModel['wallAt']> = null;
      for (const m of all) { const q = m.wallAt(p, r, h); if (q && (!best || q.depth > best.depth)) best = q; }
      return best;
    };
    const ceilingAt = (p: Vec3) => { for (const m of all) { const c = m.ceilingAt(p); if (c !== null) return c; } return null; };
    const floorY = f.y + Math.min(...[this, ...this.peers].flatMap((q) => q.def.levels.map((l) => l.y))) - 3;
    const indoor = (p: Vec3) => { const l = f.toLocal(p, _l); return def.enclosure(l.x, l.y, l.z); };
    const base = { groundAt, wallAt, ceilingAt, indoor, exclusive: true, noKart: true, exit };
    const spaces: WalkSpace[] = [
      { ...base, id: `transit:${this.key}`, ring: f.ring(...def.bounds), minY: floorY, maxY: f.y - 2.2 },
      ...def.mouths.map((m) => ({ ...base, id: `transit:${this.key}:${m.chunk}`, ring: f.ring(...m.lobby), minY: f.y + def.levels[0].y - 1, maxY: f.y + 1.5, exit: undefined })),
    ];
    for (const t of this.tracks) spaces.push(this.trainSpace(t, exit));
    for (const s of spaces) this.releases.push(w.addSpace(s));
    const add = (i: Interaction) => this.releases.push(w.addInteraction({ ...i, id: `transit:${this.key}:${i.id}` }));
    for (const m of B.movers) if (m.to && !m.auto) add({ id: m.id, pos: f.w(...m.at), radius: 1.6, heightTolerance: 1.5, label: m.label, activate: () => this.move(w, m) });
    for (const t of this.tracks) {
      const F = t.face;
      add({
        id: 'call' + F.plat.letter, priority: -1, radius: 40, heightTolerance: 1.5,
        pos: () => { const p = w.feet(); const l = p ? f.toLocal(p) : { x: 0, y: F.y, z: 0 }; return f.w(F.psdX - F.side * 1.5, F.y, Math.max(8 - F.half, Math.min(F.half - 8, l.z))); },
        enabled: () => this.canCall(t, w), label: `Wait for the next ${F.plat.lineName} train`,
        activate: () => void w.fade(() => { t.d.hurry(this.lastClock, 0, 16); }),
      });
    }
    add({
      id: 'depart', pos: () => w.feet() ?? exit.pos, radius: 5, priority: 1,
      enabled: () => !!this.riding && !this.leaving && this.riding.d.canDepart(this.riding.d.state),
      label: () => `Depart for ${this.net.stations.get(this.nextStop() ?? '')?.name ?? ''}`,
      activate: () => { this.riding?.d.depart(this.riding.d.state); },
    });
    add({
      id: 'skip', pos: () => w.feet() ?? exit.pos, radius: 5, priority: 1,
      enabled: () => !!this.riding && !this.inbound && !this.riding.d.at(this.riding.d.state) && !this.leaving && !this.host.built(this.nextStop() ?? ''),
      label: () => `Skip ahead to ${this.net.stations.get(this.nextStop() ?? '')?.name ?? ''}`,
      activate: () => this.arrive(),
    });
    add({
      id: 'onward', pos: () => w.feet() ?? exit.pos, radius: 5, priority: 2,
      enabled: () => !!this.riding && !this.inbound && !this.riding.d.at(this.riding.d.state) && !this.leaving && this.onward() >= 0,
      label: () => `Ride on to ${this.net.stations.get(this.riding?.d.route.stops[this.onward()]?.station ?? '')?.name ?? ''}`,
      activate: () => this.arrive(true),
    });
  }
  private trainSpace(t: Track, exit: { pos: Vec3; heading: number }): WalkSpace {
    const F = t.face, f = this.f, y = f.y + F.y;
    const car = this.trainFor(t);
    const live = () => car.root.visible;
    return {
      id: car.carrier.id, ring: f.ring(F.x - 2.6, -F.half, F.x + 2.6, F.half), minY: y - 1, maxY: y + 2.5, carriers: [car.carrier],
      priority: 1, noJump: true, noKart: true, indoor: 1, exit,
      groundAt: (p, s) => (live() && (t.open > 0 || this.riding === t) ? car.walk.groundAt(p, s) : null),
      wallAt: (p, r, h) => (live() && (t.open > 0 || this.riding === t) ? car.walk.wallAt(p, r, h) : null),
      ceilingAt: () => y + 2.15,
    };
  }
  private canCall(t: Track, w: Walker) {
    const p = w.feet(); if (!p || this.riding) return false;
    const l = this.f.toLocal(p, _l), F = t.face, gap = (F.psdX - l.x) * F.side;
    if (Math.abs(l.y - F.y) > 1 || gap < 0 || gap > 3.2) return false;
    return !t.d.state && (t.d.next(this.lastClock, 1)[0]?.eta ?? 1e9) > 30;
  }
  unbind() { for (const r of this.releases) r(); this.releases = []; this.riding = null; this.leaving = false; }

  private nextStop(): string | null {
    const t = this.riding, st = t?.d.state; if (!t || !st) return null;
    const k = st.stop === t.d.k ? t.d.k + 1 : st.stop;
    return t.d.route.stops[k]?.station ?? t.face.plat.next;
  }
  /** Other parts of the same station. */
  peers: Station[] = [];
  private moving = false; private inbound = false; private grace = 0;
  private move(w: Walker, m: Mover) {
    const dst = m.part ? this.host.part(m.part) : this; if (!dst || !m.to || this.moving) return;
    this.moving = true;
    void w.walk({ pos: dst.f.w(...m.to.p), heading: m.to.h + dst.f.h }, true).finally(() => { this.moving = false; });
  }
  private onward() {
    const t = this.riding, st = t?.d.state;
    return t && st ? t.d.onward(st.trip, (id) => this.host.built(id)) : -1;
  }
  /** Seat the rider aboard `trip` shortly before it pulls in. Returns where to place them. */
  receive(t: Track, trip: number, clock: number, seat: { p: Vec3; h: number }) {
    const st = t.d.seat(trip, clock, 9); if (!st) return null;
    t.hurried = true; this.riding = t; this.inbound = true; this.grace = 15; this.rideStart = 0; this.leaving = false; this.lastClock = clock;
    this.placeTrain(t, st);
    const M = t.train!, lim = M.length / 2 - 3, z0 = Math.max(-lim, Math.min(lim, seat.p.z));
    // nearest clear spot in the aisle
    for (let i = 0; i < 40; i++) {
      const pos = M.frame.toWorld({ x: seat.p.x * (i < 20 ? 1 : 0.5), y: 0, z: Math.max(-lim, Math.min(lim, z0 + ((i % 20) >> 1) * 0.4 * (i % 2 ? 1 : -1))) });
      if (M.walk.groundAt(pos, 0.4) && !M.walk.wallAt(pos, 0.45, 1.8)) return { pos, heading: seat.h + M.frame.h };
    }
    return { pos: M.frame.toWorld({ x: 0.5, y: 0, z: 0 }), heading: seat.h + M.frame.h };
  }
  private placeTrain(t: Track, st: TrainState) {
    const F = t.face, M = this.trainFor(t), along = t.d.along(st), ext = Math.max(0, F.half - 38.5);
    // The loop must start with the whole train well inside the bore.
    const lim = Math.max(this.def.tunnel - 64 - ext, F.half + M.length / 2 + 60 + 84);
    let a = along;
    if (a > lim && this.riding === t) a = lim - 84 + ((a - lim) % 84);
    const outside = 1 - Math.max(0, Math.min(1, (Math.abs(a) - 30 - ext) / 30));
    const p = this.f.toWorld({ x: F.x, y: F.y, z: F.dirZ * a }, _l);
    M.root.visible = true; M.calm = !!this.ctx.services.get<{ settings?: { reducedMotion?: boolean } }>('ui')?.settings?.reducedMotion;
    M.place(p.x, p.y, p.z, this.f.h + (F.dirZ > 0 ? Math.PI : 0), st.speed, outside, along);
    return M;
  }
  private arrive(on = false) {
    const w = this.host.walker(), to = this.nextStop(); if (!w || !to || this.leaving) return;
    this.leaving = true;
    const t = this.riding!, k = this.onward(), feet = w.feet();
    if (k >= 0 && feet && (on || this.riding!.d.route.stops[k].station === to)) {
      const M = t.train!;
      void this.host.rideOn(t, k, { p: M.frame.toLocal(feet), h: 0 }).catch((e) => { console.error('[transit] ride failed', e); this.leaving = false; });
      return;
    }
    void this.host.surface(to).finally(() => { this.riding = null; this.leaving = false; for (const t of this.tracks) t.d.reset(); });
  }

  private emit(type: 'transit:arrive' | 'transit:depart', t: Track, st: TrainState) { this.ctx.events.emit(type, this.ev(t, st)); }
  private ev(t: Track, st: TrainState): TransitEvent { return { pos: { x: t.train!.frame.x, y: t.train!.frame.y, z: t.train!.frame.z }, station: this.def.id, train: st.id, line: t.d.route.line }; }

  private get crowdSvc() { return this.ctx.services.get<CrowdsService>('crowds'); }
  crowdLevel() { return Math.max(0.12, crowding(this.net.stations.get(this.def.id)!, this.lastClock)); }

  /** Logic step, before the walker moves. */
  update(fi: FrameInfo, clock: number) {
    const dt = fi.dt, def = this.def, f = this.f, w = this.host.walker();
    if (this.lastClock >= 0 && Math.abs(clock - this.lastClock - dt) > 5) for (const t of this.tracks) if (t !== this.riding) t.d.reset();
    const first = this.lastClock < 0;
    this.lastClock = clock;
    const feet = w?.feet() ?? null, car = w?.carrier() ?? null;
    const pl = feet ? f.toLocal(feet, { x: 0, y: 0, z: 0 }) : null;
    // Until the transfer ends, `car` may still name a train of the station just left.
    if (this.grace > 0 && (this.host.carrying || !car)) { if (!this.host.carrying) this.grace -= dt; }
    else if (!this.leaving) {
      this.grace = 0;
      const now = car ? this.tracks.find((t) => t.train?.carrier.id === car) ?? null : null;
      if (now !== this.riding) { this.riding = now; this.rideStart = fi.time; }
    }
    const svc = this.crowdSvc;
    if (svc && !this.crowds.length) for (const g of def.build.groups) this.crowds.push({ h: svc.place(stationGroup(this.key, g, f, Math.round(CROWD * g.share * this.crowdLevel()), def.build.bakes)), level: g.level });

    this.tracks.forEach((t, i) => {
      const F = t.face, here = !!pl && Math.abs(pl.y - F.y) < 2.5;
      if (!here && this.riding !== t && !(pl && Math.abs(pl.y - F.y) < 4)) t.hurried = false;
      if (here && !t.hurried && !this.riding) { t.hurried = true; t.d.hurryAround(clock, 45, 14 + (i % 4) * 9); }
      const pinned = this.riding === t && t.d.state ? t.d.state.trip : -1;
      if (this.grace > 0 && this.riding === t) t.d.offset -= dt; // wait for the rider to be placed
      let st = this.noTrains ? null : t.d.step(clock, dt, pinned);
      if (st && pl && t.d.at(st) && Math.abs(pl.y - F.y) < 1 && Math.abs(pl.x - (F.psdX + F.side * 0.15)) < 0.55) { t.d.hold(st); st = t.d.step(clock, 0, pinned); }
      if (pinned >= 0 && !st) { this.arrive(); }
      const open = st && t.d.at(st) ? st.doors : 0;
      if (open !== t.open) { t.open = open; this.movePsd(i); }
      if (!st) { if (t.train) t.train.root.visible = false; t.was.id = ''; t.was.dwell = t.was.doors = false; t.was.open = 0; return; }
      const M = this.trainFor(t);
      const dw = t.d.at(st), doors = doorsOpening(t.was.doors, t.was.open, open);
      if (t.crowd && (t.seating ?? 0) !== M.seating) { t.crowd.release(); t.crowd = null; }
      t.seating = M.seating;
      if (!t.crowd && svc) t.crowd = svc.place(trainGroup(`${this.key}:${F.plat.letter}`, M.seats, M.root, this.riders()));
      this.placeTrain(t, st);
      M.setDoors(open);
      if (this.watching && (fi.frame % 10 === 0 || first)) M.display(st, def.id);
      if (t.was.id === st.id && !first && this.watching) {
        if (dw && !t.was.dwell) this.emit('transit:arrive', t, st);
        if (!dw && t.was.dwell) this.emit('transit:depart', t, st);
        if (doors !== t.was.doors) this.ctx.events.emit('transit:doors', { ...this.ev(t, st), open: doors });
      }
      t.was.id = st.id; t.was.dwell = dw; t.was.doors = doors; t.was.open = open;
      if (this.riding === t) {
        if (dw) { this.rideStart = fi.time; t.d.shorten(st); }
        else if (this.inbound && st.stop === t.d.k) this.rideStart = fi.time;
        else if (st.dwelling || st.u > 0.9 || st.stop !== t.d.k + 1 || fi.time - this.rideStart > 40) this.arrive();
        if (dw || st.stop !== t.d.k) this.inbound = false;
      }
    });

    let moved = false;
    for (const g of def.build.gates) {
      const sw = g.axis === 'z', across = pl ? (sw ? pl.z - g.z : pl.x - g.x) : 0, through = pl ? (sw ? g.x - pl.x : g.z - pl.z) : 0;
      const near = !!pl && Math.abs(pl.y - g.y) < 1 && Math.abs(across) < g.w / 2 + 0.1 && Math.abs(through) < 2.4;
      if (near) {
        if (g.hold <= 0 && g.open < 0.05) this.ctx.events.emit('transit:gate', { pos: f.w(g.x, g.y, g.z), station: def.id, entering: through * g.into > 0 });
        g.hold = 1.2;
      } else g.hold -= dt;
      const o = Math.max(0, Math.min(1, g.open + (g.hold > 0 ? 4 : -2.5) * dt));
      if (o !== g.open) { g.open = o; moved = true; }
    }
    if (moved) this.moveFlaps();
    if (pl && w && !this.moving) for (const m of def.build.movers) if (m.auto && Math.abs(pl.y - m.at[1]) < 1.5 && Math.hypot(pl.x - m.at[0], pl.z - m.at[2]) < m.auto) this.move(w, m);

    this.tick -= dt;
    if (this.tick <= 0 && (this.watching || first)) { this.tick = 1; this.refresh(); }
  }
  private riders() { return Math.round(10 + 110 * this.crowdLevel()); }
  refresh() {
    let dirty = false;
    for (const t of this.tracks) {
      const n = t.d.next(this.lastClock, 2), P = t.face.plat;
      const h = (k: number) => (n[k] ? t.d.route.trips[n[k].trip].head : P.dest);
      const a = n[0] ? eta(n[0].eta) : 'No service', b = n[1] ? `Next: ${h(1)}  ${eta(n[1].eta)}` : '';
      const key = h(0) + a + b;
      if (key !== t.text) { t.text = key; dirty = true; t.face.screen.paint((g, w, hh) => platDisplay(g, w, hh, P.color, h(0), a, b)); }
    }
    if (dirty) this.tex.needsUpdate = true;
  }

  /** Local position of a world point. */
  local(p: Vec3, out: Vec3 = { x: 0, y: 0, z: 0 }) { return this.f.toLocal(p, out); }

  /** Name of the level under a world point. */
  levelAt(p: Vec3): string | null {
    const l = this.local(p, _l), b = this.def.bounds;
    if (l.y > -1.5 || !inside(b, l.x, l.z)) return null;
    let best = this.def.levels[this.def.levels.length - 1].name, by = -Infinity;
    for (const L of this.def.levels) if (L.y <= l.y + 2.5 && L.y > by) { by = L.y; best = L.name; }
    return best;
  }

  /** Visibility and reflections, after the camera has moved. Returns the enclosure at the camera. */
  late(fi: FrameInfo): number {
    const cam = this.ctx.camera, l = this.local(cam.position, { x: 0, y: 0, z: 0 }), def = this.def, R = this.riding;
    let deep = this.deepAt(cam.position);
    let encl = !!R || (deep && def.enclosed(l.x, l.y - 1.6, l.z));
    let shut = !!R || (deep && l.y < -2.2);
    if (this.peers.length) {
      const other = this.peers.find((q) => q.riding);
      if (other) deep = false;
      else if (!deep) for (const q of this.peers) if (q.deepAt(cam.position)) {
        const o = q.local(cam.position); deep = true; encl = q.def.enclosed(o.x, o.y - 1.6, o.z); shut = o.y < -2.2; break;
      }
      this.root.visible = !other;
    }
    if (deep && !this.watching) this.tick = 0;
    this.watching = deep; this.enclosed = deep && shut;
    const far = 80 * this.ctx.quality.distanceScale;
    for (const [name, g] of this.chunks) {
      const m = def.mouths.find((q) => q.chunk === name);
      if (m) g.visible = !R && Math.hypot(l.x - m.r[0], l.z - (m.r[1] + m.r[3]) / 2) < (encl ? 50 : deep ? 400 : far);
      else g.visible = deep && def.chunkVisible(name, l.y - 1.6, l.z) && (this.enclosed || name === 'concourse');
    }
    def.mouths.forEach((m, i) => {
      const g = this.chunks.get(m.chunk)!, on = g.visible, p = this.portals[i].mesh;
      p.visible = on && !deep; g.children.forEach((o) => { if (o instanceof THREE.InstancedMesh) o.visible = on; });
      g.visible = on && deep;
    });
    for (const c of this.crowds) {
      const L = def.levels.find((q) => q.name === c.level);
      const on = deep && !R && (def.crowdVisible ? def.crowdVisible(c.level, l.y) : !L || Math.abs(l.y - 1.6 - L.y) < 6); if (on !== c.on) { c.on = on; c.h.setVisible?.(on); } }
    for (const t of this.tracks) {
      const M = t.train; if (!M || !t.d.state) continue;
      M.root.visible = R === t || (deep && Math.abs(l.y - 1.6 - t.face.y) < 5);
      if (M.root.visible && R !== t && t.d.along(t.d.state) > this.def.tunnel) M.root.visible = false;
      if (M.root.visible) { const q = M.frame.toLocal(cam.position); M.lod(q.z, R === t ? 40 : Math.abs(q.x) < 12 ? 28 : 14); }
    }
    this.moveSteps(fi.time);
    if (deep) { this.extra?.update?.(fi); this.baked?.update(); }
    this.hideStray(deep);
    if (this.probes) {
      if (this.probes.pending && this.enclosed) this.captureProbe();
      if (deep && !R) this.probes.use(l.x, l.y, l.z); else this.probes.off();
    }
    if (this.mirror) {
      const L = def.levels.find((q) => l.y > q.y && l.y < q.y + 3.5);
      if (encl && L && !R && (!this.peers.length || this.primary)) this.mirror.render(this.ctx.renderer, this.root, cam, this.f.y + L.y); else this.mirror.off();
    }
    const encl2 = R ? 1 : deep ? def.enclosure(l.x, l.y - 1.6, l.z) : 0;
    const M = R?.train ?? null, cz = M ? M.frame.toLocal(cam.position, _l).z : 0;
    this.cabin?.update(this.ctx.renderer, this.root, cam, M?.env ?? null, M?.frame ?? null, cz, M ? M.carAt(cz) : 0, fi.dt);
    this.look.update(this.primary || R ? encl2 : 0, M ? { env: M.env, frame: M.frame, stock: M.stock, z: cz } : null);
    return encl2;
  }

  private baked: ReturnType<typeof attachBaked> | null = null;
  /** GPU memory of this station's baked halls. */
  bakedMemory() { return this.baked?.memory() ?? { bytes: 0, texBytes: 0 }; }

  /** The part the camera is in, among several. */
  primary = true;
  deepAt(p: Vec3) {
    if (this.riding) return true;
    const l = this.local(p, _l), def = this.def;
    return (l.y < -0.8 && inside(def.bounds, l.x, l.z)) || def.mouths.some((m) => inside(m.r, l.x, l.z) && l.y < 1.0);
  }
  pose(p: V3) { return this.f.w(...p); }

  /** The default water plane crosses entrance shafts while the street is still drawn. */
  private stray: THREE.Object3D | null = null;
  private hideStray(on: boolean) {
    if (on && !this.stray) { const w = this.ctx.cityRoot.children.find((o) => o.name === 'water' && o.visible); if (w) { w.visible = false; this.stray = w; } }
    else if (!on && this.stray) {
      // While the engine hides the surface it restores userData.wasVisible later.
      if (this.stray.userData.surface && !this.ctx.surfaceVisible) this.stray.userData.wasVisible = true; else this.stray.visible = true;
      this.stray = null;
    }
  }

  dispose() {
    this.unbind(); this.hideStray(false);
    for (const c of this.crowds) c.h.release();
    for (const t of this.tracks) { t.crowd?.release(); t.train?.dispose(); }
    clearTrainCache(); this.mirror?.dispose(); dropField(this.shared);
    for (const o of this.owned) o.dispose();
    this.root.removeFromParent();
  }
}
const inside = (r: Rect, x: number, z: number) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
