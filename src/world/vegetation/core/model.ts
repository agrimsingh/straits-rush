import type { SpeciesId } from './catalog';

/**
 * Plant model contract shared by generators (core-safe, no three.js) and the renderer.
 *
 * Local frame: metres, +Y up, origin on the ground at the trunk centre.
 * Segments (hedges, beds) are centred on X and run along local X; their front faces -Z.
 * Drapes: origin is on the lip they hang from; they hang toward -Y and outward toward -Z.
 * Climbers: origin at the base centre; the wall is the plane z = 0 and foliage grows toward -Z.
 * Trunks extend ~0.3 m below y = 0 so slopes never expose a gap.
 */

/** Interleaved-by-attribute geometry. All counts in vertices. */
export interface PlantGeometry {
  vertexCount: number;
  /** xyz */
  position: Float32Array;
  /** xyz, unit length. Crown-bent "transfer" normals for foliage. The renderer never flips them on back faces. */
  normal: Float32Array;
  /** uv, origin bottom-left, v up (three.js convention). */
  uv: Float32Array;
  /** rgba8. rgb = linear tint where 128 ≈ 1.0 (decode: v / 255 * 2). a = sky visibility / large-scale AO. */
  tint: Uint8Array;
  /**
   * rgba8 normalized.
   * x = whole-plant bend weight (0 root … 1 tip). Displacement = x² * model.sway metres in a ~5 m/s wind.
   * y = branch phase 0..1.
   * z = per-leaf flutter weight 0..1 (0 at the twig attachment).
   * w = secondary branch oscillation weight 0..1, scaled by model.branchSway metres.
   */
  wind: Uint8Array;
  /** Triangle list, counter-clockwise. */
  index: Uint16Array | Uint32Array;
}

export interface PlantPart {
  /** Atlas id, e.g. "canopy/leaves". Files live at /__cursor/assets/vegetation/atlas/<id>.* */
  atlas: string;
  geometry: PlantGeometry;
}

export interface PlantLod {
  parts: PlantPart[];
}

export interface PlantModel {
  species: SpeciesId;
  variant: number;
  /** Measured bounds of LOD0. */
  height: number;
  crown: number;
  min: [number, number, number];
  max: [number, number, number];
  /** Metres of tip displacement at wind.x = 1 in a ~5 m/s breeze. */
  sway: number;
  /** Metres of secondary oscillation at wind.w = 1. */
  branchSway: number;
  /** Height below which there is no significant foliage. */
  clearHeight: number;
  /** Three levels, finest first (hero models may carry a fourth, cast to this type). Bounds and mean colour should match across levels. */
  lods: [PlantLod, PlantLod, PlantLod];
}

export interface SpeciesDef {
  id: SpeciesId;
  variantCount: number;
  /** Every atlas any variant uses. */
  atlases: string[];
  /** Deterministic and pure; may run in a worker. Aim < 30 ms per call. `atlas` resolves manifests listed above. */
  build(variant: number, atlas: AtlasLookup): PlantModel;
  /**
   * Alternatively supply pre-baked geometry at /__cursor/assets/vegetation/models/<species>-<variant>.bin
   * (see ./pack.ts). When true the renderer loads that file and `build` is not called at runtime.
   */
  baked?: boolean;
  /**
   * Rebuilt, higher-fidelity version of a catalog species. It replaces any other definition of the same id
   * everywhere in the city and takes the hero LOD and shading path. Use atlases under `hero-*`.
   */
  hero?: boolean;
  /** Lowest quality level (0 low … 3 ultra) that uses this definition. The highest eligible level wins. */
  minLevel?: number;
  /** Folder under `models/` for this definition's baked files, so several versions of one id can coexist. */
  modelDir?: string;
  /** Takes precedence over every other definition of the same id, except inside reserved stretches. */
  override?: boolean;
}

export type AtlasLookup = (id: string) => AtlasManifest;

export interface AtlasCell {
  /** [u0, v0, u1, v1], bottom-left origin. */
  rect: [number, number, number, number];
  /** Attachment point in cell space 0..1 (bottom-left origin). */
  pivot: [number, number];
  /** Real-world size of the full cell in metres. */
  sizeM: [number, number];
  /** Optional tight convex outline (≤ 8 points, counter-clockwise, cell space) to cut overdraw. */
  outline?: [number, number][];
}

/**
 * atlas/<id>.json plus:
 *  atlas/<id>.albedo.webp  RGBA. rgb = sRGB albedo, dilated into empty texels; a = coverage (cut at 0.5).
 *  atlas/<id>.surface.webp RGBA linear, encoded with exact=True. r,g = tangent-space normal xy (OpenGL, +Y up);
 *                          b = micro AO (1 = open); a = translucency for foliage, roughness for bark.
 *                          Clamp a to >= 8/255. Decoders must disable premultiplication and colour conversion.
 * kind 'bark' is opaque and tiles (RepeatWrapping) unless `tiling` is false.
 */
export interface AtlasManifest {
  id: string;
  kind: 'foliage' | 'bark';
  size: [number, number];
  /** Default roughness for foliage, 0..1. */
  roughness: number;
  /** Bark only; defaults to true. */
  tiling?: boolean;
  /** Bark only: metres covered by one tile [u, v]. */
  tileM?: [number, number];
  /** Named cells. Conventions: "cluster0", "cluster1", …, "lod-cluster0" for dense low-LOD cards. */
  cells: Record<string, AtlasCell>;
  /** Coverage-weighted mean albedo in linear rgb. */
  meanAlbedo: [number, number, number];
}

export const ASSET_ROOT = '/__cursor/assets/vegetation';
export const atlasPath = (id: string, ext: 'albedo.webp' | 'surface.webp' | 'json') => `atlas/${id}.${ext}`;
export const modelPath = (species: SpeciesId, variant: number, dir?: string) => `models/${dir ? dir + '/' : ''}${species}-${variant}.bin`;
