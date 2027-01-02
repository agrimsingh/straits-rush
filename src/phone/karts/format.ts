/**
 * Baked model container shared by the offline baker and the phone runtime.
 * Layout (gzip): 'PKM1', header length, JSON header, then 4-aligned streams.
 * Vertex streams are stored one byte lane at a time, delta coded, so they compress well.
 */
import type { KartAnchors } from '../../vehicles/core/types';

export const MAGIC = 0x314d4b50;
export const ASSET_DIR = 'phone/karts/';
export const ATLAS = `${ASSET_DIR}atlas.ktx2`;

/** Interleaved vertex: 28 bytes. */
export const STRIDE = 28;
/** Byte offsets inside a vertex. */
export const V = {
  /** int16 x3, scaled by `MeshHead.scale` about `MeshHead.origin`; w holds the code. */
  pos: 0,
  /** int8 x3 normal, w = occlusion 0..127. */
  nrm: 8,
  /** uint8 rgb (square root of linear), a = livery share. */
  col: 12,
  /** uint16 x2 atlas coordinates. */
  uv: 16,
  /** uint8 roughness, metalness, emission / 4, clearcoat. */
  srf: 20,
  /** uint8 bone 0, bone 1, weight of bone 1, spare. */
  skin: 24,
} as const;

/** Emission channels. */
export const CH = { none: 0, head: 1, tail: 2, always: 3, boost: 4, aux: 5, beacon: 6 } as const;
/** `code` = livery slot (0..3) + 4 * channel + 32 * flags. */
export const F_DECAL = 32, F_THIN = 64, F_ITEM = 128, F_HAZARD = 256, F_PLANKS = 512, F_OWN = 1024, F_TYRE = 2048;
export const code = (slot: number, ch: number, flags = 0) => slot + ch * 4 + flags;

/** Livery parts store half their multiplier; the fixed share is lit as if the paint were this grey. */
export const LIVERY_GAIN = 2, LIVERY_REF = 0.25;

/** Race number tiles in the atlas, one per racer in catalog order. */
export const ATLAS_SIZE = 2048, TILE = 128;
export const tile = (i: number): [number, number] => [1536 + (i % 4) * TILE, 1664 + Math.floor(i / 4) * TILE];

/** Centre of the 64 px white swatch untextured faces sample. */
export const WHITE: [number, number] = [2016, 1632];

/** Kart bones. */
export const KB = { chassis: 0, steer: 1, wheel: 2, hub: 6, wing: 10, strut: 12, fill: 14, foil: 15, count: 19 } as const;
/** Driver bones, after the kart's. */
export const DB = { base: 0, torso: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, tail0: 7, tail1: 8, count: 9 } as const;
export const BONES = KB.count + DB.count;

/** Baked driver poses. Each holds, per driver bone, a quaternion and a translation. */
export const POSES = ['rest', 'left', 'right', 'driftL', 'driftR', 'boost', 'air', 'hit', 'cheer', 'win', 'win2', 'lose', 'throw', 'throwBack', 'lookL', 'lookR'] as const;
export type PoseName = (typeof POSES)[number];

export interface MeshHead {
  verts: number; indices: number;
  /** Indices drawn when deployable parts (glider, foils) are stowed. */
  stowed: number;
  origin: [number, number, number]; scale: number;
  v: number; i: number;
  /** Optional second positions for morphing items. */
  morph?: number;
  /** The mesh has its own colour and surface maps (`<name>-col`, `<name>-srf`). */
  own?: boolean;
}
export type V3 = [number, number, number];
export interface KartMeta {
  kind: 'kart'; id: string; anchors: KartAnchors;
  wheels: V3[]; maxSteer: number; gain: number;
  top: V3; mount: V3;
}
export interface DriverMeta {
  kind: 'driver'; id: string;
  /** Pivot of each driver bone in the rest pose. */
  pivots: V3[];
  /** Offset of the pose table: POSES x DB.count x 7 floats. */
  poses: number;
  energy: number;
  kindOf: string;
}
/** `x` on item vertices is the flutter weight; `b0` is 1 for vertices that flutter along a tail. */
export interface ItemMeta { kind: 'item'; id: string; size: V3; drop: number; radius: number; half: number; morph: number }
/** Bones: hull, four spreader corners, four clamps, four hoist points. */
export interface SkipMeta { kind: 'skip'; id: string; rest: V3[]; rotors: V3[]; rotorR: number; beacon: V3; hullZ: number; swivelY: number }
export type Meta = KartMeta | DriverMeta | ItemMeta | SkipMeta;
export interface ModelHead { meta: Meta; lods: MeshHead[] }
export interface PackHead { models: ModelHead[] }

export interface Pack { head: PackHead; buf: ArrayBuffer; base: number }

export async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).arrayBuffer();
}

export function parsePack(buf: ArrayBuffer): Pack {
  const dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('not a baked kart pack');
  const n = dv.getUint32(4, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), buf, base: 8 + n };
}

/** Rebuild an interleaved vertex buffer from byte lanes. */
export function unlane(src: Uint8Array, n: number, stride: number, out = new Uint8Array(n * stride), at = 0): Uint8Array {
  for (let l = 0; l < stride; l++) {
    let acc = 0;
    for (let i = 0, o = l * n; i < n; i++) { acc = (acc + src[o + i]) & 255; out[at + i * stride + l] = acc; }
  }
  return out;
}
export function unlaneIndex(src: Uint8Array, n: number, out = new Uint16Array(n), at = 0, base = 0): Uint16Array {
  let acc = 0;
  for (let i = 0; i < n; i++) { acc = (acc + (src[i] | (src[n + i] << 8))) & 0xffff; out[at + i] = acc + base; }
  return out;
}
