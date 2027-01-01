import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec4 iShadow; // x contact strength, y cast strength, zw cast offset in quad units
varying vec2 vUv;
varying vec4 vShadow;
void main() {
  vUv = position.xz;
  vShadow = iShadow;
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uShade;
varying vec2 vUv;
varying vec4 vShadow;
void main() {
  vec2 p = vUv;
  float body = 1.0 - smoothstep(0.0, 0.75, length(max(abs(p) - vec2(0.35, 0.6), 0.0)));
  vec2 q = abs(abs(p) - vec2(0.6, 0.62));
  float tyre = 1.0 - smoothstep(0.02, 0.3, length(max(q - vec2(0.1, 0.14), 0.0)));
  float contact = max(body * 0.85, tyre) * vShadow.x;
  // Soft silhouette thrown away from the sun.
  vec2 o = vShadow.zw;
  float t = clamp(dot(p, o) / max(dot(o, o), 1e-4), 0.0, 1.0);
  vec2 c = p - o * t;
  vec2 hs = vec2(0.62, 0.85) * (1.0 - 0.45 * t);
  float sd = length(c / hs);
  float cast_ = (1.0 - smoothstep(0.75, 1.05 + 0.3 * t, sd)) * vShadow.y * (1.0 - 0.3 * t);
  float a = max(contact, cast_);
  vec3 m = mix(vec3(1.0), uShade, a);
  gl_FragColor = vec4(m, 1.0);
}`;

/** Soft shadows under every kart in one multiply-blended draw. */
export class KartShadows {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private attr: THREE.InstancedBufferAttribute;
  n = 0;

  constructor(readonly max: number) {
    const g = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iShadow', this.attr);
    const m = new THREE.ShaderMaterial({
      name: 'phone-shadow', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uShade: { value: new THREE.Vector3(0.3, 0.32, 0.38) } },
      transparent: true, depthWrite: false, toneMapped: false, fog: false,
      // Multiplies colour and leaves the canvas alpha alone.
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.InstancedMesh(g, m, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'phone-shadows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
  }

  setShade(r: number, g: number, b: number) { (this.mesh.material.uniforms.uShade.value as THREE.Vector3).set(r, g, b); }

  add(m: THREE.Matrix4, contact: number, cast: number, ox: number, oz: number) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, m);
    this.attr.setXYZW(this.n, contact, cast, ox, oz);
    this.n++;
  }

  flush() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.attr.needsUpdate = true; }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
