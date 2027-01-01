// Settings of the garden and glazing pass. Pure data shared by geometry, shaders and planting.

export interface GeoLook {
  /** Density and height of the planting under the wings and on the sky terraces. */
  garden: number;
  /** Extra shade deep under the wings, 0..1. */
  recess: number;
  /** Gain on the columns and warmth of columns and soffits. */
  column: number;
  warm: number;
  /** Gain on the wing soffits. */
  soffit: number;
  /** Share of the remodelled curtain wall, its gain, blueness and contrast of the floor rhythm. */
  glass: number;
  glassGain: number;
  blue: number;
  rhythm: number;
  /** Gain on the glass inside the courts. */
  court: number;
  /** Gain on the core behind the colonnade and on the soffits under the podium. */
  core: number;
  under: number;
  /** Gain on the foliage cards of the garden. */
  leaf: number;
  /** Gain on the creeper of the podium and how far it shifts toward a deeper green. */
  creeper: number;
  rich: number;
  /** Extra contrast between the courses of the podium tiers. */
  tier: number;
  /** Extra warmth of the soffits alone, and broad modelling of each tier from its lit lip to its shaded foot. */
  soffitWarm: number;
  model: number;
}

const LOOKS: Record<string, GeoLook> = {
  bold: { garden: 1.2, recess: 0.72, column: 0.5, warm: 0.65, soffit: 1.0, glass: 0.85, glassGain: 1.8, blue: 0.35, rhythm: 1.0, court: 0.6, core: 0.36, under: 0.42, leaf: 0.96, creeper: 0.68, rich: 0.95, tier: 0.9, soffitWarm: 0.8, model: 1.0 },
};
export const GEO_NAME = 'bold';
export const GEO = LOOKS[GEO_NAME];
