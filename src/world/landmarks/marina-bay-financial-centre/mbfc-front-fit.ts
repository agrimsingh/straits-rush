// Street frontage of Towers 1 and 2 by day, fitted to street photographs along Straits View: the cable-stayed
// drop-off canopy, the lettered sign slabs, granite piers and dark glazed bays. One atlas of generated imagery holds the
// interiors, the street the glass mirrors and the lettering. Runs inside the landmark's facade shader.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { findUber, surface, type Surface } from '../_kit/kit';
import { F1, F2, ORIGIN } from './layout';
import { RB_DAY } from './mbfc-rebuild-skin';

const FILE = 'landmarks/marina-bay-financial-centre/mbfc-front-fit-2.webp';

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
const v4 = (x: number, y: number, z: number, w: number) => ({ value: new THREE.Vector4(x, y, z, w) });
export const FF_UNIFORMS = {
  uFfMap: { value: blank as THREE.Texture },
  // interior saturation, interior gain, reflection gain, base reflectance
  uFfA: v4(0.65, 0.95, 0.8, 0.12),
  // solid gain, canopy gain, sign gain, stone gain
  uFfC: v4(1, 1, 1, 1),
  // grazing reflectance, canopy glass gain, mezzanine gain, overall gain
  uFfD: v4(0.3, 1.2, 0.14, 0.42),
  // x: bit mask of hidden groups, z: keep the old fins
  uFfG: v4(0, 0, 0, 0),
};
const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('it.mbfcfront') : null;
const show = (on: boolean) => FF_UNIFORMS.uFfG.value.set(on ? 0 : 255, 0, on ? 0 : 1, 0);
if (flag === '0') show(false);
if (flag === 'dev') (window as any).__mbfcfront = { set: show, u: FF_UNIFORMS };

function makeTex(img: ImageBitmap) {
  // A canvas lets the kit block-compress the atlas.
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d')!.drawImage(img, 0, 0);
  img.close();
  const t = new THREE.CanvasTexture(c);
  t.name = 'mbfc-front-fit';
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.MirroredRepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Geometry never depends on the atlas; without it the bays and signs take plain colours. */
async function loadFront() {
  // The material lives on the main thread and keeps its own texture, also when a worker builds the towers.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead(FILE);
    if (!buf) return;
    FF_UNIFORMS.uFfMap.value = makeTex(await createImageBitmap(new Blob([buf], { type: 'image/webp' })));
  } catch (e) { console.warn('mbfc frontage atlas unavailable', e); }
}
// Settles before the landmark builds, so the first frame and the texture packer see the atlas.
moduleLoad(loadFront());

const f = (v: number) => v.toFixed(5);
const row = (y: number, h: number) => `vec2(${f(y / 2048)}, ${f(h / 2048)})`;
const Y0 = ORIGIN[1].toFixed(2);

const o1 = F1.at(0, 0), a1 = F1.at(1, 0), t2 = F2.at(2.6, -13.4);
export const FF_VERT_PARS = '\nuniform vec4 uFfG;\n';
export const FF_VERT = /* glsl */`
{ vec4 q = texelFetch(uLmTable, ivec2(10, int(lmInfo.x + 0.5)), 0);
  if (abs(q.x - 4.0) < 0.5) { float g = floor(q.y / 32.0 + 0.01);
    if (g > 0.5 && mod(floor(uFfG.x / exp2(g - 1.0) + 0.001), 2.0) > 0.5) transformed = vec3(0.0, -50.0, 0.0); }
  else if (q.x < 3.5 && uLmNight < 0.1 && uFfG.z < 0.5 && position.y > -0.01 && position.y < 6.0) {
    // The leaning fins and two totems give way to the lettered slabs and the drop-off totem by day.
    vec2 d = position.xz - vec2(${f(o1[0])}, ${f(o1[1])}), ax = vec2(${f(a1[0] - o1[0])}, ${f(a1[1] - o1[1])});
    vec2 l = vec2(dot(d, ax), dot(d, vec2(-ax.y, ax.x)));
    if ((l.x > -5.5 && l.x < -4.1 && l.y > 26.8 && l.y < 38.5) || (position.y < 3.9 && min(distance(l, vec2(-4.0, 40.0)), distance(position.xz, vec2(${f(t2[0])}, ${f(t2[1])}))) < 0.8)) transformed = vec3(0.0, -50.0, 0.0);
  } }
`;

/** Needs ML_COMMON and FL_PARS. */
export const FF_PARS = /* glsl */`
uniform sampler2D uFfMap;
uniform vec4 uFfA, uFfC, uFfD, uFfG;
vec3 ffDay = vec3(0.0);
float ffOn = 0.0;
// t.y runs down the strip. g is the footprint in strip units.
vec3 ffTex(vec2 r, vec2 t, vec2 g) {
  vec2 s = vec2(1.0, r.y);
  float pad = clamp(g.y * 1.5, 0.012, 0.2);
  vec2 q = vec2(t.x, r.x + clamp(t.y, pad, 1.0 - pad) * r.y);
  g = min(g, vec2(0.05, 0.12)) * s;
  return textureGrad(uFfMap, q, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
// Texel lookup in the signage row; p in texels of that row.
vec3 ffSign(vec2 p, float g) {
  g = clamp(g, 0.5, 12.0) / 2048.0;
  return textureGrad(uFfMap, vec2(p.x, 1728.0 + p.y) / 2048.0, vec2(g, 0.0), vec2(0.0, g)).rgb;
}
vec2 ffRow(int i) { return vec2(float(i) * ${f(384 / 2048)}, ${f(384 / 2048)}); }
// The street opposite at (x, y) metres.
vec3 ffStreet(vec2 p, vec2 g) {
  const float W = 110.0, H = 26.0;
  vec2 k = vec2(1.0 / W, ${f(328 / 384)} / H);
  return ffTex(${row(1344, 384)}, vec2(p.x * k.x, ${f(328 / 384)} - min(p.y, H) * k.y), g * k);
}
float ffSun(vec3 n) {
  #ifdef SR_LIT
  if (srBound) return smoothstep(-0.1, 0.5, dot(n, srSunDir)) * (1.0 - 0.7 * clamp(srOvercast, 0.0, 1.0));
  #endif
  return 0.5;
}
vec3 ffWall(int s, float x, float y, float H, vec2 g) {
  float W = H * 5.333;
  return ffTex(ffRow(s), vec2(x / W, 1.0 - y / H), g / vec2(W, H));
}
// Room behind the glass: back wall, ceiling with downlights and a polished floor.
vec3 ffRoom(int s, vec2 p, vec2 par, float D, float H, vec2 g, float off) {
  float tU = par.y > 0.005 ? (H - p.y) / par.y : 1e3, tD = par.y < -0.005 ? -max(p.y, 0.0) / par.y : 1e3;
  float t = min(min(tU, tD), D);
  vec2 h = p + par * t;
  vec3 avg = vec3(0.08, 0.065, 0.05);
  if (tU < D) {
    vec2 o = (fract(vec2(h.x, t) / vec2(2.4, 2.0)) - 0.5) * vec2(2.4, 2.0);
    float d = length(o), w = max(g.x, g.y) * 2.0;
    float lamp = (1.0 - smoothstep(0.08, 0.11 + w, d)) * min(1.0, 0.04 / (0.02 + w * w));
    return avg * (1.1 - 0.5 * t / D) * (0.5 + 1.0 * exp(-d * d / 0.5)) + vec3(1.0, 0.9, 0.8) * lamp * 1.2;
  }
  if (tD < D) {
    float tr = D - t;
    return avg * 0.25 + ffWall(s, h.x + par.x * tr + off, -par.y * tr, H, g * 5.0 + 0.2) * 0.5;
  }
  return ffWall(s, h.x + off, h.y, H, g * 1.1) * (1.0 - 0.35 * smoothstep(H - 0.8, H, h.y));
}
// Glazed bay L wide. style 0: shop under a mezzanine, 1: dark full-height glass, 2: shop only.
vec3 ffBay(int style, float off, float u, float L, float y, vec3 P, vec3 N, vec3 I, vec2 g) {
  vec3 T = normalize(vec3(N.z, 0.0, -N.x) + 1e-6);
  float ndv = clamp(-dot(I, N), 0.0, 1.0);
  vec3 r = vec3(dot(I, T), I.y, max(ndv, 0.05));
  // Ease the slant so rooms stay readable from along the street.
  vec2 par = r.xy / max(r.z, 0.3);
  par.x = par.x / (1.0 + abs(par.x) * 0.45);
  par.y *= 0.7;
  float pw = L / max(1.0, floor(L / 1.5 + 0.5));
  float pr = lmH(vec2(floor(u / pw), off + 3.0));
  const float M = 5.0;
  vec3 inside; float refl = 1.0, frame = mlCov(u / pw, -0.025, 0.025, g.x / pw);
  if (style == 1) {
    inside = ffRoom(1, vec2(u, y), par, 6.0, 9.0, g, off) * 0.6;
    frame = max(frame, mlIn(y, 4.4, 4.5, g.y));
    refl = 1.1;
  } else if (y < M) {
    inside = ffRoom(2, vec2(u, y), par, 4.0, M, g, off) * uFfA.y;
    frame = max(frame, mlIn(y, 3.0, 3.1, g.y));
    refl = 0.7;
  } else {
    inside = ffTex(${row(1152, 192)}, vec2((u + off + par.x * 3.0) / 40.0, 1.0 - (y - M - 0.5 + par.y) / 3.4), g / vec2(40.0, 3.4) + vec2(0.002, 0.03)) * uFfD.z * (0.5 + 1.0 * smoothstep(0.3, 0.7, lmN(vec2(u / 5.0 + off, 1.0))));
    refl = 0.9;
  }
  if (style == 0) frame = max(frame, mlIn(y, M, M + 0.5, g.y));
  inside = mix(vec3(mlL(inside)), inside, uFfA.x);
  inside *= mix(0.45, 1.0, smoothstep(0.0, 1.8, min(u, L - u))) * mix(1.0, 0.5, smoothstep(7.0, 9.0, y));
  if (style == 0) inside *= 1.0 - 0.4 * mlIn(y, M - 0.8, M, 0.8);

  vec2 rr = r.xy + (vec2(pr, fract(pr * 7.31)) - 0.5) * 0.012;
  float rz = max(r.z, 0.35), tt = 30.0 / rz;
  vec2 hp = vec2(u + rr.x * tt + off * 3.0, max(y + rr.y * tt * 0.7 + 1.0, -2.0));
  float ang = g.y / max(length(P - cameraPosition), 1.0);
  vec3 env = ffStreet(hp, vec2(ang * tt / rz, ang * tt * 0.7) + g * 0.5);
  env = mix(vec3(mlL(env)), env, 0.7) * vec3(0.9, 1.0, 1.06);
  env *= 0.55 + 0.8 * smoothstep(0.3, 0.7, lmN(vec2(hp.x / 30.0, hp.y / 20.0 + off)));
  float F = clamp((uFfA.w + uFfD.x * pow(1.0 - ndv, 3.0)) * refl * (0.9 + 0.2 * pr), 0.0, 0.85);
  vec3 mir = env * F * uFfA.z;
  vec3 c = inside * (1.0 - F) * (1.0 - 0.6 * smoothstep(0.06, 0.3, mlL(mir))) + mir;
  float cl = max(mlL(c), 1e-4);
  if (cl > 0.3) c *= (0.3 + (cl - 0.3) / (1.0 + (cl - 0.3) * 3.0)) / cl;
  c += vec3(0.008, 0.01, 0.011);
  return mix(c, vec3(0.025, 0.027, 0.03), frame);
}
`;

/** Branch beside RB_CODE. lmU0: 4, finish, two sizes. lmU1.rgb: display colour. */
export const FF_CODE = /* glsl */`
if (lmU0.x > 3.5 && lmU0.x < 4.5) {
  int fin = int(mod(lmU0.y + 0.5, 32.0));
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  vec3 N = lmWorldN, I = normalize(vLmWorld - cameraPosition);
  float y = vLmWorld.y - ${Y0};
  bool has = textureSize(uFfMap, 0).x > 1;
  vec3 c = lmU1.rgb;
  float sun = ffSun(N);
  // Sky from above and from the open street; faces turned apart keep apart.
  float lit = N.y < -0.5 ? 0.5 : N.y > 0.5 ? 1.5 : 0.8 + 0.3 * dot(N.xz, normalize(vec2(-0.5, -0.85))) + 0.35 * sun;
  float across = vLmInfo.z > 0.0 ? clamp(uv.x / vLmInfo.z, 0.0, 1.0) : -1.0;
  float gain = uFfC.x;
  vec4 F2f = mfFrame(1);
  vec2 q = mfLoc(F2f, vLmWorld.xz - F2f.xy);
  if (fin == 9) {
    // lmU0.z style, .w offset into the imagery.
    c = has ? ffBay(int(lmU0.z + 0.5), lmU0.w, uv.x, max(vLmInfo.z, 1.0), uv.y, vLmWorld, normalize(vec3(N.x, 0.0, N.z)), I, fw) : vec3(0.03);
    lit = 1.0;
  } else if (fin == 1 || fin == 2) {
    // Coursed cladding or polished granite.
    vec2 sc = uv / lmU0.zw;
    float j = max(mlCov(sc.x, -0.008, 0.008, fw.x / lmU0.z), mlCov(sc.y, -0.01, 0.01, fw.y / lmU0.w));
    c *= (0.88 + 0.24 * lmH(floor(sc) + 3.0)) * (1.0 - 0.55 * j) * (0.9 + 0.2 * lmN(uv * 2.0));
    c *= (0.75 + 0.4 * smoothstep(0.0, 6.0, y)) * (1.0 - 0.3 * smoothstep(7.0, 8.5, y));
    if (across >= 0.0) lit *= (1.15 - 0.3 * across) * (1.0 + 0.6 * (1.0 - smoothstep(0.02, 0.08 + fw.x, uv.x))) * (0.7 + 0.3 * smoothstep(0.0, 0.06 + fw.x, vLmInfo.z - uv.x));
    if (fin == 2 && abs(N.y) < 0.5 && has) {
      vec3 R = reflect(I, N);
      c += ffStreet(vec2(dot(vLmWorld.xz, vec2(0.7)) + R.x * 30.0 + lmH(floor(sc)) * 2.0, y + R.y * 30.0), vec2(0.6)) * 0.07;
    }
    gain *= uFfC.w;
  } else if (fin == 3) {
    // Soffit of the drop-off canopy: broad panels, a recessed channel along it and downlights.
    vec2 sc = q / vec2(2.5, 5.0);
    float w = max(fw.x, fw.y);
    float j = max(mlCov(sc.x, -0.006, 0.006, w / 2.5), mlCov(sc.y, -0.003, 0.003, w / 5.0));
    float e = min(q.x - lmU0.z, lmU0.w - q.x);
    c *= (1.0 - 0.35 * j) * (0.92 + 0.16 * lmH(floor(sc))) * mix(1.25, 0.75, smoothstep(0.0, 5.0, e));
    c *= 1.0 - 0.6 * mlIn(e, 1.6, 1.9, w);
    vec2 o = (fract(q / vec2(2.5, 5.0)) - 0.5) * vec2(2.5, 5.0);
    c += vec3(1.0, 0.92, 0.8) * (1.0 - smoothstep(0.1, 0.14 + min(w, 0.2), length(o))) * 0.6;
    lit = 1.0; gain *= uFfC.y;
  } else if (fin == 4) {
    // Dark soffit with downlights.
    vec2 sc = q / 3.0, o = (fract(sc) - 0.5) * 3.0;
    float w = max(fw.x, fw.y);
    float j = max(mlCov(sc.x, -0.006, 0.006, w / 3.0), mlCov(sc.y, -0.006, 0.006, w / 3.0));
    c *= (1.0 - 0.3 * j) * (0.85 + 0.3 * lmN(q * 0.3));
    c += vec3(1.0, 0.9, 0.75) * (1.0 - smoothstep(0.08, 0.12 + min(w, 0.15), length(o))) * 0.8;
    lit = 1.0;
  } else if (fin == 5) {
    // Painted panels, dappled by the trees.
    float j = mlCov(y / 1.65, -0.006, 0.006, fw.y / 1.65);
    float dap = smoothstep(0.35, 0.65, lmN(vec2(vLmWorld.x + vLmWorld.z, y) * 0.9));
    c *= (1.0 - 0.45 * j) * (0.75 + 0.35 * smoothstep(0.0, 4.0, y)) * (1.0 - 0.35 * smoothstep(5.6, 6.6, y)) * (0.8 + 0.35 * dap);
  } else if (fin == 6) {
    // Round metal column: a soft highlight and darker flanks. lmU0.z: height where the canopy starts.
    float ndv = clamp(-dot(I, N), 0.0, 1.0);
    float hl = pow(max(dot(reflect(I, N), normalize(vec3(-0.6, 0.1, -0.8))), 0.0), 6.0);
    lit = 0.45 + 0.55 * (0.5 + 0.5 * dot(N.xz, normalize(vec2(-0.7, -0.7)))) + 0.25 * ndv;
    c = c * lit + c * hl * 0.6;
    c *= mix(0.75, 1.0, smoothstep(0.0, 2.0, y));
    if (lmU0.z > 0.0) c *= 1.0 - 0.4 * mlIn(y, lmU0.z - 1.5, lmU0.z, 1.2);
    c *= 1.0 - 0.3 * mlCov(y / 3.0, -0.004, 0.004, fw.y / 3.0);
    lit = 1.0; gain *= uFfC.y;
  } else if (fin == 7) {
    // Sign slab with one word running down its right edge. lmU0.z word, .w height; vLmInfo.z width.
    float W = vLmInfo.z, H = lmU0.w;
    int k = int(lmU0.z + 0.5);
    float len = k == 0 ? 354.0 : k == 1 ? 184.0 : k == 2 ? 466.0 : 354.0;
    float cap = min(0.5, W * 0.62);
    float down = (H - 0.2 - uv.y) / cap * 64.0, up = (uv.x - (W - 0.12 - cap)) / cap * 64.0;
    float m = 0.0;
    if (has && down > -4.0 && down < len + 4.0 && up > -4.0 && up < 68.0) m = ffSign(vec2(12.0 + down, float(k) * 80.0 + 72.0 - up), max(fw.x, fw.y) / cap * 64.0).r;
    // Soft diagonal sheen of the brushed face.
    float dg = smoothstep(-0.3, 0.3, sin((uv.x * 0.9 + uv.y * 0.55 + float(k) * 1.7) * 1.6));
    c *= (0.78 + 0.3 * dg) * mix(0.62, 1.05, smoothstep(0.0, 3.5, uv.y)) * (1.08 - 0.16 * uv.x / W);
    c = mix(c, vec3(0.62, 0.07, 0.025), m);
    gain *= uFfC.z;
  } else if (fin == 8 || fin == 12) {
    // Printed faces: wayfinding totem and blue band. uv 0..1.
    vec2 o = fin == 8 ? vec2(1040.0, 10.0) : vec2(1560.0, 10.0);
    vec2 s = vec2(fin == 12 ? 480.0 : 240.0, 300.0);
    vec2 t = clamp(vec2(uv.x, 1.0 - uv.y), 0.02, 0.98);
    if (has) c *= ffSign(o + t * s, max(fw.x * s.x, fw.y * s.y));
    else c *= fin == 8 ? vec3(0.8, 0.2, 0.02) : vec3(0.02, 0.06, 0.4);
    c *= mix(0.75, 1.05, smoothstep(0.0, 0.6, uv.y));
    gain *= uFfC.z;
  } else if (fin == 14) {
    // Cladding under the corner canopy, shaded from above.
    vec2 sc = uv / lmU0.zw;
    float j = max(mlCov(sc.x, -0.008, 0.008, fw.x / lmU0.z), mlCov(sc.y, -0.01, 0.01, fw.y / lmU0.w));
    c *= (0.9 + 0.2 * lmH(floor(sc) + 5.0)) * (1.0 - 0.5 * j) * (0.92 + 0.16 * lmN(uv * 2.0));
    c *= mix(1.1, 0.55, smoothstep(1.5, 6.4, y));
    gain *= uFfC.w;
  } else if (fin == 10) {
    // Frosted canopy glass seen from below, in panes.
    vec2 sc = q / 1.5;
    float w = max(fw.x, fw.y);
    float j = max(mlCov(sc.x, -0.02, 0.02, w / 1.5), mlCov(sc.y, -0.02, 0.02, w / 1.5));
    float fr = pow(1.0 - clamp(abs(I.y), 0.0, 1.0), 3.0);
    c *= (0.8 + 0.4 * lmH(floor(sc))) * (0.8 + 0.4 * lmN(q * 0.5)) * (0.8 + 0.5 * fr) * (1.0 - 0.5 * j);
    lit = 1.0; gain *= uFfD.y;
  } else if (fin == 13) {
    // Fascia of the drop-off canopy.
    c *= 1.0 - 0.3 * mlCov(uv.x / 2.5, -0.005, 0.005, fw.x / 2.5);
    gain *= uFfC.y;
  }
  ffDay = c * lit * vLmInfo.y * gain;
  ffOn = 1.0;
  diffuseColor.rgb = clamp(c * 1.6, 0.0, 0.8);
  metalnessFactor = 0.0; roughnessFactor = 0.6; normal = lmN0;
  totalEmissiveRadiance = vec3(0.0);
  lmOcc = 1.0; lmAO = 1.0;
  #ifdef SR_LIT
  srPorosity = 0.0; srWetMask = 0.0; srAO = 1.0; srSkyVis = 1.0;
  #endif
} else
`;

export const FF_LIT = /* glsl */`
if (ffOn > 0.5) {
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  reflectedLight.indirectSpecular = vec3(0.0);
  // Measured on screen: these faces show about 2.4 times the level flScene expects.
  totalEmissiveRadiance = flScene(ffDay * uFfD.w * flHour());
} else {
`;

/** Finish of an added member, shown by day only. `day` is its display-linear colour. */
export function frontSurface(fin: number, day: readonly [number, number, number], a = 1, b = 1, group = 0): Surface {
  return surface({ color: 0x808080, pattern: 'plain', variation: 0, grime: 0, params: [4, fin + 32 * group, a, b, ...day, RB_DAY], uber: findUber('mbfc-facade-3'), bake: false, wearClass: false, realism: 0, bounce: 0, wet: 0 });
}
