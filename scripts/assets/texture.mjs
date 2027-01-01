#!/usr/bin/env node
// Convert textures: node scripts/assets/texture.mjs <in|dir> [out] [--to=webp|ktx2|png|jpg] [--max=1024]
//   [--kind=color|linear|normal] [--q=85] [--codec=auto|etc1s|uastc|bc|rgba] [--flip] [--lossless]
// PNG and BC/RGBA KTX2 need nothing extra. WebP/JPEG and non-PNG input use cwebp, ffmpeg, magick or sips;
// Basis KTX2 uses basisu, ktx or toktx when installed.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { decodePng, encodeKtx2, encodePng, flipY, isPng, resize } from './image.mjs';
import { fmt, isMain, parseArgs, walkFiles, which } from './util.mjs';

const run = (bin, args) => execFileSync(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
function tmp(fn) { const d = mkdtempSync(join(tmpdir(), 'sr-tex-')); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } }

export const guessKind = (name) => (/nor(mal)?([_.-]|$)|_nrm|_n\./i.test(name) ? 'normal' : /(rough|metal|arm|orm|mask|_ao|occlusion|height|disp)/i.test(name) ? 'linear' : 'color');

export function decodeImage(buf) {
  if (isPng(buf)) { const i = decodePng(buf); if (i) return i; }
  return tmp((d) => {
    const a = join(d, 'in'), b = join(d, 'out.png');
    writeFileSync(a, buf);
    if (which('ffmpeg')) run('ffmpeg', ['-v', 'error', '-i', a, '-frames:v', '1', '-pix_fmt', 'rgba', b]);
    else if (which('magick')) run('magick', [a, `png32:${b}`]);
    else if (which('sips')) run('sips', ['-s', 'format', 'png', a, '--out', b]);
    else throw new Error('decoding non-PNG images needs ffmpeg, ImageMagick or sips');
    return decodePng(readFileSync(b));
  });
}

/** Bake compressed KTX2 with an installed Basis encoder, or null. */
function basis(img, { kind, codec, q }) {
  const uastc = codec === 'uastc' || (codec === 'auto' && kind !== 'color');
  return tmp((d) => {
    const a = join(d, 'in.png'), b = join(d, 'out.ktx2');
    const lin = kind !== 'color';
    let cmd;
    if (which('basisu')) cmd = ['basisu', ['-ktx2', '-mipmap', '-quiet', '-file', a, '-output_file', b, ...(kind === 'normal' ? ['-normal_map', '-mip_linear'] : lin ? ['-linear', '-mip_linear'] : ['-mip_srgb']), ...(uastc ? ['-uastc', '-uastc_rdo_l', '1.0'] : ['-q', String(Math.round(q * 2.55))])]];
    else if (which('toktx')) cmd = ['toktx', ['--t2', '--genmipmap', '--assign_oetf', lin ? 'linear' : 'srgb', ...(uastc ? ['--encode', 'uastc', '--zcmp', '18'] : ['--encode', 'etc1s', '--qlevel', String(Math.round(q * 2.55))]), b, a]];
    else return null;
    writeFileSync(a, encodePng(img));
    run(...cmd);
    const out = readFileSync(b);
    return out.readUInt32LE(12) === 0 ? out : null; // only LDR Basis is universally loadable
  });
}

export function encodeImage(img, to, { kind = 'color', q = 85, codec = 'auto', lossless = false } = {}) {
  if (to === 'png') return encodePng(img);
  if (to === 'ktx2') {
    const pot = (n) => 2 ** Math.max(2, Math.min(12, Math.round(Math.log2(n))));
    const sq = resize(img, pot(img.width), pot(img.height), kind);
    if (codec === 'bc' || codec === 'rgba') return encodeKtx2(sq, { kind, format: codec });
    const b = basis(sq, { kind, codec, q });
    if (b) return b;
    if (codec !== 'auto') throw new Error(`--codec=${codec} needs basisu or toktx on PATH`);
    return encodeKtx2(sq, { kind, format: 'bc' });
  }
  return tmp((d) => {
    const a = join(d, 'in.png'), b = join(d, `out.${to}`), Q = String(q);
    writeFileSync(a, encodePng(img));
    if (to === 'webp' && which('cwebp')) run('cwebp', ['-quiet', ...(lossless ? ['-lossless', '-exact'] : ['-q', Q, '-exact', '-sharp_yuv']), a, '-o', b]);
    else if (which('magick')) run('magick', [a, '-quality', lossless ? '100' : Q, b]);
    else if (which('ffmpeg')) run('ffmpeg', ['-v', 'error', '-i', a, ...(to === 'webp' ? ['-c:v', 'libwebp', '-quality', Q, '-lossless', lossless ? '1' : '0'] : ['-q:v', String(Math.max(2, Math.round((100 - q) / 4)))]), b]);
    else if (to === 'jpg' && which('sips')) run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', Q, a, '--out', b]);
    else throw new Error(`encoding ${to} needs ${to === 'webp' ? 'cwebp, ' : ''}ImageMagick or ffmpeg`);
    return readFileSync(b);
  });
}

export function convertTexture(buf, to, o = {}) {
  let img = decodeImage(buf);
  const kind = o.kind ?? 'color';
  if (o.max && Math.max(img.width, img.height) > o.max) {
    const s = o.max / Math.max(img.width, img.height);
    img = resize(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)), kind);
  }
  if (o.flip) img = flipY(img);
  return encodeImage(img, to === 'jpeg' ? 'jpg' : to, { ...o, kind });
}

if (isMain(import.meta.url)) {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [inp, out] = pos;
  if (!inp) { console.error('usage: texture.mjs <in|dir> [out] [--to=webp|ktx2|png|jpg] [--max=1024] [--kind=color|linear|normal] [--q=85] [--codec=auto|etc1s|uastc|bc|rgba] [--flip] [--lossless]'); process.exit(2); }
  const dir = statSync(inp).isDirectory();
  const to = opt.to ?? (!dir && out ? extname(out).slice(1) : 'webp');
  const jobs = dir ? walkFiles(inp).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).map((f) => [join(inp, f), join(out ?? inp, f.replace(/\.\w+$/, `.${to}`))])
    : [[inp, out ?? inp.replace(/\.\w+$/, `.${to}`)]];
  try {
    for (const [a, b] of jobs) {
      if (a === b && !opt.force) throw new Error(`${b} would overwrite its input; pass an output path`);
      const src = readFileSync(a);
      const res = convertTexture(src, to, { max: Number(opt.max) || 0, kind: opt.kind ?? guessKind(a), q: Number(opt.q) || 85, codec: opt.codec ?? 'auto', flip: !!opt.flip, lossless: !!opt.lossless });
      mkdirSync(dirname(b), { recursive: true });
      writeFileSync(b, res);
      console.log(`${a} ${fmt(src.length)} -> ${b} ${fmt(res.length)}`);
    }
  } catch (e) { console.error(e.stderr?.toString() || e.message); process.exit(1); }
}
