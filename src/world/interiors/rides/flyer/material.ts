// Cabin surfaces and glazing. Daylight comes from the scene; the cabin's own shade, bounce,
// reflections and night lighting are evaluated analytically in cabin space.
import * as THREE from 'three';
import { bindSharedUniforms, extendMaterial, inject, SR_GLSL } from '../../../../render/lighting/shared';
import { BAKED } from '../../../../render/materials/baked';
import { pbrGlsl, pbrUniforms } from '../../../../render/materials/pbr';
import { textureSet } from '../../../../render/materials/textures';
import { AXIS, BAG, BENCH, CEIL, CEIL_W, DOOR_H, DOOR_W, END, END_R, GLASS_HI, GLASS_LO, R, RAIL2_Y, RAIL2_Z, RAIL_Y, RAIL_Z, RING_W, RING_X, SOCKET, WAIST, WAIST_H } from './layout';

const f = (v: number) => v.toFixed(4);
const lum = (n: string) => { const a = BAKED[n].albedo; return a[0] * 0.3 + a[1] * 0.6 + a[2] * 0.1; };
export const SCANS = ['rubber'];

/** Tileable value noise in four channels. */
export function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4);
  let s = 9173;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const G = Float32Array.from({ length: 64 * 64 }, rnd);
  const at = (x: number, y: number, n: number, o: number) => G[(((y % n) + o * 5) & 63) * 64 + (((x % n) + o * 11) & 63)];
  const vn = (x: number, y: number, n: number, o: number) => {
    const fx = x * n, fy = y * n, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(i, j, n, o) * (1 - u) + at(i + 1, j, n, o) * u) * (1 - v) + (at(i, j + 1, n, o) * (1 - u) + at(i + 1, j + 1, n, o) * u) * v;
  };
  const fbm = (x: number, y: number, n: number, o: number) => (vn(x, y, n, o) * 0.5 + vn(x, y, n * 2, o + 1) * 0.3 + vn(x, y, n * 4, o + 2) * 0.2 - 0.5) * 1.8 + 0.5;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, u = x / N, v = y / N;
    d[k] = THREE.MathUtils.clamp(fbm(u, v, 4, 0) * 255, 0, 255);
    d[k + 1] = THREE.MathUtils.clamp(fbm(u, v, 16, 4) * 255, 0, 255);
    d[k + 2] = rnd() * 255;
    d[k + 3] = THREE.MathUtils.clamp(fbm(u, v, 8, 8) * 255, 0, 255);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

export function cabinUniforms(noise: THREE.Texture, atlas: THREE.Texture | null, wear: THREE.Texture = noise) {
  const rub = textureSet('rubber').uniforms;
  return {
    ...pbrUniforms,
    tNoise: { value: noise }, tAtlas: { value: atlas }, tWear: { value: wear },
    tRubber: rub.srmAlbedo, tRubberN: rub.srmNormal,
    uToLocal: { value: new THREE.Matrix4() },
    /** x lamp level, y emissive gain, z exposure compensation, w night. */
    uLamp: { value: new THREE.Vector4(0, 1, 1, 0) },
    /** Direction from the cabin toward the hub in cabin space (yz) and glow strength. */
    uHub: { value: new THREE.Vector4(0, -1, 0, 0) },
    /** x sun transmission, y sky transmission, z bounce. */
    uDay: { value: new THREE.Vector4(1.1, 1.25, 0.8, 1) },
  };
}
export type CabinUniforms = ReturnType<typeof cabinUniforms>;

const COMMON = /* glsl */ `
uniform sampler2D tNoise, tWear; uniform mat4 uToLocal; uniform vec4 uLamp, uHub, uDay;
#define C_AX ${f(AXIS)}
#define C_R ${f(R)}
#define C_END ${f(END)}
#define C_CEIL ${f(CEIL)}
#define C_WARM vec3(0.45, 0.58, 1.0)
#define C_COOL vec3(0.24, 0.38, 1.0)
#define C_RIM vec3(0.16, 0.2, 1.0)
#define C_BC vec2(${f((BENCH.x0 + BENCH.x1) / 2)}, ${f((BENCH.z0 + BENCH.z1) / 2)})
#define C_BH vec2(${f((BENCH.x1 - BENCH.x0) / 2)}, ${f((BENCH.z1 - BENCH.z0) / 2)})
float cBand(float d, float w, float s) { return smoothstep(w - s, w + s, d); }
// Distance along d to the cabin envelope.
float cExit(vec3 p, vec3 d, out float kind) {
  vec2 o = vec2(p.z, p.y - C_AX), e = vec2(d.z, d.y);
  float a = max(dot(e, e), 1e-5), b = dot(o, e), c = dot(o, o) - C_R * C_R;
  float t = max((-b + sqrt(max(b * b - a * c, 0.0))) / a, 0.0); kind = 0.0;
  float tx = (C_END * (d.x < 0.0 ? -1.0 : 1.0) - p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x);
  if (tx < t) { t = max(tx, 0.0); kind = 1.0; }
  float ty = d.y > 0.0 ? (C_CEIL - p.y) / max(d.y, 1e-4) : -p.y / min(d.y, -1e-4);
  if (ty < t) { t = max(ty, 0.0); kind = d.y > 0.0 ? 2.0 : 3.0; }
  return t;
}
// How much light passes the envelope at h.
float cOpen(vec3 h, float kind, float s) {
  if (kind > 1.5) return 0.0;
  if (kind > 0.5) {
    float r = length(vec2(h.z, h.y - C_AX)), az = abs(h.z);
    float o = cBand(${f(END_R - 0.08)} - r, 0.0, s) * cBand(abs(az - ${f(DOOR_W + 0.04)}), 0.05, s);
    if (az < ${f(DOOR_W)}) o *= cBand(DOOR_TOP - h.y, 0.0, s) * cBand(az, 0.06, s);
    else o *= cBand(2.2 - h.y, 0.0, s);
    return o;
  }
  float el = (h.y - C_AX) * inversesqrt(max(dot(vec2(h.z, h.y - C_AX), vec2(h.z, h.y - C_AX)), 1e-6));
  float o = cBand((${f(Math.sin(GLASS_HI))} - el) * ${f(R / Math.cos(GLASS_HI))}, 0.04, s) * cBand((el - ${f(Math.sin(GLASS_LO))}) * ${f(R / Math.cos(GLASS_LO))}, 0.06, s);
  o *= cBand(abs(abs(h.x) - ${f(RING_X)}), ${f(RING_W + 0.06)}, s);
  return o * cBand(abs(h.y - ${f(WAIST)}), ${f(WAIST_H / 2)}, s);
}
// Light from the cabin's own fittings.
vec3 cLamps(vec3 p, vec3 n) {
  // The two nearest downlights.
  float lx = clamp(floor((p.x + 0.7) / 1.4) * 1.4 - 0.7, -2.1, 0.7);
  float w = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 l = vec3(lx + float(i) * 1.4, C_CEIL - 0.05, 0.0) - p; float d2 = dot(l, l);
    float fade = 1.0 - smoothstep(0.5, 1.4, abs(l.x));
    l *= inversesqrt(d2);
    w += fade * (max(dot(n, l), 0.0) * 0.85 + 0.15) * smoothstep(0.2, 0.95, l.y) * 3.6 / (d2 + 0.6);
  }
  vec3 sum = C_WARM * w;
  // LED strips on the nearest jambs.
  float jx = ${f(RING_X)} + (abs(p.x) > ${f(RING_X)} ? 1.0 : -1.0) * ${f(RING_W + 0.045)};
  vec2 jr = vec2(abs(p.z), p.y - C_AX); float jl = length(jr) + 1e-4;
  vec3 jd = vec3((jx - abs(p.x)) * sign(p.x), jr.y / jl * (C_R - 0.1 - jl), sign(p.z) * jr.x / jl * (C_R - 0.1 - jl));
  float j2 = dot(jd, jd);
  float inBand = smoothstep(-1.4, -1.0, jr.y) * (1.0 - smoothstep(1.0, 1.3, jr.y));
  sum += C_COOL * (0.3 + 0.7 * max(dot(n, jd * inversesqrt(j2 + 1e-3)), 0.0)) * 0.55 * inBand / (j2 + 0.15);
  // LED strips along the head and sill of the glazing.
  vec3 c = vec3(0.0, 2.2 - p.y, (p.z < 0.0 ? -1.0 : 1.0) * 1.55 - p.z);
  float cd = dot(c, c);
  sum += C_COOL * (0.35 + 0.65 * max(dot(n, c * inversesqrt(cd + 1e-4)), 0.0)) * 0.3 / (cd + 0.25);
  vec2 sl = vec2(abs(p.z) - 1.42, p.y - 0.1);
  sum += C_COOL * 0.12 / (dot(sl, sl) + 0.2) * (0.4 + 0.6 * max(n.y, 0.0));
  sum += C_COOL * 0.35 * abs(n.x) * smoothstep(2.8, 3.3, abs(p.x));
  return (sum + mix(C_WARM, C_COOL, 0.75) * (0.08 + 0.05 * n.y)) * uLamp.x;
}
// Radiance of the cabin's inside where a reflected ray lands.
vec3 cInside(vec3 h, float kind, vec3 amb) {
  float alb = kind > 2.5 ? 0.05 : kind > 1.5 ? 0.42 : kind > 0.5 ? 0.08 : 0.4;
  vec3 c = amb * alb;
  if (uLamp.x <= 0.0) return c;
  vec3 lamp = mix(C_WARM, C_COOL, 0.35) * alb * 0.3;
  if (kind < 0.5) {
    float jx = abs(abs(abs(h.x) - ${f(RING_X)}) - ${f(RING_W + 0.03)});
    lamp += C_COOL * 0.5 * (1.0 - smoothstep(0.0, 0.12, jx));
    lamp += C_COOL * 0.3 * (1.0 - smoothstep(0.0, 0.15, abs(h.y - 2.2)));
  }
  if (kind > 1.5 && kind < 2.5) {
    float lx = clamp(floor(h.x / 1.4) * 1.4 + 0.7, -2.1, 2.1);
    lamp += C_WARM * 3.0 * (1.0 - smoothstep(0.04, 0.1, length(vec2(h.x - lx, h.z))));
  }
  return c + lamp * uLamp.x;
}
`.replace('DOOR_TOP', f(DOOR_H - 0.05));

const PARS = COMMON + pbrGlsl + /* glsl */ `
varying vec4 vSurf; varying vec2 vTx; varying vec3 vLoc, vNl;
uniform sampler2D tAtlas, tRubber, tRubberN;
vec3 cSunK = vec3(1.0);
// One tap pair per scan on medium; high and ultra also scatter tiles.
PbrSample cScan(int id, vec2 m, vec2 dx, vec2 dy) {
#ifdef C_RICH
  return pbrSample(id, m, dx, dy);
#else
  PbrSample s = pbrSampleLod(id, m, dx, dy, 0.0);
  if (pbrState.x < 0.01) return s;
  vec4 t0 = PBR_T[id * 4], t1 = PBR_T[id * 4 + 1], t2 = PBR_T[id * 4 + 2];
  float l = mod(t0.w, 64.0);
  PbrRaw r = pbrTap(l, m * t1.w, dx * t1.w, dy * t1.w, true);
  s.rel = r.a * t0.rgb; s.normal = r.d.xy * 2.0 - 1.0;
  s.dRough = (r.d.z - t2.y) * clamp(t2.x / max(t2.y, 0.05), 0.3, 1.5);
  return s;
#endif
}
float cLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * min(1.0, w * 2.0 / fw + 0.3); }
float cBox(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
vec3 cBump(vec3 v, vec3 n, float h) {
  vec3 px = dFdx(v), py = dFdy(v); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
  return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2));
}
// Sun reaching p through the shell and past rails and the bench. Evaluated in cabin space so it stays locked to the moving cabin.
float cSun(vec3 p, vec3 l) {
  float kind, t = cExit(p, l, kind), s = 0.008 + t * 0.012;
  float v = cOpen(p + l * t, kind, s);
  if (v <= 0.0) return 0.0;
  if (abs(l.z) > 0.05) {
    float sg = sign(l.z);
    float t1 = (sg * ${f(RAIL_Z)} - p.z) / l.z, t2 = (sg * ${f(RAIL2_Z)} - p.z) / l.z;
    if (t1 > 0.03) v *= cBand(abs(p.y + l.y * t1 - ${f(RAIL_Y)}), 0.018, 0.006 + t1 * 0.012);
    if (t2 > 0.03) v *= cBand(abs(p.y + l.y * t2 - ${f(RAIL2_Y)}), 0.015, 0.006 + t2 * 0.012);
  }
  if (p.y < ${f(BENCH.h - 0.06)} && l.y > 0.02) {
    vec3 h = p + l * ((${f(BENCH.h)} - p.y) / l.y);
    v *= cBand(cBox(abs(h.xz) - C_BC, C_BH), 0.0, 0.02);
  }
  return v;
}
`;

const SURF = /* glsl */ `
int pat = int(vSurf.w * 31.875 + 0.5);
float rough = vSurf.x, metal = vSurf.y, emit = vSurf.z * 7.97;
vec3 alb = diffuseColor.rgb;
vec2 tx = vTx; float fw = max(length(fwidth(tx)), 1e-4);
float near = 1.0 - smoothstep(0.003, 0.015, fw);
// Cabin-space projection, so wear doesn't repeat from part to part.
vec3 gN = normalize(vNl), aN = abs(gN);
vec2 pm = aN.y > 0.75 ? vLoc.xz : aN.x > aN.z ? vLoc.zy : vLoc.xy;
pm += vLoc.z > 0.0 ? vec2(0.0) : vec2(3.7, 1.3);
vec2 pdx = dFdx(pm), pdy = dFdy(pm), tdx = dFdx(tx), tdy = dFdy(tx);
vec3 vdx = dFdx(-vViewPosition), vdy = dFdy(-vViewPosition);
vec4 nz = texture2D(tNoise, tx * 0.6 + vLoc.y * 0.13);
vec4 wr = textureGrad(tWear, pm * 0.55, pdx * 0.55, pdy * 0.55);
vec2 tilt = vec2(0.0);
float hgt = 0.0;
bool outside = pat == 26 || pat == 27;
vec3 glow = vec3(0.0);
// Each bay, ring half and end wall is its own part.
float ax_ = abs(vLoc.x);
float seg_ = ax_ > 3.3 ? 9.0 : ax_ < ${f(RING_X - RING_W - 0.07)} ? 0.0 : ax_ < ${f(RING_X)} ? 1.0 : ax_ < ${f(RING_X + RING_W + 0.07)} ? 2.0 : 3.0;
float part = pbrHash(vec2(seg_ * sign(vLoc.x) + 20.0, sign(vLoc.z) + 3.0 * step(${f(WAIST)}, vLoc.y))) - 0.5;
float hand = 1.0 - smoothstep(0.15, 0.5, abs(vLoc.y - 1.1));
if (pat == 1 || pat == 20) {
  PbrSample sc = cScan(PBR_PAINTED_METAL, pm * 1.3, pdx * 1.3, pdy * 1.3);
  float lumA = dot(alb, vec3(0.33));
  alb *= mix(vec3(1.0), clamp(sc.rel, 0.7, 1.3), 0.35) * (0.95 + 0.08 * nz.r + (wr.a - 0.5) * 0.12);
  rough += sc.dRough * 0.8 + (nz.r - 0.5) * 0.16 + (wr.a - 0.5) * 0.25;
  tilt = sc.normal * 0.25;
  if (pat == 20) {
    // Separate ceiling panels, each a touch different and slightly out of true.
    vec2 id = vec2(floor(vLoc.x / 1.35 + 0.5), sign(vLoc.z));
    vec3 h3 = pbrHash3(id + 20.0) - 0.5;
    alb *= 1.0 + h3.x * 0.05;
    rough += h3.y * 0.12;
    tilt += h3.yz * 0.03;
    float dj = (fract(vLoc.x / 1.35) - 0.5) * 1.35;
    alb *= 1.0 - 0.35 * cLine(dj, 0.002, fw);
    // Dust gathers toward the air channel.
    alb *= 1.0 - 0.1 * (1.0 - smoothstep(0.2, 0.5, abs(vLoc.z))) * (0.4 + wr.a);
  } else {
    alb *= 1.0 + part * 0.1;
    rough += part * 0.08;
    tilt += vec2(part, fract(part * 7.0 + 0.5) - 0.5) * 0.02;
    // Grime and shoe marks low down, handling marks at hand height.
    float low = 1.0 - smoothstep(0.05, 0.45 + 0.2 * wr.a, vLoc.y);
    alb *= 1.0 - 0.2 * low * (0.5 + nz.a);
    vec3 rr; vec2 duv = pbrScatter(pm, vec2(0.9, 0.35), vec2(0.5, 0.16), 0.6, 5.0, rr);
    float smudge = wr.r * hand;
    if (lumA > 0.3) {
      if (vLoc.y < 0.6 && duv.x >= 0.0) pbrApplyDecal(pbrDecal(PBRD_SCUFF, duv, pdx / vec2(0.5, 0.16), pdy / vec2(0.5, 0.16)), 0.7 * low, alb, rough);
      alb *= 1.0 - 0.4 * wr.g * low - 0.14 * smudge;
    } else {
      // Pale scuffs and rubbed paint on the blue frames.
      alb = mix(alb, vec3(0.32, 0.34, 0.35), clamp(wr.g * low * 0.5 + wr.b * (0.05 + 0.2 * hand), 0.0, 0.6));
      alb += 0.012 * smudge;
    }
    rough += smudge * 0.2;
  }
} else if (pat == 16) {
  vec2 q = vec2(abs(vLoc.x), vLoc.z);
  // Hatches down the centre aisle, separated by rows of bench sockets, and strips along each side.
  float d1 = cBox(vec2(q.x - 0.92, q.y), vec2(0.55, 0.68));
  float d2 = cBox(vec2(q.x - 2.56, q.y), vec2(0.74, 0.68));
  float d3 = abs(q.x - 2.7) + max(abs(q.y) - 0.68, 0.0);
  float d4 = cBox(vec2(vLoc.x, abs(q.y) - 1.05), vec2(1.05, 0.2));
  float d5 = cBox(vec2(q.x - 2.3, abs(q.y) - 1.05), vec2(0.6, 0.2));
  // Every hatch is a separate sheet of rubber.
  vec2 cell = vec2(d1 < 0.0 ? 1.0 : d2 < 0.0 ? (q.x < 2.7 ? 2.0 : 3.0) : 4.0 + step(0.0, vLoc.z), sign(vLoc.x) + 2.0);
  vec3 h3 = pbrHash3(cell * 7.0);
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  vec2 ru = rot * tx * 1.6 + h3.xy * 5.0;
  float sc = clamp(dot(textureGrad(tRubber, ru, rot * tdx * 1.6, rot * tdy * 1.6).rgb, vec3(0.3, 0.6, 0.1)) / ${f(lum('rubber'))}, 0.4, 1.8);
  tilt = (textureGrad(tRubberN, ru, rot * tdx * 1.6, rot * tdy * 1.6).xy * 2.0 - 1.0) * 0.6;
  vec2 st = fract(tx / 0.012) - 0.5;
  float stud = (1.0 - smoothstep(0.22, 0.36, length(st))) * (1.0 - smoothstep(0.002, 0.006, fw));
  hgt = stud * 0.0006;
  alb *= (0.6 + 0.4 * sc) * (0.9 + 0.2 * nz.r) * (1.0 + 0.12 * stud) * (0.93 + 0.14 * h3.z);
  rough += (sc - 1.0) * 0.1 + (h3.x - 0.5) * 0.08;
  // Walking line down the centre aisle, spreading out beside the doors.
  float wq = vLoc.z / mix(0.4, 0.9, smoothstep(1.6, 2.6, q.x));
  float walk = exp(-wq * wq) * clamp(0.3 + wr.a * 1.3, 0.0, 1.3);
  float ln = max(max(cLine(d1, 0.008, fw), cLine(d2, 0.008, fw)), max(cLine(d3, 0.005, fw), max(cLine(d4, 0.005, fw), cLine(d5, 0.005, fw))));
  ln = max(ln, cLine(d1 + 0.022, 0.002, fw) * 0.8);
  vec2 rc = vec2(q.x - (q.x < 0.92 ? ${f(SOCKET.x0)} : ${f(SOCKET.x1)}), (fract(q.y / ${f(SOCKET.pitch)}) - 0.5) * ${f(SOCKET.pitch)});
  if (abs(q.y) < ${f(SOCKET.pitch * 3)}) { float rl = length(rc); ln = max(ln, max(cLine(rl - ${f(SOCKET.r)}, 0.007, fw), cLine(rl, 0.008, fw))); }
  alb = mix(alb, vec3(0.6, 0.6, 0.57) * (0.8 + 0.3 * nz.g), ln * (0.85 - 0.2 * walk * nz.g));
  rough = mix(rough + (nz.r - 0.5) * 0.12, 0.42, clamp(walk, 0.0, 1.0) * 0.7);
  alb *= 0.94 + 0.28 * walk;
  // Scuffs read both darker and lighter on rubber.
  vec2 su = rot * tx * 0.41 + h3.yx * 3.0;
  float scuff = textureGrad(tWear, su, rot * tdx * 0.41, rot * tdy * 0.41).g * (0.15 + 0.8 * walk) * smoothstep(0.4, 0.65, nz.a);
  alb = mix(alb, alb * 1.6 + 0.006, min(scuff, 1.0) * 0.55);
  rough += scuff * 0.15;
  vec3 rr; vec2 duv = pbrScatter(tx + 7.0, vec2(1.1, 0.8), vec2(0.7, 0.25), 0.55, 9.0, rr);
  if (duv.x >= 0.0) pbrApplyDecal(pbrDecal(PBRD_SCUFF, duv, pdx / vec2(0.7, 0.25), pdy / vec2(0.7, 0.25)), 0.9, alb, rough);
  // Dust along the edges.
  float edge = 1.0 - smoothstep(0.0, 0.35, min(1.45 - abs(vLoc.z), C_END - q.x));
  alb = mix(alb, vec3(0.11, 0.105, 0.095), edge * (0.15 + 0.4 * wr.a));
  rough = mix(rough, 0.85, edge * 0.6);
} else if (pat == 17) {
  PbrSample sc = cScan(PBR_GRANITE_HONED, tx * 1.5, tdx * 1.5, tdy * 1.5);
  float sp = texture2D(tNoise, tx * 1.3).b;
  alb *= 0.85 + 0.3 * nz.g;
  alb *= mix(vec3(1.0), clamp(sc.rel, 0.5, 1.8), 0.4);
  alb += vec3(0.035, 0.038, 0.045) * smoothstep(0.7, 0.85, sp) * near;
  // Satin where people sit, duller smudges and fine scratches.
  float sat = smoothstep(0.3, 0.7, wr.a);
  rough += (sat - 0.5) * 0.1 + sc.dRough * 0.3 + wr.r * 0.2 + wr.b * 0.15;
  alb += vec3(0.02) * wr.b + vec3(0.008) * wr.r;
  tilt = sc.normal * 0.1;
} else if (pat == 18) {
  vec2 g = tx / 0.026; g.x += mod(floor(g.y), 2.0) * 0.5;
  float hole = 1.0 - smoothstep(0.2, 0.32, length(fract(g) - 0.5));
  float k = 1.0 - smoothstep(0.006, 0.02, fw);
  float pid = pbrHash(vec2(floor(vLoc.x / 1.35 + 0.5) + 9.0, sign(vLoc.z) + 4.0)) - 0.5;
  alb *= mix(0.72, 1.0 - 0.85 * hole, k) * (1.0 + pid * 0.12 + (wr.a - 0.5) * 0.15);
} else if (pat == 19) {
  vec2 mu = vec2(tx.x, tx.y * 2.0 + vLoc.x);
  PbrSample sc = cScan(PBR_STEEL_BRUSHED, mu, tdx * vec2(1.0, 2.0), tdy * vec2(1.0, 2.0));
  float br = texture2D(tNoise, vec2(tx.x * 0.15, tx.y * 6.0)).g;
  // Grip marks haze the polish; handled stretches are rubbed brighter between them.
  vec4 mw = textureGrad(tWear, vec2(tx.x * 0.9 + vLoc.z, tx.y * 2.5 + vLoc.y), tdx * vec2(0.9, 2.5), tdy * vec2(0.9, 2.5));
  float grip = hand * smoothstep(0.35, 0.65, nz.a);
  rough = rough * (0.85 + 0.4 * nz.r + 0.3 * (br - 0.5)) + sc.dRough * 0.8 + (mw.a - 0.5) * 0.15;
  rough += mw.r * (0.3 + 0.35 * grip) + mw.b * 0.3 - grip * 0.06;
  alb *= (0.9 + 0.12 * br) * (1.0 - 0.35 * mw.r) * mix(1.0, clamp(sc.rel.g, 0.7, 1.3), 0.6);
  alb *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.15, vLoc.y));
  tilt = sc.normal * 0.2;
} else if (pat == 24) {
  PbrSample sc = cScan(PBR_FABRIC, pm * 1.5, pdx * 1.5, pdy * 1.5);
  alb *= clamp(sc.rel, 0.5, 1.6) * (0.8 + 0.4 * nz.g);
  tilt = sc.normal;
} else if (pat == 21 || pat == 25) {
  float on_ = 0.03 + 0.97 * smoothstep(0.0, 0.05, uLamp.x);
  float vary = 0.85 + 0.3 * pbrHash(floor(vLoc.xz * 0.7) + 11.0);
  glow = alb * emit * uLamp.y * on_ * vary;
  if (pat == 25) {
    float dot_ = 1.0 - smoothstep(0.1, 0.35, abs(fract(tx.x / 0.04) - 0.5));
    glow *= mix(0.6, 0.25 + 1.3 * dot_, 1.0 - smoothstep(0.006, 0.02, fw));
  }
  alb = vec3(pat == 25 ? 0.25 : 0.55);
} else if (pat == 22 || pat == 28) {
  vec4 sg = texture2D(tAtlas, tx); alb = mix(alb, sg.rgb, sg.a);
  if (pat == 22) { if (sg.a < 0.5) discard; rough += (wr.a - 0.5) * 0.2; alb *= 0.94 + 0.08 * nz.g; }
  if (pat == 28) { glow = alb * mix(1.0, 0.18, uLamp.w) * uLamp.z; alb *= 0.05; rough = 0.3 + wr.r * 0.3; }
  else glow = alb * 0.1 * uLamp.x;
} else if (pat == 23) {
  float sl = smoothstep(0.35, 0.5, abs(fract(tx.y / 0.016) - 0.5) * 2.0);
  alb *= mix(0.7, 0.3 + 1.2 * sl, 1.0 - smoothstep(0.004, 0.012, fw)) * (0.85 + 0.3 * wr.a);
} else if (pat == 26) {
  alb *= 0.92 + 0.12 * nz.r + (wr.a - 0.5) * 0.1;
  rough += 0.1 + (wr.a - 0.5) * 0.2;
  glow = alb * C_RIM * 0.05 * uLamp.w;
} else if (pat == 27) {
  glow = alb * emit * uLamp.w; alb = vec3(0.3);
}
roughnessFactor = clamp(rough, 0.05, 1.0); metalnessFactor = metal; diffuseColor.rgb = alb;
totalEmissiveRadiance = glow;
if (!outside) normal = pbrPerturb(normal, vdx, vdy, pdx, pdy, tilt);
if (pat == 16) normal = cBump(-vViewPosition, normal, hgt);
`;

const PRE = /* glsl */ `
vec3 cN = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * normal);
vec3 cL = mat3(uToLocal) * srLightDir;
float cAO = 1.0;
{
  vec3 p = vLoc;
  if (!outside) {
    // occlusion
    float rr = length(vec2(p.z, p.y - C_AX));
    float bd = cBox(abs(p.xz) - C_BC, C_BH);
    if (p.y < 0.05 && cN.y > 0.7) {
      cAO *= mix(0.55, 1.0, smoothstep(-0.2, 0.4, bd));
      cAO *= mix(0.5, 1.0, smoothstep(0.0, 0.4, C_R - rr));
      cAO *= mix(0.55, 1.0, smoothstep(0.0, 0.4, C_END - abs(p.x)));
      // Contact shade around the bench feet.
      vec2 fq = abs(p.xz);
      float fx = min(abs(fq.x - ${f(SOCKET.x0)}), abs(fq.x - ${f(SOCKET.x1)})), fz = min(abs(fq.y - ${f(BENCH.leg0)}), abs(fq.y - ${f(BENCH.leg1)}));
      cAO *= mix(0.4, 1.0, smoothstep(0.07, 0.2, length(vec2(fx, fz))));
    } else {
      cAO *= mix(0.55, 1.0, smoothstep(0.0, 0.4, p.y));
      if (bd < 0.02 && p.y < ${f(BENCH.h - 0.04)}) cAO *= 0.55;
      float rd = abs(abs(p.x) - ${f(RING_X)}) - ${f(RING_W)};
      if (rd > 0.0) cAO *= mix(0.7, 1.0, smoothstep(0.0, 0.25, rd + max(C_R - rr - 0.15, 0.0)));
      cAO *= mix(0.75, 1.0, smoothstep(0.0, 0.4, C_END - abs(p.x)) * 0.6 + 0.4);
      // Under the bag.
      if (abs(p.y - ${f(BENCH.h)}) < 0.01) cAO *= mix(0.35, 1.0, smoothstep(0.1, 0.26, length((p.xz - vec2(${f(BAG.x)}, ${f(BAG.z)})) * vec2(0.8, 1.1))));
      // Where the shoulders meet the ceiling.
      if (p.y > 2.2) cAO *= mix(0.7, 1.0, smoothstep(0.0, 0.25, length(vec2(abs(p.z) - ${f(CEIL_W)}, p.y - C_CEIL))));
    }
    // daylight through the glazing: strongest facing the flanks and ends
    // Brighter close to the glazing, dimmer in the middle and overhead.
    float toGlass = clamp(max(abs(p.z) / C_R, abs(p.x) / C_END), 0.0, 1.0);
    float side = (0.6 + 0.32 * abs(cN.z) + 0.22 * abs(cN.x) + 0.3 * max(cN.y, 0.0) - 0.2 * max(-cN.y, 0.0)) * (0.85 + 0.3 * toGlass);
    float sun = dot(cN, cL) > 0.0 ? cSun(p + cN * 0.03, cL) : 0.0;
    cSunK = vec3(0.93, 0.98, 1.0) * uDay.x * sun;
    float day = 1.0 - uLamp.w;
    // light bounced off the floor and linings, stronger on the side away from the sun
    float lit = 0.8 + 0.4 * max(dot(cN, -vec3(cL.x, 0.0, cL.z)), 0.0);
    // Light off the ground outside carries a little green.
    vec3 bounce = (srSkyColor * 1.2 + srLightColor * srLightIntensity * 0.22 * day) * uDay.z * lit * (0.8 - 0.3 * cN.y) * mix(vec3(1.0), vec3(1.06, 1.04, 0.88), day);
    vec3 rimGlow = C_RIM * uHub.z * (0.25 + 0.75 * max(dot(cN.yz, uHub.xy), 0.0));
#ifdef SR_LIT
    srSkyVis = side * uDay.y; srAO = cAO; srWetMask = 0.0; srPuddleMask = 0.0; srOwnFixtures = 1.0;
    srLocalIrradiance = bounce + rimGlow;
    if (uLamp.x > 0.0) srLocalIrradiance += cLamps(p, cN);
#endif
  } else {
#ifdef SR_LIT
    srPuddleMask = 0.0;
#endif
  }
}
`;

const POST = /* glsl */ `
#ifdef RE_IndirectSpecular
if (!outside && (roughnessFactor < 0.75 || metal > 0.3)) {
  vec3 V = mat3(uToLocal) * (transpose(mat3(viewMatrix)) * geometryViewDir);
  vec3 Rd = reflect(-V, cN);
  float kind, t = cExit(vLoc, Rd, kind);
  vec3 h = vLoc + Rd * t;
  float s = 0.02 + roughnessFactor * t * 0.8;
  float open_ = mix(cOpen(h, kind, s), 0.55, smoothstep(0.3, 0.8, roughnessFactor));
  vec3 amb = srSkyColor * 0.9 + srLightColor * srLightIntensity * 0.08 * (1.0 - uLamp.w);
  float nv = max(dot(normal, geometryViewDir), 0.0);
  vec3 F = material.specularColorBlended + (max(vec3(1.0 - material.roughness), material.specularColorBlended) - material.specularColorBlended) * pow(1.0 - nv, 5.0);
  reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * mix(0.2, 1.0, open_) + cInside(h, kind, amb) * F * (1.0 - open_) * cAO;
  // Daylight through the glazing shows as a sheen on the benches and floor.
  if (pat == 16 || pat == 17) reflectedLight.indirectSpecular += srSkyColor * (1.0 - uLamp.w) * F * open_ * cAO * (pat == 17 ? 1.6 : 0.8);
}
#endif
`;

export function cabinMaterial(u: CabinUniforms, rich = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.name = 'flyer-cabin';
  // The cabin carries its own lamps; street and flood lighting per pixel costs more than it adds up here.
  m.defines = { ...m.defines, SR_NO_DIRECT: '', ...(rich ? { C_RICH: '' } : {}) };
  return extendMaterial(m, {
    id: 'flyer-cabin', uniforms: u,
    apply(sh) {
      sh.vertexShader = 'attribute vec4 aSurf; varying vec4 vSurf; varying vec2 vTx; varying vec3 vLoc, vNl;\n' + inject(sh.vertexShader, 'begin_vertex', 'vSurf = aSurf; vTx = uv; vLoc = transformed; vNl = objectNormal;');
      let fs = inject(sh.fragmentShader, 'common', PARS);
      fs = inject(fs, 'lights_physical_fragment', SURF, 'before');
      fs = inject(fs, 'lights_physical_pars_fragment', `
void cDirect(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  if (cSunK.g <= 0.0) return;
  IncidentLight k = l; k.color *= cSunK; RE_Direct_Physical(k, p, n, v, cn, m, r);
}
#undef RE_Direct
#define RE_Direct cDirect
`);
      fs = inject(fs, 'lights_fragment_begin', PRE, 'before');
      fs = inject(fs, 'lights_fragment_end', POST);
      sh.fragmentShader = fs;
    },
  });
}

/** Glazing seen from inside: faint tint, Fresnel reflection of the cabin, smudges and rain. */
export function glassMaterial(u: CabinUniforms) {
  return new THREE.ShaderMaterial({
    name: 'flyer-glass', uniforms: bindSharedUniforms({ ...u }), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `attribute vec3 color; varying vec3 vL, vN, vC; varying vec2 vUv;
void main() { vL = position; vN = normal; vC = color; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: SR_GLSL + COMMON + /* glsl */ `
varying vec3 vL, vN, vC; varying vec2 vUv;
void main() {
  vec3 cam = (uToLocal * vec4(cameraPosition, 1.0)).xyz;
  vec3 n = normalize(vN), v = normalize(cam - vL);
  bool inside = dot(n, v) > 0.0;
  if (!inside) n = -n;
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float F = 0.045 + 0.75 * pow(1.0 - nv, 5.0);
  vec3 Rd = reflect(-v, n);
  float day = 1.0 - uLamp.w;
  vec3 amb = srSkyColor * 0.6 + srLightColor * srLightIntensity * 0.05 * day;
  vec3 wR = transpose(mat3(uToLocal)) * Rd;
  vec3 sky = mix(srHorizonColor, srSkyColor, clamp(wR.y * 2.0, 0.0, 1.0)) * mix(0.45, 1.0, smoothstep(-0.6, 0.3, wR.y));
  vec3 refl = sky;
  if (inside) {
    float kind, t = cExit(vL + n * 0.02, Rd, kind);
    vec3 h = vL + Rd * t;
    refl = mix(cInside(h, kind, amb), sky * 0.5, mix(cOpen(h, kind, 0.08), 0.5, 0.4));
  }
  vec2 q = vUv + vL.x * 0.37 + vL.z * 0.21;
  vec4 a = texture2D(tNoise, q * 0.45);
  vec2 gq = vec2(vL.x + vL.z * 1.7, vL.y) + (vL.z > 0.0 ? 0.0 : 0.43);
  vec4 w1 = texture2D(tWear, gq * 0.6), w2 = texture2D(tWear, gq.yx * 0.37 + 0.21);
  // Hands reach the glass around chest height and low down where children lean.
  float reach = max(1.0 - smoothstep(0.2, 0.55, abs(vL.y - 1.35)), 0.7 * (1.0 - smoothstep(0.1, 0.35, abs(vL.y - 0.85))));
  float smudge = (w1.r * 0.8 + w2.r * 0.5) * (0.25 + 0.75 * reach) * (0.5 + a.g) + w1.b * 0.08;
  float edge = 1.0;
  if (vC.b < 0.75) { vec2 sz = vC.rg * 4.0; edge = min(min(vUv.x, sz.x - vUv.x), min(vUv.y, sz.y - vUv.y)); }
  float dirt = (1.0 - smoothstep(0.0, 0.12 + 0.1 * a.a, edge)) * 0.5 + smoothstep(0.62, 0.95, a.r) * (0.4 + 0.6 * a.g) * 0.5;
  dirt *= 0.5 + 0.5 * (1.0 - smoothstep(1.2, 2.2, vL.y));
  vec3 L = mat3(uToLocal) * srLightDir;
  float fwd = pow(max(dot(-v, L), 0.0), 6.0);
  vec3 lit = amb + srLightColor * srLightIntensity * (0.05 + 0.5 * fwd) * day + C_WARM * uLamp.x * 0.1;
  float alpha = 0.05 + dirt * 0.08 + smudge * 0.07 + F * 0.6;
  vec3 col = refl * F * (inside ? 1.0 + 1.5 * uLamp.w : 1.4) * (1.0 - 0.4 * min(smudge, 1.0)) + vec3(0.5, 0.62, 0.62) * lit * (0.012 + dirt * 0.09)
    + vec3(0.8, 0.85, 0.85) * (lit + amb * 0.3) * smudge * (0.13 + 0.4 * fwd);
  if (!inside) { alpha = 0.55 + F * 0.4; col += vec3(0.02, 0.06, 0.08) * amb; }
  if (srWetness > 0.01) {
    vec2 g = vec2(vL.x + vL.z, vL.y) * vec2(40.0, 30.0);
    vec2 id = floor(g); float r = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
    vec2 o = fract(g) - 0.5 - (vec2(r, fract(r * 7.3)) - 0.5) * 0.5;
    float drop = (1.0 - smoothstep(0.08, 0.2, length(o * vec2(1.0, 0.8)))) * step(0.72, r) * srWetness;
    col += (sky * 0.6 + lit * 0.1) * drop; alpha += drop * 0.25;
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
