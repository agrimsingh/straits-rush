import * as THREE from 'three';
import type { FarProxyOpts, Streamer, WorldContext } from '../../../core/world-types';
import { realTimeout, yieldNow } from './clock';
import { createFader, FadeMaterials, type Fader } from './fade';
import { bakeImpostorSteps, worldBox, type FarProxy } from './impostor';
import { bakeProxyMesh } from './proxy';

export interface AttachOpts extends FarProxyOpts {
  /** Where the proxy is parented; defaults to the far-field root under ctx.cityRoot. Must be at identity. */
  parent?: THREE.Object3D;
  /** Handle visibility yourself instead of letting the manager toggle source.visible. */
  onSwitch?(far: boolean, proxy: FarProxy): void;
  /** false defers baking until the camera is 60% of the way to `distance`. */
  eager?: boolean;
  /** mesh mode: drop parts smaller than this radius. */
  minPartSize?: number;
}
export interface FarHandle {
  readonly ready: Promise<FarProxy | null>;
  readonly proxy: FarProxy | null;
  readonly isFar: boolean;
  rebake(): Promise<FarProxy | null>;
  dispose(): void;
}
interface Entry { src: THREE.Object3D; o: Required<Pick<AttachOpts, 'distance' | 'fadeBand' | 'mode'>> & AttachOpts; proxy: FarProxy | null; sphere: THREE.Sphere; ready: Promise<FarProxy | null> | null; far: boolean; fader: Fader | null; ctl: AbortController; wasVisible: boolean; srcMode: boolean }

/**
 * Opt-in far-field replacements. Nothing is touched until `attach` or `add` is called,
 * and the source stays authoritative until its proxy has been baked.
 */
export class FarField {
  readonly root = new THREE.Group();
  private entries = new Set<Entry>();
  private inflight = 0;
  private fades: FadeMaterials;
  private eye = new THREE.Vector3();
  constructor(private ctx: Pick<WorldContext, 'renderer' | 'scene' | 'materials' | 'quality'> & Partial<Pick<WorldContext, 'camera'>>, private streamer?: Streamer) {
    this.root.name = 'farField';
    this.root.userData.surface = true;
    this.fades = new FadeMaterials(ctx.renderer);
  }
  get pending() { return this.inflight; }
  get bytes() { let n = 0; for (const e of this.entries) n += e.proxy?.bytes ?? 0; return n; }

  /** Bake without managing visibility. You own the result. */
  async bake(src: THREE.Object3D, o: AttachOpts = {}, signal?: AbortSignal): Promise<FarProxy | null> {
    this.inflight++;
    try {
      if (o.mode === 'mesh') return await bakeProxyMesh(src, o, this.ctx.materials, o.minPartSize);
      const it = bakeImpostorSteps({ renderer: this.ctx.renderer, scene: this.ctx.scene, materials: this.ctx.materials }, src, o);
      let out: FarProxy | null = null;
      const steps = (function* () { out = yield* it; })();
      const ok = this.streamer?.schedule ? await this.streamer.schedule(steps, { signal, priority: 2000, label: 'impostor' }) : await runSliced(steps, signal);
      if (!ok) { (out as FarProxy | null)?.dispose(); return null; }
      return out;
    } finally { this.inflight--; }
  }

  /** Show a stand-alone proxy beyond `showBeyond` metres; ownership passes to the manager. */
  add(proxy: FarProxy, showBeyond = 0, parent: THREE.Object3D = this.root) {
    parent.add(proxy.object);
    const e = this.entry(new THREE.Object3D(), { distance: showBeyond, fadeBand: 0, parent });
    e.proxy = proxy; e.sphere = proxy.sphere; e.srcMode = false; e.ready = Promise.resolve(proxy);
    return () => this.release(e);
  }

  /** Replace `src` with a baked proxy beyond `o.distance`. */
  attach(src: THREE.Object3D, o: AttachOpts = {}): FarHandle {
    const e = this.entry(src, o);
    const self = this;
    if (o.eager !== false) this.start(e);
    return {
      get ready() { return e.ready ?? self.start(e); },
      get proxy() { return e.proxy; },
      get isFar() { return e.far; },
      rebake: () => self.start(e),
      dispose: () => self.release(e),
    };
  }

  private entry(src: THREE.Object3D, o: AttachOpts): Entry {
    const box = worldBox(src);
    const e: Entry = { src, o: { mode: 'impostor', distance: 1500, fadeBand: 0, ...o }, proxy: null, sphere: box.isEmpty() ? new THREE.Sphere(src.getWorldPosition(new THREE.Vector3()), 1) : box.getBoundingSphere(new THREE.Sphere()), ready: null, far: false, fader: null, ctl: new AbortController(), wasVisible: true, srcMode: true };
    this.entries.add(e);
    return e;
  }

  private start(e: Entry) {
    e.ctl.abort();
    const ctl = (e.ctl = new AbortController());
    const was = e.src.visible;
    e.src.visible = true;
    const p = this.bake(e.src, e.o, ctl.signal);
    e.src.visible = was;
    return (e.ready = p.then((px) => {
      if (ctl.signal.aborted || !this.entries.has(e)) { px?.dispose(); return null; }
      if (!px) return e.proxy;
      this.setNear(e);
      e.proxy?.dispose();
      e.proxy = px; e.sphere = px.sphere;
      px.object.visible = false;
      (e.o.parent ?? this.root).add(px.object);
      if (this.ctx.camera) this.apply(e, this.ctx.camera.getWorldPosition(this.eye));
      return px;
    }, (err) => { console.error('[farField] bake failed', err); return null; }));
  }

  private setNear(e: Entry) {
    e.fader?.end(); e.fader = null;
    if (e.proxy) e.proxy.object.visible = false;
    if (e.far && e.srcMode) { if (e.o.onSwitch) e.o.onSwitch(false, e.proxy!); else e.src.visible = e.wasVisible; }
    e.far = false;
  }

  private apply(e: Entry, eye: THREE.Vector3) {
    const d = Math.max(0, eye.distanceTo(e.sphere.center) - e.sphere.radius), D = e.o.distance * (this.ctx.quality?.distanceScale ?? 1), B = e.o.fadeBand;
    if (!e.proxy) { if (!e.ready && d > D * 0.6) void this.start(e); return; }
    if (!e.srcMode) { e.proxy.object.visible = d >= D - (e.far ? D * 0.05 : 0); e.far = e.proxy.object.visible; return; }
    const t = B > 0 ? THREE.MathUtils.clamp((d - D) / B, 0, 1) : d > D + (e.far ? -D * 0.08 : 0) ? 1 : 0;
    if (t <= 0) { this.setNear(e); return; }
    if (!e.far && e.src.visible === false && !e.o.onSwitch) return; // owner hid it
    e.proxy.object.visible = true; e.proxy.setFade(t);
    if (t >= 1) {
      e.fader?.end(); e.fader = null;
      if (!e.far) { e.far = true; e.wasVisible = e.src.visible; if (e.o.onSwitch) e.o.onSwitch(true, e.proxy); else e.src.visible = false; }
      return;
    }
    if (e.far) { e.far = false; if (e.o.onSwitch) e.o.onSwitch(false, e.proxy); else e.src.visible = e.wasVisible; }
    if (!e.o.onSwitch) { e.fader ??= createFader({ object: e.src }, false, this.fades); e.fader.set(t); }
  }

  update(camera: THREE.Camera) {
    if (!this.entries.size) return;
    camera.getWorldPosition(this.eye);
    for (const e of this.entries) this.apply(e, this.eye);
  }
  async settle(timeoutMs = 15000) {
    let stop = () => {};
    await Promise.race([Promise.all([...this.entries].map((e) => e.ready)), new Promise<void>((r) => { stop = realTimeout(timeoutMs, r); })]);
    stop();
  }

  private release(e: Entry) {
    if (!this.entries.has(e)) return;
    this.setNear(e);
    this.entries.delete(e); e.ctl.abort(); e.proxy?.dispose();
  }
  dispose() { for (const e of [...this.entries]) this.release(e); this.fades.dispose(); this.root.removeFromParent(); }
}

async function runSliced(it: Iterator<unknown>, signal?: AbortSignal) {
  let t = performance.now(), n = 0;
  while (!it.next().done) {
    if (signal?.aborted) { it.return?.(); return false; }
    if (performance.now() - t > 4 || ++n > 8) { await yieldNow(); t = performance.now(); n = 0; }
  }
  return true;
}
