/** Materials shared by every Skip. Per-instance animation rides in a data bone. */
import * as THREE from 'three';
import type { MaterialService } from '../../core/world-types';
import { adoptMaterial, fxFog, injectChunk, patchMaterial } from '../core/renderBridge';
import { makeDetail } from './detail';
import { BEACON, HULL, NBONES, ROTORS, ROTOR_R } from './geometry';

/** x: emissive gain under scene exposure, y: night. */
export const look = { value: new THREE.Vector4(1, 0, 0, 0) };

// Data bone columns: [0] blink, lid droop, joy, lamp gain; [1] beacon direction, gaze; [2] wink.
const DATA = `getBoneMatrix(${NBONES}.0)`;

const VPARS = `attribute vec4 sCol; attribute vec4 sSrf; attribute vec2 sDec;
varying vec4 vSC; varying vec4 vSS; varying vec3 vSP; varying vec3 vSN; varying vec2 vSD; varying vec4 vSA; varying vec4 vSB; varying float vSW;`;
const VERT = `vSC = vec4(sCol.rgb * sCol.rgb * (sCol.rgb * 0.3 + 0.7), sCol.a); vSS = sSrf; vSP = position; vSN = normal; vSD = sDec;
vSA = vec4(0.0, 0.0, 0.0, 1.0); vSB = vec4(1.0, 0.0, 0.0, 0.0); vSW = 0.0;
#ifdef USE_SKINNING
{ mat4 dm = ${DATA}; vSA = dm[0]; vSB = dm[1]; vSW = dm[2].x; }
#endif`;
const FPARS = `uniform sampler2D sDetail; uniform vec4 sLook;
varying vec4 vSC; varying vec4 vSS; varying vec3 vSP; varying vec3 vSN; varying vec2 vSD; varying vec4 vSA; varying vec4 vSB; varying float vSW;`;
const FSURF = `
int sMode = int(vSS.a * 255.0 + 0.5);
vec3 sC = vSC.rgb; float sAO = vSC.a, sR = vSS.x, sM = vSS.y, sW = vSS.z; vec3 sE = vec3(0.0); float sH = 0.0;
vec3 wt = pow(abs(normalize(vSN)), vec3(6.0)); wt /= wt.x + wt.y + wt.z;
vec3 tp = vSP * 1.7;
vec4 sT = texture2D(sDetail, tp.zy) * wt.x + texture2D(sDetail, tp.xz + 0.3) * wt.y + texture2D(sDetail, tp.xy + 0.6) * wt.z;
// stretched lookup gives vertical run-off streaks
float streak = texture2D(sDetail, vec2((vSP.x + vSP.z) * 2.2, vSP.y * 0.35)).g;
float px = length(fwidth(vSP)); float far = smoothstep(0.003, 0.012, px);
float mac = 0.5 + 0.3 * sin(dot(vSP, vec3(5.1, 7.3, 4.2)) + sT.g * 2.0) + 0.2 * sin(dot(vSP, vec3(-3.3, 4.1, 6.7)));
vec3 warm = vec3(1.0, 0.6, 0.24), amber = vec3(1.0, 0.34, 0.02);
if (sMode == 2) {
  vec2 p = vSD; float r = length(p);
  float side = step(0.002, sW); // left lamp
  float gx = side > 0.5 ? -vSB.z : vSB.z;
  vec2 q = p - vec2(gx, vSB.w) * 0.35;
  float rings = 0.85 + 0.15 * sin(r * 38.0) * (1.0 - far);
  float core = exp(-dot(q, q) * 2.2);
  // upper lid drops and tilts; lower lid rises into a smile
  float closeL = max(vSA.x, side > 0.5 ? vSW : 0.0);
  float top = mix(1.15, -1.1, clamp(closeL + vSA.y * 0.4, 0.0, 1.0)) - p.x * vSA.y * 0.55;
  float bot = mix(-1.3, 0.1, vSA.z) - p.x * p.x * 0.9 * vSA.z;
  float open = smoothstep(top + 0.06, top - 0.06, p.y) * smoothstep(bot - 0.06, bot + 0.06, p.y);
  sE = mix(warm, vec3(1.0, 0.8, 0.5), core * core * core) * (0.7 + 1.8 * core * core + 0.6 * core) * rings * open * vSA.w * smoothstep(1.0, 0.85, r);
  sC = mix(vec3(0.02), sC * 2.0, open); sR = mix(0.4, 0.08, open);
} else if (sMode == 3) {
  float l = length(vSD); vec2 d = vSD / max(l, 1e-3);
  float beam = pow(abs(dot(d, vSB.xy)), 6.0);
  float flute = 0.8 + 0.2 * sin(atan(d.y, d.x) * 24.0) * (1.0 - far);
  sE = amber * (0.5 + 2.6 * beam) * flute;
} else if (sMode == 4) {
  float h = clamp((vSP.y - 0.31) / 0.16, 0.0, 1.0);
  sC = vec3(0.015, 0.022, 0.028) + 0.02 * h;
  sE = vec3(1.0, 0.6, 0.3) * (0.03 + 0.9 * sLook.y) * (1.0 - h * 0.6) * (0.7 + 0.5 * mac);
} else if (sMode == 6) {
  sC *= 0.8 + 0.5 * sT.a + 0.8 * max(mac - 0.6, 0.0); sR += (sT.g - 0.5) * 0.3; sH = (sT.a - 0.5) * 0.0008;
} else if (sMode == 5) {
  sR += (sT.g - 0.5) * 0.25; sC *= 0.85 + 0.3 * mac;
} else if (sMode == 8) {
  vec2 g = fract(mat2(0.7, 0.7, -0.7, 0.7) * vSP.xz * 30.0) - 0.5;
  sC *= 0.8 + 0.4 * mac + 0.25 * step(length(g * vec2(1.0, 2.5)), 0.3) * (1.0 - far);
} else {
  if (sMode == 7) { float st = step(0.5, fract((vSP.x + vSP.y + vSP.z) * 9.0)); sC = mix(sC, vec3(0.02), st * 0.9); }
  float wear = smoothstep(0.1, 0.9, sW);
  if (sMode == 1) {
    float lower = step(0.002, sW);
    vec2 g = vec2(vSD.x * 16.0, vSD.y * 2.0 - 0.25);
    vec2 e = abs(fract(g) - 0.5); vec2 cell = vec2(3.8 / 16.0, 0.16);
    float sd = min((0.5 - e.x) * cell.x, lower > 0.5 ? 1.0 : (0.5 - e.y) * cell.y);
    float seam = (1.0 - smoothstep(0.0015, 0.0015 + max(px, 0.002), sd)) * (1.0 - far * 0.7);
    sC *= 1.0 - 0.45 * seam; sH -= seam * 0.0015;
    wear = (1.0 - smoothstep(0.0, 0.02, sd)) * 0.35 + (lower < 0.5 ? smoothstep(0.8, 1.0, vSD.y) * 0.5 : 0.0);
    // scuffing along the rubbing strake and a darker boot-topping below
    float zs = (vSP.z - ${HULL.z.toFixed(3)}) / ${HULL.len.toFixed(3)};
    float sheerY = (zs < 0.0 ? 0.16 : 0.04) * zs * zs;
    float hy = vSP.y - sheerY * smoothstep(-0.36, 0.0, vSP.y);
    float boot = smoothstep(-0.24, -0.25, hy + (sT.r - 0.5) * 0.01);
    float line = smoothstep(0.135, 0.14, hy) * smoothstep(0.165, 0.16, hy) * (lower < 0.5 ? 1.0 : 0.0);
    sC = mix(sC, vec3(0.62, 0.57, 0.47), line);
    sC = mix(sC, vec3(0.09, 0.035, 0.03), boot); sR = mix(sR, 0.65, boot);
    wear += (1.0 - smoothstep(0.05, 0.11, abs(hy + 0.1))) * 0.6;
  }
  float chipF = sT.r + wear * 0.17 + smoothstep(0.35, 0.8, mac) * 0.07 + sT.b * 0.12;
  float aa = mix(0.015, 0.08, far), lim = 1.0;
  float primer = smoothstep(lim - 0.03 - aa, lim - 0.03 + aa, chipF) * mix(1.0, 0.5, far);
  float bare = smoothstep(lim - aa, lim + aa, chipF) * mix(1.0, 0.5, far);
  sC *= 0.9 + 0.2 * mac;
  sR += (sT.g - 0.5) * 0.25 + sT.b * 0.12;
  sC = mix(sC, vec3(0.16, 0.12, 0.10), primer * 0.75);
  sC = mix(sC, vec3(0.32, 0.32, 0.33), bare * 0.8);
  sM = mix(sM, 1.0, bare); sR = mix(mix(sR, 0.6, primer), 0.35, bare);
  sH += -primer * 0.0006 + (sT.a - 0.5) * 0.0004 * (1.0 - far);
  float run = smoothstep(0.55, 0.8, streak) * (1.0 - abs(vSN.y)) * 0.35;
  sC = mix(sC, sC * vec3(0.62, 0.5, 0.42), run);
}
if (sMode < 2 || sMode > 4) {
  float dirt = clamp((0.85 - sAO) * 0.9 + (mac - 0.6) * 0.5 + (sT.g - 0.55) * 0.4, 0.0, 0.5);
  sC = mix(sC, vec3(0.08, 0.065, 0.05), dirt * 0.5); sR = mix(sR, 0.75, dirt * 0.6);
}
diffuseColor.rgb = sC * mix(0.8, 1.0, sAO);
roughnessFactor = clamp(sR, 0.04, 1.0); metalnessFactor = sM;
#ifdef SR_LIT
srPorosity = 0.1; srPuddleMask = 0.0;
#endif`;
const FNRM = `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
normal = normalize(abs(det) * normal - sign(det) * (dFdx(sH) * r1 + dFdy(sH) * r2)); }`;
const FAO = `reflectedLight.indirectDiffuse *= sAO;
reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), sAO, material.roughness);
reflectedLight.directDiffuse *= mix(0.65, 1.0, sAO);`;

let body: THREE.MeshStandardMaterial | null = null;
export function bodyMaterial(svc?: MaterialService) {
  body ??= patchMaterial(new THREE.MeshStandardMaterial({ name: 'skip-body' }), {
    id: 'skip-body-1', order: -10, uniforms: { sDetail: { value: makeDetail() }, sLook: look },
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'skinning_pars_vertex', VPARS), 'skinnormal_vertex', VERT, 'before');
      let f = injectChunk(sh.fragmentShader, 'common', FPARS);
      f = injectChunk(f, 'metalnessmap_fragment', FSURF);
      f = injectChunk(f, 'normal_fragment_maps', FNRM);
      f = injectChunk(f, 'emissivemap_fragment', 'totalEmissiveRadiance += sE * sLook.x;');
      sh.fragmentShader = injectChunk(f, 'aomap_fragment', FAO);
    },
  });
  return adoptMaterial(body, svc);
}

/** Rotor smear and beacon beams in one premultiplied-alpha draw. */
export function fxGeometry() {
  const pos: number[] = [], uv: number[] = [], kind: number[] = [], idx: number[] = [];
  const quad = (c: number[][], t: number[][], k: number) => {
    const b = pos.length / 3; c.forEach((p, i) => { pos.push(...p); uv.push(...t[i]); kind.push(k); });
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  ROTORS.forEach(([x, y, z], i) => {
    const r = ROTOR_R;
    quad([[x - r, y, z - r], [x + r, y, z - r], [x + r, y, z + r], [x - r, y, z + r]], [[-1, -1], [1, -1], [1, 1], [-1, 1]], i);
  });
  const [bx, by, bz] = BEACON;
  for (const s of [-1, 1]) {
    const L = 1.1 * s, w = 0.24;
    // horizontal fan and vertical fan
    quad([[bx, by + 0.04, bz - 0.04], [bx + L, by + 0.04, bz - w], [bx + L, by + 0.04, bz + w], [bx, by + 0.04, bz + 0.04]], [[0, -1], [1, -1], [1, 1], [0, 1]], 10);
    quad([[bx, by, bz], [bx + L, by + 0.04 - w, bz], [bx + L, by + 0.04 + w, bz], [bx, by + 0.08, bz]], [[0, -1], [1, -1], [1, 1], [0, 1]], 11);
  }
  // camera-facing halo
  quad([[bx, by + 0.04, bz], [bx, by + 0.04, bz], [bx, by + 0.04, bz], [bx, by + 0.04, bz]], [[-1, -1], [1, -1], [1, 1], [-1, 1]], 12);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx); g.userData.shared = true;
  return g;
}

export function fxMaterial() {
  const u: Record<string, THREE.IUniform> = { sLook: look, sSpin: { value: new THREE.Vector4(1, 0, 0, 1) } };
  const fog = fxFog(u);
  const m = new THREE.ShaderMaterial({
    name: 'skip-fx', uniforms: u, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute float kind; uniform vec4 sSpin; varying vec2 vU; varying float vK; varying float vF; varying vec3 vW;
void main() {
  vU = uv; vK = kind; vF = 1.0;
  vec3 p = position; vec3 c = vec3(${BEACON.map((v) => v.toFixed(3)).join(', ')});
  vec4 w;
  if (kind > 11.5) {
    w = modelViewMatrix * vec4(c + vec3(0.0, 0.04, 0.0), 1.0);
    vec3 dir = normalize(mat3(modelViewMatrix) * vec3(sSpin.x, 0.0, sSpin.y));
    float flash = pow(abs(dot(dir, normalize(-w.xyz))), 12.0);
    vF = 0.3 + flash * 1.0;
    w.xy += uv * (0.13 + 0.14 * flash) * sSpin.w; w.z += 0.08;
    vW = (modelMatrix * vec4(p, 1.0)).xyz;
  } else {
    if (kind > 9.5) {
      vec2 cs = sSpin.xy; vec3 o = p - c;
      p = c + vec3(o.x * cs.x - o.z * cs.y, o.y, o.x * cs.y + o.z * cs.x);
      vec3 n = kind < 10.5 ? vec3(0.0, 1.0, 0.0) : vec3(-cs.y, 0.0, cs.x);
      vec3 vp = cameraPosition - (modelMatrix * vec4(p, 1.0)).xyz;
      vF = smoothstep(0.05, 0.4, abs(dot(normalize(mat3(modelMatrix) * n), normalize(vp)))) * sSpin.w;
    }
    vW = (modelMatrix * vec4(p, 1.0)).xyz;
    w = viewMatrix * vec4(vW, 1.0);
  }
  gl_Position = projectionMatrix * w;
}`,
    fragmentShader: `${fog}
uniform vec4 sSpin; uniform vec4 sLook; varying vec2 vU; varying float vK; varying float vF; varying vec3 vW;
void main() {
  vec4 o;
  if (vK < 9.0) {
    float r = length(vU); if (r > 1.0) discard;
    float dir = (vK == 0.0 || vK > 2.5) ? 1.0 : -1.0;
    float a = atan(vU.y, vU.x) * dir - sSpin.z + vK * 1.3 - r * 0.6;
    float ph = fract(a * 3.0 / 6.2831853);
    float blade = smoothstep(0.0, 0.08, ph) * exp(-ph * 3.2);
    float alpha = (0.16 + 0.42 * blade) * smoothstep(0.15, 0.25, r) * smoothstep(1.0, 0.93, r);
    vec3 col = mix(vec3(0.05), vec3(0.6, 0.16, 0.02), smoothstep(0.82, 0.86, r)) * mix(1.0, 0.25, sLook.y);
    col = srApplyFog(col, vW);
    o = vec4(col * alpha, alpha);
  } else {
    float g;
    if (vK > 11.5) { float r = length(vU); g = pow(max(0.0, 1.0 - r), 2.5) * 0.6; }
    else g = pow(max(0.0, 1.0 - abs(vU.y)), 2.0) * (1.0 - vU.x) * (1.0 - vU.x) * smoothstep(0.0, 0.06, vU.x) * mix(0.1, 0.45, sLook.y);
    o = vec4(vec3(1.0, 0.45, 0.06) * g * vF * sLook.x, 0.0);
  }
  gl_FragColor = o;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  return m;
}
