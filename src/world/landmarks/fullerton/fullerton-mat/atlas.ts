// Baked material atlas shared by the parts of the Fullerton group: pre-rendered rooms, the night surroundings
// reflected in the glazing, and registered elevations of One Fullerton's road front and the hotel's east front.
// Baked offline by tools/bake.py. Without the file every part keeps its earlier night light.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { hostLoad } from '../../_kit/hostload';
import type { UberExtension } from '../../_kit/material';

/** Reviewed settings of the baked look, four values per slot. */
const LOOK: Record<string, number[]> = {
  // One Fullerton glazing: gain, spare, spare, reflection gain
  glass: [2.00, 0.85, 0.20, 1.00],
  // room contrast, coating tint, spare, ground-floor gain
  glass2: [1.25, 0.80, 0.15, 1.45],
  // spandrel, modelled upper rooms, cladding tone, cladding occlusion
  clad: [1.00, 1.10, 0.30, 0.70],
  // fans of light under the eaves, louvres, frame, cladding gain
  trim: [1.30, 0.85, 0.95, 0.62],
  // hotel: occlusion, relief, contrast, saturation
  hotel: [1.20, 1.20, 1.20, 0.95],
  // hotel: gain, share of the reworked colonnade light, back wall, cornice lines
  hotel2: [1.15, 1.00, 1.30, 1.50],
  // hotel: windows, room detail, roof piers, roof windows
  hotel3: [1.10, 1.00, 0.80, 1.30],
  // hotel: eave and balustrade lines, base uplights, base, highlight roll-off
  hotel4: [1.25, 1.10, 1.05, 1.10],
  // spare, hotel warmth, spare, spare
  misc: [0.00, 0.60, 0.00, 0.00],
  // hotel: climb of the column uplight, column body, terrace wall, roof cornice line
  hotel5: [3.80, 0.90, 1.35, 0.80],
  // One Fullerton: roof, cassette shading, spill beside the portals, drop-off gain
  one2: [1.20, 1.10, 0.80, 0.95],
  // hotel: attic, mansard, upper storey walls, upper storey band
  hotel6: [1.50, 1.50, 1.15, 1.25],
  // hotel: lean of the window light toward the visible strip, its pool, its core, spare
  hotel7: [1.00, 1.40, 0.70, 1.00],
  // One Fullerton: top storey, passage soffit, eave soffit, drum glazing
  one3: [0.95, 1.30, 1.10, 0.90],
  // One Fullerton: lit fascia, edge strips, low soffits, other metalwork
  one4: [1.20, 1.00, 1.30, 1.00],
  // One Fullerton occupancy: rank of tenancies lit, level of unlit rooms, reflection in unlit glass, cool cast of lit halls
  occ: [0.50, 0.12, 1.20, 1.00],
  // One Fullerton: warmth of lit dining rooms, tightness of eave pools, falloff inside lit rooms, spare
  occ2: [0.60, 1.50, 1.00, 0.00],
  // hotel: broad wash, colonnade wash seen head-on, terrace wash, entablature body
  wash: [0.97, 0.60, 0.85, 0.95],
  // hotel: lit share of terrace and of upper storey windows, column heat, pavilion wash
  wash2: [0.40, 0.60, 0.92, 0.70],
  // hotel: level seen head-on, upper loggia window gain, whole front seen head-on, lower loggia wall
  wash3: [0.70, 0.85, 0.70, 0.75],
  // hotel: level from across the bay, upper storey piers, spare, spare
  wash4: [0.55, 0.65, 0.00, 0.00],
};
const KEYS = Object.keys(LOOK);
export const P = (k: string, i: number) => `uFmK[${KEYS.indexOf(k)}].${'xyzw'[i]}`;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
export const fmUniforms = { uFmTex: { value: blank as THREE.Texture }, uFmOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once, before the first build. */
function loadAtlasHere(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/fullerton/fullerton-mat-atlas.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas crosses from the build worker and lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'fullerton-mat-atlas';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      fmUniforms.uFmTex.value = t; fmUniforms.uFmOn.value = 1;
    } catch (e) { console.warn('fullerton material atlas unavailable', e); }
  })());
}
export const loadAtlas = hostLoad('fullerton-mat', fmUniforms, loadAtlasHere);

export const FM_PARS = /* glsl */ `
uniform sampler2D uFmTex;
uniform float uFmOn;
#define FM_SKIP false
const vec4 uFmK[${KEYS.length}] = vec4[${KEYS.length}](${KEYS.map((k) => `vec4(${LOOK[k].map((v) => v.toFixed(3)).join(', ')})`).join(', ')});
float fmLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float fmSq(float x) { return x * x; }
vec3 fmSat(vec3 c, float s) { return max(mix(vec3(fmLum(c)), c, s), 0.0); }
// Soft shoulder, so that broad bright areas stay out of the bloom.
vec3 fmRoll(vec3 c, float k) { float m = max(c.r, max(c.g, c.b)); return c / (1.0 + max(m - k, 0.0) / (k * 1.2)); }
// Sample inside an atlas rectangle (pixels) at t in 0..1, y down. g is the footprint in rectangle units.
vec3 fmTap(vec4 r, vec2 t, vec2 g) {
  vec2 s = r.zw / 2048.0;
  g = min(g * s, vec2(0.016, 0.008));
  vec2 m = max(vec2(2.0), g * 1024.0) / r.zw;
  return textureGrad(uFmTex, r.xy / 2048.0 + clamp(t, m, 1.0 - m) * s, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
vec3 fmRoomTap(float k, vec2 t, vec2 g) {
  k = floor(k + 0.5);
  return fmTap(vec4(mod(k, 8.0) * 256.0, floor(k / 8.0) * 256.0, 256.0, 256.0), vec2(t.x, 1.0 - t.y), g);
}
// A pre-rendered room behind an opening. u: position in the opening 0..1, size in metres, sl: view slope per metre of depth.
// The room sits on a plane behind the glass; travel is limited so that it stays legible at grazing angles.
// fp: footprint in metres along each axis.
vec3 fmRoom(float k, vec2 u, vec2 size, vec2 sl, float depth, vec2 fp) {
  vec2 tr = sl * depth / size;
  tr /= 1.0 + vec2(3.0, 6.0) * abs(tr);
  vec2 sc = vec2(0.72, clamp(size.y / 3.4, 0.5, 0.84));
  vec2 h = vec2(0.5, 0.47) + (clamp(u, 0.0, 1.0) - 0.5) * sc + tr * vec2(0.4, 0.4);
  vec2 g = fp / size * sc;
  g.x = min(g.x, g.y * 6.0 + 0.004);
  return fmRoomTap(k, h, g * 0.8);
}
// Night surroundings in world direction r.
vec3 fmEnv(vec3 r, float blur) {
  float a = atan(r.z, r.x) / 6.28318 + 0.5;
  float e = (1.2217 - asin(clamp(r.y, -1.0, 1.0))) / 1.7453;
  return fmTap(vec4(0.0, 512.0, 2048.0, 256.0), vec2(a, e), vec2(blur * 0.3, blur));
}
// Tiling detail: 0 stone weathering, 1 curtain folds.
vec3 fmTile(float k, vec2 t, float g) {
  return fmTap(vec4(1544.0 + k * 256.0, 1672.0, 240.0, 240.0), fract(vec2(t.x, -t.y)), vec2(g));
}
`;

/** Attach the atlas to a material. Its own code is unchanged; the post pass in post.ts reads the atlas. */
export function withAtlas(e: UberExtension): UberExtension {
  return { ...e, pars: (e.pars ?? '') + FM_PARS, uniforms: { ...e.uniforms, ...fmUniforms } };
}
