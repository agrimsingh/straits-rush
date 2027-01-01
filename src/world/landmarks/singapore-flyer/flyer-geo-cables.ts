// Crisp filtered spokes and stays. Coverage follows the true width, dampers are drawn on the ribbon,
// and the web fades out with distance after dark as it does in photographs.
import * as THREE from 'three';
import { applyMaterialHook, landmarkUniforms, type Vec3 } from '../_kit/kit';
import { fgLift, fgSpoke } from './flyer-geo';
import { FX_CABLE_COVER, FX_CABLE_OUT, FX_CABLE_PARS, FX_CABLE_VERT, FX_CABLE_VPARS, fxCables, fxCableUniforms, fxRibbons } from './flyer-light-cables';
import { CAPSULE_COUNT, HUB_Y } from './wheel';

/** Coverage: day floor, night near, night far, stays at night. */
const WIRE = 'vec4(0.16, 0.55, 0.008, 0.3)';

export interface CableMesh { mesh: THREE.Mesh; uAngle: { value: number } }

interface Wire { a: Vec3; b: Vec3; w: number; moving: boolean; gain: number; kind?: number; run?: [number, number] }

class FgWires {
  list: Wire[] = [];
  add(a: Vec3, b: Vec3, w: number, moving: boolean, _color?: number, gain = 1) { this.list.push({ a, b, w, moving, gain }); }
}

export function fgCables(lod: number, stays: (c: Pick<FgWires, 'add'>) => void): CableMesh {
  const set = new FgWires();
  for (let i = 0; i < CAPSULE_COUNT; i++) for (const side of [-1, 1]) for (const k of [-1, 1]) {
    if (lod === 2 && k !== side) continue;
    const [a, b] = fgSpoke(i, side, k);
    set.add(fgLift(a), fgLift(b), lod === 2 ? 0.15 : 0.075, true, undefined, i % 2 ? 0.8 : 1); // 0.8 marks the crossed spokes for flyer-light-cables
  }
  stays(set);
  for (const k of fxRibbons()) set.list.push({ a: k.a, b: k.b, w: 0.1, moving: true, gain: k.w, kind: k.kind, run: k.run });
  const n = set.list.length;
  const pos = new Float32Array(n * 12), dir = new Float32Array(n * 12), prm = new Float32Array(n * 16), run = new Float32Array(n * 8);
  const idx = new Uint16Array(n * 6), d = new THREE.Vector3();
  set.list.forEach((k, i) => {
    d.set(k.b[0] - k.a[0], k.b[1] - k.a[1], k.b[2] - k.a[2]);
    const len = d.length(); d.normalize();
    for (let v = 0; v < 4; v++) {
      const p = v >> 1 ? k.b : k.a, j = i * 4 + v;
      pos.set(p, j * 3); dir.set([d.x, d.y, d.z], j * 3);
      prm.set([v & 1 ? 1 : -1, k.w, k.kind ?? (k.moving ? 1 : 0), k.gain], j * 4);
      run.set(k.run ? [k.run[v >> 1], 1] : [v >> 1 ? len : 0, len], j * 2);
    }
    const j = i * 4; idx.set([j, j + 1, j + 3, j, j + 3, j + 2], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('cPrm', new THREE.BufferAttribute(prm, 4));
  g.setAttribute('cRun', new THREE.BufferAttribute(run, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, HUB_Y, 0), 100);

  const u = {
    uCab: { value: new THREE.Vector4(1, 0, 0.001, 1.3) },
    uLmNight: landmarkUniforms.uLmNight, uLmGlow: landmarkUniforms.uLmGlow, ...fxCableUniforms,
  };
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.forceSinglePass = true;
  m.name = 'singapore-flyer-cables';
  const hub = `vec2(0.0, ${HUB_Y.toFixed(1)})`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = `attribute vec4 cPrm; attribute vec2 cRun; uniform vec4 uCab;
varying vec4 vW; varying vec4 vW2;\n${FX_CABLE_VPARS}` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `
mat2 cabR = mat2(uCab.x, uCab.y, -uCab.y, uCab.x);
if (cPrm.z < 0.5) cabR = mat2(1.0);
vec3 cabP = vec3(cabR * (position.xy - ${hub}) + ${hub}, position.z);
vec3 cabD = vec3(cabR * normal.xy, normal.z);
vec3 cabV = normalize(cameraPosition - (modelMatrix * vec4(cabP, 1.0)).xyz);
vec3 cabVL = normalize(cabV * mat3(modelMatrix));
vec3 cabS = cross(cabD, cabVL);
cabS = dot(cabS, cabS) > 1e-8 ? normalize(cabS) : vec3(1.0, 0.0, 0.0);
vec3 objectNormal = normalize(cabVL + vec3(0.0, 1.1, 0.0));`)
      .replace('#include <begin_vertex>', `
float cabPx = max(-(modelViewMatrix * vec4(cabP, 1.0)).z, 0.1) * uCab.z;
float cabW = cPrm.y / cabPx;
float cabH = max(cabW * (cPrm.z > 0.5 ? 3.0 : 1.0), 1.6) * 0.5 + 1.0;
vW = vec4(cPrm.x * cabH, cabW, cPrm.z, cPrm.w);
vW2 = vec4(cRun, cabPx, length(position.xy - ${hub}));
vec3 transformed = cabP + cabS * (cPrm.x * cabH * cabPx);${FX_CABLE_VERT}`);
    sh.fragmentShader = `varying vec4 vW; varying vec4 vW2; uniform float uLmNight, uLmGlow; const vec4 uWire = ${WIRE};\n` + sh.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${FX_CABLE_PARS}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n${FX_CABLE_OUT}`)
      .replace('#include <color_fragment>', `
float night = smoothstep(0.0, 0.7, uLmNight);
float dist = length(vViewPosition);
float spoke = vW.z;
// Damper pair near the rim.
float along = vW2.x / vW2.y;
float damp = spoke * (1.0 - smoothstep(0.008, 0.008 + vW2.z / vW2.y, abs(along - 0.86))) * (1.0 - smoothstep(0.3, 0.8, vW2.z));
float wpx = vW.y * (1.0 + 1.2 * damp) + damp * 0.4;
float fw = max(wpx, 1.0);
float cover = clamp(fw * 0.5 + 0.5 - abs(vW.x), 0.0, 1.0);
float cov = min(wpx / fw, 1.0);
// Spokes crowd toward the hub.
float crowd = mix(1.0, clamp(vW2.w / 69.0 * 1.6, 0.2, 1.0), spoke * smoothstep(0.1, 0.5, vW2.z));
float dayA = max(cov, uWire.x * mix(vW.w * 1.5, 1.0, spoke)) * crowd;
float near = 1.0 - smoothstep(220.0, 420.0, dist);
float nightA = spoke > 0.5 ? mix(uWire.z * crowd, max(cov, uWire.y) * mix(1.0, 1.4, damp), near) : uWire.w * mix(0.15, 1.0, near);
diffuseColor.rgb = vec3(0.04) * (1.0 - night);
diffuseColor.a = clamp(cover * mix(dayA, nightA, night), 0.0, 1.0);${FX_CABLE_COVER}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
float spill = exp(-max(69.0 - vW2.w, 0.0) / 3.0) * spoke;
totalEmissiveRadiance += (vec3(0.16, 0.165, 0.2) * mix(0.25, 1.0, spoke) * (1.0 + 0.5 * damp) * mix(0.5, 1.0, near) + vec3(0.03, 0.03, 0.25) * spill) * night * uLmGlow;`);
  };
  m.customProgramCacheKey = () => 'singapore-flyer-geo-cables-4';
  m.userData.owned = true;
  const mesh = new THREE.Mesh(g, applyMaterialHook(m, { kind: 'custom', landmark: 'singapore-flyer' }));
  mesh.name = 'cables';
  mesh.renderOrder = 3;
  const size = new THREE.Vector2(), uAngle = { value: 0 };
  mesh.onBeforeRender = (r, _s, cam) => {
    u.uCab.value.x = Math.cos(uAngle.value); u.uCab.value.y = Math.sin(uAngle.value);
    const target = r.getRenderTarget();
    const h = target ? target.height : r.getDrawingBufferSize(size).y;
    u.uCab.value.z = 2 / (cam.projectionMatrix.elements[5] * Math.max(h, 1));
    fxCables(mesh);
  };
  return { mesh, uAngle };
}
