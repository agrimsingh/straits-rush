// Pure mask and camera helpers shared by the page probe and the Node analyser.
import type { CamInfo, Rect } from './types';

export interface Blob {
  count: number; rect: Rect; cx: number; cy: number;
  /** A pixel belonging to the blob, close to its centroid. */
  px: number;
  label: number;
}

/** Dilate a binary mask by `r` pixels (separable box). */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) { const i = y * w + x; if (mask[i]) last = x; if (x - last <= r) tmp[i] = 1; }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (mask[i]) last = x; if (last - x <= r) tmp[i] = 1; }
  }
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) { const i = y * w + x; if (tmp[i]) last = y; if (y - last <= r) out[i] = 1; }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (tmp[i]) last = y; if (last - y <= r) out[i] = 1; }
  }
  return out;
}

/**
 * Connected components (4-neighbour). With `merge` > 0, blobs closer than about 2*merge pixels join,
 * while counts and rectangles still describe only the original pixels.
 */
export function blobs(mask: Uint8Array, w: number, h: number, merge = 0, minCount = 1): { list: Blob[]; labels: Int32Array } {
  const grow = dilate(mask, w, h, merge);
  const labels = new Int32Array(w * h), stack = new Int32Array(w * h);
  const list: Blob[] = [];
  let n = 0;
  for (let s = 0; s < w * h; s++) {
    if (!grow[s] || labels[s]) continue;
    labels[s] = ++n;
    let sp = 0, count = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    const members: number[] = [];
    stack[sp++] = s;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i - x) / w;
      if (mask[i]) {
        count++; sx += x; sy += y; members.push(i);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x > 0 && grow[i - 1] && !labels[i - 1]) { labels[i - 1] = n; stack[sp++] = i - 1; }
      if (x < w - 1 && grow[i + 1] && !labels[i + 1]) { labels[i + 1] = n; stack[sp++] = i + 1; }
      if (y > 0 && grow[i - w] && !labels[i - w]) { labels[i - w] = n; stack[sp++] = i - w; }
      if (y < h - 1 && grow[i + w] && !labels[i + w]) { labels[i + w] = n; stack[sp++] = i + w; }
    }
    if (count < Math.max(1, minCount)) continue;
    const cx = sx / count, cy = sy / count;
    let px = members[0], best = Infinity;
    for (const i of members) { const x = i % w, d = (x - cx) ** 2 + ((i - x) / w - cy) ** 2; if (d < best) { best = d; px = i; } }
    list.push({ count, rect: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], cx, cy, px, label: n });
  }
  list.sort((a, b) => b.count - a.count);
  return { list, labels };
}

/** World-space ray through pixel `i`; its length along the view axis is 1, so origin + dir*depth is the surface point. */
export function rayDir(c: CamInfo, i: number): [number, number, number] {
  const x = i % c.width, y = (i - x) / c.width, m = c.world;
  const vx = ((2 * (x + 0.5)) / c.width - 1) * c.tanX, vy = (1 - (2 * (y + 0.5)) / c.height) * c.tanY;
  return [m[0] * vx + m[4] * vy - m[8], m[1] * vx + m[5] * vy - m[9], m[2] * vx + m[6] * vy - m[10]];
}

export function unproject(c: CamInfo, i: number, depth: number): [number, number, number] {
  const d = rayDir(c, i);
  return [c.pos[0] + d[0] * depth, c.pos[1] + d[1] * depth, c.pos[2] + d[2] * depth];
}

/** World point to pixel coordinates and view depth. */
export function project(c: CamInfo, x: number, y: number, z: number): [number, number, number] {
  const m = c.world, dx = x - c.pos[0], dy = y - c.pos[1], dz = z - c.pos[2];
  const vx = dx * m[0] + dy * m[1] + dz * m[2], vy = dx * m[4] + dy * m[5] + dz * m[6], d = -(dx * m[8] + dy * m[9] + dz * m[10]);
  return [((vx / d / c.tanX + 1) / 2) * c.width, ((1 - vy / d / c.tanY) / 2) * c.height, d];
}
