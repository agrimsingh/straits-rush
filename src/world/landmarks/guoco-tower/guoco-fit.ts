// Office light of Guoco Tower after dusk, fitted to photographs and laid over the modelled glazing.
// The atlas holds generated office interiors in the rhythm measured from night photographs taken on the same
// street: five structural bays between narrow corner bays, lit in tenancies of two to five floors with an unlit
// floor between them. Unlit glass keeps faint slab lines and columns so the facade stays readable.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { canvasTexture } from '../_kit/kit';
import { TOP } from './plan';

const FILE = 'landmarks/guoco-tower/guoco-fit-light.webp';
/** Gain of the window light, its contrast and colour, gain on the end walls, spill onto the shades. */
const GAIN = 2.2, CONTRAST = 1.1, COLOUR = 0.9, END = 1.2, SPILL = 0.03;
/** Share of a storey that the lit strip fills. */
const STRIP = 0.52;
/** Dusk sky held in unlit glass and on the slab lines and columns. */
const BODY = 0.012, LINES = 0.04;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
export const fitUniforms = { uGfMap: { value: blank as THREE.Texture } };

/** Without the atlas the drawn lighting stays. */
async function loadFit() {
  // The extension is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead(FILE);
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    // A canvas lets the kit block-compress the atlas at low and medium.
    const t = canvasTexture(img.width, img.height, (g) => g.drawImage(img, 0, 0));
    img.close();
    if (!t) return;
    t.name = 'guoco-fit-light';
    t.flipY = false;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8; t.needsUpdate = true;
    fitUniforms.uGfMap.value = t;
  } catch (e) { console.warn('guoco-tower: light atlas unavailable', e); }
}
// Settles before the landmark builds, so the first frame and the texture packer see the atlas.
moduleLoad(loadFit());

const f = (v: number) => v.toFixed(4);
const R = (i: number) => `vec4(${[i / 4, 0, 0.25, 1].map((v) => v.toFixed(6)).join(', ')})`;

export const FIT_PARS = /* glsl */`
uniform sampler2D uGfMap;
// The 1x1 stand-in means the atlas is missing.
bool gfLoaded() { return textureSize(uGfMap, 0).x > 1; }
// The live dusk stage doubles emission; take that back out so the fitted levels hold.
float gfDusk() {
#if defined(SR_LIT) && defined(SR_DUSK)
  return srBound ? mix(1.0, 0.5, SRD0.w) : 1.0;
#else
  return 1.0;
#endif
}
vec3 gfShape(vec3 e) {
  float l = dot(e, vec3(0.3, 0.6, 0.1));
  e = max(mix(vec3(l), e, ${f(COLOUR)}), 0.0);
  return e * pow(max(l, 1e-4) / 0.4, ${f(CONTRAST - 1)});
}
// Light at local point q on a wall facing n. m is the pixel footprint in metres.
vec3 gfLight(vec3 q, vec3 n, vec2 m, float blur) {
  bool lng = abs(n.z) > abs(n.x);
  float hw = mix(30.9, 29.8, clamp(q.y / ${f(TOP)}, 0.0, 1.0));
  float u = lng ? 0.5 + 0.5 * q.x / hw * sign(n.z) : 0.5 - q.z / 54.0 * sign(n.x);
  vec4 r = lng ? (n.z < 0.0 ? ${R(0)} : ${R(1)}) : (n.x > 0.0 ? ${R(2)} : ${R(3)});
  vec2 t = vec2(clamp(u, 0.004, 0.996), clamp((178.0 - q.y) / 150.0, 0.002, 0.998));
  vec2 g = m / vec2(lng ? 61.0 : 54.0, 150.0) * r.zw * blur;
  return textureGrad(uGfMap, r.xy + t * r.zw, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
`;

/** Replaces the office light inside the evening light. */
export const FIT_GLASS = /* glsl */`
{
  // A slight shift with the view sets the rooms behind the glass.
  vec3 tg = normalize(vec3(n.z, 0.0, -n.x) + 1e-5);
  vec3 qq = q + (tg * rd.x + vec3(0.0, rd.y, 0.0)) / rd.z * 0.25;
  // The atlas gives each bay's level and interior; the strip's edges are drawn here to stay crisp.
  vec2 F = glFloor(q.y);
  vec3 lv = gfLight(vec3(qq.x, q.y + (0.6 - F.y) * 4.3, qq.z), n, vec2(fw.x, 0.3), 1.0);
  float top = 0.86, bot = top - ${f(STRIP)}, wy = fw.y / 4.3 * 0.8;
  float band = gCov(F.y, bot, top, wy);
  float v = clamp((F.y - bot) / ${f(STRIP)}, 0.0, 1.0);
  float grad = mix(0.85, 0.6 + 0.5 * smoothstep(0.0, 0.8, v), 1.0 - smoothstep(0.15, 0.5, wy));
  float mull = gCov(g.x / 2.0, -0.06, 0.06, w.x / 2.0);
  e = gfShape(lv) * band * grad * (1.0 - 0.5 * mull) * ${f(GAIN)} * gfDusk();
  if (abs(n.x) > abs(n.z)) e *= ${f(END)};
}
`;

/** Replaces the light caught by fins and shades on the office block. */
export const FIT_SPILL = /* glsl */`
{
  float k2 = g2 * ${f(GAIN)} * gfDusk();
  if (abs(q.x) > hwid - 0.05) {
    vec3 sp = gfLight(q, vec3(sign(q.x), 0.0, 0.0), vec2(0.6, 0.3), 1.0);
    totalEmissiveRadiance = sp * (abs(n.z) > 0.5 ? 0.5 : 0.18) * ${f(END)} * k2;
  } else {
    vec3 fn = vec3(0.0, 0.0, q.z < 2.0 ? -1.0 : 1.0);
    float below = n.y < -0.5 ? -1.3 : n.y > 0.5 ? 2.2 : 0.0;
    vec3 sp = gfLight(vec3(q.x, q.y + below, q.z), fn, vec2(1.5), 2.0);
    totalEmissiveRadiance = sp * ${f(SPILL)} * (n.y < -0.5 ? 1.0 : 0.5) * k2;
  }
}
`;

/** After the evening body of the glazing. */
export const FIT_BODY = /* glsl */`
if (homes < 0.5 && lit > 0.0 && gfLoaded()) {
  // Unlit glass holds a little dusk sky; slab lines and columns stay readable.
  bool lng = abs(n.z) > abs(n.x);
  vec2 F = glFloor(q.y);
  float hw = mix(30.9, 29.8, q.y / ${f(TOP)});
  float x = (0.5 + 0.5 * q.x / hw * sign(n.z)) * 61.0 - 3.2;
  float bx = lng ? x / 10.92 : (q.z + 27.0) / 7.3;
  float bw = lng ? 10.92 : 7.3;
  float colm = gCov(bx, -0.07, 0.07, fw.x / bw) * (lng ? step(-0.1, bx) * step(bx, 5.1) : 1.0);
  float slab = gCov(F.y, -0.1, 0.12, fw.y / 4.3);
  float mull2 = gCov(g.x / 2.0, -0.05, 0.05, w.x / 2.0);
  float vary = 0.85 + 0.3 * lmH(vec2(floor(bx), F.x + 5.0));
  float up = 0.7 + 0.6 * smoothstep(30.0, 170.0, q.y);
  float lines = max(slab, max(colm * 0.8, mull2 * 0.4));
  vec3 glassB = vec3(0.602, 0.704, 0.904) * ${f(BODY)} * up * vary;
  vec3 frameB = vec3(0.8, 0.86, 0.95) * ${f(LINES)};
  glSheen = mix(glSheen, (glassB + frameB * lines) * K * glK * gfDusk() * (1.0 - 0.6 * smoothstep(0.85, 1.0, uLmNight)), glK);
}
`;
