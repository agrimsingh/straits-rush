import { LX_DECL, lxAny, u } from './config';

const on = lxAny;

// Calmer water: reflections run longer than the shared setting.
const REACH = `min(0.5, uP.x * (${u('reach')} / 0.24) * 2.6)`;

/** First of two passes: a short, dense vertical blur that fills the gaps between the long taps. */
export const LX_PRE = !on ? '' : `${LX_DECL}
uniform sampler2D tSrc; uniform vec4 uP; varying vec2 vUv;
void main() {
  float sp = ${REACH} / 16.0;
  vec3 a = vec3(0.0); float s = 0.0;
  for (int i = -8; i <= 8; i++) {
    float k = float(i) / 8.0, w = exp(-2.0 * k * k);
    vec2 pp = clamp(vUv + vec2(0.0, k * sp), 0.001, 0.999), hx = vec2(0.5 * ${u('spread')}, 0.0);
    vec3 c = 0.5 * (textureLod(tSrc, pp + hx, 0.0).rgb + textureLod(tSrc, pp - hx, 0.0).rgb);
    uvec3 e = floatBitsToUint(c) & uvec3(0x7f800000u);
    c = any(equal(e, uvec3(0x7f800000u))) ? vec3(0.0) : clamp(c, 0.0, uP.z * 8.0);
    c *= 1.0 + ${u('boost')} * smoothstep(uP.z * 0.4, uP.z * 2.5, max(max(c.r, c.g), c.b));
    a += c * w; s += w;
  }
  gl_FragColor = vec4(a / s, 1.0);
}`;

/** Replaces the smear half of the streak atlas with a gapless vertical blur. */
export function lxStreaks(src: string): string {
  if (!on) return src;
  const at = '  vec3 acc = vec3(0.0); float ws = 0.0;';
  return src.replace('varying vec2 vUv;', 'varying vec2 vUv;\nuniform float uLx, uCbd; uniform sampler2D tLx;' + LX_DECL).replace(at, `
  if (uLx > 0.0) {
    const int M = 32;
    float reach = ${REACH} * mix(1.0, ${u('cbdReach')}, uCbd);
    vec3 a = vec3(0.0); float s = 0.0;
    for (int i = 0; i < M; i++) {
      float k = (float(i) + 0.5) / float(M) * 2.0 - 1.0;
      float o = k > 0.0 ? k : k * 0.5;
      float w = exp(-2.2 * k * k);
      vec2 p = clamp(uv + vec2(0.0, o * reach), 0.001, 0.999); vec2 jx = vec2(${u('spread')} * (0.5 + 1.3 * abs(k)), 0.0);
      a += 0.5 * (textureLod(tLx, p + jx, 0.0).rgb + textureLod(tLx, p - jx, 0.0).rgb) * w; s += w;
    }
    gl_FragColor = vec4(a / s, 1.0); return;
  }
${at}`);
}

const W = 'srEnv[27].x';

export const LX_WATER_PARS = !on ? '' : LX_DECL + `
vec3 lxSilky;
float lxK, lxCbd, lxFace;
`;

export function lxWater(src: string): string {
  if (!on) return src;
  const rep = (a: string, b: string) => { if (!src.includes(a)) throw new Error(`longexp water: ${a}`); src = src.replace(a, b); };
  rep('float wPlanar = 0.0;', `float wPlanar = 0.0;\n  lxSilky = vec3(0.0); lxFace = 0.0; lxK = ${W} * (1.0 - 0.8 * wHullNear);
  lxCbd = ${u('cbd')} * smoothstep(-0.1, 0.5, wV.x);`);
  rep('    wRefl = mix(mix(sharp, smear, k), nightMix, wNight);', `    wRefl = mix(mix(sharp, smear, k), nightMix, wNight);
    if (lxK > 0.0) {
      // Calmer water: the world-space swell gently bends and modulates longer reflections.
      float close = 1.0 - smoothstep(40.0, 160.0, wDist);
      float fine = -dot(wN.xz, fwd);
      float tilt = mix(-along, fine * 1.2, 0.1 + 0.25 * close);
      vec2 q = uv + (off * vec2(0.6, 0.55) + vec2(0.0, (fine + along) * 0.6 * kv) * uWReflInfo.yz * near * close) * ${u('ripple')};
      float aa2 = 0.05 + min(wFoot * 0.15, 0.08);
      lxFace = smoothstep(0.025 - aa2, 0.035 + aa2 * 1.5, tilt);
      vec3 s = wAtlas(q, 1.0, 0.8);
      vec3 m = wAtlas(q, 0.0, 1.2 + far);
      float dx = 0.012;
      float around = 0.25 * (wLum(wAtlas(q + vec2(dx, 0.0), 1.0, 1.5)) + wLum(wAtlas(q - vec2(dx, 0.0), 1.0, 1.5))
        + wLum(wAtlas(q + vec2(2.5 * dx, 0.0), 1.0, 2.0)) + wLum(wAtlas(q - vec2(2.5 * dx, 0.0), 1.0, 2.0)));
      float eps = 0.03 / max(srExposure, 0.5);
      float c = clamp(pow((wLum(s) + eps) / (around + eps), ${u('columns')} * 1.2), 0.7, 1.6);
      float face = mix(mix(0.6, 1.45, lxFace), 1.0, 0.3 * far);
      lxSilky = mix(s, m, mix(${u('sharp')} * 0.45, ${u('sharp')} * 0.3, far)) * c * face;
        }`);
  rep('  wRefl = mix(mix(dayR, wRefl, wHullNear * 0.8), nightR, wNight);', `  wRefl = mix(mix(dayR, wRefl, wHullNear * 0.8), nightR, wNight);
  lxK *= wPlanar;
  if (lxK > 0.0) {
    vec3 r = lxSilky * ex;
    float pk = max(max(r.r, r.g), r.b);
    r = max(mix(vec3(wLum(r)), r, ${u('waterSat')} * 1.2), 0.0);
    // Dim sky stays deep; mid and bright light carries through.
    r *= mix(1.0, 0.75, lxCbd);
    r *= pow(clamp(pk / 0.25, 0.05, 4.0), ${u('gamma')} - 1.0);
    r *= mix(${u('dim')}, (${u('waterGain')} * 1.8), smoothstep(0.03, 0.3, pk));
    r /= 1.0 + max(max(r.r, r.g), r.b) / ${u('roll')};
    r *= mix(1.0, 1.0 - ${u('fade')}, smoothstep(0.03, 0.2, wV.y)) * mix(${u('near')}, 1.0, smoothstep(30.0, 150.0, wDist));
    // Faint city light on the open water, so the gaps between reflections keep their ripple.
    r += vec3(0.010, 0.011, 0.014) * ${u('x1')} * mix(0.75, 1.35, lxFace);
    wRefl = mix(wRefl, r / ex, lxK * (1.0 - mix(${u('wmix')}, ${u('cbdMix')}, lxCbd)));
  }`);
  rep('(1.0 - 0.7 * wHullNear);\n  wF =', '(1.0 - 0.7 * wHullNear) * (1.0 - 0.8 * lxK);\n  wF =');
  rep('  // Banks and buildings shade', `  if (lxK > 0.0) wF = mix(wF, mix(0.8, 0.3, smoothstep(0.15, 0.6, wV.y)), lxK * (1.0 - mix(${u('wmix')}, ${u('cbdMix')}, lxCbd)));
  // Banks and buildings shade`);
  rep('  vec3 spec = wRefl * wF', '  locS *= 1.0 - 0.8 * lxK; wSunS *= 1.0 - 0.8 * lxK;\n  vec3 spec = wRefl * wF');
  return src;
}
