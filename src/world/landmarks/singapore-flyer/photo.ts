// Photographic night treatment of the terminal and wheel, read from one atlas shipped beside the bakes.
// Geometry is untouched, so existing bakes stay valid. By day, or without the atlas, the original look is used.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { LEVELS, SLAB } from './layout';
import { ARC, G, kindAt, N, O, type Kind } from './site';
import { CAPSULE_COUNT, FRAME, RIM_R } from './wheel';

/** Reviewed settings of the night treatment. */
const CLAD = 1.5, MURAL = 1.1, INSIDE = 1.7;
const AMBIENT = 0.02, POOL = 1.8, EDGE = 0.05, LIT = 0.65;
const RIM = 1.6, TIGHT = 1.5, COLUMN = 1.5;
const TINT = 'vec3(1.0, 0.68, 0.36)', SOFFIT = 1.3;
/** Lift of the near spokes at night. */
export const CABLE_LIFT = 1.5;

const KIND: Record<Kind, number> = { wall: 0, glass: 1, wrap: 2, louvre: 3, hall: 4 };
/** Per ring vertex and storey: slab radius, facade radius, arc length, original bay kind. */
function ringTable() {
  const d = new Float32Array((N + 1) * 3 * 4), r = (p: readonly number[]) => Math.hypot(p[0] - 8, p[1] - 6);
  for (let t = 0; t < 3; t++) for (let i = 0; i <= N; i++) d.set([r(O[t][i % N]), r(G[t][i % N]), ARC[t].at(i), KIND[kindAt(t, i % N)]], (t * (N + 1) + i) * 4);
  const tex = new THREE.DataTexture(d, N + 1, 3, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;

export const photoUniforms = { uFp: { value: blank as THREE.Texture }, uFpRing: { value: ringTable() }, uFpOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Geometry never depends on it. */
export function loadPhotos(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/singapore-flyer/night.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'singapore-flyer-night';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 16; t.needsUpdate = true;
      photoUniforms.uFp.value = t;
      photoUniforms.uFpOn.value = 1;
    } catch (e) { console.warn('singapore-flyer: night atlas unavailable', e); }
  })());
}

const f = (v: number) => v.toFixed(4);
const BAY = (Math.PI * 2 * RIM_R) / CAPSULE_COUNT;

export const PHOTO_PARS = /* glsl */`
uniform sampler2D uFp;
uniform highp sampler2D uFpRing;
uniform float uFpOn;
vec3 fpC = vec3(0.0);
float fpK = 0.0, fpSpec = 0.0;
vec3 fpAdd = vec3(0.0);

vec3 fpL(vec3 w) { const float c = ${f(Math.cos(FRAME.rotationY))}, s = ${f(Math.sin(FRAME.rotationY))}; return vec3(c * w.x - s * w.z, w.y, s * w.x + c * w.z); }
float fpLine(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / max(px, 1e-4), 0.0, 1.0) * (h / e); }
float fpGrid(float x, float period, float h, float px) { return mix(fpLine((fract(x / period + 0.5) - 0.5) * period, h, px), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
vec3 fpTier(float y) {
  if (y < ${f(LEVELS[0] - 0.05)}) return vec3(0.0, 0.0, ${f(LEVELS[0] - SLAB)});
  if (y < ${f(LEVELS[1] - 0.05)}) return vec3(1.0, ${f(LEVELS[0])}, ${f(LEVELS[1] - SLAB)});
  return vec3(2.0, ${f(LEVELS[1])}, ${f(LEVELS[2] - SLAB)});
}
// Cell of the 2 x 4 atlas; p in 0..1 with v up.
vec3 fpCell(float id, vec2 p, vec2 gx, vec2 gy) {
  vec2 s = vec2(0.5, -0.25);
  p = clamp(p, vec2(0.006, 0.01), vec2(0.994, 0.99));
  return textureGrad(uFp, vec2(mod(id, 2.0) * 0.5, (floor(id / 2.0) + 1.0) * 0.25) + p * s, clamp(gx, -0.1, 0.1) * s, clamp(gy, -0.1, 0.1) * s).rgb;
}
// Display-referred linear colour to scene radiance, inverting the filmic curve.
vec3 fpScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  vec3 x = pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08;
  #ifdef SR_LIT
  if (srBound) return x / max(srExposure, 0.5);
  #endif
  return x * 0.6;
}
// Position on the ring: x slab radius, y facade radius, z arc metres, w original kind. deg = angle.
vec4 fpRing(vec2 q, float t, out float deg) {
  vec2 c = q - vec2(8.0, 6.0);
  float a = fract(atan(-c.y, c.x) / 6.2831853 + 1.0) * ${N}.0;
  deg = a * ${f(360 / N)};
  int i = min(int(a), ${N - 1}), r = int(t + 0.5);
  vec4 A = texelFetch(uFpRing, ivec2(i, r), 0), B = texelFetch(uFpRing, ivec2(i + 1, r), 0);
  return vec4(mix(A.xyz, B.xyz, a - float(i)), A.w);
}
// Downlight pools every 4.5 m.
float fpPool(float u, float dep, float t, float px) {
  float id = floor(u / 4.5 + 0.5), d = u - id * 4.5;
  float w = 0.4 + dep * 0.32;
  float lobe = exp(-d * d / (2.0 * w * w));
  float k = 0.65 + 0.6 * lmH(vec2(id, t + 11.0));
  float sec = lmH(vec2(floor(u / 18.0 + t * 0.37), t + 3.0));
  k *= 0.15 + 1.3 * smoothstep(0.25, 0.6, sec);
  lobe = mix(lobe * k, 0.5, smoothstep(0.8, 2.2, px));
  return fxPool(lobe * exp(-dep / 2.6) * smoothstep(-0.1, 0.5, dep) * ${f(POOL)}, u, dep, t, px);
}
vec3 fpLight(float u, float dep, float t, float px) {
  return fxTint(${TINT}) * fpPool(u, dep, t, px) + vec3(0.75, 0.85, 1.1) * ${f(AMBIENT)};
}
vec3 fpClad(vec2 m, vec2 gx, vec2 gy) { vec2 s = vec2(9.6, 5.4); return fpCell(7.0, fract(m / s), gx / s, gy / s); }

// One-point photograph wrapped over a shallow room.
vec2 fpBox(vec2 o, vec3 d, vec3 size) {
  vec3 p0 = vec3(o * size.xy, 0.0);
  vec3 r = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, 1.0);
  vec3 t = (vec3(r.x > 0.0 ? size.x : 0.0, r.y > 0.0 ? size.y : 0.0, size.z) - p0) / r;
  vec3 h = (p0 + r * min(t.x, min(t.y, t.z))) / size;
  float k = 1.0 / (1.0 + h.z * 0.8);
  return vec2(0.5, 0.4) + (h.xy - vec2(0.5, 0.4)) * k;
}
// kind: 0 clad, 1 glazed, 2 mural.
// Colour of the facade at arc u, height h above the floor of storey T.
vec3 fpFront0(float kind, float u, vec3 T, float h, vec3 ray, vec2 gx, vec2 gy) {
  float H = T.z - T.y, dep = max(H - h, 0.0), px = max(length(vec2(gx.x, gy.x)), 0.002), py = max(length(vec2(gx.y, gy.y)), 0.002);
  vec3 light = fpLight(u, dep, T.x, px);
  vec3 clad = fpClad(vec2(u, h), gx, gy) * light * ${f(CLAD)};
  if (kind < 0.5) {
    float pier = fpGrid(u, 9.0, 0.25, px);
    return clad * (1.0 - 0.35 * pier) * (0.6 + 0.4 * smoothstep(0.0, 0.8, h));
  }
  float top = T.x < 0.5 ? 5.5 : 3.5, bot = T.x < 0.5 ? 0.3 : 0.45;
  float inside = smoothstep(bot - py, bot + py, h) * (1.0 - smoothstep(top - py, top + py, h));
  float v = (h - bot) / (top - bot), hh = top - bot;
  vec3 c;
  float fr;
  if (kind > 1.5) {
    float W = T.x < 0.5 ? 9.0 : 6.0, id = floor(u / W);
    vec2 p = vec2(fract(u / W), v), s = vec2(W, hh);
    c = fpCell(mod(id + T.x, 3.0), p, gx / s, gy / s) * ${f(MURAL)} * (0.4 + 1.5 * light + vec3(0.2, 0.2, 0.28));
    c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 0.8);
    fr = max(fpGrid(u, 1.5, 0.05, px), fpLine(h - (T.x < 0.5 ? 3.0 : 2.6), 0.05, py));
    c = mix(c, vec3(0.5, 0.47, 0.42) * (light + 0.12), fr);
  } else {
    float W = 9.0, id = floor(u / W), r = lmH(vec2(id, T.x + 21.0));
    vec2 s = vec2(W, hh), p = vec2(fract(u / W), clamp(v, 0.0, 1.0));
    vec2 e = ray.xy / max(ray.z, 0.15);
    vec3 d = vec3(e / (1.0 + abs(e) * vec2(2.2, 3.0)), 1.0);
    float img = T.x < 0.5 ? 3.0 + mod(floor(r * 4.0), 4.0) : 5.0 + mod(floor(r * 2.0), 2.0);
    if (T.x < 0.5 && img > 4.5 && img < 5.5) img = 4.0;
    vec2 q = fpBox(p, d, vec3(W, hh, 4.0));
    if (fract(r * 7.0) > 0.5) q.x = 1.0 - q.x;
    float lit = step(lmH(vec2(floor(u / 18.0), T.x + 5.0)) * 0.6 + r * 0.4, fxLit(${f(LIT)}));
    c = fpCell(img, q, gx / s, gy / s) * fxIn(${f(INSIDE)}) * mix(fxDark(0.06), 0.7 + 0.6 * fract(r * 13.0), lit);
    // Faint reflection and a blind on some upper rooms.
    c += vec3(0.01, 0.013, 0.02) * (0.5 + lmH(vec2(floor(u / 1.8), T.x)));
    if (T.x > 0.5 && fract(r * 5.0) > 0.75) c = mix(c, vec3(0.16, 0.13, 0.1) * (0.3 + lit), step(0.55, v) * 0.85);
    fr = max(fpGrid(u, 1.8, 0.05, px), fpLine(h - (T.x < 0.5 ? 3.0 : 2.6), 0.05, py));
    c = mix(c, vec3(0.03, 0.03, 0.03) + light * 0.05, fr);
    c = mix(c, clad, fpGrid(u, W, 0.22, px));
  }
  return mix(clad, c, inside);
}
`;

export const PHOTO_LIT = /* glsl */`
if (fpK > 0.0) {
  float keep = 1.0 - fpK;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= mix(1.0, fpSpec, fpK); reflectedLight.indirectSpecular *= mix(1.0, fpSpec, fpK);
  totalEmissiveRadiance = totalEmissiveRadiance * keep + fpScene(fpC) * fpK;
}
if (fpAdd.b > 0.0) totalEmissiveRadiance += fpScene(fpAdd);
`;

/** Runs after the opaque code; `role`, `L`, `N`, `V`, `px` are in scope. */
export const PHOTO_CODE = /* glsl */`
  float fk = uFpOn * smoothstep(0.0, 0.7, uLmNight);
  vec3 dLx = dFdx(L), dLy = dFdy(L);
  if (fk > 0.0) {
    if (role == 1) {
      vec2 q = vFlP.xy; vec3 n = normalize(vFlN);
      float r = length(q);
      float s = (atan(q.y, q.x) + 1.5707963) / ${f((Math.PI * 2) / CAPSULE_COUNT)};
      float d = abs(s - floor(s + 0.5)) * ${f(BAY)};
      float node = exp(-max(d - 1.5, 0.0) / (3.2 / ${f(TIGHT)}));
      float inner = max(1.0 - smoothstep(1.9, 2.3, abs(vFlP.z)), clamp(-n.z * sign(vFlP.z + 1e-4) * 1.2 + 0.2, 0.0, 1.0));
      float form = 0.55 + 0.45 * dot(n.xy, -q / r);
      vec3 blue = vec3(0.07, 0.09, 1.0);
      fpC = (blue * (0.1 + 1.1 * node) * mix(0.35, 1.2, inner) + vec3(0.5, 0.55, 1.0) * node * node * node * 0.5 * inner) * ${f(RIM)}
          + vec3(0.035, 0.04, 0.055) * form;
      fpK = fk;
    } else if (role == 2) {
      vec2 v = normalize(V.xz + vec2(1e-4, 0.0));
      vec2 k = normalize(v * 0.4 + vec2(-v.y, v.x));
      float key = smoothstep(-0.3, 0.9, dot(N.xz, k));
      float rise = 0.5 + 0.8 * exp(-max(L.y - 18.0, 0.0) / 40.0);
      fpC = vec3(0.16, 0.17, 0.22) * (0.2 + key) * rise * ${f(COLUMN)} + vec3(0.02, 0.03, 0.25) * exp(-abs(L.y - 22.0) / 8.0) * clamp(-N.z * sign(L.z), 0.0, 1.0);
      fpK = fk;
    } else if (role == 3) {
      float az = abs(vFlP.z), th = atan(vFlP.y, abs(vFlP.x));
      float e = max(0.07, px * 0.6);
      float led = max(max(fpLine((th + 0.66) * 1.9, e, px), fpLine((0.9 - th) * 1.9, e, px)) * step(az, 3.0), fpLine(az - 2.95, e, px) * step(abs(th - 0.12), 0.8));
      fpAdd = vec3(0.6, 0.7, 1.0) * led * 0.8 * fk + vec3(0.02, 0.03, 0.2) * clamp(0.3 - N.y, 0.0, 1.0) * fk;
    } else if (L.y < ${f(LEVELS[2] + 1.4)} && role != 4 && role != 18) {
      vec3 T = fpTier(L.y);
      float deg; vec4 R = fpRing(L.xz, T.x, deg);
      vec2 rad = normalize(L.xz - vec2(8.0, 6.0));
      float rr = length(L.xz - vec2(8.0, 6.0)), out_ = rr - R.y, u = R.z;
      float h = L.y - T.y, dep = max(T.z - L.y, 0.0);
      vec2 tg = vec2(rad.y, -rad.x);
      vec2 gx = vec2(dot(dLx.xz, tg), dLx.y), gy = vec2(dot(dLy.xz, tg), dLy.y);
      bool hall = T.x < 0.5 && deg > 163.0 && deg < 190.0;
      bool slot = abs(L.z) < 12.0 && L.y > 15.0;
      if (!hall && !slot && out_ > -9.0 && L.y < ${f(LEVELS[2])}) {
        float kind = fxKind(R.w, deg, T.x);
        vec3 light = fpLight(u, dep, T.x, px);
        vec3 ray = vec3(-dot(V.xz, tg), -V.y, dot(V.xz, rad));
        float reach = T.x < 0.5 ? 1.15 : 0.9;
        if (role == 14) {
          if (lmU0.x > 0.5) { fpC = vec3(0.02); fpK = fk; }
        } else if ((role == 5 || role == 6 || role == 12) && out_ > 1.5) {
          // The far LOD draws its walls on the slab line.
          float k = role == 6 ? 1.0 : role == 12 ? 2.0 : 0.0;
          fpC = fpFront(k, u, T, h, ray, gx, gy); fpK = fk;
        } else if (role == 17 || (role == 6 && out_ > -1.0)) {
          if (kind > 0.5 && kind < 2.5) { fpC = fpFront(kind, u, T, h, ray, gx, gy); fpK = fk; }
        } else if (role == 8) {
          float e = L.y - T.z;
          fpC = fpClad(vec2(u, L.y), gx, gy) * (vec3(0.7, 0.8, 1.1) * ${f(EDGE)} + fxTint(${TINT}) * ${f(EDGE)} * 1.5 * (1.0 - smoothstep(0.0, 0.9, e)));
          fpK = fk;
        } else if (role == 7) {
          vec2 g = (uv - t1.zw) / t1.xy, id = floor(g + 0.5);
          float dd = length((g - id) * t1.xy), rows = step(-0.5, id.y) * step(id.y, t5.z - 0.5);
          float lamp = (1.0 - smoothstep(0.12, 0.3, dd)) * rows;
          float glow = exp(-dd / 1.3) * rows;
          float back = smoothstep(0.0, 4.0, uv.y);
          vec3 c = fpClad(uv, vec2(0.01, 0.0), vec2(0.0, 0.01));
          fpC = c * (fxTint(${TINT}) * (0.12 + 0.35 * back + 0.7 * glow) * ${f(SOFFIT)} * (0.5 + 0.5 * ${f(POOL)}) + ${f(AMBIENT)} * 0.5) + fxTint(${TINT}) * lamp * 1.5;
          fpK = fk;
        } else if (role == 10 || role == 16) {
          float sp = exp(-max(out_, 0.0) / 3.0);
          vec3 spill = kind > 0.5 && kind < 1.5 ? vec3(1.0, 0.7, 0.4) * 0.25 * ${f(INSIDE)} : fxTint(${TINT}) * 0.15;
          fpC = vec3(0.5, 0.47, 0.43) * (0.8 + 0.4 * lmH(floor(L.xz / 1.2))) * (spill * sp * (0.5 + fpPool(u, 2.0, T.x, px)) + vec3(0.7, 0.8, 1.0) * ${f(AMBIENT)} * 0.6);
          fpK = fk * 0.85;
        } else if (role == 9) {
          // Terraces keep their own light.
        } else if (L.y > T.z - 0.3) {
          // Slab mouldings and soffit ribs.
          bool rib = rr < R.x - 0.4 && L.y < T.z + 0.05;
          fpC = rib ? fxTint(${TINT}) * (0.08 + 0.2 * (1.0 - smoothstep(0.0, 3.5, out_))) * ${f(SOFFIT)} : vec3(0.7, 0.8, 1.1) * ${f(EDGE)} * 0.8;
          fpK = fk;
        } else if (out_ < reach && out_ > -1.0) {
          bool board = T.x < 0.5 && R.w > 0.5 && R.w < 1.5 && h > 6.05 && h < 7.05 && vLmColor.g < 0.1;
          if (board) { fpC = vec3(0.015); fpK = fk; }
          else if (kind < 2.5 && (role == 5 || role == 12 || (kind != R.w && out_ < 0.6))) { fpC = fpFront(kind, u, T, h, ray, gx, gy); fpK = fk; }
          else { fpC = vLmColor.rgb * light * ${f(CLAD)}; fpK = fk; }
        } else if (T.x > 0.5 && h < 1.4 && out_ > 1.5 && out_ > R.x - R.y) {
          // Parapet screen of the terrace below.
          fpC = vec3(0.7, 0.8, 1.1) * ${f(EDGE)} * 0.7 + fxTint(${TINT}) * 0.02; fpK = fk;
        } else if (out_ >= reach && out_ < R.x - R.y) {
          // Colonnade: lit from the facade side and from above.
          float side = smoothstep(-0.6, 0.9, -dot(N.xz, rad));
          vec3 back = kind > 0.5 && kind < 1.5 ? vec3(1.0, 0.7, 0.42) * 0.3 * ${f(INSIDE)} : fxTint(${TINT}) * 0.12;
          fpC = vLmColor.rgb * (fxTint(${TINT}) * (0.1 + 0.6 * exp(-dep / 2.5)) * ${f(POOL)} * (0.4 + 0.6 * side) + back * side + vec3(0.7, 0.8, 1.1) * ${f(AMBIENT)});
          fpK = fk;
        }
      }
    }
  }
`;

export const PHOTO_GLASS = /* glsl */`
{
  float fk = uFpOn * night * (1.0 - cab);
  vec3 L = fpL(vLmWorld - vec3(${FRAME.origin.map(f).join(', ')}));
  vec3 dLx = dFdx(L), dLy = dFdy(L);
  if (fk > 0.0 && L.y < ${f(LEVELS[2])}) {
    vec3 T = fpTier(L.y);
    float deg; vec4 R = fpRing(L.xz, T.x, deg);
    vec2 rad = normalize(L.xz - vec2(8.0, 6.0)), tg = vec2(rad.y, -rad.x);
    float out_ = length(L.xz - vec2(8.0, 6.0)) - R.y;
    if (abs(out_) < 1.0 && !(T.x < 0.5 && deg > 163.0 && deg < 190.0)) {
      vec3 V = fpL(normalize(cameraPosition - vLmWorld));
      fpC = fpFront(fxKind(R.w, deg, T.x), R.z, T, L.y - T.y, vec3(-dot(V.xz, tg), -V.y, dot(V.xz, rad)), vec2(dot(dLx.xz, tg), dLx.y), vec2(dot(dLy.xz, tg), dLy.y));
      fpK = fk; fpSpec = 0.5;
      diffuseColor.a = mix(diffuseColor.a, 1.0, fk);
    }
  }
}
`;
