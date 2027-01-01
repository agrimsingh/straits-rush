import * as THREE from 'three';
import type { ChannelMaterial, LayerHost } from '../kit/layer';

const VERT_PARS = /* glsl */`
attribute vec2 surf;
#ifndef USE_COLOR
attribute vec4 color;
#endif
varying vec4 vNet;
varying vec3 vNetC;
`;
const VERT_MAIN = /* glsl */`
vNet = vec4(uv, surf);
vNetC = color.rgb;
`;
const FRAG_PARS = /* glsl */`
uniform float netNight;
varying vec4 vNet;
varying vec3 vNetC;
// Share of a pixel covered by wires of half width w repeated every period, both in periods.
float netWire(float x, float w, float f) {
  f = max(f, 1e-4);
  float a = x + w - f * 0.5, b = x + w + f * 0.5;
  float ia = floor(a) * 2.0 * w + min(fract(a), 2.0 * w), ib = floor(b) * 2.0 * w + min(fract(b), 2.0 * w);
  return clamp((ib - ia) / f, 0.0, 1.0);
}
float netGrid(vec2 p, vec2 pitch, vec2 w, vec2 f) {
  float a = netWire(p.x / pitch.x, w.x / pitch.x, f.x / pitch.x), b = netWire(p.y / pitch.y, w.y / pitch.y, f.y / pitch.y);
  return a + b - a * b;
}
`;
const FRAG_MAIN = /* glsl */`
vec2 np = vNet.xy, nf = abs(dFdx(np)) + abs(dFdy(np));
vec2 nq = vec2(np.x + np.y, np.x - np.y) * 0.7071, nqf = abs(dFdx(nq)) + abs(dFdy(nq));
int netKind = int(vNet.z + 0.5);
float netA;
vec3 netC = vNetC;
if (netKind == 0) {
  // chain link, slightly heavier than life so the fence still reads across a court
  netA = netGrid(nq, vec2(0.06), vec2(0.0048), nqf);
} else if (netKind == 1) {
  // welded panels with a folded stiffening rib every 0.8 m
  netA = netGrid(np, vec2(0.05, 0.2), vec2(0.003, 0.004), nf);
  float rib = netWire(np.y, 0.006, nf.y);
  netA = netA + rib - netA * rib;
} else if (netKind == 2) {
  netA = netGrid(np, vec2(0.045), vec2(0.0058), nf);
} else if (netKind == 3) {
  netA = netGrid(nq, vec2(0.1), vec2(0.0045), nqf);
} else {
  netA = 0.5;
}
// weathering gathers toward the foot of a fence
float netLow = 1.0 - smoothstep(0.0, 1.2, np.y);
float netVar = 0.5 + 0.25 * sin(np.x * 0.9 + np.y * 1.7) + 0.25 * sin(np.x * 2.3 - np.y * 0.8);
if (netKind < 2) netC *= (0.85 + 0.3 * netVar) * (1.0 - 0.3 * netLow);
diffuseColor.rgb = netC;
diffuseColor.a = clamp(netA, 0.0, 1.0);
if (diffuseColor.a < 0.01) discard;
`;
const FRAG_NRM = /* glsl */`
// wires scatter light from every side, so lean the normal upward
normal = normalize(normal * 0.45 + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
`;
const FRAG_EMIT = /* glsl */`
#ifdef SR_LIT
float netN = max(netNight, srNight);
#else
float netN = netNight;
#endif
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.88) * vNet.w * netN * 0.15;
`;

/** See-through fence mesh, nets and clear backboards around sports courts. */
export function netMaterial(host: LayerHost): ChannelMaterial {
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.7, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    // colour blends normally; destination alpha (the post AO mask) stays that of what lies behind
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  mat.forceSinglePass = true;
  mat.name = 'roads-court-net';
  const patch = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    if (sh.fragmentShader.includes('vNetC')) return;
    sh.uniforms.netNight = host.shared.uniforms.rdNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', FRAG_MAIN)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NRM)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMIT);
  };
  mat.onBeforeCompile = patch;
  mat.customProgramCacheKey = () => 'roads-court-net-1';
  const adopted = host.shared.adopt(mat, { wettable: 0.3 });
  const after = adopted.onBeforeCompile;
  if (after !== patch) {
    const key = adopted.customProgramCacheKey.bind(adopted);
    adopted.onBeforeCompile = (sh, r) => { after.call(adopted, sh, r); patch(sh); };
    adopted.customProgramCacheKey = () => key() + '|roads-court-net-1';
  }
  return { material: adopted, castShadow: false, receiveShadow: true, renderOrder: 2 };
}
