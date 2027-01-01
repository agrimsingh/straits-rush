import { isReleased, releaseAfterUpload } from '../../../core/releaseCopy';
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO } from '../../../core/assets-io';
import { env, QUALITY_TIERS, type QualityTier } from '../../lighting/shared/state';
import { layerDefs } from './catalog';
import { PBR_ASSETS, PBR_REGION, type PbrRegion } from './config';
import { ALBEDO_LAYERS, ALBEDO_SPLIT, SCAN_LAYERS } from './table';

const enc = (c: number) => Math.round(255 * Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const u8 = (c: number) => Math.round(255 * Math.max(0, Math.min(1, c)));

function placeholder(depth: number, srgb: boolean, fill: (i: number) => number[]): THREE.DataArrayTexture {
  const px = new Uint8Array(depth * 4);
  for (let i = 0; i < depth; i++) px.set(fill(i), i * 4);
  const t = new THREE.DataArrayTexture(px, 1, 1, depth);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const EVERYWHERE: [number, number, number, number] = [-1e6, -1e6, 1e6, 1e6];

/** Shared uniforms. Assign these same objects to any shader that includes `pbrGlsl`. */
export const pbrUniforms = {
  pbrAlbedo: { value: placeholder(ALBEDO_LAYERS, true, (i) => (i < SCAN_LAYERS ? [...layerDefs[i]!.albedo.map(enc), 255] : [0, 128, 128, 255])) as THREE.Texture },
  pbrData: { value: placeholder(SCAN_LAYERS + 1, false, (i) => (i < SCAN_LAYERS ? [128, 128, u8(layerDefs[i]!.rough), 128] : [128, 128, 128, 128])) as THREE.Texture },
  pbrBox: { value: new THREE.Vector4(...(PBR_REGION.box ?? EVERYWHERE)) },
  pbrState: { value: new THREE.Vector4(0, PBR_REGION.fade, Math.max(0, QUALITY_TIERS.indexOf(env.quality)), 1) },
};

export const pbrStats = { state: 'idle' as 'idle' | 'loading' | 'low' | 'high' | 'missing', gpuBytes: 0, downloadBytes: 0, preplayBytes: 0, size: 0 };

let region: PbrRegion = PBR_REGION;
export function setPbrRegion(r: PbrRegion) {
  region = r;
  pbrUniforms.pbrBox.value.set(...(r.box ?? EVERYWHERE));
  pbrUniforms.pbrState.value.y = r.fade;
}
export const getPbrRegion = () => region;
/** CPU twin of GLSL pbrCover, ignoring load state. */
export function pbrCoverAt(x: number, z: number): number {
  const b = region.box;
  if (!b) return 1;
  return Math.max(0, Math.min(1, Math.min(x - b[0], z - b[1], b[2] - x, b[3] - z) / Math.max(region.fade, 0.01)));
}

type Mip = { data: Uint8Array; width: number; height: number };
const ANISO: Record<QualityTier, number> = { low: 2, medium: 4, high: 8, ultra: 16 };
let renderer: THREE.WebGLRenderer | null = null;
let low: Promise<boolean> | null = null, high: Promise<void> | null = null;
let lowMips: Mip[] = [];
let enabled = 1;
const listeners = new Set<() => void>();

export function onPbrLoaded(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
/** 0 switches every consumer off without recompiling. */
export function setPbrEnabled(on: boolean | number) {
  enabled = Number(on);
  if (pbrStats.state === 'low' || pbrStats.state === 'high') pbrUniforms.pbrState.value.x = enabled;
}
export function setPbrQuality(t: QualityTier) { pbrUniforms.pbrState.value.z = QUALITY_TIERS.indexOf(t); }

async function read(name: string, layers: number): Promise<ArrayBuffer> {
  const b = await assetIO.read(PBR_ASSETS + name);
  const v = new DataView(b);
  if (b.byteLength < 80 || v.getUint32(0) !== 0xab4b5458 || v.getUint32(32, true) !== layers) throw new Error(`stale ${name}`);
  pbrStats.downloadBytes += b.byteLength;
  return b;
}

async function transcode(bufs: ArrayBuffer[]): Promise<THREE.CompressedArrayTexture[]> {
  const L = new KTX2Loader().detectSupport(renderer!);
  try {
    return await Promise.all(bufs.map((b) => new Promise<THREE.CompressedArrayTexture>((ok, no) => L.parse(b, (t) => ok(t as THREE.CompressedArrayTexture), no))));
  } finally { L.dispose(); }
}

function install(u: { value: THREE.Texture }, t: THREE.Texture, srgb: boolean) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.anisotropy = Math.min(ANISO[env.quality] ?? 4, renderer!.capabilities.getMaxAnisotropy());
  t.needsUpdate = true;
  u.value.dispose();
  u.value = t;
  const bytes = (x: THREE.Texture) => (x.mipmaps as Mip[]).reduce((s, m) => s + m.data.byteLength, 0);
  pbrStats.gpuBytes = bytes(pbrUniforms.pbrAlbedo.value) + bytes(pbrUniforms.pbrData.value);
}

/** Load the base resolution. Idempotent; resolves false when assets are missing. */
export function loadPbr(r?: THREE.WebGLRenderer): Promise<boolean> {
  if (r) renderer = r;
  if (low) return low;
  if (!renderer || typeof document === 'undefined') return Promise.resolve(false);
  pbrStats.state = 'loading';
  low = (async () => {
    try {
      const [a, d] = await transcode(await Promise.all([read('albedo-lo.ktx2', ALBEDO_LAYERS), read('data.ktx2', SCAN_LAYERS + 1)]));
      lowMips = a!.mipmaps as Mip[];
      install(pbrUniforms.pbrData, d!, false);
      install(pbrUniforms.pbrAlbedo, a!, true);
      releaseAfterUpload(d!, 'pbr library');
      // The base chain is needed again for the top level, unless that will never load.
      if (env.quality === 'low') releaseAfterUpload(a!, 'pbr library');
      pbrStats.state = 'low'; pbrStats.size = lowMips[0]!.width; pbrStats.preplayBytes = pbrStats.downloadBytes;
      pbrUniforms.pbrState.value.x = enabled;
      for (const fn of listeners) fn();
      return true;
    } catch (e) {
      pbrStats.state = 'missing';
      console.info('[pbr] scans unavailable, keeping host materials', e);
      return false;
    }
  })();
  return low;
}

/** Stream the top mip level and prepend it to the base chain. */
export function streamPbrHigh(): Promise<void> {
  if (high) return high;
  if (env.quality === 'low') return Promise.resolve();
  high = (async () => {
    if (!(await loadPbr())) return;
    try {
      const parts = await transcode(await Promise.all([read('albedo-hi-0.ktx2', ALBEDO_SPLIT), read('albedo-hi-1.ktx2', ALBEDO_LAYERS - ALBEDO_SPLIT)]));
      const base = pbrUniforms.pbrAlbedo.value as THREE.CompressedArrayTexture;
      const tops = parts.map((p) => (p.mipmaps as Mip[])[0]!);
      // The base chain is read again when its copy was let go.
      if (isReleased(lowMips[0]!.data)) lowMips = (await transcode([await read('albedo-lo.ktx2', ALBEDO_LAYERS)]))[0]!.mipmaps as Mip[];
      if (parts.some((p) => p.format !== base.format) || tops[0]!.width !== lowMips[0]!.width * 2) return;
      const data = new Uint8Array(tops.reduce((s, m) => s + m.data.byteLength, 0));
      let o = 0;
      for (const m of tops) { data.set(m.data, o); o += m.data.byteLength; }
      const { width, height } = tops[0]!;
      const t = new THREE.CompressedArrayTexture([{ data, width, height }, ...lowMips] as never, width, height, ALBEDO_LAYERS, base.format, base.type);
      install(pbrUniforms.pbrAlbedo, t, true);
      releaseAfterUpload(t, 'pbr library');
      pbrStats.state = 'high'; pbrStats.size = width;
    } catch (e) { console.info('[pbr] high mips unavailable', e); }
  })();
  return high;
}

/** Resolves when loading that blocks a frame is done. High mips block only in capture mode. */
export async function pbrSettled(): Promise<void> {
  if (!low) return;
  await low;
  if (env.capture) await streamPbrHigh();
}
