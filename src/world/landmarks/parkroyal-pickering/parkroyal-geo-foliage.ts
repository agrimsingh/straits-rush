// Shading of the tall shrub masses in the garden, and the daytime grade of the creeper.
// Runs inside the creeper shader and samples the same atlas.
import { GEO } from './parkroyal-geo-look';

const f = (v: number) => v.toFixed(3);

export const PG_LEAF_PARS = /* glsl */`
const vec4 uPgL = vec4(${[GEO.leaf, 0, GEO.recess, 0].map(f).join(', ')});
const vec2 uPgC = vec2(${[GEO.creeper, GEO.rich].map(f).join(', ')});
// Deeper, cooler green of dense creeper.
vec3 pgRich(vec3 c, float k) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, l * vec3(0.5, 1.22, 0.36), k);
}
`;

/** lmU0.x 2: garden mass. uv in metres from the centre of the card, y up.
 *  vLmColor.rg half width and half height / 8, b shade. */
export const PG_LEAF = /* glsl */`
if (lmU0.x > 1.5) {
  vec2 hs = vLmColor.rg * 8.0;
  vec2 c = vLmUv, q = c / hs;
  float seed = vLmInfo.z;
  float pxm = max(length(lmDp1), length(lmDp2));
  vec3 col; vec3 dat = vec3(1.0, 0.5, 0.5);
  float form;
  vec2 tilt = q;
  {
    // A mound of shrubs: the leafy top of the shrub row, drawn down to a rounded foot.
    float tw = 14.0, th = 3.5;
    float mound = 1.0 - q.x * q.x;
    float top = -0.3 + 1.1 * sqrt(max(mound, 0.0)) + (lmN(vec2(c.x * 0.9 + seed, seed)) - 0.5) * 0.7;
    float below = (top - q.y) * hs.y;
    if (below < 0.0) discard;
    vec2 t = vec2((c.x + seed * 7.0) / tw, 0.08 + below / th);
    if (t.y > 0.97) {
      // Continue downward through the dense growth, offsetting each repeat.
      float r = (t.y - 0.97) / 0.55;
      t = vec2(t.x + 0.37 * (floor(r) + 1.0), 0.42 + fract(r) * 0.55);
    }
    vec2 s = vec2(1.0 / tw, -1.0 / th);
    if (uPmOn > 0.5) {
      dat = pmTex(3.0, t, lmDu1 * s, lmDu2 * s);
      if (dat.r < mix(0.45, 0.28, smoothstep(0.03, 0.25, pxm))) discard;
      col = pmTex(2.0, t, lmDu1 * s, lmDu2 * s);
    } else {
      float n = lmN(c * 2.0 + seed);
      if (below < n * 0.8) discard;
      col = vec3(0.06, 0.1, 0.015) * (0.5 + n);
    }
    col *= uPmL.w * uPgL.x * 1.15;
    form = mix(1.3, 0.55, smoothstep(0.0, hs.y * 1.4, below)) * (0.7 + 0.6 * lmN(c * 0.7 + seed)) * (1.0 - 0.25 * q.x * q.x);
    tilt = vec2(q.x, 0.6 - below / hs.y);
  }
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, uPmL.y), 0.0);
  col += vec3(0.0, 0.0, 0.004) * (l / 0.12);
  col *= mix(vec3(0.92, 1.0, 1.05), vec3(1.1, 1.04, 0.9), fract(seed * 0.618));
  vec3 alb = col * form;
  diffuseColor.rgb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), 0.35 * uLmNight);
  roughnessFactor = 0.8;
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 rt = normalize(lmTg + 1e-5);
  vec2 tl = (dat.gb - 0.5) * 2.0;
  normal = normalize(lmN0 + up * (0.35 + 0.5 * tilt.y + tl.y * 0.5) + rt * (0.6 * tilt.x + tl.x * 0.5));
  lmOcc = 0.85 + 0.15 * smoothstep(0.02, 0.15, l);
  lmAO = lmOcc * vLmColor.a;
  pmLeafS = vLmColor.b * (1.0 - uPgL.z * (1.0 - vLmColor.b));
  pmLeafK = vLmInfo.y;
  totalEmissiveRadiance = alb * vec3(1.0, 0.74, 0.48) * vLmInfo.y * 0.08 * uLmNight * uLmGlow;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
} else {
`;

/** Daytime grade of the podium creeper: deeper green, with more difference between clumps. */
export const PG_CREEPER = /* glsl */`
// Planting on the drum ledge keeps its own tone.
vec3 pgP = pmLocal(vLmWorld);
if (uLmNight < 0.99 && !fine && !(pgP.x > 70.0 && pgP.z > 7.0 && pgP.y < 9.0)) {
  float cl = lmN(vec2(c.x * 0.4, vLmWorld.y * 0.25 + 5.0));
  vec3 g = pgRich(alb, uPgC.y * 0.6) * uPgC.x * mix(1.0, 0.75 + 0.5 * cl, uPgC.y);
  g *= mix(1.0, mix(1.15, 0.8, smoothstep(0.1, 0.8, c.y)), uPgC.y);
  alb = mix(g, alb, uLmNight);
}
`;
