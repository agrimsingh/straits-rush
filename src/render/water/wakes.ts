import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DynamicDrawUsage, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  Mesh, OneFactor, OrthographicCamera, Scene, ShaderMaterial, Vector4, WebGLRenderTarget, DoubleSide,
} from 'three';
import type { Vector3Like, WebGLRenderer } from 'three';
import type { WakeEmitter } from '../lighting/shared';

interface TrailPoint { x: number; z: number; t: number; s: number; speed: number; power: number; w: number; nx: number; nz: number }
interface Emitter extends WakeEmitter { trail: TrailPoint[]; px: number; pz: number; speed: number; dist: number; head: TrailPoint | null; live: boolean; y: number; wet: boolean; fx: number; fz: number }
interface Pulse { x: number; z: number; y: number; t: number; strength: number; splash: boolean; seed: number }

/** A hull floating on the surface, for contact shading and wakes beyond the wake window. */
export interface Hull { x: number; y: number; z: number; fx: number; fz: number; halfL: number; halfW: number; speed: number; strength: number }

const MAX_VERTS = 16000;

const VERT = /* glsl */ `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD; attribute vec4 aE;
uniform vec4 uRect;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying vec4 vD; varying vec4 vE;
varying vec2 vP;
void main() {
  vA = aA; vB = aB; vC = aC; vD = aD; vE = aE; vP = position.xy;
  gl_Position = vec4((position.xy - uRect.xy) * uRect.z * 2.0 - 1.0, 0.0, 1.0);
}`;

// Output: rg = slope (dh/dx, dh/dz), b = foam, a = churn / turbulence.
const FRAG = /* glsl */ `
float sq(float v) { return v * v; }
uniform vec4 uRect;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying vec4 vD; varying vec4 vE;
varying vec2 vP;
void main() {
  float texel = uRect.w;
  if (vC.w > 0.5) {
    // Expanding ring train. vA.xy offset in metres, z age, w strength. vB = radius, width, life, splash.
    vec2 d = vA.xy;
    float r = length(d);
    vec2 dir = d / max(r, 1e-3);
    float R = vB.x, W = max(vB.y, texel * 3.0), a = vB.z, sp = vB.w;
    float x = (r - R + W * 0.4) / (W * 1.3);
    float env = exp(-x * x * 1.5) ;
    float lam = max(W * 0.75, texel * 5.0);
    float ph = (r - R) / lam * 6.2832 - vA.z * 2.0;
    float amp = vA.w * (1.0 - a * a) * (1.0 - a * 0.5) * smoothstep(0.0, 0.05, vA.z);
    float slope = cos(ph) * env * amp * 0.5;
    float foam = 0.0, churn = 0.0;
    if (sp > 0.5) {
      float ang = atan(d.y, d.x);
      float wob = 0.8 + 0.2 * sin(ang * 5.0 + vC.x) + 0.12 * sin(ang * 9.0 - vC.x * 2.0);
      float pr = vC.y * (0.55 + 0.45 * (1.0 - exp(-vA.z * 3.0))) * wob;
      float core = 1.0 - smoothstep(pr * 0.3, pr * 1.3, r);
      float ring = exp(-sq((r - R) / (W * 0.5)));
      foam = (core * (1.0 - smoothstep(0.1, 0.7, a)) + ring * 0.5 * (1.0 - smoothstep(0.0, 0.25, a))) * min(vA.w, 1.2) * 0.85;
      churn = (1.0 - smoothstep(pr * 0.5, pr * 2.2, r)) * (1.0 - smoothstep(0.2, 1.0, a)) * min(vA.w * 1.2, 1.0);
    }
    gl_FragColor = vec4(dir * slope, foam, churn);
    return;
  }
  // One wake segment, evaluated from world position so widening quads cannot skew it.
  // vA = start xz, end xz. vB = arc, age, half width, power at start. vC.xyz = arc, age, half width at end.
  // vD = lateral dirs at start and end. vE = power at end, speed, half hull, life.
  vec2 seg = vA.zw - vA.xy;
  float len = max(length(seg), 1e-3);
  vec2 F = seg / len;
  // Clip to the bisectors shared with the neighbouring segments.
  vec2 m0 = vec2(vD.y, -vD.x), m1 = vec2(vD.w, -vD.z);
  float d0 = dot(vP - vA.xy, m0), d1 = -dot(vP - vA.zw, m1);
  if (d0 < 0.0 || d1 <= 0.0) discard;
  float u = d0 / max(d0 + d1, 1e-5);
  vec2 N = normalize(mix(vD.xy, vD.zw, u));
  float lat = dot(vP - vA.xy, vec2(-F.y, F.x));
  float s = mix(vB.x, vC.x, u), age = mix(vB.y, vC.y, u), hw = mix(vB.z, vC.z, u), pw = mix(vB.w, vE.x, u);
  float sp = vE.y, hull = max(vE.z, 0.3), life = vE.w;
  float al = abs(lat);
  vec2 L = lat < 0.0 ? -N : N;
  vec2 Fw = vec2(N.y, -N.x);
  float k = clamp(age / life, 0.0, 1.0);
  float fade = pow(1.0 - k, 1.2) * pw * smoothstep(0.0, 0.25, age);
  float scale = 0.6 + hull * 0.8;
  float fast = smoothstep(7.0, 18.0, sp);

  // Divergent arms along the V.
  float arm = max(hw - hull * 0.9 - scale * 1.6, hull * 0.4);
  float aw = max(scale * (0.8 + age * 0.4), texel * 3.0);
  float xa = (al - arm) / aw;
  float armEnv = exp(-xa * xa * (xa > 0.0 ? 2.5 : 0.6));
  float lam = max(1.3 * scale + sp * 0.04 + age * 0.3, texel * 5.0);
  // Crests angled against the arm: the feathered echelon pattern of a Kelvin wake.
  float ph = (al * 0.8 + s * 0.6) / lam * 6.2832 + 1.2 * sin(s * 0.23 + sign(lat));
  float wobble = 0.7 + 0.3 * sin(s * 0.41 + sign(lat) * 2.0 + sin(s * 0.17) * 2.0);
  float dv = cos(ph) * armEnv * fade * wobble * mix(0.3, 0.42, fast) * smoothstep(0.0, hull * 2.0, al);
  vec2 slope = (L * 0.8 + Fw * 0.6) * dv;
  // Transverse waves inside the V.
  float inside = 1.0 - smoothstep(arm * 0.6, arm * 1.05, al);
  float lamT = max(min(0.64 * sp * sp, 3.0 + hull * 3.0), max(1.5, texel * 5.0));
  slope += Fw * cos((s + al * al / (arm * 4.0 + 2.0)) / lamT * 6.2832) * inside * fade * 0.2 * (1.0 - smoothstep(6.0, 14.0, sp) * 0.7);

  // Turbulent centre trail spreading behind the stern.
  float tw = max(hull * 0.6 + age * (0.18 + 0.03 * sp) * scale * 0.6 + 0.15, texel * 1.5);
  float trail = 1.0 - smoothstep(tw * 0.2, tw * 1.3, al);
  // Slow displacement hulls leave a short soft patch; planing hulls a longer one.
  float behind = age * sp;
  float reach = mix(hull * 2.0 * 3.4 * 0.9 + 1.0, 10.0 + sp * 0.6, fast);
  float persist = exp(-behind / reach * 1.6) * (1.0 - smoothstep(reach, reach * 2.0, behind));
  float fw = max(hull * mix(0.55, 0.6, fast) + behind * 0.035, texel * 1.5);
  float core = 1.0 - smoothstep(fw * 0.1, fw * 1.3, al);
  float foam = core * persist * pw * mix(0.8, 0.75, fast);
  float wash = exp(-sq((al - arm) / (scale * 0.35 + texel))) * exp(-behind / (reach * 0.6));
  foam += wash * pw * mix(0.12, 0.45, fast);
  foam *= 1.0 - smoothstep(0.7, 1.0, k);
  float churn = max(trail, inside * 0.3) * fade;
  float edge = 1.0 - smoothstep(hw + scale * 0.2, hw + scale * (0.6 + age * 0.4) + 0.5, al);
  gl_FragColor = vec4(slope, foam, churn) * edge;
}`;

const tangent = (speed: number, hull: number): number => {
  // Kelvin half angle 19.47 deg (tan 0.354), narrowing like a Mach cone at high Froude numbers.
  const fr = speed / Math.sqrt(9.81 * Math.max(hull * 3, 1.5));
  return 0.354 * Math.max(0.55, Math.min(1, 1 / Math.max(fr, 0.01)));
};

function halfWidth(p: TrailPoint, age: number): number {
  const hull = p.w / 2, scale = 0.6 + hull * 0.8;
  const spread = Math.min(tangent(p.speed, hull) * p.speed, 7) * age;
  return hull * 1.8 + scale * 1.6 + spread;
}

/** Re-rasterises live wakes and ripple rings into a camera-following xz texture each frame. */
export class WakeField {
  target: WebGLRenderTarget | null = null;
  /** origin xz, 1/span, texel size */
  readonly rect = new Vector4(0, 0, 1 / 128, 0.25);
  span = 128;
  maxWakes = 16;
  active = false;
  drawn = 0;
  private emitters: Emitter[] = [];
  private pulses: Pulse[] = [];
  private geo = new BufferGeometry();
  private mat: ShaderMaterial;
  private scene = new Scene();
  private cam = new OrthographicCamera();
  private time = 0;
  private seed = 1;
  private attrs: BufferAttribute[] = [];

  constructor() {
    const mk = (name: string, size: number) => {
      const a = new BufferAttribute(new Float32Array(MAX_VERTS * size), size);
      a.setUsage(DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      this.attrs.push(a);
    };
    mk('position', 3); mk('aA', 4); mk('aB', 4); mk('aC', 4); mk('aD', 4); mk('aE', 4);
    this.mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uRect: { value: this.rect } },
      depthTest: false, depthWrite: false, side: DoubleSide, blending: CustomBlending,
      blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
      blendEquationAlpha: AddEquation, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor,
    });
    const m = new Mesh(this.geo, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** Lets the shader prewarmer compile this pass before the first wake. */
  readonly prewarmPass = { scene: this.scene, camera: this.cam, target: () => this.target };

  configure(res: number, span: number, max: number): void {
    this.span = span; this.maxWakes = max;
    if (this.target?.width === res) return;
    this.target?.dispose();
    this.target = new WebGLRenderTarget(res, res, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.target.texture.name = 'water-wakes';
    this.active = false;
  }

  add(p: Vector3Like, width: number): WakeEmitter {
    const e: Emitter = {
      position: p, width, strength: 1, enabled: true, trail: [], px: p.x, pz: p.z, speed: 0, dist: 0, head: null, live: true, y: p.y, wet: false, fx: 0, fz: 0,
      release: () => { e.live = false; e.head = null; },
    };
    this.emitters.push(e);
    return e;
  }

  pulse(p: Vector3Like, strength: number, splash: boolean): void {
    if (strength <= 0) return;
    if (this.pulses.length >= 32) this.pulses.shift();
    this.pulses.push({ x: p.x, y: p.y, z: p.z, t: this.time, strength: Math.min(strength, 3), splash, seed: (this.seed = (this.seed * 16807) % 2147483647) % 100 });
  }

  private life(w: number): number { return Math.min(10, 4.5 + w * 1.8); }
  private pulseLife(p: Pulse): number { return p.splash ? 3.5 + p.strength * 1.5 : 2.2 + p.strength * 3; }

  /** `onWater(x,y,z)` reports whether an emitter touches a surface. */
  update(dt: number, onWater: (x: number, y: number, z: number) => boolean): void {
    this.time += dt;
    for (const e of this.emitters) {
      const life = this.life(e.width);
      while (e.trail.length && this.time - e.trail[0]!.t > life) e.trail.shift();
      if (!e.live) continue;
      const { x, y, z } = e.position;
      const dx = x - e.px, dz = z - e.pz, d = Math.hypot(dx, dz);
      e.y = y;
      if (dt <= 0) continue;
      e.px = x; e.pz = z;
      const wet = e.enabled && e.strength > 0 && onWater(x, y, z);
      e.wet = e.enabled && (wet || onWater(x, y, z));
      if (d > Math.max(20, dt * 120) ) { e.trail = []; e.head = null; e.speed = 0; continue; }
      if (!wet) { e.head = null; continue; }
      e.speed += (d / dt - e.speed) * (1 - Math.exp(-dt * 8));
      e.dist += d;
      const power = Math.min(1, Math.max(0, (e.speed - 0.4) / 2.5)) * e.strength;
      if (d < 1e-4) { if (e.head && this.time - e.head.t > 0.3) e.head = null; continue; }
      const nx = -dz / d, nz = dx / d;
      e.fx = dx / d; e.fz = dz / d;
      const last = e.trail[e.trail.length - 1];
      const pt: TrailPoint = { x, z, t: this.time, s: e.dist, speed: e.speed, power, w: e.width, nx, nz };
      if (last && Math.hypot(x - last.x, z - last.z) < Math.max(0.8, e.speed * 0.12)) {
        e.head = pt;
      } else {
        if (last) {
          const mx = last.nx * 0.5 + nx * 0.5, mz = last.nz * 0.5 + nz * 0.5, l = Math.hypot(mx, mz) || 1;
          last.nx = mx / l; last.nz = mz / l;
        }
        e.trail.push(pt);
        e.head = null;
      }
    }
    this.emitters = this.emitters.filter((e) => e.live || e.trail.length > 1);
    this.pulses = this.pulses.filter((p) => this.time - p.t < this.pulseLife(p));
  }

  /** Hulls guessed from live emitters, for those no traffic data describes. */
  hulls(out: Hull[]): void {
    for (const e of this.emitters) {
      if (!e.live || !e.wet || (e.fx === 0 && e.fz === 0)) continue;
      const halfW = e.width / 2;
      out.push({ x: e.position.x, y: e.position.y, z: e.position.z, fx: e.fx, fz: e.fz, halfL: halfW * (e.width < 2.2 ? 1.5 : 3.2), halfW, speed: e.speed, strength: e.strength });
    }
  }

  render(renderer: WebGLRenderer, cx: number, cz: number): void {
    const t = this.target;
    if (!t) return;
    this.drawn = 0;
    if (!this.emitters.some((e) => e.trail.length) && !this.pulses.length) { this.active = false; return; }
    const texel = this.span / t.width;
    const snap = texel * 8;
    const ox = Math.round((cx - this.span / 2) / snap) * snap, oz = Math.round((cz - this.span / 2) / snap) * snap;
    this.rect.set(ox, oz, 1 / this.span, texel);
    const near = (x: number, z: number, r: number) => x > ox - r && z > oz - r && x < ox + this.span + r && z < oz + this.span + r;

    const [P, A, B, C, D, E] = this.attrs.map((a) => a.array as Float32Array) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    let n = 0;
    const set = (a: Float32Array, x: number, y: number, z: number, w: number) => { const o = n * 4; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = w; };
    const at = (x: number, z: number) => { P[n * 3] = x; P[n * 3 + 1] = z; n++; };
    const QUAD = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];

    const cands = this.emitters
      .filter((e) => e.trail.length + (e.head ? 1 : 0) >= 2)
      .map((e) => { const h = e.trail[e.trail.length - 1]!; return { e, d: Math.hypot(h.x - cx, h.z - cz) }; })
      .filter((c) => c.d < this.span * 1.6)
      .sort((a, b) => a.d - b.d)
      .slice(0, this.maxWakes);

    for (const { e } of cands) {
      const life = this.life(e.width);
      const pts = e.head ? [...e.trail, e.head] : e.trail;
      this.drawn++;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!, b = pts[i]!;
        if (n + 6 >= MAX_VERTS || b.s - a.s >= 30 || b.t - a.t >= 1.5) continue;
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
        if (len < 1e-3) continue;
        const ageA = Math.max(0, this.time - a.t), ageB = Math.max(0, this.time - b.t);
        const wa = halfWidth(a, ageA), wb = halfWidth(b, ageB);
        const ext = Math.max(wa, wb) + (0.6 + a.w * 0.4) * (0.6 + ageA * 0.4) + 0.5;
        if (!near(a.x, a.z, ext) && !near(b.x, b.z, ext)) continue;
        const fx = dx / len, fz = dz / len;
        // Pad along the segment to cover the wedges left by the mitred ends.
        const skew = Math.max(Math.abs(a.nx * fx + a.nz * fz), Math.abs(b.nx * fx + b.nz * fz));
        const pad = Math.min(ext * skew * 1.5 + 0.05, ext);
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, hl = len / 2 + pad;
        for (let q = 0; q < 12; q += 2) {
          set(A, a.x, a.z, b.x, b.z); set(B, a.s, ageA, wa, a.power); set(C, b.s, ageB, wb, 0);
          set(D, a.nx, a.nz, b.nx, b.nz); set(E, b.power, (a.speed + b.speed) / 2, a.w / 2, life);
          const l = QUAD[q]! * ext, f = QUAD[q + 1]! * hl;
          at(mx - fz * l + fx * f, mz + fx * l + fz * f);
        }
      }
    }

    for (const p of this.pulses) {
      const age = this.time - p.t, life = this.pulseLife(p);
      const speed = p.splash ? 1.6 + p.strength * 0.8 : 0.9 + p.strength;
      const R = (p.splash ? 0.6 * p.strength : 0.1) + age * speed;
      const W = (p.splash ? 0.5 + p.strength * 0.4 : 0.35 + p.strength * 0.8) + age * 0.25;
      const core = p.splash ? 0.9 + p.strength * 1.2 : 0;
      const ext = Math.max(R + W * 2.5 + texel * 8, core * 3);
      if (!near(p.x, p.z, ext) || n + 6 >= MAX_VERTS) continue;
      const st = p.splash ? Math.max(0.5, Math.min(1.3, p.strength)) : Math.min(1.3, 0.45 + p.strength);
      for (let q = 0; q < 12; q += 2) {
        const sx = QUAD[q]! * ext, sz = QUAD[q + 1]! * ext;
        set(A, sx, sz, age, st); set(B, R, W, age / life, p.splash ? 1 : 0); set(C, p.seed, core, 0, 1);
        at(p.x + sx, p.z + sz);
      }
    }
    if (!n) { this.active = false; return; }
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    this.geo.setDrawRange(0, n);

    const prev = renderer.getRenderTarget();
    const col = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.setRenderTarget(t);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.autoClear = false;
    renderer.render(this.scene, this.cam);
    renderer.autoClear = auto;
    renderer.setClearColor(col, alpha);
    renderer.setRenderTarget(prev);
    this.active = true;
  }

  dispose(): void { this.target?.dispose(); this.geo.dispose(); this.mat.dispose(); this.emitters = []; this.pulses = []; }
}
