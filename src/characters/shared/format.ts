/**
 * Interchange format for baked characters. Node-safe.
 *
 * A set lives in one folder under /__cursor/assets/characters/<set>/ with a `set.json` manifest.
 * Model space matches src/world/crowds/people/rig.ts: metres at 1.70 m stature, +Y up, facing -Z,
 * the figure's left at -X, feet on y = 0, arms hanging straight down, palms facing the body, thumbs forward.
 * Every mesh is exported in that bind pose, whatever pose it was authored in.
 */

export const FORMAT_VERSION = 1;

/** Surface class per vertex. The runtime picks shading from it. */
export const MAT = { skin: 0, cloth: 1, hair: 2, eye: 3, leather: 4, hard: 5, metal: 6, mouth: 7 } as const;

/** Tint slot per vertex. 0 keeps the baked colour. */
export const TINT = { none: 0, skin: 1, hair: 2, top: 3, bottom: 4, accent: 5, shoe: 6, bag: 7 } as const;
export type TintName = Exclude<keyof typeof TINT, 'none'>;

/**
 * Bones 0..21 are the canonical rig (19 body bones, then umbrella, hand bag, phone).
 * Bones from 22 are optional helpers derived at runtime. A runtime that lacks one falls back to HELPER_PARENT.
 *
 *  clavL/R      shoulder girdle: rises and swings a little with the upper arm.
 *  twistL/R     distal forearm: takes most of the hand's twist about the forearm axis.
 *  fingersL/R   the four fingers, curling toward the palm about the knuckle line.
 *  thumbL/R     thumb, closing toward the palm.
 *  jaw          lower jaw, opening about X.
 *  eyeL/R       eyeballs. The pivot is fitted from the eyeball geometry unless `pivots` gives it.
 *  lidL/R       upper lids, rotating down about the eye centre to blink.
 *  hair         hanging hair, lagging behind the head.
 *
 * Bones 19..21 are in their own frames, not bind space:
 *  19 umbrella: origin at the grip in the right hand, +Y up the shaft.
 *  20 bag: origin at the grip in the left hand, hanging toward -Y, long side along Z.
 *  21 phone: origin near the grip, +Z faces the holder's eyes, long axis +Y (centre about y = 0.05).
 * A cup is authored in bind space on handR, its axis along Z through (0.133, 0.77).
 * Utensils and tools are also in bind space on handR, following PROP_GRIPS in people/clips.ts.
 */
export const HELPER = {
  clavL: 22, clavR: 23, twistL: 24, twistR: 25, fingersL: 26, fingersR: 27, thumbL: 28, thumbR: 29,
  jaw: 30, eyeL: 31, eyeR: 32, lidL: 33, lidR: 34, hair: 35,
} as const;
export const HELPER_PARENT = [2, 2, 6, 9, 7, 10, 7, 10, 4, 4, 4, 4, 4, 4];
export type HelperName = keyof typeof HELPER;
/** Default helper pivots in bind space. */
export const HELPER_PIVOT: Record<HelperName, [number, number, number]> = {
  clavL: [-0.03, 1.4, -0.01], clavR: [0.03, 1.4, -0.01],
  twistL: [-0.178, 0.975, 0.012], twistR: [0.178, 0.975, 0.012],
  fingersL: [-0.178, 0.758, 0.012], fingersR: [0.178, 0.758, 0.012],
  thumbL: [-0.17, 0.825, -0.012], thumbR: [0.17, 0.825, -0.012],
  jaw: [0, 1.565, -0.005],
  eyeL: [-0.031, 1.588, -0.072], eyeR: [0.031, 1.588, -0.072],
  lidL: [-0.031, 1.588, -0.072], lidR: [0.031, 1.588, -0.072],
  hair: [0, 1.62, 0.07],
};

/** Landmarks in bind space that modular parts agree on. */
export const LANDMARKS = {
  crownY: 1.7, chinY: 1.475, eyeY: 1.588, eyeX: 0.031, eyeZ: -0.072, mouthY: 1.523,
  /** Neck seam for separate heads: an ellipse at this height. Heads overlap 3 cm below it. */
  neckY: 1.47, neckZ: 0.012, neckRX: 0.056, neckRZ: 0.058,
} as const;

export interface TextureSet {
  /** sRGB albedo. Alpha is coverage when `alphaTest` is set. */
  albedo: string;
  /** Tangent-space normal, OpenGL convention (+Y up in the image). */
  normal?: string;
  /** R occlusion, G roughness, B metalness, A tint mask (1 = fully tinted). */
  orm?: string;
  alphaTest?: number;
  /** Back faces are drawn too. Hair keeps its authored normal on both sides. */
  doubleSided?: boolean;
  /**
   * Direction hair strands run for anisotropic shading. 'v' along increasing v (down the image),
   * 'u' along u, 'down' falling from the crown. Default: 'v' on alpha-tested textures, 'down' otherwise.
   */
  strand?: 'v' | 'u' | 'down';
  /**
   * The albedo is photographic: it already holds natural tone variation and fine detail.
   * The runtime then adds no procedural mottling and keeps occlusion and sheen gentle.
   */
  photo?: boolean;
  /** Used by several characters, so it deserves a larger share of texture space. */
  shared?: boolean;
}

export type LodName = 'hero' | 'near' | 'mid' | 'far';

export interface PartLod {
  /** Mesh file relative to the set folder. */
  mesh: string;
  /** Key into CharacterSet.textures. */
  tex: string;
  tris: number;
}

export interface CharacterPart {
  id: string;
  slot: 'full' | 'body' | 'head' | 'hair' | 'top' | 'bottom' | 'shoes' | 'acc' | 'prop';
  /** Missing levels fall back to the next cheaper, then the next richer. */
  lods: Partial<Record<LodName, PartLod>>;
  /**
   * sRGB hex of the colour baked into each tint slot. The runtime multiplies by target / base,
   * so a part with no entry here is drawn as baked.
   */
  tintBase?: Partial<Record<TintName, string>>;
  /** Props only: shown when the animation holds this. */
  prop?: 'phone' | 'cup' | 'umbrella' | 'bag' | 'chopsticks' | 'spoon' | 'cleaver' | 'ladle' | 'cloth' | 'lapBag';
  /** Cloth cracks were bridged when shipping. */
  stitched?: boolean;
  /** Overrides for helper pivots, in bind space. */
  pivots?: Partial<Record<HelperName, [number, number, number]>>;
}

export interface CharacterDef {
  id: string;
  parts: string[];
  sex: 'f' | 'm';
  age: 'child' | 'adult' | 'senior';
  /** Approximate age in years. */
  years?: number;
  /** Same groups as the crowd wardrobe: cn, my, in, other, visit. */
  group: string;
  /** Wardrobe outfit names this character can stand in for (see people/looks.ts). '*' accepts any everyday outfit. */
  outfits: string[];
  /** -1 slim .. 0 average .. 1.5 heavy. */
  build?: number;
  /** Average sRGB colours, used to match distant figures. */
  colors?: Partial<Record<TintName, string>>;
  /** Tints applied by default, so several characters can share one texture in different colours. */
  tints?: Partial<Record<TintName, string>>;
  /** Whether the runtime may recolour tinted slots from the crowd wardrobe. */
  recolor?: boolean;
  /** 'scarf' or 'tudung' marks a head covering; 'avatar' and 'head-only' keep the character out of crowds. */
  tags?: string[];
  /** With `recolor`, only these slots follow the crowd Look. */
  recolorOnly?: TintName[];
  /** Garment coverage in crowd wardrobe units, measured when shipping. */
  cut?: { sleeve: number; legs: number; hair: number };
  /** Id of the set this character was combined from. */
  source?: string;
}

export interface CharacterSet {
  format: 'characters';
  version: number;
  id: string;
  textures: Record<string, TextureSet>;
  parts: CharacterPart[];
  characters: CharacterDef[];
  /** Load each character only when someone near the camera needs it. */
  stream?: boolean;
  sources?: { id: string; characters: string[] }[];
}

// ---- mesh file
// Header: 'CHM1', u32 vertexCount, u32 indexCount, u32 flags.
// Then, each block 4-byte aligned, little endian:
//   f32 position[3n], i8 normal[4n] (w unused), f32 uv[2n] (origin top-left of the image),
//   u8 joints[4n], u8 weights[4n] (sum 255), u8 info[4n] (mat, tint, sway 0..255, aux),
//   u32 index[m].
// The compressed shipping form 'CHC1' is read by decodeAnyMesh in ./codec.ts.

export interface CharMesh {
  count: number;
  position: Float32Array;
  normal: Int8Array;
  uv: Float32Array;
  joints: Uint8Array;
  weights: Uint8Array;
  /** mat, tint, sway (secondary motion weight; 255 moves about 4 cm), aux.
   * aux is optional (0 = unused): skin thinness for transmitted light, or a per-card random shift on hair. */
  info: Uint8Array;
  index: Uint32Array;
}

const MAGIC = 0x314d4843;

export function decodeMesh(buf: ArrayBuffer): CharMesh {
  const h = new Uint32Array(buf, 0, 4);
  if (h[0] !== MAGIC) throw new Error('not a character mesh');
  const n = h[1]!, m = h[2]!;
  let o = 16;
  const take = (bytes: number) => { const at = o; o += bytes; return at; };
  if (buf.byteLength < 16 + n * 36 + m * 4) throw new Error('truncated character mesh');
  return {
    count: n,
    position: new Float32Array(buf, take(n * 12), n * 3),
    normal: new Int8Array(buf, take(n * 4), n * 4),
    uv: new Float32Array(buf, take(n * 8), n * 2),
    joints: new Uint8Array(buf, take(n * 4), n * 4),
    weights: new Uint8Array(buf, take(n * 4), n * 4),
    info: new Uint8Array(buf, take(n * 4), n * 4),
    index: new Uint32Array(buf, take(m * 4), m),
  };
}

export function encodeMesh(d: CharMesh): ArrayBuffer {
  const n = d.count, m = d.index.length;
  const buf = new ArrayBuffer(16 + n * 36 + m * 4);
  new Uint32Array(buf, 0, 4).set([MAGIC, n, m, 0]);
  const out = new Uint8Array(buf);
  let o = 16;
  for (const a of [d.position, d.normal, d.uv, d.joints, d.weights, d.info, d.index]) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength;
  }
  return buf;
}

const ORDER: LodName[] = ['hero', 'near', 'mid', 'far'];
export function pickLod(p: CharacterPart, want: LodName): PartLod | undefined {
  const i = ORDER.indexOf(want);
  for (let k = i; k < ORDER.length; k++) if (p.lods[ORDER[k]!]) return p.lods[ORDER[k]!];
  for (let k = i - 1; k >= 0; k--) if (p.lods[ORDER[k]!]) return p.lods[ORDER[k]!];
  return undefined;
}
