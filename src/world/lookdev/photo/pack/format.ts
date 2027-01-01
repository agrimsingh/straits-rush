// What `tools/photo/pack` writes into a stretch pack, and the arithmetic both sides share. Pure.
import type { LayerId, Stretch, V3 } from '../core/api';

export const PACK_DIR = 'lookdev/photo/';
export const packPath = (stretch: string) => `${PACK_DIR}${stretch}.pack.bin`;
/** Lists every packed stretch, so a whole lap of stretches is found without probing. */

export type TexKind = 'color' | 'data' | 'normal';
export type Codec = 'bc1' | 'bc3' | 'rgba';

export interface Level {
  /** Entry inside the pack. */
  file: string;
  w: number; h: number;
  /** Stored bytes. */
  bytes: number;
}

export interface PackedTex {
  layer: LayerId;
  kind: TexKind;
  alpha: boolean;
  /** Signature of the full-size file, to recognise it when only its bytes arrive. */
  sig: string;
  /** Finest first. Each level halves the one before. */
  levels: Level[];
  /** World spheres [x, y, z, r] covering everything that shows this texture. */
  spots: number[];
  /** Texels per metre at the finest level. */
  density: number;
  /** Keep uncompressed, for data that block compression would damage. */
  raw?: boolean;
  /** Tiling grain: one full-size level, uncompressed, repeating, with a full mip chain. */
  detail?: boolean;
}

export interface PackIndex {
  v: 1;
  stretch: Stretch;
  /** Candidate chosen per layer. */
  use: Partial<Record<LayerId, string>>;
  candidates: { layer: LayerId; name: string }[];
  /** Entries left to the core's own loader. */
  kept?: string[];
  /** Keyed by the full-size entry. */
  textures: Record<string, PackedTex>;
}


/** GPU bytes of a full mip chain. */
export function gpuBytes(w: number, h: number, codec: Codec): number {
  let n = 0;
  for (;;) {
    n += codec === 'rgba' ? w * h * 4 : Math.ceil(w / 4) * Math.ceil(h / 4) * (codec === 'bc1' ? 8 : 16);
    if (w === 1 && h === 1) return n;
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
}

export const codecOf = (t: Pick<PackedTex, 'alpha' | 'raw' | 'detail'>, bc: boolean): Codec => (!bc || t.raw || t.detail ? 'rgba' : t.alpha ? 'bc3' : 'bc1');

/** Guess for unpacked files, whose purpose the loader is not told. */
export const looksLikeDetail = (file: string, o: { repeat?: boolean; detail?: boolean }) => o.detail ?? (!!o.repeat || /detail|grain/i.test(file.split('/').pop() ?? ''));

/** Cheap content signature: length and a hash of samples spread over the file. */
export function signature(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), n = b.length, step = Math.max(1, Math.floor(n / 4096));
  let h = 0x811c9dc5;
  for (let i = 0; i < n; i += step) h = Math.imul(h ^ b[i]!, 0x01000193);
  for (let i = Math.max(0, n - 64); i < n; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${n}-${(h >>> 0).toString(36)}`;
}

/** Distance from a point to the nearest sphere. */
export function spotDistance(spots: ArrayLike<number>, x: number, y: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < spots.length; i += 4) {
    const d = Math.hypot(spots[i]! - x, spots[i + 1]! - y, spots[i + 2]! - z) - spots[i + 3]!;
    if (d < best) best = d;
  }
  return Math.max(0, best);
}

/** Cover points with at most `max` spheres. */
export function coverSpots(pts: V3[], pad: number, max = 16): number[] {
  if (!pts.length) return [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]!); hi[k] = Math.max(hi[k]!, p[k]!); }
  let cell = Math.max(8, Math.max(hi[0]! - lo[0]!, hi[2]! - lo[2]!) / max);
  for (;;) {
    const bins = new Map<string, V3[]>();
    for (const p of pts) { const k = `${Math.floor(p[0] / cell)},${Math.floor(p[2] / cell)}`; let b = bins.get(k); if (!b) bins.set(k, (b = [])); b.push(p); }
    if (bins.size > max) { cell *= 1.4; continue; }
    const out: number[] = [];
    for (const b of bins.values()) {
      const c = [0, 1, 2].map((k) => b.reduce((s, p) => s + p[k]!, 0) / b.length);
      const r = Math.max(...b.map((p) => Math.hypot(p[0] - c[0]!, p[1] - c[1]!, p[2] - c[2]!))) + pad;
      out.push(...[...c, r].map((v) => Math.round(v * 10) / 10));
    }
    return out;
  }
}
