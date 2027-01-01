import type { Image } from '../lib/png';
import type { Rect } from '../../../src/debug/replay/visual/types';
import type { Finding } from './heuristics';
import { resize } from './regress';

type RGB = [number, number, number];
export const COLORS: Record<Finding['kind'], RGB> = { black: [255, 255, 255], blank: [255, 255, 255], blown: [255, 200, 0], hole: [255, 0, 255], backface: [255, 120, 0], zfight: [0, 255, 120], pop: [0, 210, 255] };

export const cloneImg = (i: Image): Image => ({ width: i.width, height: i.height, data: new Uint8Array(i.data) });

export function rect(img: Image, [x, y, w, h]: Rect, c: RGB, t = 2) {
  const x0 = Math.round(x) - t, y0 = Math.round(y) - t, x1 = Math.round(x + w) + t, y1 = Math.round(y + h) + t;
  for (let j = Math.max(0, y0); j < Math.min(img.height, y1); j++) for (let i = Math.max(0, x0); i < Math.min(img.width, x1); i++)
    if (i < x0 + t || i >= x1 - t || j < y0 + t || j >= y1 - t) img.data.set(c, (j * img.width + i) * 4);
}

export function tint(img: Image, m: { w: number; h: number; bits: Uint8Array }, c: RGB, a = 0.45) {
  for (let y = 0; y < img.height; y++) {
    const row = Math.min(m.h - 1, Math.floor((y * m.h) / img.height)) * m.w;
    for (let x = 0; x < img.width; x++) {
      if (!m.bits[row + Math.min(m.w - 1, Math.floor((x * m.w) / img.width))]) continue;
      const p = (y * img.width + x) * 4;
      for (let k = 0; k < 3; k++) img.data[p + k] = img.data[p + k] * (1 - a) + c[k] * a;
    }
  }
}

export const toPx = (img: Image, b: Rect): Rect => [b[0] * img.width, b[1] * img.height, b[2] * img.width, b[3] * img.height];

/** Region around a box with context, at the frame's aspect ratio. */
export function cropRegion(W: number, H: number, b: Rect): Rect {
  if (b[2] * b[3] > 0.5) return [0, 0, W, H];
  const aspect = W / H;
  let w = Math.max(b[2] * W * 1.6, (b[3] * H * 1.6) * aspect, W * 0.3);
  w = Math.min(W, Math.round(w)); const h = Math.min(H, Math.round(w / aspect));
  const x = Math.round(Math.max(0, Math.min(W - w, (b[0] + b[2] / 2) * W - w / 2)));
  const y = Math.round(Math.max(0, Math.min(H - h, (b[1] + b[3] / 2) * H - h / 2)));
  return [x, y, w, h];
}

export function crop(img: Image, [x, y, w, h]: Rect): Image {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) data.set(img.data.subarray(((y + j) * img.width + x) * 4, ((y + j) * img.width + x + w) * 4), j * w * 4);
  return { width: w, height: h, data };
}

export function sideBySide(imgs: Image[]): Image {
  const gap = 6, { width: w, height: h } = imgs[0], W = imgs.length * w + gap * (imgs.length - 1), data = new Uint8Array(W * h * 4).fill(20);
  imgs.forEach((im, k) => { for (let y = 0; y < h; y++) data.set(im.data.subarray(y * w * 4, (y + 1) * w * 4), (y * W + k * (w + gap)) * 4); });
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: W, height: h, data };
}

const PW = 560;
/** Left: raw close-up (or the earlier frame). Right: annotated close-up. */
export function annotate(img: Image, f: Finding, other?: Image, label?: 'before'): Image {
  const R = cropRegion(img.width, img.height, f.box), ph = Math.round((PW * R[3]) / R[2]), c = COLORS[f.kind];
  const fit = (i: Image) => cloneImg(resize(crop(i, R), PW, ph));
  const b = toPx(img, f.box), s = PW / R[2];
  const mark: Rect = [(b[0] - R[0]) * s, (b[1] - R[1]) * s, b[2] * s, b[3] * s];
  const second = other ? fit(other) : fit(img);
  if (f.mask && other) {
    const ov = cloneImg(other); tint(ov, f.mask, c);
    second.data.set(fit(ov).data);
  }
  rect(second, mark, c, 3);
  const first = fit(img);
  if (label === 'before') rect(first, mark, c, 1);
  return sideBySide([first, second]);
}
