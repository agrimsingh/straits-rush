// Probing and metadata-free re-encoding for blind comparisons.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ffmpeg, ffmpegPath, findFfmpeg } from '../lib/ffmpeg';
import { decodePng, encodePng, type Image } from '../lib/png';
import { resize } from '../match/imaging';

export type Kind = 'image' | 'video' | 'audio' | 'text' | 'other';
const KINDS: Record<string, Kind> = {};
const reg = (k: Kind, exts: string) => exts.split(' ').forEach((e) => (KINDS[e] = k));
reg('image', 'png jpg jpeg webp bmp tif tiff avif');
reg('video', 'mp4 mov webm mkv m4v avi gif');
reg('audio', 'wav mp3 ogg oga opus flac m4a aac');
reg('text', 'txt md json jsonl csv tsv yaml yml svg log');
export const extOf = (f: string) => path.extname(f).slice(1).toLowerCase();
export const kindOf = (f: string): Kind => KINDS[extOf(f)] ?? 'other';

export interface Probe { bytes: number; width?: number; height?: number; duration?: number; fps?: number; audio?: boolean; error?: string }

const isPng = (b: Buffer) => b.length > 24 && b.readUInt32BE(0) === 0x89504e47;

/** Size from a JPEG header, honouring EXIF rotation. */
function jpegSize(b: Buffer): { width: number; height: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let o = 2, rot = false;
  while (o + 9 < b.length && b[o] === 0xff) {
    const m = b[o + 1], len = b.readUInt16BE(o + 2);
    if (m === 0xe1 && b.toString('latin1', o + 4, o + 8) === 'Exif') {
      const t = o + 10, le = b.toString('latin1', t, t + 2) === 'II';
      const u16 = (i: number) => (le ? b.readUInt16LE(i) : b.readUInt16BE(i)), u32 = (i: number) => (le ? b.readUInt32LE(i) : b.readUInt32BE(i));
      try {
        const ifd = t + u32(t + 4);
        for (let i = 0; i < u16(ifd); i++) if (u16(ifd + 2 + i * 12) === 0x0112 && u16(ifd + 10 + i * 12) >= 5) rot = true;
      } catch { /* broken EXIF */ }
    }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      const h = b.readUInt16BE(o + 5), w = b.readUInt16BE(o + 7);
      return rot ? { width: h, height: w } : { width: w, height: h };
    }
    o += 2 + len;
  }
  return null;
}

export function probe(file: string): Probe {
  const bytes = fs.statSync(file).size, kind = kindOf(file);
  if (kind === 'image') {
    const b = fs.readFileSync(file);
    if (isPng(b)) return { bytes, width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    const j = jpegSize(b);
    if (j) return { bytes, ...j };
  } else if (kind !== 'video' && kind !== 'audio') return { bytes };
  const f = findFfmpeg();
  if (!f) return { bytes, error: 'ffmpeg unavailable, cannot inspect' };
  const s = spawnSync(f, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr ?? '';
  const p: Probe = { bytes };
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(s);
  if (d) p.duration = +d[1] * 3600 + +d[2] * 60 + +d[3];
  const vline = s.split('\n').find((l) => /Stream.*Video:/.test(l) && !/attached pic/.test(l));
  const v = vline && /[, ](\d{2,5})x(\d{2,5})[\s,\[]/.exec(vline + ' ');
  if (v) {
    const rot = /rotat\w+( of)?:? (-?\d+)/.exec(s), quarter = !!rot && Math.abs(+rot[2]!) % 180 === 90;
    [p.width, p.height] = quarter ? [+v[2], +v[1]] : [+v[1], +v[2]];
  }
  const fps = vline && /([\d.]+) fps/.exec(vline);
  if (fps) p.fps = +fps[1];
  if (kind !== 'image') p.audio = /Stream.*Audio:/.test(s);
  else delete p.duration;
  if (!d && !v && !p.audio) p.error = 'unreadable media';
  return p;
}

export function readImage(file: string): Image {
  const b = fs.readFileSync(file);
  if (isPng(b)) { try { return decodePng(b); } catch (e) { if (!findFfmpeg()) throw e; } }
  return decodePng(ffmpeg(['-i', file, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'image2pipe', '-c:v', 'png', '-']));
}

const STRIP = ['-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact'];

export function encodeImage(img: Image, ext: 'png' | 'jpg'): Buffer {
  if (ext === 'png') return encodePng(img);
  return ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${img.width}x${img.height}`, '-i', '-', ...STRIP, '-pix_fmt', 'yuvj444p', '-q:v', '2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], img.data);
}

export interface Size { width: number; height: number }
export type Fit = 'pad' | 'crop' | 'stretch';

export function solid(w: number, h: number, c = [17, 19, 22]): Image {
  const data = new Uint8Array(w * h * 4), px = [c[0], c[1], c[2], 255];
  data.set(px);
  for (let n = 4; n < data.length; n *= 2) data.copyWithin(n, 0, Math.min(n, data.length - n));
  return { width: w, height: h, data };
}

export function blit(dst: Image, src: Image, x: number, y: number) {
  const x0 = Math.max(0, -x), x1 = Math.min(src.width, dst.width - x);
  if (x1 <= x0) return;
  for (let r = Math.max(0, -y); r < Math.min(src.height, dst.height - y); r++)
    dst.data.set(src.data.subarray((r * src.width + x0) * 4, (r * src.width + x1) * 4), ((y + r) * dst.width + x + x0) * 4);
}

/** Fit an image into an exact size. Transparency is flattened only when `opaque`. */
export function fitImage(src: Image, { width: w, height: h }: Size, fit: Fit = 'pad', opaque = false): Image {
  let out: Image;
  const same = Math.abs(src.width / src.height / (w / h) - 1) < 0.01;
  if (fit === 'stretch' || same) out = resize(src, w, h);
  else {
    const k = (fit === 'pad' ? Math.min : Math.max)(w / src.width, h / src.height);
    const r = resize(src, Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
    out = solid(w, h); blit(out, r, Math.floor((w - r.width) / 2), Math.floor((h - r.height) / 2));
  }
  if (opaque) {
    out = { ...out, data: Uint8Array.from(out.data) };
    const d = out.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 255) { for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] * d[i + 3]) / 255; d[i + 3] = 255; }
  }
  return out;
}

// 5x7 glyphs, enough for the labels A, B and REF.
const GLYPHS: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
};
function label(dst: Image, s: string, cx: number, y: number, k: number) {
  let x = Math.round(cx - ((s.length * 6 - 1) * k) / 2);
  for (const ch of s) {
    GLYPHS[ch]?.forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') blit(dst, solid(k, k, [240, 240, 240]), x + i * k, y + j * k); }));
    x += 6 * k;
  }
}

export interface Board { width: number; height: number; gap: number; bar: number; cells: { x: number; y: number }[] }

/** Labelled frame for several equal cells; `vertical` stacks them. */
export function board(n: number, cell: Size, vertical: boolean, labels: string[], even = false): Board & { frame: Image } {
  const e = (v: number) => (even ? v + (v & 1) : v);
  const k = Math.max(2, Math.round(cell.width / 160)), bar = e(k * 13), gap = e(Math.max(4, k * 2));
  const width = vertical ? cell.width + 2 * gap : n * cell.width + (n + 1) * gap;
  const height = vertical ? n * (cell.height + bar) + gap : cell.height + bar + gap;
  const cells = Array.from({ length: n }, (_, i) => (vertical ? { x: gap, y: bar + i * (cell.height + bar) } : { x: gap + i * (cell.width + gap), y: bar }));
  const frame = solid(width, height);
  cells.forEach((c, i) => label(frame, labels[i], c.x + cell.width / 2, c.y - bar + k * 3, k));
  return { width, height, gap, bar, cells, frame };
}

export function imageSheet(imgs: Image[], labels: string[], vertical: boolean): Image {
  const limit = vertical ? 1280 / imgs[0].width : 2560 / (imgs[0].width * imgs.length), k = Math.min(1, limit);
  const cell = { width: Math.max(1, Math.round(imgs[0].width * k)), height: Math.max(1, Math.round(imgs[0].height * k)) };
  const b = board(imgs.length, cell, vertical, labels);
  imgs.forEach((im, i) => blit(b.frame, fitImage(im, cell, 'pad', true), b.cells[i].x, b.cells[i].y));
  return b.frame;
}

export interface VideoTarget extends Size { fps: number; audio: boolean; duration?: number; fit: Fit; crf: number }
const H264 = (crf: number) => ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-bsf:v', 'filter_units=remove_types=6', '-movflags', '+faststart'];

function vfilter(t: VideoTarget) {
  const { width: w, height: h } = t;
  const s = t.fit === 'stretch' ? `scale=${w}:${h}` : t.fit === 'crop' ? `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`
    : `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;
  return `${s},setsar=1,fps=${t.fps},format=yuv420p`;
}

export function encodeVideo(src: string, dst: string, t: VideoTarget) {
  ffmpeg(['-i', src, '-map', '0:v:0', ...(t.audio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2'] : ['-an']), '-sn', '-dn',
    '-vf', vfilter(t), ...H264(t.crf), ...STRIP, '-map_metadata:s', '-1', ...(t.duration ? ['-t', String(t.duration)] : []), dst]);
}

/** Side-by-side video from already normalised clips. */
export function videoSheet(srcs: string[], labels: string[], dst: string, t: VideoTarget, vertical: boolean) {
  const k = Math.min(1, vertical ? 1280 / t.width : 2560 / (t.width * srcs.length));
  const cell = { width: Math.round((t.width * k) / 2) * 2, height: Math.round((t.height * k) / 2) * 2 };
  const b = board(srcs.length, cell, vertical, labels, true);
  const bg = `${dst}.bg.png`;
  fs.writeFileSync(bg, encodePng(b.frame));
  try {
    const g = [`[0:v]fps=${t.fps}[b0]`];
    srcs.forEach((_, i) => g.push(`[${i + 1}:v]scale=${cell.width}:${cell.height},tpad=stop_mode=clone:stop=-1[v${i}]`, `[b${i}][v${i}]overlay=${b.cells[i].x}:${b.cells[i].y}[b${i + 1}]`));
    ffmpeg(['-loop', '1', '-i', bg, ...srcs.flatMap((s) => ['-i', s]), '-filter_complex', g.join(';'), '-map', `[b${srcs.length}]`, '-an', '-t', String(t.duration ?? 10), ...H264(t.crf), ...STRIP, dst]);
  } finally { fs.rmSync(bg, { force: true }); }
}

export function encodeAudio(src: string, dst: string, duration?: number) {
  ffmpeg(['-i', src, '-map', '0:a:0', '-vn', '-sn', '-dn', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', ...STRIP, ...(duration ? ['-t', String(duration)] : []), dst]);
}

export const requireFfmpeg = () => ffmpegPath();
