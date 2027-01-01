import * as THREE from 'three';
import type { ChannelMaterial, LayerHost, LayerView } from '../kit/layer';
import { rng } from '../kit/geom';
import { buildAtlas } from './atlas';
import { ATLAS, PAINT_RGB, RED_GAP, STYLES } from './styles';

const f = (n: number) => n.toFixed(4);

/** Tileable fractal noise packed in RGBA: r macro, g medium, b fine grain, a streaky wear. */
function noiseTexture(n = 256): THREE.DataTexture {
  const r = rng(9137), out = new Uint8Array(n * n * 4);
  const octave = (cx: number, cy = cx) => {
    const g = Float32Array.from({ length: cx * cy }, r);
    return (x: number, y: number) => {
      const fx = (x / n) * cx, fy = (y / n) * cy, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const i1 = (ix + 1) % cx, j1 = (iy + 1) % cy;
      const a = g[iy * cx + ix] + (g[iy * cx + i1] - g[iy * cx + ix]) * u, b = g[j1 * cx + ix] + (g[j1 * cx + i1] - g[j1 * cx + ix]) * u;
      return a + (b - a) * v;
    };
  };
  const chans = [[[4, 0.5], [8, 0.3], [16, 0.2]], [[12, 0.45], [24, 0.35], [48, 0.2]], [[64, 0.5], [128, 0.5]], [[16, 0.4], [32, 0.3], [96, 0.3]]].map((c) => c.map(([k, w]) => [octave(k), w] as const));
  for (let c = 0; c < 4; c++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0;
    for (const [o, w] of chans[c]) v += o(x, y) * w;
    if (c === 2) v = v * 0.6 + r() * 0.4;
    v = Math.min(1, Math.max(0, (v - 0.5) * 1.8 + 0.5));
    out[(y * n + x) * 4 + c] = v * 255;
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const VERT_PARS = /* glsl */ `
attribute vec2 surf;
#ifndef USE_COLOR
attribute vec4 color;
#endif
uniform vec4 mkA[${STYLES.length}];
uniform vec4 mkB[${STYLES.length}];
uniform vec4 mkC[${STYLES.length}];
varying vec2 vMkUv;
varying vec4 vMkA;
varying vec4 vMkB;
varying vec4 vMkC;
varying vec3 vMkW;
varying vec3 vMkX;
`;

const VERT_MAIN = /* glsl */ `
int mkI = int(surf.x + 0.5);
vMkA = mkA[mkI]; vMkB = mkB[mkI]; vMkC = mkC[mkI];
vMkC.a *= color.x * 2.0;
vMkUv = uv;
vMkX = color.yzw;
if (vMkA.x > 0.0) {
  // Grow thin strokes so they still cover a pixel far away; coverage below conserves energy.
  vec3 mkWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vec3 mkTo = cameraPosition - mkWp;
  float mkD = max(length(mkTo), 0.01);
  mkTo /= mkD;
  vec2 mkAx = vec2(cos(surf.y), sin(surf.y));
  float mkPix = mkD * 0.0028 / projectionMatrix[1][1];
  float mkAl = dot(mkAx, mkTo.xz);
  float mkSq = sqrt(max(1.0 - mkAl * mkAl, 0.0025));
  float mkGrow = min(mkPix / mkSq * 1.25, 10.0);
  float mkS = uv.x < 0.0 ? -1.0 : 1.0;
  transformed.xz += mkAx * (mkS * mkGrow);
  vMkUv.x += mkS * mkGrow;
}
vMkW = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

// Pull depth toward the camera along the view ray so paint never fights the carriageway.
const VERT_DEPTH = /* glsl */ `
{
  float mkL = length(mvPosition.xyz);
  vec3 mkP = mvPosition.xyz * max(0.5, 1.0 - (0.12 + mkL * 0.006) / max(mkL, 0.01));
  vec4 mkQ = projectionMatrix * vec4(mkP, 1.0);
  gl_Position.z = mkQ.z / mkQ.w * gl_Position.w;
}
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D mkAtlas;
uniform sampler2D mkNoise;
uniform float rdNight;
uniform float rdWet;
varying vec2 vMkUv;
varying vec4 vMkA;
varying vec4 vMkB;
varying vec4 vMkC;
varying vec3 vMkW;
varying vec3 vMkX;
float mkHash(float n) { return fract(sin(mod(n, 997.0) * 12.9898) * 43758.5453); }
float mkBand(float x, float c, float h, float w) {
  return clamp((min(x + w * 0.5, c + h) - max(x - w * 0.5, c - h)) / w, 0.0, 1.0);
}
float mkInt(float t, float p, float d) { float q = t / p; float fl = floor(q); return fl * d + min((q - fl) * p, d); }
`;

const fragMain = (rich: boolean) => /* glsl */ `
vec2 mkDx = dFdx(vMkUv), mkDy = dFdy(vMkUv);
vec2 mkWx = dFdx(vMkW.xz), mkWy = dFdy(vMkW.xz);
vec4 n0 = textureGrad(mkNoise, vMkW.xz * 0.031, mkWx * 0.031, mkWy * 0.031);
vec4 n1 = textureGrad(mkNoise, vMkW.xz * 0.61, mkWx * 0.61, mkWy * 0.61);
float age = vMkX.x;
// negative widths carry the fade of old paint
float old = max(0.0, max(-vMkA.x, -vMkA.z));
float wear = clamp(vMkC.a * (0.35 + n0.r * 1.1) * (0.75 + 0.6 * age), 0.0, 2.0);
float px = length(mkWx) + length(mkWy);
float mkCov, mkRed = 0.0, mkEdge, scrub = 0.0, streak = 0.5, tone = 1.0;
vec3 mkCol = vMkC.rgb;
if (vMkA.x <= 0.0) {
  // a slightly blurred lookup rounds off the edges of symbols
  vec2 bx = mkDx * 1.5 + vec2(0.0012, 0.0), by = mkDy * 1.5 + vec2(0.0, 0.0012);
  mkCov = textureGrad(mkAtlas, vMkUv, bx, by).r;
  mkEdge = mkCov;
  mkCov = mix(smoothstep(0.15, 0.8, mkCov + (n1.b - 0.5) * 0.45 * wear), mkCov, smoothstep(0.02, 0.1, px));
  // tyres pass either side of a lane symbol
  float ax = abs(vMkX.y - 0.5) * 2.2 + (n1.r - 0.5) * 0.25;
  scrub = (1.0 - smoothstep(0.1, 0.45, abs(ax - 0.8))) * 0.8;
  ${rich ? `vec2 su = vMkX.yz * vec2(1.6, 0.35);
  streak = textureGrad(mkNoise, su, dFdx(su), dFdy(su)).g;` : ''}
} else {
  float fu = max(length(vec2(mkDx.x, mkDy.x)), 0.004);
  float fv = max(length(vec2(mkDx.y, mkDy.y)), 0.004);
  float u = vMkUv.x, v = vMkUv.y;
  float hw = vMkA.x, off = vMkA.y, red = vMkA.z, zf = fu;
  if (vMkA.w > 0.0) {
    float seg = vMkB.w;
    float ph = fract(v / (2.0 * seg));
    float fade = 1.0 - smoothstep(0.5, 1.5, fv / seg);
    u -= (abs(ph * 2.0 - 1.0) * 2.0 - 1.0) * vMkA.w * fade;
    float k = vMkA.w * 2.0 / seg;
    hw *= sqrt(1.0 + k * k);
    zf = fu + k * fv * fade;
  }
  // a hand-steered applicator wanders a little
  float close = 1.0 - smoothstep(0.02, 0.12, px);
  u += (n0.a - 0.5) * 0.016 * close;
  // chipped edges up close
  float chip = (1.0 - smoothstep(0.015, 0.08, px)) * min(wear, 1.5);
  float bite = chip * (0.003 + 0.011 * smoothstep(0.45, 0.8, n1.b * 0.6 + n1.g * 0.5));
  hw -= bite * 0.7; u += (n1.a - 0.5) * 0.012 * chip;
  // softened edge of laid thermoplastic
  zf = max(zf * 1.25, 0.016);
  if (off > 0.0) mkCov = min(1.0, mkBand(u, off, hw, zf) + mkBand(u, -off, hw, zf));
  else mkCov = mkBand(u, 0.0, hw, zf);
  mkEdge = mkCov;
  if (red > 0.0) {
    mkRed = mkBand(u, hw + ${f(RED_GAP)} + red, red, zf);
    mkCov += mkRed;
    mkRed /= max(mkCov, 1e-4);
    mkEdge = mkCov;
  }
  if (vMkB.x > 0.0) {
    // each dash starts and stops a few centimetres off and differs slightly in tone
    float id = floor(v / vMkB.x), h = mkHash(id + vMkB.x * 17.0), j = min(0.06, vMkB.y * 0.04) * close;
    float dv = v + (h - 0.5) * j + (n1.b - 0.5) * 0.02 * chip;
    float dl = vMkB.y + (fract(h * 7.31) - 0.5) * j, w = max(fv * 1.2, 0.016);
    mkCov *= clamp((mkInt(dv + w * 0.5, vMkB.x, dl) - mkInt(dv - w * 0.5, vMkB.x, dl)) / w, 0.0, 1.0);
    tone = 1.0 + (fract(h * 3.7) - 0.5) * 0.1 * close;
  }
  if (vMkB.z > 0.5) {
    float lx = abs(abs(fract(v / 3.3 + 0.5) - 0.5) * 3.3 - 0.85) + (n1.r - 0.5) * 0.3;
    scrub = 1.0 - smoothstep(0.1, 0.5, lx);
  }
  ${rich ? `vec2 su = vec2(vMkUv.x * 1.3, v * 0.07);
  if (vMkB.z > 0.5) su = vec2(v * 0.9, vMkUv.x * 0.12);
  streak = textureGrad(mkNoise, su, dFdx(su), dFdy(su)).g;` : ''}
  mkCol = mix(mkCol, vec3(${PAINT_RGB.red.map(f).join(',')}), mkRed);
}
if (mkCov < 0.004) discard;
scrub *= 0.45 + 0.75 * n0.g;
// flaking: threshold on a mix of scales; mips pull this toward its mean with distance
float fl = n1.g * 0.45 + n1.a * 0.3 + n1.b * 0.25;
float thr = 0.04 + 0.17 * wear + 0.1 * scrub;
float keep = smoothstep(thr - 0.08, thr + 0.12, fl - (1.0 - mkEdge) * 0.12);
keep = mix(keep, clamp(1.02 - wear * 0.12 - scrub * 0.1, 0.6, 1.0), smoothstep(0.03, 0.25, px));
float dirt = clamp(n0.g * 0.6 + n1.r * 0.5 - 0.25, 0.0, 1.0) * (0.5 + 0.5 * wear);
// sun bleaches older paint
float lum = dot(mkCol, vec3(0.2126, 0.7152, 0.0722));
mkCol = mix(mkCol, vec3(lum) * vec3(1.03, 1.0, 0.96), 0.1 * age) * (1.05 - 0.14 * age) * tone;
mkCol = mix(mkCol, mkCol * vec3(0.62, 0.58, 0.52), clamp(dirt * 0.8, 0.0, 0.8));
mkCol *= (0.9 + 0.2 * n1.b) * (0.88 + 0.24 * streak);
mkCol = mix(mkCol, mkCol * vec3(0.66, 0.65, 0.64), clamp(scrub * (0.55 + 0.5 * (streak - 0.5)), 0.0, 0.8));
diffuseColor.rgb = mkCol;
if (old > 0.0) {
  float patchy = smoothstep(0.35, 0.7, n1.g * 0.6 + n0.g * 0.4);
  keep *= 1.0 - old * (0.55 + 0.9 * patchy);
  mkCol = mix(mkCol, vec3(lum), old * 0.6);
}
diffuseColor.a = clamp(mkCov * keep, 0.0, 1.0) * 0.95;
`;

function createMaterial(host: LayerHost): ChannelMaterial {
  const atlas = new THREE.DataTexture(buildAtlas(), ATLAS, ATLAS, THREE.RedFormat, THREE.UnsignedByteType);
  atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.generateMipmaps = true;
  atlas.anisotropy = Math.min(8, host.renderer?.capabilities.getMaxAnisotropy() ?? 4);
  atlas.needsUpdate = true;
  const noise = noiseTexture();
  const worn = host.quality === 'low' ? 0.8 : 1, rich = host.quality === 'high' || host.quality === 'ultra';
  const A = STYLES.map((s) => new THREE.Vector4(s.decal ? -(s.fade ?? 0) : s.hw, s.off ?? 0, s.fade && !s.decal ? -s.fade : s.red ?? 0, s.zig?.[0] ?? 0));
  const B = STYLES.map((s) => new THREE.Vector4(s.dash ? s.dash[0] + s.dash[1] : 0, s.dash?.[0] ?? 0, s.cross ? 1 : 0, s.zig?.[1] ?? 1));
  const C = STYLES.map((s) => new THREE.Vector4(...PAINT_RGB[s.paint], (s.wear ?? 1) * worn));
  const u: Record<string, THREE.IUniform> = {
    rdNight: { value: 0 }, rdWet: { value: 0 },
    ...(host.shared.uniforms as Record<string, THREE.IUniform>),
    mkAtlas: { value: atlas }, mkNoise: { value: noise }, mkA: { value: A }, mkB: { value: B }, mkC: { value: C },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.75, metalness: 0,
    transparent: true, depthWrite: false, depthTest: true,
    // colour blends normally; destination alpha (the post AO mask) stays that of the road beneath
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  mat.name = 'road-markings';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    const hooked = THREE.ShaderChunk.clipping_planes_pars_fragment.includes('srPuddleMask');
    sh.vertexShader = VERT_PARS + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_MAIN)
      .replace('#include <project_vertex>', '#include <project_vertex>' + VERT_DEPTH);
    sh.fragmentShader = FRAG_PARS + sh.fragmentShader
      .replace('#include <color_fragment>', fragMain(rich) + (hooked ? 'srPorosity = 0.25; srSurfaceHeight = 0.75;\n' : '') + (host.shared.hostWet?.() ? '' : 'diffuseColor.rgb *= 1.0 - 0.18 * rdWet;\n'))
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(mix(0.68, 0.9, n1.g * 0.6 + streak * 0.4) + dirt * 0.08 - scrub * 0.1, 0.6, 0.95)${host.shared.hostWet?.() ? '' : ' * (1.0 - 0.55 * rdWet)'};`)
      // glass beads return a little light toward a chase camera at night
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * rdNight * (0.002 + 0.008 * (1.0 - smoothstep(8.0, 70.0, length(vViewPosition))));');
  };
  mat.customProgramCacheKey = () => 'roads-markings-2' + (rich ? ':r' : '') + (host.shared.hostWet?.() ? ':w' : '');
  const adopted = host.shared.adopt(mat, { wettable: 0.8 });
  return {
    material: adopted, castShadow: false, receiveShadow: true, renderOrder: 1,
    update: (e) => { u.rdNight.value = e.night; u.rdWet.value = e.wet; },
  };
}

const view: LayerView = { material: (_ch, host) => createMaterial(host) };
export default view;
