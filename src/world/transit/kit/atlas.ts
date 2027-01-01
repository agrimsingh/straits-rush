/** Canvas sign atlas with shelf packing. */
export type UV = [number, number, number, number];
export type G = CanvasRenderingContext2D;

export const FONT = '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Tamil Sangam MN", "Noto Sans Tamil", sans-serif';
export const NAVY = '#17233a', TEAL = '#0f5a74';

export class Atlas {
  readonly canvas: HTMLCanvasElement; readonly g: G;
  private shelves: { x: number; y: number; h: number }[] = []; private top = 0; readonly height: number;
  private cache = new Map<string, UV>();
  constructor(readonly size = 2048, height = size) {
    this.height = height;
    this.canvas = document.createElement('canvas'); this.canvas.width = size; this.canvas.height = height;
    this.g = this.canvas.getContext('2d')!;
    this.g.fillStyle = '#222'; this.g.fillRect(0, 0, size, height);
  }
  /** Returns a UV rect for a w×h drawing, cached by key. */
  add(key: string, w: number, h: number, draw: (g: G, w: number, h: number) => void): UV {
    const hit = this.cache.get(key); if (hit) return hit;
    const pad = 4; w = Math.round(w); h = Math.round(h);
    let S0 = this.shelves.find((q) => q.h >= h && q.h <= h * 1.3 + 4 && q.x + w + pad * 2 <= this.size);
    if (!S0 && this.top + h + pad * 2 <= this.height) { S0 = { x: 0, y: this.top, h }; this.shelves.push(S0); this.top += h + pad * 2; }
    S0 ??= this.shelves.find((q) => q.h >= h && q.x + w + pad * 2 <= this.size);
    if (!S0) { console.warn('[transit] atlas full', key); return [0, 0, 0.001, 0.001]; }
    const x = S0.x + pad, y = S0.y + pad, g = this.g; S0.x += w + pad * 2;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h); g.restore();
    // bleed edges
    g.drawImage(this.canvas, x, y, 1, h, x - 3, y, 3, h); g.drawImage(this.canvas, x + w - 1, y, 1, h, x + w, y, 3, h);
    g.drawImage(this.canvas, x, y, w, 1, x, y - 3, w, 3); g.drawImage(this.canvas, x, y + h - 1, w, 1, x, y + h, w, 3);
    const S = this.size, H = this.height, uv: UV = [(x + 0.5) / S, 1 - (y + h - 0.5) / H, (x + w - 0.5) / S, 1 - (y + 0.5) / H];
    this.cache.set(key, uv); return uv;
  }
  /** Allocate a repaintable region. */
  slot(w: number, h: number) {
    let ox = 0, oy = 0;
    const uv = this.add('slot' + this.cache.size, w, h, (g) => { const t = g.getTransform(); ox = t.e; oy = t.f; });
    return { uv, paint: (draw: (g: G, w: number, h: number) => void) => { const g = this.g; g.save(); g.beginPath(); g.rect(ox, oy, w, h); g.clip(); g.translate(ox, oy); draw(g, w, h); g.restore(); } };
  }
}

export function fill(g: G, c: string, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); }
export function rrect(g: G, c: string | null, x: number, y: number, w: number, h: number, r: number, stroke?: string, lw = 2) {
  g.beginPath(); g.roundRect(x, y, w, h, r); if (c) { g.fillStyle = c; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
/** Text at left/centre with optional max width squeeze. y is the vertical centre. */
export function text(g: G, s: string, x: number, y: number, px: number, c = '#fff', o: { w?: number; a?: CanvasTextAlign; max?: number } = {}) {
  g.font = `${o.w ?? 700} ${px}px ${FONT}`; g.fillStyle = c; g.textAlign = o.a ?? 'left'; g.textBaseline = 'middle';
  if (o.max) g.fillText(s, x, y, o.max); else g.fillText(s, x, y);
  return Math.min(o.max ?? 1e9, g.measureText(s).width);
}
export function measure(g: G, s: string, px: number, w = 700) { g.font = `${w} ${px}px ${FONT}`; return g.measureText(s).width; }

export const CODE_COL: Record<string, string> = { NS: '#d42e12', EW: '#009645', CG: '#009645', NE: '#9900aa', CC: '#fa9e0d', DT: '#005ec4', TE: '#9d5b25', BP: '#748477', JS: '#0099aa' };
/** Row of station code pills. Returns width. */
export function pills(g: G, codes: string[], x: number, y: number, h: number, outline = true) {
  const w = h * 1.9, total = w * codes.length;
  if (outline) rrect(g, '#fff', x - h * 0.08, y - h / 2 - h * 0.08, total + h * 0.16, h * 1.16, h * 0.58);
  g.save(); g.beginPath(); g.roundRect(x, y - h / 2, total, h, h / 2); g.clip();
  codes.forEach((c, i) => {
    const k = c.slice(0, 2); fill(g, CODE_COL[k] ?? '#666', x + i * w, y - h / 2, w + 1, h);
    text(g, k, x + i * w + w * 0.36, y + h * 0.04, h * 0.5, k === 'CC' ? '#111' : '#fff', { a: 'center' });
    text(g, c.slice(2), x + i * w + w * 0.7, y + h * 0.02, h * 0.68, k === 'CC' ? '#111' : '#fff', { a: 'center' });
  });
  g.restore();
  return total;
}
export function exitBox(g: G, letter: string, x: number, y: number, h: number) {
  fill(g, '#f5b800', x, y - h / 2, h, h); rrect(g, null, x + h * 0.15, y - h * 0.35, h * 0.7, h * 0.7, h * 0.06, '#111', h * 0.06);
  text(g, letter, x + h / 2, y + h * 0.04, h * 0.52, '#111', { a: 'center' });
}
export function letterBox(g: G, letter: string, x: number, y: number, h: number, c = '#111') {
  rrect(g, null, x, y - h / 2, h, h, h * 0.12, c, Math.max(1.5, h * 0.09)); text(g, letter, x + h / 2, y + h * 0.04, h * 0.72, c, { a: 'center' });
}
export type Dir = 'l' | 'r' | 'u' | 'ul' | 'ur' | 'dl' | 'dr' | 'd';
const ANG: Record<Dir, number> = { r: 0, dr: 45, d: 90, dl: 135, l: 180, ul: 225, u: 270, ur: 315 };
export function arrow(g: G, x: number, y: number, s: number, d: Dir, c = '#fff') {
  g.save(); g.translate(x, y); g.rotate((ANG[d] * Math.PI) / 180); g.strokeStyle = c; g.lineWidth = s * 0.16; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(-s * 0.42, 0); g.lineTo(s * 0.4, 0); g.moveTo(s * 0.05, -s * 0.36); g.lineTo(s * 0.42, 0); g.lineTo(s * 0.05, s * 0.36); g.stroke(); g.restore();
}
export function person(g: G, x: number, y: number, s: number, c = '#fff') {
  g.fillStyle = c; g.beginPath(); g.arc(x, y - s * 0.36, s * 0.11, 0, 7); g.fill();
  g.beginPath(); g.roundRect(x - s * 0.13, y - s * 0.22, s * 0.26, s * 0.4, s * 0.08); g.fill();
  g.fillRect(x - s * 0.1, y + s * 0.1, s * 0.08, s * 0.38); g.fillRect(x + s * 0.02, y + s * 0.1, s * 0.08, s * 0.38);
}
export function trainIcon(g: G, x: number, y: number, s: number, c = '#fff') {
  g.strokeStyle = c; g.fillStyle = c; g.lineWidth = s * 0.1;
  g.beginPath(); g.roundRect(x - s * 0.28, y - s * 0.45, s * 0.56, s * 0.7, s * 0.14); g.stroke();
  g.fillRect(x - s * 0.18, y - s * 0.32, s * 0.36, s * 0.26);
  g.beginPath(); g.moveTo(x - s * 0.15, y + s * 0.27); g.lineTo(x - s * 0.3, y + s * 0.48); g.moveTo(x + s * 0.15, y + s * 0.27); g.lineTo(x + s * 0.3, y + s * 0.48); g.stroke();
}
export function wheel(g: G, x: number, y: number, s: number, c = '#fff') {
  g.strokeStyle = c; g.fillStyle = c; g.lineWidth = s * 0.1; g.lineCap = 'round';
  g.beginPath(); g.arc(x - s * 0.05, y - s * 0.38, s * 0.09, 0, 7); g.fill();
  g.beginPath(); g.arc(x - s * 0.05, y + s * 0.18, s * 0.24, 0, 5.2); g.stroke();
  g.beginPath(); g.moveTo(x - s * 0.08, y - s * 0.24); g.lineTo(x - s * 0.05, y + s * 0.08); g.lineTo(x + s * 0.22, y + s * 0.08); g.lineTo(x + s * 0.32, y + s * 0.36); g.stroke();
}
