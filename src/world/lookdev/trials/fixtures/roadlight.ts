// Road light shared by every floodlit stretch.
// The falloff follows the floodlit circuit photographs: a brighter band on the side the floods face and
// further down the road, dimmer toward the walls and in the foreground, with no hard bands.

/** Largest departure of road irradiance from its mean, in natural-log units. */
export const SPREAD = 0.25;
const SLOPE = 0.6;

/** Road irradiance held near `want`. Mirrors evenLight() below. */
export const even = (e: number, want: number) => want * Math.exp(SPREAD * Math.tanh((SLOPE * Math.log(Math.max(e, 1e-3) / want)) / SPREAD));

export const ROAD_LIGHT = /* glsl */ `
vec3 evenLight(vec3 L, float want) {
  float e = dot(L, vec3(0.2126, 0.7152, 0.0722));
  vec3 tint = e > 1e-3 ? mix(vec3(1.0), L / e, smoothstep(0.0, 0.3, e / want)) : vec3(1.0);
  float x = clamp(${SLOPE.toFixed(2)} * log(max(e, 1e-3) / want) / ${SPREAD.toFixed(2)}, -6.0, 6.0);
  return tint * want * exp(${SPREAD.toFixed(2)} * tanh(x));
}
// Shape of the lit band: eases off toward the walls, and asphalt seen at a grazing angle returns more of the light ahead.
float roadShape(vec3 P, float e, float hw) {
  float across = mix(0.68, 1.1, smoothstep(0.0, hw * 0.9, e));
  float along = mix(0.8, 1.5, smoothstep(4.0, 40.0, distance(P, cameraPosition)));
  return across * along;
}
`;
