/**
 * Which trees take leaf clusters, and the order their cards are drawn in. Pure, so it runs in Node.
 */
import { STRIDE, type Crown } from './clusters';

/** The camera a selection is made for: its view matrix (column-major) and projection scales. */
export interface PickView {
  /** Null when several views share one selection. */ view: ArrayLike<number> | null; fx: number; fy: number;
  /** Extra reach past the frame, in half frames, for movement before the next selection. */ margin: number;
}

export interface PickLimits { /** Most trees, and most of them at full detail. */ trees: number; fine: number; /** Triangles of clusters and wood. */ budget: number; /** Least share of the frame a crown must cover. */ least: number }

export interface Candidate {
  id: number;
  /** Share of the frame the crown covers. */ cover: number;
  /** Whether its distance alone puts it on the coarser clusters. */ far: boolean;
  /** Triangles at full and at coarser detail. */ fine: number; coarse: number;
  /** Whether it had clusters in the last selection, and whether those were the fine ones. */ held: boolean; heldFine: boolean;
}

/** Half width and half height of a crown's foliage in model metres. */
export function crownExtent(c: Crown): [number, number] {
  const pad = c.size * 1.6;
  return [Math.max(0.5, ((c.dim[0] + c.dim[2]) * c.cell) / 4 - pad), Math.max(0.5, (c.top - c.base) / 2 + c.size * 0.3)];
}

const out = [0, 0];
/** Extent on screen, in -1..1, of an ellipse centred `c` across and `z` ahead with half sizes `rc` and `rz`. */
function span(c: number, z: number, rc: number, rz: number, f: number) {
  const u = c / rc, w = z / rz, d2 = u * u + w * w;
  if (d2 <= 1.0001) { out[0] = -1e3; out[1] = 1e3; return; }
  const mid = Math.atan2(u, w), half = Math.asin(1 / Math.sqrt(d2)), k = (f * rc) / rz;
  const edge = (a: number) => (a >= 1.5608 ? 1e3 : a <= -1.5608 ? -1e3 : Math.tan(a) * k);
  out[0] = edge(mid - half); out[1] = edge(mid + half);
}

/** Share of the frame covered by a crown centred at (x, y, z) in the world, with half width `r` and half height `h`. */
export function coverage(v: PickView, x: number, y: number, z: number, r: number, h: number) {
  const m = v.view!;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cz = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
  if (cz < -r) return 0;
  // Depth extent of the crown along the view, which tilts with the camera.
  const up = Math.min(1, Math.abs(m[6])), rz = r + (h - r) * up * up, ry = h + (r - h) * up * up;
  const e = 1 + v.margin;
  span(cx, cz, r, rz, v.fx);
  const wx = Math.min(e, out[1]) - Math.max(-e, out[0]);
  if (wx <= 0) return 0;
  span(cy, cz, ry, rz, v.fy);
  const wy = Math.min(e, out[1]) - Math.max(-e, out[0]);
  // An ellipse fills about four fifths of its box.
  return wy <= 0 ? 0 : Math.min(1, (wx * wy * 0.8) / 4);
}

const HOLD = 1.35;

/**
 * Gives clusters to the crowns that cover most of the frame, the largest at full detail. Trees that
 * had them are favoured a little, so the choice holds steady while driving. Returns id → coarser.
 */
export function pickTrees(list: Candidate[], lim: PickLimits, into = new Map<number, boolean>()) {
  into.clear();
  const rank = (c: Candidate) => c.cover * (c.held ? HOLD : 1);
  list.sort((a, b) => rank(b) - rank(a) || a.id - b.id);
  let used = 0, fine = 0;
  for (const c of list) {
    if (into.size >= lim.trees) break;
    if (c.cover <= 0 || rank(c) < lim.least) continue;
    const room = lim.budget * (c.held ? 1.1 : 1);
    let far = c.far || fine >= lim.fine + (c.heldFine ? 1 : 0);
    if (!far && into.size >= 2 && used + c.fine > room) far = true;
    const cost = far ? c.coarse : c.fine;
    // The two largest crowns always fit.
    if (into.size >= 2 && used + cost > room) continue;
    used += cost; if (!far) fine++;
    into.set(c.id, far);
  }
  return into;
}

const BINS = 64;
const binOf = new Uint8Array(4096), start = new Int32Array(BINS + 1);

/**
 * The first `n` cards of a crown in order from the camera at (x, y, z) in model space outward, so
 * nearer foliage hides what lies behind it before that is shaded.
 */
export function frontToBack(c: Crown, n: number, x: number, y: number, z: number, order: Int32Array) {
  const D = c.data;
  if (n > binOf.length) { for (let k = 0; k < n; k++) order[k] = k; return order; }
  let dx = c.mid[0] - x, dy = c.mid[1] - y, dz = c.mid[2] - z;
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  const reach = Math.max(c.dim[0], c.dim[1], c.dim[2]) * c.cell * 0.5 + 1e-3, k0 = BINS / (2 * reach);
  start.fill(0);
  for (let k = 0; k < n; k++) {
    const o = k * STRIDE, t = (D[o] - c.mid[0]) * dx + (D[o + 1] - c.mid[1]) * dy + (D[o + 2] - c.mid[2]) * dz;
    const b = Math.min(BINS - 1, Math.max(0, Math.floor((t + reach) * k0)));
    binOf[k] = b; start[b + 1]++;
  }
  for (let b = 0; b < BINS; b++) start[b + 1] += start[b];
  for (let k = 0; k < n; k++) order[start[binOf[k]]++] = k;
  return order;
}
