/** Lit phones and glow sticks in people's hands, and the soft shade under their feet. */
import * as THREE from 'three';
import { HELD } from './material';

const PA = 16;

export class HeldLights {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  private geo = new THREE.InstancedBufferGeometry();
  private buf: THREE.InstancedInterleavedBuffer;
  private data: Float32Array;
  private mat: THREE.ShaderMaterial;
  n = 0;

  constructor(readonly cap: number, solved: Record<string, THREE.IUniform>, glsl: string) {
    // A unit box; the shader sizes it.
    const box = new THREE.BoxGeometry(1, 1, 1), P = box.getAttribute('position'), N = box.getAttribute('normal'), n = P.count;
    // A quad after the box carries the soft halo around the light; its normal is zero.
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([...P.array, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute([...N.array, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    this.geo.setIndex([...box.getIndex()!.array, n, n + 1, n + 2, n, n + 2, n + 3]);
    this.data = new Float32Array(cap * PA);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, PA, 1).setUsage(THREE.DynamicDrawUsage);
    ['hPos', 'hWho', 'hAt', 'hAx'].forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    this.uniforms = { ...solved, hGain: { value: 1 }, hPx: { value: 0.002 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      // The body of the light covers what is behind it; the halo only adds.
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: glsl + /* glsl */ `
attribute vec4 hPos, hWho, hAt, hAx; uniform float hPx; varying vec3 vC; varying vec3 vH;
const vec3 C[${HELD.length}] = vec3[${HELD.length}](${HELD.map((c) => `vec3(${c.map((v) => v.toFixed(2)).join(',')})`).join(',')});
void main() {
  ivec2 b = pmSlot(hWho.x);
  vec4 q = pmS(b, 8); vec3 o = pmS(b, 9).xyz;
  float face = hWho.y + 3.14159265, co = cos(face), si = sin(face);
  mat3 R = mat3(co, 0.0, -si, 0.0, 1.0, 0.0, si, 0.0, co);
  vec3 at = hPos.xyz + R * ((pmRot(q, hAt.xyz) + o) * hPos.w);
  vec3 ax = normalize(R * pmRot(q, hAx.xyz));
  // Never thinner than a pixel or so, dimmed to match.
  float px = distance(at, cameraPosition) * hPx;
  bool stick = hWho.z > 0.5;
  vec3 size = stick ? vec3(0.022, 0.22, 0.022) : vec3(0.15, 0.075, 0.012);
  vec3 s = max(size, vec3(px * 1.3));
  float keep = clamp(sqrt(size.x * size.y / (s.x * s.y)), 0.5, 1.0);
  vec3 side = normalize(cross(ax, abs(ax.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  if (!stick) { ax = vec3(0.0, 1.0, 0.0); side = normalize(vec3(co, 0.0, -si)); } else { ax = normalize(mix(ax, vec3(0.0, 1.0, 0.0), 0.6)); side = normalize(cross(ax, vec3(1.0, 0.0, 0.1))); }
  vec3 fw = cross(side, ax);
  vec3 col = C[int(hWho.w + 0.5)] * hAt.w;
  if (dot(normal, normal) < 0.5) {
    vec3 mid = at + (stick ? ax * 0.08 : vec3(0.0));
    float facing = dot(normalize(cameraPosition - mid), fw);
    float on = stick ? 0.5 : mix(0.5, hAx.w, step(0.0, facing));
    vec4 mv = viewMatrix * vec4(mid, 1.0);
    float r = max(stick ? 0.14 : 0.1, px * 2.5);
    mv.xy += position.xy * r; mv.z += 0.12;
    vC = col * on * (stick ? 0.14 : 0.12); vH = vec3(position.xy, 1.0);
    gl_Position = projectionMatrix * mv;
    return;
  }
  // The screen faces its owner. Some phones film with the torch on, a small point on the back.
  bool torch = !stick && hAx.w > 0.5;
  if (torch) s = max(vec3(0.035), vec3(px * 1.5));
  vec3 p = at + (stick ? ax * 0.08 : vec3(0.0)) + side * position.x * s.x + ax * position.y * s.y + fw * position.z * s.z;
  float lit = stick || torch ? 1.0 : (normal.z < -0.5 ? 1.0 : 0.0);
  vC = mix(vec3(0.004), col * keep, lit); vH = vec3(0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
      fragmentShader: `uniform float hGain; varying vec3 vC; varying vec3 vH;
void main() {
  if (vH.z > 0.5) { float d = max(1.0 - length(vH.xy), 0.0); gl_FragColor = vec4(vC * d * d * d * hGain, 0.0); return; }
  gl_FragColor = vec4(vC * hGain, 1.0);
}`,
    });
    const m = (this.mesh = new THREE.Mesh(this.geo, this.mat));
    m.name = 'tracknight-held'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds';
  }

  /** `at` and `ax` are the grip and the forearm's direction in the body's rest space. */
  add(x: number, y: number, z: number, scale: number, slot: number, yaw: number, colour: number, at: THREE.Vector3, ax: THREE.Vector3, power: number, torch = 0) {
    if (this.n >= this.cap) return;
    const D = this.data, o = this.n++ * PA;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = scale;
    D[o + 4] = slot; D[o + 5] = yaw; D[o + 6] = colour > 0 ? 1 : 0; D[o + 7] = colour;
    D[o + 8] = at.x; D[o + 9] = at.y; D[o + 10] = at.z; D[o + 11] = power;
    D[o + 12] = ax.x; D[o + 13] = ax.y; D[o + 14] = ax.z; D[o + 15] = torch;
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * PA); this.buf.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

export class FootShade {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private buf: THREE.InstancedInterleavedBuffer;
  private data: Float32Array;
  private mat: THREE.ShaderMaterial;
  n = 0;
  constructor(readonly cap: number) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    this.geo.setIndex([0, 2, 1, 0, 3, 2]);
    this.data = new Float32Array(cap * 8);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, 8, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('fA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    this.geo.setAttribute('fB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
      vertexShader: `attribute vec4 fA, fB; varying vec3 vF;
void main() { vec2 d = fB.xy, s = vec2(-d.y, d.x);
  vec2 q = d * (position.x * fB.z + fB.z * 0.35) + s * position.z * 0.42;
  vF = vec3(position.xz, fA.w); gl_Position = projectionMatrix * viewMatrix * vec4(fA.x + q.x, fA.y + 0.03, fA.z + q.y, 1.0); }`,
      fragmentShader: 'varying vec3 vF; void main() { float d = clamp(1.0 - length(vF.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * (3.0 - 2.0 * d) * vF.z); }',
    });
    const m = (this.mesh = new THREE.Mesh(this.geo, this.mat));
    m.name = 'tracknight-shade'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -1; m.visible = false;
    m.userData.bake = { exclude: true }; m.userData.perfLayer = 'crowds';
  }
  /** Shade stretched `len` metres along (dx, dz), away from the lamp. */
  add(x: number, y: number, z: number, dx: number, dz: number, len: number, a: number) {
    if (this.n >= this.cap) return;
    const D = this.data, o = this.n++ * 8;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = a; D[o + 4] = dx; D[o + 5] = dz; D[o + 6] = len;
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * 8); this.buf.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
