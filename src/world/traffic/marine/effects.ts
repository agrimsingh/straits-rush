/** Wakes, hull wash and distant light glows: two dynamic draws. */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { bindSharedUniforms, env, fogGlsl } from '../../../render/lighting/shared';
import { setUniforms, type MarineUniforms } from './material';

const SEG = 18;

function noiseTex(): THREE.DataTexture {
  const N = 128, d = new Uint8Array(N * N * 4), f = new Float32Array(N * N);
  let s = 99; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [C, a] of [[4, 0.4], [8, 0.3], [16, 0.2], [32, 0.1]]) {
    const g = Array.from({ length: C * C }, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * C, fy = (y / N) * C, i = Math.floor(fx), j = Math.floor(fy);
      let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (p: number, q: number) => g[(q % C) * C + (p % C)];
      f[y * N + x] += a * ((G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - v) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * v);
    }
  }
  for (let i = 0; i < N * N; i++) { d[i * 4] = f[i] * 255; d[i * 4 + 1] = f[(i * 1 + 4099) % (N * N)] * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Ribbons trailing behind boats: contact shade around the hull, a bow wave, a short churn and faint ripples. */
export class Wakes {
  mesh: THREE.Mesh; private pos: Float32Array; private att: Float32Array; private g: THREE.BufferGeometry; private mat: THREE.ShaderMaterial; private tex: THREE.Texture;
  count = 0; tris = 0;
  uniforms: Record<string, THREE.IUniform>;
  static readonly SEG = SEG;
  static readonly LEN = 42;
  constructor(readonly cap: number, u: MarineUniforms) {
    const V = cap * (SEG + 1) * 2, idx: number[] = [];
    for (let k = 0; k < cap; k++) for (let i = 0; i < SEG; i++) { const a = (k * (SEG + 1) + i) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    this.pos = new Float32Array(V * 3); this.att = new Float32Array(V * 4);
    this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.g.setAttribute('aW', new THREE.BufferAttribute(this.att, 4).setUsage(THREE.DynamicDrawUsage));
    this.g.setIndex(idx);
    this.tex = noiseTex();
    this.uniforms = bindSharedUniforms({ uNoise: { value: this.tex }, uTime: u.uTime, uFoam: { value: new THREE.Color(0.85, 0.87, 0.85) }, uStrength: { value: 1 }, uFoamOn: { value: 1 }, uWash: { value: 1 } });
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `attribute vec4 aW; varying vec4 vW; varying vec3 vP;
        void main(){ vW = aW; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `${fogGlsl()}
        uniform sampler2D uNoise; uniform float uTime; uniform float uStrength; uniform float uFoamOn; uniform float uWash; uniform vec3 uFoam;
        varying vec4 vW; varying vec3 vP;
        void main(){
          // vW: x metres across, y metres behind the bow, z along 0..1, w speed factor
          float ax = abs(vW.x), L = vW.y, twin = step(1.5, vW.w), k = vW.w - 2.0 * twin;
          vec2 w = vP.xz;
          float n1 = texture2D(uNoise, w * 0.13 + vec2(uTime * 0.01, 0.0)).r;
          float n2 = texture2D(uNoise, w * 0.5 - vec2(0.0, uTime * 0.03)).r;
          float n = n1 * 0.6 + n2 * 0.8 - 0.2;
          float n3 = texture2D(uNoise, vec2(vW.x * 0.9, L * 0.12 - uTime * 0.05) + w * 0.05).g;
          float n4 = texture2D(uNoise, vec2(vW.x * 0.6, L * 0.4 - uTime * 0.4) + w * 0.02).r;
          float n5 = texture2D(uNoise, w * 1.7 + vec2(uTime * 0.05)).g;
          // Contact shade hugging the hull.
          float hb = mix(mix(0.8, 1.9, smoothstep(0.5, 5.0, L)), mix(1.5, 2.0, smoothstep(0.5, 4.0, L)), twin);
          float shade = (1.0 - smoothstep(hb - 0.2, hb + 1.3, ax)) * smoothstep(0.0, 2.0, L) * (1.0 - smoothstep(14.0, 16.0, L)) * 0.4;
          float behind = L - 14.0, bk = max(behind, 0.0);
          // Churned patch close astern, breaking into streaks.
          float cw = 1.4 + bk * 0.06;
          // Twin hulls leave a longer trail behind each stern.
          float cx = mix(ax, abs(ax - 1.4) * 1.5, twin);
          float churn = smoothstep(-0.5, 0.3, behind) * exp(-bk / (2.0 + 3.5 * k + 8.0 * twin)) * (1.0 - smoothstep(cw * 0.4, cw * 1.15, cx + (n - 0.5) * 0.9));
          float lace = smoothstep(0.38, 0.68, n3 * 0.4 + n4 * 0.45 + n5 * 0.35 - 0.1);
          float wash = churn * (0.15 + 0.85 * lace) * smoothstep(0.1, 0.5, churn + (n4 - 0.5) * 0.8);
          // Bow wave peeling off each shoulder and running aft along the side.
          float bw = hb + 0.12 + max(L - 1.0, 0.0) * 0.07 * (1.0 - 0.6 * twin);
          float bq = (ax - bw + (n4 - 0.5) * 0.3) / (0.18 + L * 0.03 + 0.1 * twin);
          float bow = exp(-bq * bq) * smoothstep(0.2, 1.6, L) * exp(-max(L - 2.5, 0.0) / (3.5 + 8.0 * twin));
          float fore = (1.0 - twin) * (1.0 - smoothstep(0.6, 1.3, ax)) * exp(-(L - 0.9) * (L - 0.9) * 6.0) * 0.6;
          wash = max(wash, max(bow, fore) * (0.3 + 0.7 * lace));
          // Longer, fainter trail and diverging ripples, left to the water system when it draws them.
          float trail = smoothstep(0.0, 2.0, behind) * exp(-bk / 12.0) * (1.0 - smoothstep(cw * 0.6, cw * 1.3, ax)) * lace * 0.3;
          float arm = 1.8 + L * 0.28, d = ax - arm;
          float rip = sin(d * 4.0 - uTime * 2.0 + n1 * 6.0) * smoothstep(0.35, 0.65, n2) * exp(-d * d / (1.0 + L * 0.08)) * smoothstep(2.0, 8.0, L);
          float edge = (1.0 - smoothstep(0.6, 1.0, vW.z)) * (1.0 - smoothstep(0.75, 1.0, ax / (4.0 + vW.z * 10.0))) * smoothstep(0.0, 0.6, L);
          float light = max(rip, 0.0) * 0.06 * k * edge;
          float dark = max(-rip, 0.0) * 0.07 * k * edge;
          float foamK = uStrength * uFoamOn;
          float a = clamp(wash * k * uWash * (0.55 + 0.2 * twin) * edge + (trail * k * edge + light) * foamK, 0.0, 1.0);
          float o = clamp(shade + dark * foamK, 0.0, 1.0);
          vec3 c = srApplyFog(uFoam * 0.85, vP);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a + o * (1.0 - a));
        }`,
    });
    this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.name = 'marine-wakes'; this.mesh.renderOrder = 2;
    this.mesh.userData.reflection = false;
  }
  /**
   * While the water system draws hull wakes, drop the long trail. The short wash at the bow and stern stays,
   * because that system leaves little mark there. `uStrength` is left to its owner.
   */
  get handedOff() { return this.uniforms.uFoamOn.value === 0; }
  follow(ctx: WorldContext) { this.uniforms.uFoamOn.value = ctx.services.get('waterWakes') ? 0 : 1; return this.handedOff; }
  get full() { return this.count >= this.cap; }
  /** Metres behind the bow of station i. */
  static along(i: number) { const e = i / SEG; return Wakes.LEN * (e * 0.6 + e * e * 0.4); }
  /** A strength of 2 to 3 marks a twin-hulled ferry. */
  set(i: number, x: number, y: number, z: number, h: number, strength: number, wide = 1) {
    const v = (this.count * (SEG + 1) + i) * 2, t = i / SEG, w = 4 + t * 10, rx = Math.cos(h) * w * wide, rz = -Math.sin(h) * w * wide, along = Wakes.along(i);
    const P = this.pos, A = this.att;
    P[v * 3] = x - rx; P[v * 3 + 1] = y; P[v * 3 + 2] = z - rz; P[v * 3 + 3] = x + rx; P[v * 3 + 4] = y; P[v * 3 + 5] = z + rz;
    for (let k = 0; k < 2; k++) { const o = (v + k) * 4; A[o] = (k * 2 - 1) * w; A[o + 1] = along; A[o + 2] = t; A[o + 3] = strength; }
  }
  flush() {
    this.mesh.visible = this.count > 0;
    this.g.setDrawRange(0, this.count * SEG * 6);
    if (this.count) { this.g.attributes.position.needsUpdate = true; this.g.attributes.aW.needsUpdate = true; }
    this.tris = this.count * SEG * 2; this.count = 0;
  }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); this.mat.dispose(); this.tex.dispose(); }
}

/** Additive glows that keep distant lamps visible, and narrow reflection streaks on the water. */
export class Glows {
  mesh: THREE.Mesh; private g: THREE.InstancedBufferGeometry; private p: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private mat: THREE.ShaderMaterial; n = 0;
  constructor(readonly cap: number, u: MarineUniforms) {
    const base = new THREE.PlaneGeometry(2, 2);
    this.g = new THREE.InstancedBufferGeometry(); this.g.index = base.index; this.g.setAttribute('position', base.attributes.position);
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.c = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('aP', this.p); this.g.setAttribute('aC', this.c);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uRes: { value: 720 }, uGlow: u.uGlow, uTime: u.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: /* glsl */ `attribute vec4 aP; attribute vec4 aC; uniform float uRes; varying vec2 vQ; varying vec3 vC; varying float vK; varying float vS;
        void main(){
          vS = float(gl_InstanceID) * 2.4;
          vec4 mv = viewMatrix * vec4(aP.xyz, 1.0);
          float px = -mv.z / (projectionMatrix[1][1] * uRes * 0.5);
          vK = aC.w; vQ = position.xy; vC = aC.rgb;
          if (aC.w > 0.5) {
            vec3 toEye = cameraPosition - aP.xyz; float rise = toEye.y; toEye.y = 0.0; float dist = length(toEye); toEye /= max(dist, 1e-3);
            vC *= 1.0 - smoothstep(0.2, 0.5, rise / max(dist, 1.0));
            vec3 rt = vec3(-toEye.z, 0.0, toEye.x);
            bool hull = aC.w > 1.5;
            float len = min(aP.w * (hull ? 2.6 : 4.0) + dist * 0.12, dist * 0.5);
            vec3 wp = aP.xyz + rt * position.x * max(aP.w * 0.3, px * 1.6) + toEye * ((position.y * 0.5 + 0.5) * len + (hull ? 1.6 : 0.0));
            gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); return;
          }
          float s = max(aP.w, px * 2.5);
          vC *= clamp(aP.w / s * 1.3, 0.5, 1.0);
          mv.xyz += normalize(-mv.xyz) * min(aP.w, -mv.z * 0.5);
          mv.xy += position.xy * s;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `uniform float uGlow; uniform float uTime; varying vec2 vQ; varying vec3 vC; varying float vK; varying float vS;
        void main(){
          float a;
          if (vK > 0.5) {
            float y = vQ.y * 0.5 + 0.5;
            float fr = vK > 1.5 ? 1.8 : 1.0;
            float rip = 0.35 + 0.65 * smoothstep(0.2, 1.0, sin(y * 60.0 * fr + vS - uTime * 2.5 + sin(y * 21.0 + uTime * 0.7 + vQ.x * 1.5 * (fr - 1.0)) * 3.0) * 0.5 + 0.5);
            float e = max(0.0, 1.0 - abs(vQ.x + 0.3 * sin(y * 50.0 * fr + vS)));
            a = e * e * pow(1.0 - y, 1.5) * rip * smoothstep(0.0, 0.08, y);
          } else { float r = max(0.0, 1.0 - length(vQ)); a = r * r * r; }
          gl_FragColor = vec4(vC * a * uGlow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.name = 'marine-glows'; this.mesh.renderOrder = 3;
    this.mesh.userData.reflection = false;
  }
  push(x: number, y: number, z: number, size: number, r: number, g: number, b: number, streak = 0) {
    if (this.n >= this.cap) return;
    this.p.setXYZW(this.n, x, y, z, size); this.c.setXYZW(this.n++, r, g, b, streak);
  }
  flush(res: number) { this.mat.uniforms.uRes.value = res; this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) { this.p.needsUpdate = true; this.c.needsUpdate = true; } this.n = 0; }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); this.mat.dispose(); }
}

/** Foam brightness for the current light, and whether the render stack draws its own water. */
export interface LightLook { real: boolean; water: boolean }
export function lightLook(ctx: WorldContext): LightLook {
  const sys: { name: string }[] = ctx.services.get<{ pipeline?: { systems?: { name: string }[] } }>('render')?.pipeline?.systems ?? [];
  return { real: sys.some((s) => s.name === 'sky'), water: sys.some((s) => /water/.test(s.name)) };
}
export function updateLook(look: LightLook, u: MarineUniforms, w: Wakes, night: number, time: number) {
  setUniforms(u, night, time);
  const foam = w.uniforms.uFoam.value as THREE.Color;
  if (look.real) {
    const k = env.lightIntensity * 0.22;
    foam.setRGB(env.skyColor.r * 0.8 + env.lightColor.r * k, env.skyColor.g * 0.8 + env.lightColor.g * k, env.skyColor.b * 0.8 + env.lightColor.b * k);
    // Hold lamp brightness roughly steady on screen as exposure adapts.
    u.uGlow.value = Math.min(1.6, 4.2 / Math.max(1, env.baseExposure));
  } else { foam.setScalar(0.8 - 0.65 * night); u.uGlow.value = 1.1; }
}
