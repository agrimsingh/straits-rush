import type { Hex } from '../../../core/types';

// Strength of the relief and of the light built into the cladding.
export const TUNE = {
  /** How far the modelled ribs stand off the timber. 0 leaves the pattern to the texture alone. */
  rib: 0.08,
  /** Pitch of the cladding ribs and the share of each cell that is timber. */
  pitch: 0.48,
  fill: 0.8,
  /** Share of the timber and of its light kept by the filtered pattern on distant bays. */
  seen: 0.9,
  far: 0.85,
  /** Share of each slat course taken by its joint. */
  slat: 0.06,
  /** Radius of the rolled soffit. */
  roll: 1.5,
  /** Cladding left either side of a window, and how deep the glass sits. */
  margin: 0.1,
  recess: 0.45,
  /** Depth of the pier faces in front of the cladding. */
  pier: 0.4,
  /** Depth of a pier's shaft under the soffit. */
  shaft: 0.7,
  /** Brightness of the amber lines. */
  led: 1.4,
  amber: '#ff9020' as Hex,
  /** Light on the pier inlays. */
  inlay: 0.4,
  /** Warm light washing the filtered cladding, the entrance petals, the corner wings and the entrance pier. */
  clad: 0.1,
  /** Light on the textured cladding of the near bays. */
  skin: 0.15,
  gate: 0.18,
  corner: 0.9,
  entry: 0.45,
  crown: 0.8,
  wash: '#ffd4b0' as Hex,
  /** Light inside the shopfronts. */
  shop: 0.72,
  /** Light in the mezzanine under the corner canopy, relative to the shopfronts. */
  mezz: 0.1,
  /** Gain on the photographic curtain wall of the tower. */
  tower: 1,
  /** Light thrown onto the walkway. */
  spill: 1.0,
  /** Light level of the lit upper windows. */
  win: 0.4,
  /** Colours of the timber infill and of the green metal cladding. */
  wood: '#7c7066' as Hex,
  green: '#3e4542' as Hex,
  /** Reach in metres of the wash above the soffit, and its share above the lower windows. */
  fall: 4,
  upper: 0.85,
  /** Contrast of the wash from one group of ribs to the next. */
  pool: 0.35,
  /** Share of each cell that the rib lines above the taper leave open. */
  seam: 0.85,
  /** Glass of the ribbon windows. */
  glass: '#3a5c88' as Hex,
  glassGain: 1.3,
  steady: 0.25,
  /** Half width of the timber foot of each pier. */
  foot: 0.5,
  /** How far the shop glazing stands in front of the back of the soffit. */
  fwd: 0,
  /** Strength of the live lights that reach the pavement. */
  street: 1.0,
};
