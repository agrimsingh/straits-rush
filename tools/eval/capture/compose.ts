// Contact sheets and labelled comparisons. Text is drawn by the browser, so ffmpeg needs no drawtext.
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { writeOut } from '../lib/args';
import { launch, type Harness } from '../lib/browser';
import { ffmpeg, findFfmpeg } from '../lib/ffmpeg';
import { createImage, decodePng, encodePng } from '../lib/png';
import { TAGS, countFrames, deliver, fitSize, h264, probe, tempDir } from './encode';
import { even, gridLayout, stackLayout } from './spec';

export interface Tile { data: Uint8Array | string; label?: string }
type Draw =
  | { k: 'img'; src: string; x: number; y: number; w: number; h: number }
  | { k: 'text'; text: string; x: number; y: number; w: number; h: number; size: number; pill?: boolean; bold?: boolean };

const bytes = (d: Uint8Array | string) => (typeof d === 'string' ? fs.readFileSync(d) : Buffer.from(d.buffer, d.byteOffset, d.byteLength));
const mime = (b: Uint8Array) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : 'image/png');
const dataUrl = (d: Uint8Array | string) => { const b = bytes(d); return `data:${mime(b)};base64,${b.toString('base64')}`; };
export const isImage = (f: string) => /\.(png|jpe?g|webp)$/i.test(f);

async function withCanvas<T>(h: Harness | Browser | undefined, fn: (p: Page) => Promise<T>): Promise<T> {
  const own = h ? null : await launch({ noServer: true, width: 64, height: 64 });
  const b = own ? own.browser : 'browser' in h! ? h.browser : h!;
  const page = await b.newPage({ viewport: { width: 64, height: 64 } });
  try { return await fn(page); } finally { await page.close().catch(() => {}); await own?.close(); }
}

async function draw(page: Page, o: { width: number; height: number; bg?: string; ops: Draw[]; jpeg?: number }): Promise<Buffer> {
  const url = await page.evaluate(async (o) => {
    const c = document.createElement('canvas'); c.width = o.width; c.height = o.height;
    const x = c.getContext('2d')!;
    if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, o.width, o.height); }
    x.imageSmoothingQuality = 'high';
    for (const op of o.ops) {
      if (op.k === 'img') {
        const im = new Image(); im.src = op.src; await im.decode();
        const s = Math.min(op.w / im.width, op.h / im.height), w = im.width * s, h = im.height * s;
        x.drawImage(im, op.x + (op.w - w) / 2, op.y + (op.h - h) / 2, w, h);
      } else {
        x.font = `${op.bold ? 600 : 500} ${op.size}px system-ui, -apple-system, sans-serif`;
        x.textBaseline = 'middle';
        const pad = op.pill ? Math.round(op.size * 0.6) : 2, max = op.w - pad * 2;
        let t = op.text;
        if (x.measureText(t).width > max) { while (t.length > 1 && x.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; }
        let left = op.x;
        if (op.pill) {
          // Right-aligned: game HUDs tend to use the top left.
          const w = x.measureText(t).width + pad * 2; left = op.x + op.w - w;
          x.fillStyle = 'rgba(0,0,0,0.62)'; x.beginPath(); x.roundRect(left, op.y, w, op.h, op.size * 0.3); x.fill();
        }
        x.fillStyle = '#f2f2f2'; x.fillText(t, left + pad, op.y + op.h / 2 + 1);
      }
    }
    return o.jpeg ? c.toDataURL('image/jpeg', o.jpeg / 100) : c.toDataURL('image/png');
  }, o);
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

const imageSize = (page: Page, src: string) => page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return { width: i.width, height: i.height }; }, src);
const jpegQ = (out: string | undefined, q = 90) => (out && /\.jpe?g$/i.test(out) ? q : undefined);
function checkImageOut(out?: string) { if (out && !/\.(png|jpe?g)$/i.test(out)) throw new Error(`image output must end in .png or .jpg: ${out}`); }

export interface SheetOpts { out?: string; cols?: number; /** Tile width in px. */ cell?: number; title?: string; labels?: boolean; quality?: number; harness?: Harness }

/** Lay images out in a labelled grid. */
export async function contactSheet(tiles: Tile[], o: SheetOpts = {}): Promise<Buffer> {
  if (!tiles.length) throw new Error('no images for the contact sheet');
  checkImageOut(o.out);
  const srcs = tiles.map((t) => dataUrl(t.data));
  const buf = await withCanvas(o.harness, async (page) => {
    const first = await imageSize(page, srcs[0]);
    const cols = o.cols ?? gridLayout(tiles.length, 16, 9).cols;
    // Default: about 1900 px wide overall, never upscaling.
    const cw = Math.round(o.cell ?? Math.min(first.width, Math.max(240, Math.floor(1920 / cols))));
    const ch = Math.round((cw * first.height) / first.width);
    const size = Math.max(12, Math.min(18, Math.round(cw / 32))), labelled = o.labels !== false && tiles.some((t) => t.label);
    const L = gridLayout(tiles.length, cw, ch, { cols, labelH: labelled ? size + 12 : 0, titleH: o.title ? 44 : 0 });
    const ops: Draw[] = [];
    if (o.title) ops.push({ k: 'text', text: o.title, x: L.gap, y: 6, w: L.width - L.gap * 2, h: 40, size: 22, bold: true });
    L.cells.forEach((c, i) => {
      ops.push({ k: 'img', src: srcs[i], x: c.x, y: c.y, w: cw, h: ch });
      if (labelled && tiles[i].label) ops.push({ k: 'text', text: tiles[i].label!, x: c.x, y: c.y + ch, w: cw, h: L.labelH, size });
    });
    return draw(page, { width: L.width, height: L.height, bg: '#141414', ops, jpeg: jpegQ(o.out, o.quality) });
  });
  if (o.out) writeOut(o.out, buf);
  return buf;
}

export interface CompareOpts {
  out: string; stack?: 'h' | 'v'; labels?: [string, string];
  /** Length of the shared edge (height for side by side, width for stacked). */
  edge?: number; crf?: number; maxMb?: number; fps?: number;
  /** Stop at the shorter clip; by default its last frame is held. */
  shortest?: boolean; harness?: Harness; quality?: number;
}

/** Labelled side-by-side (or stacked) comparison of two stills or two clips. */
export async function compare(a: string, b: string, o: CompareOpts): Promise<string> {
  for (const f of [a, b]) if (!fs.existsSync(f)) throw new Error(`file not found: ${f}`);
  const dir = o.stack ?? 'h', [la, lb] = o.labels ?? ['A', 'B'];
  const pills = (L: ReturnType<typeof stackLayout>): Draw[] => {
    const size = Math.max(12, Math.min(32, Math.round(Math.min(L.a.height, L.a.width * 0.6) / 22))), m = Math.round(size * 0.6), h = Math.round(size * 1.7);
    const bx = dir === 'h' ? L.a.width : 0, by = dir === 'h' ? 0 : L.a.height;
    return ([[la, 0, 0, L.a.width], [lb, bx, by, L.b.width]] as const).filter(([t]) => t)
      .map(([text, x, y, w]) => ({ k: 'text' as const, text, x: x + m, y: y + m, w: w - m * 2, h, size, pill: true, bold: true }));
  };
  if (isImage(a) !== isImage(b)) throw new Error('compare needs two images or two videos');
  if (isImage(a)) {
    checkImageOut(o.out);
    await withCanvas(o.harness, async (page) => {
      const [sa, sb] = [dataUrl(a), dataUrl(b)];
      const L = stackLayout(await imageSize(page, sa), await imageSize(page, sb), dir, 3200, o.edge);
      writeOut(o.out, await draw(page, { width: L.width, height: L.height, bg: '#000', jpeg: jpegQ(o.out, o.quality), ops: [
        { k: 'img', src: sa, x: 0, y: 0, w: L.a.width, h: L.a.height },
        { k: 'img', src: sb, x: dir === 'h' ? L.a.width : 0, y: dir === 'h' ? 0 : L.a.height, w: L.b.width, h: L.b.height }, ...pills(L)] }));
    });
    return o.out;
  }
  if (!/\.mp4$/i.test(o.out)) throw new Error(`video comparison output must end in .mp4: ${o.out}`);
  const A = probe(a), B = probe(b), L = stackLayout(A, B, dir, 2560, o.edge);
  const fps = o.fps ?? Math.round(Math.max(A.fps, B.fps) * 1000) / 1000;
  const len = (f: string, i: typeof A) => Math.round((countFrames(f) / i.fps) * fps);
  const na = len(a, A), nb = len(b, B), n = o.shortest ? Math.min(na, nb) : Math.max(na, nb);
  const d = tempDir();
  try {
    const ov = path.join(d, 'labels.png'), tmp = path.join(d, 'cmp.mp4'), labels = pills(L);
    if (labels.length) writeOut(ov, await withCanvas(o.harness, (p) => draw(p, { width: even(L.width), height: even(L.height), ops: labels })));
    const prep = (i: number, s: { width: number; height: number }) =>
      `[${i}:v]setpts=PTS-STARTPTS,fps=${fps},scale=${s.width}:${s.height}:flags=lanczos,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop=${n},trim=end_frame=${n}[v${i}]`;
    let fc = `${prep(0, L.a)};${prep(1, L.b)};[v0][v1]${dir}stack=inputs=2[s]`;
    fc += labels.length ? `;[2:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[o];[s][o]overlay=format=yuv420,format=yuv420p,${TAGS}[out]` : `;[s]${TAGS}[out]`;
    ffmpeg(['-i', a, '-i', b, ...(labels.length ? ['-i', ov] : []), '-filter_complex', fc, '-map', '[out]', '-frames:v', String(n), '-an', ...h264(o.crf ?? 20, fps), '-r', String(fps), '-movflags', '+faststart', tmp]);
    fitSize(tmp, o.maxMb, n / fps);
    return deliver(tmp, o.out);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

function pixels(file: string) {
  const b = fs.readFileSync(file);
  if (mime(b) === 'image/png' && b[0] === 0x89) return decodePng(b);
  if (!findFfmpeg()) throw new Error('ffmpeg is needed to decode non-PNG images');
  return decodePng(ffmpeg(['-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-pix_fmt', 'rgba', 'pipe:1']));
}

export interface Diff { identical: boolean; /** Mean absolute channel difference, 0..255. */ mean: number; max: number; /** Fraction of pixels differing by more than 8. */ changed: number }

export function diffPixels(a: Uint8Array, b: Uint8Array, out?: Uint8Array): Diff {
  if (a.length !== b.length) throw new Error('images differ in size');
  let sum = 0, max = 0, changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const r = Math.abs(a[i] - b[i]), g = Math.abs(a[i + 1] - b[i + 1]), bl = Math.abs(a[i + 2] - b[i + 2]), m = Math.max(r, g, bl);
    sum += r + g + bl; if (m > max) max = m; if (m > 8) changed++;
    if (out) { out[i] = out[i + 1] = out[i + 2] = Math.min(255, m * 8); out[i + 3] = 255; }
  }
  const n = a.length / 4;
  return { identical: max === 0, mean: sum / (n * 3), max, changed: changed / n };
}

export function diffImages(a: string, b: string, out?: string): Diff {
  const A = pixels(a), B = pixels(b);
  if (A.width !== B.width || A.height !== B.height) throw new Error(`${path.basename(a)} and ${path.basename(b)} differ in size`);
  const D = out ? createImage(A.width, A.height) : undefined;
  const r = diffPixels(A.data, B.data, D?.data);
  if (D) writeOut(out!, encodePng(D));
  return r;
}
