// Photographic night surfaces for the towers and the Bayfront frontage, read from one atlas shipped beside the bakes.
// Geometry is untouched, so existing bakes stay valid. Nothing above the tower tops is affected.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { canvasTexture } from '../_kit/kit';
import { BAY_OFF } from './baylook';
import { FLOOR, LOBBIES } from './forecourt';
import { HALF, ORIGIN, TOWERS } from './layout';
import { BAYS, beamOf, FLOOR as PFLOOR, hasRoom, LOW, UPPER } from './podium-front';
import { HALLS } from './podium-plan';

/** Two rooms per 5.5 m bay, a golden atrium and cladding that keeps some of the street light. */
const PL = {
  per: 2, dens: 0.58, room: 1.6, tint: [1.1, 0.88, 0.6],
  atrium: 1.1, wall: 0.65, wallT: [0.95, 0.85, 1.1],
  inside: 1.3, clad: 0.6, cladK: 1.05, art: 1.2,
};
const f = (n: number) => n.toFixed(3);
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
const v4 = (c: readonly number[]) => `vec4(${c.map(f).join(', ')})`;

const AW = 2048, AH = 2304;
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
export const photoUniforms = { uPh: { value: blank as THREE.Texture } };

async function loadPhotos() {
  // The extension is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead('landmarks/marina-bay-sands/night.webp');
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    // A canvas lets the kit block-compress the atlas at low and medium.
    const t = canvasTexture(img.width, img.height, (g) => g.drawImage(img, 0, 0));
    img.close();
    if (!t) return;
    t.name = 'mbs-night'; t.anisotropy = 16;
    photoUniforms.uPh.value = t;
  } catch (e) { console.warn('marina-bay-sands: night atlas unavailable', e); }
}
// Settles before the landmark builds, so the first frame and the texture packer see the atlas.
moduleLoad(loadPhotos());

export const PHOTO_PARS = /* glsl */`
uniform sampler2D uPh;
// The 1x1 stand-in means the atlas is missing.
float phOn() { return textureSize(uPh, 0).x > 1 ? 1.0 : 0.0; }
vec3 phC = vec3(0.0);
// 0 near the building, 1 from across the bay.
float phFar() { return smoothstep(300.0, 650.0, distance(vLmWorld, cameraPosition)); }
float phK = 0.0, phSpec = 1.0;
// rect in atlas pixels from the top left; p in 0..1 with v up; g = gradients in p units.
vec3 phRect(vec4 rect, vec2 p, vec2 gx, vec2 gy) {
  vec2 full = vec2(${AW}.0, ${AH}.0), s = rect.zw / full;
  gx = clamp(gx, -0.08, 0.08) * s; gy = clamp(gy, -0.08, 0.08) * s;
  vec2 pad = 4.0 / rect.zw;
  p = clamp(p, pad, 1.0 - pad);
  return textureGrad(uPh, vec2(rect.x, full.y - rect.y - rect.w) / full + p * s, gx, gy).rgb;
}
vec3 phPlate(float id, vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(mod(id, 4.0) * 512.0, floor(id / 4.0) * 288.0, 512.0, 288.0), p, gx, gy); }
// Each room keeps the right four fifths of its photograph.
vec3 phRoom(float id, vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(mod(id, 8.0) * 256.0, 1920.0 + floor(id / 8.0) * 96.0, 256.0, 96.0), vec2((p.x - 0.2) * 1.25, p.y), gx * vec2(1.25, 1.0), gy); }
vec3 phAtr(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(0.0, 1152.0, 576.0, 768.0), p, gx, gy) * ${f(PL.atrium)}; }
vec3 phWall(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(576.0, 1152.0, 256.0, 512.0), p, gx, gy); }
vec3 phPier(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(832.0, 1152.0, 256.0, 512.0), p, gx, gy); }
vec3 phCeil(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(1088.0, 1152.0, 480.0, 480.0), fract(p), gx, gy); }
vec3 phPave(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(1568.0, 1152.0, 480.0, 480.0), fract(p), gx, gy); }
vec3 phArt(vec2 p, vec2 gx, vec2 gy) { return phRect(vec4(576.0, 1664.0, 1472.0, 256.0), p, gx, gy); }
float phMir(float x) { return 1.0 - abs(fract(x * 0.5) * 2.0 - 1.0); }
// Display-referred linear colour to scene radiance, inverting the filmic curve.
vec3 phScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  vec3 x = pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08;
  #ifdef SR_LIT
  if (srBound) return x / max(srExposure, 0.5);
  #endif
  return x * 0.6;
}
// A one-point photograph wrapped over a virtual room. o = point on the opening (0..1), d = ray (right, up, inward).
vec2 phBox(vec2 o, vec3 d, vec3 size, float back) {
  vec3 p0 = vec3(o * size.xy, 0.0);
  vec3 r = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.08));
  vec3 t = (vec3(r.x > 0.0 ? size.x : 0.0, r.y > 0.0 ? size.y : 0.0, size.z) - p0) / r;
  vec3 h = (p0 + r * min(t.x, min(t.y, t.z))) / size;
  float k = 1.0 / (1.0 + h.z * (1.0 / back - 1.0));
  return vec2(0.5, 0.42) + (h.xy - vec2(0.5, 0.42)) * k;
}
// Ease oblique rays so interiors stay readable from along the street.
vec3 phEase(vec3 d) { vec2 s = d.xy / max(d.z, 0.15); return vec3(s / (1.0 + abs(s) * vec2(2.2, 3.0)), 1.0); }
`;

export const PHOTO_LIT = /* glsl */`
if (phK > 0.0) {
  float keep = 1.0 - phK;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= mix(1.0, phSpec, phK); reflectedLight.indirectSpecular *= mix(1.0, phSpec, phK);
  totalEmissiveRadiance = totalEmissiveRadiance * keep + phScene(phC) * phK * uLmGlow;
}
`;

// ---------- tower lobbies ----------
const LOBBY_IMG: Record<string, [number, number]> = { reception: [0, 4], cafe: [1, 7], gallery: [3, 5], garden: [2, 2], arcade: [6, 5], grand: [0, 3] };
const lob = LOBBIES.map((L) => {
  const w = L.x1 - L.x0, full = L.top - FLOOR, rows = Math.max(1, Math.round(full / 6.5)), h = full / rows, n = Math.max(1, Math.round(w / (h * 1.7)));
  const [a, b] = LOBBY_IMG[L.style];
  return {
    A: v4([L.F.o[0], L.F.o[2], L.F.ax[0], L.F.ax[2]]),
    B: v4([L.F.out[0], L.F.out[2], L.z0, L.depth]),
    C: v4([L.x0, L.x1, L.top, n]),
    D: v4([a, b, L.F.ax[0] * L.F.out[2] - L.F.ax[2] * L.F.out[0] > 0 ? 1 : -1, rows]),
  };
});
const arr = (name: string, xs: string[]) => `const vec4 ${name}[${xs.length}] = vec4[${xs.length}](${xs.join(', ')});`;

export const TOWER_PHOTO_PARS = /* glsl */`
${arr('phLA', lob.map((l) => l.A))}
${arr('phLB', lob.map((l) => l.B))}
${arr('phLC', lob.map((l) => l.C))}
${arr('phLD', lob.map((l) => l.D))}
const vec3 phTS = ${v3(TOWERS.map((t) => t.s - HALF))};
// Arc coordinates (s, d) of a landmark-local point.
vec2 phArc(vec2 p) { vec2 q = p - vec2(-330.3, -208.9); return vec2((0.729548 - atan(q.y, q.x)) * 538.0, length(q) - 538.0); }
float phLit(vec2 c, float dens) {
  float run = floor((c.y + floor(lmH(vec2(c.x, 3.0)) * 4.0)) / 3.0);
  float grp = lmN(vec2(c.x * 0.35, c.y * 0.13) + 3.0);
  float p = clamp(dens * (0.45 + 1.1 * smoothstep(0.25, 0.75, grp)) * (0.35 + 1.3 * lmH(vec2(c.x, run) + 9.3)), 0.0, 0.95);
  return step(lmH(c + 23.1), p);
}
// One hotel room. c = cell id, o in 0..1, size in metres.
vec3 phHotel(vec2 c, vec2 o, vec3 d, vec2 size, float px, float share) {
  float sd = lmH(c + 8.8), id = floor(fract(sd * 17.31) * 32.0);
  // Seen from across the bay fewer rooms read as lit, and warmer.
  float far = phFar();
  float on = phLit(c, ${f(PL.dens)} * share * (1.0 - ${BAY_OFF ? '0.5' : '0.6'} * far));
  vec2 p = phBox(o, phEase(d), vec3(size, 2.2), 0.72);
  p.x = 0.2 + 0.2 * fract(sd * 3.7) + p.x * 0.6;
  if (fract(sd * 5.1) > 0.5) p.x = 1.0 - p.x;
  vec3 C = phRoom(id, p, vec2(px / size.x, 0.0), vec2(0.0, px / size.y));
  float br = fract(sd * 7.0); br = 0.7 + 0.6 * br;
  vec3 tint = ${v3(PL.tint)} * mix(vec3(1.05, 0.95, 0.82), vec3(0.95, 1.0, 1.1), fract(sd * 13.0));
  tint *= mix(vec3(1.0), vec3(0.95, 0.72, 0.45), far);
  return on > 0.5 ? C * tint * br * ${f(PL.room)} : C * vec3(0.5, 0.6, 0.9) * 0.025;
}
// Lobby interior seen through the point P along ray D. Returns false outside every lobby.
bool phLobby(vec3 P, vec3 D, float inset, float px, out vec3 C) {
  C = vec3(0.0);
  for (int i = 0; i < ${lob.length}; i++) {
    vec4 A = phLA[i], B = phLB[i], Cc = phLC[i], E = phLD[i];
    vec2 q = P.xz - A.xy;
    float x = dot(q, A.zw), z = B.z - dot(q, B.xy);
    if (x < Cc.x - 0.3 || x > Cc.y + 0.3 || z < inset || z > B.w + 0.5 || P.y > Cc.z + 0.3 || P.y < 0.0) continue;
    vec3 d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, B.xy));
    if (d.z < 0.02) return false;
    vec3 o = vec3(x, P.y, z) - d * (z / d.z);
    float W = Cc.y - Cc.x, H = (Cc.z - ${f(FLOOR)}) / E.w, cw = W / Cc.w;
    float u = clamp(o.x - Cc.x, 0.0, W - 0.01), cell = floor(u / cw);
    float yy = clamp((o.y - ${f(FLOOR)}) / H, 0.0, E.w - 0.001), row = floor(yy);
    vec2 op = vec2(fract(u / cw), yy - row);
    vec3 e = phEase(d);
    if (E.z < 0.0) { op.x = 1.0 - op.x; e.x = -e.x; }
    vec2 p = phBox(op, e, vec3(cw, H, cw * 0.4), 0.7);
    if (mod(cell, 4.0) > 1.5) p.x = 1.0 - p.x;
    float id = mod(cell, 2.0) < 0.5 ? E.x : E.y;
    if (row > 0.5) id = mod(cell, 2.0) < 0.5 ? 13.0 : 4.0;
    float slab = E.w > 1.5 ? smoothstep(0.0, 0.06, min(op.y, 1.0 - op.y)) : 1.0;
    C = phPlate(id, p, vec2(px / cw * clamp(1.0 / d.z, 1.0, 3.0), 0.0), vec2(0.0, px / H)) * ${f(PL.inside * 1.4)} * vec3(1.05, 1.0, 0.9) * (0.85 + 0.3 * lmH(vec2(cell + row * 7.0, float(i)))) * mix(0.15, 1.0, slab);
    return true;
  }
  return false;
}
`;

export const TOWER_PHOTO = /* glsl */`
  vec3 phP = vLmWorld - ${v3(ORIGIN)};
  float phN = phOn() * smoothstep(0.2, 0.8, uLmNight) * step(phP.y, 178.0);
  if (phN > 0.0) {
    vec3 D = normalize(vLmWorld - cameraPosition);
    float wpx = max(min(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))), 1e-3);
    vec3 C;
    if (kind == 0) {
      float tower = floor(uv.x / 183.0 + 0.2), x = uv.x - tower * 183.0, y = uv.y;
      float bx = x / bay, fl = y / 3.0, fy = floor(fl);
      bool core = tower < 0.5 ? (bx > 5.0 && bx < 7.0 && y < 162.0)
        : tower < 1.5 ? (bx > 5.0 && bx < 8.0 && (bx < 7.0 || y < 129.0 || mod(fy, 2.0) < 0.5) && y < 168.0)
        : (bx > 5.0 && bx < 8.0 && y < 165.0);
      float slot = max(lmBand(bx, 2.25, 1.25, 0.01), lmBand(bx, 9.1, 1.0, 0.01)) * lmBand(y, 76.6, 1.2, 0.01);
      if (!core && slot < 0.5) {
        float cx = bx * ${f(PL.per)};
        vec2 o = vec2(fract(cx), fract(fl));
        vec3 H = phHotel(vec2(floor(cx) + tower * 40.0, fy), vec2(o.x, clamp((o.y - 0.06) / 0.88, 0.0, 1.0)), rv, vec2(bay / ${f(PL.per)}, 2.64), px, 1.0);
        float mun = mbCov(bx * 3.0, 0.0, 0.02, fw.x * 3.0 / bay);
        float edge = mbCov(cx, 0.5, ${BAY_OFF ? '0.47' : 'mix(0.47, 0.38, phFar())'}, fw.x / bay * ${f(PL.per)}) * mbCov(fl, 0.5, ${BAY_OFF ? '0.45' : 'mix(0.45, 0.38, phFar())'}, fw.y / 3.0);
        H *= 1.0 + 0.5 * clamp(abs(rv.x) / rv.z * 0.8 / bay, 0.0, 1.0);
        phC = H * edge * (1.0 - 0.8 * mun) + vec3(0.006, 0.008, 0.013);
        phK = phN; phSpec = 0.6;
      } else if (core && y < 120.0) {
        // Lit lift lobby strip on the south edge of the core.
        float strip = lmBand(bx, 5.5, 0.15, fw.x / bay) * mbCov(fl, 0.5, 0.4, fw.y / 3.0);
        float segOn = step(1.5, mod(fy + tower * 4.0, 17.0));
        vec2 o = vec2(0.3 + clamp((bx - 5.35) / 0.3, 0.0, 1.0) * 0.4, fract(fl));
        vec3 H = phRoom(floor(lmH(vec2(fy, tower)) * 32.0), o, vec2(px / 4.0, 0.0), vec2(0.0, px / 3.0));
        phC = H * ${v3(PL.tint)} * ${BAY_OFF ? '0.9' : '0.35'} * strip * segOn + vec3(0.005, 0.006, 0.01);
        phK = phN; phSpec = 0.4;
      }
    } else if (kind <= 2) {
      float tower = floor(uv.x / 183.0 + 0.2), x = uv.x - tower * 183.0;
      // East facade: the same two cells per bay, a little sparser.
      vec2 g = vec2(x / bay * ${f(PL.per)}, uv.y / 3.0);
      vec3 H = phHotel(floor(g) + vec2(tower * 40.0, 200.0), fract(g), rv, vec2(bay / ${f(PL.per)}, 3.0), px, 0.75);
      H *= mbCov(g.x, 0.5, 0.44, fw.x / bay * ${f(PL.per)});
      if (kind == 2) H *= mbCov(g.y, 0.45, 0.33, fw.y / 3.0);
      phC = H * 0.8 + vec3(0.006, 0.008, 0.013); phK = phN; phSpec = 0.6;
    } else if (kind == 4) {
      float wid = floor((uv.x + 10.0) / 100.0), wx = uv.x - wid * 100.0;
      bool ret = wx > 40.0;
      float a = ret ? 0.1 + (wx - 50.0) * 0.05 : clamp(wx / 15.0, 0.0, 1.0);
      if (mod(wid, 2.0) > 0.5) a = 1.0 - a;
      // Photographed panels under a flood that is warm at the foot and lavender higher up.
      vec2 k = vec2(1.0 / 15.0, 1.0 / 30.0);
      vec3 W = phWall(vec2(a, phMir(max(uv.y, 0.0) / 30.0)), lmDu1 * k, lmDu2 * k);
      vec3 wash = mix(vec3(1.15, 0.9, 0.78), ${v3(PL.wallT)}, smoothstep(4.0, 50.0, uv.y));
      float fall = (0.8 + 0.4 * exp(-max(uv.y, 0.0) / 50.0)) * (0.7 + 0.4 * sin(clamp(a, 0.0, 1.0) * 3.1416));
      phC = W * wash * fall * ${f(PL.wall)} * (ret ? 0.55 : 1.0) * (0.85 + 0.25 * lmH(vec2(wid, 3.1)));
      phK = phN; phSpec = 0.2;
    } else if (kind == 20) {
      vec2 sz = vec2(42.0, 56.0);
      vec3 e = phEase(rv);
      vec2 m = vec2(uv.x, phP.y - 8.0) + e.xy * 3.0;
      vec2 p = vec2(phMir(m.x / sz.x), clamp(m.y / sz.y, 0.0, 1.0));
      float fr = max(mbCov(uv.x / 2.75, 0.0, 0.02, fw.x / 2.75), mbCov(uv.y / 3.0, 0.0, 0.02, fw.y / 3.0));
      phC = phAtr(p, lmDu1 / sz, lmDu2 / sz) * (1.0 - 0.85 * fr) * (1.0 - 0.35 * phFar()); phK = phN; phSpec = 0.25;
    } else if (kind == 21) {
      if (t5.y > 0.5) {
        if (phLobby(phP, D, -0.5, wpx, C)) { phC = C * (1.0 - 0.8 * mbCov(uv.x / 1.85, 0.0, 0.025, fw.x / 1.85)); phK = phN; phSpec = 0.3; }
      } else {
        vec2 g = uv / t1.xy;
        phC = phHotel(floor(g) + 400.0, fract(g), rv, t1.xy, px, 1.0) * mbCov(g.y, 0.5, 0.42, fw.y / 3.0);
        phK = phN; phSpec = 0.3;
      }
    } else if (kind == 26) {
      // Fins catch light from the lit room on their side.
      vec2 arc = phArc(phP.xz);
      float tower = arc.x > phTS.z - 5.0 ? 2.0 : arc.x > phTS.y - 5.0 ? 1.0 : 0.0;
      float s0 = tower > 1.5 ? phTS.z : tower > 0.5 ? phTS.y : phTS.x;
      vec2 q = phP.xz - vec2(-330.3, -208.9), north = normalize(vec2(q.y, -q.x));
      float line = floor((arc.x - s0) / bay + 0.5) * ${f(PL.per)};
      float cell = dot(lmWorldN.xz, north) > 0.0 ? line : line - 1.0;
      vec2 c = vec2(cell + tower * 40.0, floor(uv.y / 3.0));
      float on = (cell >= 5.0 * ${f(PL.per)} && cell < 8.0 * ${f(PL.per)}) ? 0.0 : phLit(c, ${f(PL.dens)} * (1.0 - 0.5 * phFar()));
      phC = vec3(1.0, 0.7, 0.4) * on * 0.2 * (1.0 - uv.x) * (1.0 - uv.x) + vec3(0.008, 0.01, 0.016);
      phK = phN * 0.8; phSpec = 0.7;
    } else if (kind == 24 || kind == 25) {
      if (phLobby(phP, D, kind == 25 ? 0.4 : -0.8, wpx, C)) { phC = C; phK = phN; phSpec = 0.0; }
    } else if (kind == 23) {
      if (phP.y > 0.6 && phLobby(phP, D, 2.3, wpx, C)) { phC = C; phK = phN; phSpec = 0.0; }
      else if (lmU0.y > 0.5 && phP.y < 30.0 && t0.y < 0.3) {
        int pat = int(lmU0.x + 0.5);
        vec2 arc = phArc(phP.xz);
        if (lmWorldN.y < -0.5) {
          phC = phCeil(arc / 6.0, vec2(wpx / 6.0, 0.0), vec2(0.0, wpx / 6.0)) * vec3(1.0, 0.9, 0.8) * 0.55;
        } else if (lmWorldN.y > 0.5) {
          float pool = 0.25 + 0.5 * exp(-abs(fract(arc.x / 6.0) - 0.5) * 4.0);
          phC = phPave(arc / 8.0, vec2(wpx / 8.0, 0.0), vec2(0.0, wpx / 8.0)) * vec3(1.0, 0.85, 0.7) * pool;
        } else if (pat == 1 && lmU0.w < 2.0) {
          // Piers: one photographed uplight beam on each face.
          phC = phPier(vec2(phMir(uv.x / 2.8), clamp((phP.y - 0.9) / 9.0, 0.0, 1.0)), vec2(wpx / 2.8, 0.0), vec2(0.0, wpx / 9.0)) * vec3(1.05, 0.95, 0.82);
        } else {
          vec2 sz = vec2(16.0, 9.0);
          phC = phPlate(15.0, vec2(phMir((arc.x + arc.y) / sz.x), clamp(phP.y / sz.y, 0.0, 1.0) * 0.7 + 0.1), vec2(wpx / sz.x, 0.0), vec2(0.0, wpx / sz.y)) * clamp(dot(vLmColor.rgb, vec3(0.33)) * 2.0, 0.4, 1.2) * (0.8 + 0.4 * lmN(arc * 0.15));
        }
        phC *= ${f(PL.cladK)}; phK = phN * ${f(PL.clad)}; phSpec = 0.4;
      }
    }
  }
`;

// ---------- podium frontage ----------
const GROUND: Record<string, number[]> = { dining: [8, 11], boutique: [10], lobby: [9, 6], foyer: [9, 6, 3], lounge: [7, 1] };
const bays = BAYS.flat().map((q) => {
  const top = beamOf(HALLS[q.hall]), g = GROUND[q.ground] ?? [9];
  // mode: 0 none, 1 ground room, 2 ground and upper, 3 portal, 4 decks
  const mode = q.upper === 'decks' ? 4 : q.upper === 'portal' ? 3 : !hasRoom(q) ? 0 : q.upper === 'grid' || q.upper === 'corner' ? 2 : 1;
  const art = q.ground === 'lightbox' ? 1 : 0;
  return [
    v4([q.o[0], q.o[1], q.u[0], q.u[1]]),
    v4([q.x0, q.x1, q.z, q.back]),
    v4([mode, g[q.i % g.length], 12 + ((q.i + q.hall) % 3), top]),
    v4([q.w, q.t0, art, q.r]),
  ];
});
// Bays run in order around the site, so each slice of angle needs only a few candidates.
const CENTRE = [-330.3, -208.9], BINS = 64, REACH = 2.5;
const spans = BAYS.flat().map((q) => {
  const at = (x: number, z: number) => Math.atan2(q.o[1] + q.u[1] * x + q.u[0] * z - CENTRE[1], q.o[0] + q.u[0] * x - q.u[1] * z - CENTRE[0]);
  const a = [-1, q.w + 1].flatMap((x) => [q.back - 1.2, REACH + 0.2].map((z) => at(x, z)));
  return [Math.min(...a), Math.max(...a)];
});
const A0 = Math.min(...spans.map((s) => s[0])) - 0.001, A1 = Math.max(...spans.map((s) => s[1])) + 0.001;
const bins = Array.from({ length: BINS }, (_, k) => {
  const lo = A0 + ((A1 - A0) * k) / BINS - 0.0005, hi = A0 + ((A1 - A0) * (k + 1)) / BINS + 0.0005;
  const hit = spans.flatMap((s, i) => (s[0] < hi && s[1] > lo ? [i] : []));
  return hit.length ? [hit[0], hit[hit.length - 1] + 1] : [0, 0];
});
const SPAN = Math.max(1, ...bins.map(([a, b]) => b - a));

export const PODIUM_PHOTO_PARS = /* glsl */`
${[0, 1, 2, 3].map((k) => arr('phB' + k, bays.map((b) => b[k]))).join('\n')}
const ivec2 phBins[${BINS}] = ivec2[${BINS}](${bins.map(([a, b]) => `ivec2(${a}, ${b})`).join(', ')});
int phFind(vec2 p, float reach, out vec2 l) {
  l = vec2(0.0);
  vec2 c = p - vec2(${CENTRE.map(f).join(', ')});
  int bin = int(floor((atan(c.y, c.x) - ${A0.toFixed(5)}) * ${(BINS / (A1 - A0)).toFixed(4)}));
  if (bin < 0 || bin >= ${BINS}) return -1;
  ivec2 r = phBins[bin];
  // The trip count must be the same for the whole draw: a per-pixel count slows every podium pixel.
  for (int j = 0; j < ${SPAN}; j++) {
    int i = r.x + j;
    if (i >= r.y) break;
    vec4 A = phB0[i]; vec2 q = p - A.xy;
    float x = dot(q, A.zw), z = dot(q, vec2(-A.w, A.z));
    if (x > -0.8 && x < phB3[i].x + 0.8 && z < reach && z > phB1[i].w - 1.0) { l = vec2(x, z); return i; }
  }
  return -1;
}
vec3 phHall(float id, vec2 o, vec3 d, vec2 size, float px, float flip) {
  vec2 p = phBox(clamp(o, 0.0, 1.0), phEase(d), vec3(size, size.x * 0.4), 0.7);
  if (flip > 0.5) p.x = 1.0 - p.x;
  return phPlate(id, p, vec2(px / size.x, 0.0), vec2(0.0, px / size.y)) * ${f(PL.inside)};
}
`;

export const PODIUM_PHOTO = /* glsl */`
  float phN = phOn() * smoothstep(0.2, 0.8, uLmNight);
  if (phN > 0.0 && (kind == 1 || kind == 10 || kind == 14 || kind == 15 || kind == 16 || kind == 17 || kind == 18)) {
    vec3 P = vLmWorld - ${v3(ORIGIN)};
    vec3 D = normalize(vLmWorld - cameraPosition);
    float wpx = max(min(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))), 1e-3);
    vec2 l = vec2(0.0);
    int i = -1;
    if (kind != 18 && kind != 14 && P.y < ${f(Math.max(...HALLS.map(beamOf)) + 4)}) i = phFind(P.xz, ${f(REACH)}, l);
    if (kind == 18) {
      float st = lmU0.x, lev = floor(uv.y / st), seed = floor(vLmInfo.z * 10.0 + 0.5);
      float r = lmH(vec2(seed, lev)), r2 = lmH(vec2(seed + 7.0, lev));
      float id = yW < 6.0 ? 8.0 + floor(r2 * 4.0) : 12.0 + floor(r2 * 3.0);
      float br = mix(0.12, 0.6 + 0.7 * r2, step(r, max(t4.x, 0.7)));
      phC = phHall(id, vec2(uv.x / t1.x, fract(uv.y / st)), rv, vec2(t1.x, st), px, r) * br * glassK;
      phK = phN; phSpec = 0.35;
    } else if (kind == 14) {
      int part = int(lmU0.x + 0.5);
      if (part == 0) {
        vec2 k = vec2(1.0 / 28.8, 1.0 / 5.04);
        phC = phArt(vec2(phMir(uv.x * k.x), uv.y * k.y), lmDu1 * k, lmDu2 * k) * ${f(PL.art)};
        phK = phN; phSpec = 0.3;
      }
    } else if (i >= 0) {
      vec4 A = phB0[i], B = phB1[i], Cc = phB2[i], E = phB3[i];
      int mode = int(Cc.x + 0.5);
      vec2 n = vec2(-A.w, A.z);
      float W = B.y - B.x, top = Cc.w;
      bool art = E.z > 0.5;
      if (kind == 16 || kind == 17) {
        vec3 d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, n));
        if (mode > 0 && mode < 4 && l.y < B.z + 0.05 && d.z > 0.02) {
          float z = B.z - l.y;
          vec2 o = vec2(l.x, P.y) - d.xy * (z / d.z);
          float u = (o.x - B.x) / W;
          if (mode == 3) {
            phC = phHall(2.0, vec2(u, (o.y - ${f(PFLOOR)}) / (top - ${f(PFLOOR)})), d, vec2(W, top - ${f(PFLOOR)}), wpx, E.w);
          } else if (P.y < ${f(LOW + 0.6)}) {
            phC = phHall(Cc.y, vec2(u, (o.y - ${f(PFLOOR)}) / ${f(LOW - PFLOOR)}), d, vec2(W, ${f(LOW - PFLOOR)}), wpx, E.w);
          } else {
            float h = (top - ${f(UPPER)}) * 0.5, lv = clamp(floor((P.y - ${f(UPPER)} + 0.4) / h), 0.0, 1.0);
            float r = lmH(vec2(float(i), lv + 3.0));
            phC = phHall(12.0 + mod(Cc.z + lv, 3.0), vec2(u, (o.y - ${f(UPPER)}) / h - lv), d, vec2(W, h), wpx, r) * (r < 0.2 ? 0.15 : 0.7 + 0.6 * r);
          }
          phK = phN; phSpec = 0.0;
        }
      } else if (t0.y < 0.35 && !(kind == 1 && t8.x > 0.9) && P.y < top + 4.0) {
        float along = E.y + l.x, depth = l.y - B.z;
        vec3 spill = art ? vec3(0.35, 0.5, 1.3) : vec3(1.0, 0.86, 0.7);
        float alb = clamp(dot(vLmColor.rgb, vec3(0.33)) * 2.0, 0.35, 1.2);
        if (lmWorldN.y > 0.5) {
          float k = 0.12 + 0.6 * exp(-max(depth, 0.0) / 4.0) * (mode > 0 || art ? 1.0 : 0.3);
          phC = phPave(vec2(along, l.y) / 8.0, vec2(wpx / 8.0, 0.0), vec2(0.0, wpx / 8.0)) * spill * k;
        } else if (lmWorldN.y < -0.5) {
          phC = phCeil(vec2(along, l.y) / 7.0, vec2(wpx / 7.0, 0.0), vec2(0.0, wpx / 7.0)) * mix(vec3(1.0), spill, 0.6) * (P.y > 10.0 ? 0.55 : 0.7);
        } else if (l.y > -1.8 && P.y < top && (l.x < 1.5 || l.x > E.x - 0.9)) {
          float across = abs(dot(lmWorldN.xz, n)) > 0.7 ? (l.x > E.x * 0.5 ? l.x - E.x : l.x) : l.y + 0.6;
          phC = phPier(vec2(0.5 + across / 2.4, clamp((P.y - 0.9) / (top * 0.9), 0.0, 1.0)), vec2(wpx / 2.4, 0.0), vec2(0.0, wpx / top)) * mix(vec3(1.0), spill, art ? 0.5 : 0.0);
        } else {
          vec2 sz = vec2(20.0, 11.25);
          float u = abs(dot(lmWorldN.xz, n)) > 0.7 ? along : l.y;
          float v = P.y > top - 1.5 ? 0.25 + (P.y - top + 1.5) / 12.0 : (P.y > ${f(UPPER)} ? (P.y - ${f(UPPER)}) : P.y) / sz.y;
          phC = phPlate(15.0, vec2(phMir(u / sz.x), clamp(v, 0.0, 1.0)), vec2(wpx / sz.x, 0.0), vec2(0.0, wpx / sz.y)) * mix(vec3(1.0), spill, art ? 0.5 : 0.0) * alb * (0.8 + 0.4 * lmN(vec2(along, P.y) * 0.12));
        }
        phC *= ${f(PL.cladK)}; phK = phN * ${f(PL.clad)}; phSpec = 0.4;
      }
    }
  }
`;
