import * as THREE from 'three';

export const Shape = { Glow: 0, Streak: 1, Ring: 2, Glint: 3, Smoke: 4, Fleck: 5, Ground: 6, Pool: 7, Chevron: 8, Disc: 9, Diamond: 10 } as const;
export type Shape = (typeof Shape)[keyof typeof Shape];

/** Premultiplied output: rgb adds light, alpha occludes. Keeps hue readable in daylight. */
export function premultBlend<T extends THREE.Material>(m: T): T {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return m;
}

/** Lift glows past 1.0 only in HDR targets, where post-processing can bloom them. */
const gainFor = (r: THREE.WebGLRenderer) => (r.getRenderTarget() ? HDR_GAIN : 1);
const HDR_GAIN = 1.5;

const VERT = /* glsl */ `
attribute vec4 aPos;   // xyz, size
attribute vec4 aVel;   // xyz, stretch (or roll)
attribute vec4 aCol;   // rgb, alpha
attribute vec2 aMisc;  // shape, life 0..1
varying vec2 vUv;
varying vec4 vCol;
varying vec3 vMisc;
varying float vH;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = position.xy;
  vCol = aCol;
  vec4 mvPosition = modelViewMatrix * vec4(aPos.xyz, 1.0);
  float s = aPos.w;
  if (aMisc.x > 0.5 && aMisc.x < 1.5) {
    vec3 vv = mat3(viewMatrix) * aVel.xyz;
    vec2 d = vv.xy;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
    float len = aMisc.y < 0.0 ? l + s : s + l * aVel.w;
    mvPosition.xy += d * (aMisc.y < 0.0 ? position.x * 0.5 : position.x - 0.6) * len + vec2(-d.y, d.x) * position.y * s;
  } else if (aMisc.x > 5.5 && aMisc.x < 7.5) {
    mvPosition.xyz += mat3(viewMatrix) * vec3(position.x * s, 0.0, position.y * s);
  } else {
    float c = cos(aVel.w), n = sin(aVel.w);
    vH = 10.0;
    if (aMisc.x > 3.5 && aMisc.x < 4.5) {
      // Wide, low puffs. Pull toward the eye and fade near the base to hide ground clipping.
      mvPosition.xy += position.xy * s * vec2(1.25, 0.85);
      mvPosition.xyz -= normalize(mvPosition.xyz) * s * 0.5;
      vH = (position.y + 0.8) * 1.3;
    } else mvPosition.xy += mat2(c, n, -n, c) * position.xy * s;
  }
  if (aMisc.x < 3.5 || aMisc.x > 4.5) vH = 10.0;
  vCol.a *= smoothstep(0.4, 2.2, -mvPosition.z);
  vMisc = vec3(aMisc, aVel.w);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
varying vec3 vMisc;
varying float vH;
uniform float uGain;
#include <common>
#include <fog_pars_fragment>
void main() {
  float r = length(vUv);
  float shape = vMisc.x;
  vec3 c = vCol.rgb;
  float a;
  float occ = 0.55;
  if (shape > 7.5) {            // solid tier marks with a dark rim, readable on any surface
    float d;
    if (shape < 8.5) d = max(abs(vUv.y + 0.85 * abs(vUv.x) - 0.3) - 0.27, abs(vUv.x) - 0.72);
    else if (shape < 9.5) d = r - 0.55;
    else d = abs(vUv.x) * 1.1 + abs(vUv.y) * 0.85 - 0.62;
    float core = 1.0 - smoothstep(-0.05, 0.05, d);
    a = 1.0 - smoothstep(0.1, 0.22, d);
    c *= core;
    occ = 0.8;
  } else if (shape < 0.5 || shape > 6.5) { // glow
    a = max(0.0, 1.0 - r); a *= a;
    c = mix(c, vec3(1.4), a * 0.2);
    occ = 0.45;
  } else if (shape < 1.5 && vMisc.y < 0.0) { // line segment
    a = min(1.0, (1.0 - abs(vUv.y)) * 1.5);
  } else if (shape < 1.5) {     // streak
    a = max(0.0, 1.0 - abs(vUv.y)) * smoothstep(-1.0, 0.4, vUv.x) * (1.0 - smoothstep(0.6, 1.0, vUv.x));
    a = min(1.0, a * 1.8);
    c = mix(c, vec3(1.4), smoothstep(0.8, 1.0, a) * 0.15);
    occ = 0.6;
  } else if (shape < 2.5 || shape > 5.5) { // ring
    a = 1.0 - smoothstep(0.0, 0.16, abs(r - 0.8));
  } else if (shape < 3.5) {     // glint
    vec2 q = abs(vUv);
    a = max(max(0.0, 1.0 - r * 1.6), max(max(0.0, 1.0 - q.x * 7.0) * (1.0 - q.y), max(0.0, 1.0 - q.y * 7.0) * (1.0 - q.x)));
    a = min(1.0, a * 1.5);
    occ = 0.45;
  } else if (shape < 4.5) {     // smoke
    vec2 q = vUv * 2.6 + vMisc.z * 7.0;
    q += 0.6 * sin(q.yx * 1.7 + vMisc.z);
    float wisp = 0.5 + 0.5 * sin(q.x) * sin(q.y * 1.3);
    a = min(1.0, 1.3 * exp(-r * r * 2.6) * (1.0 - smoothstep(0.55, 1.0, r)) * (0.6 + 0.6 * wisp));
    c *= 0.88 + 0.12 * vUv.y;
    occ = 1.0;
  } else {                      // fleck
    a = 1.0 - smoothstep(0.5, 1.0, max(abs(vUv.x) * 0.8, abs(vUv.y) * 1.4));
    occ = 1.0;
  }
  a *= vCol.a * clamp(vH, 0.0, 1.0);
  if (a < 0.003) discard;
  #ifdef USE_FOG
    float ff = vFog(vFogDepth);
  #else
    float ff = 0.0;
  #endif
  a *= 1.0 - ff;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a * uGain, a * occ);
}`;

/** Minimal fog helper so premultiplied output fades correctly. */
export const FOG_HELPER = /* glsl */ `
float vFog(float d) {
  #ifdef FOG_EXP2
    return 1.0 - exp(-fogDensity * fogDensity * d * d);
  #elif defined(USE_FOG)
    return smoothstep(fogNear, fogFar, d);
  #else
    return 0.0;
  #endif
}`;

export interface Emit {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number; g: number; b: number; a: number;
  size: number; grow: number; life: number;
  drag: number; grav: number;
  shape: Shape; stretch: number;
  floor: number;
  /** Carried with the emitter: moves the particle but not its streak direction. */
  cx: number; cy: number; cz: number;
}

export const STRIDE = 22;

/** Fixed-capacity CPU-simulated, GPU-instanced particle pool. */
export class ParticlePool {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private mat: THREE.ShaderMaterial;
  private st: Float32Array;
  private bufs: THREE.InstancedBufferAttribute[] = [];
  count = 0;
  private e: Emit = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, a: 1, size: 0.1, grow: 1, life: 0.5, drag: 0, grav: 0, shape: Shape.Glow, stretch: 0, floor: -1e9, cx: 0, cy: 0, cz: 0 };

  constructor(readonly cap: number, order: number, toneMapped = true) {
    this.st = new Float32Array(cap * STRIDE);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, s] of [['aPos', 4], ['aVel', 4], ['aCol', 4], ['aMisc', 2]] as const) {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s).setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, b);
      this.bufs.push(b);
    }
    this.geo.instanceCount = 0;
    this.mat = premultBlend(new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>' + FOG_HELPER),
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uGain: { value: 1 } },
      fog: true,
      toneMapped,
      side: THREE.DoubleSide,
    }));
    this.mat.forceSinglePass = true;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    if (!toneMapped) this.mesh.onBeforeRender = (r) => { this.mat.uniforms.uGain.value = gainFor(r); };
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  /** Returns a scratch descriptor with defaults; fill it and call push(). */
  begin(x: number, y: number, z: number, c: THREE.Color, size: number, life: number, shape: Shape): Emit {
    const e = this.e;
    e.x = x; e.y = y; e.z = z;
    e.vx = e.vy = e.vz = 0;
    e.r = c.r; e.g = c.g; e.b = c.b; e.a = 1;
    e.size = size; e.grow = 0; e.life = life;
    e.drag = 0; e.grav = 0; e.shape = shape;
    e.stretch = shape === Shape.Streak ? 0.04 : 0;
    e.floor = -1e9;
    e.cx = e.cy = e.cz = 0;
    return e;
  }

  push(): void {
    if (this.count >= this.cap) return;
    const e = this.e, s = this.st, o = this.count++ * STRIDE;
    s[o] = e.x; s[o + 1] = e.y; s[o + 2] = e.z;
    s[o + 3] = e.vx; s[o + 4] = e.vy; s[o + 5] = e.vz;
    s[o + 6] = e.r; s[o + 7] = e.g; s[o + 8] = e.b; s[o + 9] = e.a;
    s[o + 10] = e.size; s[o + 11] = e.grow; s[o + 12] = 0; s[o + 13] = e.life;
    s[o + 14] = e.drag; s[o + 15] = e.grav; s[o + 16] = e.shape; s[o + 17] = e.stretch; s[o + 18] = e.floor;
    s[o + 19] = e.cx; s[o + 20] = e.cy; s[o + 21] = e.cz;
  }

  get free() { return this.cap - this.count; }

  update(dt: number) {
    const s = this.st;
    const P = this.bufs[0].array as Float32Array, V = this.bufs[1].array as Float32Array, C = this.bufs[2].array as Float32Array, M = this.bufs[3].array as Float32Array;
    let i = 0;
    while (i < this.count) {
      const o = i * STRIDE;
      s[o + 12] += dt;
      const u = s[o + 12] / s[o + 13];
      if (u >= 1) {
        const l = --this.count * STRIDE;
        if (l !== o) s.copyWithin(o, l, l + STRIDE);
        continue;
      }
      const dr = Math.exp(-s[o + 14] * dt);
      s[o + 3] *= dr; s[o + 4] = s[o + 4] * dr - s[o + 15] * dt; s[o + 5] *= dr;
      s[o] += (s[o + 3] + s[o + 19]) * dt; s[o + 1] += (s[o + 4] + s[o + 20]) * dt; s[o + 2] += (s[o + 5] + s[o + 21]) * dt;
      if (s[o + 1] < s[o + 18]) { s[o + 1] = s[o + 18]; s[o + 4] *= -0.4; }
      const q = i * 4;
      const shape = s[o + 16];
      const g = s[o + 11];
      let a = s[o + 9];
      P[q] = s[o]; P[q + 1] = s[o + 1]; P[q + 2] = s[o + 2];
      P[q + 3] = Math.max(0, s[o + 10] + s[o + 10] * g * (1 - (1 - u) * (1 - u)));
      V[q] = s[o + 3]; V[q + 1] = s[o + 4]; V[q + 2] = s[o + 5]; V[q + 3] = s[o + 17];
      if (shape === Shape.Streak) V[q + 3] *= 1 - u * 0.6;
      else if (shape === Shape.Smoke) V[q + 3] += u * 0.5;
      if (shape === Shape.Smoke) a *= Math.min(1, u * 5 + 0.35) * (1 - u);
      else if (shape === Shape.Glint) a *= Math.sin(u * Math.PI);
      else a *= 1 - u * u;
      C[q] = s[o + 6]; C[q + 1] = s[o + 7]; C[q + 2] = s[o + 8]; C[q + 3] = a;
      M[i * 2] = shape; M[i * 2 + 1] = u;
      i++;
    }
    this.upload();
  }

  /** Transient sprite for one frame only (call after update). */
  sprite(x: number, y: number, z: number, c: THREE.Color, a: number, size: number, shape: Shape = Shape.Glow, roll = 0) {
    const n = this.geo.instanceCount;
    if (n >= this.cap) return;
    const P = this.bufs[0].array as Float32Array, V = this.bufs[1].array as Float32Array, C = this.bufs[2].array as Float32Array, M = this.bufs[3].array as Float32Array;
    const q = n * 4;
    P[q] = x; P[q + 1] = y; P[q + 2] = z; P[q + 3] = size;
    V[q] = V[q + 1] = V[q + 2] = 0; V[q + 3] = roll;
    C[q] = c.r; C[q + 1] = c.g; C[q + 2] = c.b; C[q + 3] = a;
    M[n * 2] = shape; M[n * 2 + 1] = 0;
    this.geo.instanceCount = n + 1;
    this.flag(n + 1);
  }

  /** Transient segment for one frame only. */
  line(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Color, alpha: number, size: number) {
    const n = this.geo.instanceCount;
    if (n >= this.cap) return;
    this.sprite((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, c, alpha, size, Shape.Streak);
    this.bufs[1].setXYZW(n, b.x - a.x, b.y - a.y, b.z - a.z, 0);
    this.bufs[3].setXY(n, Shape.Streak, -1);
  }

  private flag(n: number) {
    for (const b of this.bufs) {
      if (n > 0) { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; }
    }
    this.mesh.visible = n > 0;
  }
  private upload() {
    this.geo.instanceCount = this.count;
    this.flag(this.count);
  }
  clear() { this.count = 0; this.upload(); }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

/**
 * Ring buffer of ribbon segments faded on the GPU by age.
 * Camera-facing (light trails) or flat on the ground (tyre marks).
 */
export class RibbonPool {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private attrs: THREE.BufferAttribute[];
  private head = 0;
  private dirtyFrom = 0;
  private dirty = 0;
  private uTime = { value: 0 };

  constructor(readonly cap: number, life: number, facing: boolean, order: number, wake = false) {
    const mk = (name: string, n: number, fill = 0) => {
      const a = new THREE.BufferAttribute(new Float32Array(cap * 4 * n).fill(fill), n).setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.attrs = [mk('position', 3), mk('aSide', 3), mk('aCol', 4), mk('aT', 2, -1000)];
    const idx = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) idx.set([0, 1, 2, 2, 1, 3].map((j) => i * 4 + j), i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = premultBlend(new THREE.ShaderMaterial({
      defines: facing ? { FACING: 1 } : wake ? { WAKE: 1 } : {},
      side: THREE.DoubleSide,
      fog: true,
      toneMapped: !facing,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uGain: { value: 1 }, uTime: this.uTime, uLife: { value: life } },
      vertexShader: /* glsl */ `
        attribute vec3 aSide; attribute vec4 aCol; attribute vec2 aT;
        uniform float uTime; uniform float uLife;
        varying vec4 vCol; varying float vSide; uniform float uGain;
        #include <common>
        #include <fog_pars_vertex>
        varying vec2 vW;
        void main() {
          vW = vec2(0.0);
          float u = (uTime - aT.x) / uLife;
          if (u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vSide = 0.0; return; }
          vCol = aCol; vSide = aT.y;
          #ifdef FACING
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vec3 t = mat3(viewMatrix) * aSide;
            vec3 c = cross(normalize(t), normalize(mvPosition.xyz));
            c /= max(length(c), 0.15);
            mvPosition.xyz += c * length(t) * aT.y * (1.0 - u * 0.8);
            vCol.a *= (1.0 - u) * (1.0 - u) * smoothstep(0.5, 3.0, -mvPosition.z);
          #elif defined(WAKE)
            // aSide.x > 2 marks a centred wash; otherwise the strip spreads toward +aSide.
            float m = length(aSide);
            vW = vec2(position.x + position.z * 0.7, position.z - position.x * 0.7);
            vec3 off = m > 50.0 ? aSide / 100.0 * aT.y * (1.0 + u * 1.5) : aSide * u + normalize(aSide) * aT.y * (0.25 + u * 1.3);
            vec4 mvPosition = modelViewMatrix * vec4(position + off, 1.0);
            vCol.a *= pow(1.0 - u, 1.4);
          #else
            vec4 mvPosition = modelViewMatrix * vec4(position + aSide * aT.y, 1.0);
            vCol.a *= 1.0 - smoothstep(0.5, 1.0, u);
          #endif
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vCol; varying float vSide; uniform float uGain; varying vec2 vW;
        #include <common>
        #include <fog_pars_fragment>
        ${FOG_HELPER}
        void main() {
          float x = abs(vSide);
          float ff = 0.0;
          #ifdef USE_FOG
            ff = vFog(vFogDepth);
          #endif
          #ifdef FACING
            float a = (1.0 - smoothstep(0.2, 1.0, x)) * vCol.a * (1.0 - ff);
            vec3 c = mix(vCol.rgb, vec3(1.5), (1.0 - smoothstep(0.0, 0.4, x)) * 0.15);
            gl_FragColor = vec4(c, 1.0); float occ = 0.65;
          #elif defined(WAKE)
            vec2 q = vW * 2.2;
            float n = sin(q.x + sin(q.y * 1.3) * 1.5) * sin(q.y * 0.9 + sin(q.x * 1.7)) + 0.5 * sin(q.x * 3.1 + q.y * 2.3);
            float a = (1.0 - smoothstep(0.0, 1.0, x + n * 0.25)) * clamp(0.65 + n * 0.6, 0.15, 1.0);
            a = min(1.0, a * vCol.a * 1.4) * (1.0 - ff);
            gl_FragColor = vec4(vCol.rgb, 1.0); float occ = 1.0;
          #else
            float a = (1.0 - smoothstep(0.55, 1.0, x)) * (0.85 + 0.15 * sin(vSide * 9.0)) * vCol.a * (1.0 - ff);
            gl_FragColor = vec4(vCol.rgb, 1.0); float occ = 1.0;
          #endif
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a * uGain, a * occ);
        }`,
    }));
    this.mat.forceSinglePass = true;
    if (!facing) {
      this.mat.polygonOffset = true;
      this.mat.polygonOffsetFactor = -1;
      this.mat.polygonOffsetUnits = -1;
    }
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (r) => { this.upload(); if (facing) this.mat.uniforms.uGain.value = gainFor(r); };
    this.mesh.renderOrder = order;
  }

  get time() { return this.uTime.value; }

  seg(a: THREE.Vector3, b: THREE.Vector3, ta: number, sa: THREE.Vector3, sb: THREE.Vector3, c: THREE.Color, aa: number, ab: number): void {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    if (this.dirty === 0) this.dirtyFrom = i;
    this.dirty = Math.min(this.cap, this.dirty + 1);
    const P = this.attrs[0].array as Float32Array, S = this.attrs[1].array as Float32Array, C = this.attrs[2].array as Float32Array, T = this.attrs[3].array as Float32Array;
    for (let j = 0; j < 4; j++) {
      const p = j < 2 ? a : b, s = j < 2 ? sa : sb, v = i * 4 + j;
      P[v * 3] = p.x; P[v * 3 + 1] = p.y; P[v * 3 + 2] = p.z;
      S[v * 3] = s.x; S[v * 3 + 1] = s.y; S[v * 3 + 2] = s.z;
      C[v * 4] = c.r; C[v * 4 + 1] = c.g; C[v * 4 + 2] = c.b; C[v * 4 + 3] = j < 2 ? aa : ab;
      T[v * 2] = j < 2 ? ta : this.uTime.value; T[v * 2 + 1] = j % 2 ? 1 : -1;
    }
  }

  advance(dt: number) { this.uTime.value += dt; }

  /** Runs just before drawing, so long advances without a render keep one bounded range. */
  private upload() {
    if (this.dirty === 0) return;
    const first = Math.min(this.dirty, this.cap - this.dirtyFrom), rest = this.dirty - first;
    for (const at of this.attrs) {
      const n = 4 * at.itemSize;
      at.clearUpdateRanges();
      at.addUpdateRange(this.dirtyFrom * n, first * n);
      if (rest > 0) at.addUpdateRange(0, rest * n);
      at.needsUpdate = true;
    }
    this.dirty = 0;
  }

  clear() {
    (this.attrs[3].array as Float32Array).fill(-1000);
    this.dirtyFrom = 0;
    this.dirty = this.cap;
    this.head = 0;
  }

  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
