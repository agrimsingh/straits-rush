import type { FontFace } from '../core/sink';
import { shape } from './glyphs';
import type { Cluster, Face, FontPack } from './glyphs';
import { LINE_GAP, WIDE, WIDE_TRACK, isTamilChar, subWeight } from './measure';
import { Raster } from './raster';

interface Placed { face: Face; g: number; x: number; y: number; k: number }
/** A shaped line in layout units, y up, origin on the baseline. */
interface Line { glyphs: Placed[]; x0: number; x1: number; y0: number; y1: number }

const kern = (a: Cluster | undefined, b: Cluster) => (a && a.face === b.face && a.face.script === 'latin' ? a.face.kerning(a.runs[0].g, b.runs[0].g) : 0);

function advance(cs: Cluster[], track = 0) {
  let x = 0;
  cs.forEach((c, i) => { x += c.adv + kern(cs[i - 1], c) + (i ? track : 0); });
  return x;
}

function line(cs: Cluster[], track = 0): Line | null {
  const glyphs: Placed[] = [];
  let x = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  cs.forEach((c, i) => {
    if (i) x += track + kern(cs[i - 1], c);
    let pen = x;
    for (const r of c.runs) {
      const b = c.face.glyph(r.g);
      if (b.x1 > b.x0) {
        const gx = pen + r.dx * c.k, gy = r.dy * c.k + c.lift;
        glyphs.push({ face: c.face, g: r.g, x: gx, y: gy, k: c.k });
        x0 = Math.min(x0, gx + b.x0 * c.k); x1 = Math.max(x1, gx + b.x1 * c.k);
        y0 = Math.min(y0, gy + b.y0 * c.k); y1 = Math.max(y1, gy + b.y1 * c.k);
        if (c.face.script === 'latin') { y1 = Math.max(y1, c.face.cap); y0 = Math.min(y0, 0); }
      }
      pen += r.adv * c.k;
    }
    x += c.adv;
  });
  return glyphs.length ? { glyphs, x0, x1, y0, y1 } : null;
}
const W = (l: Line) => l.x1 - l.x0, H = (l: Line) => l.y1 - l.y0;

/** A block of placed lines; offsets place each line's ink box. */
interface Block { items: { l: Line; x: number; y: number; s: number }[]; w: number; h: number }

function single(l: Line): Block { return { items: [{ l, x: 0, y: 0, s: 1 }], w: W(l), h: H(l) }; }
function stack(ls: Line[], ws: number[], gap: number): Block {
  const w = Math.max(...ls.map((l, i) => W(l) * ws[i]));
  const items: Block['items'] = [];
  let y = 0;
  for (let i = ls.length - 1; i >= 0; i--) {
    const s = ws[i], h = H(ls[i]) * s;
    items.push({ l: ls[i], x: (w - W(ls[i]) * s) / 2, y, s });
    y += h + (i ? gap : 0);
  }
  return { items, w, h: y };
}
function beside(ls: Line[], ws: number[], gap: number): Block {
  const h = Math.max(...ls.map((l, i) => H(l) * ws[i]));
  let x = 0;
  const items = ls.map((l, i) => { const s = ws[i], it = { l, x, y: (h - H(l) * s) / 2, s }; x += W(l) * s + gap; return it; });
  return { items, w: x - gap, h };
}
const fit = (b: Block, aspect: number) => Math.min(aspect / b.w, 1 / b.h);

/** Split near the middle, preferring spaces. */
function split(cs: Cluster[]): [Cluster[], Cluster[]] | null {
  const total = advance(cs);
  let best = -1, err = Infinity, x = 0;
  for (let i = 1; i < cs.length - 1; i++) {
    x += cs[i - 1].adv;
    const ok = cs[i].space || (cs[i].han && cs[i - 1].han);
    if (ok && Math.abs(x - total / 2) < err) { err = Math.abs(x - total / 2); best = i; }
  }
  if (best < 0) return null;
  return [cs.slice(0, best), cs.slice(cs[best].space ? best + 1 : best)];
}

/** Extra tracking for short Chinese names, as on traditional boards. */
const trackFor = (cs: Cluster[]) => (cs.length >= 2 && cs.length <= 4 && cs.every((c) => c.han) ? (cs.length === 2 ? 500 : cs.length === 3 ? 220 : 100) * cs[0].k : 0);

function horizontal(pack: FontPack, text: string, face: FontFace, aspect: number): Block | null {
  const parts = text.split('\n').map((t) => ({ t, cs: shape(pack, t, face) })).filter((p) => p.cs.length);
  const lines = parts.map((p) => ({ ...p, l: line(p.cs, p.t[0] === WIDE ? WIDE_TRACK * 1000 : trackFor(p.cs)) })).filter((p): p is typeof p & { l: Line } => !!p.l);
  if (!lines.length) return null;
  const a = lines[0];
  if (lines.length === 1) {
    let best = single(a.l);
    const sp = W(a.l) / H(a.l) > aspect * 1.5 && a.t[0] !== WIDE ? split(a.cs) : null;
    if (sp) {
      const l1 = line(sp[0]), l2 = line(sp[1]);
      if (l1 && l2) { const b = stack([l1, l2], [1, 1], 0.22 * H(a.l)); if (fit(b, aspect) > fit(best, aspect) * 1.3) best = b; }
    }
    return best;
  }
  const ls = lines.map((q) => q.l), ws = lines.map((q, i) => (i ? subWeight(q.t) : 1));
  const h2 = H(ls[1]) * ws[1];
  const st = stack(ls, ws, LINE_GAP * h2);
  if (ls.length === 2 && aspect > 5) {
    const ws2 = [1, Math.min(1, ws[1] * 1.15)], bs = beside(ls, ws2, 0.6 * H(ls[0]));
    if (fit(bs, aspect) > fit(st, aspect) * 1.25) return bs;
  }
  return st;
}

function column(pack: FontPack, text: string, face: FontFace): Block | null {
  const cs = shape(pack, text.replace(/[\s·・.,、]/g, ''), face).slice(0, 12);
  if (!cs.length) return null;
  const han = cs.filter((c) => c.han).length;
  if (han < cs.length / 2 && (cs.length > 8 || cs.some((c) => isTamilChar(c.text.codePointAt(0)!)))) return null;
  const cells = (han < cs.length / 2 ? shape(pack, text.toUpperCase().replace(/[\s.,]/g, ''), face) : cs).map((c) => line([c])).filter((l): l is Line => !!l);
  if (!cells.length) return null;
  const pitch = Math.max(...cells.map((l) => (l.glyphs[0].face.script === 'han' ? 1060 * l.glyphs[0].k : H(l) * 1.25)));
  const w = Math.max(...cells.map(W)), h = (cells.length - 1) * pitch + Math.max(...cells.map(H));
  const top = Math.max(...cells.map(H));
  return { w, h, items: cells.map((l, i) => ({ l, s: 1, x: (w - W(l)) / 2, y: h - top - i * pitch + (top - H(l)) / 2 })) };
}

/** Render centred text into a w×h coverage buffer (row 0 at top). The area inside `crop` maps onto a quad of the given aspect. */
export function renderText(pack: FontPack, text: string, face: FontFace, vertical: boolean, w: number, h: number, crop = 0, aspect = (w - crop * 2) / (h - crop * 2)): Float32Array | null {
  const pad = 1, qh = h - crop * 2, stretch = (w - crop * 2) / (qh * aspect);
  const iw = qh * aspect - pad * 2, ih = qh - pad * 2, edge = crop + pad, edgeX = crop / stretch + pad;
  let block = vertical ? column(pack, text.split('\n')[0], face) : null;
  const rot = vertical && !block;
  const bw = rot ? ih : iw, bh = rot ? iw : ih;
  block ??= horizontal(pack, text, face, bw / bh);
  if (!block) return null;
  const sx = Math.min(bw / block.w, bh / block.h); let sy = sx;
  // slight condensing buys size on tight lines
  if (!vertical && block.h * sy < bh * 0.95) { sy = Math.min(sy / 0.88, bh / block.h); }
  const ox = (rot ? edge : edgeX) + (bw - block.w * sx) / 2, oy = (rot ? edgeX : edge) + (bh - block.h * sy) / 2;
  const ax = rot ? 1 : stretch, ay = rot ? stretch : 1;
  const r = new Raster(rot ? h : w, rot ? w : h);
  for (const it of block.items) for (const g of it.l.glyphs) {
    const X = ox + (it.x + (g.x - it.l.x0) * it.s) * sx;
    const Y = oy + block.h * sy - (it.y + (g.y - it.l.y0) * it.s) * sy;
    r.glyph(g.face, g.g, X * ax, Y * ay, g.k * it.s * sx * ax, g.k * it.s * sy * ay);
  }
  const cov = r.coverage();
  if (!rot) return cov;
  // rotate 90° clockwise so the line reads downward
  const out = new Float32Array(w * h);
  for (let y = 0; y < w; y++) for (let x = 0; x < h; x++) out[x * w + (w - 1 - y)] = cov[y * h + x];
  return out;
}
