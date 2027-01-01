/** Shading of the stretch's trees from the traced light volume. */

export interface LightHead {
  v: number; n: [number, number, number]; cell: number; lo: [number, number, number]; axis: [number, number];
  sun: [number, number, number]; smax: number; bmax: number; leaf: [number, number, number]; ground: [number, number, number];
}

export interface Look {
  /** Gains on direct sun, sky and bounce. */
  sun: number; sky: number; bounce: number;
  /** Soft limit on brightness. */
  knee: number;
  /** How far sun wraps around a clump, and how strongly the clump's facing counts. */
  wrap: number; form: number;
  /** Curve on sky light and the share of it that depends on facing. */
  skyCurve: number; skyDir: number;
  /** Strength of leaf relief and of the occlusion inside each card. */
  relief: number; ao: number;
  /** Light through leaves and saturation. */
  thru: number; sat: number;
  /** Warmth of sunlit leaves. */
  warm: number;
  /** Bark gains on sun and on fill. */
  barkSun: number; barkFill: number;
  /** Metres the lookup moves out of the surface. */
  push: number;
  /** Variation between cards. */
  vary: number;
  /** How much the occlusion inside a card breaks up direct sun. */
  breakup: number;
  /** Curve on direct sun. */
  sunCurve: number;
  /** Curve on bounce. */
  bounceCurve: number;
  /** Coolness of shade. */
  cool: number;
  /** How much of the per-tree tint is kept. */
  tint: number;
}

const BASE: Look = { sun: 0.45, sky: 0.2, bounce: 1.3, knee: 4, wrap: 0.4, form: 0.9, skyCurve: 1.1, skyDir: 1.0, relief: 1.2, ao: 2.0, thru: 0.6, sat: 0.66, warm: 0.1, barkSun: 0.6, barkFill: 1.0, push: 0.4, vary: 0.15, breakup: 2.5, sunCurve: 1.2, bounceCurve: 1.6, cool: 0.8, tint: 0.6 };
export const LOOKS: Record<string, Look> = {
  base: BASE,
  deep: { ...BASE, sun: 0.55, sky: 0.15, bounce: 1.8, wrap: 0.25, form: 1.0, skyCurve: 1.3, sunCurve: 1.5, bounceCurve: 2.0, breakup: 3.2 },
  soft: { ...BASE, sun: 0.36, sky: 0.26, bounce: 1.6, wrap: 0.6, form: 0.75, skyCurve: 0.95, sunCurve: 1.0, bounceCurve: 1.3, breakup: 2.0, knee: 5 },
};

const f = (v: number) => v.toFixed(5);
const v3 = (v: number[]) => `vec3(${v.map(f).join(', ')})`;

export function pars(h: LightHead) {
  return /* glsl */ `
uniform highp sampler3D dtA, dtB;
uniform vec4 dtK[6];
#define dtSun dtK[0].x
#define dtSkyK dtK[0].y
#define dtBK dtK[0].z
#define dtKnee dtK[0].w
#define dtWrap dtK[1].x
#define dtForm dtK[1].y
#define dtSkyC dtK[1].z
#define dtSkyD dtK[1].w
#define dtRelief dtK[2].x
#define dtAO dtK[2].y
#define dtThru dtK[2].z
#define dtSat dtK[2].w
#define dtWarm dtK[3].x
#define dtBarkS dtK[3].y
#define dtBarkF dtK[3].z
#define dtPush dtK[3].w
#define dtVary dtK[4].x
#define dtBreak dtK[4].y
#define dtSunC dtK[4].z
#define dtBC dtK[4].w
#define dtCool dtK[5].x
#define dtTint dtK[5].y
vec3 dtUv(vec3 p) {
  vec2 ax = vec2(${f(h.axis[0])}, ${f(h.axis[1])});
  vec3 q = vec3(dot(p.xz, ax), p.y, dot(p.xz, vec2(-ax.y, ax.x)));
  return ((q - ${v3(h.lo)}) / ${f(h.cell)} + 0.5) / ${v3(h.n)};
}
// Mean incident light turned into what a face along N receives.
float dtFace(vec3 d, vec3 N, float k) { return max(1.0 + k * 2.0 * dot(d, N), 0.1); }
vec3 dtBounce(vec4 a, vec4 b, vec3 N) {
  float e = pow(a.b * a.b / 0.55, dtBC) * 0.55 * ${f(h.bmax)};
  return fSun * IPI * e * mix(${v3(h.leaf)}, ${v3(h.ground)}, a.a) * max(1.0 + 1.2 * b.a * N.y, 0.2) * dtBK;
}
vec3 dtSky(vec4 a, vec4 b, vec3 N) {
  float s = pow(a.g * a.g, dtSkyC) * ${f(h.smax * 2)};
  return fSky * IPI * s * dtFace(b.xyz, N, dtSkyD) * dtSkyK;
}
`;
}

const LEAF = /* glsl */ `
vec3 dtLeaf(vec3 alb, vec3 N0, vec3 N, vec3 V, float ao, float tr, float sh) {
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  // Look a little outside the surface, where the leaves that face the viewer sit. Leaves tucked
  // inside a cluster look from deeper in.
  vec3 uvw = dtUv(vW + (V * 0.6 + N0 * 0.6) * dtPush + (ao - 0.8) * 1.5 * fSunDir);
  vec4 a = texture(dtA, uvw), b = texture(dtB, uvw) * 2.0 - 1.0;
  float vis = pow(a.r * a.r, dtSunC) * sh;
  vec3 body = alb * ((1.0 - tr) + TINT * tr);
  float occ = pow(ao, dtAO);
  float nl = dot(N, fSunDir), nl0 = dot(N0, fSunDir);
  float wrap = clamp((nl + dtWrap) / (1.0 + dtWrap), 0.0, 1.0);
  float resp = mix(0.55, wrap, dtForm);
  float vl = dot(V, fSunDir);
  resp *= 0.9 + 0.2 * vl;
  vec3 E = fSun * IPI * vis * resp * min(pow(ao / 0.85, dtBreak), 1.6) * dtSun;
  vec3 amb = dtSky(a, b, N) * occ;
  vec3 B = dtBounce(a, b, N) * mix(1.0, occ, 0.7);
  vec3 lit = body * E * mix(vec3(1.0), vec3(1.12, 1.02, 0.8), dtWarm);
  // Sun filtering through thin leaves on the shaded side of a clump.
  lit += alb * vec3(1.7, 1.7, 0.7) * fSun * IPI * (vis * tr * dtThru * dtSun * clamp(0.5 - nl0, 0.0, 1.0) * (0.6 + 1.2 * max(-vl, 0.0)));
  vec3 fill = body * (amb + B) + (amb + B) * 0.012 * fK.w;
  fill *= mix(vec3(1.0), vec3(0.9, 1.0, 1.25), dtCool);
  vec3 c = lit + fill;
  float l = dot(c, W);
  c = max(mix(vec3(l), c, dtSat), 0.0);
  c /= 1.0 + l * dtKnee;
  return c * uLeaf.x * 1.15;
}
`;

const swap = (src: string, a: string, b: string) => {
  if (!src.includes(a)) throw new Error(`daytrace: foliage shader changed near "${a.slice(0, 40)}"`);
  return src.replace(a, () => b);
};

/** The stretch's own foliage shader with tree light read from the volume. Beds keep their light. */
export function patch(src: string, kind: 'leaf' | 'bark', h: LightHead) {
  let s = swap(src, 'void main() {', `${pars(h)}${kind === 'leaf' ? LEAF : ''}\nvoid main() {`);
  s = swap(s, 'N0 * (m.z / fK2.x)', 'N0 * (m.z / (vL.z > 1.5 ? fK2.x : dtRelief))');
  if (kind === 'leaf') {
    s = swap(s, 'A.rgb *= mix(vec3(0.86, 0.9, 0.92), vec3(1.14, 1.1, 1.08), fract(vL.z));',
      'A.rgb *= vL.z > 1.5 ? mix(vec3(0.86, 0.9, 0.92), vec3(1.14, 1.1, 1.08), fract(vL.z)) : 1.0 + (fract(vL.z) - 0.5) * 2.0 * dtVary * vec3(1.2, 1.0, 0.8);');
    return swap(s, 'vec3 c = leafLight(A.rgb * vC, N, V, D.r, D.b, L4) * (vL.z > 1.5 ? fK2.y : 1.0);',
      'vec3 c = vL.z > 1.5 ? leafLight(A.rgb * vC, N, V, D.r, D.b, L4) * fK2.y : dtLeaf(A.rgb * mix(vec3(dot(vC, vec3(0.333))), vC, dtTint), N0, N, V, D.r, D.b, sh);');
  }
  const i = s.indexOf('vec3 c = alb * IPI'), j = s.indexOf(';', i);
  if (i < 0) throw new Error('daytrace: bark shader changed');
  return s.slice(0, i) + `vec3 uvw = dtUv(vW + N0 * 0.6);
  vec4 a = texture(dtA, uvw), b = texture(dtB, uvw) * 2.0 - 1.0;
  vec3 c = alb * (fSun * IPI * max(dot(N, fSunDir), 0.0) * a.r * a.r * sh * dtBarkS + (dtSky(a, b, N) * 3.5 + dtBounce(a, b, N) * 3.0) * dtBarkF) * uLeaf.x` + s.slice(j);
}

export const KEYS: (keyof Look)[] = ['sun', 'sky', 'bounce', 'knee', 'wrap', 'form', 'skyCurve', 'skyDir', 'relief', 'ao', 'thru', 'sat', 'warm', 'barkSun', 'barkFill', 'push', 'vary', 'breakup', 'sunCurve', 'bounceCurve', 'cool', 'tint'];
export const SLOTS = 24;
export function pack(l: Look, out: Float32Array) { KEYS.forEach((k, i) => { out[i] = l[k]; }); }
