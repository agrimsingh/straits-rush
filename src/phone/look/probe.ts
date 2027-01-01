import * as THREE from 'three';
import { likeCanvas } from './target';

const FACE_W = 256, FACE_H = 160;
/** Vertical extent of each face as tangents of elevation. */
export const PROBE_LO = -0.04, PROBE_HI = 1.1;

/** Samples the four-face panorama. Returns display-encoded colour and coverage. */
export const PROBE_GLSL = /* glsl */ `
uniform sampler2D uProbeA, uProbeB;
uniform vec4 uProbeP; // xy centre of A, zw centre of B
uniform vec4 uProbeQ; // x blend A->B, y weight, z radius, w unused
vec4 probeFace(sampler2D t, vec2 c, vec3 p, vec3 r) {
  // Parallax: meet a cylinder around the capture point.
  vec2 o = p.xz - c;
  float ol = length(o);
  float keep = 1.0 - smoothstep(uProbeQ.z * 0.8, uProbeQ.z * 1.8, ol);
  if (ol > uProbeQ.z * 0.7) o *= uProbeQ.z * 0.7 / ol;
  vec2 d = normalize(r.xz + 1e-5);
  float b = dot(o, d);
  float s = -b + sqrt(max(b * b - dot(o, o) + uProbeQ.z * uProbeQ.z, 0.0));
  vec2 h = o + d * s;
  float y = r.y / max(length(r.xz), 1e-3) * s / max(length(h), 1.0);
  vec2 a = abs(h);
  float face, u, m;
  if (a.x > a.y) { m = a.x; if (h.x > 0.0) { face = 0.0; u = h.y; } else { face = 2.0; u = -h.y; } }
  else { m = a.y; if (h.y > 0.0) { face = 1.0; u = -h.x; } else { face = 3.0; u = h.x; } }
  float ty = y * length(h) / m;
  vec2 uv = vec2(clamp(u / m * 0.5 + 0.5, 0.003, 0.997), (ty - (${PROBE_LO.toFixed(3)})) / ${(PROBE_HI - PROBE_LO).toFixed(3)});
  vec4 c4 = textureLod(t, vec2((face + uv.x) * 0.25, clamp(uv.y, 0.004, 0.996)), 0.0);
  return c4 * (step(uv.y, 1.0) * keep);
}
`;

type Hide = (o: THREE.Object3D) => boolean;

/**
 * A low panorama of the surroundings for water reflections. Faces are drawn one per frame
 * and the whole panorama is refreshed only after the viewer has moved on.
 */
export class WaterProbe {
  readonly uniforms = {
    uProbeA: { value: null as THREE.Texture | null }, uProbeB: { value: null as THREE.Texture | null },
    uProbeP: { value: new THREE.Vector4() }, uProbeQ: { value: new THREE.Vector4(0, 0, 300, 0) },
  };
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private cam = new THREE.PerspectiveCamera();
  private front = 0;
  private face = -1;
  private have = false;
  private fading = false;
  private at = new THREE.Vector3();
  private last = new THREE.Vector3();
  private wait = 0;
  private hidden: THREE.Object3D[] = [];
  private skip: THREE.Object3D[] = [];
  private clear = new THREE.Color();
  private look = new THREE.Vector3();
  /** Metres the viewer moves before a refresh. */
  spacing = 80;

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private hide: Hide, fallback: THREE.Texture) {
    const mk = () => {
      const t = likeCanvas(new THREE.WebGLRenderTarget(FACE_W * 4, FACE_H, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
      t.scissorTest = true;
      return t;
    };
    this.targets = [mk(), mk()];
    this.uniforms.uProbeA.value = this.uniforms.uProbeB.value = fallback;
    this.cam.matrixAutoUpdate = true;
  }

  configure(radius: number, near: number, spacing: number) {
    this.uniforms.uProbeQ.value.z = radius;
    this.spacing = spacing;
    this.cam.near = near; this.cam.far = 5000;
    this.cam.projectionMatrix.makePerspective(-near, near, PROBE_HI * near, PROBE_LO * near, near, 5000);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
  }

  onStart: (() => void) | null = null;

  /** Draw the first panorama at once. */
  prime(x: number, y: number, z: number) {
    this.start(x, y, z);
    while (this.face >= 0) this.drawFace();
  }

  update(dt: number, x: number, y: number, z: number) {
    const Q = this.uniforms.uProbeQ.value;
    if (this.fading) {
      Q.x = Math.min(1, Q.x + dt * 2);
      if (Q.x >= 1) this.swap();
      return;
    }
    if (this.face >= 0) { this.drawFace(); return; }
    this.wait -= dt;
    if (this.wait > 0) return;
    if (!this.have || Math.hypot(x - this.last.x, z - this.last.z) > this.spacing) this.start(x, y, z);
  }

  /** Fade the whole reflection in or out. */
  show(on: boolean, dt: number) {
    if (!this.have) return;
    const Q = this.uniforms.uProbeQ.value;
    Q.y = on ? Math.min(1, Q.y + dt * 1.5) : Math.max(0, Q.y - dt * 1.5);
  }

  invalidate() { this.wait = 0; this.last.set(1e9, 0, 1e9); }

  private start(x: number, y: number, z: number) {
    this.at.set(x, y, z);
    this.face = 0;
    this.skip.length = 0;
    this.onStart?.();
    const visit = (o: THREE.Object3D) => {
      for (const c of o.children) {
        if ((c as THREE.Light).isLight) continue;
        if (this.hide(c)) this.skip.push(c); else if (c.children.length) visit(c);
      }
    };
    visit(this.scene);
  }

  private drawFace() {
    const r = this.r, t = this.targets[this.have ? 1 - this.front : this.front], f = this.face;
    const dx = f === 0 ? 1 : f === 2 ? -1 : 0, dz = f === 1 ? 1 : f === 3 ? -1 : 0;
    this.cam.position.copy(this.at);
    this.cam.lookAt(this.look.set(this.at.x + dx, this.at.y, this.at.z + dz));
    this.cam.updateMatrixWorld();
    for (const o of this.skip) if (o.visible) { o.visible = false; this.hidden.push(o); }
    const prev = r.getRenderTarget(), alpha = r.getClearAlpha(), auto = r.autoClear, bg = this.scene.background, mu = this.scene.matrixWorldAutoUpdate;
    r.getClearColor(this.clear);
    t.viewport.set(f * FACE_W, 0, FACE_W, FACE_H); t.scissor.set(f * FACE_W, 0, FACE_W, FACE_H);
    try {
      this.scene.background = null;
      this.scene.matrixWorldAutoUpdate = false;
      r.setRenderTarget(t);
      r.setClearColor(0x000000, 0);
      r.autoClear = true;
      r.render(this.scene, this.cam);
    } finally {
      r.setRenderTarget(prev); r.setClearColor(this.clear, alpha); r.autoClear = auto;
      this.scene.background = bg; this.scene.matrixWorldAutoUpdate = mu;
      for (const o of this.hidden) o.visible = true;
      this.hidden.length = 0;
    }
    if (++this.face < 4) return;
    this.face = -1; this.skip.length = 0; this.wait = 0.4;
    this.last.copy(this.at);
    const U = this.uniforms;
    if (!this.have) {
      this.have = true;
      U.uProbeA.value = U.uProbeB.value = t.texture;
      U.uProbeP.value.set(this.at.x, this.at.z, this.at.x, this.at.z);
      U.uProbeQ.value.x = 0; U.uProbeQ.value.y = 1;
    } else {
      U.uProbeB.value = t.texture;
      U.uProbeP.value.z = this.at.x; U.uProbeP.value.w = this.at.z;
      U.uProbeQ.value.x = 0; this.fading = true;
    }
  }

  private swap() {
    const U = this.uniforms;
    this.front = 1 - this.front; this.fading = false;
    U.uProbeA.value = this.targets[this.front].texture;
    U.uProbeP.value.x = U.uProbeP.value.z; U.uProbeP.value.y = U.uProbeP.value.w;
    U.uProbeQ.value.x = 0;
  }

  dispose() { this.targets[0].dispose(); this.targets[1].dispose(); this.skip.length = 0; }
}
