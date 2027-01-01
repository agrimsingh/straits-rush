// Camera-facing glints for the LED points, held at a minimum pixel size so the helix reads from across the bay.
import * as THREE from 'three';
import { applyMaterialHook, landmarkUniforms, type Vec3 } from '../_kit/kit';
import { FIT_GLARE_FRAG, FIT_GLARE_PARS, FIT_GLARE_VERT, fitUniforms } from './helix-fit';

export class Glare {
  private pos: number[] = [];
  private col: number[] = [];
  private prm: number[] = [];
  private c = new THREE.Color();

  add(p: Vec3, color: number, size: number, power: number) {
    this.c.setHex(color);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.prm.push(x, y, size, power);
    }
  }

  /** minPx: smallest half size in pixels. */
  build(minPx: number): THREE.Mesh {
    const n = this.pos.length / 12, idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('gCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('gPrm', new THREE.Float32BufferAttribute(this.prm, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 5;
    const u = { uGPx: { value: 0.002 }, uGMin: { value: minPx }, uLmNight: landmarkUniforms.uLmNight, uLmGlow: landmarkUniforms.uLmGlow,
      uFitOn: fitUniforms.uFitOn, uHfD: fitUniforms.uHfD, uHfF: fitUniforms.uHfF };
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
    m.blending = THREE.CustomBlending;
    m.blendSrc = m.blendDst = THREE.OneFactor;
    m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    m.name = 'helix-glare';
    m.defines = { SR_NO_SURFACE: '', SR_NO_POST_AO: '' };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = FIT_GLARE_PARS + `attribute vec3 gCol; attribute vec4 gPrm; uniform float uGPx, uGMin, uLmNight;
varying vec3 vGCol; varying vec2 vGUv;\n` + sh.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
float gD = max(-mvPosition.z, 0.1);
float gMin = gD * uGPx * uGMin;
float gNear = smoothstep(6.0, 50.0, gD);
float gS = max(gPrm.z * mix(0.5, 1.0, gNear), gMin) * step(0.01, uLmNight);
// Pull toward the eye so the tube the lamp sits on does not hide it.
mvPosition.xyz -= normalize(mvPosition.xyz) * min(0.4 + gD * 0.004, gD * 0.5);
vGUv = gPrm.xy;
vGCol = gCol * gPrm.w * mix(0.7, 1.0, gNear) * mix(1.0, 0.5, clamp(gMin / gPrm.z - 1.0, 0.0, 1.0)) * (1.0 - smoothstep(1500.0, 2600.0, gD));
${FIT_GLARE_VERT}mvPosition.xy += gPrm.xy * gS;
gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = FIT_GLARE_PARS + `uniform float uLmNight, uLmGlow; varying vec3 vGCol; varying vec2 vGUv;\n` + sh.fragmentShader.replace('#include <opaque_fragment>', `
float gR = length(vGUv);
float gA = max(1.0 - gR, 0.0);
float gI = gA * gA * gA * gA * 0.35 + exp(-gR * gR * 14.0) * 1.5;
#ifdef SR_LIT
float gK = 1.25 / max(srExposure, 1.0);
#else
float gK = 0.8;
#endif
gl_FragColor = vec4(mix(vGCol, vec3(dot(vGCol, vec3(0.4))), exp(-gR * gR * 50.0) * 0.22) * gI * uLmNight * uLmGlow * gK, 1.0);${FIT_GLARE_FRAG}`);
    };
    m.customProgramCacheKey = () => 'helix-glare-geo';
    m.userData.owned = true;
    const mesh = new THREE.Mesh(g, applyMaterialHook(m, { kind: 'custom', landmark: 'helix-bridge' }));
    mesh.name = 'glare';
    mesh.renderOrder = 4;
    const size = new THREE.Vector2();
    mesh.onBeforeRender = (r, _s, cam) => {
      const t = r.getRenderTarget();
      u.uGPx.value = 2 / (cam.projectionMatrix.elements[5] * Math.max(t ? t.height : r.getDrawingBufferSize(size).y, 1));
    };
    return mesh;
  }
}
