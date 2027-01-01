// Channel for the named bridges. It shades like the shared uber material and adds weathering and local night light.
// surf.x packs a surface id, a light colour and a finish; surf.y is the light strength. Vertex colour tints the surface.
import type { MeshBuilder } from '../kit/mesh';
import { SURFACE_ID, type SurfaceName } from '../kit/surfaces';

export const WASH_CHANNEL = 'structures';

/** Linear irradiance at strength 1. */
export const WASH: [number, number, number][] = [
  [1.0, 0.56, 0.2], // amber
  [0.82, 0.9, 1.0], // cool white
  [0.1, 0.3, 1.5], // blue
  [1.0, 0.76, 0.5], // warm white
  [0.12, 1.0, 0.3], // green
  [1.0, 0.9, 0.78], // street LED
  [1.0, 0.72, 0.36], // viaduct floodlight
];
export const AMBER = 0, COOL = 1, BLUE = 2, WARM = 3, GREEN = 4, LED = 5, SODIUM = 6;

export const PLAIN = 0;
/** Cast concrete: formwork panels and runoff streaks. */
export const CAST = 1;
/** Precast barrier: joints every 4 m along u, road grime where occlusion is low. */
export const BARRIER = 2;
/** Cast concrete with a tide band above the water. */
export const TIDE = 3;
/** Shrub mass flecked with bougainvillea. */
export const BLOOM = 4;
/** The fitting itself. */
export const LAMP = 5;
/** Cast concrete lit by fittings spaced SCALLOP_M apart along u. */
export const SCALLOP = 6;
export const SCALLOP_M = 3;
/** Standing-seam metal roofing: ribs across u. */
export const SEAM = 7;
/** Painted steel with panel joints every 2.5 m along u and light runoff. */
export const PLATE = 8;
/** Close-set balusters painted onto a solid infill, for distant railings. */
export const BARS = 9;
/** Clipped green hedge dotted with red-orange ixora. */
export const IXORA = 10;
/** Painted concrete of the viaduct legs: pour lifts every 1.8 m along u. */
export const VIADUCT = 11;
/** Cladding panels 2.4 m by 0.8 m. */
export const CLAD = 12;
/** Bougainvillea: small muted mauve flowers among the leaves. */
export const BOUG = 13;
/** Soffit of a viaduct coffer between cross beams COFFER_M apart along u; v packs the coffer width (see cofferV). */
export const COFFER = 14;
export const COFFER_M = 12;
/** v at the two edges of a coffer `width` metres across. */
export const cofferV = (width: number): [number, number] => { const w = Math.min(width, 15), o = Math.round(w * 8) * 32 + 1; return [o, o + w]; };
/** Painted concrete girder face with segment joints every 3.3 m; v is the drop below the edge that sheds water onto it. */
export const SHED = 17;
/** Pier footing: wide pours and staining above the water. */
export const FOOTING = 18;
/** Mixed red and green shrubs. */
export const SHRUB = 15;
/** Cladding under separate downlights DOWN_M apart along u; v is the distance from their row. */
export const DOWNLIT = 16;
export const DOWN_M = 4;

export const code = (s: SurfaceName, light: number, finish: number) => SURFACE_ID[s] + 128 * light + 2048 * finish;

const plain = new WeakSet<MeshBuilder>();
/** Let `lit` fall back to the shared surfaces on this builder, so it needs no draw call of its own. */
export function unwashed(m: MeshBuilder) { plain.add(m); return m; }

/** Select a surface on the wash channel. `gain` above 1 makes concrete paler than the shared base. */
export function lit(m: MeshBuilder, s: SurfaceName, light: number, finish: number, tint = 0xffffff, strength = 0, gain = 1) {
  if (plain.has(m)) return finish === LAMP ? m.use('nightGlow', 0xffe2bc, 1, 3) : m.use(s, tint, finish === BARS ? 0.8 : 1);
  m.use(code(s, light, finish), tint, 1, strength);
  if (gain !== 1) { m.r *= gain; m.g *= gain; m.b *= gain; }
  return m;
}
