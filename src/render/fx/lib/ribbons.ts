/**
 * Batched ribbon trails. One draw call per batch (lit decals or emissive trails).
 */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { fxColor } from './light';

export const RibbonStyle = {
  /** Hot filament inside a soft sheath, dissolving toward the tail. */
  Glow: 0,
  Soft: 1,
  /** Broken air or vapour filaments. param scrolls the noise (m-ish per second / 20). */
  Air: 2,
  /** Tyre mark. */
  Skid: 3,
  /** Constant thin bright line without built-in tail dissolve. */
  Line: 4,
  Foam: 5,
  /** Airborne water sheet: dense near the origin (t = 0), tearing into strands. `param` scrolls. */
  Sheet: 6,
  /** Low continuous trail of tyre smoke or dust, fraying with age. Use lit. */
  Vapour: 7,
  /** Lacy foam that breaks apart with age. */
  Wake: 8,
  /** Energy trail with pulses running down it and edges fraying into strands. `param`: pulse speed. */
  Trail: 9,
  /** Thin vapour that is strongest at the head and breaks up along its length. Use lit. */
  Smear: 10,
  /** Exposure-neutral air streak, tapered at both ends, that keeps the same contrast by day and night. */
  Rush: 11,
  /** Thin sheet of water tearing apart along its length; across -1 is the root, +1 the lip. Use lit. */
  Curtain: 12,
  /** Thin wingtip vapour that breaks up with age. Use lit. */
  Vortex: 13,
  /** Streaky cone of fine road spray. `param` scrolls noise. Use lit. */
  Mist: 15,
  /** Continuous, fully saturated cue ribbon that frays only near its tail. `param`: pulse speed. */
  Charge: 16,
  /** Steady saturated arc between two ends. `param` 0..1 places a pulse from the ends to the middle. */
  Bridge: 17,
} as const;
export type RibbonStyleId = (typeof RibbonStyle)[keyof typeof RibbonStyle];

export interface TrailOpts {
  lit?: boolean;
  style?: RibbonStyleId;
  /** 'camera' faces the viewer; 'flat' lies on the ground. */
  face?: 'camera' | 'flat';
  /** Full width in metres at head and tail. */
  width?: number; width1?: number;
  life?: number;
  color?: THREE.ColorRepresentation;
  intensity?: number;
  alpha?: number;
  /** Normalised age where alpha fade-out begins (1 = none). */
  fadeOut?: number;
  /** Metres between stored samples. */
  spacing?: number;
  maxPoints?: number;
  /** A jump longer than this breaks the trail. */
  maxJump?: number;
  cover?: number; core?: number; param?: number;
  seed?: number;
  /** Drift applied to every stored point, m/s. */
  drift?: Vec3;
}

const STRIDE = 19;
const PT = 12; // x y z age width alpha upx upy upz dist brk _

export class Trail {
  width: number; width1: number; life: number; intensity: number; alpha: number; fadeOut: number;
  spacing: number; maxJump: number; cover: number; core: number; param: number; style: number; seed: number;
  readonly flat: boolean;
  readonly color = new THREE.Color();
  readonly drift = new THREE.Vector3();
  /** @internal */ readonly pts: Float32Array;
  /** @internal */ readonly max: number;
  /** @internal Ring buffer; index of newest sample. */ head = 0;
  /** @internal */ n = 0;
  /** @internal Live leading point. */ readonly tip = new Float32Array(PT);
  /** @internal */ live = false;
  /** @internal */ dead = false;
  private dist = 0;

  /** @internal Use fx.trail(). */
  constructor(o: TrailOpts, lit: boolean) {
    this.flat = o.face === 'flat' || (o.face === undefined && lit);
    this.style = o.style ?? (lit ? RibbonStyle.Skid : RibbonStyle.Glow);
    this.width = o.width ?? 0.2; this.width1 = o.width1 ?? (lit ? this.width : this.width * 0.3);
    this.life = o.life ?? (lit ? 6 : 0.25);
    this.intensity = o.intensity ?? (lit ? 1 : 3); this.alpha = o.alpha ?? 1;
    this.fadeOut = o.fadeOut ?? (lit ? 0.6 : 0.3);
    this.spacing = o.spacing ?? (lit ? 0.6 : 0.4); this.maxJump = o.maxJump ?? 8;
    this.cover = o.cover ?? 0.15; this.core = o.core ?? 0.6; this.param = o.param ?? 1;
    this.seed = o.seed ?? Math.abs(Math.sin(seedCounter++ * 12.9898) * 437.585) % 1;
    this.color.copy(fxColor(o.color ?? (lit ? 0x111111 : 0xffffff)));
    if (o.drift) this.drift.set(o.drift.x, o.drift.y, o.drift.z);
    this.max = Math.max(2, o.maxPoints ?? 32);
    this.pts = new Float32Array(this.max * PT);
  }

  setColor(c: THREE.ColorRepresentation, intensity = this.intensity) { this.color.copy(fxColor(c)); this.intensity = intensity; return this; }

  /**
   * Move the head to `p`. Call every frame while emitting.
   * widthMul and alphaMul are baked into the samples; `up` orients flat trails.
   */
  move(p: Vec3, widthMul = 1, alphaMul = 1, up?: Vec3) {
    const T = this.tip, P = this.pts;
    T[0] = p.x; T[1] = p.y; T[2] = p.z; T[3] = 0; T[4] = widthMul; T[5] = alphaMul;
    T[6] = up?.x ?? 0; T[7] = up?.y ?? 1; T[8] = up?.z ?? 0;
    T[10] = 0;
    if (!this.live) { this.live = true; T[9] = this.dist; this.push(1); return; }
    const h = this.head * PT;
    const d = Math.hypot(p.x - P[h], p.y - P[h + 1], p.z - P[h + 2]);
    T[9] = P[h + 9] + d;
    if (d > this.maxJump) { this.push(1); return; }
    if (d >= this.spacing) this.push(0);
  }
  private push(brk: number) {
    this.head = (this.head + 1) % this.max;
    this.pts.set(this.tip, this.head * PT);
    this.pts[this.head * PT + 10] = brk;
    this.dist = this.tip[9];
    if (this.n < this.max) this.n++;
  }
  /** Stop emitting; existing samples fade out. The next move() starts a new strip. */
  stop() {
    if (!this.live) return;
    const h = this.head * PT;
    if (this.tip[9] - this.pts[h + 9] > 1e-3) this.push(0);
    this.live = false;
  }
  /** Stop and free once faded. Do not use the trail afterwards. */
  release() { this.stop(); this.dead = true; }
  clear() { this.n = 0; this.live = false; }
  get active() { return this.live || this.n > 0; }

  /** @internal */
  step(dt: number) {
    const P = this.pts, dx = this.drift.x * dt, dy = this.drift.y * dt, dz = this.drift.z * dt;
    for (let k = 0; k < this.n; k++) {
      const o = ((this.head - k + this.max) % this.max) * PT;
      P[o] += dx; P[o + 1] += dy; P[o + 2] += dz;
      if ((P[o + 3] += dt) >= this.life) {
        // Keep one expired point so the tail shrinks smoothly.
        if (k > 0) { this.n = k + 1; break; }
        if (!this.live) { this.n = 0; break; }
        if (this.n === 1) { P[o + 3] = this.life; break; }
      }
    }
    if (this.n === 1 && !this.live) this.n = 0;
  }
}
let seedCounter = 1;

export interface StrokeOpts {
  style?: RibbonStyleId; width?: number; width1?: number;
  color?: THREE.ColorRepresentation; intensity?: number;
  alpha?: number; alpha1?: number; cover?: number; core?: number; param?: number; seed?: number;
  /** Lie flat on a plane with this normal instead of facing the camera. */
  up?: Vec3;
  /** Offset added to the along-distance, to scroll noise. */
  scroll?: number;
}

export class RibbonBatch {
  readonly mesh: THREE.Mesh;
  private list: Trail[] = [];
  private data: Float32Array;
  private buf: THREE.InterleavedBuffer;
  private geo: THREE.BufferGeometry;
  private segs = 0;

  constructor(readonly lit: boolean, readonly cap: number, mat: THREE.Material) {
    this.data = new Float32Array(cap * 4 * STRIDE);
    this.buf = new THREE.InterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buf, 3, 0));
    ['rTan', 'rCol', 'rDat', 'rLook'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, 3 + i * 4)));
    const idx = new Uint32Array(cap * 6);
    for (let i = 0, v = 0, k = 0; i < cap; i++, v += 4, k += 6) { idx[k] = v; idx[k + 1] = v + 1; idx[k + 2] = v + 2; idx[k + 3] = v + 2; idx[k + 4] = v + 1; idx[k + 5] = v + 3; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = lit ? 'fx-decals' : 'fx-trails';
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.noMerge = true; this.mesh.userData.reflection = false;
  }
  get drawn() { return this.geo.drawRange.count / 6; }
  add(o: TrailOpts) { const t = new Trail(o, this.lit); this.list.push(t); return t; }

  private vert(q: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, tw: number, across: number, t: number, m: number, a: number) {
    const d = this.data, L = LOOK;
    d[q] = x; d[q + 1] = y; d[q + 2] = z;
    d[q + 3] = tx; d[q + 4] = ty; d[q + 5] = tz; d[q + 6] = tw;
    d[q + 7] = L[0]; d[q + 8] = L[1]; d[q + 9] = L[2]; d[q + 10] = a;
    d[q + 11] = across; d[q + 12] = t; d[q + 13] = m; d[q + 14] = L[3];
    d[q + 15] = L[4]; d[q + 16] = L[5]; d[q + 17] = L[6]; d[q + 18] = L[7];
  }
  /** Emit one point pair. */
  private pair(q: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, w: number, upx: number, upy: number, upz: number, flat: boolean, t: number, m: number, a: number) {
    const hw = Math.max(0.002, w * 0.5);
    let tw = hw;
    if (flat) {
      const sx = ty * upz - tz * upy, sy = tz * upx - tx * upz, sz = tx * upy - ty * upx;
      const l = Math.hypot(sx, sy, sz) || 1;
      tx = (sx / l) * hw; ty = (sy / l) * hw; tz = (sz / l) * hw; tw = 0;
    }
    this.vert(q, x, y, z, tx, ty, tz, tw, -1, t, m, a);
    this.vert(q + STRIDE, x, y, z, tx, ty, tz, tw, 1, t, m, a);
  }

  /**
   * Draw a polyline for this frame. `xyz` holds `count` packed points.
   * `shape` optionally scales width and alpha (0..1) along the stroke.
   */
  stroke(xyz: ArrayLike<number>, count: number, o: StrokeOpts, shape?: (t: number, i: number) => number) {
    if (count < 2) return;
    const c = fxColor(o.color ?? 0xffffff), k = this.lit ? 1 : o.intensity ?? 3;
    LOOK[0] = c.r * k; LOOK[1] = c.g * k; LOOK[2] = c.b * k; LOOK[3] = o.style ?? (this.lit ? RibbonStyle.Soft : RibbonStyle.Line);
    LOOK[4] = o.cover ?? 0.15; LOOK[5] = o.core ?? 0.6; LOOK[6] = o.seed ?? 0; LOOK[7] = o.param ?? 1;
    const w0 = o.width ?? 0.1, w1 = o.width1 ?? w0, a0 = o.alpha ?? 1, a1 = o.alpha1 ?? a0;
    const up = o.up, flat = !!up;
    let m = o.scroll ?? 0;
    for (let i = 0; i < count; i++) {
      const j = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(count - 1, i + 1) * 3;
      if (i > 0) m += Math.hypot(xyz[j] - xyz[a], xyz[j + 1] - xyz[a + 1], xyz[j + 2] - xyz[a + 2]);
      const t = i / (count - 1), s = shape ? shape(t, i) : 1;
      const arg = (q: number) => this.pair(q, xyz[j], xyz[j + 1], xyz[j + 2], xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2],
        (w0 + (w1 - w0) * t) * s, up?.x ?? 0, up?.y ?? 1, up?.z ?? 0, flat, t, m, Math.min(1, s * 1.5) * (a0 + (a1 - a0) * t));
      if (i > 0) { arg(this.segs * 4 * STRIDE + 2 * STRIDE); this.segs++; }
      if (i === count - 1 || this.segs >= this.cap) break;
      arg(this.segs * 4 * STRIDE);
    }
  }

  step(dt: number) {
    for (let i = 0; i < this.list.length; i++) {
      const t = this.list[i];
      t.step(dt);
      if (t.dead && t.n === 0) { this.list[i] = this.list[this.list.length - 1]; this.list.pop(); i--; }
    }
  }

  private kept = 0;
  flush(hold = false) {
    // Immediate strokes occupy the front of the buffer.
    if (hold) this.segs = this.kept;
    this.kept = this.segs;
    for (const tr of this.list) if (tr.n > 0) this.emit(tr);
    this.mesh.visible = this.segs > 0;
    this.geo.setDrawRange(0, this.segs * 6);
    if (this.segs) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.segs * 4 * STRIDE); this.buf.needsUpdate = true; }
    this.segs = 0;
  }

  private emit(tr: Trail) {
    const P = tr.pts, k = this.lit ? 1 : tr.intensity;
    LOOK[0] = tr.color.r * k; LOOK[1] = tr.color.g * k; LOOK[2] = tr.color.b * k; LOOK[3] = tr.style;
    LOOK[4] = tr.cover; LOOK[5] = tr.core; LOOK[6] = tr.seed; LOOK[7] = tr.param;
    // Gather newest to oldest into a scratch run, then walk it.
    let total = 0;
    const run = scratch(tr.max + 1);
    if (tr.live) {
      const h = tr.head * PT;
      if (tr.tip[9] - P[h + 9] > 1e-3 || P[h + 3] > 0) { run.set(tr.tip, 0); total = 1; }
    }
    for (let i = 0; i < tr.n; i++) { const o = ((tr.head - i + tr.max) % tr.max) * PT; run.set(P.subarray(o, o + PT), total++ * PT); }
    for (let i = 0; i < total; i++) {
      const o = i * PT;
      const hasPrev = i > 0 && run[o - PT + 10] === 0, hasNext = i < total - 1 && run[o + 10] === 0;
      if (!hasPrev && !hasNext) continue;
      const a = hasPrev ? o - PT : o, b = hasNext ? o + PT : o;
      const t = Math.min(1, run[o + 3] / tr.life);
      let al = tr.alpha * run[o + 5] * (t > tr.fadeOut ? 1 - (t - tr.fadeOut) / Math.max(1e-3, 1 - tr.fadeOut) : 1);
      // Soften hard ends of strips.
      if (!hasNext || (!hasPrev && i >= (tr.live ? 1 : 0))) al = 0;
      const w = (tr.width + (tr.width1 - tr.width) * t) * run[o + 4];
      let tx = run[a] - run[b];
      const ty = run[a + 1] - run[b + 1], tz = run[a + 2] - run[b + 2];
      if (tx * tx + ty * ty + tz * tz < 1e-10) tx = 1;
      const emitPair = (q: number) => this.pair(q, run[o], run[o + 1], run[o + 2], tx, ty, tz, w, run[o + 6], run[o + 7], run[o + 8], tr.flat, t, run[o + 9], al);
      if (hasPrev) { emitPair(this.segs * 4 * STRIDE + 2 * STRIDE); this.segs++; }
      if (hasNext) { if (this.segs >= this.cap) return; emitPair(this.segs * 4 * STRIDE); }
    }
  }

  clear() { this.list = []; this.segs = 0; this.kept = 0; this.mesh.visible = false; }
  dispose() { this.clear(); this.mesh.removeFromParent(); this.geo.dispose(); }
}

const LOOK = new Float32Array(8);
let scr = new Float32Array(256 * PT);
const scratch = (n: number) => (scr.length < n * PT ? (scr = new Float32Array(n * PT)) : scr);
