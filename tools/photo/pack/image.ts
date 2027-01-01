// Image files in and out of the packer, through whichever encoder the machine has.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { decodePng, encodePng } from '../../../scripts/assets/image.mjs';
import { hasAlpha, type Img } from '../../../src/world/lookdev/photo/pack/pixels';

const isPng = (b: Buffer) => b.length > 24 && b.readUInt32BE(0) === 0x89504e47;
const run = promisify(execFile);
const ok = (bin: string, args: string[], want?: RegExp) => { try { const o = execFileSync(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); return !want || want.test(o); } catch { return false; } };

let found: { cwebp: boolean; dwebp: boolean; ffmpeg: boolean; ffwebp: boolean; pil: boolean; magick: boolean } | null = null;
export function tools() {
  return (found ??= {
    cwebp: ok('cwebp', ['-version']), dwebp: ok('dwebp', ['-version']), ffmpeg: ok('ffmpeg', ['-version']),
    ffwebp: ok('ffmpeg', ['-hide_banner', '-encoders'], /libwebp/),
    pil: ok('python3', ['-c', 'from PIL import features; assert features.check("webp")']), magick: ok('magick', ['-version']),
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-pack-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
let seq = 0;
async function scratch<T>(f: (a: string, b: string) => Promise<T>, ea: string, eb: string): Promise<T> {
  const n = ++seq, a = path.join(tmp, `${n}a.${ea}`), b = path.join(tmp, `${n}b.${eb}`);
  try { return await f(a, b); } finally { fs.rmSync(a, { force: true }); fs.rmSync(b, { force: true }); }
}

const pam = (i: Img) => Buffer.concat([Buffer.from(`P7\nWIDTH ${i.w}\nHEIGHT ${i.h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), i.data]);
function unpam(b: Buffer): Img {
  const end = b.indexOf('ENDHDR\n') + 7, h = b.toString('latin1', 0, end), get = (k: string) => Number(new RegExp(`${k} (\\d+)`).exec(h)![1]);
  const w = get('WIDTH'), H = get('HEIGHT'), d = get('DEPTH'), src = b.subarray(end);
  if (d === 4) return { w, h: H, data: new Uint8Array(src) };
  const data = new Uint8Array(w * H * 4).fill(255);
  for (let i = 0; i < w * H; i++) for (let k = 0; k < 3; k++) data[i * 4 + k] = src[i * d + Math.min(k, d - 1)]!;
  return { w, h: H, data };
}
const fromPng = (b: Buffer): Img => { const i = decodePng(b); if (!i) throw new Error('unreadable PNG'); return { w: i.width, h: i.height, data: i.data }; };

/** True for 16-bit PNG, which the packer leaves untouched. */
export const deep = (b: Buffer) => isPng(b) && b[24] === 16;

export async function decode(b: Buffer): Promise<Img> {
  const t = tools();
  if (b.toString('latin1', 8, 12) === 'WEBP' && t.dwebp) return scratch(async (i, o) => { fs.writeFileSync(i, b); await run('dwebp', ['-quiet', '-pam', i, '-o', o]); return unpam(fs.readFileSync(o)); }, 'webp', 'pam');
  if (t.ffmpeg) return scratch(async (i, o) => { fs.writeFileSync(i, b); await run('ffmpeg', ['-v', 'error', '-y', '-i', i, '-frames:v', '1', '-pix_fmt', 'rgba', '-c:v', 'pam', '-f', 'image2', o]); return unpam(fs.readFileSync(o)); }, 'img', 'pam');
  if (isPng(b)) return fromPng(b);
  if (t.pil) return scratch(async (i, o) => { fs.writeFileSync(i, b); await run('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGBA").save(sys.argv[2],compress_level=1)', i, o]); return fromPng(fs.readFileSync(o)); }, 'img', 'png');
  if (t.magick) return scratch(async (i, o) => { fs.writeFileSync(i, b); await run('magick', [i, `png32:${o}`]); return fromPng(fs.readFileSync(o)); }, 'img', 'png');
  throw new Error('decoding images needs ffmpeg, dwebp, Pillow or ImageMagick');
}

export const canWebp = () => { const t = tools(); return t.cwebp || t.ffwebp || t.pil || t.magick; };

/** Encode as WebP, or PNG where no WebP encoder exists. `q` 0 is lossless. */
export async function encodeFile(img: Img, q: number): Promise<{ data: Buffer; ext: string }> {
  const t = tools(), alpha = hasAlpha(img.data);
  const done = (o: string) => ({ data: fs.readFileSync(o), ext: 'webp' });
  // Only cwebp and Pillow promise to keep colour under clear texels.
  if (!q && alpha && !t.cwebp && !t.pil) return { data: encodePng({ width: img.w, height: img.h, data: img.data }), ext: 'png' };
  if (t.cwebp) return scratch(async (i, o) => {
    fs.writeFileSync(i, pam(img));
    await run('cwebp', ['-quiet', '-exact', ...(q ? ['-q', String(q), '-sharp_yuv', '-m', '4', ...(alpha ? ['-alpha_q', '90'] : [])] : ['-lossless', '-z', '4']), i, '-o', o]);
    return done(o);
  }, 'pam', 'webp');
  if (t.ffwebp && (q || !alpha)) return scratch(async (i, o) => {
    fs.writeFileSync(i, img.data);
    await run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${img.w}x${img.h}`, '-i', i, '-c:v', 'libwebp', ...(q ? ['-quality', String(q)] : ['-lossless', '1']), ...(alpha ? [] : ['-pix_fmt', 'yuv420p']), o]);
    return done(o);
  }, 'raw', 'webp');
  if (t.pil) return scratch(async (i, o) => {
    fs.writeFileSync(i, img.data);
    await run('python3', ['-c', 'import sys;from PIL import Image;a=sys.argv;q=int(a[5]);im=Image.frombytes("RGBA",(int(a[3]),int(a[4])),open(a[1],"rb").read());im=im if a[6]=="1" else im.convert("RGB");im.save(a[2],"WEBP",quality=q or 80,lossless=not q,exact=True)', i, o, String(img.w), String(img.h), String(q), alpha ? '1' : '0']);
    return done(o);
  }, 'raw', 'webp');
  const png = encodePng({ width: img.w, height: img.h, data: img.data });
  if (t.magick) return scratch(async (i, o) => { fs.writeFileSync(i, png); await run('magick', [i, ...(q ? ['-quality', String(q)] : ['-define', 'webp:lossless=true']), o]); return done(o); }, 'png', 'webp');
  return { data: png, ext: 'png' };
}
