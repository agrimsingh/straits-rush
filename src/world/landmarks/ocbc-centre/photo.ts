// Generated photographic surfaces laid over the modelled frontage in the landmark's own frame.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { BOW, EAST, FRAME, HALL, LINK } from './plan';

const W = 2048, H = 1536;
/** Contrast of the granite photograph. */
const PUNCH = 1.2;
/** Brightness of the hall and shop photographs, and of photographed office glazing. */
const ROOM = 0.42, GLAZING = 0.7;
/** Share of the reflected street laid over the hall glass. */
const MIRROR = 0.1;
/** Shading on the curved cores and under the cantilevers. */
const FORM = 0.6;
/** Lift and cooling of the granite. */
const PALE = 0.7;

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
export const photoUniforms = { uOPhoto: { value: blank as THREE.Texture }, uOOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Geometry never depends on it; without it the drawn surfaces are used. */
export function loadPhoto(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/ocbc-centre/photo.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas crosses from the build worker and lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'ocbc-centre-photo';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 16; t.needsUpdate = true;
      photoUniforms.uOPhoto.value = t;
      photoUniforms.uOOn.value = 1;
    } catch (e) { console.warn('ocbc-centre photo atlas unavailable', e); }
  })());
}

const g = (v: number) => v.toFixed(3);
const rect = (x: number, y: number, w: number, h: number) => `vec4(${[x / W, y / H, w / W, h / H].map((v) => v.toFixed(6)).join(', ')})`;
const EC = Math.cos(EAST.rot).toFixed(5), ES = Math.sin(EAST.rot).toFixed(5);
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);

export const PHOTO_PARS = /* glsl */`
uniform sampler2D uOPhoto;
uniform float uOOn;
vec3 oAdd = vec3(0.0);
float oKeep = 1.0, oSpec = 1.0, oShade = 1.0;
const vec4 O_HALL = ${rect(0, 0, 1280, 512)}, O_STONE = ${rect(1280, 0, 768, 768)}, O_GLASS = ${rect(0, 512, 1024, 768)};
const vec4 O_REFL = ${rect(0, 1280, 768, 256)}, O_SHOP = ${rect(1024, 768, 1024, 448)}, O_PAVE = ${rect(1024, 1216, 640, 320)};
const vec3 O_STONE_M = vec3(0.611, 0.607, 0.583), O_PAVE_M = vec3(0.467, 0.468, 0.45);
const vec2 O_EDGE = 4.0 / vec2(${g(W)}, ${g(H)});
// uv in tiles, v up.
vec3 oTile(vec4 r, vec2 uv) {
  vec2 t = vec2(uv.x, -uv.y), dx = dFdx(t) * r.zw, dy = dFdy(t) * r.zw;
  vec2 m = O_EDGE / r.zw;
  return textureGrad(uOPhoto, r.xy + clamp(fract(t), m, 1.0 - m) * r.zw, dx, dy).rgb;
}
vec3 oOnce(vec4 r, vec2 uv) {
  vec2 t = vec2(uv.x, 1.0 - uv.y), dx = dFdx(t) * r.zw, dy = dFdy(t) * r.zw;
  vec2 m = O_EDGE / r.zw;
  return textureGrad(uOPhoto, r.xy + clamp(t, m, 1.0 - m) * r.zw, dx, dy).rgb;
}
// Ease contrast ahead of the tone curve.
vec3 oEase(vec3 c) { return 0.12 * pow(max(c, vec3(0.0)) / 0.12, vec3(0.85)); }
float oFold(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
// Lay a photograph's colour and detail over an authored albedo.
vec3 oLay(vec3 alb, vec3 ph, vec3 mean, float k) {
  return alb * clamp(pow(max(ph / mean, vec3(0.02)), vec3(k)), 0.3, 1.8);
}
// Granite slabs 0.6 by 1.8 m, 18 by 6 in the tile.
vec3 oStone(vec3 alb, vec2 p) {
  return oLay(alb, oTile(O_STONE, p / 10.8), O_STONE_M, ${g(PUNCH)}) * mix(vec3(1.0), vec3(1.06, 1.1, 1.17), ${g(PALE)});
}
// One pane of the glazing photograph (8 by 3 panes) per cell, taken from its lowest rows.
vec3 oPane(vec2 cellId, vec2 f, vec2 fw, float rows) {
  float row = floor(lmH(vec2(cellId.y, floor(cellId.x / 6.0)) + 5.1) * rows) + (3.0 - rows);
  vec2 c = vec2(mod(cellId.x + floor(lmH(vec2(cellId.y, 3.0)) * 8.0), 8.0), row);
  vec2 t = (c + vec2(0.06 + 0.88 * f.x, 0.22 + 0.74 * (1.0 - f.y))) / vec2(8.0, 3.0);
  vec2 s = O_GLASS.zw / vec2(8.0, 3.0);
  return textureGrad(uOPhoto, O_GLASS.xy + t * O_GLASS.zw, vec2(fw.x * s.x, 0.0), vec2(0.0, fw.y * s.y)).rgb;
}
// Distance along the bowed front of Centre East.
float oBow(vec2 lp) {
  vec2 d = lp - vec2(${g(EAST.x)}, ${g(EAST.z)});
  vec2 e = vec2(d.x * ${EC} - d.y * ${ES}, d.x * ${ES} + d.y * ${EC}) - vec2(${g(BOW.cx)}, ${g(BOW.cz)});
  return atan(-e.x / ${g(BOW.rx)}, -e.y / ${g(BOW.rz)}) * 24.0;
}
vec2 oTo(vec2 w) {
  vec2 d = w - vec2(${g(FRAME.origin[0])}, ${g(FRAME.origin[2])});
  return vec2(d.x * ${C} + d.y * ${S}, -d.x * ${S} + d.y * ${C});
}
// Where the view ray through this fragment crosses the plane z = at, in the landmark's frame.
vec2 oCross(float at) {
  vec2 e = oTo(cameraPosition.xz), p = oTo(vLmWorld.xz);
  float t = clamp((at - e.y) / max(p.y - e.y, 1e-3), 0.0, 1.0);
  return vec2(mix(e.x, p.x, t), mix(cameraPosition.y, vLmWorld.y, t) - 4.0);
}
`;

/** The photograph carries its own joints. */
export const PHOTO_LAYOUT = /* glsl */`
if (uOOn > 0.5 && fTag > 0.5 && fTag < 1.5) { F6.x = 0.0; F6.z *= 0.4; }
`;

export const PHOTO_POST = /* glsl */`
if (uOOn > 0.5) {
  float day = 1.0 - uLmNight;
  if (fTag > 0.5 && fTag < 1.5) {
    diffuseColor.rgb = oStone(diffuseColor.rgb, vec2(fPhase, uv.y));
    // form on the round cores and shade under the cantilevers
    float turn = smoothstep(19.5, 36.0, abs(fPhase));
    float inside = 1.0 - smoothstep(18.0, 24.0, abs(fPhase));
    float k = 1.0 - ${g(FORM)} * (0.22 * turn + 0.25 * inside * exp(-oUnder(uv.y) / 6.0) + 0.12 * exp(-max(uv.y - 0.9, 0.0) / 1.5));
    oShade = mix(1.0, k, day);
  } else if (day > 0.0) {
    float k = glassK * day;
    if (fTag > 5.5 && fTag < 6.5) {
      vec2 cid = vec2(floor(oBow(oLocal()) / 2.6) * 2.0 + step(0.5, pf.x), id.y);
      vec3 ph = oPane(cid, vec2(fract(pf.x * 2.0), pf.y), fw / pane * vec2(2.0, 1.0), 3.0);
      oAdd = oEase(ph) * ${g(GLAZING)} * k * lmDisplay();
      oKeep = 1.0 - k; oSpec = 1.0 - 0.8 * k;
    } else if (fTag > 6.5) {
      bool upper = uv.y > 6.0;
      float v = upper ? (uv.y - 6.3) / 3.7 : (uv.y - 1.1) / 4.1;
      vec3 ph = oTile(O_SHOP, vec2(oBow(oLocal()) / 16.0 + (upper ? 0.37 : 0.0), clamp(v, 0.01, 0.99)));
      ph = mix(vec3(dot(ph, vec3(0.2126, 0.7152, 0.0722))), ph, 0.8);
      oAdd = oEase(ph) * ${g(ROOM * 1.5)} * (1.0 - 0.4 * smoothstep(0.7, 1.0, v)) * k * lmDisplay();
      totalEmissiveRadiance *= 1.0 - k;
      oKeep = 1.0 - k; oSpec = 1.0 - 0.8 * k;
    }
  }
}
`;

/** Appended after the code for plain surfaces. */
export const PHOTO_REST = /* glsl */`
if (uOOn > 0.5) {
  vec2 lp = oLocal();
  float y = vLmWorld.y - 4.0, day = 1.0 - uLmNight;
  float along = dot(vLmWorld.xz, vec2(-lmWorldN.z, lmWorldN.x));
  vec2 wq = abs(lmWorldN.y) > 0.5 ? lp : vec2(along, y);
  bool inHall = abs(lp.x) < 18.0 && lp.y > -7.0 && lp.y < 10.0;
  bool inLink = lp.x > 26.5 && lp.x < 42.5 && lp.y > -6.3 && lp.y < 3.5 && y < 11.0;
  if (day > 0.01 && (inHall || inLink) && ((kind > 1.5 && kind < 2.5 && lmU0.w < 50.0) || (kind > 2.5 && kind < 3.5 && lp.y > (inHall ? -6.5 : -5.9)))) {
    // The glazed front is drawn where the view ray crosses the glass, with a little depth kept for parallax.
    float gz = inHall ? -${g(HALL.glass)} : ${g(LINK.z)};
    vec2 q0 = oCross(gz), q1 = oCross(gz + 2.0);
    vec2 e = oTo(cameraPosition.xz);
    vec2 slope = vec2(q0.x - e.x, q0.y - (cameraPosition.y - 4.0)) / max(gz - e.y, 1.0);
    vec2 huv = inHall ? vec2(0.5 - (q1.x - slope.x * 0.8) / 27.0, (q1.y - slope.y * 0.8 - 0.8) / 9.8)
      : vec2(0.5 - (q1.x - 34.5) / 24.0, (q1.y - 0.8) / 10.2);
    huv.x = oFold(huv.x);
    vec3 ph = oOnce(O_HALL, huv) * vec3(1.08, 1.0, 0.94);
    vec3 rf = oOnce(O_REFL, vec2(oFold(0.5 + slope.x * 0.45 + q0.x / 60.0), 0.15 + 0.7 * clamp(huv.y, 0.0, 1.0)));
    float mk = (inHall ? ${g(MIRROR)} : ${g(0.2 + MIRROR)}) * smoothstep(0.1, 0.7, huv.y);
    oAdd = mix(oEase(ph), oEase(rf * 0.4), mk) * ${g(ROOM)} * day * lmDisplay();
    totalEmissiveRadiance *= 1.0 - day;
    oKeep = 1.0 - day; oSpec = 1.0 - day;
  } else if (kind > 3.5 && kind < 4.5) {
    diffuseColor.rgb = oLay(vLmColor.rgb, oTile(O_PAVE, lp / vec2(7.2, 3.6)), O_PAVE_M, 0.8);
  } else if (kind > 8.5 && kind < 9.5) {
    diffuseColor.rgb = oLay(diffuseColor.rgb, oTile(O_PAVE, wq / vec2(7.2, 3.6)), O_PAVE_M, 0.7);
  } else if ((kind > 0.5 && kind < 1.5 && lmU0.z > 0.5) || (kind > 6.5 && kind < 7.5)) {
    diffuseColor.rgb = oStone(diffuseColor.rgb, wq);
  }
}
`;

/** The hall photograph already holds its reflections. */
export const PHOTO_GLASS = /* glsl */`
if (uOOn > 0.5) diffuseColor.a *= mix(0.08, 1.0, uLmNight);
`;

export const PHOTO_LIT = /* glsl */`
reflectedLight.directDiffuse *= oKeep * oShade;
reflectedLight.indirectDiffuse *= oKeep * oShade;
reflectedLight.directSpecular *= oSpec;
reflectedLight.indirectSpecular *= oSpec;
totalEmissiveRadiance += oAdd;
`;
