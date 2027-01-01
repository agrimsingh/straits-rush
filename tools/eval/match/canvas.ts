// Image decoding, encoding and text layout on a browser canvas.
import type { Page, Route } from 'playwright-core';
import type { Harness } from '../lib/browser';
import type { Image } from '../lib/png';

export type Src = { img: Image } | { bytes: Uint8Array };
export type Op =
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill: string; r?: number }
  | { k: 'img'; src: number; x: number; y: number; w: number; h: number }
  | { k: 'text'; s: string; x: number; y: number; size: number; fill?: string; bold?: boolean; maxW?: number; align?: 'left' | 'right' | 'center' }
  | { k: 'tag'; s: string; x: number; y: number; size: number; color?: string; align?: 'left' | 'right' }
  | { k: 'para'; s: string; x: number; y: number; w: number; size: number; fill?: string; lines?: number };

export interface Display { width: number; height: number; bg?: string; sources: Src[]; ops: Op[] }

const ORIGIN = 'http://eval-canvas.invalid';

/** Owns one blank page and shuttles pixels through an intercepted URL. */
export class Canvas {
  private store = new Map<string, { body: Buffer; type: string }>();
  private n = 0;
  private constructor(readonly page: Page) {}

  static async open(h: Harness): Promise<Canvas> {
    const page = await h.blank(320, 200), c = new Canvas(page);
    await page.route(`${ORIGIN}/**`, async (r: Route) => {
      const key = new URL(r.request().url()).pathname.slice(1);
      if (r.request().method() === 'POST') { c.store.set(key, { body: r.request().postDataBuffer() ?? Buffer.alloc(0), type: '' }); return r.fulfill({ body: 'ok' }); }
      const s = c.store.get(key);
      return r.fulfill(s ? { body: s.body, contentType: s.type } : { status: 404, body: '' });
    });
    c.store.set('', { body: Buffer.from('<!doctype html><meta charset="utf-8"><body>'), type: 'text/html' });
    await page.goto(`${ORIGIN}/`);
    return c;
  }

  private put(s: Src) {
    const key = `i${this.n++}`;
    if ('img' in s) { this.store.set(key, { body: Buffer.from(s.img.data.buffer, s.img.data.byteOffset, s.img.data.byteLength), type: 'application/octet-stream' }); return { key, w: s.img.width, h: s.img.height }; }
    this.store.set(key, { body: Buffer.from(s.bytes), type: 'application/octet-stream' }); return { key, w: 0, h: 0 };
  }
  private take(key: string) { const b = this.store.get(key)!.body; this.store.delete(key); return b; }

  async size(bytes: Uint8Array): Promise<{ width: number; height: number }> {
    const { key } = this.put({ bytes });
    try {
      return await this.page.evaluate(async (k) => {
        const b = await createImageBitmap(await (await fetch(`/${k}`)).blob());
        const r = { width: b.width, height: b.height }; b.close(); return r;
      }, key);
    } finally { this.store.delete(key); }
  }

  /** Decode at `width` x `height`, or scaled so that the long side is at most `long`. */
  async decode(bytes: Uint8Array, o: { width?: number; height?: number; long?: number } = {}): Promise<Image> {
    const { key } = this.put({ bytes }), out = `${key}o`;
    try {
      const [width, height] = await this.page.evaluate(async (a) => {
        let b = await createImageBitmap(await (await fetch(`/${a.key}`)).blob(), { colorSpaceConversion: 'default' });
        const s = a.long ? Math.min(1, a.long / Math.max(b.width, b.height)) : 1;
        const w = a.width || Math.max(1, Math.round(b.width * s)), h = a.height || Math.max(1, Math.round(b.height * s));
        const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!;
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.imageSmoothingQuality = 'high';
        if (w !== b.width || h !== b.height) { const r = await createImageBitmap(b, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); b.close(); b = r; }
        g.drawImage(b, 0, 0, w, h); b.close();
        await fetch(`/${a.out}`, { method: 'POST', body: new Blob([g.getImageData(0, 0, w, h).data as any], { type: 'application/octet-stream' }) });
        return [w, h];
      }, { key, out, ...o });
      const buf = this.take(out);
      return { width, height, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
    } finally { this.store.delete(key); }
  }

  async draw(d: Display, format: 'jpeg' | 'png' = 'jpeg', quality = 0.9): Promise<Buffer> {
    const srcs = d.sources.map((s) => this.put(s)), out = `o${this.n++}`;
    try {
      await this.page.evaluate(async (a) => {
        const c = new OffscreenCanvas(a.width, a.height), g = c.getContext('2d')!;
        g.imageSmoothingQuality = 'high';
        g.fillStyle = a.bg; g.fillRect(0, 0, a.width, a.height);
        const imgs: (ImageBitmap | OffscreenCanvas)[] = [];
        for (const s of a.srcs) {
          const res = await fetch(`/${s.key}`);
          if (s.w) {
            const t = new OffscreenCanvas(s.w, s.h), px = new Uint8ClampedArray(await res.arrayBuffer());
            t.getContext('2d')!.putImageData(new ImageData(px, s.w, s.h), 0, 0); imgs.push(t);
          } else imgs.push(await createImageBitmap(await res.blob()));
        }
        const font = (size: number, bold?: boolean) => `${bold ? 600 : 400} ${size}px -apple-system, "Helvetica Neue", "Segoe UI", "DejaVu Sans", Arial, sans-serif`;
        const fit = (s: string, w: number) => {
          if (g.measureText(s).width <= w) return s;
          let lo = 0, hi = s.length;
          while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.measureText(s.slice(0, m) + '…').width <= w) lo = m; else hi = m - 1; }
          return s.slice(0, lo).trimEnd() + '…';
        };
        g.textBaseline = 'alphabetic';
        for (const o of a.ops) {
          if (o.k === 'rect') { g.fillStyle = o.fill; g.beginPath(); g.roundRect(o.x, o.y, o.w, o.h, o.r || 0); g.fill(); }
          else if (o.k === 'img') g.drawImage(imgs[o.src], o.x, o.y, o.w, o.h);
          else if (o.k === 'text') {
            g.font = font(o.size, o.bold); g.fillStyle = o.fill || '#e8eaed'; g.textAlign = o.align || 'left';
            g.fillText(o.maxW ? fit(o.s, o.maxW) : o.s, o.x, o.y);
          } else if (o.k === 'tag') {
            g.font = font(o.size, true); g.textAlign = 'left';
            const p = Math.round(o.size * 0.55), w = g.measureText(o.s).width + 2 * p, h = Math.round(o.size * 1.7);
            const x = o.align === 'right' ? o.x - w : o.x;
            g.fillStyle = 'rgba(10,12,15,0.78)'; g.beginPath(); g.roundRect(x, o.y, w, h, 4); g.fill();
            g.fillStyle = o.color || '#fff'; g.fillText(o.s, x + p, o.y + h * 0.7);
          } else if (o.k === 'para') {
            g.font = font(o.size); g.fillStyle = o.fill || '#aab0b8'; g.textAlign = 'left';
            const max = o.lines || 2, words = o.s.split(' ');
            let line = '', n = 0;
            for (let i = 0; i < words.length; i++) {
              const t = line ? `${line} ${words[i]}` : words[i];
              if (g.measureText(t).width <= o.w || !line) { line = t; continue; }
              if (n === max - 1) { line = [line, ...words.slice(i)].join(' '); break; }
              g.fillText(line, o.x, o.y + n * Math.round(o.size * 1.35)); n++; line = words[i];
            }
            g.fillText(fit(line, o.w), o.x, o.y + n * Math.round(o.size * 1.35));
          }
        }
        await fetch(`/${a.out}`, { method: 'POST', body: await c.convertToBlob({ type: `image/${a.format}`, quality: a.q }) });
      }, { srcs, out, width: Math.round(d.width), height: Math.round(d.height), bg: d.bg ?? '#111316', ops: d.ops as any[], format, q: quality });
      return this.take(out);
    } finally { for (const s of srcs) this.store.delete(s.key); }
  }

  encode(img: Image, format: 'jpeg' | 'png' = 'jpeg', quality = 0.9) {
    return this.draw({ width: img.width, height: img.height, sources: [{ img }], ops: [{ k: 'img', src: 0, x: 0, y: 0, w: img.width, h: img.height }] }, format, quality);
  }

  close() { return this.page.close().catch(() => {}); }
}
