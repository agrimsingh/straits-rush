// A few more surface patterns for launch hardware, spliced ahead of the stunt patterns in the kit's prop shader.
// vExt.xy is the panel size (0 when the face has none), vExt.w a seed and vMat.w one value per pattern.
import { stuntShader } from '../stunts/shader';

// Codes 288 to 319; later splices into the same shader start at 320.
const B = 288, END = 320;
export const L = { block: B, rib: B + 1, led: B + 2, skin: B + 3, ply: B + 4, glass: B + 5, chase: B + 6 } as const;

const HEAD = /* glsl */ `
float lpForm = 1.0, lpSpec = 1.0;
float lpL(float d, float w, float f) { return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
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
    // Moulded energy block: chalked polyethylene, road film at the foot, rubber scuffs at bumper height.
    float lum = dot(alb, vec3(0.333));
    alb = mix(alb, vec3(lum) * 1.05 + 0.01, 0.18 * M1.r) * (0.9 + 0.18 * M2.a) * (1.0 + grain * 0.15);
    float low = (1.0 - smoothstep(0.0, 0.3 + 0.25 * M1.a, uv.y)) * side;
    alb = mix(alb, vec3(0.13, 0.115, 0.1), low * 0.5);
    float sc = tsScuff(wq, 2.6, 0.42, 0.22, 0.05, 0.55, seed) * side;
    alb = mix(alb, vec3(0.03), sc * 0.65);
    if (par > 0.01) {
      // Grooves drawn in the shader for the far level.
      float g = lpL((fract(uv.y / par) - 0.5) * par, 0.025, fa.y) * side * step(0.2, uv.y) * step(uv.y, 1.0);
      alb *= 1.0 - 0.55 * g; ao *= 1.0 - 0.5 * g;
    }
    rgh = clamp(rgh + (M1.r - 0.5) * 0.25 + low * 0.2, 0.35, 1.0);
    lpSpec = 0.7;
  } else if (id == 1) {
    // Profiled steel cladding; par is the rib pitch.
    float p = par > 0.02 ? par : 0.2, f = fract(uv.x / p), k = 1.0 - smoothstep(p * 0.15, p * 0.6, fa.x);
    float r = smoothstep(0.1, 0.3, f) - smoothstep(0.6, 0.8, f);
    float sl = (smoothstep(0.1, 0.2, f) - smoothstep(0.2, 0.3, f)) - (smoothstep(0.6, 0.7, f) - smoothstep(0.7, 0.8, f));
    bmp.x = sl * 1.4 * k;
    alb *= mix(0.92, 0.78 + 0.3 * r - 0.25 * sl, k) * (0.9 + 0.2 * M1.r);
    ao *= mix(0.95, 0.75 + 0.25 * r, k);
    alb *= 1.0 - 0.2 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 4.0, wq.y / 10.0), dx / 6.0, dy / 6.0).g) * side;
    rgh = clamp(rgh + (M2.a - 0.5) * 0.2, 0.3, 1.0);
  } else if (id == 2) {
    // LED strip that reads by day.
    float dots = mix(0.7 + 0.5 * step(0.3, fract((uv.x + uv.y) / 0.08)), 1.0, smoothstep(0.01, 0.04, fp));
    alb = vColor.rgb * 0.35; rgh = 0.35;
    em = vColor.rgb * par * dots * mix(0.75, 1.0, uNight); form = 0.0;
  } else if (id == 3) {
    // Tensioned printed vinyl: creases from the corners, a hem and eyelets. par > 0.5 adds a dark lower band.
    if (par > 0.5 && pan) alb = mix(alb, vec3(0.035, 0.04, 0.05), step(uv.y, sz.y * 0.22));
    vec2 q = pan ? uv / sz : fract(uv / 3.0);
    float cr = sin((q.x * 9.0 + q.y * 5.0) + M1.r * 5.0) * 0.5 + sin(q.x * 23.0 - q.y * 7.0 + M2.r * 4.0) * 0.25;
    float near = 1.0 - smoothstep(0.0, 1.2, edge);
    bmp = vec2(cr, cr * 0.6) * (0.12 + 0.3 * near);
    alb *= (0.93 + 0.1 * M1.r + 0.04 * cr) * (1.0 + grain * 0.12) * mix(0.75, 1.0, smoothstep(0.03, 0.06, edge));
    alb *= 1.0 - 0.12 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 5.0, wq.y / 9.0), dx / 6.0, dy / 6.0).g);
    vec2 ey = vec2((fract(uv.x / 0.5) - 0.5) * 0.5, pe.y - 0.04);
    alb = mix(alb, vec3(0.35), (1.0 - smoothstep(0.01, 0.018, length(ey))) * (1.0 - smoothstep(0.01, 0.03, fp)));
    rgh = 0.8; form = 0.6; lpSpec = 0.5;
  } else if (id == 4) {
    // Film-faced plywood sheets, 2.44 x 1.22 m, with screw rows.
    vec2 cs = vec2(2.44, 1.22), c = uv / cs, ci = floor(c), f = c - ci;
    float h = tsH2(ci + seed);
    vec2 e2 = min(f, 1.0 - f) * cs;
    float j = max(lpL(e2.x, 0.008, fa.x), lpL(e2.y, 0.008, fa.y));
    float gr = textureGrad(uMacro, vec2(uv.x / 6.0, uv.y / 0.7) + h, dx / 2.0, dy / 2.0).g;
    alb *= (0.88 + 0.22 * h) * (0.9 + 0.2 * gr) * (1.0 + grain * 0.2) * (1.0 - 0.7 * j);
    ao *= 1.0 - 0.5 * j;
    bmp = (vec2(h, fract(h * 7.0)) - 0.5) * 0.08;
    float sc = 1.0 - smoothstep(0.006, 0.012, length(vec2((fract(uv.x / 0.3) - 0.5) * 0.3, e2.y - 0.05)));
    alb *= 1.0 - 0.6 * sc * (1.0 - smoothstep(0.005, 0.015, fp));
    lpSpec = 0.6;
  } else if (id == 5) {
    // Dark glazing of cabins.
    alb *= 0.8 + 0.4 * M1.r; rgh = 0.12; met = 0.6; form = 0.3;
    em = vec3(0.9, 0.75, 0.55) * par * uNight;
  } else {
    // Chasing chevrons along +u on a dark board.
    float p = max(sz.y, 0.3) * 0.9, ca = abs(uv.y - sz.y * 0.5);
    float y = uv.x + ca * 0.9, d = (fract(y / p) - 0.5) * p;
    float a = lpL(d, p * 0.2, fp) * clamp((sz.y * 0.4 - ca) / fa.y + 0.5, 0.0, 1.0);
    float run = 0.7 + 0.3 * smoothstep(0.2, 0.8, fract(floor(y / p) / 4.0 - uTime * 1.2));
    alb = mix(vec3(0.03), vColor.rgb * 0.6, a); rgh = 0.5; retro = 0.4 * a;
    em = vColor.rgb * a * par * run * mix(0.6, 1.0, uNight); form = 0.4;
  }
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  lpForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.8, 1.0, rim), form) * mix(1.0, ao, 0.35);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);';

export function leapShader(src: string): string {
  // Borrowed stunt patterns go in after other splices, so they must leave those splices their codes.
  if (!src.includes('float snForm')) src = stuntShader(src).replace('if (code > 255.5) {', `if (code > 255.5 && code < ${END - 0.5}) {`);
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a) return src;
  const i = a + FROM.length;
  const out = src.slice(0, main) + HEAD + src.slice(main, i) + `\nif (code > ${B - 0.5} && code < ${END - 0.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + src.slice(b);
  return out.replace(LIT, () => `reflectedLight.directDiffuse *= lpForm; reflectedLight.indirectDiffuse *= lpForm; reflectedLight.directSpecular *= lpForm * lpSpec; reflectedLight.indirectSpecular *= lpForm * lpSpec;\n  ${LIT}`);
}
