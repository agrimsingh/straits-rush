// H.264 encoding: BT.709, yuv420p, +faststart, always written to local temp first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { log } from '../lib/args';
import { ffmpeg, ffmpegPath } from '../lib/ffmpeg';

export const TAGS = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
const COLOR = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
export const h264 = (crf: number, fps: number, preset = 'medium') =>
  ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', String(Math.max(1, Math.round(fps * 2))), ...COLOR];

export const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'eval-capture-'));
/** Plain read/write copy; copyFileSync can misbehave on shared mounts. */
export function deliver(src: string, dst: string) {
  fs.mkdirSync(path.dirname(path.resolve(dst)), { recursive: true });
  fs.writeFileSync(dst, fs.readFileSync(src));
  return dst;
}

/** Video bitrate (kbit/s) that fits `seconds` into `maxMb` (1 MB = 1e6 bytes). */
export const fitKbps = (maxMb: number, seconds: number, margin = 0.93) => Math.max(16, Math.floor((maxMb * 8000 * margin) / seconds));

/** Two-pass re-encode in place when `file` exceeds maxMb. Returns true if it re-encoded. */
export function fitSize(file: string, maxMb: number | undefined, seconds: number): boolean {
  if (!maxMb || fs.statSync(file).size <= maxMb * 1e6) return false;
  const d = tempDir(), out = path.join(d, 'fit.mp4');
  try {
    let kbps = fitKbps(maxMb, seconds);
    for (let tries = 0; tries < 3; tries++) {
      log(`re-encoding two-pass at ${kbps} kbit/s to fit ${maxMb} MB`);
      const common = ['-i', file, '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${kbps}k`, '-maxrate', `${kbps * 2}k`, '-bufsize', `${kbps * 2}k`, '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...COLOR];
      ffmpeg([...common, '-pass', '1', '-passlogfile', path.join(d, 'p'), '-an', '-f', 'mp4', '/dev/null']);
      ffmpeg([...common, '-pass', '2', '-passlogfile', path.join(d, 'p'), '-an', '-movflags', '+faststart', out]);
      const size = fs.statSync(out).size;
      if (size <= maxMb * 1e6) break;
      kbps = Math.max(16, Math.floor((kbps * maxMb * 1e6 * 0.95) / size));
    }
    if (fs.statSync(out).size > maxMb * 1e6) log(`warning: could not fit ${maxMb} MB exactly`);
    fs.copyFileSync(out, file);
    return true;
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

export interface EncodeOpts {
  out: string; width: number; height: number; fps: number; crf?: number; maxMb?: number; preset?: string;
  input: 'rgba' | 'png' | 'mjpeg';
  /** Raw input size when it differs from the output. */
  src?: { width: number; height: number };
  /** Raw rows are bottom-up. */
  flip?: boolean;
  /** Also write every frame as PNG here. */
  framesDir?: string;
}

export function encoderArgs(o: EncodeOpts, tmp: string, framesDir?: string): string[] {
  const s = o.src ?? o;
  const inp = o.input === 'rgba'
    ? ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', `${s.width}x${s.height}`, '-framerate', String(o.fps)]
    : ['-f', 'image2pipe', '-framerate', String(o.fps), '-c:v', o.input];
  const range = o.input === 'mjpeg' ? ':in_range=full:in_color_matrix=bt601' : '';
  const pre = o.flip ? 'vflip,' : '';
  const conv = `scale=${o.width}:${o.height}:out_color_matrix=bt709:out_range=tv${range}:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p,${TAGS}`;
  const enc = [...h264(o.crf ?? 20, o.fps, o.preset), '-r', String(o.fps), '-movflags', '+faststart', tmp];
  const head = ['-hide_banner', '-loglevel', 'error', '-y', ...inp, '-i', 'pipe:0'];
  if (!framesDir) return [...head, '-vf', pre + conv, ...enc];
  const esc = framesDir.replace(/%/g, '%%');
  return [...head, '-filter_complex', `[0:v]${pre}split[a][b];[a]${conv}[v];[b]scale=${o.width}:${o.height},format=rgb24[p]`,
    '-map', '[v]', ...enc, '-map', '[p]', '-c:v', 'png', '-start_number', '0', path.join(esc, 'frame_%05d.png')];
}

export const frameName = (i: number) => `frame_${String(i).padStart(5, '0')}.png`;

export function startEncoder(o: EncodeOpts) {
  const d = tempDir(), tmp = path.join(d, 'out.mp4'), fdir = o.framesDir ? path.join(d, 'f') : undefined;
  if (fdir) fs.mkdirSync(fdir);
  const p = spawn(ffmpegPath(), encoderArgs(o, tmp, fdir), { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '', frames = 0;
  p.stderr.on('data', (x) => { err = (err + x).slice(-3000); });
  p.stdin.on('error', () => {});
  const done = new Promise<void>((res, rej) => {
    p.on('error', rej);
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg failed (${c}): ${err.trim()}`))));
  });
  done.catch(() => {});
  const early = done.then(() => { throw new Error('ffmpeg exited early'); });
  early.catch(() => {});
  return {
    async write(b: Uint8Array) {
      frames++;
      if (!p.stdin.write(b)) await Promise.race([new Promise<void>((r) => p.stdin.once('drain', () => r())), early]);
      else if (p.exitCode !== null) await early;
    },
    async end() {
      try {
        p.stdin.end(); await done;
        const refit = fitSize(tmp, o.maxMb, frames / o.fps);
        deliver(tmp, o.out);
        if (fdir) {
          fs.mkdirSync(o.framesDir!, { recursive: true });
          for (const f of fs.readdirSync(fdir)) deliver(path.join(fdir, f), path.join(o.framesDir!, f));
        }
        return { frames, bytes: fs.statSync(tmp).size, refit };
      } finally { fs.rmSync(d, { recursive: true, force: true }); }
    },
    abort() { p.kill('SIGKILL'); fs.rmSync(d, { recursive: true, force: true }); },
  };
}

export interface MediaInfo { width: number; height: number; fps: number; seconds: number }

export function parseProbe(text: string): MediaInfo {
  const v = /Stream #.*Video: (.*)/.exec(text)?.[1] ?? '';
  const size = /[ ,](\d{1,5})x(\d{1,5})(?=[ ,\[]|$)/.exec(v);
  if (!size) throw new Error('no video stream found');
  const fps = Number(/([\d.]+) fps/.exec(v)?.[1] ?? /([\d.]+) tbr/.exec(v)?.[1] ?? 25);
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  return { width: +size[1], height: +size[2], fps, seconds: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0 };
}

/** Stream info using ffmpeg alone (ffprobe is optional). */
export function probe(file: string): MediaInfo {
  if (!fs.existsSync(file)) throw new Error(`file not found: ${file}`);
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-i', file], { encoding: 'utf8' });
  try { return parseProbe(r.stderr ?? ''); } catch { throw new Error(`cannot read media: ${file}`); }
}

/** Exact number of video frames (stream copy, no decode). */
export function countFrames(file: string): number {
  // One output line per packet; progress summaries differ between ffmpeg versions.
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const n = (r.stdout ?? '').split('\n').filter((l) => l && !l.startsWith('#')).length;
  if (r.status !== 0 || !n) throw new Error(`cannot count frames in ${file}`);
  return n;
}
