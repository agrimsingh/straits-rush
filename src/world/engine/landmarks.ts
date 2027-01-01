import * as THREE from 'three';
import { bootTrace } from '../../core/bootTrace';
import { disposeObject } from '../../core/materials';
import { objectBytes, objectTextureBytes } from './meshData';
import type { BudgetLease } from './stream/budget';
import type { FarField, FarHandle } from './stream/farfield';
import { SwapGate } from './stream/swapGate';
import type { CameraPose, FrameInfo, LandmarkModule, ModuleInstance, WorldContext } from '../../core/world-types';

export const asInstance = (r: ModuleInstance | THREE.Object3D): ModuleInstance => ((r as THREE.Object3D).isObject3D ? { object: r as THREE.Object3D } : (r as ModuleInstance));
export const disposeInstance = (i: ModuleInstance) => { if (i.dispose) { i.object.removeFromParent(); i.dispose(); } else disposeObject(i.object); };
export function placeLandmark(m: LandmarkModule, i: ModuleInstance) {
  i.object.name ||= m.id;
  if (m.space !== 'world') { i.object.position.set(m.origin.x, m.origin.y, m.origin.z); i.object.rotation.y = m.heading ?? 0; }
  return i;
}
export function landmarkView(m: LandmarkModule, name?: string): CameraPose {
  const v = m.views && (name ? m.views[name] : Object.values(m.views)[0]);
  if (v) return v;
  const d = Math.max(m.radius * 3, m.height * 1.8);
  return { pos: { x: m.origin.x - d * 0.7, y: m.origin.y + m.height * 0.4, z: m.origin.z + d * 0.7 }, target: { x: m.origin.x, y: m.origin.y + m.height * 0.5, z: m.origin.z } };
}

/** LOD index for distances at which each coarser LOD begins, with hysteresis on the way back. */
export function landmarkLod(d: number, lods: readonly number[], scale: number, current: number, h = 0): number {
  let lod = 0;
  for (const x of lods) if (d > x * scale) lod++;
  // Hold the finer LOD slightly past its boundary, mirroring tile streaming.
  if (current >= 0 && lod > current) while (lod > current && d <= lods[lod - 1] * scale * (1 + h)) lod--;
  return lod;
}

interface Entry { hurry?: () => void; m: LandmarkModule; i?: ModuleInstance; loading?: Promise<void>; lod: number; failed?: boolean; far?: FarHandle; farLoading?: Promise<void>; parked?: boolean; snap?: boolean; bytes?: number; tex?: object[]; gate?: SwapGate }
interface Gate { prewarm(o: THREE.Object3D, opts: { timeoutMs: number }): Promise<unknown> }
const NONE: number[] = [];
export class LandmarkManager {
  readonly root = new THREE.Group();
  private entries: Entry[];
  /** Fraction past a boundary before a coarser LOD applies. settle() ignores history. */
  hysteresis = 0.08;
  prewarm = true;
  ctx!: WorldContext;
  /** Landmarks with a loadDistance built at once outside settle(). */
  maxConcurrent = 4;
  private active = 0;
  private queue: Entry[] = [];
  private lease: BudgetLease | null = null;
  private bytes = 0;
  /** Opt in: account landmark memory in the shared budget and shorten load distances under pressure. */
  shareBudget(on = true) {
    if (!on) { this.lease?.leave(); this.lease = null; return; }
    this.lease ??= this.ctx.services.get('streamBudget')?.join('engine-landmarks', { subsystem: 'landmarks' }) ?? null;
    this.bytes = 0; this.texTaken = new WeakSet();
    for (const e of this.entries) if (e.i) this.weigh(e);
  }
  private texTaken = new WeakSet<object>();
  private weigh(e: Entry) {
    const o = e.i!.object, claim = { taken: this.texTaken, claimed: [] as object[] };
    const b = e.i!.memoryBytes ?? objectBytes(o) + objectTextureBytes(o, true, claim);
    e.bytes = b; e.tex = claim.claimed; this.bytes += b; this.lease!.report(this.bytes);
  }
  private reach() { return this.ctx.quality.distanceScale * (this.lease?.detailScale ?? 1); }
  constructor(mods: LandmarkModule[]) { this.root.name = 'landmarks'; this.root.visible = false; this.entries = mods.map((m) => ({ m, lod: -1 })); }
  private dist(e: Entry, p: THREE.Vector3) { return Math.max(0, Math.hypot(p.x - e.m.origin.x, p.z - e.m.origin.z) - e.m.radius); }
  private wants(e: Entry, p: THREE.Vector3) { return !e.failed && (e.m.loadDistance === undefined || this.dist(e, p) < e.m.loadDistance * this.reach()); }
  private load(e: Entry, now = false) {
    if (!e.loading && e.m.loadDistance !== undefined) this.active++;
    e.loading ??= (async () => {
      try {
        const i = placeLandmark(e.m, asInstance(await bootTrace.span(`landmark:${e.m.id}`, () => e.m.build(this.ctx))));
        // Shaders and geometry are prepared off-screen so the first visible frame doesn't stall.
        const warmer = this.prewarm ? this.ctx.services?.get<Gate>('perfPrewarm') : undefined;
        if (warmer && !now) {
          i.object.updateMatrixWorld(true);
          const hurried = new Promise<void>((ok) => (e.hurry = ok));
          await Promise.race([warmer.prewarm(i.object, { timeoutMs: 1000 }).catch(() => {}), hurried]);
          e.hurry = undefined;
        }
        e.i = i; e.lod = -1; this.root.add(i.object);
        const raw = this.ctx.params?.raw;
        if (warmer && !this.ctx.params?.manual && raw?.get('lmGate') !== '0' && raw?.get('prewarm') !== '0')
          e.gate = new SwapGate(i.object, (o) => warmer.prewarm(o, { timeoutMs: 1500 }), () => this.live && !e.parked, (p) => { this.ctx.track?.(p); });
        if (this.lease) this.weigh(e);
        if (e.m.farProxy && !e.far && !e.farLoading) e.farLoading = this.makeFar(e, i);
      } catch (err) { e.failed = true; console.error(`[landmark] ${e.m.id}`, err); this.ctx.events.emit('error', { source: e.m.id, message: String(err) }); }
      finally { e.loading = undefined; if (e.m.loadDistance !== undefined) this.active--; }
    })();
    return e.loading;
  }

  private async makeFar(e: Entry, i?: ModuleInstance) {
    const ff = this.ctx.services?.get<FarField>('farField'), o = e.m.farProxy!;
    if (!ff) return;
    try {
      let tmp: ModuleInstance | null = null;
      if (o.source) tmp = placeLandmark(e.m, { object: await o.source(this.ctx) });
      else if (!i) tmp = placeLandmark(e.m, asInstance(await bootTrace.span(`landmark:${e.m.id}`, () => e.m.build(this.ctx))));
      // Visibility goes through a callback so the proxy outlives an unloaded instance.
      e.far = ff.attach((tmp ?? i!).object, { fadeBand: 0, ...o, distance: o.distance ?? Math.max(800, (e.m.loadDistance ?? 1800) * 0.8), parent: this.root, onSwitch: (far) => { e.parked = far; if (e.i) e.i.object.visible = !far; } });
      await e.far.ready;
      if (tmp) disposeInstance(tmp);
    } catch (err) { console.error(`[landmark] ${e.m.id} far proxy`, err); }
  }

  /** False while settling, when swaps apply at once. */
  private live = false;
  /** After a live start, distant landmarks arrive a few at a time and pause while the near scene settles. */
  private defer: { near: number; until: number; trickle: boolean } | null = null;
  private trickling = 0;
  private later: Entry[] = [];
  /** Let the deferred distant landmarks stream in. */
  resume() { if (this.defer) this.defer.trickle = true; }
  private trickle(e: Entry) { this.trickling++; void this.load(e).finally(() => { this.trickling--; }); }
  /** Start loading landmarks near `p` ahead of the first frame. Without `build`, only fetch their code. */
  prefetch(p: THREE.Vector3, near: number, build: boolean) {
    this.defer = { near, until: 0, trickle: true };
    const list = this.entries.filter((e) => !e.i && !e.loading && this.wants(e, p) && this.dist(e, p) < near).sort((a, b) => this.dist(a, p) - this.dist(b, p));
    for (const e of list.slice(0, 6)) {
      if (build) void this.load(e);
      else try { void (e.m as { load?: () => Promise<unknown> }).load?.()?.catch?.(() => {}); } catch { /* build reports it later */ }
    }
  }
  /** Unloaded landmarks wanted at `p`, nearest first, each with a loader that resolves once it is in place. */
  pending(p: THREE.Vector3): { m: LandmarkModule; dist: number; load(): Promise<THREE.Object3D | null> }[] {
    return this.entries.filter((e) => !e.i && !e.loading && this.wants(e, p)).map((e) => ({ m: e.m, dist: this.dist(e, p), load: () => this.load(e).then(() => e.i?.object ?? null) })).sort((a, b) => a.dist - b.dist);
  }
  /** With `near`, waits only for landmarks within that distance and leaves the rest to stream in. */
  async settle(p: THREE.Vector3, near?: number) {
    if (!this.root.visible) return;
    if (near !== undefined) {
      this.defer = { near, until: performance.now() + 15000, trickle: false };
      const close = this.entries.filter((e) => this.wants(e, p) && this.dist(e, p) < near);
      for (const e of close) { e.gate?.release(); e.hurry?.(); if (e.lod >= 0) e.snap = true; }
      await Promise.all(close.filter((e) => !e.i).map((e) => this.load(e, true)));
      return;
    }
    this.defer = null;
    this.live = false;
    for (const e of this.entries) {
      e.gate?.release();
      e.hurry?.(); // a load begun on the first frame must not hold settling
      if (e.lod >= 0) e.snap = true;
      if (e.m.farProxy && !e.farLoading && !e.i && !this.wants(e, p)) e.farLoading = this.makeFar(e);
    }
    await Promise.all(this.entries.filter((e) => !e.i && this.wants(e, p)).map((e) => this.load(e, true)));
    await Promise.all(this.entries.map((e) => e.farLoading));
  }
  update(f: FrameInfo) {
    if (!this.root.visible) return;
    if (f.dt > 0) this.live = true;
    const cam = this.ctx.camera.position, scale = this.ctx.quality.distanceScale, reach = this.reach();
    for (const e of this.entries) {
      if (!e.i) {
        if (this.wants(e, cam)) {
          if (this.defer && !e.loading && this.dist(e, cam) >= this.defer.near) {
            if (this.defer.trickle || performance.now() > this.defer.until) this.later.push(e);
          } else if (e.m.loadDistance === undefined) void this.load(e); else if (!e.loading) this.queue.push(e);
        }
        else if (e.m.farProxy && !e.farLoading && !e.failed) e.farLoading = this.makeFar(e);
        continue;
      }
      const d = this.dist(e, cam);
      if (e.m.loadDistance !== undefined && d > e.m.loadDistance * reach * 1.25) {
        e.gate?.dispose(); e.gate = undefined;
        disposeInstance(e.i); e.i = undefined;
        if (this.lease) { this.bytes -= e.bytes ?? 0; for (const t of e.tex ?? []) this.texTaken.delete(t); this.lease.report(this.bytes); }
        continue;
      }
      if (e.parked) { e.i.object.visible = false; continue; }
      try {
        const lod = landmarkLod(d, e.m.lodDistances ?? NONE, scale, e.snap ? -1 : e.lod, this.hysteresis);
        e.snap = false;
        if (lod !== e.lod) { e.lod = lod; e.i.setLod?.(lod); }
        e.i.update?.(f, this.ctx, d);
      } catch (err) { console.error(`[landmark] ${e.m.id}`, err); e.i.update = undefined; }
      e.gate?.check();
    }
    if (this.defer) {
      const L = this.later;
      if (L.length && this.trickling < 3) {
        L.sort((a, b) => this.dist(a, cam) - this.dist(b, cam));
        for (let i = 0; i < L.length && this.trickling < 3; i++) this.trickle(L[i]);
      } else if (!L.length && this.defer.trickle) this.defer = null;
      L.length = 0;
    }
    const q = this.queue;
    if (q.length) {
      if (q.length > this.maxConcurrent - this.active) q.sort((a, b) => this.dist(a, cam) - this.dist(b, cam));
      for (let i = 0; i < q.length && this.active < this.maxConcurrent; i++) void this.load(q[i]);
      q.length = 0;
    }
  }
  get loaded() { return this.entries.filter((e) => e.i).map((e) => e.m.id); }
}
