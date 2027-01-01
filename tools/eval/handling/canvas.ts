/** A small display list rendered to both SVG and PNG, so the two outputs match. */
import { createImage, encodePng, type Image } from '../lib/png';
import { strokeGlyph } from './strokes';
import { findFont, readTtf, type Glyph } from './ttf';

type RGB = [number, number, number];
export interface TextOpts { size: number; color: string; bold?: boolean; anchor?: 'start' | 'middle' | 'end'; rotate?: boolean }
export interface StrokeOpts { color: string; width: number; alpha?: number; dash?: [number, number] }

type Op =
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill: string; alpha: number; r: number; stroke?: string }
  | { k: 'poly'; pts: number[]; fill: string; alpha: number }
  | { k: 'line'; pts: number[]; o: StrokeOpts }
  | { k: 'dot'; x: number; y: number; r: number; fill: string; ring?: string }
  | { k: 'text'; x: number; y: number; s: string; o: TextOpts }
  | { k: 'clip'; box: [number, number, number, number] | null };

// ---------- fonts ----------
interface Face { glyphs: Map<string, Glyph> | null; name: string }
const faces: Record<string, Face> = {};
let builtin = process.env.EVAL_FONT === 'builtin';
/** Use the embedded stroke lettering even when system fonts exist. */
export function useBuiltinFont(on: boolean) { builtin = on; }

function face(bold: boolean): Face {
  const key = `${bold}|${builtin}`;
  if (faces[key]) return faces[key];
  const f = builtin ? null : findFont(bold);
  let glyphs: Map<string, Glyph> | null = null;
  try { if (f) glyphs = readTtf(f); } catch { glyphs = null; }
  const name = glyphs && f ? f.split(/[\\/]/).pop()!.split(/[-.]/)[0].replace(/([a-z])([A-Z])/g, '$1 $2') : 'builtin';
  return (faces[key] = { glyphs, name });
}
export const fontName = () => face(false).name;

const advance = (ch: string, bold: boolean) => {
  const g = face(bold).glyphs;
  return g ? (g.get(ch) ?? g.get('?')!).advance : strokeGlyph(ch).advance;
};
export function textWidth(s: string, size: number, bold = false) {
  let w = 0;
  for (const ch of s) w += advance(ch, bold);
  return w * size;
}
export function fit(s: string, size: number, max: number, bold = false) {
  if (textWidth(s, size, bold) <= max) return s;
  while (s.length > 1 && textWidth(s + '...', size, bold) > max) s = s.slice(0, -1);
  return s.trimEnd() + '...';
}
export function wrap(s: string, size: number, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of s.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && textWidth(t, size) > max) { lines.push(cur); cur = w; } else cur = t;
  }
  return cur ? [...lines, cur] : lines;
}

export class Canvas {
  ops: Op[] = [];
  constructor(readonly width: number, readonly height: number) {}
  rect(x: number, y: number, w: number, h: number, fill: string, o: { alpha?: number; r?: number; stroke?: string } = {}) {
    if (w > 0 && h > 0) this.ops.push({ k: 'rect', x, y, w, h, fill, alpha: o.alpha ?? 1, r: o.r ?? 0, stroke: o.stroke });
  }
  poly(pts: number[], fill: string, alpha = 1) { this.ops.push({ k: 'poly', pts, fill, alpha }); }
  line(pts: number[], o: StrokeOpts) { if (pts.length >= 4) this.ops.push({ k: 'line', pts, o }); }
  dot(x: number, y: number, r: number, fill: string, ring?: string) { this.ops.push({ k: 'dot', x, y, r, fill, ring }); }
  text(x: number, y: number, s: string, o: TextOpts) { this.ops.push({ k: 'text', x, y, s, o }); }
  clip(box: [number, number, number, number] | null) { this.ops.push({ k: 'clip', box }); }
  svg() { return toSvg(this); }
  png(scale = 1) { return encodePng(toImage(this, scale)); }
}

// ---------- svg ----------
const n1 = (v: number) => String(Math.round(v * 10) / 10);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const path = (p: number[]) => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${i ? 'L' : 'M'}${n1(p[i])} ${n1(p[i + 1])}`; return s; };
const op = (a?: number) => (a !== undefined && a < 1 ? ` opacity="${a}"` : '');

function toSvg(c: Canvas) {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${c.width} ${c.height}" font-family="${fontName() === 'builtin' ? '' : `'${fontName()}', `}'Liberation Sans', Arimo, Arial, Helvetica, sans-serif">`];
  let clips = 0, open = false;
  for (const o of c.ops) {
    switch (o.k) {
      case 'rect': out.push(`<rect x="${n1(o.x)}" y="${n1(o.y)}" width="${n1(o.w)}" height="${n1(o.h)}"${o.r ? ` rx="${o.r}"` : ''} fill="${o.fill}"${op(o.alpha)}${o.stroke ? ` stroke="${o.stroke}"` : ''}/>`); break;
      case 'poly': out.push(`<path d="${path(o.pts)}Z" fill="${o.fill}"${op(o.alpha)}/>`); break;
      case 'line': out.push(`<path d="${path(o.pts)}" fill="none" stroke="${o.o.color}" stroke-width="${o.o.width}" stroke-linejoin="round"${o.o.dash ? ` stroke-dasharray="${o.o.dash.join(' ')}"` : ' stroke-linecap="round"'}${op(o.o.alpha)}/>`); break;
      case 'dot': out.push(`<circle cx="${n1(o.x)}" cy="${n1(o.y)}" r="${o.r}" fill="${o.fill}"${o.ring ? ` stroke="${o.ring}" stroke-width="1.5"` : ''}/>`); break;
      case 'text': out.push(`<text x="${n1(o.x)}" y="${n1(o.y)}" font-size="${o.o.size}" fill="${o.o.color}"${o.o.bold ? ' font-weight="700"' : ''} text-anchor="${o.o.anchor ?? 'start'}"${o.o.rotate ? ` transform="rotate(-90 ${n1(o.x)} ${n1(o.y)})"` : ''}>${esc(o.s)}</text>`); break;
      case 'clip':
        if (open) out.push('</g>');
        open = !!o.box;
        if (o.box) { const [x, y, w, h] = o.box.map(n1); out.push(`<clipPath id="c${++clips}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#c${clips})">`); }
        break;
      default: { const never: never = o; throw new Error(String(never)); }
    }
  }
  if (open) out.push('</g>');
  return out.join('\n') + '\n</svg>\n';
}

// ---------- raster ----------
const colors = new Map<string, RGB>();
const rgb = (h: string): RGB => { let c = colors.get(h); if (!c) { const v = parseInt(h.slice(1), 16); c = [v >> 16, (v >> 8) & 255, v & 255]; colors.set(h, c); } return c; };

/** Signed-area coverage accumulation (nonzero winding), returns a w*h mask. */
function fillMask(contours: number[][], w: number, h: number): Float32Array {
  const W = w + 2, acc = new Float32Array(W * h);
  for (const c of contours) {
    for (let i = 0; i < c.length; i += 2) {
      const j = (i + 2) % c.length;
      let x0 = c[i], y0 = c[i + 1], x1 = c[j], y1 = c[j + 1], dir = 1;
      if (y0 === y1) continue;
      if (y0 > y1) { [x0, y0, x1, y1] = [x1, y1, x0, y0]; dir = -1; }
      const dxdy = (x1 - x0) / (y1 - y0);
      let ys = Math.max(0, y0);
      const ye = Math.min(h, y1);
      let x = x0 + (ys - y0) * dxdy;
      for (let row = Math.floor(ys); row < ye; row++) {
        const dy = Math.min(row + 1, ye) - ys, xn = x + dxdy * dy, d = dy * dir;
        const xa = Math.min(w, Math.max(0, Math.min(x, xn))), xb = Math.min(w, Math.max(0, Math.max(x, xn)));
        const ia = Math.floor(xa), o = row * W;
        if (Math.floor(xb) === ia) {
          const m = (xa + xb) / 2 - ia;
          acc[o + ia] += d * (1 - m); acc[o + ia + 1] += d * m;
        } else {
          // Spread the sloped span over its columns.
          const span = xb - xa;
          const put = (col: number, a: number, b: number) => { const part = (d * (b - a)) / span, m = (a + b) / 2 - col; acc[o + col] += part * (1 - m); acc[o + col + 1] += part * m; };
          for (let col = ia; col < xb; col++) put(col, Math.max(xa, col), Math.min(xb, col + 1));
        }
        x = xn; ys = row + 1;
      }
    }
  }
  const mask = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) { s += acc[y * W + x]; mask[y * w + x] = Math.min(1, Math.abs(s)); }
  }
  return mask;
}

function strokeMask(pts: number[], r: number, mask: Float32Array, w: number, h: number, ox = 0, oy = 0) {
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i] - ox, ay = pts[i + 1] - oy, dx = pts[i + 2] - pts[i], dy = pts[i + 3] - pts[i + 1], l2 = dx * dx + dy * dy, R = r + 0.5;
    const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + R));
    const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + R));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const t = l2 ? Math.min(1, Math.max(0, (px * dx + py * dy) / l2)) : 0;
      const cov = Math.min(1, R - Math.sqrt((px - t * dx) ** 2 + (py - t * dy) ** 2));
      if (cov > mask[y * w + x]) mask[y * w + x] = cov;
    }
  }
}

function dashes(p: number[], [on, off]: [number, number]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [p[0], p[1]], left = on, drawing = true;
  for (let i = 2; i < p.length; i += 2) {
    let x = p[i - 2], y = p[i - 1];
    const dx = p[i] - x, dy = p[i + 1] - y, L = Math.hypot(dx, dy);
    let rem = L;
    while (rem > left) {
      x += (dx / L) * left; y += (dy / L) * left; rem -= left;
      if (drawing) { cur.push(x, y); out.push(cur); }
      drawing = !drawing; left = drawing ? on : off; cur = [x, y];
    }
    left -= rem;
    if (drawing) cur.push(p[i], p[i + 1]);
  }
  if (drawing && cur.length >= 4) out.push(cur);
  return out;
}

interface Sprite { mask: Float32Array; w: number; h: number; ox: number; oy: number }
const sprites = new Map<string, Sprite>();
function sprite(ch: string, size: number, bold: boolean): Sprite {
  const key = `${ch}|${size}|${bold}|${builtin}`;
  let s = sprites.get(key);
  if (s) return s;
  const w = Math.ceil(size * 1.4) + 4, h = Math.ceil(size * 1.5) + 4, ox = Math.ceil(size * 0.15) + 1, oy = Math.ceil(size * 1.1) + 2;
  const xf = (c: number[]) => c.map((v, i) => (i % 2 ? oy - v * size : ox + v * size));
  const g = face(bold).glyphs;
  let mask: Float32Array;
  if (g) mask = fillMask((g.get(ch) ?? g.get('?')!).contours.map(xf), w, h);
  else { mask = new Float32Array(w * h); for (const st of strokeGlyph(ch).strokes) strokeMask(xf(st), size * (bold ? 0.06 : 0.045), mask, w, h); }
  sprites.set(key, (s = { mask, w, h, ox, oy }));
  return s;
}

export function toImage(c: Canvas, scale = 1): Image {
  const W = Math.round(c.width * scale), H = Math.round(c.height * scale);
  const img = createImage(W, H, [255, 255, 255, 255]), d = img.data;
  let cx0 = 0, cy0 = 0, cx1 = W, cy1 = H;
  const blend = (x: number, y: number, col: RGB, a: number) => {
    if (a <= 0.002 || x < cx0 || y < cy0 || x >= cx1 || y >= cy1) return;
    const i = (y * W + x) * 4;
    d[i] += (col[0] - d[i]) * a + 0.5; d[i + 1] += (col[1] - d[i + 1]) * a + 0.5; d[i + 2] += (col[2] - d[i + 2]) * a + 0.5;
  };
  const bbox = (p: number[], pad: number) => {
    let a = Infinity, b = Infinity, e = -Infinity, f = -Infinity;
    for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); e = Math.max(e, p[i]); b = Math.min(b, p[i + 1]); f = Math.max(f, p[i + 1]); }
    const x0 = Math.max(cx0, Math.floor(a - pad)), y0 = Math.max(cy0, Math.floor(b - pad));
    return { x0, y0, w: Math.min(cx1, Math.ceil(e + pad)) - x0, h: Math.min(cy1, Math.ceil(f + pad)) - y0 };
  };
  const blit = (m: Float32Array, x0: number, y0: number, w: number, h: number, col: RGB, alpha: number) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = m[y * w + x]; if (v > 0) blend(x0 + x, y0 + y, col, v * alpha); }
  };
  const roundRect = (x: number, y: number, w: number, h: number, r: number, col: RGB, alpha: number) => {
    for (let py = Math.max(cy0, Math.floor(y)); py < Math.min(cy1, y + h); py++) {
      const covY = Math.min(py + 1, y + h) - Math.max(py, y);
      for (let px = Math.max(cx0, Math.floor(x)); px < Math.min(cx1, x + w); px++) {
        let cov = covY * (Math.min(px + 1, x + w) - Math.max(px, x));
        if (r > 0) {
          const qx = Math.max(x + r - px - 0.5, px + 0.5 - (x + w - r)), qy = Math.max(y + r - py - 0.5, py + 0.5 - (y + h - r));
          if (qx > 0 && qy > 0) cov = Math.min(1, Math.max(0, r - Math.hypot(qx, qy) + 0.5));
        }
        if (cov >= 1 && alpha === 1) { const i = (py * W + px) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; } else blend(px, py, col, cov * alpha);
      }
    }
  };
  const disc = (x: number, y: number, r: number, col: RGB) => {
    for (let py = Math.floor(y - r - 1); py <= y + r + 1; py++) for (let px = Math.floor(x - r - 1); px <= x + r + 1; px++)
      blend(px, py, col, Math.min(1, r + 0.5 - Math.hypot(px + 0.5 - x, py + 0.5 - y)));
  };
  const S = (p: number[]) => (scale === 1 ? p : p.map((v) => v * scale));

  for (const o of c.ops) {
    switch (o.k) {
      case 'clip':
        if (o.box) { cx0 = Math.round(o.box[0] * scale); cy0 = Math.round(o.box[1] * scale); cx1 = Math.round((o.box[0] + o.box[2]) * scale); cy1 = Math.round((o.box[1] + o.box[3]) * scale); }
        else { cx0 = cy0 = 0; cx1 = W; cy1 = H; }
        break;
      case 'rect': {
        const [x, y, w, h, r] = [o.x, o.y, o.w, o.h, o.r].map((v) => v * scale);
        if (o.stroke) { roundRect(x - 0.5, y - 0.5, w + 1, h + 1, r, rgb(o.stroke), o.alpha); roundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5), rgb(o.fill), o.alpha); }
        else roundRect(x, y, w, h, r, rgb(o.fill), o.alpha);
        break;
      }
      case 'poly': {
        const p = S(o.pts), b = bbox(p, 1);
        if (b.w > 0 && b.h > 0) blit(fillMask([p.map((v, i) => v - (i % 2 ? b.y0 : b.x0))], b.w, b.h), b.x0, b.y0, b.w, b.h, rgb(o.fill), o.alpha);
        break;
      }
      case 'line': {
        const p = o.pts, b = bbox(S(p), o.o.width * scale + 1);
        if (b.w <= 0 || b.h <= 0) break;
        const m = new Float32Array(b.w * b.h);
        for (const seg of o.o.dash ? dashes(p, o.o.dash) : [p]) strokeMask(S(seg), (o.o.width * scale) / 2, m, b.w, b.h, b.x0, b.y0);
        blit(m, b.x0, b.y0, b.w, b.h, rgb(o.o.color), o.o.alpha ?? 1);
        break;
      }
      case 'dot':
        if (o.ring) disc(o.x * scale, o.y * scale, (o.r + 0.75) * scale, rgb(o.ring));
        disc(o.x * scale, o.y * scale, (o.ring ? o.r - 0.75 : o.r) * scale, rgb(o.fill));
        break;
      case 'text': {
        const { size, bold = false, anchor = 'start', rotate } = o.o, col = rgb(o.o.color);
        const tw = textWidth(o.s, size, bold);
        let pen = anchor === 'middle' ? -tw / 2 : anchor === 'end' ? -tw : 0;
        for (const ch of o.s) {
          if (ch !== ' ') {
            const s = sprite(ch, Math.round(size * scale * 4) / 4, bold);
            if (!rotate) blit(s.mask, Math.round((o.x + pen) * scale) - s.ox, Math.round(o.y * scale) - s.oy, s.w, s.h, col, 1);
            else {
              const bx = Math.round(o.x * scale), by = Math.round((o.y - pen) * scale);
              for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const v = s.mask[y * s.w + x]; if (v > 0) blend(bx + y - s.oy, by - (x - s.ox), col, v); }
            }
          }
          pen += advance(ch, bold) * size;
        }
        break;
      }
      default: { const never: never = o; throw new Error(String(never)); }
    }
  }
  return img;
}
