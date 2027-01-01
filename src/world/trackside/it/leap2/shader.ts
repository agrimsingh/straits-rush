// The launch patterns after dark: structures carry the light of their own fittings in vLit.x.
import { leapShader } from '../leap/shader';

const B = 300, END = 320;
export const N = { hull: B, inflatable: B + 1, slats: B + 2, dots: B + 3, panel: B + 4 } as const;

const HEAD = /* glsl */ `
vec3 lnOwn = vec3(0.0);
`;

const BODY = /* glsl */ `
  int id = int(code) - ${B}; emode = 0;
  vec2 dx = dFdx(uv), dy = dFdy(uv), fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4, par = vMat.w, seed = vExt.w;
  vec2 sz = vExt.xy; bool pan = sz.x > 0.01;
  vec2 pe = pan ? min(uv, sz - uv) : vec2(9.0); float edge = min(pe.x, pe.y);
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, side = 1.0 - smoothstep(0.5, 0.8, abs(up));
  vec2 wq = uv + seed * 5.17;
  vec4 M1 = textureGrad(uMacro, wq / 9.0, dx / 9.0, dy / 9.0), M2 = textureGrad(uMacro, wq / 2.3 + 0.37, dx / 2.3, dy / 2.3);
  float form = 1.0;
  if (id == 0) {
    // Welded hull plate: seams, rust runs and a weed line at the water.
    vec2 cs = vec2(3.0, 1.5), c = uv / cs, ci = floor(c), e2 = min(fract(c), 1.0 - fract(c)) * cs;
    float j = max(lpL(e2.x, 0.012, fa.x), lpL(e2.y, 0.012, fa.y));
    alb *= (0.85 + 0.3 * tsH2(ci + seed)) * (0.85 + 0.3 * M1.r) * (1.0 - 0.5 * j);
    float rust = smoothstep(0.55, 0.85, textureGrad(uMacro, vec2(wq.x / 3.0, wq.y / 12.0), dx / 6.0, dy / 6.0).g);
    alb = mix(alb, vec3(0.16, 0.07, 0.035), rust * 0.55 * side);
    float hW = vW.y - par;
    alb = mix(alb, vec3(0.04, 0.045, 0.03), (1.0 - smoothstep(0.05, 0.35, hW + (M2.a - 0.5) * 0.2)) * 0.8);
    rgh = clamp(rgh + rust * 0.3, 0.4, 1.0);
    bmp = (vec2(tsH2(ci), tsH2(ci + 3.0)) - 0.5) * 0.06;
  } else if (id == 1) {
    // Inflatable race pylon lit from inside: gores, seams and coloured bands. uv = (around, up), par is the glow.
    float band = step(0.5, fract(uv.y / 5.0 + 0.1)) * step(2.0, uv.y);
    float chev = lpL((fract((uv.y + abs(fract(uv.x / 3.0) - 0.5) * 2.0) / 1.6) - 0.5) * 1.6, 0.3, fp);
    vec3 pale = vec3(0.4, 0.4, 0.39);
    vec3 c = mix(pale, vColor.rgb, max(band, chev * step(uv.y, 2.0)));
    float gore = (fract(uv.x / 1.5) - 0.5) * 1.5, seam = lpL(abs(gore) - 0.75, 0.015, fa.x);
    float ring = lpL((fract(uv.y / 2.5) - 0.5) * 2.5, 0.012, fa.y);
    float puff = 1.0 - 0.18 * smoothstep(0.3, 0.75, abs(gore));
    alb = c * puff * (1.0 - 0.4 * max(seam, ring)) * (0.94 + 0.1 * M1.r);
    em = alb * par * uNight * mix(1.3, 0.6, clamp(uv.y / 16.0, 0.0, 1.0));
    rgh = 0.7; form = 0.5; lpSpec = 0.4;
  } else if (id == 2) {
    // Vertical timber battens over a dark backing; par is the pitch.
    float p = par > 0.03 ? par : 0.12, f = (fract(uv.x / p) - 0.5) * p, ci = floor(uv.x / p);
    float g = lpL(abs(f) - p * 0.5, p * 0.16, fa.x);
    float gr = textureGrad(uMacro, vec2(uv.x / 0.8, uv.y / 5.0) + ci * 0.37, dx / 2.0, dy / 2.0).g;
    alb *= (0.8 + 0.35 * tsH2(vec2(ci, seed))) * (0.85 + 0.3 * gr) * (1.0 - 0.85 * g);
    ao *= 1.0 - 0.6 * g; bmp.x = f / p * 0.8; rgh = 0.75; lpSpec = 0.6;
  } else if (id == 3) {
    // LED matrix board showing upward chevrons.
    vec2 q = uv / 0.08, qc = (floor(q) + 0.5) * 0.08;
    float w = max(sz.x, 0.4), p = w * 0.55, ca = abs(qc.x - w * 0.5);
    float d = (fract((qc.y + ca * 0.8) / p) - 0.5) * p;
    float a = step(abs(d), p * 0.2) * step(ca, w * 0.4);
    float dot1 = mix(1.0 - smoothstep(0.25, 0.45, length(fract(q) - 0.5)), 0.5, smoothstep(0.02, 0.06, fp));
    float run = 0.65 + 0.35 * smoothstep(0.2, 0.8, fract(floor((qc.y + ca * 0.8) / p) / 3.0 - uTime));
    alb = vec3(0.02); rgh = 0.4;
    em = vColor.rgb * a * dot1 * par * run * 1.6 * mix(0.5, 1.0, uNight); form = 0.3;
  } else {
    // Folded metal cladding panels with shadow gaps and fixings.
    vec2 cs = vec2(1.5, 1.0), c = uv / cs, ci = floor(c), e2 = min(fract(c), 1.0 - fract(c)) * cs;
    float j = max(lpL(e2.x, 0.01, fa.x), lpL(e2.y, 0.01, fa.y));
    alb *= (0.92 + 0.14 * tsH2(ci + seed)) * (0.92 + 0.16 * M1.r) * (1.0 - 0.7 * j);
    alb *= 1.0 - 0.15 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 4.0, wq.y / 10.0), dx / 6.0, dy / 6.0).g) * side;
    ao *= 1.0 - 0.5 * j; bmp = (vec2(tsH2(ci), tsH2(ci + 7.0)) - 0.5) * 0.05;
  }
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  lpForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.8, 1.0, rim), form) * mix(1.0, ao, 0.35);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';
const f3 = (v: number) => v.toFixed(3);

/** `tint` colours the baked light and `gain` scales it. */
export function nightShader(src: string, tint: [number, number, number], gain: number): string {
  src = leapShader(src);
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a || !src.includes('float lpForm')) return src;
  const i = a + FROM.length;
  const own = `
if (code > 255.5 && code < ${END - 0.5}) {
  pid = 31;
  vec3 lnC = vec3(${tint.map(f3).join(', ')}) * ${f3(gain)};
  lnOwn = alb * lnC * vLit.x * uNight * ao * (1.0 + clamp(bmp.y + bmp.x * 0.5, -0.6, 0.6) * 0.5) * (1.0 - 0.55 * met) * mix(1.0, min(lpForm, snForm), 0.6);
}
`;
  const out = src.slice(0, main) + HEAD + src.slice(main, i) + `\nif (code > ${B - 0.5} && code < ${END - 0.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + own + src.slice(b);
  return out.replace(LIT, () => `reflectedLight.directDiffuse += lnOwn * uInv;\n  ${LIT}`);
}
