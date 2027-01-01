// Runtime side of the traced extension. Patches the shared atlas shader; adds no sampler or draw call.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared/shader';
import { SLOT_TEXELS } from '../format';
import type { TracedHeader } from './api';

const VARY = 'flat varying vec4 vT0; flat varying vec4 vT1; flat varying vec4 vT2;';
const VERT = `vT0 = vec4(0.0, 0.0, 1.0, 1.0); vT1 = vec4(1.0); vT2 = vec4(0.0);
if (vS0.w < 199.5 && vS3.w > 0.5 && vS4.w > 0.5) { int ti = int(hTracedBase + vS4.w - 0.5); vT0 = hF(ti, 0); vT1 = hF(ti, 1); vT2 = hF(ti, 2); }`;
const PARS = `${VARY}
uniform vec4 hTracedLook;
float tSun = 1.0; float tOn = 0.0;`;

const MAP = `vec2 auv = vec2(vHUv.x, 1.0 - vHUv.y), adx = dx * vec2(1.0, -1.0), ady = dy * vec2(1.0, -1.0);
  bool tr = am > 0 && vS4.w > 0.5; int tf = int(vT1.z + 0.5);
  if (tr && (tf & 1) != 0) {
    vec2 rs = vT0.zw - vT0.xy, r = mix(vT0.xy, vT0.zw, fract(vHUv / vT1.xy));
    auv = vec2(r.x, 1.0 - r.y); adx = adx / vT1.xy * rs; ady = ady / vT1.xy * rs;
    float gl = max(length(adx), length(ady)), lim = min(rs.x, rs.y) * 0.12; if (gl > lim) { adx *= lim / gl; ady *= lim / gl; }
  }`;

const POST = `if (tr) {
    tOn = 1.0;
    float tao = clamp(mix(1.0, ao3.r, vS5.z), 0.0, 1.0);
    if ((tf & 2) != 0) {
      // keep thin members from dissolving in the mips
      float px = max(length(adx), length(ady)) * float(textureSize(hAtO, 0).x);
      if (ao3.b < mix(0.5, 0.22, smoothstep(1.5, 8.0, px))) discard;
    }
    if (vT2.z > 0.0) {
      float near = (1.0 - smoothstep(0.004, 0.03, foot)) * vT2.z;
      vec4 g1 = textureGrad(hNoise, wp / 1.7, wx / 1.7, wy / 1.7), g2 = textureGrad(hNoise, wp / 7.3, wx / 7.3, wy / 7.3);
      ho.alb *= 1.0 + (g1.r - 0.5) * 0.16 * near + (g2.b - 0.5) * 0.08 * vT2.z;
      ho.rough = clamp(ho.rough + (g2.a - 0.5) * 0.3 * vT2.z + (g1.g - 0.5) * 0.2 * near, 0.05, 1.0);
    }
    // the stock path weakens vertex occlusion; per-texel contact shading restores depth
    // large triangulated walls carry their own occlusion; coarse vertex terms would show as facets
    ho.ao = mix(mix(0.45, 0.85, vT2.w), 1.0, vHLight.a) * tao;
    ho.sky = mix(ho.sky, 0.92, vT2.w);
    ho.alb *= mix(0.8, 1.0, tao);
    tSun = mix(1.0, tao, vT2.y);
    float lit = max(on, vT2.x);
    ho.emit = vec3(0.0);
    if ((tf & 4) != 0) { ho.emit = ho.alb * vS2.rgb * vT1.w * ao3.b * ao3.b * lit * es; emits = 1.0; }
    local *= mix(0.5, 1.0, tao);
    if ((tf & 8) != 0) local = vS2.rgb * vT1.w * ao3.b * ao3.b * max(smoothstep(0.15, 0.6, night), vT2.x) * es * 1.5;
    hgt = 0.5;
  }
  if (hTracedLook.x > 0.0) local += vec3(1.0, 0.97, 0.93) * hTracedLook.x * (1.0 - night) * (1.0 - indoor) * ho.ao * (1.0 - 0.5 * smoothstep(0.0, 14.0, vHWorld.y - hBld.x)) * (0.75 - 0.25 * ho.n.y);
  indoor = encl;`;

const WIN = `local = vec3(0.0);
  float gk = mix(1.0, hTracedLook.z, ho.glass * (1.0 - on));
  ho.alb *= gk; ho.emit *= gk;
}`;

const AO = `reflectedLight.directDiffuse = dd * mix(sunK, tSun, tOn);
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(hLum(reflectedLight.indirectDiffuse)) * vec3(1.02, 1.0, 0.97), hTracedLook.y * tOn);`;

function patch(src: string, edits: [string, string][]) {
  for (const [a, b] of edits) { if (!src.includes(a)) throw new Error(`hero traced shader: '${a}' missing`); src = src.replace(a, () => b); }
  return src;
}
export function patchTraced(v: string, f: string) {
  return {
    v: patch(v, [['attribute vec2 hUv;', `uniform float hTracedBase; ${VARY}\nattribute vec2 hUv;`], ['vHUv = hUv;', `${VERT}\nvHUv = hUv;`]]),
    f: patch(f, [
      ['uniform sampler2D hAtA;', `${PARS}\nuniform sampler2D hAtA;`],
      ['vec2 auv = vec2(vHUv.x, 1.0 - vHUv.y), adx = dx * vec2(1.0, -1.0), ady = dy * vec2(1.0, -1.0);', MAP],
      ['float autoIn = vS2.w > 0.0 ? 0.0 : vHAux.w;', 'float autoIn = vS2.w > 0.0 ? 0.0 : vHAux.w * (vS3.w > 0.5 && vS4.w > 0.5 ? 1.0 - vT2.w : 1.0);'],
      ['indoor = encl;', POST],
      ['local = vec3(0.0);\n}', WIN],
      ['reflectedLight.directDiffuse = dd * sunK;', AO],
      ['reflectedLight.directSpecular = dsp /', 'dsp *= tSun;\n  reflectedLight.directSpecular = dsp /'],
    ]),
  };
}

/** Appends descriptors to the slot table and returns how to attach the shader variant. */
export function tracedSetup(table: Float32Array, h: TracedHeader | undefined) {
  if (!h) return { table, attach: (_g: THREE.Group) => {} };
  const F = SLOT_TEXELS * 4, base = table.length / F, out = new Float32Array(table.length + Math.max(1, h.desc.length) * F);
  out.set(table); h.desc.forEach((d, i) => out.set(d, (base + i) * F));
  return {
    table: out,
    attach(g: THREE.Group) {
      const mesh = g.children.find((c) => c.name === 'hero') as THREE.Mesh | undefined; if (!mesh) return;
      extendMaterial(mesh.material as THREE.Material, {
        id: 'hero-traced-1', order: -9, uniforms: { hTracedBase: { value: base }, hTracedLook: { value: new THREE.Vector4(...(h.look as [number, number, number, number])) } },
        apply: (s) => { const p = patchTraced(s.vertexShader, s.fragmentShader); s.vertexShader = p.v; s.fragmentShader = p.f; },
      });
    },
  };
}
