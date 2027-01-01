// Daytime correction of Asia Square's tower glass and bars, measured on recent photographs.
// The glass keeps the reflections of the shared curtain wall, lifts them toward mirrored sky up close
// and deepens them to navy from across the bay. The bars sit a measured step above the glass.
import { HX, HZ, TOWERS } from './plan';

const g = (v: number) => v.toFixed(3);

export const FIX_PARS = /* glsl */`
// Levels are in the units of afShow, where 0.04 is mid-tone glass on screen.
const vec3 AX_NEAR = vec3(0.58, 1.05, 1.65), AX_FAR = vec3(0.5, 0.95, 2.4);
// Mirrored neighbours on one tower face: a tall mass on one side and a lower one opposite. x cover, y tone.
vec2 axMass(vec2 p, float fs, float e, float lift) {
  float x = fs > 0.5 ? 1.0 - p.x : p.x;
  float j = fract(fs * 7.31);
  float edge = 0.42 + 0.16 * j + (p.y - 20.0) * 0.0012;
  float top1 = 70.0 + 30.0 * j - 45.0 * x + lift;
  float a = qIn(x, -1.0, edge, e / 60.0) * qIn(p.y, -100.0, top1, e);
  float top2 = 38.0 + 14.0 * j + 20.0 * (x - 0.6) + lift;
  float b = qIn(x, 0.68 + 0.1 * j, 2.0, e / 60.0) * qIn(p.y, -100.0, top2, e);
  float corner = edge - 0.14;
  float tone = mix(0.8, 1.25, smoothstep(corner - e / 60.0, corner + e / 60.0, x));
  tone *= 0.88 + 0.2 * qCov(p.y / 3.7, 0.3, 1.0, e / 3.7);
  return vec2(max(a, b), mix(1.05, tone, a));
}
float axCap(float l, float cap) { float k = cap * 0.6, s = cap - k; return l > k ? k + s * (1.0 - exp(-(l - k) / s)) : l; }
`;

/** Branch of the lit block in asia-square-fit.ts for tower glass (1), white bars (2) and grey bars (3). */
export const FIX_LIT = /* glsl */`
if (afKind <= 3) {
  float cz = lp.y < 0.0 ? ${g(TOWERS[0].cz)} : ${g(TOWERS[1].cz)};
  float flr = lp.y < 0.0 ? ${g(TOWERS[0].floor)} : ${g(TOWERS[1].floor)};
  vec2 rel = lp - vec2(0.0, cz);
  float half_ = abs(ln.x) > 0.5 ? ${g(HZ)} : ${g(HX)};
  float across = dot(rel, vec2(ln.y, -ln.x)) / (2.0 * half_) + 0.5;
  float fs = lmH(vec2(side, cz));
  float far = smoothstep(380.0, 600.0, distance(vLmWorld, cameraPosition));
  float dl = max(afL(D), 1e-4);
  vec3 ch = D / dl;
  vec3 X;
  if (afKind == 1) {
    vec2 cell = vec2(1.5, flr), gq = uv / cell, w = fw / cell, id = floor(gq);
    float aa = 1.0 - smoothstep(0.3, 0.9, w.x);
    float r1 = lmH(id + 3.7), r2 = lmH(id + 8.1);
    // gain and contrast about mid tone, near and far
    float l = 0.04 * mix(1.75, 0.35, far) * pow(dl / 0.04, mix(0.65, 0.7, far));
    // mirrored neighbours: dark masses low on each face, sky above
    vec2 mp = vec2(across + se.x * 0.06, hgt) + (vec2(r1, r2) - 0.5) * vec2(0.008, 0.6) * aa;
    vec2 mm = axMass(mp, fs, max(fw.x, fw.y) * 1.5 + 0.2, -5.0);
    l *= mix(1.0, mix(1.4, 0.58 * mm.y, mm.x), 0.9 * (1.0 - 0.7 * far));
    l *= 1.0 + 0.5 * (smoothstep(20.0, 160.0, hgt) - 0.35) * (1.0 - far);
    float cloud = lmN(vec2(across * 2.2 + fs * 20.0, hgt / 22.0)) * 0.65 + lmN(vec2(across * 6.0 + fs * 9.0, hgt / 8.0)) * 0.35;
    l *= mix(0.8 + 0.4 * cloud, 1.0, mm.x);
    l *= 1.0 + (r1 - 0.5) * 0.16 * aa;
    l = axCap(l, 0.115);
    // roller blinds and rooms behind the glass show most where it mirrors something dark
    float run_ = floor((id.x + floor(lmH(vec2(id.y, 1.3)) * 5.0)) / 3.0);
    float fl = lmH(vec2(id.y, floor(uv.x / 37.5) + 0.7));
    float rr = lmH(vec2(run_, id.y) + 2.1);
    float drop = step(rr * 0.7 + fl * 0.3, 0.5) * (0.25 + 0.6 * lmH(vec2(run_, id.y) + 6.6) + (r1 - 0.5) * 0.2);
    float blind = qIn(fract(gq.y), 0.85 - drop * 0.7, 0.85, w.y) * step(0.01, drop);
    blind = mix(0.19, blind, aa);
    vec2 gc = vec2(mod(id.x, 12.0), floor(fl * 4.0));
    float vy = clamp((fract(gq.y) - 0.15) / 0.7, 0.0, 1.0);
    float det = clamp(afL(afTex(AF_GLASS, (gc + vec2(0.06 + 0.88 * fract(gq.x), 0.05 + 0.9 * vy)) / vec2(12.0, 4.0), w / vec2(12.0, 2.8))), 0.6, 1.6);
    float see = (1.0 - smoothstep(0.03, 0.1, l)) * (1.0 - far);
    l *= mix(1.0, det, 0.5 * aa * see);
    l += 0.04 * blind * (0.25 + 0.75 * see);
    l *= 1.0 - 0.3 * qCov(gq.y, -0.15, 0.15, w.y);
    l = mix(l, l * 0.8 + 0.016, qCov(gq.x, -0.035, 0.035, w.x) * 0.5);
    vec3 T = mix(AX_NEAR, AX_FAR, far);
    // bright mirrored sky is paler than dark glass
    vec3 t = mix(T, vec3(1.0), 0.12 * smoothstep(0.04, 0.14, l));
    X = l * mix(ch, t / afL(t), mix(0.8, 0.9, far));
  } else {
    bool wh = afKind == 2;
    float piv = wh ? 0.2 : 0.1;
    // even out the light across faces and cap the brightest bars
    float l = piv * pow(dl / piv, 0.5) * (wh ? 1.25 : 1.0) * mix(1.0, 0.9, far);
    l = axCap(l, mix(0.55, 0.28, far) * (wh ? 1.0 : 0.6));
    X = l * mix(ch, vec3(1.0), 0.3) * mix(vec3(1.0), vec3(0.92, 1.0, 1.15), far);
  }
  O = X;
}
`;
