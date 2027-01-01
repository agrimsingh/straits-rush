import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { AmbienceMap } from '../../../src/audio/ambience/types';
import type { SoundBank } from '../../../src/audio/bank';
import { toPcm, withLead, type Pcm } from '../../../src/audio/mix/dsp';

export const SR = 48000;
const FF = process.env.FFMPEG_PATH || 'ffmpeg';

export function ff(args: string[], input?: Buffer): Buffer {
  const r = spawnSync(FF, ['-hide_banner', '-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 30 });
  if (r.error) throw new Error(`cannot run ffmpeg: ${r.error.message}`);
  if (r.status) throw new Error(r.stderr.toString());
  return r.stdout;
}

export interface Pack { banks: SoundBank[]; roots: string[]; map?: AmbienceMap }

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

/**
 * A pack is a bank .json file or a directory holding bank.json (or *.json) plus assets/.
 * A directory whose children are packs loads all of them.
 */
export function readPack(p: string): Pack {
  p = resolve(p);
  if (!existsSync(p)) throw new Error(`pack not found: ${p}`);
  if (statSync(p).isFile()) { const d = dirname(p); return { banks: [json(p)], roots: [join(d, 'assets'), d].filter(existsSync) }; }
  const own = readdirSync(p).filter((f) => f.endsWith('.json') && !f.startsWith('map') && !f.startsWith('ambience-map') && f !== 'metrics.json' && f !== 'sources.json').sort();
  const banks = own.map((f) => json(join(p, f))).filter((b) => b && (b.cues || b.engines || b.music || b.stingers));
  if (banks.length) {
    const mp = ['map.json', 'ambience.json', 'ambience-map.json'].map((f) => join(p, f)).find((f) => existsSync(f) && json(f).emitters);
    // Tolerate assets laid out either as assets/veh/x.mp3 or assets/x.mp3.
    const roots = [join(p, 'assets'), p].filter(existsSync);
    const sub = JSON.stringify(banks).match(/"file":"([^/"]+)\//)?.[1];
    if (sub && existsSync(join(p, 'assets')) && !existsSync(join(p, 'assets', sub))) roots.push(`${join(p, 'assets')}#${sub}/`);
    return { banks, roots, map: mp ? json(mp) : undefined };
  }
  const out: Pack = { banks: [], roots: [] };
  for (const d of readdirSync(p).sort()) {
    if (!statSync(join(p, d)).isDirectory() || d === 'assets') continue;
    const c = readPack(join(p, d));
    out.banks.push(...c.banks); out.roots.push(...c.roots); out.map ??= c.map;
  }
  if (existsSync(join(p, 'assets'))) out.roots.push(join(p, 'assets'));
  return out;
}

export function findAsset(roots: string[], file: string): string | null {
  for (const r of roots) {
    const [root, pre] = r.split('#');
    if (pre && !file.startsWith(pre)) continue;
    const f = join(root, pre ? file.slice(pre.length) : file);
    if (existsSync(f)) return f;
  }
  return null;
}

/** Decode through ffmpeg at 48 kHz, caching int16 in out/.cache. */
export function decodeFile(path: string): Pcm {
  const st = statSync(path);
  const key = createHash('sha1').update(`${resolve(path)}:${st.size}:${st.mtimeMs}`).digest('hex').slice(0, 16);
  const dir = resolve('out/audio/.cache');
  let raw: Buffer;
  const hit = [1, 2].map((c) => join(dir, `${key}.${c}`)).find(existsSync);
  let ch: number;
  if (hit) { raw = readFileSync(hit); ch = Number(hit.slice(-1)); }
  else {
    const probe = spawnSync(FF, ['-hide_banner', '-i', path]).stderr?.toString() ?? '';
    ch = /Audio:.*(mono|1 channels)/.test(probe) ? 1 : 2;
    const f32 = ff(['-i', path, '-map', '0:a:0', '-f', 'f32le', '-ar', String(SR), '-ac', String(ch), '-']);
    const x = new Float32Array(f32.buffer.slice(f32.byteOffset, f32.byteOffset + f32.byteLength));
    const n = x.length / ch;
    const pcm = toPcm(Array.from({ length: ch }, (_, c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = x[i * ch + c]; return a; }), SR);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${key}.${ch}`), Buffer.concat(pcm.ch.map((c) => Buffer.from(c.buffer, 0, n * 2))));
    return pcm;
  }
  const n = raw.length / 2 / ch;
  return withLead(SR, n, Array.from({ length: ch }, (_, c) => {
    const a = new Int16Array(n + 2);
    new Uint8Array(a.buffer).set(raw.subarray(c * n * 2, (c + 1) * n * 2));
    return a;
  }));
}

export function writeAudio(path: string, L: Float32Array, R: Float32Array, kbps = 192) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const n = L.length, x = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { x[2 * i] = L[i]; x[2 * i + 1] = R[i]; }
  const codec = /\.mp3$/i.test(path) ? ['-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-id3v2_version', '0', '-map_metadata', '-1']
    : /\.(wav)$/i.test(path) ? ['-c:a', 'pcm_s16le'] : /\.(m4a|aac)$/i.test(path) ? ['-c:a', 'aac', '-b:a', `${kbps}k`] : /\.(ogg)$/i.test(path) ? ['-c:a', 'libvorbis', '-q:a', '5'] : [];
  ff(['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', 'pipe:0', ...codec, path], Buffer.from(x.buffer));
}

export const stemPath = (out: string, name: string) => join(dirname(out), basename(out).replace(/(\.[^.]+)?$/, `.${name}$1`));
