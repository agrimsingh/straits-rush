// Layout of comparison sheets and contact sheets.
import type { Image } from '../lib/png';
import type { Display, Op, Src } from './canvas';
import { blend, cover, edgeOverlay, similarityHints, split, type Hints } from './imaging';

export const PANELS = ['side', 'blend', 'split', 'edges'] as const;
export type Panel = (typeof PANELS)[number];

export interface Caption {
  id: string;
  subject?: string;
  confidence?: string;
  /** Pose and settings line. */
  detail?: string;
  credit?: string; shortCredit?: string;
  source?: string;
  warning?: string;
  labels?: [string, string];
}

export interface ComposeOpts { panels: Panel[]; panelPx: number; blend: number; split: number; hints: boolean }

export const CONF_COLOR: Record<string, string> = { exact: '#5fd38d', approx: '#f0c04a', none: '#ff7a70' };
const MUTED = '#a3aab4', FAINT = '#7d848e';
const signed = (n: number) => (n > 0 ? '+' : '') + n.toFixed(0);

export function hintLine(h: Hints, hfovDeg?: number): string {
  const pct = (f: number) => `${f > 0 ? '+' : ''}${(f * 100).toFixed(1)}%`;
  const deg = hfovDeg ? ` (~${((Math.atan(2 * h.bestShift.x * Math.tan((hfovDeg * Math.PI) / 360)) * 180) / Math.PI).toFixed(1)}°)` : '';
  const shift = h.edgeGain < 0.05 ? '' : h.bestShift.x || h.bestShift.y ? `  ·  best fit after moving render ${pct(h.bestShift.x)} right${deg}, ${pct(h.bestShift.y)} down` : '';
  return `HINTS  edge match ${h.edgeAlignment.toFixed(2)} (gain over chance ${h.edgeGain >= 0 ? '+' : ''}${h.edgeGain.toFixed(2)})${shift}  ·  colour diff ${h.layoutColourDiff.toFixed(2)}  ·  luma ${signed(h.render.luma - h.photo.luma)}  ·  contrast ${signed(h.render.contrast - h.photo.contrast)}  ·  saturation ${(h.render.saturation - h.photo.saturation >= 0 ? '+' : '') + (h.render.saturation - h.photo.saturation).toFixed(2)}`;
}

/** Size of one panel image. */
export function panelSize(w: number, h: number, long: number) {
  // Portrait frames get a bit more height so that two-column sheets stay readable.
  const s = long / Math.max(w, h * 0.9);
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

function header(ops: Op[], c: Caption, x: number, W: number, u: number): number {
  const big = Math.round(22 * u), small = Math.round(15 * u);
  let y = Math.round(14 * u);
  const conf = c.confidence ? `pose ${c.confidence}` : '';
  const confW = conf ? Math.round(conf.length * small * 0.62 + 20 * u) : 0;
  ops.push({ k: 'text', s: c.id + (c.subject ? `   ${c.subject}` : ''), x, y: y + big, size: big, bold: true, maxW: W - confW - 16 });
  if (conf) {
    const bh = Math.round(small * 1.7), by = y + Math.round((big - bh) / 2) + 4;
    const col = CONF_COLOR[c.confidence!] ?? MUTED;
    ops.push({ k: 'rect', x: x + W - confW, y: by, w: confW, h: bh, fill: col + '2e', r: 5 });
    ops.push({ k: 'text', s: conf, x: x + W - confW / 2, y: by + bh * 0.7, size: small, bold: true, fill: col, align: 'center' });
  }
  y += big + Math.round(12 * u);
  for (const [s, col] of [[c.detail, MUTED], [c.warning, '#ff9d6b']] as const) if (s) {
    y += Math.round(small * 1.25);
    ops.push({ k: 'text', s, x, y, size: small, fill: col, maxW: W });
    y += Math.round(5 * u);
  }
  return y + Math.round(8 * u);
}

function footer(ops: Op[], c: Caption, hints: Hints | undefined, hfov: number | undefined, x: number, W: number, y: number, u: number): number {
  const small = Math.round(14 * u), lh = Math.round(small * 1.35);
  y += Math.round(6 * u);
  if (hints) {
    const t = hintLine(hints, hfov) + '  (rough guides only)';
    const n = t.length * small * 0.52 > W ? 2 : 1;
    ops.push({ k: 'para', s: t, x, y: y + small, w: W, size: small, fill: '#8fc3ea', lines: n });
    y += n * lh + Math.round(4 * u);
  }
  if (c.credit) {
    const t = `Photo: ${c.credit}`;
    const n = t.length * small * 0.52 > W ? 2 : 1;
    ops.push({ k: 'para', s: t, x, y: y + small, w: W, size: small, fill: MUTED, lines: n });
    y += n * lh;
  }
  if (c.source) {
    ops.push({ k: 'text', s: c.source, x, y: y + small, size: Math.round(small * 0.9), fill: FAINT, maxW: W });
    y += lh;
  }
  return y + Math.round(12 * u);
}

export interface Composed { sheet: Display; parts: Partial<Record<Panel, Display>>; hints?: Hints; photo: Image; render: Image; overlay: Record<'blend' | 'split' | 'edges', () => Image> }

interface Tile { src: number; left: string; right?: string; color?: string }

/** Builds one sheet with the chosen panels, plus one sheet per panel when `separate`. */
export function compose(photoIn: Image, renderIn: Image, c: Caption, o: ComposeOpts, separate = false, hfovDeg?: number): Composed {
  const { width: w, height: h } = panelSize(photoIn.width, photoIn.height, o.panelPx);
  const photo = cover(photoIn, w, h), render = cover(renderIn, w, h);
  const hints = o.hints ? similarityHints(photo, render) : undefined;
  const [L, R] = c.labels ?? ['Photo', 'Render'];
  const memo = (f: () => Image) => { let m: Image | undefined; return () => (m ??= f()); };
  const overlay = { blend: memo(() => blend(photo, render, o.blend)), split: memo(() => split(photo, render, o.split)), edges: memo(() => edgeOverlay(photo, render)) };

  const layout = (panels: Panel[]): Display => {
    const sources: Src[] = [];
    const add = (img: Image) => sources.push({ img }) - 1;
    const side: Tile[] = [], rest: Tile[] = [];
    for (const p of panels) switch (p) {
      case 'side': side.push({ src: add(photo), left: L }, { src: add(render), left: R }); break;
      case 'blend': rest.push({ src: add(overlay.blend()), left: `${Math.round(o.blend * 100)}% blend` }); break;
      case 'split': rest.push({ src: add(overlay.split()), left: `◀ ${L}`, right: `${R} ▶` }); break;
      case 'edges': rest.push({ src: add(overlay.edges()), left: `${L} edges over ${R.toLowerCase()}`, color: '#ffd600' }); break;
      default: { const never: never = p; throw new Error(`unknown panel ${String(never)}`); }
    }
    // Landscape: full-size pair on top, overlays in one row below. Otherwise an even grid.
    const all = [...side, ...rest], gap = Math.max(4, Math.round(w / 160)), pad = Math.max(10, Math.round(w / 50));
    let rows: Tile[][];
    if (h <= w && side.length && rest.length >= 2 && rest.length <= 3) rows = [side, rest];
    else {
      const cols = all.length <= 2 ? all.length : h > w ? (all.length === 4 ? 4 : 3) : all.length === 3 ? 3 : 2;
      rows = []; for (let i = 0; i < all.length; i += cols) rows.push(all.slice(i, i + cols));
    }
    const cols0 = rows[0].length, gw = cols0 * w + (cols0 - 1) * gap, width = gw + 2 * pad, u = Math.max(0.7, Math.min(1.4, width / 1600));
    const ops: Op[] = [], tag = Math.max(12, Math.round(14 * u));
    let y = header(ops, c, pad, gw, u);
    for (const row of rows) {
      const n = Math.max(cols0, row.length), tw = Math.floor((gw - (n - 1) * gap) / n), th = Math.round((tw * h) / w);
      let x = pad + Math.round((gw - (row.length * tw + (row.length - 1) * gap)) / 2);
      for (const t of row) {
        ops.push({ k: 'img', src: t.src, x, y, w: tw, h: th });
        ops.push({ k: 'tag', s: t.left, x: x + 8, y: y + 8, size: tag, color: t.color });
        if (t.right) ops.push({ k: 'tag', s: t.right, x: x + tw - 8, y: y + 8, size: tag, align: 'right' });
        x += tw + gap;
      }
      y += th + gap;
    }
    return { width, height: footer(ops, c, hints, hfovDeg, pad, gw, y - gap, u), sources, ops };
  };

  const parts: Composed['parts'] = {};
  if (separate) for (const p of o.panels) parts[p] = layout([p]);
  return { sheet: layout(o.panels), parts, hints, photo, render, overlay };
}

export interface ContactItem { caption: Caption; cells: { src: Src; width: number; height: number }[]; hints?: Pick<Hints, 'edgeAlignment'> }

/** Contact sheet: each item shows its cells next to each other with a short caption. */
export function contactSheet(items: ContactItem[], o: { width?: number; cols?: number; title?: string } = {}): Display {
  const width = o.width ?? 1600, pad = 12, gap = 14, inner = 3;
  const per = Math.max(1, ...items.map((i) => i.cells.length));
  const cols = Math.max(1, Math.min(items.length, o.cols ?? (per === 1 ? 5 : items.length <= 2 ? 1 : 2)));
  const cw = Math.floor((width - 2 * pad - (cols - 1) * gap) / cols);
  const ratios = items.map((i) => i.cells.reduce((s, c) => s + c.width / c.height, 0)).sort((a, b) => a - b);
  const ch = Math.round(Math.min((cw - inner * (per - 1)) / ratios[ratios.length >> 1], cw * 0.75));
  const sources: Src[] = [], ops: Op[] = [];
  let top = pad;
  if (o.title) { ops.push({ k: 'text', s: o.title, x: pad, y: top + 18, size: 20, bold: true, maxW: width - 2 * pad }); top += 32; }
  const capH = 62, fs = per === 1 ? 12 : 14;
  items.forEach((it, i) => {
    const x0 = pad + (i % cols) * (cw + gap), y0 = top + Math.floor(i / cols) * (ch + capH + 8);
    const sum = it.cells.reduce((s, c) => s + c.width / c.height, 0), avail = cw - inner * (it.cells.length - 1);
    const hh = Math.round(Math.min(ch, avail / sum));
    let x = x0 + Math.round((avail - hh * sum) / 2);
    for (const c of it.cells) {
      const ww = Math.round((hh * c.width) / c.height);
      ops.push({ k: 'img', src: sources.push(c.src) - 1, x, y: y0 + Math.round((ch - hh) / 2), w: ww, h: hh });
      x += ww + inner;
    }
    const c = it.caption, right = [c.confidence && `pose ${c.confidence}`, it.hints && `edge hint ${it.hints.edgeAlignment.toFixed(2)}`].filter(Boolean).join(' · ');
    const rw = Math.round(right.length * fs * 0.56);
    const ty = y0 + ch + 18;
    ops.push({ k: 'text', s: `${i + 1}. ${c.id}${c.subject ? '  ' + c.subject : ''}`, x: x0, y: ty, size: fs, bold: true, maxW: cw - rw - 12 });
    if (right) ops.push({ k: 'text', s: right, x: x0 + cw, y: ty, size: fs, align: 'right', fill: CONF_COLOR[c.confidence ?? ''] ?? MUTED });
    if (c.detail) ops.push({ k: 'text', s: c.detail, x: x0, y: ty + 18, size: fs - 2, fill: MUTED, maxW: cw });
    if (c.credit) ops.push({ k: 'text', s: c.shortCredit ?? c.credit, x: x0, y: ty + (c.detail ? 35 : 18), size: fs - 2, fill: FAINT, maxW: cw });
  });
  return { width, height: top + Math.ceil(items.length / cols) * (ch + capH + 8) + 4, sources, ops };
}
