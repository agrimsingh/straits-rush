/** Placement of the controls inside the shared zones, in CSS px. */
import { PHONE_LAYOUT, type PhoneRect } from '../core/layout';
import type { TouchButton } from './model';

export type Cluster = Record<TouchButton, PhoneRect>;
export const MIN_TARGET = 48;

const R = (x: number, y: number, w: number, h: number): PhoneRect => ({ x, y, w, h });

/** Below this viewport height (a browser with its bars showing) the cluster packs tighter. */
export const SHORT = 350;

/** Size of the spare item badge. */
export const SPARE = 44;

/** Buttons relative to the top-left of the action zone (250 x 200). */
export function cluster(manual: boolean, short = false): Cluster {
  const W = PHONE_LAYOUT.actions.width, H = PHONE_LAYOUT.actions.height;
  if (!manual && short) return {
    drift: R(W - 128, H - 84, 128, 84),
    item: R(W - 116, H - 84 - 6 - 66, 116, 66),
    brake: R(W - 128 - 16 - 90, H - 62, 90, 62),
    recover: R(W - 128 - 16 - 96, H - 62 - 6 - 56, 96, 56),
    accel: R(0, 0, 0, 0),
  };
  if (!manual) return {
    drift: R(W - 134, H - 108, 134, 108),
    item: R(W - 124, 0, 124, 84),
    brake: R(W - 134 - 16 - 92, H - 72, 92, 72),
    recover: R(W - 134 - 16 - 100, H - 72 - 8 - 64, 100, 64),
    accel: R(0, 0, 0, 0),
  };
  // Go and Drift sit side by side, so one thumb can roll from one onto the other.
  if (short) return {
    accel: R(W - 104, H - 92, 104, 92),
    drift: R(W - 104 - 4 - 130, H - 72, 130, 72),
    item: R(W - 104, H - 92 - 6 - 60, 104, 60),
    brake: R(W - 104 - 4 - 130, H - 72 - 8 - 48, 130, 48),
    recover: R(W - 104 - 4 - 130, 22, 130, 48),
  };
  return {
    accel: R(W - 104, H - 116, 104, 116),
    drift: R(W - 104 - 4 - 134, H - 88, 134, 88),
    item: R(W - 104, 0, 104, 76),
    brake: R(W - 104 - 4 - 134, H - 88 - 8 - 50, 134, 50),
    recover: R(W - 104 - 4 - 134, 0, 134, 48),
  };
}

/** Where the spare item badge sits: beside the item button. */
export function spareAt(c: Cluster): PhoneRect {
  return R(c.item.x - SPARE - 2, Math.max(0, c.item.y - (c.item.y > 0 ? 12 : 0)), SPARE, SPARE);
}

/** Button under a point of the action zone; near misses go to the closest one within `slop`. */
export function hitButton(c: Cluster, x: number, y: number, live: (k: TouchButton) => boolean, slop = 22): TouchButton | null {
  let best: TouchButton | null = null, d = Infinity;
  // The gutter outside the zone belongs to the nearest edge.
  x = Math.min(x, PHONE_LAYOUT.actions.width); y = Math.min(y, PHONE_LAYOUT.actions.height);
  for (const k in c) {
    const key = k as TouchButton, r = c[key];
    if (!r.w || !live(key)) continue;
    const dx = Math.max(r.x - x, 0, x - r.x - r.w), dy = Math.max(r.y - y, 0, y - r.y - r.h);
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return key;
    if (dist >= slop) continue;
    // A miss in a gap should start a drift sooner than it brakes.
    const rank = key === 'brake' ? dist + 20 : dist;
    if (rank < d) { d = rank; best = key; }
  }
  return best;
}

/** Size of the drawn steering pad. */
export const PAD = { w: 196, h: 76, glideH: 140 };

/** Where the pad rests inside a steer zone of this size (centre point). */
export function padRest(w: number, h: number, out = { x: 0, y: 0 }) { out.x = Math.min(w / 2, PAD.w / 2 + 8); out.y = h - PAD.h / 2 - 22; return out; }

/** Keep the drawn pad inside the zone. */
export function padAt(x: number, y: number, w: number, h: number, glide: boolean, out = { x: 0, y: 0 }) {
  const hw = Math.min(PAD.w, w) / 2, hh = (glide ? PAD.glideH : PAD.h) / 2;
  out.x = Math.max(hw, Math.min(w - hw, x)); out.y = Math.max(hh, Math.min(h - hh, y));
  return out;
}

/** Size of the drift meter under the kart. */
export const METER = { w: 156, h: 16 };

/** Centre of the drift meter for a point under the kart, kept on screen and between `left` and `right`. */
export function meterAt(x: number, y: number, w: number, h: number, bottom: number, left: number, right: number, out = { x: 0, y: 0 }) {
  const half = METER.w / 2, lo = left + half, hi = right - half;
  out.x = lo > hi ? (left + right) / 2 || w / 2 : Math.max(lo, Math.min(hi, x));
  out.y = Math.max(h * 0.45, Math.min(h - bottom - METER.h / 2 - 10, y));
  return out;
}
