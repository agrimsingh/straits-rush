// Pixel operations for composing comparisons and computing similarity hints.
import type { Image } from '../lib/png';

export const blank = (width: number, height: number): Image => ({ width, height, data: new Uint8Array(width * height * 4) });

/** Area-averaging downscale / bilinear upscale. */
export function resize(src: Image, width: number, height: number): Image {
  if (src.width === width && src.height === height) return src;
  const pass = (inp: Float32Array | Uint8Array, n0: number, n1: number, lines: number, step: number, stride: number, ostep: number, ostride: number) => {
    const out = new Float32Array(n1 * lines * 4), s = n0 / n1;
    for (let i = 0; i < n1; i++) {
      let idx: number[], w: number[];
      if (s > 1) {
        const a = i * s, b = a + s; idx = []; w = [];
        for (let k = Math.floor(a); k < Math.min(n0, Math.ceil(b)); k++) { idx.push(k); w.push((Math.min(b, k + 1) - Math.max(a, k)) / s); }
      } else {
        const c = Math.max(0, Math.min(n0 - 1, (i + 0.5) * s - 0.5)), k = Math.floor(c);
        idx = [k, Math.min(n0 - 1, k + 1)]; w = [1 - (c - k), c - k];
      }
      for (let l = 0; l < lines; l++) {
        const o = l * ostride + i * ostep;
        for (let j = 0; j < idx.length; j++) {
          const q = l * stride + idx[j] * step, wj = w[j];
          out[o] += inp[q] * wj; out[o + 1] += inp[q + 1] * wj; out[o + 2] += inp[q + 2] * wj; out[o + 3] += inp[q + 3] * wj;
        }
      }
    }
    return out;
  };
  const tmp = pass(src.data, src.width, width, src.height, 4, src.width * 4, 4, width * 4);
  const fin = pass(tmp, src.height, height, width, width * 4, 4, width * 4, 4);
  const c = Uint8ClampedArray.from(fin);
  return { width, height, data: new Uint8Array(c.buffer) };
}

/** Scaled to fill width x height, centre-cropping any aspect mismatch. */
export function cover(src: Image, width: number, height: number): Image {
  const s = Math.max(width / src.width, height / src.height);
  const cw = Math.round(width / s), ch = Math.round(height / s);
  if (Math.abs(src.width / src.height / (width / height) - 1) < 0.01) return resize(src, width, height);
  const x0 = (src.width - cw) >> 1, y0 = (src.height - ch) >> 1, c = blank(cw, ch);
  for (let y = 0; y < ch; y++) c.data.set(src.data.subarray(((y0 + y) * src.width + x0) * 4, ((y0 + y) * src.width + x0 + cw) * 4), y * cw * 4);
  return resize(c, width, height);
}

export function blend(a: Image, b: Image, t = 0.5): Image {
  const o = blank(a.width, a.height);
  for (let i = 0; i < o.data.length; i++) o.data[i] = (i & 3) === 3 ? 255 : Math.round(a.data[i] * (1 - t) + b.data[i] * t);
  return o;
}

/** `a` on the left, `b` on the right of a vertical cut at fraction `at`. */
export function split(a: Image, b: Image, at = 0.5): Image {
  const { width: w, height: h } = a, o = blank(w, h), cut = Math.round(w * at);
  for (let y = 0; y < h; y++) {
    const r = y * w * 4;
    o.data.set(a.data.subarray(r, r + cut * 4), r);
    o.data.set(b.data.subarray(r + cut * 4, r + w * 4), r + cut * 4);
    for (let x = Math.max(0, cut - 1); x < Math.min(w, cut + 1); x++) o.data.set([255, 255, 255, 255], r + x * 4);
  }
  return o;
}

export function luma(img: Image): Float32Array {
  const n = img.width * img.height, g = new Float32Array(n), d = img.data;
  for (let i = 0; i < n; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return g;
}

function blur(g: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return g;
  const run = (src: Float32Array, n: number, lines: number, st: number, ls: number) => {
    const o = new Float32Array(src.length), k = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const b = l * ls; let acc = 0;
      for (let i = -r; i <= r; i++) acc += src[b + Math.min(n - 1, Math.max(0, i)) * st];
      for (let i = 0; i < n; i++) {
        o[b + i * st] = acc * k;
        acc += src[b + Math.min(n - 1, i + r + 1) * st] - src[b + Math.max(0, i - r) * st];
      }
    }
    return o;
  };
  return run(run(g, w, h, 1, w), h, w, w, 1);
}

/** Canny-style thin edges (1 = edge). Keeps about the strongest `density` share of pixels, never below a fixed floor. */
export function edges(img: Image, density = 0.06, smooth = 1): Uint8Array {
  const { width: w, height: h } = img, n = w * h;
  const g = blur(blur(luma(img), w, h, smooth), w, h, smooth);
  const mag = new Float32Array(n), dir = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
    const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
    mag[i] = Math.hypot(gx, gy);
    const a = ((Math.atan2(gy, gx) * 4) / Math.PI + 4) % 4;
    dir[i] = Math.round(a) % 4;
  }
  const off = [1, w + 1, w, w - 1], thin = new Float32Array(n), hist = new Uint32Array(2048);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, m = mag[i], o = off[dir[i]];
    if (m > 0 && m >= mag[i - o] && m > mag[i + o]) { thin[i] = m; hist[Math.min(2047, m | 0)]++; }
  }
  let hi = 2047, acc = 0;
  while (hi > 0 && (acc += hist[hi]) < density * n) hi--;
  hi = Math.max(hi, 30);
  const lo = hi * 0.5, e = new Uint8Array(n), stack: number[] = [];
  for (let i = 0; i < n; i++) if (thin[i] >= hi) { e[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dy * w + dx;
      if (!e[j] && thin[j] >= lo) { e[j] = 1; stack.push(j); }
    }
  }
  return e;
}

export const EDGE_COLOR = [255, 214, 0];

/** Edges of `photo` drawn over a slightly dimmed `render`. */
export function edgeOverlay(photo: Image, render: Image): Image {
  const e = edges(photo, 0.03, Math.max(1, Math.round(photo.width / 400))), o = blank(render.width, render.height), w = render.width;
  const halo = w >= 700 ? 0.45 : 0;
  for (let i = 0; i < e.length; i++) {
    const a = e[i] ? 1 : i >= w && (e[i - 1] || e[i - w]) ? halo : 0;
    for (let c = 0; c < 3; c++) o.data[i * 4 + c] = (render.data[i * 4 + c] * 0.7 + 10) * (1 - a) + EDGE_COLOR[c] * a;
    o.data[i * 4 + 3] = 255;
  }
  return o;
}

/** Chamfer distance (in px) to the nearest edge. */
export function distanceField(e: Uint8Array, w: number, h: number, cap = 64): Float32Array {
  const d = new Float32Array(e.length);
  for (let i = 0; i < e.length; i++) d[i] = e[i] ? 0 : cap;
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; d[i] = Math.min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1.414, d[i - w + 1] + 1.414);
  }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x >= 1; x--) {
    const i = y * w + x; d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1.414, d[i + w - 1] + 1.414);
  }
  return d;
}

export interface ColourStats { mean: [number, number, number]; luma: number; contrast: number; saturation: number }

export function colourStats(img: Image): ColourStats {
  const n = img.width * img.height, d = img.data, g = luma(img);
  const sum = [0, 0, 0]; let l = 0, l2 = 0, sat = 0;
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, gg, b);
    sum[0] += r; sum[1] += gg; sum[2] += b; l += g[i]; l2 += g[i] * g[i];
    if (mx) sat += (mx - Math.min(r, gg, b)) / mx;
  }
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { mean: sum.map((s) => r1(s / n)) as [number, number, number], luma: r1(l / n), contrast: r1(Math.sqrt(Math.max(0, l2 / n - (l / n) ** 2))), saturation: Math.round((sat / n) * 1000) / 1000 };
}

export interface Hints {
  note: string;
  /** 0..1: F-score of edges within ~1.5% of the image width of an edge in the other image. */
  edgeAlignment: number;
  /** Edge alignment minus the score the same edges get when shifted far away; > 0 suggests real alignment. */
  edgeGain: number;
  /** Shift of the render (fraction of width, + right/down) that best matches the photo's edges, searched within ±8%. */
  bestShift: { x: number; y: number };
  /** 0..1: mean absolute RGB difference of a coarse 8x6 grid. */
  layoutColourDiff: number;
  photo: ColourStats; render: ColourStats;
}

export const HINT_NOTE = 'Rough hints only. Pose error, exposure and clutter move them; judge by eye.';

export function similarityHints(photo: Image, render: Image): Hints {
  const s = 320 / Math.max(photo.width, photo.height), w = Math.max(32, Math.round(photo.width * s)), h = Math.max(32, Math.round(photo.height * s));
  const a = resize(photo, w, h), b = resize(render, w, h);
  const ea = edges(a), eb = edges(b), da = distanceField(ea, w, h), db = distanceField(eb, w, h), tol = Math.max(2, w * 0.015);
  const pts = (e: Uint8Array) => { const p: number[] = []; for (let i = 0; i < e.length; i++) if (e[i]) p.push(i); return p; };
  const pa = pts(ea), pb = pts(eb);
  const hit = (p: number[], d: Float32Array, sx: number, sy: number, wrap = false) => {
    let c = 0, t = 0;
    for (const i of p) {
      let x = (i % w) + sx, y = ((i / w) | 0) + sy;
      if (wrap) { x = (x + w) % w; y = (y + h) % h; } else if (x < 0 || y < 0 || x >= w || y >= h) continue;
      t++; if (d[y * w + x] <= tol) c++;
    }
    return t ? c / t : 0;
  };
  const f = (sx: number, sy: number, wrap = false) => {
    const p = hit(pb, da, sx, sy, wrap), r = hit(pa, db, -sx, -sy, wrap);
    return p + r ? (2 * p * r) / (p + r) : 0;
  };
  const score = f(0, 0);
  const chance = (f(w >> 1, 0, true) + f(w >> 2, h >> 2, true) + f(-(w >> 2), -(h >> 2), true)) / 3;
  // Smooth proximity score so the shift search peaks at the true offset.
  const stride = Math.max(1, Math.floor(Math.max(pa.length, pb.length) / 1500)), sa = pa.filter((_, i) => i % stride === 0), sb = pb.filter((_, i) => i % stride === 0);
  const near = (p: number[], d: Float32Array, sx: number, sy: number) => {
    let c = 0;
    for (const i of p) { const x = (i % w) + sx, y = ((i / w) | 0) + sy; if (x >= 0 && y >= 0 && x < w && y < h) c += Math.max(0, 1 - d[y * w + x] / (tol * 1.5)); }
    return p.length ? c / p.length : 0;
  };
  const g = (sx: number, sy: number) => near(sb, da, sx, sy) + near(sa, db, -sx, -sy) - 0.001 * Math.hypot(sx, sy);
  let best = g(0, 0), bx = 0, by = 0;
  const R = Math.round(w * 0.08), tryAt = (sx: number, sy: number) => { const q = g(sx, sy); if (q > best) { best = q; bx = sx; by = sy; } };
  if (score < 0.999 && pa.length && pb.length) {
    for (let sy = -R; sy <= R; sy += 2) for (let sx = -R; sx <= R; sx += 2) tryAt(sx, sy);
    const [cx, cy] = [bx, by];
    for (let sy = cy - 1; sy <= cy + 1; sy++) for (let sx = cx - 1; sx <= cx + 1; sx++) tryAt(sx, sy);
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000 || 0;
  return { note: HINT_NOTE, edgeAlignment: r3(score), edgeGain: r3(score - chance), bestShift: { x: r3(bx / w), y: r3(by / w) },
    layoutColourDiff: r3(gridDiff(a, b)), photo: colourStats(a), render: colourStats(b) };
}

function gridDiff(a: Image, b: Image, gx = 8, gy = 6): number {
  const acc = new Float64Array(gx * gy * 4);
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const c = (Math.floor((y * gy) / a.height) * gx + Math.floor((x * gx) / a.width)) * 4, i = (y * a.width + x) * 4;
    for (let k = 0; k < 3; k++) acc[c + k] += a.data[i + k] - b.data[i + k];
    acc[c + 3]++;
  }
  let t = 0;
  for (let c = 0; c < acc.length; c += 4) for (let k = 0; k < 3; k++) t += Math.abs(acc[c + k]) / acc[c + 3];
  return t / (gx * gy * 3 * 255);
}
