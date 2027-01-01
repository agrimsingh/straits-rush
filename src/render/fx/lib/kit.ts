import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { movingLight, liveEnv, makeLightInfo, type LightInfo, type MovingLightHandle } from '../../../vehicles/core/renderBridge';
import type { FxWorld } from '../core/types';
import { addLocalGlow, emissiveGain, fxColor, fxMaterial, makeFxUniforms, updateFxUniforms, type LocalGlow } from './light';
import { Frames, ParticleBatch, shapeIsLit, type ParticleInit } from './particles';
import { RibbonBatch, type StrokeOpts, type Trail, type TrailOpts } from './ribbons';
import { PARTICLE_FRAG, PARTICLE_VERT, RIBBON_FRAG, RIBBON_VERT, Shape } from './shaders';
import { RichFx, richShaders, richTier } from '../rich/rich';
import type { RichLight } from '../rich/lights';
import { atlasTexture, mulberry, noiseTexture, vapourTexture } from './textures';

export type FxContext = Pick<FxWorld, 'root' | 'camera'> & Partial<Pick<FxWorld, 'light' | 'density' | 'renderer' | 'env' | 'quality' | 'groundAt' | 'random'>>;

export interface BurstOpts extends Partial<ParticleInit> {
  count?: number;
  /** Emission direction; omitted = sphere. */
  dir?: Vec3;
  /** 0 = tight beam, 1 = hemisphere-ish, 2+ = sphere. */
  spread?: number;
  speed?: number;
  /** Fractional random variation of speed, life and size. */
  vary?: number;
  /** Random spawn offset radius. */
  radius?: number;
}

/** Shared effect batches. Get the per-world instance with useFx(w). */
export class FxKit {
  readonly uniforms = makeFxUniforms();
  readonly glow: ParticleBatch;
  readonly lit: ParticleBatch;
  readonly trails: RibbonBatch;
  readonly decals: RibbonBatch;
  readonly light: LightInfo;
  density: number;
  /** The richer tier's batches and lights, in races on high and ultra. */
  readonly rich: RichFx | null = null;
  time = 0;
  /** Camera position, refreshed each step. */
  readonly cam = new THREE.Vector3();
  readonly wind = new THREE.Vector3(1.5, 0, 0.5);
  readonly random: () => number;
  /** Distances from the camera over which sprites fade in. */
  setNearFade(start: number, end: number) { this.uniforms.uFxView.value.x = start; this.uniforms.uFxView.value.y = end; }
  /** @internal */ refs = 0;
  private frames = new Frames();
  private mats: THREE.Material[] = [];
  private fwd = new THREE.Vector3(0, 0, -1);
  private distScale: number;
  private size = new THREE.Vector2();
  private b = {} as ParticleInit;

  constructor(readonly ctx: FxContext, caps: { glow?: number; lit?: number; trails?: number; decals?: number } = {}) {
    this.light = ctx.light ?? makeLightInfo();
    if (!ctx.light) { this.light.sun.setRGB(3.2, 3, 2.7); this.light.sky.setRGB(0.5, 0.6, 0.75); }
    this.density = ctx.density ?? 1;
    this.distScale = ctx.quality?.distanceScale ?? 1;
    this.random = mulberry(9001);
    const sc = Math.max(0.5, Math.min(1.25, this.density));
    const u = this.uniforms;
    const tex = { uAtlas: { value: atlasTexture() }, uNoise: { value: noiseTexture() }, uVapour: { value: vapourTexture() } };
    const on = { value: 1 }, off = { value: 0 };
    const tier = richTier(ctx as Partial<FxWorld>), R = tier ? richShaders() : null;
    const pm = (n: string, l: THREE.IUniform) => fxMaterial(n, u, R?.pv ?? PARTICLE_VERT, R?.pf ?? PARTICLE_FRAG, { ...tex, uFxLit: l });
    const rm = (n: string, l: THREE.IUniform) => fxMaterial(n, u, R?.rv ?? RIBBON_VERT, R?.rf ?? RIBBON_FRAG, { uNoise: tex.uNoise, uFxLit: l });
    const all = [pm('fx-lit', on), pm('fx-glow', off), rm('fx-decals', on), rm('fx-trails', off)];
    const [pl, pg, rl, rg] = (this.mats = all);
    this.lit = new ParticleBatch(true, Math.round((caps.lit ?? 1500) * sc), pl, this.frames, this.random);
    this.glow = new ParticleBatch(false, Math.round((caps.glow ?? (tier ? 9000 : 5000)) * sc), pg, this.frames, this.random);
    if (tier) { this.rich = new RichFx(ctx as FxWorld, tier, u, this.light, this.frames, this.random, all); this.glow.rich = true; richFor.set(this.light, this.rich); }
    this.decals = new RibbonBatch(true, Math.round((caps.decals ?? 4000) * sc), rl);
    this.trails = new RibbonBatch(false, Math.round((caps.trails ?? 2500) * sc), rg);
    this.decals.mesh.renderOrder = 2; this.lit.mesh.renderOrder = 10; this.trails.mesh.renderOrder = 11; this.glow.mesh.renderOrder = 12;
    ctx.root.add(this.decals.mesh, this.lit.mesh, this.trails.mesh, this.glow.mesh);
    this.look();
    updateFxUniforms(u, this.light, 0, ctx.env?.indoor);
  }

  private batch(p: ParticleInit) { return shapeIsLit(p.shape ?? Shape.Glow, p.lit) ? this.lit : this.glow; }
  /** Spawn a simulated particle. The object is copied, so it may be reused. */
  spawn(p: ParticleInit): boolean {
    if (this.rich) {
      const b = this.rich.route(p, shapeIsLit(p.shape ?? Shape.Glow, p.lit));
      if (b) return b.spawn(b === this.rich.volume ? this.rich.convert(p) : p);
      if (p.shape === Shape.Spark && p.lit !== true) return this.glow.spawn(Object.assign(this.ember, RESET, p, { shape: Shape.Ember }));
    }
    return this.batch(p).spawn(p);
  }
  private ember = {} as ParticleInit;
  /** Draw a sprite for this frame only. Ignored on zero-dt frames, which keep the last frame's sprites. */
  draw(p: ParticleInit, t = 0): boolean {
    if (this.rich) {
      const b = this.rich.route(p, shapeIsLit(p.shape ?? Shape.Glow, p.lit));
      if (b) return b.draw(b === this.rich.volume ? this.rich.convert(p) : p, t);
    }
    return this.batch(p).draw(p, t);
  }
  trail(o: TrailOpts = {}): Trail { return (o.lit ? this.decals : this.trails).add(o); }
  /** Draw a polyline of `count` xyz triples for this frame only. */
  stroke(xyz: ArrayLike<number>, count: number, o: StrokeOpts & { lit?: boolean }, shape?: (t: number, i: number) => number) {
    (o.lit ? this.decals : this.trails).stroke(xyz, count, o, shape);
  }

  /** Allocate a live carrier frame (-1 if none free). Set its velocity every update. */
  frame(): number { return this.frames.alloc(); }
  setFrame(i: number, vel: Vec3) { this.frames.set(i, vel); }
  freeFrame(i: number) { this.frames.free(i); }

  /** Uniform random in [a, b). */
  range(a: number, b: number) { return a + (b - a) * this.random(); }
  /** Random in [-a, a). */
  jit(a: number) { return (this.random() * 2 - 1) * a; }
  /** Stochastically rounded count. */
  count(n: number) { const i = Math.floor(n); return i + (this.random() < n - i ? 1 : 0); }

  /** Quality and distance multiplier for emission at p. 0 beyond `far` metres. */
  lod(p: Vec3, near = 18, far = 110): number {
    const d = Math.hypot(p.x - this.cam.x, p.y - this.cam.y, p.z - this.cam.z) / this.distScale;
    if (d <= near) return this.density;
    if (d >= far) return 0;
    const t = 1 - (d - near) / (far - near);
    return this.density * (0.15 + 0.85 * t * t);
  }
  /** Rough visibility test with a radius margin. */
  visible(p: Vec3, r = 4): boolean {
    const dx = p.x - this.cam.x, dy = p.y - this.cam.y, dz = p.z - this.cam.z;
    return dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z > -r;
  }
  /** Ground height under p, or `fallback`. */
  ground(p: Vec3, fallback = p.y) { return this.ctx.groundAt?.(p) ?? fallback; }

  /** Spray of particles from a point. Count is scaled by density unless `exact`. */
  burst(p: Vec3, o: BurstOpts, exact = false) {
    const n = exact ? o.count ?? 10 : this.count((o.count ?? 10) * this.density);
    const sp = o.speed ?? 6, vary = o.vary ?? 0.4, spread = o.spread ?? 0.6, rad = o.radius ?? 0;
    const b = Object.assign(this.b, RESET, o);
    const d = o.dir;
    const dl = d ? Math.hypot(d.x, d.y, d.z) || 1 : 1;
    for (let i = 0; i < n; i++) {
      let x = this.jit(1), y = this.jit(1), z = this.jit(1);
      const l = Math.hypot(x, y, z) || 1;
      x /= l; y /= l; z /= l;
      b.x = p.x + x * rad * this.random(); b.y = p.y + y * rad * this.random(); b.z = p.z + z * rad * this.random();
      if (d) {
        x = d.x / dl + x * spread; y = d.y / dl + y * spread; z = d.z / dl + z * spread;
        const m = Math.hypot(x, y, z) || 1; x /= m; y /= m; z /= m;
      }
      const s = sp * (1 - vary * this.random());
      b.vx = x * s + (o.vx ?? 0); b.vy = y * s + (o.vy ?? 0); b.vz = z * s + (o.vz ?? 0);
      const k = 1 + this.jit(vary) * 0.75;
      b.life = (o.life ?? 0.5) * k;
      if (o.size !== undefined) { b.size = o.size * (1 + this.jit(vary) * 0.5); }
      this.spawn(b);
    }
  }

  private advanced = false;
  private shown = false;
  /** True when the latest step had dt = 0. */
  paused = false;
  /** Advance simulation. Particles spawned since the last step hold their birth state once. */
  step(dt: number) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.paused = dt === 0;
    if (dt > 0) this.advanced = true;
    if (this.ctx.density !== undefined) this.density = this.ctx.density;
    this.time += dt;
    this.look();
    const e = liveEnv();
    if (e?.wind) this.wind.set(e.wind[0], 0, e.wind[1]);
    else if (this.ctx.env?.wind) this.wind.set(this.ctx.env.wind.x, 0, this.ctx.env.wind.z);
    this.glow.step(dt, this.wind.x, this.wind.z, this.time);
    this.lit.step(dt, this.wind.x, this.wind.z, this.time);
    this.trails.step(dt); this.decals.step(dt);
    if (this.rich) { this.rich.step(dt, this.wind, this.time); const v = this.rich.camVel, o = this.glow.camVel; o.x = v.x; o.y = v.y; o.z = v.z; }
  }
  /** Upload to the GPU. Called by the library after plugin late updates. */
  flush() {
    this.look();
    updateFxUniforms(this.uniforms, this.light, this.time, this.ctx.env?.indoor);
    // Frames that did not advance time (pause, screenshots) keep the last frame's immediate content,
    // whether or not some plugins redrew. Before the first advancing frame, show what was submitted.
    const h = !this.advanced && this.shown;
    this.shown ||= this.advanced;
    this.advanced = false;
    this.glow.flush(this.cam, h); this.lit.flush(this.cam, h); this.trails.flush(h); this.decals.flush(h);
    if (this.rich) { this.rich.busy = this.lit.drawn + this.glow.drawn + this.decals.drawn > 0; this.rich.flush(this.cam, h); }
  }
  /** step + flush for kits you drive yourself. */
  tick(dt: number) { this.step(dt); this.flush(); }

  private look() {
    const c = this.ctx.camera;
    c.updateMatrixWorld();
    this.cam.setFromMatrixPosition(c.matrixWorld);
    c.getWorldDirection(this.fwd);
    const h = this.ctx.renderer?.getDrawingBufferSize?.(this.size).y || 900;
    this.uniforms.uFxView.value.z = 2 / ((c.projectionMatrix?.elements[5] || 2) * h);
    this.uniforms.uFxView.value.w = h;
  }

  stats() {
    if (this.rich) {
      const bs = [this.decals, this.lit, this.trails, this.glow, this.rich.volume];
      return { draws: bs.filter((b) => b.mesh.visible).length, programs: 4, glow: this.glow.drawn, lit: this.lit.drawn + this.rich.volume.drawn, ribbonSegments: this.trails.drawn + this.decals.drawn };
    }
    const bs = [this.decals, this.lit, this.trails, this.glow];
    return { draws: bs.filter((b) => b.mesh.visible).length, programs: 2, glow: this.glow.drawn, lit: this.lit.drawn, ribbonSegments: this.trails.drawn + this.decals.drawn };
  }
  dispose() {
    for (const b of [this.glow, this.lit, this.trails, this.decals]) b.dispose();
    for (const m of this.mats) m.dispose();
    if (this.rich) { this.rich.dispose(); richFor.delete(this.light); }
  }
}

const richFor = new WeakMap<LightInfo, RichFx>();
const SPILL = new THREE.Color();
/** Light spilled by an effect is paler than its source, except for fire and hot metal. */
function spillColor(c: THREE.Color) {
  const m = Math.max(c.r, c.g, c.b, 1e-4), warm = c.r / m > 0.9 && (c.g - c.b) / m > 0.12 && c.b / m < 0.3;
  const l = Math.max(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0.45 * m), k = warm ? 0.1 : 0.4;
  return SPILL.setRGB(c.r + (l - c.r) * k, c.g + (l - c.g) * k, c.b + (l - c.b) * k);
}
const RESET: Record<string, undefined> = {};
for (const k of 'vx vy vz cx cy cz carryDecay frame carryStretch shape lit life age size size1 color color1 intensity intensity1 alpha fadeIn fadeOut drag gravity wind turb floor bounce stretch maxStretch ax ay az nx ny nz rot spin aspect cover core param seed glow glowI push'.split(' ')) RESET[k] = undefined;

const kits = new WeakMap<object, FxKit>();

/** Borrow the shared kit for this world. Pair with releaseFx(kit) in dispose. */
export function useFx(w: FxWorld): FxKit {
  let k = kits.get(w);
  if (!k) kits.set(w, (k = new FxKit(w)));
  k.refs++;
  return k;
}
export function releaseFx(k: FxKit) {
  if (--k.refs > 0) return;
  kits.delete(k.ctx);
  k.dispose();
}

/** Accumulates fractional emission. `rate(perSecond, dt)` returns how many to emit now. */
export class Emitter {
  private acc = 0;
  rate(perSec: number, dt: number): number {
    this.acc += Math.max(0, perSec) * dt;
    const n = Math.floor(this.acc);
    this.acc -= n;
    return n;
  }
  /** Never owes more than `max`; drops the excess. */
  take(perSec: number, dt: number, max = 64): number { return Math.min(max, this.rate(perSec, dt)); }
  reset() { this.acc = 0; }
}

/** Exposure-aware wrapper around the renderer's moving lights. Safe without a renderer. */
export class FxLight {
  private h: MovingLightHandle | null;
  private col = new THREE.Color(1, 1, 1);
  private own: RichLight | null = null;
  private rig: RichFx | null = null;
  /** Multiplier on the dedicated light of the rich tier. */
  boost = 1;
  constructor(private light: LightInfo, range = 6) {
    const rig = richFor.get(light);
    if (rig?.lit) { this.rig = rig; this.h = null; this.own = rig.lights.hold(); this.own.range = range; this.drop = () => {}; return; }
    this.h = movingLight({ x: 0, y: 0, z: 0 }, { color: this.col, intensity: 0, range, preset: 'fx', mode: 'always' });
    if (this.h) this.h.enabled = false;
    this.glow.range = range;
    // Smoke catches this light even without the city light grid.
    this.drop = addLocalGlow(this.glow);
  }
  private glow: LocalGlow = { x: 0, y: 0, z: 0, range: 6, r: 0, g: 0, b: 0 };
  private drop: () => void;
  /** `power` is display-referred, on the three.js point light scale (roughly 5–20). */
  set(p: Vec3, color: THREE.ColorRepresentation, power: number, range?: number) {
    if (this.own) {
      const o = this.own, c = spillColor(fxColor(color)), k = power > 0.01 ? power * emissiveGain(this.light) * this.boost * (0.5 + 0.7 * this.light.night) : 0;
      o.x = p.x; o.y = p.y; o.z = p.z; o.r = c.r * k; o.g = c.g * k; o.b = c.b * k;
      if (range !== undefined) o.range = range;
      return;
    }
    const g = this.glow, c = spillColor(fxColor(color)), k = power > 0.01 ? power * emissiveGain(this.light) : 0;
    g.x = p.x; g.y = p.y; g.z = p.z; g.r = c.r * k; g.g = c.g * k; g.b = c.b * k;
    if (range !== undefined) g.range = range;
    const h = this.h;
    if (!h) return;
    h.enabled = power > 0.01;
    if (!h.enabled) return;
    h.position.x = p.x; h.position.y = p.y; h.position.z = p.z;
    this.col.copy(c);
    h.intensity = power * emissiveGain(this.light);
    if (range !== undefined) h.range = range;
  }
  off() { if (this.own) this.own.r = this.own.g = this.own.b = 0; this.glow.r = this.glow.g = this.glow.b = 0; if (this.h) this.h.enabled = false; }
  dispose() { if (this.own) this.rig?.lights.drop(this.own); this.drop(); this.h?.release(); this.h = null; }
}
