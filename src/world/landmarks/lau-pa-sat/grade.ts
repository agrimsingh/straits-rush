// Final grade of the hall's interior and the layout of its floor, spliced into the shader in look.ts.
// Kept apart from the lighting so that either can change on its own.

/** Metres covered by one repeat of floor-tiles.webp: 64 rows of 16 boards, each 0.7 x 0.175 m. */
export const FLOOR_SPAN = '11.2';
/** Mean colour of the boards; the texture carries their mix of brown and blue-grey. */
export const FLOOR_COLOR = 0x826c58;

export const GRADE_PARS = /* glsl */`
vec3 lpsGrey(vec3 c, float k) { return mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, k); }
// Stable value per board, following the stagger the packer used.
float lpsBoard(vec2 uv) {
  vec2 c = fract(uv) * vec2(16.0, 64.0);
  float r = 63.0 - floor(c.y);
  float st = mod(r * 3.0 + floor(r / 8.0) * 5.0 + mod(r * r, 7.0), 8.0) / 8.0;
  return lmH(vec2(mod(floor(c.x - st), 16.0), r) + floor(uv) * 13.0);
}
float lpsBand(float d, float hw, float aa) { return 1.0 - smoothstep(hw, hw + aa, abs(d)); }
// Broad areas of grey tile: across the corridor and each aisle, and along the edges of the lane.
float lpsTiles(vec2 fu, vec2 p, float lane, float px) {
  float az = abs(fu.x), aa = max(px, 0.004);
  float b = lpsBand(az - 27.6, 1.8, aa);
  b = max(b, lpsBand(az - 13.8, 1.5, aa));
  b = max(b, lane * lpsBand(fu.x + 1.2, 1.2, aa));
  return max(b, lpsBand(min(abs(p.x + 7.0), abs(p.x - 21.0)), 0.9, aa));
}
// Each board a little off the texture's tone, so repeats do not show; more grey boards near the gates.
vec3 lpsBoards(vec3 wood, vec3 scan, vec2 uv, float az, float px) {
  float h = lpsBoard(uv), k = 1.0 - smoothstep(0.06, 0.2, px);
  wood *= 1.0 + (fract(h * 7.31) - 0.5) * 0.16 * k;
  float share = mix(0.06, 0.28, smoothstep(18.0, 30.0, az));
  float gp = mix(share, step(1.0 - share, h), k);
  return mix(wood, vec3(0.13, 0.136, 0.15) * dot(scan, vec3(0.33)), gp * 0.7);
}
// Neutral, slightly cool light with deeper shadows.
vec3 lpsGradeLight(vec3 irr, float pivot, float gain, float contrast) {
  float l = max(dot(irr, vec3(0.3, 0.59, 0.11)), 1e-4);
  float o = pivot * pow(l / pivot, contrast) * gain;
  return lpsGrey(irr, 0.5) * (o / l) * vec3(0.97, 1.0, 1.04);
}
`;

/** Runs after the interior light and albedo are settled. */
export const GRADE_BODY = /* glsl */`
if (inside && role != 3 && role != 4 && role != 6) {
  float gk = lpsOn * (1.0 - street);
  vec3 gi = irr, ga = alb;
  if (role == 13) { gi = lpsGradeLight(irr, 2.6, 1.0, 1.2); ga = lpsGrey(alb, 0.9); }
  else if (role == 11) gi = lpsGrey(irr, 0.7) * 0.8;
  else if (role == 12) ga = lpsGrey(alb, 0.75);
  else if (kind == 2) { gi = lpsGradeLight(irr, 2.0, mix(0.85, 0.55, depthIn), 1.0); ga = lpsGrey(alb, 1.0); }
  else if (kind == 3) { gi = lpsGradeLight(irr, 1.9, 1.4, 1.3); ga = lpsGrey(alb, 0.6); }
  else if (kind == 1) { gi = lpsGradeLight(irr, 1.0, 0.55, 1.3); ga = lpsGrey(alb, 1.0); }
  else { gi = lpsGradeLight(irr, 1.2, 0.65, 1.35); ga = lpsGrey(alb, 0.85); }
  irr = mix(irr, gi, gk); alb = mix(alb, ga, gk);
  lpsAdd = mix(lpsAdd, lpsGrey(lpsAdd, 0.6) * (kind == 2 ? 0.7 : 1.0), gk);
}
`;

/** Sign faces: a sharper mip and a little local contrast. Needs duv, dvv and uLpsAtlas. */
export const SIGN_SAMPLE = /* glsl */`
if (role == 3) {
  vec3 sharp = textureGrad(uLpsAtlas, vLmUv, duv * 0.6, dvv * 0.6).rgb;
  vec3 soft = textureGrad(uLpsAtlas, vLmUv, duv * 3.0, dvv * 3.0).rgb;
  tx = clamp(sharp + (sharp - soft) * 0.6, 0.0, 1.0);
}`;

/** Sign emission held below clipping, with deeper darks. */
export const SIGN_EMIT = /* glsl */`
{
  float sk = night * (1.0 - street);
  vec3 face = lpsGrey(pow(max(alb, vec3(0.0)), vec3(1.3)), 1.15);
  vec3 lit = face * mix(1.0, 2.0, within) * compE * (0.6 + 0.4 * wgt);
  emit = mix(emit, lit, sk);
  lpsAdd = mix(lpsAdd, lit * 0.15, sk);
}`;
