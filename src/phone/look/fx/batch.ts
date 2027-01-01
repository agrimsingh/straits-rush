import * as THREE from 'three';

/** Sprite shapes drawn by the batch shader. */
export const GLOW = 0, SPARK = 1, PUFF = 2, RING = 3, FLAME = 4, FLAT = 5, FLAT_RING = 6, STREAK = 7, SHARD = 8, SCREEN = 9, BURST = 10, FOAM = 11, SPRAY = 12;

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iAxis;  // xyz axis (half length in world units), w half width
attribute vec4 iColor; // rgb, a coverage (0 additive .. 1 opaque)
attribute vec3 iShape; // x shape, y seed, z opacity
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vShape;
void main() {
  vUv = position.xy;
  vColor = iColor;
  vShape = iShape;
  float shape = iShape.x;
  if (shape > 8.5 && shape < 9.5) {
    // Screen-space streak: iPos.xy centre and iAxis.xy half axis in clip space, iAxis.z aspect.
    vec2 ax2 = vec2(iAxis.x * iAxis.z, iAxis.y);
    vec2 sd = normalize(vec2(-ax2.y, ax2.x)) * iAxis.w;
    vec2 o = ax2 * position.y + sd * position.x;
    gl_Position = vec4(iPos.xy + vec2(o.x / iAxis.z, o.y), 0.0, 1.0);
    return;
  }
  vec3 c = (viewMatrix * vec4(iPos, 1.0)).xyz;
  vec3 ax = mat3(viewMatrix) * iAxis.xyz;
  vec3 off;
  if ((shape > 4.5 && shape < 6.5) || (shape > 10.5 && shape < 11.5)) {
    vec3 side = normalize(cross(ax, mat3(viewMatrix) * vec3(0.0, 1.0, 0.0)) + 1e-5) * iAxis.w;
    off = ax * position.y + side * position.x;
  } else {
    float len = length(ax);
    if (len < 1e-4) off = vec3(position.xy * iAxis.w, 0.0);
    else {
      vec2 d = ax.xy;
      float l2 = length(d);
      vec2 dir = l2 > 1e-4 ? d / l2 : vec2(0.0, 1.0);
      // Foreshortened streaks keep a minimum length so they never vanish end-on.
      float ext = max(l2, iAxis.w);
      if (shape > 3.5 && shape < 4.5) {
        // Seen end-on a jet becomes a round plume around the nozzle.
        float side = smoothstep(0.25, 0.7, l2 / len);
        vShape.x = 4.0 + 0.4 * (1.0 - side);
        ext = mix(iAxis.w * 1.5, max(l2, iAxis.w), side);
        off = vec3(dir * (position.y * ext + ext * 0.85 * side) + vec2(-dir.y, dir.x) * position.x * iAxis.w * mix(1.5, 1.0, side), 0.0);
      } else off = vec3(dir * position.y * ext + vec2(-dir.y, dir.x) * position.x * iAxis.w, 0.0);
    }
  }
  // Sprites fade out before they fill the lens.
  vShape.z *= smoothstep(0.6, 2.5, -c.z);
  gl_Position = projectionMatrix * vec4(c + off, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uMask;
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vShape;
void main() {
  float s = vShape.x, r = length(vUv), a;
  vec3 col = vColor.rgb;
  if (s < 0.5 || (s > 4.5 && s < 5.5)) {
    a = max(1.0 - r, 0.0); a *= a;
  } else if (s < 1.5) {
    a = min(1.0, max(1.0 - abs(vUv.x), 0.0) * 2.2) * (1.0 - vUv.y * vUv.y);
    col = mix(col, vec3(1.0), a * a * 0.25);
  } else if (s < 2.5) {
    vec2 q = vUv * 0.22 + vShape.y * 7.31;
    float n = texture2D(uNoise, q).b * 0.7 + texture2D(uNoise, q * 1.7).a * 0.3;
    a = (1.0 - smoothstep(0.1, 0.95, r + (n - 0.5) * 0.9)) * (0.55 + 0.6 * n);
    col *= 0.85 + 0.2 * vUv.y;
  } else if (s < 3.5 || (s > 5.5 && s < 6.5)) {
    a = max(1.0 - abs(r - 0.82) * 9.0, 0.0); a *= a;
  } else if (s < 4.5) {
    float t = vUv.y * 0.5 + 0.5;
    float n = texture2D(uNoise, vec2(vUv.x * 0.12 + vShape.y, t * 0.3 - uTime * 2.4)).a;
    float w = (0.55 + 0.45 * sin(min(t * 3.0, 1.0) * 1.5708)) * pow(1.0 - t, 0.8) * (0.7 + 0.6 * n);
    float x = abs(vUv.x + (n - 0.5) * 0.3 * t) / max(w, 1e-3);
    a = (1.0 - smoothstep(0.25, 1.0, x)) * smoothstep(0.0, 0.1, t) * (1.0 - t * 0.5);
    float core = (1.0 - smoothstep(0.0, 0.65, x)) * (1.0 - smoothstep(0.05, 0.55, t));
    float round_ = (s - 4.0) / 0.4;
    if (round_ > 0.01) {
      float rr = r + (n - 0.5) * 0.5;
      float pa = 1.0 - smoothstep(0.2, 0.95, rr);
      a = mix(a, pa, round_);
      core = mix(core, 1.0 - smoothstep(0.0, 0.5, rr), round_);
    }
    col = mix(col, vec3(1.6), core * 0.7);
  } else if (s < 7.5 || (s > 8.5 && s < 9.5)) {
    a = max(1.0 - abs(vUv.x), 0.0) * max(1.0 - abs(vUv.y), 0.0);
  } else if (s < 8.5) {
    float an = vShape.y * 40.0 + uTime * 9.0;
    vec2 q = mat2(cos(an), sin(an), -sin(an), cos(an)) * vUv;
    a = step(abs(q.x) * 1.6 + abs(q.y), 0.95);
  } else if (s < 10.5) {
    // Uneven rays of an impact flash.
    float an = atan(vUv.y, vUv.x) * 0.15915 + vShape.y;
    float ray = texture2D(uNoise, vec2(an * 2.0, 0.37)).a;
    float ray2 = texture2D(uNoise, vec2(an * 5.0, 0.71)).a;
    float len = 0.3 + 0.7 * smoothstep(0.45, 0.8, ray * 0.5 + ray2 * 0.6);
    a = max(1.0 - r / len, 0.0);
    a = a * a * 1.1 + max(1.0 - r * 2.5, 0.0) * 0.7;
    col = mix(col, vec3(1.0), max(1.0 - r * 2.5, 0.0) * 0.7);
  } else if (s < 11.5) {
    vec2 q = vUv * 0.3 + vShape.y * 5.17;
    float n = texture2D(uNoise, q).a * 0.6 + texture2D(uNoise, q * 0.5).b * 0.4;
    a = (1.0 - smoothstep(0.2, 1.0, r)) * smoothstep(0.35, 0.65, n);
  } else {
    vec2 q = vUv * vec2(0.35, 0.2) + vShape.y * 3.71;
    float n = texture2D(uNoise, q).a * 0.6 + texture2D(uNoise, q * 0.6).b * 0.4;
    a = (1.0 - smoothstep(0.1, 1.0, r)) * smoothstep(0.25, 0.75, n + 0.3 * (1.0 - r));
  }
  a = clamp(a, 0.0, 1.0) * vShape.z;
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  #include <colorspace_fragment>
  // While the glow pass runs, alpha marks glowing sprites for it.
  float cover = uMask > 0.5 ? a * 0.6 * (1.0 - smoothstep(0.5, 0.9, vColor.a)) : a * vColor.a;
  gl_FragColor = vec4(gl_FragColor.rgb * a * max(1.0, max(col.r, max(col.g, col.b))), cover);
}`;

const STRIDE = 14;

/** One draw of camera-facing or ground-aligned sprites with premultiplied blending. */
export class SpriteBatch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  private range = { start: 0, count: 0 };
  count = 0;

  constructor(readonly max: number, noise: THREE.Texture, time: { value: number }) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new Float32Array(max * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(this.buf, 3, 0));
    g.setAttribute('iAxis', new THREE.InterleavedBufferAttribute(this.buf, 4, 3));
    g.setAttribute('iColor', new THREE.InterleavedBufferAttribute(this.buf, 4, 7));
    g.setAttribute('iShape', new THREE.InterleavedBufferAttribute(this.buf, 3, 11));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      name: 'phone-fx', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uNoise: { value: noise }, uTime: time, uMask: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'phone-fx';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Hand glowing sprites to the glow pass through canvas alpha. */
  setMask(on: boolean) {
    const m = this.mesh.material;
    if ((m.uniforms.uMask.value > 0.5) === on) return;
    m.uniforms.uMask.value = on ? 1 : 0;
    m.blendSrcAlpha = on ? THREE.ZeroFactor : THREE.OneFactor;
  }

  push(x: number, y: number, z: number, ax: number, ay: number, az: number, w: number, r: number, g: number, b: number, cover: number, shape: number, alpha = 1, seed = 0) {
    if (this.count >= this.max) return;
    const d = this.data, i = this.count++ * STRIDE;
    d[i] = x; d[i + 1] = y; d[i + 2] = z;
    d[i + 3] = ax; d[i + 4] = ay; d[i + 5] = az; d[i + 6] = w;
    d[i + 7] = r; d[i + 8] = g; d[i + 9] = b; d[i + 10] = cover;
    d[i + 11] = shape; d[i + 12] = seed; d[i + 13] = alpha;
  }

  flush() {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) {
      this.range.count = this.count * STRIDE;
      this.buf.updateRanges[0] = this.range;
      this.buf.needsUpdate = true;
    }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
