// Last resort when the glyph pack can't be fetched: system fonts through a 2D canvas.
import { MARGIN } from './atlas';
import type { TextPainter } from './atlas';
import { toSDF } from './raster';
import { subWeight } from './measure';

const FONTS: Record<string, string> = { sans: '500 # sans-serif', bold: '700 # sans-serif', serif: '700 # serif', condensed: '700 # "Arial Narrow", sans-serif', script: 'italic 700 # serif', mono: '700 # monospace' };

export function canvasPainter(sdf: boolean): TextPainter | null {
  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  if (typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  else if (typeof OffscreenCanvas !== 'undefined') ctx = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const c = ctx, cv = c.canvas;
  return (r, w, h) => {
    cv.width = w; cv.height = h;
    const iw = w - (MARGIN + 1) * 2, ih = h - (MARGIN + 1) * 2, font = FONTS[r.face] ?? FONTS.bold;
    const set = (px: number) => { c.font = font.replace('#', `${px}px`); };
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.imageSmoothingEnabled = true;
    const fitLine = (t: string, x: number, y: number, mw: number, mh: number) => {
      set(100); const k = Math.min(mh / 100, mw / Math.max(1, c.measureText(t).width));
      set(Math.max(4, 100 * k)); c.fillText(t, x, y);
    };
    c.translate(w / 2, h / 2);
    const lines = r.text.replace(/\ue000/g, '').split('\n');
    if (r.vertical && /[\u3400-\u9fff]/.test(lines[0])) {
      const cs = [...lines[0].replace(/\s/g, '')], step = Math.min(iw, ih / cs.length);
      cs.forEach((ch, i) => fitLine(ch, 0, (i - (cs.length - 1) / 2) * step, iw, step));
    } else {
      const bw = r.vertical ? ih : iw, bh = r.vertical ? iw : ih;
      if (r.vertical) c.rotate(Math.PI / 2);
      const ws = lines.map((l, i) => (i ? subWeight(l) : 1)), tot = ws.reduce((a, b) => a + b, 0);
      let y = -bh / 2;
      lines.forEach((l, i) => { const lh = (bh * ws[i]) / tot; fitLine(l, 0, y + lh / 2, bw, lh); y += lh; });
    }
    const px = c.getImageData(0, 0, w, h).data, cov = new Float32Array(w * h);
    for (let i = 0; i < cov.length; i++) cov[i] = px[i * 4 + 3] / 255;
    return sdf ? toSDF(cov, w, h, 4) : Uint8Array.from(cov, (v) => Math.round(v * 255));
  };
}
