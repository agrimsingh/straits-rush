import { FRAG_PARS as CITY_PARS } from '../render/glsl';
import { HERO_MATS, HERO_ROOMS } from './api';
import { RIG_AO, RIG_PARS, RIG_SURF, RIG_WIN } from './dayrig-glsl';
import { LIGHT_MAX, SLOT_TEXELS, TABLE_W } from './format';

/** Borrows the city shader's reflection helpers so hero and procedural glass match. */
function borrow(from: string, last: string) {
  const a = CITY_PARS.indexOf(from), l = CITY_PARS.indexOf(last, a), b = CITY_PARS.indexOf('}\n', l);
  if (a < 0 || l < 0 || b < 0) throw new Error(`hero shader: '${from}' not found in render/glsl.ts`);
  return CITY_PARS.slice(a, b + 2);
}
const GLASS_HELPERS = borrow('float bH(', 'float bRes('), GLASS_ENV = borrow('vec3 bEnvAt(', 'vec4 bTowers(');

/** Index of a room set that may be appended later, or -1. */
const roomIndex = (n: string) => (HERO_ROOMS as readonly string[]).indexOf(n);

export const VERT_PARS = /* glsl */ `
attribute vec2 hUv; attribute vec4 hLight; attribute vec4 hMisc;
uniform highp sampler2D hTable; uniform vec4 hBld;
varying vec2 vHUv; varying vec4 vHAux; varying vec4 vHLight; varying vec3 vHWorld; varying vec3 vHN;
flat varying vec4 vS0; flat varying vec4 vS1; flat varying vec4 vS2; flat varying vec4 vS3; flat varying vec4 vS4; flat varying vec4 vS5;
vec4 hF(int s, int i) { int k = s * ${SLOT_TEXELS} + i; return texelFetch(hTable, ivec2(k % ${TABLE_W}, k / ${TABLE_W}), 0); }
`;
export const VERT_MAIN = /* glsl */ `
int hs = int(hMisc.x + 0.5);
vS0 = hF(hs, 0); vS1 = hF(hs, 1); vS2 = hF(hs, 2); vS3 = hF(hs, 3); if (vS0.w > 199.5) { vS4 = hF(hs, 4); vS5 = hF(hs, 5); } else { vS4 = hF(hs, 4); vS5 = vec4(0.0); if (hBld.z < 1.5) vS4.xy = hBld.xy; }
vHUv = hUv; vHAux.xy = hMisc.yz / 65535.0; float hm = floor(hMisc.w + 0.5);
vHAux.zw = vec2(mod(hm, 128.0) / 127.0, mod(floor(hm / 128.0), 32.0) / 31.0);
float gc = floor(hm / 4096.0);
if (gc > 0.5) {
  // close hairline joints between panels once they fall below a pixel
  gc -= 1.0; vec2 gd = vec2(floor(gc / 3.0), mod(gc, 3.0)) - 1.0;
  vec3 gn = normalize(objectNormal), gt = abs(gn.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(gn.z, 0.0, -gn.x));
  float gdist = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
  transformed += (gt * gd.x + cross(gn, gt) * gd.y) * 0.022 * smoothstep(12.0, 30.0, gdist);
}
vHLight = vec4(hLight.rgb * hLight.rgb * ${LIGHT_MAX.toFixed(1)}, hLight.a);
vHWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vHN = normalize(mat3(modelMatrix) * objectNormal);
`;

export const FRAG_PARS = /* glsl */ `
uniform mediump sampler2DArray hAlb; uniform mediump sampler2DArray hNrm; uniform mediump sampler2DArray hOrm; uniform mediump sampler2DArray hRooms;
uniform sampler2D hNoise; uniform sampler2D hRelief;
uniform vec4 hEnv; uniform vec4 hBld; // ground, top, relief on (2 = merged batch, heights in vS4), room k
uniform vec4 hMat[${HERO_MATS.length * 3}]; uniform vec4 hSet[${HERO_ROOMS.length * 2}];
varying vec2 vHUv; varying vec4 vHAux; varying vec4 vHLight; varying vec3 vHWorld; varying vec3 vHN;
flat varying vec4 vS0; flat varying vec4 vS1; flat varying vec4 vS2; flat varying vec4 vS3; flat varying vec4 vS4; flat varying vec4 vS5;
struct HO { vec3 alb; float rough; float metal; vec3 n; vec3 emit; float ao; vec3 f0; float glass; float sky; vec2 tilt; float deep; };
HO ho;
float hH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hH1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hLine(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw + 0.0); }
float hLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void hTap(vec2 uv, float l, vec2 dx, vec2 dy, out vec3 a, out vec2 n, out vec3 o) {
  a = textureGrad(hAlb, vec3(uv, l), dx, dy).rgb; n = textureGrad(hNrm, vec3(uv, l), dx, dy).xy * 2.0 - 1.0; o = textureGrad(hOrm, vec3(uv, l), dx, dy).rgb;
}
#define bEnv hEnv
uniform vec3 bSun;
${GLASS_HELPERS}
${GLASS_ENV}
mat2 hRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
${RIG_PARS}

// occupancy of one cell; offices switch in runs along a floor
float hCellLit(vec2 id, float seed, float share, float office) {
  float r = hH(id + seed);
  float run = hH(vec2(floor((id.x + hH1(id.y + seed) * 5.0) / 5.0), id.y) + seed * 1.7);
  float fl = hH(vec2(floor(id.y / 2.0), seed + 3.0));
  float g = mix(r, clamp((mix(run, fl, 0.45) - 0.5) * 1.7 + 0.5 + (r - 0.5) * 0.25, 0.0, 0.999), office);
  return step(g, share - 0.0005) * (0.55 + 0.6 * hH(id + seed + 11.0));
}
`;

export const FRAG_MAIN = /* glsl */ `
{
vec3 N = normalize(vHN);
float vHSky = vHAux.z;
vec2 vHRel = vHAux.xy;
vec3 toEye = cameraPosition - vHWorld; float dist = length(toEye); vec3 V = toEye / max(dist, 1e-3);
vec3 T = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
vec3 B = cross(N, T);
vec2 dx = dFdx(vHUv), dy = dFdy(vHUv);
vec3 dpx = dFdx(vHWorld), dpy = dFdy(vHWorld);
float night = hEnv.x, on = smoothstep(0.1, 0.5, night), es = hEnv.z;
vec3 rel = vec3(0.0, 0.0, 1.0);
vec2 rx = dFdx(vHRel), ry = dFdy(vHRel);
if (hBld.z > 0.5 && vHRel.x > 0.0) { vec3 r = textureGrad(hRelief, vHRel, rx, ry).rgb; rel = vec3(r.xy * 2.0 - 1.0, r.z); }
vec3 RN = normalize(N + (T * rel.x + B * rel.y) * 0.9);
ho.alb = vec3(0.5); ho.rough = 0.8; ho.metal = 0.0; ho.n = RN; ho.emit = vec3(0.0); ho.ao = mix(0.3, 1.0, vHLight.a) * mix(0.35, 1.0, rel.z); ho.f0 = vec3(0.04); ho.glass = 0.0;
ho.sky = mix(0.55, 1.0, vHSky); ho.tilt = vec2(0.0); ho.deep = 1.0;
float indoor = 0.0, emits = 0.0; vec3 local = vec3(0.0); float hgt = 0.5;

if (vS0.w < 199.5) {
  bool tinted = vS0.w > 99.5; int mi = int(vS0.w - (tinted ? 100.0 : 0.0) + 0.5);
  vec4 m0 = hMat[mi * 3], m1 = hMat[mi * 3 + 1], m2 = hMat[mi * 3 + 2];
  float sc = vS1.x / m0.w; vec2 uv = vHUv * sc, gx = dx * sc, gy = dy * sc;
  // tangent frame from the authored UVs
  vec3 c1 = cross(dpy, N), c2 = cross(N, dpx);
  vec3 Tu = c1 * dx.x + c2 * dy.x, Bv = c1 * dx.y + c2 * dy.y;
  float tl = max(dot(Tu, Tu), dot(Bv, Bv));
  if (tl > 1e-20) { float iv = inversesqrt(tl); Tu *= iv; Bv *= iv; } else { Tu = T; Bv = B; }
  bool horiz = abs(N.y) > 0.7;
  vec2 wp = horiz ? vHWorld.xz : vec2(dot(vHWorld, T), vHWorld.y);
  vec2 wx = horiz ? dpx.xz : vec2(dot(dpx, T), dpx.y), wy = horiz ? dpy.xz : vec2(dot(dpy, T), dpy.y);
  float keepD = 1.0 - vS3.y;
  float foot = max(min(length(dx), length(dy)), 0.25 * max(length(dx), length(dy)));
  // scan detail fades out once a pixel covers many texels
  float texK = keepD * (1.0 - smoothstep(0.1, 0.25, foot));
  vec4 n1 = vec4(0.5), n2 = vec4(0.5);
  if (keepD > 0.0) {
    n1 = textureGrad(hNoise, wp / 31.0, wx / 31.0, wy / 31.0);
    if (foot < 0.3) n2 = textureGrad(hNoise, wp / vec2(9.0, 22.0), wx / vec2(9.0, 22.0), wy / vec2(9.0, 22.0));
  }
  vec3 a = m0.rgb; vec2 bn = vec2(0.0); vec3 o = vec3(1.0, m1.x, 0.5);
  if (texK <= 0.0) {
  } else if (m1.z > 0.5 && foot < 0.06) {
    float k = textureGrad(hNoise, uv * 0.11, gx * 0.11, gy * 0.11).b * 8.0, i = floor(k), w = smoothstep(0.35, 0.65, fract(k));
    if (w > 0.99) { i += 1.0; w = 0.0; }
    mat2 r1 = hRot(m1.z > 1.5 ? i * 1.7 : 0.0);
    hTap(r1 * uv + sin(vec2(3.0, 7.0) * i), m1.w, r1 * gx, r1 * gy, a, bn, o); bn = bn * r1;
    if (w > 0.01) {
      mat2 r2 = hRot(m1.z > 1.5 ? (i + 1.0) * 1.7 : 0.0);
      vec3 a2; vec2 b2; vec3 q2;
      hTap(r2 * uv + sin(vec2(3.0, 7.0) * (i + 1.0)), m1.w, r2 * gx, r2 * gy, a2, b2, q2);
      a = mix(a, a2, w); bn = mix(bn, b2 * r2, w); o = mix(o, q2, w);
    }
  } else hTap(uv, m1.w, gx, gy, a, bn, o);
  // tint keeps the scan's luminance detail, softened, and a little of its chroma
  // masonry scans are busy at facade scale, so calm them with distance
  float calm = (mi <= 6 || (mi >= 8 && mi <= 12) ? mix(0.7, 0.45, smoothstep(15.0, 90.0, dist)) : 0.85) * texK;
  { vec3 dt = a / m0.rgb; float dl = hLum(a) / max(hLum(m0.rgb), 0.005);
    if (tinted) a = min(vS0.rgb * clamp(mix(vec3(1.0), mix(vec3(dl), dt, 0.3), calm), 0.25, 2.2), vec3(0.95));
    else a = m0.rgb * mix(vec3(1.0), dt, max(calm, 0.6 * texK)); }
  o.r = mix(1.0, o.r, calm);
  float rough = vS1.w >= 0.0 ? o.g - m1.x + vS1.w : o.g;
  bn *= m2.x * calm;
  indoor = vS2.w; float autoIn = vS2.w > 0.0 ? 0.0 : vHAux.w; float encl = max(indoor, autoIn);
  // weathering
  float wear = vS1.y, gm = m2.y * (1.0 - encl) * keepD;
  float hag = vHWorld.y - vS4.x, g;
  a *= 1.0 + ((n1.r - 0.5) * 0.1 + (n2.a - 0.5) * 0.04) * max(gm, 0.3) * keepD * (1.0 - indoor * 0.7);
  if (horiz) g = smoothstep(0.45, 0.95, n1.b * 0.6 + n2.r * 0.4) * (0.1 + wear * 0.7);
  else {
    float st = smoothstep(0.55, 0.95, n2.g) * smoothstep(0.25, 0.7, n1.b);
    g = st * wear * 0.45 + (1.0 - smoothstep(0.0, 0.8 + n1.b * 1.5, hag)) * (0.15 + wear * 0.5);
    g += exp(-max(vS4.y - vHWorld.y, 0.0) * 0.3) * st * wear * 0.6;
    g += (1.0 - vHLight.a) * wear * 0.5;
  }
  g = clamp((g + (1.0 - o.b) * wear * 0.25) * gm, 0.0, 0.8);
  a = mix(a, a * vec3(0.5, 0.48, 0.43), g);
  rough = clamp(mix(rough, 0.9, g * 0.5), 0.05, 1.0);
  ho.alb = a; ho.rough = rough; ho.metal = vS3.z > 0.5 ? vS3.z - 1.0 : m1.y; hgt = o.b;
  ho.n = normalize(RN + Tu * bn.x + Bv * bn.y);
  ho.ao *= o.r;
  float dayK = max(indoor * 0.9, autoIn * 0.6);
  // fixtures emit flat; glow on other materials reads as light falling on them
  vec3 gl = mi == 22 ? vS2.rgb * vS1.z * 1.2 : vS2.rgb * vS1.z * 1.6 * mix(a, vec3(hLum(a)), 0.3) * mix(0.6, 1.0, ho.ao);
  ho.emit = gl * max(on, dayK) * es; emits = mi == 22 ? 1.0 : 0.0;
  vec3 irr = vHLight.rgb * max(smoothstep(0.15, 0.6, night), encl * 1.8);
  local = irr * es * 1.5;
  indoor = encl;
} else {
  int ri = int(vS0.w - 200.0 + 0.5);
  vec4 s0 = hSet[ri * 2], s1 = hSet[ri * 2 + 1];
  bool groundRoom = (ri >= 3 && ri <= 6) || ri == ${roomIndex('kopitiam')};
  float office = ri <= 2 ? 1.0 : 0.0;
  vec2 S = vS3.xy; bool cells = vS3.z > 0.5;
  vec2 C = cells ? vS3.zw : vec2(1.0), cs = S / C;
  vec2 cc = vHUv * C, id = clamp(floor(cc), vec2(0.0), C - 1.0), q = clamp(cc - id, 0.0, 1.0);
  vec2 fw = (abs(dx) + abs(dy)) * C; float pw = max(max(length(dx * S), length(dy * S)), 1e-4);
  float seed = vS4.w, share = vS4.z;
  float farK = cells ? smoothstep(0.25, 0.7, max(fw.x, fw.y)) : 0.0;
  float rr = cells ? hH(id + seed + 5.0) : vS1.y;
  float lit = vS1.x, blind = vS1.z;
  vec3 lc = vS2.rgb;
  if (cells) {
    lit *= hCellLit(id, seed, share, office);
    float tk = hH(vec2(id.y, seed + 2.0)) - 0.5; lc *= vec3(1.0 + tk * 0.25, 1.0, 1.0 - tk * 0.3);
    blind = hH(id + seed + 9.0) < 0.5 ? clamp(blind * (0.3 + 2.0 * hH(id + seed + 13.0)), 0.0, 0.95) : 0.0;
  }
  // opaque frame around the opening
  vec2 fr = vec2(mod(vS5.w, 128.0), floor(vS5.w / 128.0)) / 100.0;
  vec2 open = max(1.0 - fr, vec2(0.05)), oq = (q - vec2(fr.x * 0.5, fr.y)) / open;
  float cov = 1.0;
  if (fr.x + fr.y > 0.0) {
    vec2 e = max(fw, vec2(1e-4));
    cov = clamp(min(oq.x, 1.0 - oq.x) * open.x / e.x + 0.5, 0.0, 1.0) * clamp(oq.y * open.y / e.y + 0.5, 0.0, 1.0);
    cov = mix(cov, open.x * open.y, farK);
  }
  oq = clamp(oq, 0.0, 1.0);
  vec2 os = cs * open;
  ${RIG_WIN}
  // room box
  vec3 rd = normalize(vec3(-dot(V, T), -dot(V, B), max(dot(V, N), 0.05)));
  float depth = vS1.w > 0.0 ? vS1.w : s0.w;
  vec3 avg = s1.rgb * s1.a, room = avg;
  float detail = 1.0 - smoothstep(0.07, 0.22, pw / min(os.x, os.y));
  if (detail > 0.0) {
    float rh = max(os.y, groundRoom ? 3.2 : 2.8), rw = max(os.x, rh * s0.z);
    if (os.x > rh * s0.z * 1.6) rw = os.x / max(1.0, floor(os.x / (rh * s0.z) + 0.5));
    vec2 pm = oq * os; pm.y += (rh - os.y) * (groundRoom ? 0.0 : 0.75);
    float sub = 0.0;
    if (rw < os.x - 0.01) { sub = floor(pm.x / rw); pm.x -= sub * rw; } else pm.x += (rw - os.x) * (0.3 + 0.4 * fract(rr * 7.3));
    vec3 R = vec3(rw, rh, depth), p = vec3(clamp(pm, vec2(0.01), R.xy - 0.01), 0.0);
    vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
    vec3 tw = max(-p * inv, (R - p) * inv);
    vec3 h = clamp((p + rd * min(min(tw.x, tw.y), tw.z)) / R, 0.0, 1.0);
    vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + hBld.w * h.z);
    float pick = fract(rr + sub * 0.37);
    if (fract(pick * 13.7) > 0.5) iuv.x = 1.0 - iuv.x;
    float layer = s0.x + min(s0.y - 1.0, floor(pick * s0.y));
    vec2 gd = vec2(pw / rw, 0.0);
    room = mix(avg, textureGrad(hRooms, vec3(iuv, layer), gd, gd.yx).rgb * s1.a, detail);
  }
  room = pow(max(room, vec3(0.0)) / 0.3, vec3(1.25)) * 0.3;
  vec3 roomL = room * (1.0 + 1.5 * smoothstep(0.6, 1.0, hLum(room)));
  // blinds
  float bc = 0.0; vec3 bcol = vec3(0.62, 0.6, 0.56);
  if (blind > 0.001) {
    float e = max(pw / os.y, 1e-3);
    if (ri == 7 || ri == ${roomIndex('home')}) { float side = abs(oq.x - 0.5) * 2.0; bc = smoothstep(-e, e, side - (1.0 - blind)); bcol = vec3(0.66, 0.6, 0.52) * (0.85 + 0.15 * sin(oq.x * os.x * 28.0)); }
    else { bc = clamp((oq.y - (1.0 - blind)) / e + 0.5, 0.0, 1.0); bcol *= 1.0 - 0.12 * step(0.5, fract(oq.y * os.y * 16.0)) * (1.0 - smoothstep(0.01, 0.03, pw)); }
  }
  bool hasT = vS0.r >= 0.0;
  vec3 tint = hasT ? vS0.rgb : vec3(0.12, 0.15, 0.16);
  float tlum = max(hLum(tint), 0.02);
  vec3 chroma = tint / tlum; float spread = max(max(chroma.r, chroma.g), chroma.b) - 1.0;
  // strongly coloured tints keep their hue without turning the reflection electric
  vec3 hue = mix(vec3(1.0), chroma, 0.6 / (1.0 + spread * 0.6)), trans = mix(vec3(1.0), tint / max(max(tint.r, max(tint.g, tint.b)), 0.02), groundRoom ? 0.25 : 0.45);
  float refl = vS2.w;
  vec3 f0 = clamp(hue * mix(0.04, 0.36, refl) * clamp(0.85 + tlum * 1.2, 0.9, 1.2), 0.03, 0.5);
  float see = (groundRoom ? 0.9 : mix(0.75, 0.35, refl));
  vec3 alb = mix(min(room, vec3(1.0)) * trans * 0.36 * see + mix(vec3(tlum), tint, 0.7) * 0.1, bcol * mix(vec3(1.0), trans, 0.5) * 0.36, bc);
  vec3 tN = mix(trans, vec3(1.0), 0.6);
  vec3 emit = mix(roomL * 0.6, bcol * 0.24, bc) * tN * lc * lit * on * es;
  if (groundRoom) emit += room * lc * lit * 0.3 * (1.0 - on) * es * (1.0 - bc);
  if (farK > 0.0) {
    // supersample so distant clusters stay stable
    float acc = 0.0;
    for (int k = 0; k < 4; k++) { vec2 o = vec2(float(k & 1), float(k >> 1)) - 0.5; acc += hCellLit(clamp(floor(cc + o * fw * 0.5), vec2(0.0), C - 1.0), seed, share, office); }
    float L = mix(acc * 0.25, share * 0.85, smoothstep(1.5, 4.0, max(fw.x, fw.y)));
    emit = mix(emit, avg * 0.6 * tN * vS2.rgb * vS1.x * L * on * es, farK);
    alb = mix(alb, avg * trans * 0.36 * see + mix(vec3(tlum), tint, 0.7) * 0.1, farK);
  }
  // mullions
  float bar = 0.0;
  if (vS4.x > 0.0) {
    vec2 nb = max(vS4.xy, vec2(1.0)), mq = oq * nb, md = abs(fract(mq + 0.5) - 0.5) * os / nb;
    bar = max(hLine(md.x, 0.035, pw), hLine(md.y, 0.035, pw));
    bar = mix(bar, min(1.0, 0.07 * (nb.x / os.x + nb.y / os.y)), smoothstep(0.1, 0.5, pw));
  }
  vec2 pid = id + floor(oq * max(vS4.xy, vec2(1.0))) * 0.31;
  vec2 gp = vec2(dot(vHWorld, T), vHWorld.y);
  ho.tilt = (vec2(hH(pid + seed), hH(pid + seed + 4.0)) - 0.5) * 0.016 * detail + sin(vec2(gp.y * 0.043 + gp.x * 0.021, gp.y * 0.031 - gp.x * 0.017)) * 0.016;
  ho.deep = mix(0.55, 1.0, smoothstep(0.3, 0.9, vHLight.a)) * (groundRoom ? 0.8 : 1.0);
  float wall = max(1.0 - cov, bar * cov);
  vec3 wallC = vS5.rgb;
  ho.alb = mix(alb, wallC, wall);
  ho.emit = emit * (1.0 - wall); emits = 1.0;
  ho.rough = mix(mix(0.06, 0.22, smoothstep(60.0, 600.0, dist)), 0.7, wall);
  ho.f0 = f0; ho.glass = 1.0 - wall;
  ho.n = normalize(mix(normalize(N + T * ho.tilt.x + B * ho.tilt.y), RN, wall));
  ho.ao = mix(0.6 + 0.4 * vHLight.a, ho.ao, wall);
  local = vec3(0.0);
}
${RIG_SURF}
diffuseColor.rgb = ho.alb * mix(0.85, 1.0, ho.ao);
roughnessFactor = ho.rough; metalnessFactor = ho.metal;
normal = normalize((viewMatrix * vec4(ho.n, 0.0)).xyz);
totalEmissiveRadiance = ho.emit;
#ifdef SR_LIT
srWetMask = (ho.glass > 0.5 ? 0.3 : 1.0) * (1.0 - indoor);
srPorosity = ho.metal > 0.3 ? 0.1 : 0.6; srPuddleMask = 0.4; srSurfaceHeight = hgt;
srSkyVis = ho.glass > 0.5 ? mix(0.8, 1.0, vHSky) : ho.sky;
srIndoorMix = indoor * 0.7;
srLocalIrradiance = local + indoor * vec3(0.6, 0.58, 0.55) * (1.0 - night);
#ifdef SR_BAKE_API
srSkyVis = mix(srSkyVis, 1.0, srBakeCover(vHWorld));
// polished metal under cover still mirrors its surroundings
srAO = mix(ho.ao, 1.0, ho.metal * (1.0 - smoothstep(0.2, 0.6, ho.rough)) * 0.7);
// lit windows and lamps still feed the shared bake through their emission
srOwnFixtures = 1.0 - emits;
if (ho.metal > 0.5) srSkyVis = max(srSkyVis, mix(srSkyVis, 0.9, ho.metal));
#endif
#else
totalEmissiveRadiance += local * 0.3183 * ho.alb;
#endif
}
`;

export const FRAG_PHYS = /* glsl */ `
float hProbe = 0.0;
if (ho.glass > 0.0) {
#if defined(SR_LIT) && defined(SR_BAKE_API)
  hProbe = srProbeCover(vHWorld);
#endif
  // outside probe coverage the reflection is computed below; inside, three's path carries it
  material.diffuseContribution = material.diffuseContribution * (1.0 - ho.glass * 0.3) + vec3(0.02);
  material.specularColor = mix(material.specularColor, ho.f0 * hProbe, ho.glass);
  material.specularColorBlended = mix(material.specularColorBlended, ho.f0 * hProbe, ho.glass);
  material.specularF90 *= 1.0 - ho.glass * (1.0 - hProbe);
}
`;

export const FRAG_AO = /* glsl */ `
{
#if !defined(SR_LIT) || !defined(SR_BAKE_API)
  reflectedLight.indirectDiffuse *= ho.ao;
  reflectedLight.indirectSpecular *= ho.ao;
#endif
#ifndef SR_LIT
  reflectedLight.indirectDiffuse *= ho.sky;
#endif
  vec3 dd = reflectedLight.directDiffuse;
  float sunK = (1.0 - 0.6 * ho.glass) * mix(0.75, 1.0, ho.ao);
  reflectedLight.directDiffuse = dd * sunK;
  vec3 dsp = reflectedLight.directSpecular * (1.0 - 0.8 * ho.glass) * (1.0 - hEnv.x * 0.8);
  reflectedLight.directSpecular = dsp / (1.0 + max(max(dsp.r, dsp.g), dsp.b) * mix(0.2, 1.0, ho.glass));
  if (ho.glass > 0.0) {
    vec3 idc = 1.0 / max(material.diffuseContribution, vec3(1e-3));
    vec3 E = dd * idc;
    reflectedLight.directDiffuse = max(reflectedLight.directDiffuse - E * 0.02 * sunK, 0.0);
    reflectedLight.indirectDiffuse *= 1.0 - 0.02 * idc;
    float night = hEnv.x, mirror = 0.0, open = ho.sky;
#ifdef SR_LIT
    mirror = step(0.5, srSecondary); open = srSkyVis;
#endif
    vec3 N0 = normalize(vHN), toE = cameraPosition - vHWorld; float dist = length(toE); vec3 Vv = toE / dist;
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = ho.f0 + max(vec3(0.9) - ho.f0, 0.0) * (c2 * c2 * c1) * mix(0.25, 0.5, ho.deep);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(hLum(reflectedLight.indirectSpecular)), 0.25 * ho.glass * hProbe);
    if (hProbe < 0.99) {
      vec3 amb = irradiance * RECIPROCAL_PI / max(bFill() * open, 0.2);
      vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
      vec3 off = T0 * ho.tilt.x + cross(N0, T0) * ho.tilt.y;
      vec3 R = reflect(-Vv, normalize(N0 + off));
      float foot = dist * 0.0013, el = R.y;
      vec2 rh = R.xz + vec2(1e-5, 0.0);
      vec3 sc = bSunCol();
#ifdef SR_LIT
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.0) * 0.9 + 0.13 * length(rh), rh.y)), 0.05);
      float cover = clamp(srCloudCover, 0.2, 0.7), over = srOvercast;
#else
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.04), rh.y)), 0.05);
      float cover = 0.4, over = 0.0;
#endif
      sky = max(mix(vec3(bLum(sky)), sky, mix(0.72, 0.75, night)), 0.0) * mix(1.2, 0.75, smoothstep(0.02, 0.5, el));
      vec4 tw = vec4(0.0);
      if (mirror < 0.5) {
        if (night < 0.95) {
          vec3 cp = vHWorld + R * (500.0 / (0.7 + max(el, 0.0)));
          vec4 cn = textureLod(hNoise, (cp.xz + vec2(cp.y * 0.6, -cp.y * 0.5)) / 1400.0, clamp(log2(max(foot * 3.0, 1.0)), 0.7, 6.0));
          float cd = cn.r * 0.75 + cn.b * 0.25, th = 0.7 - cover * 0.3;
          vec3 ccol = mix(amb * 1.1 + sc * 0.8, amb * 0.8, smoothstep(th, th + 0.3, cd) * 0.6);
          sky = mix(sky, ccol, smoothstep(th - 0.08, th + 0.14, cd) * 0.5 * (1.0 - over * 0.7) * (1.0 - night)) * (0.8 + 0.4 * cn.b);
        }
        float city = bCity(vHWorld.xz), dens = clamp(mix(0.3, 0.9, city) + (0.6 - vHAux.z) * 0.6, 0.0, 1.0);
        vec3 Rs = reflect(-Vv, normalize(N0 + off * 0.4));
        float lod = max(foot, 0.12) * (1.0 + 80.0 / max(dist, 30.0)) + (1.0 - ho.deep) * 3.0;
        tw = bTowers(vHWorld, Rs, 180.0, 60.0, mix(40.0, 230.0, city), dens * 0.9, lod, 13.0, amb * bFill(), sc);
      }
      sky = sky * (1.0 + 0.4 * night) + vec3(0.012, 0.011, 0.012) * exp(-max(el, 0.0) * 4.0) * night;
      float below = 1.0 - smoothstep(-0.03, 0.07, el);
      sky = mix(sky, amb * bFill() * vec3(0.36, 0.35, 0.34) + sc * 0.04, below);
      vec3 env = mix(amb * 0.45, mix(sky, tw.rgb, tw.a), smoothstep(0.3, 0.8, ho.deep));
      vec3 refl = env * F;
      float ndl = dot(N0, bSun), sd = dot(R, bSun), sv = (1.0 - tw.a) * (1.0 - below);
      if (sd > 0.9 && ndl > 0.0 && sv > 0.0) {
        float vis = clamp(E.g / max(sc.g * max(ndl, 0.05), 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.15, ndl);
        refl += mix(sc, vec3(bLum(sc)), 0.5) * (pow(sd, 40.0) * 1.5 + pow(sd, 400.0) * 3.0) * vis * sv * ho.deep * (0.3 + F);
      }
      refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
      reflectedLight.indirectSpecular += refl * ho.glass * mix(1.0, vHLight.a, 0.5) * mix(1.0, open, 0.6) * (1.0 - hProbe);
    }
    totalEmissiveRadiance *= mix(vec3(1.0), 1.0 - F * 0.6, ho.glass) * (1.0 + 0.6 * mirror * night);
  }
}
${RIG_AO}`;

// Clear glass: premultiplied, so reflections add while the body only dims what is behind.
export const CLEAR_MAIN = /* glsl */ `
float hFrost = 0.0; vec3 hTint = vec3(1.0);
{
  hTint = vS0.w > 99.5 ? vS0.rgb : vec3(0.8, 0.88, 0.88);
  float r = vS1.w >= 0.0 ? vS1.w : 0.06;
  hFrost = vS3.x > 0.0 ? vS3.x : smoothstep(0.12, 0.6, r);
  diffuseColor = vec4(hTint * mix(0.03, 0.6, hFrost), 0.1);
  roughnessFactor = max(vS3.x > 0.0 && vS1.w < 0.0 ? 0.08 : r, 0.05);
  metalnessFactor = 0.0;
#ifdef SR_LIT
  srWetMask = 0.2; srPuddleMask = 0.0;
#endif
}
`;
export const CLEAR_OUT = /* glsl */ `
{
  float fr = 0.06 + 0.94 * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 5.0);
  vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular * 1.2;
  spec /= 1.0 + max(max(spec.r, spec.g), spec.b) * 0.5;
  vec3 body = (reflectedLight.directDiffuse * 0.6 + reflectedLight.indirectDiffuse) * mix(0.1, 1.0, hFrost);
  body += hTint * vHLight.rgb * 0.25 * hFrost * smoothstep(0.15, 0.6, hEnv.x);
  gl_FragColor = vec4(spec + body, clamp(0.1 + fr * 0.8 * (1.0 - hFrost) + hFrost * 0.75, 0.0, 0.95));
}
`;
