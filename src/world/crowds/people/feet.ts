/** Keeps planted feet fixed in the world for near figures through blends and turns. Node-safe. */
import { AW } from './clips';

/** Per atlas frame: left ankle xz, right ankle xz, plus a flag row telling whether each foot is down. */
export const FOOT_STRIDE = 6;

export interface FootLock { x: number[]; z: number[]; ox: number[]; oz: number[]; held: boolean[]; step: number[]; sx: number[]; sz: number[]; on: boolean }
export const newLock = (): FootLock => ({ x: [0, 0], z: [0, 0], ox: [0, 0], oz: [0, 0], held: [false, false], step: [-1, -1], sx: [0, 0], sz: [0, 0], on: false });

/** Sample the foot table at an atlas coordinate written by gaitRows/clipRows. */
export function sampleFeet(tab: Float32Array, blocks: Int32Array, s: ArrayLike<number>, i: number, out: Float32Array) {
  const f = s[i]!, row = s[i + 1]!, r0 = Math.floor(row), ty = row - r0, f0 = Math.floor(f), tf = f - f0;
  const a = (blocks[r0]! * AW + f0) * FOOT_STRIDE, b = ty > 0 ? a + AW * FOOT_STRIDE : a;
  for (let k = 0; k < FOOT_STRIDE; k++) {
    const p = tab[a + k]! + (tab[a + FOOT_STRIDE + k]! - tab[a + k]!) * tf, q = tab[b + k]! + (tab[b + FOOT_STRIDE + k]! - tab[b + k]!) * tf;
    out[k] = p + (q - p) * ty;
  }
}

const MAX = 0.3;

/** Whether a sampled foot flag holds the foot. While a walk fades into standing both feet are caught early and kept. */
export const footDown = (L: FootLock, k: number, flag: number, stopping: boolean) => flag > (stopping ? (L.held[k] ? 0.1 : 0.3) : 0.5);

/**
 * `tx,tz` animated world position of the foot. Returns lift in metres; the horizontal offset lands in L.ox/L.oz.
 * `still` means the figure stands, so a displaced foot takes a corrective step.
 */
export function lockFoot(L: FootLock, k: number, tx: number, tz: number, down: boolean, still: boolean, dt: number, scale: number): number {
  let lift = 0;
  if (!L.on) { L.x[k] = tx; L.z[k] = tz; L.ox[k] = L.oz[k] = 0; L.held[k] = down; L.step[k] = -1; return 0; }
  if (L.step[k]! >= 0) {
    // Longer corrections take longer and lift higher.
    const far = Math.min(1, Math.hypot(L.sx[k]!, L.sz[k]!) / (0.3 * scale));
    const u = (L.step[k] = L.step[k]! + dt / (0.26 + 0.16 * far));
    // The foot clears the ground before it travels and stops travelling before it lands.
    const e = Math.min(1, u), m = Math.max(0, Math.min(1, (e - 0.14) / 0.72)), w = 1 - m * m * m * (10 + m * (6 * m - 15));
    L.ox[k] = L.sx[k]! * w; L.oz[k] = L.sz[k]! * w;
    lift = (0.035 + 0.03 * far) * scale * Math.pow(Math.sin(Math.PI * e), 0.7);
    if (u >= 1) { L.step[k] = -1; L.held[k] = down; L.x[k] = tx; L.z[k] = tz; }
    return lift;
  }
  if (down) {
    if (!L.held[k]) { L.held[k] = true; L.x[k] = tx + L.ox[k]!; L.z[k] = tz + L.oz[k]!; }
    let ox = L.x[k]! - tx, oz = L.z[k]! - tz;
    const d = Math.hypot(ox, oz), lim = MAX * scale;
    if (d > lim * 2) { ox = oz = 0; L.x[k] = tx; L.z[k] = tz; }
    else if (d > lim * 1.5) { const s = (lim * 1.5) / d; ox *= s; oz *= s; L.x[k] = tx + ox; L.z[k] = tz + oz; }
    if (L.step[1 - k]! < 0 && ((still && d > 0.07 * scale) || d > lim)) {
      L.step[k] = 0; L.sx[k] = ox; L.sz[k] = oz; L.held[k] = false;
    }
    L.ox[k] = ox; L.oz[k] = oz;
  } else {
    L.held[k] = false;
    const r = Math.exp(-dt * 9);
    L.ox[k] = L.ox[k]! * r; L.oz[k] = L.oz[k]! * r;
  }
  return lift;
}
