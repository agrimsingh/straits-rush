/** Shape of the kart headlight beam, shared by the city light grid and the upper tiers' lights. */
/**
 * `float fxBeam(vec3 rel, vec3 D)`: share of the beam reaching a point `rel` metres from the lamps,
 * which face along D. A broad pool that widens down the road, with no visible edge, fading
 * gradually with distance and above the lamps. The same text is inlined in rich/lights.ts.
 */
export const BEAM_GLSL = /* glsl */ `
float fxBeam(vec3 rel, vec3 D) {
  float f = dot(rel, D);
  if (f <= 0.0) return 0.0;
  vec3 S = normalize(vec3(-D.z, 0.0, D.x) + vec3(1e-5, 0.0, 0.0));
  float x = dot(rel, S), y = dot(rel, cross(S, D));
  float u = x / (1.3 + f * 0.42);
  float g = f / 10.0;
  float along = smoothstep(0.0, 3.5, f) / (1.0 + g * g);
  float low = 1.0 - smoothstep(0.0, 1.6 + f * 0.12, y);
  return exp(-u * u * 1.5) * along * low * (1.0 - smoothstep(3.0, 8.0, -y));
}
`;
/** How a surface takes the beam: fully on the road, lightly on walls and bodies. */
export const BEAM_NL = 'mix(clamp(NoL, 0.0, 1.0) * 0.3, 0.85 + 0.15 * clamp(NoL * 4.0, 0.0, 1.0), smoothstep(0.55, 0.9, N.y)) * smoothstep(-0.25, 0.0, NoL)';
