// Surfaces of the branch dressing, spliced into the kit's prop shader so they add no program.
// Codes 448–495 borrow the stunt and launch patterns (256–303) and mark them as ours, so the light baked from
// our own fittings reaches only our geometry. Codes 496–511 are patterns of our own.
// vExt.zw = (water level, seed) and vMat.w one value per pattern, as in the stunt patterns.
import { leapShader } from '../leap/shader';
import { stuntShader } from '../stunts/shader';

export const SHIFT = 192;
const B = 496, END = 512;
export const X = { hull: B, stone: B + 1, sand: B + 3, slabs: B + 5, rope: B + 9, soil: B + 10, render: B + 11 } as const;

const HEAD = /* glsl */ `
float brForm = 1.0, brSpec = 1.0;
vec3 brOwn = vec3(0.0);
`;

const LIB = /* glsl */ `
SnS brStone(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_GRANITE_GRAIN, m, dx, dy, 1.5); }
SnS brCast(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_CAST_STONE, m, dx, dy, 1.2); }
SnS brSoil(vec2 m, vec2 dx, vec2 dy) { return snTap(PBR_SOIL, m, dx, dy, 1.0); }
`;
const NOLIB = /* glsl */ `
#define brStone snGrit
#define brCast snConc
#define brSoil snGrit
`;

const BODY = /* glsl */ `
  int id = int(code) - ${B}; emode = 0;
  vec2 dx = dFdx(uv), dy = dFdy(uv), fa = abs(dx) + abs(dy) + 1e-4;
  float fp = sqrt(length(dx) * length(dy)) + 1e-4, par = vMat.w, seed = vExt.w;
  vec3 nV = normalize(vNormal), nW = (vec4(nV, 0.0) * viewMatrix).xyz;
  float up = nW.y, side = 1.0 - smoothstep(0.5, 0.8, abs(up));
  vec2 wq = uv + seed * 6.13;
  vec4 M1 = textureGrad(uMacro, wq / 9.0, dx / 9.0, dy / 9.0), M2 = textureGrad(uMacro, wq / 2.3 + 0.37, dx / 2.3, dy / 2.3);
  float form = 1.0, mid = 1.0 - smoothstep(0.03, 0.12, fp);
  if (id == 0) {
    // Welded barge plating: dished plates, scraped paint, rust runs and sand dust at the foot. par scales the rust.
    vec2 cs = vec2(2.4, 1.2), c = uv / cs + vec2(mod(floor(uv.y / 1.2), 2.0) * 0.5, 0.0), ci = floor(c), f = c - ci;
    float h = tsH2(ci + seed);
    vec2 e2 = min(f, 1.0 - f) * cs;
    float j = max(snL(e2.x, 0.012, fa.x), snL(e2.y, 0.012, fa.y));
    SnS s = snMetal(wq + h * 3.0, dx, dy);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.7) * (0.86 + 0.26 * h) * (0.85 + 0.3 * M1.r);
    float runs = textureGrad(uMacro, vec2(wq.x / 3.0, wq.y / 7.0), dx / 3.0, dy / 7.0).g;
    float blot = smoothstep(0.5, 0.8, M1.a * 0.6 + M2.r * 0.5 + (h - 0.5) * 0.25);
    float rust = clamp((smoothstep(0.6, 0.9, runs) * 0.5 * side + blot * 0.8 + (1.0 - smoothstep(0.0, 0.08, min(e2.x, e2.y))) * 0.35) * par, 0.0, 0.9);
    vec3 rc = mix(vec3(0.13, 0.055, 0.025), vec3(0.26, 0.11, 0.04), M2.a) * (0.8 + 0.4 * s.rel.r);
    alb = mix(alb, rc, rust);
    alb = mix(alb, vec3(0.36, 0.3, 0.22), (1.0 - smoothstep(0.0, 0.5 + 0.5 * M1.r, uv.y)) * side * 0.45);
    alb *= 1.0 - 0.45 * j;
    bmp = (f - 0.5) * 0.35 * mid + s.n * 0.8 + (M2.rg - 0.5) * 0.5;
    rgh = clamp(rgh + rust * 0.3 + s.r, 0.4, 1.0); met *= 1.0 - rust;
  } else if (id == 1) {
    // Coursed stone. par is the course height; 0 draws one dressed block.
    float ch = par > 0.05 ? par : 0.0, h = fract(seed * 0.731), j = 0.0;
    vec2 q = wq;
    if (ch > 0.0) {
      float row = floor(uv.y / ch), rh = tsH2(vec2(row, seed)), bl = ch * (1.8 + rh);
      vec2 c = vec2(uv.x / bl + rh * 5.0, uv.y / ch), ci = floor(c), f = c - ci, cs = vec2(bl, ch);
      h = tsH2(ci + seed);
      vec2 e2 = min(f, 1.0 - f) * cs;
      j = max(snL(e2.x, 0.01, fa.x), snL(e2.y, 0.01, fa.y));
      bmp = (1.0 - smoothstep(vec2(0.0), vec2(0.04), e2)) * sign(f - 0.5) * 0.9 * mid;
      q = uv + h * 9.0;
    }
    SnS s = brStone(q, dx, dy), c2 = brCast(q * 0.8, dx * 0.8, dy * 0.8);
    float tone = dot(s.rel, vec3(0.333)) * dot(c2.rel, vec3(0.333)) * (0.84 + 0.3 * h) * (0.9 + 0.2 * M1.r);
    alb *= tone * mix(vec3(1.04, 1.0, 0.95), vec3(0.96, 1.0, 1.04), fract(h * 7.3));
    alb *= 1.0 - 0.6 * j; ao *= 1.0 - 0.5 * j;
    alb *= mix(vec3(0.72, 0.72, 0.66), vec3(1.0), smoothstep(0.0, 0.25 + 0.2 * M1.a, uv.y + (1.0 - side)));
    bmp += s.n + c2.n * 0.7; rgh = clamp(rgh + c2.r, 0.6, 1.0); brSpec = 0.6;
  } else if (id == 3) {
    // Loose sand.
    vec2 q = vW.xz + vW.y * 0.7, qx = dFdx(q), qy = dFdy(q);
    SnS s = brSoil(q * 1.3, qx * 1.3, qy * 1.3);
    float rip = sin(q.x * 9.0 + q.y * 4.0 + M1.r * 14.0) * mid;
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.6) * (0.88 + 0.24 * M1.r) * (1.0 + rip * 0.04);
    bmp = s.n + vec2(rip * 0.3, 0.0); rgh = 0.95; brSpec = 0.3; form = 0.6;
  } else if (id == 5) {
    // Paving slabs in running bond; par is the slab depth.
    float ch = par > 0.1 ? par : 0.6, row = floor(uv.y / ch), bl = ch * 1.5;
    vec2 c = vec2(uv.x / bl + mod(row, 2.0) * 0.5, uv.y / ch), ci = floor(c), f = c - ci, cs = vec2(bl, ch);
    float h = tsH2(ci + seed); vec2 e2 = min(f, 1.0 - f) * cs;
    float j = max(snL(e2.x, 0.008, fa.x), snL(e2.y, 0.008, fa.y));
    SnS s = brStone(uv + h * 7.0, dx, dy);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.8) * (0.9 + 0.18 * h) * (0.88 + 0.22 * M1.r) * (1.0 - 0.5 * j);
    bmp = s.n * 0.7; ao *= 1.0 - 0.4 * j; rgh = 0.8; brSpec = 0.6;
  } else if (id == 9) {
    // Laid rope.
    float tw = sin((uv.x * 3.0 + uv.y) * 60.0) * (1.0 - smoothstep(0.01, 0.03, fp));
    alb *= (0.85 + 0.15 * tw) * (0.85 + 0.3 * M2.r); bmp = vec2(tw, tw) * 0.6; rgh = 0.95; brSpec = 0.3;
  } else if (id == 10) {
    vec2 q = vW.xz, qx = dFdx(q), qy = dFdy(q);
    SnS s = brSoil(q, qx, qy);
    alb *= s.rel * (0.85 + 0.3 * M1.r); bmp = s.n; rgh = 1.0; brSpec = 0.3;
  } else {
    // Painted render with soft weathering.
    SnS s = brCast(wq, dx, dy);
    alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.5) * (0.92 + 0.14 * M1.r);
    alb *= 1.0 - 0.15 * smoothstep(0.55, 0.9, textureGrad(uMacro, vec2(wq.x / 4.0, wq.y / 9.0), dx / 6.0, dy / 6.0).g) * side;
    bmp = s.n * 0.6; rgh = 0.85; brSpec = 0.5;
  }
  if (vExt.z > -500.0) {
    float hW = vW.y - vExt.z, wet = 1.0 - smoothstep(0.05, 0.4 + 0.3 * M1.r, hW + (M2.a - 0.5) * 0.2);
    alb = mix(alb * (1.0 - 0.4 * wet), vec3(0.04, 0.05, 0.028), (1.0 - smoothstep(0.0, 0.14, hW + (M2.a - 0.5) * 0.12)) * 0.7);
    rgh = mix(rgh, 0.45, wet);
  }
  float rim = smoothstep(0.0, 0.8, abs(dot(nV, normalize(vViewPosition))));
  brForm = mix(1.0, mix(0.55, 1.08, smoothstep(-0.8, 0.7, up)) * mix(0.8, 1.0, rim), form) * mix(1.0, ao, 0.35);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
`;

const FROM = 'vec4 mac2f = vec4(0.5);', TO = 'if (emode > 0) {', LIT = 'vec3 Vv = normalize(vViewPosition);', OUT = 'diffuseColor = vec4(alb, alpha);';
const f3 = (v: number) => v.toFixed(3);

export interface Glow { tint: [number, number, number]; gain: number }

/** Adds the branch patterns. `glow` lights them from vLit.x after dark; without it they take the kit's fill. */
export function branchShader(src: string, glow: Glow | null): string {
  if (!src.includes('float snForm')) src = stuntShader(src).replace('if (code > 255.5) {', 'if (code > 255.5 && code < 287.5) {');
  if (!src.includes('float lpForm')) src = leapShader(src);
  const a = src.indexOf(FROM), b = src.indexOf(TO), main = src.search(/void main\s*\(\s*\)/);
  if (a < 0 || b < a || main < 0 || main > a || !src.includes('float lpForm')) return src;
  const lib = src.includes('SnS snTap(') && src.includes('PBR_GRANITE_GRAIN') && src.includes('PBR_SOIL') && src.includes('PBR_CAST_STONE');
  const i = a + FROM.length;
  const pre = `
bool brMine = code > 447.5 && code < ${END - 0.5};
if (brMine) { if (code < ${B - 0.5}) code -= ${SHIFT}.0; pid = 31; emode = 0; }
`;
  const own = glow ? `
if (brMine) {
  brOwn = alb * vec3(${glow.tint.map(f3).join(', ')}) * ${f3(glow.gain)} * vLit.x * uNight * ao * (1.0 + clamp(bmp.y + bmp.x * 0.5, -0.6, 0.6) * 0.5) * (1.0 - 0.55 * met) * mix(1.0, min(min(lpForm, snForm), brForm), 0.6);
}
` : '';
  let out = src.slice(0, main) + HEAD + (lib ? LIB : NOLIB) + src.slice(main, i) + pre + `if (code > ${B - 0.5} && code < ${END - 0.5}) {${BODY}} else {\n` + src.slice(i, b) + '\n}\n' + own + src.slice(b);
  if (glow) out = out.replace(OUT, `if (brOwn.r + brOwn.g + brOwn.b > 0.0) fillK = 0.0;\n${OUT}`);
  return out.replace(LIT, () => `reflectedLight.directDiffuse = reflectedLight.directDiffuse * brForm + brOwn * uInv; reflectedLight.indirectDiffuse *= brForm; reflectedLight.directSpecular *= brForm * brSpec; reflectedLight.indirectSpecular *= brForm * brSpec;\n  ${LIT}`);
}
