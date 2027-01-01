import * as THREE from 'three';
import { readback } from '../../perf/readback';
import { RoadQuery } from '../../perf/readback/road';
import { renderKernel, renderLook } from './renderBridge';

/** What the road around the nearest kart really receives, read back from the frame being drawn. */
export interface RoadLight {
  /** Scene-linear luminance of the fill light on the road. */
  fill: number;
  /** Share of a sunlit pixel's light that is fill, or -1 while no sunlit road has been seen. */
  share: number;
  /** Scene-linear luminance of the road itself. */
  road: number;
}

const WIDTH = 640, STEP = 10;

/** Reduce one row of HDR pixels whose alpha carries the post stack's receiver mask. */
export function readRow(px: ArrayLike<number>, gi: boolean, direct: number, skip = 0): { fill: number; share: number } | null {
  const fills: number[] = [], shares: number[] = [];
  const mid = px.length / 8;
  for (let i = 0; i + 3 < px.length; i += 4 * STEP) {
    if (Math.abs(i / 4 - mid) < skip) continue;
    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2], s = 1 - px[i + 3];
    if (!(l > 1e-6) || !Number.isFinite(l)) continue;
    let share: number;
    if (gi) { if (s < 0.28) continue; share = (s - 0.3) / 0.7; } else { if (s < direct - 0.02) continue; share = (s - direct) / Math.max(0.05, 1 - direct); }
    share = Math.min(1, Math.max(0.03, share));
    fills.push(l * share);
    if (share > 0.08 && share < 0.85) shares.push(share);
  }
  if (fills.length < 6) return null;
  const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
  return { fill: med(fills), share: shares.length >= 8 ? med(shares) : -1 };
}

/** Median luminance of one row of HDR pixels, whatever material drew them. */
export function readRoad(px: ArrayLike<number>, skip = 0): number {
  const all: number[] = [], mid = px.length / 8;
  for (let i = 0; i + 3 < px.length; i += 4 * STEP) {
    if (Math.abs(i / 4 - mid) < skip) continue;
    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    if (l > 1e-6 && Number.isFinite(l)) all.push(l);
  }
  return all.length < 6 ? 0 : all.sort((x, y) => x - y)[all.length >> 1];
}

export interface ToneShape { pivot: number; toe: number; shoulder: number; hold: number; floor: number; lift: number; fit: number }
const FLAT: ToneShape = { pivot: -3, toe: 0, shoulder: 0, hold: 0, floor: 0, lift: 0, fit: 0 };
let shape: ToneShape | undefined;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The grade's tone shaping for this sun height, as the post stack applies it. */
export function toneShape(sunY: number, weight: number, clear: number): ToneShape {
  if (!renderLook?.lookAt || weight <= 0) return FLAT;
  const L = (shape = renderLook.lookAt(sunY, shape))!;
  // The fitted shadow gain is only known on the GPU; take a typical share of it.
  return { pivot: L.pivot, toe: L.toe * clear, shoulder: L.shoulder * clear, hold: L.hold * weight, floor: (L.floor + 0.3 * L.fit) * weight, lift: L.lift * weight, fit: L.fit };
}

/** Displayed value (0..1) of an exposed scene value, after the post stack's grade and filmic curve. */
export function shown(x: number, contrast: number, L: ToneShape): number {
  const t = Math.log2(Math.max(x, 1e-5)) - L.pivot, h = Math.max(t - 2.5, 0);
  const ev = ((t < 0 ? L.toe : L.shoulder) * t) / (1 + Math.abs(t) / 3) - (L.hold * h) / (1 + h / 3) + L.floor * ss(-1, -3.8, t) + L.lift * (1 - ss(-0.5, 2, t));
  const v = x * 2 ** ev, c = 1.45 * contrast, d = c * 0.975;
  const m1 = 0.18 ** c, m2 = 0.18 ** d, a = (14 ** c - m1 / 0.2) / (14 ** d - m2), b = m1 / 0.2 - m2 * a;
  const y = Math.min(1, v ** c / (v ** d * a + b));
  return y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055;
}

/** Factor on scene light `x` that divides its displayed value by `ratio`. */
export function dimFor(x: number, ratio: number, contrast: number, L: ToneShape): number {
  const want = shown(x, contrast, L) / ratio;
  let lo = Math.log(0.02), hi = 0;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    if (shown(x * Math.exp(m), contrast, L) < want) lo = m; else hi = m;
  }
  return Math.exp((lo + hi) / 2);
}

const at = new THREE.Vector3(), toCam = new THREE.Vector3();

/**
 * Road materials rebalance sun and fill in their own ways. Sampling a row of the frame beside the
 * nearest kart, before the shadow is drawn over it, tells the shadow how deep this road's shadows are.
 */
export class RoadMeter {
  readonly light: RoadLight = { fill: 0, share: -1, road: 0 };
  /** False until the first reading. */
  valid = false;
  private buf = new Uint16Array(WIDTH * 4);
  private px = new Float32Array(WIDTH * 4);
  private busy = false;
  private wait = 0;
  private burst = 0;
  private dead = false;
  private last = new THREE.Vector3(1e9, 0, 0);
  private query: RoadQuery | null | undefined;

  /** Call from `onBeforeRender`. `snap` reads at once and without smoothing. */
  sample(r: THREE.WebGLRenderer, cam: THREE.Camera, x: number, y: number, z: number, snap: boolean) {
    if (this.busy || this.dead) return;
    const jump = this.last.distanceToSquared(at.set(x, y, z)) > 400;
    if (jump) this.burst = 3;
    if (!jump && this.wait-- > 0) return;
    const rt = r.getRenderTarget() as THREE.WebGLRenderTarget | null;
    const slots = renderKernel?.sharedSlotData?.() as Float32Array | undefined;
    if (!rt || !slots || rt.texture.type !== THREE.HalfFloatType || rt.width < WIDTH || slots[8 * 4 + 3] > 0.5) return;
    const a = renderKernel!.slotIndex('post', 0) * 4, g = renderKernel!.slotIndex('post', 1) * 4;
    const gi = slots[g] > 0.5, direct = slots[a + 1];
    const masked = gi || slots[a] >= 0.5;
    // A row across the road through the kart, leaving out the kart itself.
    toCam.setFromMatrixPosition(cam.matrixWorld).sub(at).setY(0);
    const d = toCam.length();
    if (d < 1 || d > 40) return;
    at.project(cam);
    if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1) return;
    const cx = (at.x * 0.5 + 0.5) * rt.width;
    const px = Math.round(THREE.MathUtils.clamp(cx - WIDTH / 2, 0, rt.width - WIDTH));
    const py = Math.round(THREE.MathUtils.clamp((at.y * 0.5 + 0.5) * rt.height, 2, rt.height - 3));
    const skip = Math.min(WIDTH * 0.35, (1.5 * cam.projectionMatrix.elements[0] * 0.5 * rt.width) / d);
    this.last.set(x, y, z);
    // Settle quickly after a cut, then sample sparsely.
    this.wait = this.burst > 0 ? 4 : 20;
    snap = snap && this.burst > 0;
    if (this.burst > 0) this.burst--;
    const apply = (road: number, m: { fill: number; share: number } | null) => {
      if (this.dead) return;
      if (road > 0) this.light.road += (road - this.light.road) * (snap || jump || !this.light.road ? 1 : 0.35);
      if (!m) return;
      const k = snap || jump || !this.valid ? 1 : 0.35;
      this.light.fill += (m.fill - this.light.fill) * k;
      if (m.share > 0) this.light.share = this.light.share < 0 ? m.share : this.light.share + (m.share - this.light.share) * k;
      else if (jump) this.light.share = -1;
      this.valid = true;
    };
    const take = () => {
      if (this.dead) return;
      for (let i = 0; i < this.buf.length; i += 4 * STEP) for (let c = 0; c < 4; c++) this.px[i + c] = THREE.DataUtils.fromHalfFloat(this.buf[i + c]);
      apply(readRoad(this.px, skip), masked ? readRow(this.px, gi, direct, skip) : null);
    };
    try {
      if (snap) { r.readRenderTargetPixels(rt, px, py, WIDTH, 1, this.buf); take(); return; }
      if (readback.on && !renderKernel?.env?.capture && rt.samples === 0) {
        if (this.query === undefined) try { this.query = RoadQuery.supported(r) ? new RoadQuery(r, WIDTH, STEP) : null; } catch { this.query = null; }
        if (this.query && !this.query.broken) {
          this.busy = true;
          const q = this.query;
          q.read(rt, px, py, skip, !masked ? 0 : gi ? 2 : 1, direct).then((v) => {
            if (v) apply(Math.max(0, v[0]!), v[1]! >= 0 ? { fill: v[1]!, share: v[2]! } : null);
            else if (q.copied && !this.dead) return r.readRenderTargetPixelsAsync(q.copy, 0, 0, WIDTH, 1, this.buf).then(take);
          }).catch(() => {}).finally(() => { this.busy = false; });
          return;
        }
      }
      this.busy = true;
      r.readRenderTargetPixelsAsync(rt, px, py, WIDTH, 1, this.buf).then(take, () => {}).finally(() => { this.busy = false; });
    } catch { this.dead = true; this.busy = false; }
  }
  dispose() { this.dead = true; this.query?.dispose(); }
}
