// One extended kit material for the whole building: coursed render, painted joinery, recessed glazing,
// the per-window uplights seen in night photographs, and the distant facade pattern.
import { extendUber, surface, type BakeSurface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BALC, BASE, CANOPY, EAVES, FL, FRAME, PAINT, SOFFIT, STOREY, type Hue } from './plan';

const f = (v: number) => v.toFixed(3);
const c = Math.cos(FRAME.rotationY).toFixed(5), s = Math.sin(FRAME.rotationY).toFixed(5);

const PARS = /* glsl */`
flat varying vec2 vOhK;
float ohLift = 0.0;
float ohSun = 1.0;
float ohForm = 0.0;
const vec3 OH_WARM = vec3(1.0, 0.58, 0.27);
const vec3 OH_LAMP = vec3(1.0, 0.86, 0.7);
float ohCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 q = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(q) * d + min(fract(q), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float ohIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float ohBox(vec2 p, vec2 a, vec2 b, float w) { return ohIn(p.x, a.x, b.x, w) * ohIn(p.y, a.y, b.y, w); }
float ohK() {
#ifdef SR_LIT
  return 1.1 / max(srExposure, 0.8);
#else
  return 0.8;
#endif
}
vec3 ohLocal(vec3 w) {
  vec3 p = w - vec3(${FRAME.origin.map(f).join(', ')});
  return vec3(p.x * ${c} - p.z * ${s}, p.y, p.x * ${s} + p.z * ${c});
}
// Height above the floor of the current storey.
float ohFloor(float y) {
  if (y < ${f(FL[1])}) return y;
  if (y < ${f(BASE)}) return y - ${f(FL[1])};
  if (y < ${f(FL[5])}) return mod(y - ${f(BASE)}, ${f(STOREY)});
  return y - ${f(FL[5])};
}
// Painted joinery reads brighter under its own fitting than its albedo suggests.
vec3 ohPaint(vec3 a) {
  float m = max(a.r, max(a.g, a.b));
  a = max(mix(vec3(dot(a, vec3(0.33))), a, 1.3), 0.0);
  return a * (0.5 / (m + 0.2)) + 0.004;
}
// Light from the fitting on each sill, grazing upward.
float ohUp(float h, float dx) {
  return (0.22 + 1.5 * exp(-max(h, 0.0) / 0.8)) * (1.0 - 0.4 * dx * dx);
}
// Spill of the window fittings and the fans on the piers. u is in bays, 0.5 at the bay centre.
float ohWash(float u, float y, float down) {
  float m = (fract(u) - 0.5) * 4.6, h = ohFloor(y);
  float vary = 0.85 + 0.3 * lmH(vec2(floor(u), floor(y / 3.7)));
  float pier = 2.3 - abs(m);
  float L;
  if (y < ${f(CANOPY)}) {
    L = 0.08 + 0.9 * exp(-(${f(CANOPY)} - y) / 1.5) + 1.3 * exp(-pier * pier * 2.0) * exp(-y / 2.0);
  } else if (y < ${f(BASE - 0.7)}) {
    L = 0.03 + 0.8 * exp(-max(h - 0.6, 0.0) / 1.4) * (1.0 - smoothstep(1.2, 2.3, abs(m))) * smoothstep(0.2, 0.8, h) + 0.6 * exp(-pier * pier / (0.15 + 0.12 * h)) * exp(-h / 2.0);
  } else {
    float fan = exp(-pier * pier / (0.1 + 0.1 * h)) * (0.12 + 1.3 * exp(-h / 1.2));
    float spill = 0.3 * exp(-max(h - 0.7, 0.0) / 1.0) * smoothstep(0.3, 0.9, h) * (1.0 - smoothstep(1.0, 1.9, abs(m)));
    L = 0.02 + 0.5 * fan + spill;
  }
  L *= vary;
  // Fittings wash the undersides of the overhangs.
  float under = y > ${f(BALC - 0.3)} && y < ${f(SOFFIT + 0.3)} ? 1.2 : 0.4;
  return mix(L, under * (0.6 + 0.6 * exp(-m * m * 0.5)), down);
}
`;

const CODE = /* glsl */`
int kind = int(lmU0.x + 0.5);
vec3 P = ohLocal(vLmWorld);
vec3 N = lmWorldN;
vec2 q = vLmUv;
vec2 fw = max(fwidth(q), vec2(1e-4));
float px = max(max(length(dFdx(P)), length(dFdy(P))) * 0.7, 1e-3);
float near = 1.0 - smoothstep(0.015, 0.06, px);
float wallK = 1.0 - smoothstep(0.5, 0.8, abs(N.y));
float down = smoothstep(0.3, 0.8, -N.y);
vec3 V = normalize(vViewPosition);
vec3 wt = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-5, 0.0, 0.0));
vec3 tg = mat3(viewMatrix) * wt, bt = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
vec3 rd = vec3(dot(-V, tg), dot(-V, bt), max(dot(V, lmN0), 0.2));
// Key light in the facade frame, for shadows the distant cascades cannot resolve.
vec3 sd = vec3(0.0, 0.0, -1.0);
#if defined(SR_LIT)
if (srBound) { vec3 sl = normalize(mat3(viewMatrix) * srLightDir); sd = vec3(dot(sl, tg), dot(sl, bt), dot(sl, lmN0)); }
#elif NUM_DIR_LIGHTS > 0
{ vec3 sl = directionalLights[0].direction; sd = vec3(dot(sl, tg), dot(sl, bt), dot(sl, lmN0)); }
#endif
vec3 alb = diffuseColor.rgb;
float rough = roughnessFactor, metal = metalnessFactor;
vec2 bump = vec2(0.0);
vec3 emit = vec3(0.0);
float nk = uLmNight * uLmGlow * ohK();
totalEmissiveRadiance = vec3(0.0);

if (kind == 1) {
  // Render and cast stone. lmU0.y skin, .z weathering, .w light gain; lmU1.x lift, .y skin scale.
  int skin = int(lmU0.y + 0.5);
  float wth = lmU0.z;
  float along = P.x + P.z;
  vec2 wq = vec2(along, P.y);
  float big = lmN(wq * vec2(0.16, 0.22));
  float mid = lmN(wq * 1.3 + 3.0);
  alb *= 1.0 + ((big - 0.5) * 0.10 + (mid - 0.5) * 0.05) * wth;
  rough += (big - 0.5) * 0.16 + (mid - 0.5) * 0.08;
  float cav = 1.0;
  if (wallK > 0.5) {
    // Rain marks hang under each ledge; splash dirt sits at the foot.
    float below = P.y < ${f(BASE - 0.6)} ? ${f(BASE - 0.6)} - P.y : P.y < ${f(SOFFIT)} ? ${f(STOREY)} - ohFloor(P.y) : ${f(EAVES)} - P.y;
    float st = lmN(vec2(along * 2.6, P.y * 0.25)) * 0.65 + mix(0.5, lmN(vec2(along * 12.0, P.y * 0.7)), near) * 0.35;
    float dirt = smoothstep(0.5, 0.9, st) * (0.2 + 0.8 * exp(-max(below, 0.0) / 1.6)) * 0.55 + (1.0 - smoothstep(0.0, 1.6, P.y)) * (0.4 + 0.3 * big);
    alb = mix(alb, alb * vec3(0.68, 0.66, 0.62), clamp(dirt * wth, 0.0, 0.7));
    rough += dirt * 0.12;
  } else if (N.y > 0.5) {
    alb *= 1.0 - 0.14 * wth * (0.5 + mid);
  }
  if (skin == 1 && wallK > 0.5) { // fine ashlar joints
    vec2 cs = vec2(0.95, 0.42), g = wq / cs;
    g.x += mod(floor(g.y), 2.0) * 0.5;
    float j = max(ohCov(g.x, -0.008, 0.008, px / cs.x), ohCov(g.y, -0.018, 0.018, px / cs.y));
    alb *= (1.0 - 0.16 * j) * (0.98 + 0.04 * lmH(floor(g)));
    cav *= 1.0 - 0.3 * j;
    vec2 e = fract(g) - 0.5;
    bump += sign(e) * smoothstep(0.94, 1.0, abs(e) * 2.0) * 0.3 * near;
  } else if (skin == 2 && wallK > 0.5) { // channelled rustication
    float per = 0.55, cy = P.y / per, fy = fract(cy), dy = fy < 0.5 ? fy : fy - 1.0;
    float j = ohCov(cy, -0.06, 0.06, px / per), aa = 1.0 - smoothstep(0.1, 0.3, px / per);
    alb *= (1.0 - 0.4 * j) * mix(1.0, 0.94 + 0.08 * fy, aa);
    cav *= 1.0 - 0.55 * j;
    bump.y += -sign(dy) * (1.0 - smoothstep(0.04, 0.18, abs(dy))) * 0.8 * aa;
  } else if (skin == 3 && wallK > 0.5) { // balustrade drawn on a strip, v in 0..0.5
    float gap = ohCov(q.x / 0.17, 0.55, 1.0, fw.x / 0.17) * ohIn(q.y, 0.1, 0.4, fw.y);
    alb *= 1.0 - 0.62 * gap; cav *= 1.0 - 0.6 * gap;
  } else if (skin == 4) { // coffered soffit
    vec2 g = q / 0.75;
    float k = ohCov(g.x, 0.15, 0.85, fw.x / 0.75) * ohCov(g.y, 0.15, 0.85, fw.y / 0.75);
    alb *= 1.0 - 0.12 * k; cav *= 1.0 - 0.2 * k;
  } else if (skin == 5 && wallK > 0.5) { // triglyph frieze
    float g = along / 1.15;
    float k = ohCov(g, 0.0, 0.36, px / 1.15) * ohCov(g * 8.0, 0.0, 0.4, px * 7.0);
    alb *= 1.0 - 0.35 * k; cav *= 1.0 - 0.4 * k;
  } else if (skin == 6 && wallK > 0.5) { // dentils at distance
    float k = ohCov(along / 0.3, 0.0, 0.5, px / 0.3);
    alb *= 1.0 - 0.35 * k; cav *= 1.0 - 0.5 * k;
  } else if (skin == 7 && wallK > 0.5) { // banded granite of the rebuilt block
    float k = ohCov(P.y / 2.4, 0.0, 0.36, px / 2.4);
    alb = mix(alb, t2.rgb * (0.9 + 0.2 * mid), k);
    rough = mix(rough, 0.35, k);
  }
#if LM_TIER >= 2
  if (near > 0.0) {
    vec2 g = (wallK > 0.5 ? wq : P.xz) * 38.0;
    bump += (vec2(lmN(g), lmN(g + 7.0)) - 0.5) * 0.1 * near;
    rough += (lmN(g * 0.25) - 0.5) * 0.14 * near;
  }
#endif
  lmOcc *= cav;
  ohLift = lmU1.x;
  vec2 nl = vec2(N.x * ${c} - N.z * ${s}, N.x * ${s} + N.z * ${c});
  ohForm = mix(0.8, 1.0, smoothstep(-0.8, 0.6, N.y)) * (1.0 - wallK * 0.22 * smoothstep(0.3, 0.9, -nl.x));
  // Cast shadow of the overhang above recessed storeys (lmU1.z = depth).
  if (lmU1.z > 0.0 && wallK > 0.5 && sd.z > 0.05 && sd.y > 0.0) {
    float top = P.y < ${f(SOFFIT)} ? ${f(SOFFIT)} : 99.0;
    float drop = lmU1.z * sd.y / max(sd.z, 0.1);
    ohSun = 1.0 - 0.85 * smoothstep(top - drop - 0.08, top - drop + 0.08, P.y);
  }
  if (uLmNight > 0.001 && lmU0.w > 0.0) {
    float L = ohWash(vLmInfo.z, P.y, down) * vLmInfo.y * lmU0.w;
    L *= 1.0 - 0.8 * smoothstep(0.5, 0.9, N.y);
    L *= clamp(1.0 - bump.y * 0.8, 0.6, 1.5);
    if (lmBakeOn > 0.0) {
      float lb = max(dot(lmBakeLight, vec3(0.4, 0.45, 0.15)) - 0.03, 0.0) * lmU0.w;
      L = mix(L, L * 0.8 + lb * 0.35, lmBakeOn);
    }
    emit = alb * OH_WARM * L * cav;
  }
} else if (kind == 2) {
  // One window. vOhK.x = width and height in 5 cm steps, vOhK.y = type * 256 + seed. lmU0.y gain, .z recess depth.
  float pk = floor(vOhK.x + 0.5), kk = floor(vOhK.y + 0.5);
  vec2 size = max(vec2(mod(pk, 256.0), floor(pk / 256.0)) * 0.05, vec2(0.3));
  int type = int(floor(kk / 256.0));
  float id = mod(kk, 256.0);
  float r1 = lmH(vec2(id, 3.1)), r2 = lmH(vec2(id, 7.7)), r3 = lmH(vec2(id, 12.9));
  float w = max(fw.x, fw.y) * 0.8;
  vec3 paint = vLmColor.rgb * (0.92 + 0.16 * r3);
  float arch = type == 1 ? size.x * 0.5 : 0.0;
  float spring = size.y - arch;
  float edge = type == 1 && q.y > spring ? arch - length(q - vec2(arch, spring)) : min(min(q.x, size.x - q.x), min(q.y, size.y - q.y));
  float tr = type == 1 ? spring : size.y * 0.7;
  float fr = 1.0 - ohIn(edge, 0.11, 99.0, w);
  fr = max(fr, ohIn(q.x, size.x * 0.5 - 0.05, size.x * 0.5 + 0.05, w));
  fr = max(fr, ohIn(q.y, tr - 0.08, tr + 0.08, w));
  if (type < 2) fr = max(fr, ohIn(q.y, tr * 0.72, tr * 0.72 + 0.05, w));
  if (type != 1) {
    // Georgian glazing bars in the fanlight.
    vec2 cs = vec2(size.x / 4.0, (size.y - tr) / 2.0);
    float bars = max(ohCov(q.x / cs.x, -0.02 / cs.x, 0.02 / cs.x, w / cs.x), ohCov((q.y - tr) / cs.y, -0.02 / cs.y, 0.02 / cs.y, w / cs.y));
    fr = max(fr, bars * step(tr, q.y));
  }
  float glass = 1.0 - fr;
  if (type == 2) { // closed louvred shutters with a glazed top light
    float leaf = step(q.y, tr);
    float top = ohBox(q, vec2(0.14, tr - 0.5), vec2(size.x - 0.14, tr - 0.14), w) * glass;
    float sl = ohCov(q.y / 0.07, 0.0, 0.4, w / 0.07) * ohBox(q, vec2(0.1), vec2(size.x - 0.1, tr - 0.62), w) * glass;
    paint *= 1.0 - 0.35 * sl;
    bump.y += (fract(q.y / 0.07) - 0.5) * 0.8 * near * leaf * glass;
    glass = mix(glass, top, leaf);
  } else if (type == 3) { // panelled door
    float top = ohBox(q, vec2(0.15, size.y - 0.55), vec2(size.x - 0.15, size.y - 0.15), w);
    float pan = ohCov(q.x / (size.x * 0.5), 0.2, 0.8, w * 2.0) * ohCov(q.y / 0.8, 0.15, 0.85, w);
    paint *= 1.0 - 0.18 * pan;
    glass = top;
  }
  // Room behind the glass.
  vec3 rs = vec3(size.x + 2.2, 3.4, 5.0);
  vec3 ro = vec3(clamp(vec2((q.x - size.x * 0.5) / rs.x + 0.5, (q.y + 0.8) / rs.y), 0.01, 0.99), 0.0);
  vec3 rr = rd / rs;
  vec3 tw = max((step(0.0, rr) - ro) / (rr + 1e-4), 0.0);
  float tt = min(tw.x, min(tw.y, tw.z));
  vec3 hp = ro + rr * tt;
  float room = tw.y <= tt ? (rr.y > 0.0 ? 0.9 : 0.3) : tw.z <= tt ? 0.55 : 0.4 + 0.3 * hp.y;
  room *= 1.0 - 0.5 * hp.z;
  float blindY = size.y * (1.0 - (r2 < 0.55 ? 0.4 + r2 * 1.1 : 0.0));
  float blind = step(blindY, q.y);
  vec3 inside = mix(vec3(0.06, 0.09, 0.09) * (0.5 + room), mix(vec3(0.16, 0.25, 0.25), paint * 0.7 + 0.07, 0.3) * (0.7 + 0.45 * r1), blind);
  // Sky and street caught in the panes.
  float fake = 1.0 - lmProbe;
  float sky = smoothstep(-0.1, 0.5, rd.y + 0.25 * (lmN(vec2(P.x + P.z, P.y) * 0.2) - 0.5));
  inside += vec3(0.05, 0.065, 0.075) * sky * fake * (1.0 - blind) * (1.0 - uLmNight);
  float head = 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.4, size.y - q.y));
  alb = mix(paint, inside, glass) * head;
  rough = mix(0.42 + 0.2 * r1, mix(0.07 + 0.08 * r3, 0.2, blind), glass);
  metal = mix(0.0, 0.35 * (1.0 - 0.8 * blind), glass);
  lmGlass = glass;
  lmOcc = mix(0.75, 1.0, smoothstep(0.0, 0.25, edge)) * head;
  ohLift = mix(0.8, 0.25, glass);
  if (lmU0.z > 0.0 && sd.z > 0.05) {
    vec2 o = q + sd.xy / max(sd.z, 0.15) * lmU0.z;
    float lit = ohBox(o, vec2(0.0), size, 0.04);
    ohSun = mix(0.2, 1.0, lit);
  }
  float L = ohUp(q.y, (q.x / size.x - 0.5) * 2.0) * lmU0.y * (0.85 + 0.3 * r1);
  vec3 roomL = mix(vec3(0.85, 1.0, 0.8), vec3(1.0, 0.8, 0.5), step(0.5, r3)) * (r1 < 0.5 ? 0.9 : 0.08) * (0.5 + room) + vec3(0.06) * exp(-q.y / 0.5);
  emit = mix(ohPaint(paint) * OH_LAMP * L * 1.5, roomL * lmU0.y * (0.4 + 0.6 * exp(-q.y / 1.6)), glass);
} else if (kind == 3) {
  // Open shutter leaf, uv in metres over 0.5 x 1.5.
  float w = max(fw.x, fw.y) * 0.8;
  vec3 paint = vLmColor.rgb;
  float inner = ohBox(q, vec2(0.07), vec2(0.43, 1.43), w);
  float top = ohBox(q, vec2(0.12, 1.15), vec2(0.38, 1.4), w);
  float sl = ohCov(q.y / 0.07, 0.0, 0.4, w / 0.07) * inner * step(q.y, 1.0);
  alb = mix(paint * (1.0 - 0.3 * sl), paint * 0.35, top * 0.6);
  bump.y += (fract(q.y / 0.07) - 0.5) * 0.9 * near * inner;
  rough = 0.45 + 0.15 * lmN(P.xy * 3.0);
  lmOcc = 1.0 - 0.3 * sl;
  ohLift = 0.9;
  emit = ohPaint(alb) * OH_LAMP * ohUp(q.y, 0.3) * lmU0.y * 1.2;
} else if (kind == 4) {
  // Distant bay. u in windows across the bay (0..n), v in metres above the floor.
  // vOhK.x = count + 8 * style, vOhK.y = window pitch in metres. lmU0.y gain.
  float pk = floor(vOhK.x + 0.5), n = mod(pk, 8.0), style = floor(pk / 8.0), pitch = vOhK.y;
  if (style > 7.5) { // repeated storeys on the skyline LOD
    style -= 8.0;
    q.y = ohFloor(q.y) + (P.y < ${f(FL[1])} ? -0.1 : P.y < ${f(BASE)} ? -0.15 : P.y < ${f(FL[3])} ? 0.4 : 0.0);
  }
  float w = max(fw.x * pitch, fwidth(P.y)) * 0.8;
  float cellI = floor(q.x);
  float cx = (fract(q.x) - 0.5) * pitch;
  float inRow = step(0.0, q.x) * step(q.x, n);
  float hw = min(0.6, pitch * 0.38), y0 = 0.85, y1 = 3.05;
  if (style == 3.0) { y0 = 1.0; y1 = 3.3; }
  float win = ohBox(vec2(cx, q.y), vec2(-hw, y0), vec2(hw, y1), w) * inRow;
  if (style == 2.0) {
    float sp = y1 - hw;
    win = min(win, max(step(q.y, sp), 1.0 - smoothstep(hw - w, hw + w, length(vec2(cx, q.y - sp)))));
  }
  float pane = ohBox(vec2(cx, q.y), vec2(-hw + 0.2, y0 + 0.1), vec2(hw - 0.2, y1 - 0.35), w) * (1.0 - ohIn(cx, -0.05, 0.05, w)) * win;
  if (style == 3.0) pane *= 0.25;
  float r1 = lmH(vec2(cellI + floor(P.x * 0.7 + P.z * 0.3), floor(P.y / 3.0)));
  vec3 wall = t2.rgb * (0.95 + 0.1 * lmN(vec2(P.x + P.z, P.y) * 0.3));
  float rail = style < 2.5 ? ohBox(vec2(cx, q.y), vec2(-hw, y0 - 0.5), vec2(hw, y0 - 0.08), w) * inRow * ohCov(cx / 0.2, 0.5, 1.0, w / 0.2) : 0.0;
  float band = ohIn(q.y, 0.0, 0.18, w) + ohIn(q.y, y1 + 0.1, y1 + 0.22, w) * inRow;
  if (style >= 3.0) band += ohCov(P.y / 0.55, -0.06, 0.06, w / 0.55) * 0.6;
  wall *= 1.0 - 0.45 * rail - 0.18 * clamp(band, 0.0, 1.0);
  // Shade gathered under the overhang and beside each pier.
  float shade = 1.0;
  if (style == 0.0) shade = mix(1.0, 0.72, smoothstep(1.5, 3.7, q.y)) * mix(0.8, 1.0, smoothstep(-0.3, 0.3, min(q.x, n - q.x)));
  vec3 paint = vLmColor.rgb;
  vec3 gl = mix(vec3(0.10, 0.15, 0.15), paint * 0.6 + 0.05, 0.3) * (0.7 + 0.6 * r1);
  alb = (mix(wall, paint, win) * (1.0 - pane) + gl * pane) * shade;
  rough = mix(0.8, mix(0.5, 0.2, pane), win);
  metal = 0.15 * pane;
  lmGlass = pane;
  lmOcc = mix(1.0, 0.8, win) * shade;
  ohLift = 0.8 * (win - pane) + 0.3 * pane + (style == 0.0 ? 0.2 * (1.0 - win) : 0.0);
  if (style == 0.0 && sd.z > 0.05 && sd.y > 0.0 && P.y < ${f(SOFFIT)}) {
    float drop = 1.5 * sd.y / max(sd.z, 0.1);
    ohSun = 1.0 - 0.85 * smoothstep(${f(SOFFIT)} - drop - 0.15, ${f(SOFFIT)} - drop + 0.15, P.y);
  }
  float L = ohUp(q.y - y0, cx / hw);
  float washL = (style == 3.0 ? 0.35 : 0.04 + 0.3 * exp(-max(q.y - 0.5, 0.0) / 1.2));
  vec3 e = wall * OH_WARM * washL * (1.0 - win) + ohPaint(paint) * OH_LAMP * L * 1.5 * (win - pane) + vec3(0.9, 0.95, 0.7) * (r1 < 0.5 ? 0.5 : 0.06) * pane;
  emit = e * lmU0.y;
} else if (kind == 5) {
  // Plain finishes: metal, stone, paving, roof. lmU0.y light, .z variation, .w pattern.
  int pat = int(lmU0.w + 0.5);
  vec2 wq = wallK > 0.5 ? vec2(P.x + P.z, P.y) : P.xz;
  float n1 = lmN(wq * 0.35), n2 = lmN(wq * 2.1 + 5.0);
  alb *= 1.0 + ((n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.4) * lmU0.z;
  rough += (n1 - 0.5) * 0.2 + (n2 - 0.5) * 0.1;
  if (pat == 1) { // roof membrane seams and ponding
    float seam = max(ohCov(P.x / 3.0, -0.01, 0.01, px / 3.0), ohCov(P.z / 6.0, -0.005, 0.005, px / 6.0));
    alb *= (1.0 - 0.2 * seam) * (0.9 + 0.15 * lmH(floor(P.xz / vec2(3.0, 6.0))));
    float pond = smoothstep(0.6, 0.8, lmN(P.xz * 0.18));
    alb *= 1.0 - 0.15 * pond; rough -= 0.25 * pond;
  } else if (pat == 2) { // paving slabs
    vec2 g = P.xz / vec2(0.9, 0.6);
    float j = max(ohCov(g.x, -0.012, 0.012, px / 0.9), ohCov(g.y, -0.018, 0.018, px / 0.6));
    alb *= (1.0 - 0.3 * j) * (0.94 + 0.12 * lmH(floor(g)));
  } else if (pat == 3) { // plant louvres
    float k = ohCov(P.y / 0.15, 0.0, 0.45, px / 0.15) * wallK;
    alb *= 1.0 - 0.5 * k; lmOcc = 1.0 - 0.4 * k;
  } else if (pat == 4) { // abstract gallery panels
    float id = floor(vOhK.y + 0.5);
    vec3 a = mix(vec3(0.45), lmHue(lmH(vec2(id, 1.0))), 0.3), b = mix(vec3(0.15), lmHue(lmH(vec2(id, 2.0))), 0.35);
    float sh = smoothstep(0.45, 0.5, lmN(q * 1.6 + id * 7.0));
    alb = mix(a, b, sh) * 0.8;
    alb = mix(alb, vec3(0.6), ohCov(q.y / 0.12, 0.0, 0.4, fw.y / 0.12) * ohBox(q, vec2(0.2, 0.3), vec2(0.9, 0.8), fw.x) * 0.6);
  } else if (pat == 5) { // flag, uv over 2.4 x 1.6
    vec2 u = q / vec2(2.4, 1.6), m = (u - vec2(0.2, 0.75)) * vec2(1.5, 1.0);
    float moon = step(length(m), 0.16) * step(0.15, length(m - vec2(0.06, 0.0)));
    alb = mix(u.y > 0.5 ? vec3(0.5, 0.05, 0.06) : vec3(0.65), vec3(0.7), moon);
  }
  emit = alb * OH_WARM * lmU0.y * vLmInfo.y;
  if (lmBakeOn > 0.0 && lmU1.x > 0.0) emit += alb * lmBakeLight * lmU1.x;
} else if (kind == 6) {
  // Glazing: skylight, canopy, entrances. lmU0.y gain, .zw grid.
  vec2 g = q / lmU0.zw;
  float bar = max(ohCov(g.x, -0.03, 0.03, fw.x / lmU0.z), ohCov(g.y, -0.03, 0.03, fw.y / lmU0.w));
  float r1 = lmH(floor(g));
  alb = mix(vLmColor.rgb * (0.85 + 0.3 * r1), t2.rgb, bar);
  rough = mix(roughnessFactor + 0.06 * r1, 0.4, bar);
  metal = mix(metalnessFactor, 0.6, bar);
  lmGlass = 1.0 - bar;
  emit = mix(vec3(1.0, 0.85, 0.65), vec3(1.0), 0.3) * lmU0.y * (1.0 - bar) * (0.7 + 0.5 * r1);
} else if (kind == 8) { // modelled joinery
  ohLift = 0.8;
  emit = ohPaint(alb) * OH_LAMP * ohUp(ohFloor(P.y) - 0.8, 0.2) * lmU0.y * 1.4;
} else if (kind == 7) {
  emit = t2.rgb * lmU0.y;
}
lmBakeLight = vec3(0.0);
diffuseColor.rgb = alb;
roughnessFactor = clamp(rough, 0.05, 1.0);
metalnessFactor = clamp(metal, 0.0, 1.0);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
metalnessFactor *= 0.5; roughnessFactor = max(roughnessFactor, 0.3);
#endif
totalEmissiveRadiance = emit * nk;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef SR_LIT
srOwnFixtures = 1.0;
#endif
`;

const LIT = /* glsl */`
reflectedLight.directDiffuse *= ohSun;
reflectedLight.directSpecular *= ohSun;
if (ohLift > 0.0) {
  reflectedLight.indirectDiffuse *= 1.0 + ohLift * (1.0 - uLmNight);
}
// Form in shade: returns and undersides take less sky than the main faces.
if (ohForm > 0.0) reflectedLight.indirectDiffuse *= mix(1.0, ohForm, 1.0 - uLmNight);
`;

const uber = extendUber({
  id: 'old-hill-street', pars: PARS, code: CODE, lit: LIT, vertexStatic: true,
  vertexPars: 'flat varying vec2 vOhK;', vertex: 'vOhK = lmInfo.yz;',
});

const mk = (params: number[], s: SurfaceSpec): Surface => surface({ variation: 0, grime: 0, roughness: 0.8, seed: 1, ...s, params, uber });

export const WALL = 0xc3c4c1, TRIM = 0xccccc8, PLINTH = 0x8f8f8b;
const SKIN = { plain: 0, ashlar: 1, rustic: 2, rail: 3, soffit: 4, frieze: 5, dentil: 6, banded: 7 };
interface Skin { skin?: keyof typeof SKIN; wth?: number; gain?: number; lift?: number; rough?: number; scan?: SurfaceSpec['scan']; str?: number; over?: number; bake?: BakeSurface; color2?: number }
const skin = (color: number, o: Skin = {}) => mk([1, SKIN[o.skin ?? 'plain'], o.wth ?? 0.6, o.gain ?? 1, o.lift ?? 0, 0, o.over ?? 0], {
  color, color2: o.color2, roughness: o.rough ?? 0.82, scan: o.scan, scanStrength: o.str ?? 0.5, scanMacro: 0.4, bake: o.bake,
});
const fine: BakeSurface = { inherit: true, opacity: 0.6 };
const stone: Skin = { scan: 'cast-stone', str: 0.4, wth: 0.5, rough: 0.7 };
const render: Skin = { scan: 'render', str: 0.5, wth: 0.7, rough: 0.85 };
const plain = (color: number, rough: number, o: { metal?: number; light?: number; vary?: number; pat?: number; spill?: number; scan?: SurfaceSpec['scan']; bake?: BakeSurface | false } = {}) =>
  mk([5, o.light ?? 0, o.vary ?? 0.2, o.pat ?? 0, o.spill ?? 0.6], { color, roughness: rough, metalness: o.metal ?? 0, scan: o.scan, scanStrength: 0.8, scanMacro: 0.5, bake: o.bake });

export const M = {
  wall: skin(WALL, { ...render, skin: 'ashlar' }),
  inner: skin(WALL, { ...render, skin: 'ashlar', lift: 0.2, over: 1.5 }),
  base: skin(0xc2c3c0, { scan: 'shanghai-plaster', str: 0.5, wth: 0.9, rough: 0.88 }),
  baseRustic: skin(0xc2c3c0, { scan: 'shanghai-plaster', str: 0.5, wth: 0.9, rough: 0.88, skin: 'rustic' }),
  plinth: plain(PLINTH, 0.6, { scan: 'granite', light: 0.08 }),
  trim: skin(TRIM, stone),
  trimIn: skin(TRIM, { ...stone, lift: 0.3, over: 1.5 }),
  small: skin(TRIM, { ...stone, scan: undefined, bake: fine }),
  smallIn: skin(TRIM, { ...stone, scan: undefined, lift: 0.35, bake: fine }),
  reveal: skin(0xc4c4c0, { wth: 0.2, lift: 0.3, gain: 1.6, bake: { inherit: true, ao: 0.6 } }),
  soffit: skin(0xc8c6c0, { skin: 'soffit', wth: 0.2, lift: 0.6 }),
  frieze: skin(TRIM, { ...stone, skin: 'frieze' }),
  dentil: skin(TRIM, { skin: 'dentil' }),
  rail: skin(TRIM, { skin: 'rail', wth: 0.3, bake: { inherit: true } }),
  railIn: skin(TRIM, { skin: 'rail', wth: 0.3, lift: 0.3, bake: { inherit: true } }),
  rear: skin(0xbfc0bc, { ...render, wth: 1, gain: 0.25, bake: { density: 0.4 } }),
  banded: skin(0xb4b0a8, { skin: 'banded', color2: 0x4a4a4c, scan: 'granite', rough: 0.55, gain: 0.3, bake: { density: 0.5 } }),
  win: mk([2, 1, 0.3], { color: 0xffffff, wet: 0, bake: { inherit: true, ao: 0.5 } }),
  winRear: mk([2, 0.35, 0.25], { color: 0xffffff, wet: 0, bake: { inherit: true, ao: 0.5 } }),
  joinery: mk([8, 1], { color: 0xffffff, roughness: 0.45, bake: fine }),
  cavity: skin(0x55554f, { wth: 0, gain: 0.5, bake: { inherit: true } }),
  leaf: mk([3, 1], { color: 0xffffff, bake: { inherit: true, opacity: 0.8 } }),
  far: mk([4, 1], { color: 0xffffff, color2: WALL }),
  farRear: mk([4, 0.3], { color: 0xffffff, color2: 0xbfc0bc, bake: { density: 0.5 } }),
  deck: plain(0x7f8c7a, 0.85, { pat: 1, scan: 'membrane', vary: 0.3, spill: 0, bake: { density: 0.4 } }),
  pave: plain(0x8e8b86, 0.75, { pat: 2, scan: 'paving', spill: 1, light: 0.05, bake: { density: 0.6 } }),
  kerb: plain(0x9a9893, 0.7, { scan: 'concrete', light: 0.06 }),
  soil: plain(0x3f352b, 1, { scan: 'concrete', vary: 0.4 }),
  steel: plain(0xa4a8aa, 0.32, { metal: 0.9, scan: 'metal-brushed', light: 0.15, bake: { inherit: true, opacity: 0 } }),
  iron: plain(0x2f3234, 0.45, { metal: 0.6, scan: 'metal-painted', light: 0.1, bake: { inherit: true, opacity: 0 } }),
  bronze: plain(0x5e4a3a, 0.5, { metal: 0.7, vary: 0.5, light: 0.3 }),
  plant: plain(0x9c9e9c, 0.55, { metal: 0.2, pat: 3, scan: 'metal-painted', spill: 0, bake: { density: 0.4 } }),
  plantTop: plain(0x8d8f8d, 0.6, { metal: 0.2, scan: 'metal-painted', spill: 0, bake: { density: 0.4 } }),
  concrete: plain(0xa3a19b, 0.9, { scan: 'concrete', spill: 0, bake: { density: 0.4 } }),
  panel: plain(0x808080, 0.5, { pat: 4, light: 0.5, bake: { inherit: true } }),
  flag: plain(0x808080, 0.9, { pat: 5, light: 0.6, bake: false }),
  lobby: plain(0xb5aa98, 0.8, { light: 0.5, spill: 0.5 }),
  skylight: mk([6, 0.12, 2.6, 2.7], { color: 0x56666c, color2: 0x9a9ea0, roughness: 0.12, metalness: 0.6, bake: { density: 0.3 } }),
  canopy: mk([6, 0.15, 2.3, 2.4], { color: 0x6d7c80, color2: 0x8a8e90, roughness: 0.1, metalness: 0.5, bake: { inherit: true, opacity: 0.3 } }),
  entry: mk([6, 0.45, 1.2, 3.4], { color: 0x2c3236, color2: 0x3a3c3e, roughness: 0.08, metalness: 0.4, bake: { inherit: true } }),
  lamp: mk([7, 2.5], { color: 0xcfc8b8, color2: 0xffd9a8, roughness: 0.3, bake: { inherit: true, opacity: 0 } }),
};

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
/** Compensates for the shading and haze in the measured samples. */
const GAIN = 1.3;
/** Linear paint per hue and storey; the upper floors carry a stronger tone. */
export const TINT = Object.fromEntries(Object.entries(PAINT).map(([h, hex]) => {
  const rgb = [lin(hex >> 16), lin((hex >> 8) & 255), lin(hex & 255)], g = rgb[0] * 0.3 + rgb[1] * 0.6 + rgb[2] * 0.1;
  return [h, [1, 1, 1, 1.05, 1.15, 1.3].map((k) => rgb.map((v) => Math.min(1, Math.max(0.005, (g + (v - g) * k) * GAIN * (k > 1.1 ? 1.1 : 1)))) as [number, number, number])];
})) as Record<Hue, [number, number, number][]>;
