import { sharedTexture } from '../../../perf/mem/buildings/shed';
// Loads the hero material library and interior images described by mats.json.
import { releaseAfterUpload } from '../../../core/releaseCopy';
import * as THREE from 'three';
import { KTX2Loader } from '../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../perf/mem/loaders/trim';
import { assetIO } from '../../../core/assets-io';
import { HERO_MATS, HERO_ROOMS } from './api';
import { HERO_DIR } from './format';
import { withKitRooms } from '../rooms/load';

interface TexRef { file: string; cols?: number }
interface MatDef { name: string; size: number; avg: [number, number, number]; rough: number; metal: number; detile?: number; normal?: number; grime?: number }
interface RoomDef { name: string; first: number; count: number; aspect?: number; depth?: number; avg: [number, number, number]; gain?: number }
export interface MatsManifest { version: number; textures: Record<'albedo' | 'normal' | 'orm' | 'rooms', TexRef>; materials: MatDef[]; rooms: RoomDef[]; roomBack?: number }

export interface HeroTextures {
  source: string;
  albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture; rooms: THREE.Texture;
  /** per HERO_MATS: [avg.rgb, size], [rough, metal, detile, layer], [normal, grime, 0, 0] */
  mats: Float32Array;
  /** per HERO_ROOMS: [first, count, aspect, depth], [avg.rgb, gain] */
  sets: Float32Array;
  roomBack: number; bytes: number;
  manifest?: Pick<MatsManifest, 'materials' | 'rooms' | 'roomBack'>;
  dispose(): void;
}

const FALLBACK: Record<string, [string, number, number]> = {
  concrete: ['#a39f97', 0.86, 0], 'concrete-board': ['#9d998f', 0.86, 0], granite: ['#8c8a87', 0.62, 0], 'granite-polished': ['#4a4746', 0.12, 0],
  limestone: ['#c2b8a4', 0.78, 0], marble: ['#d2cfc8', 0.16, 0], plaster: ['#cfcbc2', 0.88, 0], tile: ['#c9c6bd', 0.28, 0],
  aluminium: ['#b4b8bb', 0.4, 0.8], 'steel-brushed': ['#b9bab9', 0.3, 1], 'steel-dark': ['#3a3c3e', 0.45, 0.7], bronze: ['#8a6644', 0.34, 1],
  paint: ['#b8b8b4', 0.45, 0], louvre: ['#6d7072', 0.48, 0.5], perforated: ['#8d8f90', 0.45, 0.6], timber: ['#8a5f3e', 0.55, 0],
  roof: ['#8a8883', 0.92, 0], paving: ['#8f8b85', 0.75, 0], foliage: ['#3f5a2a', 0.6, 0], soil: ['#54402f', 0.95, 0],
  fabric: ['#8a857c', 0.95, 0], spandrel: ['#2e3438', 0.14, 0.3], emissive: ['#e6e2da', 0.5, 0], 'glass-clear': ['#c8d4d4', 0.05, 0],
  'clay-roof': ['#9c5e45', 0.74, 0], brick: ['#905f52', 0.87, 0], 'plaster-rough': ['#c0bbae', 0.9, 0], 'terracotta-floor': ['#93604a', 0.62, 0],
  'timber-painted': ['#bdb8ab', 0.5, 0], corrugated: ['#9a9c9b', 0.45, 0.6], panel: ['#c4c5c3', 0.35, 0],
};
/** Stand-ins for entries that older libraries lack. */
const STAND_IN: Record<string, string> = {
  'clay-roof': 'roof', brick: 'granite', 'plaster-rough': 'plaster', 'terracotta-floor': 'paving', 'timber-painted': 'timber',
  corrugated: 'aluminium', panel: 'paint', home: 'hotel', kopitiam: 'cafe',
};
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function arrayTex(data: Uint8Array, n: number, depth: number, srgb: boolean, repeat: boolean, aniso: number) {
  const t = new THREE.DataArrayTexture(data, n, n, depth);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export async function decodePixels(buf: ArrayBuffer | Uint8Array, type = 'image/png') {
  const bmp = await createImageBitmap(new Blob([buf as BlobPart], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const x = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  x.drawImage(bmp, 0, 0); const w = bmp.width, h = bmp.height; bmp.close();
  return { w, h, data: x.getImageData(0, 0, w, h).data };
}

async function loadArray(dir: string, ref: TexRef, layers: number, srgb: boolean, repeat: boolean, aniso: number, max: number, ktx: () => KTX2Loader): Promise<THREE.Texture> {
  const buf = await assetIO.read(dir + ref.file);
  if (ref.file.endsWith('.ktx2')) {
    const t = await new Promise<THREE.CompressedArrayTexture>((ok, no) => ktx().parse(pretrimKtx(buf, max, true), (x) => ok(x as THREE.CompressedArrayTexture), no));
    if (!t.isCompressedArrayTexture || t.image.depth < layers) throw new Error(`${ref.file}: expected an array of ${layers} layers`);
    let mips = t.mipmaps as { data: Uint8Array; width: number; height: number }[];
    while (mips.length > 1 && mips[0].width > max) mips = mips.slice(1);
    t.mipmaps = mips; t.image = { width: mips[0].width, height: mips[0].height, depth: t.image.depth };
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  }
  const ext = ref.file.split('.').pop()!, im = await decodePixels(buf, `image/${ext === 'jpg' ? 'jpeg' : ext}`);
  const cols = ref.cols ?? 1, n = Math.floor(im.w / cols);
  if (Math.floor(im.h / n) * cols < layers) throw new Error(`${ref.file}: sheet holds fewer than ${layers} layers`);
  const out = new Uint8Array(n * n * 4 * layers), src = new Uint8Array(im.data.buffer);
  for (let l = 0; l < layers; l++) {
    const ox = (l % cols) * n, oy = Math.floor(l / cols) * n;
    for (let y = 0; y < n; y++) { const s = ((oy + n - 1 - y) * im.w + ox) * 4; out.set(src.subarray(s, s + n * 4), (l * n + y) * n * 4); }
  }
  return arrayTex(out, n, layers, srgb, repeat, aniso);
}

export function tables(man: Pick<MatsManifest, 'materials' | 'rooms'>) {
  const mats = new Float32Array(HERO_MATS.length * 12), sets = new Float32Array(HERO_ROOMS.length * 8);
  const fb = Math.max(0, man.materials.findIndex((m) => m.name === 'concrete'));
  HERO_MATS.forEach((name, i) => {
    let l = man.materials.findIndex((m) => m.name === name); if (l < 0) l = man.materials.findIndex((m) => m.name === STAND_IN[name]); if (l < 0) l = fb; const m = man.materials[l];
    mats.set([...m.avg.map((v) => Math.max(0.005, v)), m.size, m.rough, m.metal, m.detile ?? 0, l, m.normal ?? 1, m.grime ?? 1, 0, 0], i * 12);
  });
  HERO_ROOMS.forEach((name, i) => {
    const r = man.rooms.find((q) => q.name === name) ?? man.rooms.find((q) => q.name === STAND_IN[name]) ?? man.rooms[0];
    sets.set([r.first, Math.max(1, r.count), r.aspect ?? 1.5, r.depth ?? 5, ...r.avg, r.gain ?? 1], i * 8);
  });
  return { mats, sets };
}

function placeholder(): HeroTextures {
  const n = 64, L = HERO_MATS.length, A = new Uint8Array(n * n * 4 * L), N = new Uint8Array(n * n * 4 * L), O = new Uint8Array(n * n * 4 * L);
  let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const materials: MatDef[] = HERO_MATS.map((name, l) => {
    const [hex, rough, metal] = FALLBACK[name] ?? ['#888888', 0.8, 0], v = parseInt(hex.slice(1), 16);
    const avg = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => toLin(c / 255)) as [number, number, number];
    for (let i = 0; i < n * n; i++) {
      const o = (l * n * n + i) * 4, k = 0.9 + rnd() * 0.2;
      for (let c = 0; c < 3; c++) A[o + c] = Math.min(255, toSrgb(avg[c] * k) * 255);
      A[o + 3] = 255; N.set([128, 128, 255, 255], o); O.set([255, rough * 255, 128, 255], o);
    }
    return { name, size: 2, avg, rough, metal, detile: 1 };
  });
  const R = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n - 0.5, v = (y + 0.5) / n - 0.5, e = Math.max(Math.abs(u), Math.abs(v));
    let k = e < 0.25 ? 0.35 : Math.abs(v) > Math.abs(u) ? (v > 0 ? (Math.abs(u) < 0.04 ? 1 : 0.4) : 0.12) : 0.25;
    if (e < 0.25 && v < -0.1) k = 0.15;
    R.set([toSrgb(k) * 255, toSrgb(k) * 255, toSrgb(k) * 255, 255], (y * n + x) * 4);
  }
  const rooms: RoomDef[] = [{ name: 'office', first: 0, count: 1, avg: [0.3, 0.3, 0.3] }];
  return finish('placeholder', [arrayTex(A, n, L, true, true, 1), arrayTex(N, n, L, false, true, 1), arrayTex(O, n, L, false, true, 1), arrayTex(R, n, 1, true, false, 1)], { materials, rooms });
}

function finish(source: string, t: THREE.Texture[], man: Pick<MatsManifest, 'materials' | 'rooms' | 'roomBack'>): HeroTextures {
  const size = (x: THREE.Texture) => { const i = x.image as { width: number; height: number; depth: number }; return x.mipmaps?.length && (x as THREE.CompressedTexture).isCompressedTexture ? (x.mipmaps as { data: Uint8Array }[]).reduce((s, m) => s + m.data.byteLength, 0) : i.width * i.height * i.depth * 5.33; };
  return { source, manifest: man, bytes: t.reduce((s, x) => s + size(x), 0), albedo: t[0], normal: t[1], orm: t[2], rooms: t[3], ...tables(man), roomBack: man.roomBack ?? 0.5, dispose: () => t.forEach((x) => x.dispose()) };
}

/** One GPU copy per resolution tier, shared with the procedural buildings and freed with its last user. */
const shared = new Map<string, { p: Promise<HeroTextures>; refs: number }>();
export async function loadHeroTextures(renderer: THREE.WebGLRenderer | null, level: number): Promise<HeroTextures> {
  const key = String(Math.min(3, Math.max(0, level)));
  let e = shared.get(key);
  if (!e) { e = { p: loadLibrary(renderer, level), refs: 0 }; shared.set(key, e); }
  const E = e; E.refs++;
  let t: HeroTextures;
  try { t = await E.p; } catch (err) { shared.delete(key); throw err; }
  let held = true;
  return { ...t, dispose() { if (!held) return; held = false; if (--E.refs === 0) { shared.delete(key); t.dispose(); } } };
}

/** Library folders under HERO_DIR in order of preference. High and ultra take the `mats-high` variant when it exists. */
export const libraryDirs = (level: number) => (level >= 2 ? ['mats-high/', 'mats/', 'mats-interim/'] : ['mats/', 'mats-interim/']);

async function loadLibrary(renderer: THREE.WebGLRenderer | null, level: number): Promise<HeroTextures> {
  for (const d of libraryDirs(level)) {
    const dir = HERO_DIR + d, man = await assetIO.tryJson<MatsManifest>(dir + 'mats.json');
    if (!man?.materials?.length || !man.rooms?.length) continue;
    let k: KTX2Loader | null = null;
    const ktx = () => {
      if (!k) { k = new KTX2Loader(); if (renderer) k.detectSupport(renderer); else (k as any).workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false }; }
      return k;
    };
    try {
      const aniso = Math.min(level >= 3 ? 16 : level >= 2 ? 8 : 4, renderer?.capabilities.getMaxAnisotropy() ?? 4), max = level >= 1 ? 2048 : 512;
      const L = man.materials.length, RL = Math.max(...man.rooms.map((r) => r.first + r.count)), T = man.textures;
      const t = await Promise.all([loadArray(dir, T.albedo, L, true, true, aniso, max, ktx), loadArray(dir, T.normal, L, false, true, aniso, max, ktx),
        loadArray(dir, T.orm, L, false, true, aniso, max, ktx)]);
      const ra = level >= 2 ? aniso : 2, kr = await withKitRooms(level, () => loadArray(dir, T.rooms, RL, true, false, ra, max, ktx), man.rooms, (rd, file, n) => loadArray(rd, { file }, n, true, false, 4, level >= 2 ? 1024 : 512, ktx));
      const lib = finish(d.slice(0, -1), [...t, kr.tex], { ...man, rooms: kr.sets });
      for (const x of [...t, kr.tex]) releaseAfterUpload(x, 'building library');
      return lib;
    } catch (e) { console.warn(`[hero] material library ${dir} unusable`, e); }
    finally { (k as KTX2Loader | null)?.dispose(); }
  }
  return placeholder();
}

/** Tileable noise: r, b fbm; g vertical streaks; a fine. */
export function noiseTexture(n = 256) { return sharedTexture(`noise${n}`, () => makeNoise(n)); }

function makeNoise(n: number) {
  let s = 9; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const layer = (px: number, py: number) => {
    const g = Float32Array.from({ length: px * py }, rnd), o = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * px, fy = (y / n) * py, ix = Math.floor(fx), iy = Math.floor(fy); let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (a: number, b: number) => g[(b % py) * px + (a % px)];
      o[y * n + x] = (G(ix, iy) * (1 - u) + G(ix + 1, iy) * u) * (1 - v) + (G(ix, iy + 1) * (1 - u) + G(ix + 1, iy + 1) * u) * v;
    }
    return o;
  };
  const fbm = (px: number, py: number) => {
    const o = new Float32Array(n * n); let a = 1;
    for (let k = 0; k < 4; k++, a *= 0.5) { const l = layer(px << k, py << k); for (let i = 0; i < o.length; i++) o[i] += l[i] * a; }
    let lo = Infinity, hi = -Infinity; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return o.map((v) => (v - lo) / (hi - lo));
  };
  const ch = [fbm(4, 4), fbm(24, 2), fbm(6, 6), fbm(16, 16)], d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = ch[c][i] * 255;
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
