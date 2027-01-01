/** Steady room light for plants placed indoors (`PlantSpec.indoor`). */

/** Strength of the light at `indoor: 1`, as a multiplier on albedo. */
export const INDOOR_GAIN = 0.5;

/** Quantise a strength in 0..2 to a level in 0..16. */
export const indoorLevel = (v: number | undefined) => (v && v > 0 ? Math.max(1, Math.min(16, Math.round(v * 8))) : 0);

/** Multiplier on albedo. `up` is the world-space height of the normal. */
export const INDOOR_GLSL = /* glsl */ `
vec3 vegIndoor(float level, float up, float vis) {
  // Ceiling fittings around 3500 K: tops are brighter than undersides and sheltered leaves stay darker.
  float shape = mix(0.45, 1.4, saturate(up * 0.5 + 0.5)) * mix(0.3, 1.25, saturate(vis));
  return vec3(1.0, 0.84, 0.64) * (level * ${(INDOOR_GAIN / 8).toFixed(4)} * shape);
}
`;
