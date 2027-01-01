/** Loads baked cabins, one per stock type. Resolves to null when the assets are absent or unusable. */
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO, type AssetIO } from '../../../../core/assets-io';
import { gpuHost } from '../../../../core/gpuHost';
import { readCabinGlb } from './glb';
import type { CabinMeta } from './material';
import { C951_SPEC, specParts, validSpec } from './spec';

export const cabinDir = (stock: string) => `transit/cabin-${stock}/`;
export const CABIN_PARTS = specParts(C951_SPEC);

export interface CabinAssets { meshes: Record<string, THREE.BufferGeometry>; meta: CabinMeta; light: THREE.Texture; probes: THREE.Texture; download: number; gpu: number; /** Share of `gpu` held by textures. */ tex: number }

/** `?cabin=0` keeps the procedural cars. */
export const cabinWanted = (search = typeof location === 'undefined' ? '' : location.search) => new URLSearchParams(search).get('cabin') !== '0';

/** How long the optional cabin may take to arrive before the procedural cars are kept for the session. */
export const CABIN_WAIT_MS = 10000;

/** Resolves to null if `p` has not settled after `ms`. */
export function within<T>(p: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((ok) => { timer = setTimeout(() => { console.warn('[transit] baked cabin timed out'); ok(null); }, ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

function ktxLoader() {
  if (gpuHost.renderer) return new KTX2Loader().detectSupport(gpuHost.renderer);
  const c = document.createElement('canvas'), gl = c.getContext('webgl2');
  if (!gl) throw new Error('no WebGL2');
  const L = new KTX2Loader().detectSupport({ extensions: { has: (n: string) => !!gl.getExtension(n), get: (n: string) => gl.getExtension(n) } } as unknown as THREE.WebGLRenderer);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return L;
}

async function decode(L: KTX2Loader, b: ArrayBuffer) {
  if (b.byteLength < 80 || new DataView(b).getUint32(0) !== 0xab4b5458) throw new Error('not KTX2');
  const t = await new Promise<THREE.CompressedTexture>((ok, no) => L.parse(b, ok, no));
  t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

/** Nothing waits on this while playing; the procedural cars show until it resolves. */
export function fetchCabin(io: Pick<AssetIO, 'tryRead'> = assetIO, waitMs = CABIN_WAIT_MS, stock = 'c951'): Promise<CabinAssets | null> {
  const read = readCabin(io, stock);
  return within(read, waitMs).then((a) => { if (!a) void read.then((late) => late && freeCabin(late)); return a; });
}

export function freeCabin(a: CabinAssets) {
  for (const g of Object.values(a.meshes)) g.dispose();
  a.light.dispose(); a.probes.dispose();
}

/** Whether the model belongs to `stock` and holds every module its layout uses. */
export function usable(meta: CabinMeta | undefined, meshes: Record<string, unknown>, stock: string) {
  if (meta?.version !== 1 || (meta.stock ?? 'c951') !== stock) return false;
  const spec = meta.spec ?? (stock === 'c951' ? C951_SPEC : undefined);
  return validSpec(spec) && specParts(spec).every((k) => meshes[k]);
}

async function readCabin(io: Pick<AssetIO, 'tryRead'>, stock: string): Promise<CabinAssets | null> {
  let L: KTX2Loader | null = null;
  const dir = cabinDir(stock);
  try {
    const glb = await io.tryRead(dir + 'cabin.glb');
    if (!glb) return null;
    const [a, b] = await Promise.all([io.tryRead(dir + 'light.ktx2'), io.tryRead(dir + 'probes.ktx2')]);
    if (!a || !b) return null;
    const download = glb.byteLength + a.byteLength + b.byteLength;
    const { meshes, extras, bytes } = await readCabinGlb<CabinMeta>(glb);
    if (!usable(extras, meshes, stock)) return null;
    L = ktxLoader();
    const [light, probes] = await Promise.all([decode(L, a), decode(L, b)]);
    const size = (t: THREE.CompressedTexture) => (t.mipmaps as { data: Uint8Array }[]).reduce((s, m) => s + m.data.byteLength, 0);
    const tex = size(light) + size(probes);
    return { meshes, meta: extras, light, probes, download, gpu: bytes + tex, tex };
  } catch (e) {
    console.warn('[transit] baked cabin unavailable', e);
    return null;
  } finally { L?.dispose(); }
}

/** Types whose assets failed; they keep the procedural cars for the session. */
const failed = new Set<string>();
export async function loadCabin(stock = 'c951') {
  if (typeof document === 'undefined' || !cabinWanted() || failed.has(stock)) return null;
  const a = await fetchCabin(assetIO, CABIN_WAIT_MS, stock);
  if (!a) failed.add(stock);
  return a;
}
