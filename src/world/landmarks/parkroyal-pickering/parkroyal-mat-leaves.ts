// Heavy creeper cushions and shrub rows, drawn from one opaque atlas of generated foliage.
// Atlas rows: creeper colour, creeper data, shrub colour, shrub data. Data holds coverage and relief.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { extendUber, hostLoad, surface, type Surface } from '../_kit/kit';
import { PG_CREEPER, PG_LEAF, PG_LEAF_PARS } from './parkroyal-geo-foliage';
import { PM_LEAF, PM_SHADE } from './parkroyal-mat';
import { ORIGIN, ROT } from './plan';

const blank = new THREE.DataTexture(new Uint8Array([60, 80, 30, 255]), 1, 1);
blank.needsUpdate = true;
const uniforms = { uPmTex: { value: blank as THREE.Texture }, uPmOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once. Without it the cushions fall back to drawn foliage. */
function loadLeavesHere(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/parkroyal-pickering/parkroyal-mat-leaves2.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'parkroyal-mat-leaves';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8; t.needsUpdate = true;
      uniforms.uPmTex.value = t; uniforms.uPmOn.value = 1;
    } catch (e) { console.warn('parkroyal foliage atlas unavailable', e); }
  })());
}
export const loadLeaves = hostLoad('parkroyal-mat-leaves', uniforms, loadLeavesHere);

const f = (v: number) => v.toFixed(4);

// lmU0.x: 0 creeper cushion, 1 shrub row. lmU0.y: distance beyond which a shrub row reaches full height.
// uv.x metres along the lip, uv.y 0 at the top of the strip .. 1 at its foot. vLmInfo.z height of the strip in metres.
// vLmColor.r: how full the cushion is here (0 at its ends).
const leaves = extendUber({
  id: 'parkroyal-mat-leaves', pass: 'double', uniforms, wear: false,
  pars: /* glsl */`
uniform sampler2D uPmTex;
uniform float uPmOn;
const vec4 uPmL = ${PM_LEAF};
${PM_SHADE}
${PG_LEAF_PARS}
float pmLeafK = 0.0, pmLeafS = 1.0;
vec3 pmLocal(vec3 w) {
  vec3 d = w - vec3(${f(ORIGIN[0])}, ${f(ORIGIN[1])}, ${f(ORIGIN[2])});
  return vec3(d.x * ${f(Math.cos(ROT))} - d.z * ${f(Math.sin(ROT))}, d.y, d.x * ${f(Math.sin(ROT))} + d.z * ${f(Math.cos(ROT))});
}
vec3 pmTex(float row, vec2 t, vec2 dx, vec2 dy) {
  vec2 s = vec2(1.0, 0.25);
  vec2 a = vec2(t.x, (row + clamp(t.y, 0.012, 0.988)) * 0.25);
  return textureGrad(uPmTex, a, clamp(dx * s, -0.02, 0.02), clamp(dy * s, -0.02, 0.02)).rgb;
}
`,
  code: /* glsl */`
${PG_LEAF}
vec2 c = vLmUv;
bool shrub = lmU0.x > 0.5;
float full = vLmColor.r;
bool fine = !shrub && vLmColor.b < 0.5;
float tileW = shrub ? 13.0 : fine ? 8.0 : clamp(vLmInfo.z * 4.2, 9.0, 13.0);
vec2 t = vec2(c.x / tileW, c.y);
vec2 dx = lmDu1 / vec2(tileW, 1.0), dy = lmDu2 / vec2(tileW, 1.0);
float dist = length(vViewPosition);
float pxm = max(length(lmDp1), length(lmDp2));
if (!shrub) {
  // Shorten the cushion toward its ends.
  // Loose lobes along the run keep the hem from repeating.
  float lobe = lmN(vec2(c.x * 0.45, vLmWorld.y * 0.05 + 3.0));
  float len = mix(0.4, 1.0, sqrt(full)) * mix(0.8, 1.06, smoothstep(0.25, 0.75, lobe));
  len = min(len, 1.0);
  t.y = c.y < 0.2 ? c.y : 0.2 + (c.y - 0.2) / len;
  // Break up the ends.
  if (full < 0.5 && lmN(vec2(c.x * 3.0, c.y * 4.0)) * 0.6 + full * 1.6 < 0.42) discard;
} else if (lmU0.y > 0.0) {
  float show = smoothstep(lmU0.y, lmU0.y * 1.35, dist);
  t.y = 1.0 - (1.0 - c.y) / mix(0.55, 1.0, show);
}
if (t.y > 1.0 || t.y < 0.0) discard;
vec3 col; vec3 dat;
if (uPmOn > 0.5) {
  float row = shrub ? 2.0 : 0.0;
  dat = pmTex(row + 1.0, t, dx, dy);
  // Mipmaps thin the fringe; lower the cut with distance.
  float cut = mix(0.45, 0.28, smoothstep(0.03, 0.25, pxm));
  if (dat.r < cut) discard;
  col = pmTex(row, t, dx, dy);
} else {
  vec2 q = vec2(c.x, c.y * vLmInfo.z);
  float n = lmN(q * vec2(2.5, 1.5)) * 0.6 + lmN(q * 8.0) * 0.4;
  float edge = shrub ? t.y - 0.25 : 0.85 - t.y;
  if (edge + (n - 0.5) * 0.5 < 0.0) discard;
  col = vec3(0.085, 0.15, 0.02) * (0.5 + n);
  dat = vec3(1.0, n, 0.5);
}
float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
float n1 = lmN(vec2(c.x * 0.35, vLmWorld.y * 0.3));
col = max(mix(vec3(l), col, uPmL.y), 0.0);
col += vec3(0.0, 0.0, 0.004) * (l / 0.12);
// Clumps of lighter and darker growth.
col *= 0.8 + 0.4 * lmN(vec2(c.x * 1.3, c.y * 3.0 + 9.0));
col *= mix(vec3(0.92, 1.0, 1.05), vec3(1.1, 1.04, 0.9), n1) * (shrub ? uPmL.w : uPmL.x) * (fine ? 0.68 : 1.0);
// The crown catches the sky; the hem hangs in its own shade.
float form = shrub ? mix(1.05, 0.6, smoothstep(0.3, 1.0, c.y)) : mix(1.1, 0.6, smoothstep(0.1, 0.85, c.y));
vec3 alb = col * form;
${PG_CREEPER}
diffuseColor.rgb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), 0.35 * uLmNight);
roughnessFactor = 0.75;
vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
vec3 n0 = lmN0;
vec3 rt = normalize(cross(up, n0) + 1e-4);
vec2 tl = (dat.gb - 0.5) * 2.0;
normal = normalize(n0 + up * (shrub ? 0.5 : 0.2) + rt * tl.x * 0.6 + up * tl.y * 0.6);
lmOcc = 0.8 + 0.2 * smoothstep(0.03, 0.2, l);
lmAO = lmOcc * vLmColor.a;
vec2 sh = pmShelter(pmLocal(vLmWorld));
pmLeafS = 1.0 - 0.8 * max(sh.x * uPmS.x, sh.y * uPmS.y);
pmLeafK = vLmInfo.y;
totalEmissiveRadiance = alb * vec3(1.0, 0.74, 0.48) * vLmInfo.y * 0.14 * exp(-c.y * vLmInfo.z * 0.8) * uLmNight * uLmGlow;
#ifdef SR_LIT
srPuddleMask = 0.0;
#endif
}
`,
  lit: /* glsl */`
float keep = mix(pmLeafS, 0.5 + 0.25 * pmLeafK, uLmNight);
reflectedLight.directDiffuse *= keep * mix(0.7, 1.0, uLmNight);
reflectedLight.indirectDiffuse *= mix(pmLeafS, 1.0, uLmNight);
reflectedLight.directSpecular *= keep * 0.3;
reflectedLight.indirectSpecular *= 0.3;
`,
});

export const cushion: Surface = surface({ color: 0xffffff, roughness: 0.75, variation: 0, uber: leaves, params: [0, 0], bake: { opacity: 0.5, density: 0 } });
export const shrubRow: Surface = surface({ color: 0xffffff, roughness: 0.75, variation: 0, uber: leaves, params: [1, 45], bake: { opacity: 0, density: 0 } });
export const shrubFull: Surface = surface({ color: 0xffffff, roughness: 0.75, variation: 0, uber: leaves, params: [1, 0], bake: { opacity: 0, density: 0 } });
export const gardenMass: Surface = surface({ color: 0xffffff, roughness: 0.8, variation: 0, uber: leaves, params: [2, 0], bake: { opacity: 0, density: 0 } });
