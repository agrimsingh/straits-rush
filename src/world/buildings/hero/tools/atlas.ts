// Encodes a hero's per-site texture atlas and resolves how each surface uses it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { decodePng, encodePng, resize } from '../../../../../scripts/assets/image.mjs';
import type { Vec3 } from '../../core/types';
import type { HeroAtlas, HeroAtlasUse, HeroRect, HeroSurface } from '../api';
import { ATLAS_ALBEDO, ATLAS_AO, ATLAS_NORMAL, ATLAS_ORM } from '../format';

interface Img { width: number; height: number; data: Uint8Array }
export type AtlasSrc = string | Uint8Array;
export type AtlasInput = Omit<HeroAtlas, 'albedo' | 'normal' | 'orm' | 'ao'> & { albedo?: AtlasSrc; normal?: AtlasSrc; orm?: AtlasSrc; ao?: AtlasSrc };
export interface Encoded { data: Uint8Array; ext: string }
/** What the slot table needs to know. */
export interface AtlasInfo { maps: number; avg: Vec3 | null; regions: Record<string, HeroRect> }

/** Folders searched for relative input paths of the hero being baked. */
export const dataDirs: string[] = [];
export function findInput(p: string) {
  if (isAbsolute(p)) return p;
  for (const d of dataDirs) { const f = resolve(d, p); if (existsSync(f)) return f; }
  return resolve(p);
}

const has = (bin: string) => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; } catch { return false; } };
const run = (bin: string, args: string[]) => { try { execFileSync(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }); } catch (e: any) { throw new Error(`${bin} failed: ${String(e.stdout ?? '').slice(-800)}${String(e.stderr ?? e).slice(-800)}`); } };
function tmp<T>(fn: (d: string) => T): T { const d = mkdtempSync(join(tmpdir(), 'hero-atlas-')); try { return fn(d); } finally { rmSync(d, { recursive: true, force: true }); } }
const isKtx = (b: Buffer) => b.length > 12 && b[0] === 0xab && b.toString('latin1', 1, 4) === 'KTX';

function decode(b: Buffer): Img {
  if (b.readUInt32BE(0) === 0x89504e47) { const i = decodePng(b); if (i) return i; }
  return tmp((d) => {
    const a = join(d, 'in'), o = join(d, 'out.png'); writeFileSync(a, b);
    if (has('sips')) run('sips', ['-s', 'format', 'png', a, '--out', o]);
    else if (has('ffmpeg')) run('ffmpeg', ['-v', 'error', '-i', a, '-frames:v', '1', '-pix_fmt', 'rgba', o]);
    else if (has('magick')) run('magick', [a, `png32:${o}`]);
    else throw new Error('atlas: this image needs ffmpeg or ImageMagick; supply an 8-bit PNG');
    return decodePng(readFileSync(o));
  });
}

type Kind = 'color' | 'fine' | 'normal' | 'linear';
let warned = false;
function encode(img: Img, kind: Kind, max: number): Encoded {
  const s = Math.min(1, max / Math.max(img.width, img.height)), r4 = (n: number) => Math.max(4, Math.round((n * s) / 4) * 4);
  img = resize(img, r4(img.width), r4(img.height), kind === 'fine' ? 'color' : kind);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  const png = encodePng(img), basisu = process.env.BASISU || 'basisu', codec = has(basisu) ? 'basisu' : has('toktx') ? 'toktx' : 'webp';
  const cache = join(tmpdir(), 'hero-atlas-cache'), key = join(cache, `${createHash('sha1').update(png).update(kind + codec).digest('hex')}.${codec === 'webp' ? 'webp' : 'ktx2'}`);
  const ext = codec === 'webp' ? 'webp' : 'ktx2';
  if (codec === 'webp' && !warned) { warned = true; console.warn('[hero] basisu not found (brew install basis_universal); writing atlas as WebP'); }
  if (existsSync(key)) return { data: readFileSync(key), ext };
  mkdirSync(cache, { recursive: true });
  return tmp((d) => {
    const a = join(d, 'in.png'), o = join(d, `out.${ext}`); writeFileSync(a, png);
    const lin = kind === 'normal' || kind === 'linear';
    if (codec === 'basisu') run(basisu, ['-ktx2', '-mipmap', '-mip_clamp', '-no_alpha', ...(lin ? ['-linear', '-mip_linear'] : ['-srgb', '-mip_srgb']),
      ...(kind === 'normal' ? ['-normal_map', '-mip_renorm', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '2'] : kind === 'linear' ? ['-uastc', '-uastc_level', '1', '-uastc_rdo_l', '3'] : kind === 'fine' ? ['-uastc', '-uastc_level', '1', '-uastc_rdo_l', '1'] : ['-q', '220']), '-file', a, '-output_file', o]);
    else if (codec === 'toktx') run('toktx', ['--t2', '--genmipmap', '--assign_oetf', lin ? 'linear' : 'srgb', ...(kind !== 'color' ? ['--encode', 'uastc', '--zcmp', '18'] : ['--encode', 'etc1s', '--qlevel', '220']), o, a]);
    else if (has('cwebp')) run('cwebp', ['-quiet', '-q', '90', a, '-o', o]);
    else return { data: png, ext: 'png' };
    const data = readFileSync(o); writeFileSync(key, data); return { data, ext };
  });
}

const toLin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const LUT = Float32Array.from({ length: 256 }, (_, i) => toLin(i));

export function buildAtlas(a: AtlasInput) {
  const max = Math.min(4096, a.maxSize ?? 2048), out: { albedo?: Encoded; normal?: Encoded; orm?: Encoded } = {};
  let maps = 0, avg: Vec3 | null = null;
  const read = (s?: AtlasSrc) => (s === undefined ? null : typeof s === 'string' ? readFileSync(findInput(s)) : Buffer.from(s.buffer, s.byteOffset, s.byteLength));
  const one = (b: Buffer | null, kind: Kind, bit: number, lim: number) => {
    if (!b) return undefined; maps |= bit;
    if (isKtx(b)) return { data: b, ext: 'ktx2' };
    const img = decode(b);
    if (kind === 'color') {
      const t = [0, 0, 0]; let n = 0;
      for (let i = 0; i < img.data.length; i += 28) { for (let k = 0; k < 3; k++) t[k] += LUT[img.data[i + k]]; n++; }
      avg = t.map((v) => v / n) as Vec3;
    }
    return encode(img, kind === 'color' && a.fine ? 'fine' : kind, lim);
  };
  out.albedo = one(read(a.albedo), 'color', ATLAS_ALBEDO, max);
  out.normal = one(read(a.normal), 'normal', ATLAS_NORMAL, max);
  const orm = read(a.orm), ao = read(a.ao);
  if (orm && (isKtx(orm) || !ao)) out.orm = one(orm, 'linear', ATLAS_ORM | ATLAS_AO, max);
  else if (ao) {
    if (isKtx(ao)) throw new Error('atlas: pack KTX2 occlusion into the R channel of `orm`');
    const A = decode(ao); let img: Img;
    if (orm) { img = decode(orm); const R = resize(A, img.width, img.height, 'linear'); for (let i = 0; i < img.data.length; i += 4) img.data[i] = R.data[i]; maps |= ATLAS_ORM; }
    else { img = A; for (let i = 0; i < img.data.length; i += 4) { img.data[i + 1] = img.data[i + 2] = img.data[i]; } }
    maps |= ATLAS_AO; out.orm = encode(img, 'linear', max);
  }
  if (a.fallback) { const v = parseInt(a.fallback.slice(1), 16); avg = [LUT[(v >> 16) & 255], LUT[(v >> 8) & 255], LUT[v & 255]]; }
  if (!maps) throw new Error('atlas has no maps');
  return { files: out, info: { maps, avg: avg ?? (maps & ATLAS_ALBEDO ? [0.3, 0.3, 0.3] : null), regions: a.regions ?? {} } as AtlasInfo };
}

export interface AtlasUse { rect: HeroRect | null; mix: number; scan: number; normal: number; ao: number }
export function atlasUse(s: HeroSurface, info: AtlasInfo | null): AtlasUse | null {
  const v = s.atlas; if (!v || !info || s.mat === 'glass-clear') return null;
  const o: HeroAtlasUse = v === true ? {} : typeof v === 'string' || Array.isArray(v) ? { region: v } : v;
  const rect = typeof o.region === 'string' ? info.regions[o.region] : o.region ?? null;
  if (rect === undefined) throw new Error(`unknown atlas region '${o.region}'`);
  const col = !!(info.maps & ATLAS_ALBEDO);
  return { rect, mix: col ? o.mix ?? 1 : 0, scan: o.scan ?? (col ? 0 : 1), normal: o.normal ?? 1, ao: o.ao ?? 1 };
}
