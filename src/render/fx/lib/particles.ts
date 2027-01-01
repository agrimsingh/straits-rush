/**
 * Pooled instanced particles. Simulation runs on the CPU over preallocated arrays;
 * each batch is one draw call.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { fxColor } from './light';
import { Shape, type ShapeId } from './shaders';

export interface ParticleInit {
  /** World position. */
  x: number; y: number; z: number;
  /** Velocity in m/s relative to the carrier. */
  vx?: number; vy?: number; vz?: number;
  /** Carrier velocity (usually part of the emitter's velocity). Drag ignores it. */
  cx?: number; cy?: number; cz?: number;
  /** Carrier decay rate 1/s. 0 keeps it. */
  carryDecay?: number;
  /** Live frame slot from fx.frame(). Overrides cx..cz; positions stay world space. */
  frame?: number;
  /** Share of the carrier velocity used for stretching. */
  carryStretch?: number;
  shape?: ShapeId;
  /** Batch. Defaults by shape: Smoke, Wisp, Flake, Spray are lit. */
  lit?: boolean;
  /** Seconds. */
  life?: number;
  /** Seconds already lived. x,y,z is the birth point; the particle is advanced by this much. */
  age?: number;
  /** Diameter in metres at birth and death. */
  size?: number; size1?: number;
  /** Linear albedo when lit, base colour when emissive. */
  color?: THREE.ColorRepresentation;
  /** Colour at death. */
  color1?: THREE.ColorRepresentation;
  /** Emissive multiplier at birth and death. */
  intensity?: number; intensity1?: number;
  alpha?: number;
  /** Fraction of life spent fading in / the point where fade-out starts. */
  fadeIn?: number; fadeOut?: number;
  /** 1/s. */
  drag?: number;
  /** Downward acceleration m/s². Negative rises. */
  gravity?: number;
  /** 0..1 share of scene wind that drag relaxes toward. */
  wind?: number;
  /** Turbulence acceleration. */
  turb?: number;
  /** Floor height. Particles bounce off it; lit sprites soften against it. */
  floor?: number;
  /** Restitution 0..1. Below 0 the particle dies on contact. */
  bounce?: number;
  /** Shutter seconds for velocity stretching (0 = round). Lit Smoke and Wisp stretch about their centre. */
  stretch?: number;
  /** Maximum stretch length in metres. */
  maxStretch?: number;
  /** Axis vector (mode AXIS): the sprite runs from pos to pos+axis. */
  ax?: number; ay?: number; az?: number;
  /** Plane normal (mode FLAT). */
  nx?: number; ny?: number; nz?: number;
  rot?: number; spin?: number;
  /** Width multiplier along the sprite's local X. */
  aspect?: number;
  /** Emissive: 0 additive .. 1 opaque-like coverage (reduced at night). */
  cover?: number;
  /** Emissive: white-hot core. Lit textured shapes: erosion over life. */
  core?: number;
  /** Shape-specific parameter; see Shape. */
  param?: number;
  seed?: number;
  /** Extra emissive light on lit particles (smoke lit by sparks), fading with age. On a Jet: sheath colour. */
  glow?: THREE.ColorRepresentation; glowI?: number;
  /** Fraction of radius pulled toward the camera (default 0.6, 0.3 if oriented). Negative: no pull, and fade out between 7.5 m and 3 m from the camera. */
  push?: number;
  /** Metres from the camera where the particle starts to fade; it is gone at half that. Overrides `push`. */
  nearFade?: number;
}

interface Def { life: number; size: number; grow: number; i0: number; i1: number; a: number; fin: number; fout: number; drag: number; g: number; stretch: number; cover: number; core: number; lit: boolean }
const D = (o: Partial<Def>): Def => ({ life: 0.5, size: 0.5, grow: 1, i0: 2, i1: 1, a: 1, fin: 0.05, fout: 0.4, drag: 0, g: 0, stretch: 0, cover: 0.15, core: 0.5, lit: false, ...o });
const DEFS: Def[] = [
  D({ fin: 0.05, fout: 0.2, cover: 0.05, core: 0.3, grow: 1.3 }),                 // glow
  D({ life: 0.45, size: 0.04, grow: 0.6, i0: 6, i1: 1.5, fin: 0, fout: 0.6, drag: 1.5, g: 9.8, stretch: 0.035, cover: 0.4, core: 0.8 }),
  D({ life: 0.4, size: 0.03, i0: 1, i1: 1, a: 0.5, fin: 0.25, fout: 0.5, stretch: 0.06, cover: 0.1, core: 0.3 }),
  D({ life: 0.35, size: 0.4, grow: 5, i0: 3, i1: 0.5, fin: 0, fout: 0.1 }),        // ring
  D({ life: 1.4, size: 0.5, grow: 3, a: 0.35, fin: 0.15, fout: 0.3, drag: 2.5, g: -0.4, core: 0.6, lit: true }),
  D({ life: 1.0, size: 0.5, grow: 2.5, a: 0.3, fin: 0.2, fout: 0.3, drag: 2, g: -0.3, core: 0.6, lit: true }),
  D({ life: 0.3, size: 0.4, i0: 3, i1: 2, cover: 0.2, core: 0.7 }),                // jet
  D({ life: 0.12, size: 0.4, i0: 5, i1: 2, fin: 0, fout: 0.5, cover: 0.3, core: 0.8 }),
  D({ life: 1.0, size: 0.05, a: 1, fin: 0, fout: 0.7, drag: 0.8, g: 9.8, core: 0.3, lit: true }),
  D({ life: 0.15, size: 1, grow: 1.2, i0: 5, i1: 1, fin: 0, fout: 0.1, cover: 0.2, core: 0.8 }),
  D({ life: 0.8, size: 0.5, grow: 1.6, a: 0.7, fin: 0.05, fout: 0.5, drag: 1.2, g: 9.8, core: 0.5, lit: true }),
  D({ life: 0.35, size: 0.4, grow: 1.8, i0: 3, i1: 0.8, fin: 0.05, fout: 0.4, drag: 3, g: -1, cover: 0.25, core: 0.7 }),
  D({ life: 0.6, size: 0.5, grow: 1.8, a: 0.8, fin: 0.08, fout: 0.4, drag: 1.5, g: 7, core: 0.8, lit: true }),
  D({ life: 0.9, size: 0.07, a: 1, fin: 0, fout: 0.7, drag: 2.2, g: 6, lit: true }),
  D({ life: 1.2, size: 0.6, grow: 5, a: 0.7, fin: 0.1, fout: 0.2, lit: true }),
  D({ life: 0.3, size: 0.4, i0: 3, i1: 2, fin: 0, cover: 0.15, core: 0.6 }),
  D({ life: 0.4, size: 0.03, grow: 0.6, i0: 6, i1: 1.5, fin: 0, fout: 0.55, drag: 1.5, g: 9.8, stretch: 0.04, cover: 0.5, core: 0.8 }),
  D({ life: 2.5, size: 2, a: 0.8, fin: 0.1, fout: 0.6, core: 0.5, lit: true }),    // frost
  D({ life: 1.6, size: 0.14, a: 1, fin: 0, fout: 0.75, drag: 3, g: 4, lit: true }), // paper
  D({ life: 0.3, size: 0.25, i0: 5, i1: 2, fin: 0.3, fout: 0.4, cover: 0.1, core: 0.9 }), // glint
  D({ life: 0.6, size: 0.5, grow: 2, a: 0.8, fin: 0.08, fout: 0.5, drag: 1, g: 9, lit: true }),
  D({ life: 0.6, size: 0.5, grow: 1.6, a: 0.9, fin: 0.05, fout: 0.6, drag: 0.6, g: 9.8, lit: true }),
  D({ life: 1.2, size: 0.5, grow: 3, a: 0.35, fin: 0.1, fout: 0.3, drag: 2.5, g: -0.4, core: 0.6, lit: true }),
  D({ life: 0.6, size: 0.5, grow: 1.5, a: 1, fin: 0, fout: 0.75, drag: 0.8, g: 9.8, lit: true }),
  D({ life: 0.7, size: 0.5, grow: 1.5, a: 1, fin: 0, fout: 0.75, drag: 1.8, g: 6, lit: true }),
  D({ life: 0.8, size: 0.5, grow: 2.5, a: 0.2, fin: 0.15, fout: 0.25, drag: 2.2, g: 0, lit: true }),
  D({ life: 1.2, size: 0.5, grow: 3, a: 0.35, fin: 0.1, fout: 0.3, drag: 2.5, g: -0.4, core: 0.6, lit: true }),
  D({ life: 0.5, size: 1, a: 1, i0: 1, i1: 1 }),
  D({ life: 0.4, size: 1, grow: 6, a: 1, i0: 1, i1: 1, fin: 0, fout: 0.2 }),
  D({ life: 0.5, size: 1, grow: 6, a: 1, i0: 2, i1: 1, fin: 0.05, fout: 0.3, cover: 0.3 }),
  D({ life: 2, size: 4, a: 0.9, fin: 0.05, fout: 0.5, core: 0.6, lit: true }),
];
export const shapeIsLit = (s: number, lit?: boolean) => lit ?? DEFS[s]?.lit ?? false;

const GPU = 24;
// CPU layout
const N = 49;
const NO_FLOOR = -1e5;
/** CPU-only marker in the push field for `nearFade`. */
const NEAR = -100;

/** Live carrier frames. */
export const MAX_FRAMES = 64;
export class Frames {
  readonly d = new Float32Array(MAX_FRAMES * 3);
  private used = new Uint8Array(MAX_FRAMES);
  alloc() { for (let i = 0; i < MAX_FRAMES; i++) if (!this.used[i]) { this.used[i] = 1; this.d.fill(0, i * 3, i * 3 + 3); return i; } return -1; }
  set(i: number, v: Vec3) { if (i < 0) return; this.d[i * 3] = v.x; this.d[i * 3 + 1] = v.y; this.d[i * 3 + 2] = v.z; }
  free(i: number) { if (i >= 0) { this.used[i] = 0; this.d.fill(0, i * 3, i * 3 + 3); } }
}

// field offsets
const X = 0, VX = 3, CX = 6, CDEC = 9, FRAME = 10, CSTR = 11, AGE = 12, LIFE = 13, S0 = 14, S1 = 15;
const R0 = 16, R1 = 19, A = 22, FIN = 23, FOUT = 24, DRAG = 25, G = 26, WIND = 27, TURB = 28, FLOOR = 29, BOUNCE = 30;
const STR = 31, MAXS = 32, CODE = 33, AX = 34, ROT = 37, SPIN = 38, ASP = 39, COVER = 40, CORE = 41, PARAM = 42, SEED = 43, GR = 44, PUSH = 47, FRESH = 48;

export class ParticleBatch {
  readonly mesh: THREE.Mesh;
  readonly cap: number;
  /** Live simulated particles. */
  count = 0;
  private cpu: Float32Array;
  private gpu: Float32Array;
  /** One-frame sprites written this frame. */
  private imm: Float32Array;
  private immN = 0;
  private buf: THREE.InstancedInterleavedBuffer;
  private geo: THREE.InstancedBufferGeometry;
  private order: Uint32Array;
  private depth: Float32Array;
  private rr = 0;
  /** Rich tier: sparks fork on impact and their streaks follow the camera's motion. */
  rich = false;
  readonly camVel = { x: 0, y: 0, z: 0 };

  constructor(readonly lit: boolean, cap: number, mat: THREE.Material, private frames: Frames, private rand: () => number) {
    this.cap = cap;
    this.cpu = new Float32Array(cap * N);
    this.gpu = new Float32Array(cap * GPU);
    this.imm = new Float32Array(Math.min(cap, 1024) * GPU);
    this.order = new Uint32Array(cap); this.depth = new Float32Array(cap);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(this.gpu, GPU, 1).setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iVec', 'iCol', 'iMisc', 'iLook', 'iGlow'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = lit ? 'fx-lit' : 'fx-glow';
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.noMerge = true; this.mesh.userData.reflection = false;
  }
  get drawn() { return this.geo.instanceCount; }

  private fill(c: Float32Array, o: number, p: ParticleInit) {
    const sh = p.shape ?? Shape.Glow, d = DEFS[sh] ?? DEFS[0];
    const lit = this.lit;
    c[o + X] = p.x; c[o + 1] = p.y; c[o + 2] = p.z;
    c[o + VX] = p.vx ?? 0; c[o + 4] = p.vy ?? 0; c[o + 5] = p.vz ?? 0;
    c[o + CX] = p.cx ?? 0; c[o + 7] = p.cy ?? 0; c[o + 8] = p.cz ?? 0;
    c[o + CDEC] = p.carryDecay ?? 0; c[o + FRAME] = p.frame ?? -1; c[o + CSTR] = p.carryStretch ?? (lit && (sh === Shape.Smoke || sh === Shape.Wisp || sh >= Shape.Curtain) ? 1 : 0.3);
    if (sh === Shape.Volume && p.carryStretch === undefined) c[o + CSTR] = 0.15;
    c[o + AGE] = 0; c[o + LIFE] = Math.max(1e-3, p.life ?? d.life);
    const s0 = p.size ?? d.size;
    c[o + S0] = s0; c[o + S1] = p.size1 ?? s0 * d.grow;
    const c0 = fxColor(p.color ?? WHITE), c1 = p.color1 !== undefined ? fxColor(p.color1) : c0;
    let i0 = 1, i1 = 1;
    if (!lit) {
      // Presets keep their brightness ratio when only one intensity is given.
      i0 = p.intensity ?? d.i0; i1 = p.intensity1 ?? (p.intensity !== undefined ? i0 * (d.i1 / d.i0) : d.i1);
    }
    c[o + R0] = c0.r * i0; c[o + 17] = c0.g * i0; c[o + 18] = c0.b * i0;
    c[o + R1] = c1.r * i1; c[o + 20] = c1.g * i1; c[o + 21] = c1.b * i1;
    c[o + A] = p.alpha ?? d.a; c[o + FIN] = p.fadeIn ?? d.fin; c[o + FOUT] = p.fadeOut ?? d.fout;
    c[o + DRAG] = p.drag ?? d.drag; c[o + G] = p.gravity ?? d.g; c[o + WIND] = p.wind ?? (lit && sh !== Shape.Flake ? 0.5 : 0);
    c[o + TURB] = p.turb ?? 0;
    c[o + FLOOR] = p.floor ?? NO_FLOOR; c[o + BOUNCE] = p.bounce ?? (sh === Shape.Spark || sh === Shape.Ember || sh === Shape.Flake ? 0.4 : sh === Shape.Blade ? 0.15 : 0);
    c[o + STR] = p.stretch ?? d.stretch; c[o + MAXS] = p.maxStretch ?? 3;
    let mode = c[o + STR] > 0 ? 1 : 0;
    if (p.ny !== undefined || p.nx !== undefined || p.nz !== undefined) { mode = 3; c[o + AX] = p.nx ?? 0; c[o + 35] = p.ny ?? (p.nx === undefined && p.nz === undefined ? 1 : 0); c[o + 36] = p.nz ?? 0; }
    else if (p.ax !== undefined || p.ay !== undefined || p.az !== undefined) { mode = 2; c[o + AX] = p.ax ?? 0; c[o + 35] = p.ay ?? 0; c[o + 36] = p.az ?? 0; }
    else { c[o + AX] = c[o + 35] = c[o + 36] = 0; }
    c[o + CODE] = sh * 4 + mode;
    const tex = sh >= Shape.Billow || sh === Shape.Sheet || sh === Shape.Ripple || sh === Shape.Smoke || sh === Shape.Wisp || sh === Shape.Flake || sh === Shape.Paper || sh === Shape.Spray || sh === Shape.Fire;
    c[o + ROT] = p.rot ?? (tex ? this.rand() * 6.283 : 0);
    c[o + SPIN] = p.spin ?? (sh === Shape.Flake || sh === Shape.Blade ? (this.rand() - 0.5) * 16 : sh === Shape.Paper ? (this.rand() - 0.5) * 7 : sh === Shape.Sheet || sh === Shape.Ripple ? 0 : tex ? (this.rand() - 0.5) * 1.2 : 0);
    c[o + ASP] = p.aspect ?? (sh === Shape.Blade ? 0.4 : 1);
    c[o + COVER] = p.cover ?? d.cover; c[o + CORE] = p.core ?? (!lit && (sh === Shape.Smoke || sh === Shape.Wisp) ? 0.4 : d.core);
    c[o + PARAM] = p.param ?? 0; c[o + SEED] = p.seed ?? this.rand();
    if (p.glow !== undefined) { const g = fxColor(p.glow), k = p.glowI ?? 1; c[o + GR] = g.r * k; c[o + 45] = g.g * k; c[o + 46] = g.b * k; }
    else c[o + GR] = c[o + 45] = c[o + 46] = 0;
    c[o + PUSH] = p.nearFade ? NEAR - p.nearFade : p.push ?? (mode === 0 ? 0.6 : 0.3);
  }

  spawn(p: ParticleInit): boolean {
    if (p.age !== undefined && p.age >= (p.life ?? DEFS[p.shape ?? 0]?.life ?? 0.5)) return false;
    let i = this.count;
    if (i >= this.cap) { i = this.rr = (this.rr + 7) % this.cap; } else this.count++;
    const o = i * N;
    this.fill(this.cpu, o, p);
    this.cpu[o + FRESH] = 1;
    if (p.age && p.age > 0) {
      if (!this.integrate(o, p.age, 0, 0, 0)) this.kill(i);
    }
    return true;
  }

  /** Draw a sprite for this frame only. `t` (0..1) is passed to the shader as normalised age. */
  draw(p: ParticleInit, t = 0): boolean {
    if ((this.immN + 1) * GPU > this.imm.length) return false;
    this.fill(TMP, 0, p);
    const f = TMP[FRAME];
    if (f >= 0) TMP.set(this.frames.d.subarray(f * 3, f * 3 + 3), 6);
    this.write(TMP, 0, this.imm, this.immN++ * GPU, t, TMP[S0], TMP[A], 0);
    return true;
  }

  private kill(i: number) {
    const last = --this.count;
    if (i !== last) this.cpu.copyWithin(i * N, last * N, last * N + N);
  }

  private integrate(o: number, dt: number, wx: number, wz: number, time: number): boolean {
    const c = this.cpu;
    const age = (c[o + AGE] += dt);
    if (age >= c[o + LIFE]) return false;
    let vx = c[o + 3], vy = c[o + 4] - c[o + G] * dt, vz = c[o + 5];
    const dr = c[o + DRAG];
    if (dr > 0) {
      const k = Math.exp(-dr * dt), w = c[o + WIND];
      vx = wx * w + (vx - wx * w) * k; vy *= k; vz = wz * w + (vz - wz * w) * k;
    }
    const tb = c[o + TURB];
    if (tb > 0) {
      const s = c[o + SEED] * 40 + time * 5;
      vx += Math.sin(s * 1.3 + c[o + 1] * 2.1) * tb * dt; vy += Math.sin(s * 1.7 + c[o] * 1.9) * tb * 0.6 * dt; vz += Math.cos(s * 1.1 + c[o + 2] * 2.3) * tb * dt;
    }
    const f = c[o + FRAME];
    if (f >= 0) {
      const F = this.frames.d;
      c[o + 6] = F[f * 3]; c[o + 7] = F[f * 3 + 1]; c[o + 8] = F[f * 3 + 2];
    } else if (c[o + CDEC] > 0) {
      const k = Math.exp(-c[o + CDEC] * dt);
      c[o + 6] *= k; c[o + 7] *= k; c[o + 8] *= k;
    }
    const cy = c[o + 7];
    c[o] += (vx + c[o + 6]) * dt; c[o + 1] += (vy + cy) * dt; c[o + 2] += (vz + c[o + 8]) * dt;
    const fl = c[o + FLOOR];
    if (fl > NO_FLOOR && c[o + 1] < fl) {
      const b = c[o + BOUNCE];
      if (b < 0) return false;
      c[o + 1] = fl + 0.005;
      if (vy < 0) {
        const metal = (c[o + CODE] >> 2) === Shape.Ember && c[o + PARAM] > 1.5;
        if (this.rich && (c[o + CODE] >> 2) === Shape.Ember && vy < -2.5 && c[o + COVER] > 0.3 && this.rand() < 0.3) this.fork(o, -vy);
        if (metal && vy < -1) {
          // Rough flecks kick off in a new direction.
          const turn = (this.rand() - 0.5) * 1.4, cs = Math.cos(turn), sn = Math.sin(turn), nx = vx * cs - vz * sn;
          vz = vx * sn + vz * cs; vx = nx;
          vy = -vy * b * (0.6 + this.rand() * 0.8); vx *= 0.75; vz *= 0.75;
        } else { vy = -vy * b; vx *= 0.8; vz *= 0.8; }
      }
      if (cy < 0 && f < 0) c[o + 7] = 0;
    }
    c[o + 3] = vx; c[o + 4] = vy; c[o + 5] = vz;
    c[o + ROT] += c[o + SPIN] * dt;
    return true;
  }

  /** Split two short-lived sparks off one that struck the ground. */
  private fork(o: number, hit: number) {
    const c = this.cpu;
    c[o + COVER] = Math.min(c[o + COVER], 0.3);
    for (let k = 0; k < 2 && this.count < this.cap; k++) {
      const n = this.count++ * N, a = this.rand() * 6.283, v = hit * (0.3 + this.rand() * 0.4);
      c.copyWithin(n, o, o + N);
      c[n + 3] = c[o + 3] * 0.5 + Math.cos(a) * v; c[n + 4] = v * (0.4 + this.rand() * 0.6); c[n + 5] = c[o + 5] * 0.5 + Math.sin(a) * v;
      c[n + LIFE] = c[o + AGE] + 0.12 + this.rand() * 0.18; c[n + S1] *= 0.7; c[n + SEED] = this.rand(); c[n + FRESH] = 0;
    }
  }

  step(dt: number, wx: number, wz: number, time: number) {
    if (dt < 0) return;
    for (let i = 0; i < this.count; ) {
      const o = i * N;
      if (this.cpu[o + FRESH]) { if (dt > 0) this.cpu[o + FRESH] = 0; if (this.cpu[o + FRAME] >= 0) this.integrate(o, 0, 0, 0, time); i++; }
      else if (this.integrate(o, dt, wx, wz, time)) i++; else this.kill(i);
    }
  }

  private write(c: Float32Array, o: number, g: Float32Array, q: number, t: number, size: number, a: number, mixT: number) {
    g[q] = c[o]; g[q + 1] = c[o + 1]; g[q + 2] = c[o + 2]; g[q + 3] = size;
    const code = c[o + CODE];
    if ((code & 3) === 1) {
      const k = c[o + CSTR], s = c[o + STR] * (this.lit && isVapour(code) ? 1 - t * 0.6 : 1);
      let sx = (c[o + 3] + c[o + 6] * k) * s, sy = (c[o + 4] + c[o + 7] * k) * s, sz = (c[o + 5] + c[o + 8] * k) * s;
      if (this.rich && (code >> 2) === Shape.Ember) {
        // Part of the streak is the motion relative to the camera.
        const m = c[o + PARAM] > 1.5 ? c[o + CSTR] : 0.12, v = this.camVel;
        sx = (c[o + 3] + (c[o + 6] - v.x) * m) * s; sy = (c[o + 4] + (c[o + 7] - v.y) * m) * s; sz = (c[o + 5] + (c[o + 8] - v.z) * m) * s;
      }
      const l = Math.sqrt(sx * sx + sy * sy + sz * sz), m = c[o + MAXS];
      if (l > m) { const r = m / l; sx *= r; sy *= r; sz *= r; }
      g[q + 4] = sx; g[q + 5] = sy; g[q + 6] = sz;
    } else { g[q + 4] = c[o + AX]; g[q + 5] = c[o + AX + 1]; g[q + 6] = c[o + AX + 2]; }
    g[q + 7] = code;
    g[q + 8] = c[o + 16] + (c[o + 19] - c[o + 16]) * mixT;
    g[q + 9] = c[o + 17] + (c[o + 20] - c[o + 17]) * mixT;
    g[q + 10] = c[o + 18] + (c[o + 21] - c[o + 18]) * mixT;
    g[q + 11] = a;
    g[q + 12] = c[o + ROT]; g[q + 13] = c[o + SEED]; g[q + 14] = t; g[q + 15] = c[o + ASP];
    const flat = (code & 3) === 3;
    g[q + 16] = c[o + COVER]; g[q + 17] = c[o + CORE];
    g[q + 18] = !flat && (this.lit || SHAPE_SOFT(code)) ? c[o + FLOOR] : -1e4;
    g[q + 19] = c[o + PARAM];
    const gf = (code >> 2) === Shape.Plume ? 1 - mixT * 0.5 : (1 - mixT) * (1 - mixT);
    g[q + 20] = c[o + GR] * gf; g[q + 21] = c[o + GR + 1] * gf; g[q + 22] = c[o + GR + 2] * gf; g[q + 23] = c[o + PUSH] <= NEAR ? 0.5 : c[o + PUSH];
  }

  private kept = 0;
  /** `hold` keeps the immediate sprites of the last flushed frame (paused frame). */
  flush(cam: Vec3, hold = false) {
    const c = this.cpu;
    let n = this.kept = hold ? this.kept : this.immN;
    if (!hold) this.gpu.set(this.imm.subarray(0, n * GPU));
    this.immN = 0;
    const cnt = Math.min(this.count, this.cap - n);
    let ord: Uint32Array | null = null;
    if (this.lit && cnt > 1) {
      ord = this.sort(cnt, cam);
    }
    for (let j = 0; j < cnt; j++) {
      const o = (ord ? ord[j] : j) * N;
      const t = c[o + AGE] / c[o + LIFE];
      let e = 1 - (1 - t) * (1 - t);
      // Vapour keeps growing steadily to the end of its life.
      if (this.lit && isVapour(c[o + CODE])) e = e * 0.4 + t * 0.6;
      const fin = c[o + FIN], fout = c[o + FOUT];
      let a = c[o + A];
      if (t < fin) a *= t / fin;
      if (t > fout) a *= 1 - (t - fout) / Math.max(1e-3, 1 - fout);
      if (c[o + PUSH] <= NEAR) {
        const far = NEAR - c[o + PUSH], dx = c[o] - cam.x, dy = c[o + 1] - cam.y, dz = c[o + 2] - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < far * far) { const u = Math.max(0, (Math.sqrt(d2) / far) * 2 - 1); a *= u * u * (3 - 2 * u); }
      }
      this.write(c, o, this.gpu, n++ * GPU, t, c[o + S0] + (c[o + S1] - c[o + S0]) * e, a, t);
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * GPU); this.buf.needsUpdate = true; }
  }

  /** Back-to-front counting sort on 64 depth buckets. */
  private buckets = new Uint32Array(65);
  private bidx: Uint8Array | null = null;
  private sort(cnt: number, cam: Vec3) {
    const c = this.cpu, B = this.buckets;
    const bi = (this.bidx ??= new Uint8Array(this.cap));
    let mx = 1e-3;
    for (let i = 0; i < cnt; i++) {
      const o = i * N, dx = c[o] - cam.x, dy = c[o + 1] - cam.y, dz = c[o + 2] - cam.z;
      const d = (this.depth[i] = Math.sqrt(dx * dx + dy * dy + dz * dz));
      if (d > mx) mx = d;
    }
    B.fill(0);
    const k = 63.99 / mx;
    for (let i = 0; i < cnt; i++) { const b = 63 - ((this.depth[i] * k) | 0); bi[i] = b; B[b + 1]++; }
    for (let b = 0; b < 64; b++) B[b + 1] += B[b];
    for (let i = 0; i < cnt; i++) this.order[B[bi[i]]++] = i;
    return this.order;
  }

  /** Fill ratio of the simulated pool, 0..1. */
  get load() { return this.count / this.cap; }
  clear() { this.count = 0; this.immN = 0; this.kept = 0; this.mesh.visible = false; }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); }
}

const WHITE = new THREE.Color(1, 1, 1);
const TMP = new Float32Array(N);
const isVapour = (code: number) => { const s = code >> 2; return s === 4 || s === 5 || s === 22 || s === 25 || s === 26; }; // Smoke, Wisp, Billow, Haze, Volume
const SHAPE_SOFT = (code: number) => { const s = code >> 2; return s === Shape.Smoke || s === Shape.Wisp || s === Shape.Fire || s === Shape.Sheet; };
