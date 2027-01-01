/** Every shadow, ground marking, glow, streak and particle in one instanced draw. */
import * as THREE from 'three';
import { RIG_GLSL, type Rig } from './light';

export const FX = { shadow: 0, kart: 1, glow: 2, ring: 3, lane: 4, box: 5, hazard: 6, puff: 7, streak: 8, spark: 9, disc: 10, glass: 11, rotor: 12, flame: 13 } as const;
/** How a quad is laid out. */
const FLAT = 0, FACE = 1, AXIS = 2;

const VERT = /* glsl */ `
attribute vec4 fA; attribute vec4 fB; attribute vec4 fC; attribute vec4 fD;
varying vec2 vP; varying vec4 vC; varying vec4 vQ; varying vec3 vS;
void main() {
  vec2 c = position.xy;
  vP = c * 2.0; vC = fC; vQ = fD;
  int mode = int(fB.w + 0.5);
  vec3 w;
  if (mode == 0) {
    // Flat on the ground: fB.xy = yaw sin/cos, fB.z = half depth, fA.w = half width.
    vec2 o = vec2(c.x * 2.0 * fA.w, -c.y * 2.0 * fB.z);
    vP = vec2(c.x * 2.0, -c.y * 2.0);
    w = fA.xyz + vec3(o.x * fB.y + o.y * fB.x, 0.0, -o.x * fB.x + o.y * fB.y);
    vS = vec3(fA.w, fB.z, 0.0);
  } else if (mode == 1) {
    vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    w = fA.xyz + (r * c.x + u * c.y) * 2.0 * fA.w;
    vS = vec3(fA.w);
  } else {
    // Along an axis from fA to fA + fB, turned to the camera.
    vec3 ax = fB.xyz, mid = fA.xyz + ax * (c.y + 0.5);
    vec3 side = cross(ax, cameraPosition - mid);
    side = side / max(length(side), 1e-5);
    w = mid + side * c.x * 2.0 * fA.w;
    vP = vec2(c.x * 2.0, c.y + 0.5);
    vS = vec3(fA.w, length(ax), 0.0);
  }
  vS.z = distance(w, cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */ `
${RIG_GLSL}
varying vec2 vP; varying vec4 vC; varying vec4 vQ; varying vec3 vS;
float bump(float x) { return exp(-x * x); }
float ln(float d, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(d)); }
void main() {
  int k = int(vQ.x + 0.5); float r = length(vP), t = uRig.y, a = 0.0, cover = 0.0;
  vec3 c = vC.rgb * uRig.w;
  vec2 m = vP * vS.xy;
  if (k == 0) { gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.2, 1.0, r)) * vC.a * (1.0 - fogAt(vS.z))); return; }
  if (k == 1) {
    vec2 q = abs(m); float sp = vQ.y;
    float body = length(max(q - vec2(0.3, 0.55), 0.0));
    float tyre = length(max(abs(q - vec2(0.6, 0.625)) - vec2(0.11, 0.15), 0.0));
    float s = 0.8 * (1.0 - smoothstep(0.1, 0.75, body));
    float core = 0.6 * (1.0 - sp) * (1.0 - smoothstep(0.0, 0.3, length(max(q - vec2(0.36, 0.78), 0.0))));
    float ty = (1.0 - sp) * max(0.95 * (1.0 - smoothstep(0.02, 0.14, tyre)), 0.8 * (1.0 - smoothstep(0.0, 0.32, tyre)));
    gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - (1.0 - s) * (1.0 - core) * (1.0 - ty)) * vC.a * (1.0 - fogAt(vS.z))); return;
  }
  if (k == 2) { a = pow(max(0.0, 1.0 - r), 2.0); cover = vQ.y; }
  else if (k == 3) { a = bump((r - 0.78) / max(vQ.y, 0.04)) + (1.0 - smoothstep(0.0, 0.85, r)) * vQ.z; cover = 0.4; }
  else if (k == 4) {
    float along = abs(m.y - vQ.z) / max(vS.y + abs(vQ.z), 1.0);
    float on = 1.0 - smoothstep(vQ.y - 0.05, vQ.y + 0.05, along);
    vec2 qd = abs(m) - vS.xy + 0.7; float d = 0.7 - (length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0));
    float inset = max(d, 0.0);
    float chv = bump((fract((m.y + abs(m.x) * 0.6) * 0.5 + t * 0.5) - 0.5) / 0.07) * (1.0 - smoothstep(0.3, 1.0, abs(m.x)));
    a = (bump((d - 0.22) / 0.17) * 0.7 + exp(-inset * 1.8) * 0.3 + 0.1 + chv * 0.15 + vQ.w * 0.8 * exp(-inset * 1.2)) * smoothstep(0.0, 0.18, d) * on;
    cover = 0.6;
  } else if (k == 5) {
    vec2 q = abs(m), inner = vS.xy * 0.92;
    float corner = step(inner.x - vS.x * 0.45, q.x) * step(inner.y - vS.y * 0.45, q.y);
    float d = min(inner.x - q.x, inner.y - q.y);
    float hatch = step(0.5, fract((m.x + m.y) * 2.0 + t)) * ln(d - 0.12, 0.12);
    a = (ln(d, 0.12 + corner * 0.08) * (0.8 + corner * 0.6) + hatch * 0.5 + step(0.0, d) * (0.12 + vQ.y * 0.18)) * (0.7 + 0.3 * sin(t * (10.0 + vQ.y * 25.0)));
    cover = 0.8;
  } else if (k == 6) {
    float an = atan(vP.y, vP.x) + t * 0.4 + vQ.y * 6.28;
    a = bump((r - 0.72) / 0.11) * (0.55 + 0.45 * smoothstep(-0.6, 0.4, sin(an * 6.0))) * (1.0 - smoothstep(0.9, 1.0, r));
    cover = 0.6;
  } else if (k == 7) {
    // Lit smoke.
    float n = 0.85 + 0.15 * sin(vP.x * 5.0 + vQ.y * 9.0) * sin(vP.y * 4.0 + vQ.y * 5.0);
    a = (1.0 - smoothstep(0.1, 1.0, r * n)) * vC.a;
    vec3 lit = vC.rgb * ((uSky + uSun * (0.35 + 0.25 * vP.y)) * 0.3183 + 0.06 * uRig.w) + vC.rgb * vQ.z * uRig.w;
    lit = mix(lit, uFog, fogAt(vS.z));
    gl_FragColor = vec4(lit * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.0));
    return;
  } else if (k == 8) {
    float w = 1.0 - vP.y * 0.85;
    a = (1.0 - smoothstep(0.0, w, abs(vP.x))) * (1.0 - vP.y) * smoothstep(0.0, 0.08, vP.y);
    c = mix(c, vec3(uRig.w), (1.0 - smoothstep(0.0, w * 0.4, abs(vP.x))) * 0.5);
    cover = 0.45;
  } else if (k == 9) {
    a = (1.0 - abs(vP.x)) * sin(vP.y * 3.1416) * 1.6;
  } else if (k == 10) {
    a = (1.0 - smoothstep(0.85, 1.0, r)) * (0.25 + 0.75 * smoothstep(0.5, 0.95, r)); cover = 0.5;
  } else if (k == 11) {
    // Glass marble.
    if (r > 1.0) discard;
    float rim = smoothstep(0.55, 1.0, r);
    float hi = 1.0 - smoothstep(0.08, 0.2, length(vP - vec2(-0.35, 0.4)));
    float al = clamp((0.08 + 0.6 * rim) * vC.a, 0.0, 1.0);
    vec3 g = c * (0.5 + 0.8 * rim) * al + vec3(hi * 1.2 * uRig.w * vC.a);
    gl_FragColor = vec4(g, max(al, hi * vC.a));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  } else if (k == 12) {
    if (r > 1.0) discard;
    float ph = fract((atan(vP.y, vP.x) - t * 25.0 * vQ.y) * 3.0 / 6.2832);
    float al = (0.18 + 0.4 * exp(-ph * 3.2)) * smoothstep(0.15, 0.25, r) * vC.a;
    gl_FragColor = vec4(vec3(0.03) * al, al); return;
  } else if (k == 13) {
    float w = sin(min(vP.y * 1.3 + 0.25, 1.0) * 1.5708) * (1.0 - vP.y);
    float f = 0.8 + 0.2 * sin(t * 60.0 + vQ.y * 10.0 + vP.y * 8.0);
    a = (1.0 - smoothstep(0.0, max(w, 0.01), abs(vP.x))) * f;
    c = mix(c, vec3(1.0, 0.95, 0.85) * uRig.w, (1.0 - vP.y) * 0.6);
    cover = 0.3;
  }
  a *= vC.a * (1.0 - fogAt(vS.z));
  gl_FragColor = vec4(c * a, clamp(a, 0.0, 1.0) * cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const STRIDE = 16;
interface Part { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s0: number; s1: number; r: number; g: number; b: number; a: number; kind: number; grav: number; drag: number; glow: number; seed: number }

export class Fx {
  readonly mesh: THREE.Mesh;
  private data: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  private geo = new THREE.InstancedBufferGeometry();
  count = 0;
  private parts: Part[] = [];
  private live = 0;
  private seed = 12345;

  constructor(rig: Rig, readonly cap = 900, maxParts = 360) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new Float32Array(cap * STRIDE);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
    ['fA', 'fB', 'fC', 'fD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      name: 'phone-kart-fx', vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...rig },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'kart-fx';
    for (let i = 0; i < maxParts; i++) this.parts.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, r: 1, g: 1, b: 1, a: 1, kind: 0, grav: 0, drag: 0, glow: 0, seed: 0 });
  }

  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  jit(k = 1) { return (this.rnd() * 2 - 1) * k; }

  private put(x: number, y: number, z: number, w: number, bx: number, by: number, bz: number, mode: number, r: number, g: number, b: number, a: number, kind: number, p1: number, p2: number, p3: number) {
    if (this.count >= this.cap || a <= 0.004) return;
    const d = this.data, o = this.count++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = w;
    d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = mode;
    d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a;
    d[o + 12] = kind; d[o + 13] = p1; d[o + 14] = p2; d[o + 15] = p3;
  }
  /** Ground quad; `w` and `d` are full sizes. */
  flat(kind: number, x: number, y: number, z: number, w: number, d: number, c: THREE.Color, a: number, yaw = 0, p1 = 0, p2 = 0, p3 = 0) {
    this.put(x, y + 0.05, z, w / 2, Math.sin(yaw), Math.cos(yaw), d / 2, FLAT, c.r, c.g, c.b, a, kind, p1, p2, p3);
  }
  /** Camera-facing sprite of diameter `size`. */
  face(kind: number, x: number, y: number, z: number, size: number, c: THREE.Color, a: number, p1 = 0, p2 = 0) {
    this.put(x, y, z, size / 2, 0, 0, 0, FACE, c.r, c.g, c.b, a, kind, p1, p2, 0);
  }
  /** Ribbon from (x, y, z) along (ax, ay, az). */
  axis(kind: number, x: number, y: number, z: number, ax: number, ay: number, az: number, width: number, c: THREE.Color, a: number, p1 = 0) {
    this.put(x, y, z, width / 2, ax, ay, az, AXIS, c.r, c.g, c.b, a, kind, p1, 0, 0);
  }

  spawn(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c: THREE.Color, a: number, grav = 0, drag = 0, glow = 0) {
    if (this.live >= this.parts.length) return;
    const p = this.parts[this.live++];
    p.kind = kind; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.t = 0; p.life = life; p.s0 = s0; p.s1 = s1;
    p.r = c.r; p.g = c.g; p.b = c.b; p.a = a; p.grav = grav; p.drag = drag; p.glow = glow; p.seed = this.rnd();
  }
  /** A burst of sparks or chips. */
  burst(x: number, y: number, z: number, n: number, c: THREE.Color, speed: number, size = 0.12, life = 0.5, kind: number = FX.spark, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * 6.283, s = speed * (0.4 + 0.6 * this.rnd());
      this.spawn(kind, x, y, z, vx + Math.cos(a) * s, speed * (0.2 + 0.8 * this.rnd()), vz + Math.sin(a) * s, life * (0.6 + 0.6 * this.rnd()), size, size * 0.4, c, 1, 9, 1.5);
    }
  }
  puff(x: number, y: number, z: number, n: number, c: THREE.Color, size: number, speed: number, a = 0.4, life = 0.8, glow = 0) {
    for (let i = 0; i < n; i++) {
      const an = this.rnd() * 6.283, s = speed * (0.5 + 0.5 * this.rnd());
      this.spawn(FX.puff, x, y, z, Math.cos(an) * s, this.rnd() * speed * 0.5, Math.sin(an) * s, life * (0.7 + 0.5 * this.rnd()), size * 0.5, size * 1.4, c, a, -0.3, 2.5, glow);
    }
  }
  flash(x: number, y: number, z: number, c: THREE.Color, size: number, life = 0.2, a = 1) { this.spawn(FX.glow, x, y, z, 0, 0, 0, life, size * 0.6, size, c, a); }
  wave(x: number, y: number, z: number, c: THREE.Color, size: number, life = 0.5, a = 1) { this.spawn(FX.ring, x, y, z, 0, 0, 0, life, size * 0.2, size, c, a); }

  begin() { this.count = 0; }
  /** Advance particles and queue them. */
  step(dt: number) {
    for (let i = 0; i < this.live; i++) {
      const p = this.parts[i];
      p.t += dt;
      if (p.t >= p.life) { const l = this.parts[--this.live]; this.parts[this.live] = p; this.parts[i--] = l; continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const u = p.t / p.life, s = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u)), a = p.a * (1 - u * u);
      if (p.kind === FX.spark) this.put(p.x, p.y, p.z, s * 0.5, p.vx * 0.05, p.vy * 0.05 + 1e-3, p.vz * 0.05, AXIS, p.r, p.g, p.b, a, FX.spark, 0, 0, 0);
      else if (p.kind === FX.ring) this.put(p.x, p.y + 0.06, p.z, s / 2, 0, 1, s / 2, FLAT, p.r, p.g, p.b, a, FX.ring, 0.1, 0.15, 0);
      else if (p.kind === FX.puff) this.put(p.x, p.y, p.z, s / 2, 0, 0, 0, FACE, p.r, p.g, p.b, a * Math.min(1, u * 6), FX.puff, p.seed, p.glow, 0);
      else this.put(p.x, p.y, p.z, s / 2, 0, 0, 0, FACE, p.r, p.g, p.b, a, p.kind, 0.2, 0, 0);
    }
  }
  flush() {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.count * STRIDE); this.buf.needsUpdate = true;
  }
  get particles() { return this.live; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
