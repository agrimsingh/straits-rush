/**
 * Smaller copies of vegetation assets, written offline by tools/stream.ts under `runtime/stream/`.
 * The originals stay where they are; every copy is optional and a missing or stale one is ignored.
 * Safe in Node and workers.
 */
import { assetIO, hasCustomReader } from '../../../core/assets-io';

export const DERIVED = 'runtime/stream';
/** Gzip-compressed copy of a placement file. */
export const packedPath = (rel: string) => `${DERIVED}/${rel}`;

const on = (v: string | null) => v !== null && !['0', 'false', 'off', 'no'].includes(v);

/**
 * Whether this session reads derived copies. Captures and Node read the originals, so a freshly
 * baked file is never hidden behind an older copy. `?vegstream=1` or `0` overrides.
 */
export function useDerived(search: string | null = (globalThis as any).location?.search ?? null, custom = hasCustomReader()): boolean {
  const q = new URLSearchParams(search ?? '');
  if (q.has('vegstream')) return on(q.get('vegstream'));
  if (search === null || custom) return false;
  return !(on(q.get('manual') ?? q.get('capture')) || q.has('cam') || q.has('view'));
}

/** Size of an original according to the asset index, or 0 when unknown. */
export async function indexedSize(rel: string): Promise<number> {
  const idx = await assetIO.index().catch(() => null);
  return Number(idx?.files[`vegetation/${rel}`]) || 0;
}

export const isGzip = (b: ArrayBuffer) => { const u = new Uint8Array(b, 0, Math.min(2, b.byteLength)); return u[0] === 0x1f && u[1] === 0x8b; };

export function gunzip(b: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Bytes of `rel`, from its compressed copy when that is present and matches the indexed size. */
export async function readPacked(rel: string, derived = useDerived()): Promise<ArrayBuffer | null> {
  if (derived && typeof DecompressionStream !== 'undefined') {
    try {
      const [z, size] = await Promise.all([assetIO.read(`vegetation/${packedPath(rel)}`), indexedSize(rel)]);
      if (isGzip(z)) {
        // The gzip trailer holds the original length.
        const len = new DataView(z).getUint32(z.byteLength - 4, true);
        if (!size || size === len) return await gunzip(z);
        console.debug(`[vegetation] ${packedPath(rel)} is stale`);
      }
    } catch { /* read the original */ }
  }
  return Promise.resolve().then(() => assetIO.read(`vegetation/${rel}`)).catch(() => null);
}

export const DERIVED_INDEX = `${DERIVED}/index.json`;

export interface TrimmedKtx {
  /** Bytes of the original file and the manifest fingerprint it was cut from. */
  src: number; print: string;
  /** Sizes available as `<DERIVED>/ktx2/<id>.<map>.<size>.ktx2`. */
  sizes: number[];
}
export interface DerivedModel {
  /** Bytes of the original file. */
  src: number;
  /** Atlases its geometry uses. */
  atlases: string[];
  /**
   * Pieces by level: `pieces[k]` is the byte size of the file whose finest level is k, or 0 when
   * level k is only in the original. The last entry holds every coarser level.
   */
  pieces?: number[];
}
export interface DerivedIndex {
  version: 1;
  /** Keyed by the original KTX2 path. */
  ktx: Record<string, TrimmedKtx>;
  /** Keyed by the original model path. */
  models: Record<string, DerivedModel>;
  /** Species that code outside vegetation may plant at any time. */
  callers?: string[];
}

/** Piece of a model starting at level k. */
export const piecePath = (rel: string, k: number) => `${DERIVED}/${rel.replace(/\.bin$/, `.lod${k}.bin`)}`;

export const trimmedPath = (id: string, map: 'albedo' | 'surface', size: number) => `${DERIVED}/ktx2/${id}.${map}.${size}.ktx2`;

/** Size loaded before play for a map that ends at `size`; the rest follows later. */
export const bootSize = (map: 'albedo' | 'surface', size: number) => Math.min(size, map === 'albedo' ? 512 : 256);

/** Smallest stored copy that holds `size`, or 0 to read the original. */
export function pickTrim(e: TrimmedKtx | undefined, print: string, indexed: number, size: number): number {
  if (!e || e.print !== print || (indexed && indexed !== e.src)) return 0;
  let best = 0;
  for (const s of e.sizes) if (s >= size && (!best || s < best)) best = s;
  return best;
}

export async function readDerivedIndex(on = useDerived()): Promise<DerivedIndex | null> {
  if (!on) return null;
  const i = await assetIO.tryJson<DerivedIndex>(`vegetation/${DERIVED_INDEX}`);
  return i && i.version === 1 ? { ...i, ktx: i.ktx ?? {}, models: i.models ?? {} } : null;
}
