// Photographic night grade for Marina Bay, run over the tone-mapped frame.
import { HalfFloatType, LinearFilter, Matrix4, RGBAFormat } from 'three';
import type { Camera, IUniform, Texture, WebGLRenderTarget } from 'three';
import { BAY_PARS, bayFrame, bayU } from './baybaked';
import { pass, target } from './gpu';
import type { Fullscreen } from './gpu';

const FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tDepth, tGlow, tWide, tExp;
uniform vec4 uDepth; uniform vec3 uProj; uniform mat4 uInv; uniform float uGlowOn;
${BAY_PARS}
#define W709 vec3(0.2126, 0.7152, 0.0722)
float lin(float raw) {
  if (uProj.z > 0.5) return raw >= 0.999999 ? uDepth.w : min(exp2(raw * uDepth.x) - 1.0, uDepth.w);
  float den = raw + uDepth.y;
  return clamp(uDepth.x / (abs(den) < 1e-12 ? 1e-12 : den), 0.0, uDepth.w);
}
vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toS(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
void main() {
  vec3 src = texture2D(tSrc, vUv).rgb;
  float d = lin(texture2D(tDepth, vUv).r);
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 vp = vec3(ndc * uProj.xy, -1.0);
  vec3 dir = normalize(mat3(uInv) * vp);
  vec3 P = (uInv * vec4(vp * d, 1.0)).xyz;
  vec3 c = toLin(src);
  float skyM = step(uDepth.w * 0.97, d);
  // Distant city: deeper facades, warmer windows and a warm band along the waterfront.
  float far = smoothstep(60.0, 220.0, d) * (1.0 - skyM) * smoothstep(2.5, 5.0, P.y);
  float city = uBay[6].z * uBay[10].w * far;
  if (city > 0.0) {
    float l = dot(c, W709), pk = max(c.r, max(c.g, c.b)), sat = (pk - min(c.r, min(c.g, c.b))) / max(pk, 1e-4);
    vec3 o = c * mix(0.6, 1.15, smoothstep(0.02, 0.3, l));
    o = mix(o, vec3(1.35, 0.95, 0.6) * dot(o, W709), 0.45 * (1.0 - smoothstep(0.6, 0.9, sat)));
    float low = exp(-max(P.y - 4.0, 0.0) / 10.0);
    o += vec3(1.0, 0.7, 0.42) * low * (0.02 + 0.5 * l);
    c = mix(c, o, city);
  }
  vec3 skyOut = vec3(0.0), halo = vec3(0.0); float skyK = 0.0;
  if (skyM > 0.0 && uBay[9].w > 0.0) {
    float l = dot(c, W709);
    float up = clamp(dir.y, 0.0, 1.0);
    // Deep blue overhead, lighter toward the horizon. Laid over the grade so its level holds.
    skyOut = mix(uBay[13].rgb, uBay[12].rgb, 1.0 - exp(-up * 3.5));
    skyOut *= 0.97 + 0.03 * clamp(l / 0.01, 0.0, 2.0);
    skyK = uBay[6].w * uBay[9].w * (1.0 - smoothstep(0.15, 0.5, l) * (1.0 - smoothstep(0.15, 0.25, up)));
  }
  float g = uBay[9].z;
  if (g > 0.0) {
    vec3 o = c;
    // Near ground keeps most of its level so the track stays readable.
    float nearK = mix(0.4, 1.0, smoothstep(20.0, 120.0, d));
    if (uGlowOn > 0.5) {
      float e = texelFetch(tExp, ivec2(0), 0).r;
      vec3 a = texture2D(tGlow, vUv).rgb * e, b = texture2D(tWide, vUv).rgb * e;
      vec3 gl = max(a - 0.1, 0.0) * 0.36 + max(b - 0.08, 0.0) * 0.08;
      halo = gl / (1.0 + gl) * uBay[8].z * vec3(1.03, 1.0, 0.97) * nearK;
      o += halo;
    }
    float l = dot(o, W709);
    o *= mix(uBay[10].rgb, uBay[11].rgb, smoothstep(0.01, 0.3, l));
    l = dot(o, W709);
    o = max(mix(vec3(l), o, uBay[8].y), 0.0);
    vec3 s = toS(o);
    s = max(s - uBay[9].x * nearK, 0.0) / (1.0 - uBay[9].x * nearK);
    float k = mix(1.0, uBay[8].x, nearK);
    s = clamp(s, 0.0, 1.0);
    s = mix(s, s * s * (3.0 - 2.0 * s), clamp((k - 1.0) * 4.0, -1.0, 1.0));
    vec2 q = vUv - 0.5;
    s *= 1.0 - uBay[9].y * smoothstep(0.15, 0.75, length(q * vec2(1.0, 0.8)));
    c = mix(c, toLin(s), g);
  }
  vec3 o8 = toS(c);
  if (skyK > 0.0) o8 = mix(o8, toS(toLin(skyOut) + halo), skyK);
  gl_FragColor = vec4(clamp(o8, 0.0, 1.0), 1.0);
}`;

export function createBayGrade(uDepth: IUniform, uProj: IUniform) {
  const u = { ...bayU, uDepth, uProj, tSrc: { value: null as Texture | null }, tDepth: { value: null as Texture | null }, tGlow: { value: null as Texture | null },
    tWide: { value: null as Texture | null }, tExp: { value: null as Texture | null }, uInv: { value: new Matrix4() }, uGlowOn: { value: 0 } };
  const rt = target('bayGrade', 1, 1, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter });
  const m = pass('bayGrade', FRAG, u);
  return {
    begin(w: number, h: number): WebGLRenderTarget | null {
      if (bayFrame.grade <= 0) return null;
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      return rt;
    },
    end(fs: Fullscreen, cam: Camera, depth: Texture, exp: Texture, glow: Texture | null, wide: Texture | null, to: WebGLRenderTarget | null, face: number, mip: number) {
      u.tSrc.value = rt.texture; u.tDepth.value = depth; u.tExp.value = exp; u.tGlow.value = glow ?? rt.texture; u.tWide.value = wide ?? rt.texture;
      u.uGlowOn.value = glow ? 1 : 0; u.uInv.value.copy(cam.matrixWorld);
      fs.draw(m, to, face, mip);
    },
    dispose() { rt.dispose(); m.dispose(); },
  };
}
