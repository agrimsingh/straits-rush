// Rests the planar water reflection while only a sliver of water is on screen.
import * as THREE from 'three';
import type { GameParams } from '../../core/params';
import { WaterGate } from './gate';
import { WaterMeter } from './meter';

export interface WaterLike { reflectionRest?: ((level: number) => boolean) | null }
export interface MeterLike {
  readonly busy: boolean;
  start(scene: THREE.WebGLRenderTarget, vp: THREE.Matrix4, eye: THREE.Vector3, level: number, reversed: boolean): boolean;
  poll(): number | null;
  dispose(): void;
}
export interface GateStats { enabled: boolean; reason: string | null; resting: boolean; share: number; readings: number; frames: number; rested: number }
export interface WaterGateService { stats(): GateStats; setEnabled(on: boolean): void; reset(): void }

declare module '../../core/world-types' {
  interface ServiceMap { perfWaterGate: WaterGateService }
}

export const idleGateStats = (reason: string | null): GateStats => ({ enabled: false, reason, resting: false, share: -1, readings: 0, frames: 0, rested: 0 });

const off = (v: string | null | undefined) => v != null && ['0', 'false', 'off', 'no'].includes(v.toLowerCase());
/**
 * Why the gate stays off, or null. It is off unless `?watergate=1`: measuring water coverage cost more
 * live frame rate than resting the reflection saved. Readings arrive late, so captures keep the reflection.
 */
export function gateBlock(p: Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox'>): string | null {
  const q = p.raw, v = q.get('watergate');
  if (v !== '1') return 'watergate=0';
  if (p.manual || (q.has('capture') && !off(q.get('capture'))) || q.has('gibake')) return 'capture';
  if (p.sandbox !== undefined || q.has('sandbox') || q.has('scene')) return 'sandbox';
  return null;
}

export interface GateHost {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; water: WaterLike;
  /** Main camera while the gate may act. */
  camera(): THREE.Camera | null;
  meter?: MeterLike;
}

export class WaterGateDriver {
  enabled = true;
  readonly gate = new WaterGate();
  readonly stats: GateStats = { ...idleGateStats(null), enabled: true };
  private meter: MeterLike;
  private frame = 0;
  private gen = 0;
  private asked: { gen: number; frame: number }[] = [];
  private fwd = new THREE.Vector3();
  /** Scene frames drawn since the hook was last asked. */
  private unseen = 0;
  private dir = new THREE.Vector3();
  private last = -Infinity;
  private level = NaN;
  private target: THREE.WebGLRenderTarget | null = null;
  private vp = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private prev = new THREE.Vector3(Infinity, 0, 0);
  private now = new THREE.Vector3();
  private reversed = false;
  private undo: () => void;
  private gone = false;

  constructor(private host: GateHost) {
    this.meter = host.meter ?? new WaterMeter(host.renderer);
    const s = host.scene, before = s.onBeforeRender, self = this;
    const hook = function (this: THREE.Scene, ...a: Parameters<THREE.Object3D['onBeforeRender']>) {
      before.apply(this, a);
      const t = a[0].getRenderTarget(), cam = a[2];
      if (t?.depthTexture && t.texture.name === 'post.scene' && cam === host.camera()) {
        self.unseen++; self.target = t; self.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        self.eye.setFromMatrixPosition(cam.matrixWorld); self.reversed = !!(cam as THREE.PerspectiveCamera & { reversedDepth?: boolean }).reversedDepth;
      }
    };
    s.onBeforeRender = hook;
    const rest = (level: number) => this.step(level);
    host.water.reflectionRest = rest;
    this.undo = () => { if (s.onBeforeRender === hook) s.onBeforeRender = before; if (host.water.reflectionRest === rest) host.water.reflectionRest = null; };
  }

  reset() { this.gen++; this.gate.reset(); this.stats.resting = false; this.stats.share = -1; this.target = null; }

  private step(level: number): boolean {
    if (this.gone) return false;
    try {
      const target = this.target, gap = this.unseen > 3; this.target = null; this.unseen = 0;
      const cam = this.enabled ? this.host.camera() : null;
      if (!cam) {
        if (this.gate.share >= 0 || this.asked.length) { this.reset(); while (this.asked.length && this.meter.poll() !== null) this.asked.shift(); }
        return false;
      }
      const P = this.gate.policy, f = ++this.frame;
      this.now.setFromMatrixPosition(cam.matrixWorld); this.dir.setFromMatrixColumn(cam.matrixWorld, 2);
      if (gap || level !== this.level || this.now.distanceTo(this.prev) > P.cutDist || (this.gate.resting && this.dir.dot(this.fwd) < Math.cos(P.cutTurn))) { this.reset(); this.level = level; }
      else if (target && !this.meter.busy && f - this.last >= this.gate.interval && this.meter.start(target, this.vp, this.eye, level, this.reversed)) { this.last = f; this.asked.push({ gen: this.gen, frame: f }); }
      this.prev.copy(this.now); this.fwd.copy(this.dir);
      for (let v = this.meter.poll(); v !== null; v = this.meter.poll()) {
        const q = this.asked.shift();
        if (q && q.gen === this.gen) { this.gate.record(v, q.frame); this.stats.readings++; }
      }
      const rest = this.gate.rests(f);
      this.stats.resting = rest; this.stats.share = this.gate.share; this.stats.frames++; if (rest) this.stats.rested++;
      return rest;
    } catch (err) {
      console.warn('[perf] water gate disabled after error', err);
      this.dispose('error');
      return false;
    }
  }

  dispose(reason: string | null = null) {
    if (this.gone) return;
    this.gone = true; this.undo(); this.meter.dispose();
    Object.assign(this.stats, { enabled: false, reason, resting: false });
  }
}
