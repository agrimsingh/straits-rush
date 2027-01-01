// Photographic surfaces fitted over Asia Square by day: tower glass and bars from asia-square-fix.ts,
// structure and sky sheen in the fritted skin, and lobby interiors behind the ground-floor glazing.
// The shared curtain-wall program runs first, so the night look and every other surface stay as they were.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { extendUber, hostLoad, surface, uberRecipe, type MeshBuilder, type Surface } from '../_kit/kit';
import { FIX_LIT, FIX_PARS } from './asia-square-fix';
import { G } from './asia-square-geo-mats';
import { FRAME, SOFFIT, TOP } from './plan';

type V4 = [number, number, number, number];
interface Look {
  /** skin: gain, structure contrast, pane variation, clarity at the foot */
  s: V4;
  /** lobby: share of the fitted glass, gain, mirror share, contrast */
  r: V4;
  /** extra: granite sheen, skin sheen */
  x: V4;
}
const look: Look = { s: [1.05, 0.8, 0.8, 0.6], r: [1.0, 0.11, 0.35, 1.2], x: [1.0, 0.4, 0, 0] };
export const fitOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('asqfit') !== '0';

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
const U = {
  uAfTex: { value: blank as THREE.Texture }, uAfOn: { value: 0 },
  uAfS: { value: new THREE.Vector4(...look.s) },
  uAfR: { value: new THREE.Vector4(...look.r) }, uAfX: { value: new THREE.Vector4(...look.x) },
};

let loading: Promise<void> | undefined;
/** Load the atlas once. Geometry never depends on it; without it the surfaces render as before. */
function loadFitHere(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/asia-square/asia-square-fit.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas crosses from the build worker and lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'asia-square-fit-atlas';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      U.uAfTex.value = t; U.uAfOn.value = 1;
    } catch (e) { console.warn('asia-square atlas unavailable', e); }
  })());
}
export const loadFit = hostLoad('asia-square-fit', U, loadFitHere);

const g = (v: number) => v.toFixed(3);
const rect = (x: number, y: number, w: number, h: number) => `vec4(${[x, y, w, h].map((v) => (v / 2048).toFixed(5)).join(', ')})`;
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);

const frit = G.frit.rgb.map(g).join(', ');

const PARS = /* glsl */`
uniform sampler2D uAfTex;
uniform float uAfOn;
uniform vec4 uAfS, uAfR, uAfX;
const vec4 AF_MEZZ = ${rect(0, 0, 1024, 512)}, AF_FRONT = ${rect(1024, 0, 1024, 512)}, AF_HALL = ${rect(0, 512, 1024, 512)}, AF_HOTEL = ${rect(1024, 512, 1024, 512)},
  AF_STREET = ${rect(0, 1024, 1024, 512)}, AF_GLASS = ${rect(0, 1536, 512, 512)}, AF_LOBBY = ${rect(1024, 1536, 1024, 512)};
float afL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 afSat(vec3 c, float s) { return max(mix(vec3(afL(c)), c, s), vec3(0.0)); }
float afFold(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
// uv with v up, fw its footprint
// Every tile of the atlas is levelled to a mean of 0.18; this returns it around 1.
vec3 afTex(vec4 r, vec2 uv, vec2 fw) {
  vec2 m = 4.0 / (r.zw * 2048.0);
  vec2 t = clamp(vec2(uv.x, 1.0 - uv.y), m, 1.0 - m);
  vec2 d = min(fw * r.zw, vec2(0.025));
  return textureGrad(uAfTex, r.xy + t * r.zw, vec2(d.x, 0.0), vec2(0.0, d.y)).rgb / 0.18;
}
vec2 afRot(vec2 d) { return vec2(d.x * ${C} + d.y * ${S}, -d.x * ${S} + d.y * ${C}); }
float afEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
vec3 afScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * afEx();
}
vec3 afShow(vec3 c) { vec3 x = pow(max(c, 0.0) / (1.08 * afEx()), vec3(1.45)); return x / (0.3334 + 0.9927 * x); }
// Display-linear colour, as measured on screen at the race hour, into the units of afShow.
vec3 afOut(vec3 c) { c = clamp(c, 0.0, 0.95); vec3 h = max(c - 0.45, 0.0); return 0.24 * c + 5.5 * h * h * h; }
// Distance from p to the segment a-b.
float afSeg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
vec3 afRoom(float pick, vec2 uv, vec2 fw) {
  uv = vec2(afFold(uv.x), clamp(uv.y, 0.0, 1.0));
  if (pick < 0.5) return afTex(AF_MEZZ, uv, fw);
  if (pick < 0.7) return afTex(AF_HOTEL, uv, fw);
  if (pick < 0.85) return afTex(AF_HALL, uv, fw);
  return afTex(AF_LOBBY, uv, fw) * 0.8;
}
// Glazed bays on Park Street in landmark x, and the room behind each.
const vec2 AF_BAYS[7] = vec2[7](vec2(-57.5, -45.0), vec2(-41.5, -30.5), vec2(-27.5, -19.0), vec2(-16.0, -7.5), vec2(-4.5, 4.0), vec2(7.0, 15.5), vec2(18.5, 27.5));
const float AF_PICK[7] = float[7](0.6, 0.0, 0.1, 0.75, 0.3, 0.9, 0.2);
`;

// By day the skin is lit as one even sheet, so the fitted structure replaces the painted one.
const PRE = /* glsl */`
{
  int k = int(lmU1.w + 0.5);
  float day = (1.0 - uLmNight) * uAfOn;
  if ((k == 4 || k == 5) && day > 0.001) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${frit}) * 0.7, day);
    roughnessFactor = mix(roughnessFactor, 0.3, day);
    metalnessFactor = mix(metalnessFactor, 0.2, day);
    normal = normalize(mix(normal, lmN0, day));
    totalEmissiveRadiance *= 1.0 - day;
  }
}
`;

const LIT = /* glsl */`
int afKind = int(lmU1.w + 0.5);
float afDay = (1.0 - uLmNight) * uAfOn;
if (afKind > 0 && afDay > 0.001) {
  vec3 old = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
  vec3 D = afShow(old), O = D;
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  vec3 ray = normalize(vLmWorld - cameraPosition), N = normalize(lmWorldN);
  vec3 T = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-6, 0.0, 0.0));
  float into = max(-dot(ray, N), 0.1);
  vec2 sl = vec2(dot(ray, T), ray.y) / into;
  // eased slope, so layers behind the glass stay readable at grazing angles
  vec2 se = sl / (1.0 + abs(sl) * vec2(0.45, 0.3));
  float fres = pow(1.0 - clamp(into, 0.0, 1.0), 3.0);
  vec2 lp = afRot(vLmWorld.xz - vec2(${g(FRAME.origin[0])}, ${g(FRAME.origin[2])}));
  vec2 ln = normalize(afRot(N.xz) + 1e-5);
  float along = dot(lp, vec2(ln.y, -ln.x)), hgt = vLmWorld.y - 4.0;
  float side = floor(atan(ln.y, ln.x) * 1.2732 + 0.5);
  float wall = 1.0 - step(0.5, abs(N.y));

  ${FIX_LIT.trim()} else if (afKind == 4 || afKind == 5) {
    const float H = ${g(TOP - SOFFIT)};
    vec2 p = vec2(along, hgt - ${g(SOFFIT)});
    float up = clamp(p.y / H, 0.0, 1.0);
    vec2 cs = vec2(3.0, H / 9.0), gq = p / cs, gw = fw / cs;
    float aa = 1.0 - smoothstep(0.25, 0.8, max(gw.x, gw.y));
    float r1 = lmH(floor(gq) + side * 11.0), r2 = lmH(floor(gq * vec2(0.5, 1.0)) + side * 5.0 + 3.0);
    float clearK = (1.0 - smoothstep(0.0, 0.85, up)) * uAfS.w;
    float px = max(fw.x, fw.y);
    float soft = px + 0.02 + 0.12 * up;
    // light on this face, eased toward the tone measured in the photographs
    vec3 milk = mix(D, vec3(0.082, 0.091, 0.104), 0.4) * vec3(0.97, 1.0, 1.03) * uAfS.x;
    // frit density varies pane by pane
    float dens = 1.0 + ((r1 - 0.5) * 0.12 + (r2 - 0.5) * 0.1) * uAfS.z * aa;
    // rooms and slab edges behind the glass
    vec2 b2 = p + se * vec2(1.2, 1.6);
    float inner = clamp(afL(afTex(AF_MEZZ, vec2(afFold(b2.x / 22.0 + side * 0.2), fract((b2.y + 2.6) / 5.2)), fw / vec2(22.0, 5.2) + 0.006 + 0.03 * up)), 0.4, 2.2);
    float sy = mod(b2.y + 2.6, 5.2);
    float slab = qIn(sy, 0.0, 0.8, soft + 0.05);
    float under = qIn(sy, 4.2, 5.2, soft + 0.2);
    float back = (0.62 + 0.3 * inner) * (1.0 - 0.3 * under);
    back = mix(back, 1.15, slab);
    float k = mix(1.0, back, clamp(clearK * uAfS.y, 0.0, 1.3));
    k *= mix(1.08, 1.0, up) * (1.0 - 0.3 * clearK);
    // sky sheen
    vec2 ruv = vec2(afFold(along / 140.0 + se.x * 0.3 + side * 0.27), clamp(0.62 + up * 0.3, 0.05, 0.97)) + (r1 - 0.5) * 0.03 * aa;
    float rl = clamp(afL(afTex(AF_STREET, ruv, fw / 140.0 + 0.01)), 0.7, 1.5);
    k *= mix(1.0, rl, uAfX.y * 0.6) * dens;
    vec3 c = milk * k * mix(vec3(1.0), vec3(0.95, 1.0, 1.03), clearK);
    // white posts every 3 m and raking struts just behind the glass
    vec2 b1 = p + se * vec2(0.25, 0.35);
    float show = mix(1.0, 0.35, smoothstep(0.3, 1.0, up)) * min(uAfS.y, 1.4);
    float post = qCov(b1.x / 3.0, -0.045, 0.045, (fw.x + 0.03 + 0.08 * up) / 3.0) * qIn(b1.y, 0.3, 11.8, 0.3);
    vec2 q = vec2(mod(b1.x, 3.0), b1.y);
    float d1 = min(afSeg(q, vec2(0.0, 3.4), vec2(3.0, 5.8)), afSeg(q, vec2(0.0, 8.4), vec2(3.0, 10.2)));
    float strut = clamp(0.5 - (d1 - 0.07) / soft, 0.0, 1.0) * min(1.0, 0.14 / soft + 0.3);
    float rail = qIn(b1.y, 5.8, 5.95, soft) + qIn(b1.y, 10.2, 10.32, soft);
    float frame = clamp(max(post, max(strut * 0.8, rail * 0.7)) * show, 0.0, 1.0);
    c = mix(c, milk * 2.0, frame * 0.9);
    // fine frit lines, joints and clamps
    c *= 1.0 + (qCov(p.y / 0.12, 0.0, 0.5, fw.y / 0.12) - 0.5) * 0.06;
    float joint = max(qCov(gq.x, -0.004, 0.004, gw.x), qCov(gq.y, -0.008, 0.008, gw.y));
    c *= 1.0 - 0.3 * joint;
    vec2 jd = abs((fract(gq + 0.5) - 0.5) * cs);
    float clampK = qIn(jd.x, -1.0, 0.14, fw.x) * qIn(jd.y, -1.0, 0.035, fw.y);
    c = mix(c, milk * 1.9, clampK * aa * 0.8);
    O = c;
  } else if (afKind == 6) {
    const float H = ${g(SOFFIT)};
    float bw = 12.0, x0 = floor(along / bw) * bw, pick = lmH(vec2(x0, side + 4.0)), bx = along;
    if (ln.y > 0.9 && lp.y > 80.0) {
      bx = lp.x;
      for (int i = 0; i < 7; i++) if (bx > AF_BAYS[i].x - 1.5 && bx < AF_BAYS[i].y + 1.5) { x0 = AF_BAYS[i].x; bw = AF_BAYS[i].y - x0; pick = AF_PICK[i]; }
    }
    // At grazing angles the layers are spread along the wall so they keep their shape on screen.
    float spread = clamp(1.0 / into, 1.0, 3.5);
    float lx = bx - x0 - bw * 0.5;
    float span = 14.0 * mix(1.0, spread, 0.7);
    vec2 iuv = vec2(0.5 + (lx + se.x * 1.5) / span + pick * 0.7, (hgt + se.y * 1.2 - 0.1) / (H * 1.05));
    vec3 rm = afRoom(pick, iuv, fw / vec2(span, H));
    vec2 pg = vec2(uv.x / 2.25, hgt);
    float r1 = lmH(vec2(floor(pg.x), side));
    float mspan = 18.0 * mix(1.0, spread, 0.8);
    vec2 ruv = vec2(afFold((along + se.x * 3.0) / mspan + side * 0.23), clamp(hgt / H, 0.01, 0.99)) + vec2((r1 - 0.5) * 0.012, 0.0);
    vec3 rf = afTex(AF_FRONT, ruv, fw / vec2(mspan, H));
    float mk = clamp(uAfR.z + 0.2 * fres - 0.1, 0.0, 0.95);
    // downlights on the ceiling inside
    vec2 cp = vec2(bx, 0.0) + vec2(se.x, 1.0) * ((H - 0.3 - hgt) / max(se.y, 0.08)) * 0.5;
    float cw = fw.x * 1.5 + 0.03;
    float lamps = qCov(cp.x / 2.4, 0.42, 0.58, cw / 2.4) * qCov(cp.y / 1.6, 0.4, 0.6, (cw * 3.0) / 1.6) * step(0.02, se.y) * step(cp.y, 9.0);
    vec3 c = mix(rm * 0.9, rf, mk);
    c = pow(max(c, 0.0), vec3(uAfR.w));
    c = c / (1.0 + 0.1 * c);
    c *= uAfR.y * vec3(0.84, 1.06, 1.03) * (0.94 + 0.12 * r1);
    c += vec3(0.5, 0.45, 0.36) * lamps * (1.0 - 0.5 * mk);
    c *= mix(1.0, 0.8, smoothstep(${g(SOFFIT - 1.0)}, ${g(SOFFIT)}, hgt));
    float fr = max(qCov(pg.x, -0.008, 0.008, fw.x / 2.25), qIn(hgt, ${g(SOFFIT - 0.12)}, 99.0, fw.y));
    fr = max(fr, qIn(hgt, -9.0, 0.2, fw.y));
    c = mix(c, vec3(0.012, 0.014, 0.015), fr * 0.85);
    O = mix(D, afOut(c), uAfR.x);
  } else if (afKind == 7) {
    vec2 ruv = vec2(afFold((along + se.x * 3.0) / 30.0 + side * 0.3), clamp(hgt / 7.5, 0.03, 0.97));
    vec3 rf = afSat(afTex(AF_FRONT, ruv, fw / vec2(30.0, 7.5) + 0.004), 0.4);
    O = D * 0.7 + afOut(rf * (0.006 + 0.02 * fres) * uAfX.x * wall);
  }
  O = mix(D, O, afDay);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = afScene(O);
}
`;

const host = G.t1.uber!;
const ext = uberRecipe(host)![2]!;
// The shared prefix keeps the exemption from the shore wash that these surfaces had.
const uber = extendUber({ ...ext, id: `${ext.id}-asia-square-fit`, pars: (ext.pars ?? '') + PARS + FIX_PARS, code: `{\n${ext.code}\n}\n${PRE}`, lit: `{\n${ext.lit ?? ''}\n}\n${LIT}`, uniforms: { ...ext.uniforms, ...U } });

const TAGS = new Map<Surface, number>([
  [G.t1, 1], [G.t2, 1], [G.hotel, 1], [G.white, 2], [G.hotelBar, 2], [G.grey, 3], [G.greyDim, 3],
  [G.frit, 4], [G.fritMark, 5], [G.lobby, 6], [G.black, 7],
]);
const moved = new Map<Surface, Surface>();
function move(s: Surface): Surface {
  if (s.uber !== host) return s;
  let m = moved.get(s);
  if (!m) {
    // lmU1.z belongs to One Raffles Quay's own material pass, so the tag rides in lmU1.w.
    const p = [0, 1, 2, 3, 4, 5].map((i) => s.spec.params?.[i] ?? 0);
    m = surface({ ...s.spec, seed: s.spec.seed ?? s.index * 7.31, params: [...p, 0, TAGS.get(s) ?? 0], uber });
    moved.set(s, m);
  }
  return m;
}

/** Run fn with every surface of the shared program moved into the fitted one. Geometry and its bake are unchanged. */
export function withFit(b: MeshBuilder, fn: () => void) {
  const prev = b.remap;
  b.remap = (s) => move(prev ? prev(s) : s);
  try { fn(); } finally { b.remap = prev; }
}
