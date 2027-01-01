import * as THREE from 'three';
import { clamp, damp, lerp } from '../../../core/math';
import type { TimedSimEvent } from '../../../sim/events';
import { tuning } from '../../../sim/kart/tuning';
import type { BoostSource } from '../../../sim/types';
import { HIT_KINDS } from '../../../vehicles/core/drive';
import { liveEnv } from '../../../vehicles/core/renderBridge';
import type { V3 } from '../../../vehicles/core/fit';
import type { VehicleView } from '../../../vehicles/core/types';
import type { PostOverlay } from '../../post';
import type { FxInstance, FxWorld } from '../core/types';
import { TIERS, boostLook } from '../drive/looks';
import { Emitter, FxLight, RibbonStyle, Shape, fxColor, releaseFx, useFx, type FxKit, type ParticleInit, type StrokeOpts } from '../lib';
import { FeelScreen } from './screen';
import { CamSync, Envelopes, blurFor, comfortOf, syncedBlur, type CamFeel, type Comfort } from './state';

const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const HOT = rgb(1, 0.62, 0.22), WARM = rgb(1, 0.45, 0.08), RED = rgb(1, 0.16, 0.02);
const AIR = rgb(0.85, 0.92, 1), SMOKE = rgb(0.42, 0.41, 0.4), DUST = rgb(0.5, 0.46, 0.4);
const GRIT = rgb(0.25, 0.24, 0.22), CARBON = rgb(0.05, 0.05, 0.055), STEEL = rgb(0.5, 0.5, 0.52);
const O: V3 = [0, 0, 0], PX: V3 = [1, 0, 0], PY: V3 = [0, 1, 0];
const PATH = 40, SEG = 12, MAX_AIR = 48;

const ss = THREE.MathUtils.smoothstep;
const hash = (n: number) => { const h = Math.sin(n * 12.9898) * 43758.5453; return h - Math.floor(h); };
const taper = (t: number) => Math.sin(Math.PI * t) ** 0.7;
const tail = (t: number) => Math.min(1, 0.5 + t * 6) * (1 - t * t);

interface CameraFxLike { speedFx: number; cut?: boolean; lookBack?: boolean; pose?: { pos: { x: number; y: number; z: number } }; comfort?(): { blur: number; reducedMotion: boolean; shake?: number; fovKick?: number }; feel?: Readonly<CamFeel> }
interface PostLike { overlay?: PostOverlay | null }

/** Kinematics and per-kart effect state. */
class Rig {
  readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly F = new THREE.Vector3(0, 0, -1);
  readonly R = new THREE.Vector3(); readonly U = new THREE.Vector3(); readonly B = new THREE.Vector3();
  private prev = new THREE.Vector3();
  readonly path = new Float32Array(PATH * 3); pathN = 0;
  readonly col = new THREE.Color(); readonly col1 = new THREE.Color(); readonly paint: THREE.Color;
  speed = 0; scale = 0; floor = 0; focus = false; fresh = true;
  boost = 0; surge = 0; src: BoostSource = 'other'; level = 0; delay = -1; pending = 0;
  cool = 0; scrape = 0; wn = { x: 0, z: 0 }; wallAge = 9; lastIgnite = 9;
  sparkE = new Emitter(); smokeE = new Emitter(); emberE = new Emitter();
  halfW: number; halfL: number;
  /** On or just above water. */
  afloat = false;
  /** Seconds left in a scripted transfer such as a launcher. */
  flight = 0;

  constructor(readonly v: VehicleView) {
    const w = v.anchors.wheels;
    this.halfW = Math.abs(w[3][0]) + 0.1;
    this.halfL = Math.max(Math.abs(w[0][2]), Math.abs(w[2][2])) + 0.2;
    this.paint = fxColor(v.livery?.primary ?? '#884444').clone().multiplyScalar(0.8);
    this.setLook('other', 0);
  }

  setLook(src: BoostSource, level: number) {
    this.src = src; this.level = level;
    const L = boostLook(src, level), T = src === 'drift' ? TIERS[level] : undefined;
    this.col.copy(T && level > 0 ? T.color : L.color);
    this.col1.copy(T && level > 0 ? T.tail : L.sheath);
  }

  reset() { this.fresh = true; this.pathN = 0; this.boost = this.surge = this.scrape = 0; this.delay = -1; this.wallAge = 9; this.flight = 0; this.afloat = false; }

  at(x: number, y: number, z: number, o: THREE.Vector3) { return o.copy(this.pos).addScaledVector(this.R, x).addScaledVector(this.U, y).addScaledVector(this.B, z); }

  read(dt: number, fx: FxKit, focus: boolean, range: number) {
    const v = this.v, st = v.state, k = st.kart, base = v.root.position;
    v.toWorld(O, this.pos); v.toWorld(PX, this.R).sub(this.pos).normalize(); v.toWorld(PY, this.U).sub(this.pos).normalize();
    this.B.crossVectors(this.R, this.U).normalize();
    this.focus = focus;
    const reach = 10 + this.speed * dt * 1.5;
    if (base.distanceToSquared(this.prev) > reach * reach) this.reset();
    if (this.fresh) { this.prev.copy(base); this.fresh = false; this.vel.copy(this.B).multiplyScalar(-st.speed); }
    if (k) this.vel.set(k.vel.x, k.vel.y, k.vel.z);
    else if (dt > 0 && base.distanceToSquared(this.prev) > 0) this.vel.subVectors(base, this.prev).divideScalar(dt);
    this.prev.copy(base);
    this.speed = this.vel.length();
    if (this.speed > 2) this.F.copy(this.vel).divideScalar(this.speed); else this.F.copy(this.B).negate();
    this.floor = k && Math.abs(k.groundY - base.y) < 200 ? k.groundY : base.y;
    if (!st.airborne && st.mode === 'ground') this.floor = Math.min(this.floor, base.y);
    const h = k?.ext?.handling;
    if (st.mode === 'water' || k?.surface === 'water' || h?.onWater) this.afloat = true;
    else if (st.mode !== 'air' || base.y - this.floor > 8) this.afloat = false;
    const gone = v.carry.active || st.mode === 'respawn' || !v.root.visible;
    this.scale = gone ? 0 : focus ? Math.max(0.6, fx.density) : fx.visible(base, 6) ? 0.5 * fx.lod(base, 12, range) : 0;
  }

  /** Carry fraction that leaves particles behind at `lag` m/s. */
  carry(lag: number, min = 0.5) { return clamp(1 - lag / Math.max(this.speed, 1), min, 1); }
}

/** Extra sense-of-speed and impact effects layered over the stock drive and surface effects. */
export class FeelFx implements FxInstance {
  readonly fx: FxKit;
  readonly env = new Envelopes();
  readonly screen: FeelScreen;
  private rigs = new Map<number, Rig>();
  private queue: TimedSimEvent[] = [];
  private light: FxLight;
  private lightK = 0; private lightAt = new THREE.Vector3(); private lightCol = new THREE.Color();
  private post: PostLike | null = null;
  private comfort: Comfort = { motion: 1, pulse: 1, reduced: false, shake: 1, kick: 1 };
  private sync = new CamSync();
  /** Camera layer signals, when that layer is on. */
  private cf: Readonly<CamFeel> | undefined;
  private p = new THREE.Vector3(); private q = new THREE.Vector3(); private d = new THREE.Vector3();
  private line = new Float32Array(SEG * 3);
  private stroke: StrokeOpts = {};
  private spark: ParticleInit = { x: 0, y: 0, z: 0, shape: Shape.Ember, carryDecay: 1, carryStretch: 0.05, cover: 0.8, core: 0.45, gravity: 12, bounce: 0.45, fadeOut: 0.6, maxStretch: 0.8 };
  private bit: ParticleInit = { x: 0, y: 0, z: 0, shape: Shape.Flake, carryDecay: 1, gravity: 11, drag: 0.7, bounce: 0.35, wind: 0, fadeOut: 0.8 };
  private puff: ParticleInit = { x: 0, y: 0, z: 0, shape: Shape.Billow, carryDecay: 1.4, gravity: -0.3, drag: 3, fadeIn: 0.08, fadeOut: 0.3, core: 0.6, push: 0.3 };
  /** Air streaks: x, y, z, age, life, seed. */
  private air = new Float32Array(MAX_AIR * 6);
  private wet = 0; private launch = 0;
  private airK = 0; private time = 0; private dt = 0; private speedFx = 0;
  private focusId = -1;

  constructor(private w: FxWorld) {
    this.fx = useFx(w);
    this.light = new FxLight(w.light, 8);
    const lvl = w.quality?.level ?? 1;
    this.screen = new FeelScreen(w.camera, [8, 10, 12, 14][lvl] ?? 10);
    w.on((e) => {
      if (e.type === 'boost' || e.type === 'wallHit' || e.type === 'bump' || e.type === 'hit' || e.type === 'respawn' || (e.type as string) === 'track:transferStart' || (e.type as string) === 'track:transferEnd') this.queue.push(e);
    });
  }

  private attach() {
    if (this.post) return;
    const post = this.w.services?.get<{ pipeline?: { post?: PostLike } }>('render')?.pipeline?.post;
    if (post) { this.post = post; post.overlay = this.screen; }
  }

  update(dtIn: number) {
    const dt = (this.dt = Math.min(Math.max(dtIn, 0), 0.1));
    const T = tuning.feelFx;
    this.attach();
    const cam = this.w.services?.get<CameraFxLike>('cameraFx');
    this.comfort = comfortOf(cam?.comfort?.(), this.w.services?.get('uiSettings'));
    this.cf = cam?.feel;
    if (this.focusId !== this.w.focus) { this.focusId = this.w.focus; this.env.reset(); this.airK = 0; this.clearAir(); }
    for (const v of this.w.vehicles) {
      if (!v) continue;
      let r = this.rigs.get(v.id);
      if (!r) this.rigs.set(v.id, (r = new Rig(v)));
      r.read(dt, this.fx, v.id === this.w.focus, T.rivalRange);
      if (this.cf) r.scale *= T.camParticleScale;
    }
    for (const e of this.queue) this.event(e);
    this.queue.length = 0;
    if (dt <= 0) return;
    this.time += dt;
    this.wet = clamp(Math.max(this.w.env?.wetness || 0, liveEnv()?.wetness || 0) * (1 - (this.w.env?.indoor ?? 0)), 0, 1);
    this.env.step(dt);
    this.lightK = damp(this.lightK, 0, 10, dt);
    for (const r of this.rigs.values()) this.step(r, dt);
    if (this.lightK > 0.05) this.light.set(this.lightAt, this.lightCol, this.lightK * (2.5 + 2.5 * this.fx.light.night), 8);
    else this.light.off();
  }

  private event(e: TimedSimEvent) {
    const r = this.rigs.get((e as { kart: number }).kart);
    if (!r) return;
    const T = tuning.feelFx;
    const kind = e.type as string;
    if (kind === 'track:transferStart') { r.flight = 8; if (r.focus) this.env.ignite(1); return; }
    if (kind === 'track:transferEnd') { r.flight = 0; return; }
    switch (e.type) {
      case 'respawn': r.reset(); if (r.focus) { this.env.reset(); this.clearAir(); } break;
      case 'boost': {
        if (e.source === 'coins') break;
        const lvl = e.source === 'drift' ? clamp(e.level ?? 1, 1, 3) : 0;
        // A weaker boost landing on top of a stronger one keeps the first look.
        if (r.lastIgnite < 0.25 && e.source === 'slipstream') break;
        r.setLook(e.source, lvl);
        if (r.lastIgnite < 0.25) break;
        r.lastIgnite = 0;
        r.pending = e.source === 'slipstream' ? 0.5 : lvl ? 0.5 + lvl * 0.25 : clamp(0.7 + e.duration * 0.2, 0.8, 1.2);
        // Match the stock effects, which hold a drift boost while the charge is drawn in.
        r.delay = lvl ? 0.1 : 0;
        break;
      }
      case 'wallHit': {
        let nx = e.normal?.x ?? 0, nz = e.normal?.z ?? 0, l = Math.hypot(nx, nz);
        if (l < 1e-3) { nx = -r.F.x; nz = -r.F.z; l = Math.hypot(nx, nz) || 1; }
        r.wn.x = nx / l; r.wn.z = nz / l; r.wallAge = 0;
        this.impact(r, clamp((e.impact - T.impactMin * 0.5) / Math.max(1, T.impactFull - T.impactMin * 0.5), 0.1, 1), r.wn.x, r.wn.z, 1);
        break;
      }
      case 'bump': {
        const o = this.rigs.get(e.other);
        // One burst per pair, from the followed or nearer kart.
        if (o && !r.focus && (o.focus || o.v.id < r.v.id)) break;
        const k = clamp((e.impact - 3) / 12, 0, 1);
        if (k < 0.2) break;
        const d = o ? this.d.subVectors(r.pos, o.pos).setY(0).normalize() : this.d.copy(r.R);
        this.impact(r, k, d.x, d.z, 0.6);
        break;
      }
      case 'hit':
        if (e.blocked || !HIT_KINDS.has(e.kind)) break;
        r.cool = 0;
        this.impact(r, e.kind === 'spinout' || e.kind === 'stunned' ? 0.6 : 1, 0, 0, 0.8);
        break;
      default: break;
    }
  }

  // ---- emission ----

  private emitSpark(r: Rig, at: THREE.Vector3, vx: number, vy: number, vz: number, c: number, col: THREE.Color, col1: THREE.Color, size: number, life: number, age = 0) {
    const s = this.spark, v = r.vel, fx = this.fx;
    s.x = at.x - v.x * age; s.y = at.y - v.y * age; s.z = at.z - v.z * age; s.age = age;
    s.vx = vx; s.vy = vy; s.vz = vz; s.cx = v.x * c; s.cy = v.y * c; s.cz = v.z * c;
    s.color = col; s.color1 = col1; s.size = size; s.size1 = size * 0.6; s.life = life;
    s.stretch = fx.range(0.03, 0.055); s.intensity = fx.range(5, 14) * (1 - 0.25 * fx.light.night);
    s.drag = fx.range(0.8, 2.2); s.floor = r.floor; s.bounce = r.afloat ? -1 : 0.45;
    fx.spawn(s);
  }

  private emitBit(r: Rig, at: THREE.Vector3, vx: number, vy: number, vz: number, c: number, size: number) {
    const b = this.bit, v = r.vel, fx = this.fx, pick = fx.random(), clod = fx.random() < 0.15;
    b.x = at.x + fx.jit(0.15); b.y = at.y + fx.jit(0.1); b.z = at.z + fx.jit(0.15);
    b.vx = vx; b.vy = vy; b.vz = vz; b.cx = v.x * c; b.cy = v.y * c; b.cz = v.z * c;
    b.shape = clod ? Shape.Clods : Shape.Flake;
    b.color = clod ? GRIT : pick < 0.4 ? r.paint : pick < 0.7 ? CARBON : pick < 0.85 ? STEEL : GRIT;
    const z = clod ? size * 3.5 : size * fx.range(0.6, 1.5);
    b.size = z; b.size1 = clod ? z * 1.7 : z; b.life = clod ? fx.range(0.5, 0.8) : fx.range(0.8, 1.4);
    b.spin = clod ? 0 : fx.jit(18); b.floor = r.floor; b.bounce = r.afloat ? -1 : 0.35;
    // A little warmth keeps dark chips visible after dusk.
    b.glow = WARM; b.glowI = 0.12 * fx.light.night;
    fx.spawn(b);
  }

  private emitSmoke(r: Rig, at: THREE.Vector3, vx: number, vy: number, vz: number, c: number, s0: number, s1: number, life: number, col: THREE.Color, alpha: number, dust = 0.5) {
    const fx = this.fx;
    if ((fx.rich ? fx.rich.volume.load : fx.lit.load) > 0.75) return;
    const s = this.puff, v = r.vel;
    s.x = at.x; s.y = at.y; s.z = at.z; s.vx = vx; s.vy = vy; s.vz = vz;
    s.cx = v.x * c; s.cy = v.y * c; s.cz = v.z * c;
    s.size = s0; s.size1 = s1; s.life = life; s.color = col; s.alpha = alpha * lerp(1, tuning.feelFx.smokeNight, fx.light.night) * lerp(1, tuning.feelFx.smokeWet, this.wet); s.param = dust; s.floor = r.floor;
    s.glow = WARM; s.glowI = 0.06;
    fx.spawn(s);
  }

  private flashLight(at: THREE.Vector3, col: THREE.Color, k: number) {
    if (k < this.lightK) return;
    this.lightK = k; this.lightAt.copy(at); this.lightCol.copy(col);
  }

  private exhaust(r: Rig, i: number, o: THREE.Vector3) {
    const e = r.v.anchors.exhausts[i];
    return e ? r.at(e[0], e[1], e[2], o) : r.at(i ? 0.25 : -0.25, 0.35, r.halfL, o);
  }

  private ignite(r: Rig, k0: number) {
    const T = tuning.feelFx, fx = this.fx, k = k0 * T.ignitionScale, v = r.vel;
    r.surge = Math.max(r.surge, k0);
    if (r.focus) this.env.ignite(k0);
    if (k <= 0 || r.scale <= 0) return;
    const n = Math.min(2, r.v.anchors.exhausts.length || 2), night = fx.light.night;
    const calm = this.comfort.reduced ? 0.5 : 1;
    for (let i = 0; i < n; i++) {
      const p = this.exhaust(r, i, this.p), side = Math.sign(r.v.anchors.exhausts[i]?.[0] ?? (i ? 1 : -1)) || 1;
      const c = 0.96;
      // A short ball of flame that rolls off the outlet.
      for (let j = 0; j < 3; j++) {
        const d = this.d.set(0, 0, 0).addScaledVector(r.B, 3 + j * 2.5).addScaledVector(r.R, side * fx.range(0.5, 2)).addScaledVector(r.U, fx.range(0, 1));
        fx.spawn({ shape: Shape.Fire, x: p.x, y: p.y, z: p.z, vx: d.x, vy: d.y, vz: d.z, cx: v.x * c, cy: v.y * c, cz: v.z * c, color: r.col, color1: r.col1,
          intensity: (2.4 - night * 0.8) * calm, intensity1: 0.6, alpha: 0.6, size: 0.3 * k + 0.1, size1: 0.55 + 0.4 * k, life: 0.16 + j * 0.05, cover: 0.5, core: 0.5, drag: 4 });
      }
      for (let m = fx.count((T.ignitionSparks * k * r.scale) / n); m > 0; m--) {
        const sp = 2 + 3.5 * k;
        const d = this.d.set(0, 0, 0).addScaledVector(r.R, side * fx.range(0, sp) + fx.jit(1.5)).addScaledVector(r.U, fx.range(-0.5, sp * 0.8)).addScaledVector(r.B, fx.range(3, 10));
        this.emitSpark(r, p, d.x, d.y, d.z, 0.93, r.col, r.col1, fx.range(0.035, 0.065), fx.range(0.25, 0.55));
      }
    }
    const g = r.at(0, 0.4, r.halfL + 0.2, this.q);
    fx.spawn({ shape: Shape.Glow, x: g.x, y: g.y, z: g.z, cx: v.x, cy: v.y, cz: v.z, color: r.col1, intensity: 1.2 * calm, alpha: 0.35, size: 1.6, size1: 2.6 + k, life: 0.18, param: 5, cover: 0.1, core: 0.3 });
    // Foam catches a low light far more than asphalt does.
    if (r.focus) this.flashLight(g.addScaledVector(r.U, 0.2), r.col1, 0.8 * k * calm * (r.afloat ? 0.2 : 1));
  }

  /** Point on the chassis that meets an obstacle whose normal points back at the kart. */
  private touch(r: Rig, nx: number, nz: number, o: THREE.Vector3) {
    const lx = -(nx * r.R.x + nz * r.R.z), lz = -(nx * r.B.x + nz * r.B.z);
    return r.at(clamp(lx * 2.5, -1, 1) * r.halfW, 0.35, clamp(lz * 3 - 0.2, -1, 1) * r.halfL, o);
  }

  private impact(r: Rig, k: number, nx: number, nz: number, share: number) {
    if (r.cool > 0) return;
    r.cool = 0.25;
    const T = tuning.feelFx, fx = this.fx;
    // With the camera layer live, lateUpdate starts the pulse on the camera's beat.
    if (r.focus && !(this.cf && this.comfort.shake > 0)) this.env.impact(k * (share < 0.7 ? 0.7 : 1));
    if (k > 0.5) { r.boost = r.surge = 0; r.delay = -1; if (r.focus) this.env.surge = 0; }
    if (r.scale <= 0) return;
    const round = nx === 0 && nz === 0;
    const at = round ? r.at(0, 0.4, 0, this.q) : this.touch(r, nx, nz, this.q);
    const wet = r.afloat;
    let tx = r.F.x, tz = r.F.z;
    const into = tx * nx + tz * nz; tx -= nx * into; tz -= nz * into;
    const tl = Math.hypot(tx, tz);
    const both = tl < 0.3;
    if (both) { tx = -nz; tz = nx; } else { tx /= tl; tz /= tl; }
    const s = share * r.scale * (0.3 + 0.7 * k), c = r.carry(5, 0.8);
    const dir = (sp: number, up: number) => {
      const d = this.d;
      // Thrown sideways and ahead, so little of it crosses the lens.
      if (round) { const a = fx.jit(1.9), ca = Math.cos(a), sa = Math.sin(a); d.set(r.F.x * ca - r.F.z * sa, fx.range(0.1, up), r.F.z * ca + r.F.x * sa); }
      else { const sg = both && fx.random() < 0.5 ? -1 : 1, away = fx.range(0.25, 1); d.set(tx * sg + nx * away + fx.jit(0.4), fx.range(0, up), tz * sg + nz * away + fx.jit(0.4)); }
      return d.normalize().multiplyScalar(sp);
    };
    if (!wet) {
      for (let i = fx.count(T.impactSparks * s); i > 0; i--) {
        const heavy = fx.random() < 0.15, d = dir(fx.range(3, 10) * (0.6 + 0.5 * k), 1);
        this.emitSpark(r, at, d.x, d.y, d.z, c, fx.random() < 0.3 ? HOT : WARM, RED, heavy ? 0.055 : fx.range(0.028, 0.04), heavy ? fx.range(0.6, 1) : fx.range(0.25, 0.65), fx.random() * 0.05);
      }
      if (k > 0.25) fx.spawn({ shape: Shape.Flash, x: at.x, y: at.y + 0.1, z: at.z, cx: r.vel.x, cy: r.vel.y, cz: r.vel.z, color: HOT, intensity: (3 + 3 * k) * (this.comfort.reduced ? 0.5 : 1), size: 0.6 + 0.9 * k, life: 0.12, cover: 0.4, push: 1 });
      if (r.focus) this.flashLight(this.p.copy(at).add(this.d.set(nx * 0.6, 0.4, nz * 0.6)), WARM, 1.5 * k);
    }
    if (k < 0.2) return;
    if (k >= T.debrisMin) {
      // Start clear of the wall and throw away from it, so chips stay on the road.
      this.p.set(at.x + nx * 0.35, at.y, at.z + nz * 0.35);
      for (let i = fx.count(T.impactDebris * s); i > 0; i--) {
        const d = dir(fx.range(2, 5) * (0.6 + 0.5 * k), 1.2), into = d.x * nx + d.z * nz;
        if (!round && into < 1) { d.x += nx * (1 - into); d.z += nz * (1 - into); }
        this.emitBit(r, this.p, d.x, d.y + 1.2, d.z, c, 0.05 + 0.025 * k);
      }
    }
    if (wet) return;
    for (let i = fx.count(T.impactSmoke * s); i > 0; i--) {
      const d = dir(fx.range(1.5, 4), 0.6);
      this.p.copy(at).addScaledVector(d, 0.25); this.p.x += nx * 0.3; this.p.z += nz * 0.3;
      this.emitSmoke(r, this.p, d.x, d.y + 0.4, d.z, r.carry(4, 0.85), 0.35, fx.range(0.8, 1.2) * (0.7 + 0.5 * k), fx.range(0.45, 0.7), i & 1 ? DUST : SMOKE, T.smokeAlpha);
    }
  }

  // ---- continuous ----

  private step(r: Rig, dt: number) {
    const T = tuning.feelFx, st = r.v.state, k = st.kart;
    r.cool -= dt; r.lastIgnite += dt; r.wallAge += dt;
    if (r.flight > 0) r.flight = Math.max(0, r.flight - dt);
    r.surge = damp(r.surge, 0, 3 / Math.max(0.05, T.surgeTime), dt);
    if (r.focus && this.cf && this.comfort.kick > 0) r.surge = this.cf.surge * T.camSurge;
    if (r.scale <= 0) { r.boost = r.scrape = 0; r.pathN = 0; r.delay = -1; return; }
    if (r.delay >= 0) { r.delay -= dt; if (r.delay < 0) { r.delay = -1; this.ignite(r, r.pending); } }
    let on = k ? k.boost.time > 0 && k.boost.source !== 'coins' : st.boost > 0.5;
    if (k && on && k.boost.source !== r.src && r.boost < 0.05) r.setLook(k.boost.source, k.boost.level ?? r.level);
    if (r.delay >= 0 || st.hit > 0.5) on = false;
    r.boost = damp(r.boost, on ? 1 : 0, on ? 14 : 5, dt);

    // Path history, newest first.
    const P = r.path, b = r.v.root.position;
    if (r.pathN === 0 || Math.hypot(P[0] - b.x, P[1] - b.y, P[2] - b.z) > 0.3) {
      P.copyWithin(3, 0, (PATH - 1) * 3); P[0] = b.x; P[1] = b.y; P[2] = b.z; r.pathN = Math.min(PATH, r.pathN + 1);
    }
    // Rival trails would run down the middle of the road.
    if (r.focus && r.boost > 0.03 && r.speed > 6) this.trails(r, dt);
    this.scrape(r, dt);
  }

  private along(r: Rig, dist: number, o: THREE.Vector3) {
    const b = r.v.root.position, P = r.path;
    let x = b.x, y = b.y, z = b.z;
    for (let i = 0; i < r.pathN; i++) {
      const j = i * 3, dx = P[j] - x, dy = P[j + 1] - y, dz = P[j + 2] - z, l = Math.hypot(dx, dy, dz);
      if (l > dist) return o.set(x + (dx / l) * dist, y + (dy / l) * dist, z + (dz / l) * dist);
      dist -= l; x = P[j]; y = P[j + 1]; z = P[j + 2];
    }
    return o.set(x - r.F.x * dist, y - r.F.y * dist, z - r.F.z * dist);
  }

  /** Twin light trails from the rear corners. */
  private trails(r: Rig, dt: number) {
    const T = tuning.feelFx, fx = this.fx, night = fx.light.night, o = this.stroke;
    const tl = r.v.anchors.taillights;
    const hx = Math.max(r.halfW * 0.85, tl?.length ? Math.abs(tl[0][0]) : 0);
    const hy = clamp(tl?.length ? tl[0][1] : 0.45, 0.3, 0.6);
    const hz = r.halfL * 0.85;
    let len = T.trailLength * (0.4 + 0.6 * r.boost) * (1 + 0.4 * r.surge) * clamp(r.speed / 30, 0.5, 1.3);
    // Stop short of the lens.
    len = Math.min(len, Math.max(1.5, fx.cam.distanceTo(r.pos) - 2.2));
    const hl = Math.hypot(r.F.x, r.F.z) || 1, rx = -r.F.z / hl, rz = r.F.x / hl;
    const flare = T.trailFlare * (1 + r.surge);
    // By day the trails mostly mark the start of the boost.
    const early = 1 - ss(r.lastIgnite, 0.3, 0.8);
    const amt = r.boost * lerp(T.trailDay * (0.4 + 0.6 * early), 1, ss(night, 0.2, 0.8));
    if (amt < 0.02) return;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, head = r.at(side * hx, hy, hz, this.q);
      for (let m = 0; m < SEG; m++) {
        const t = m / (SEG - 1), p = this.along(r, hz + t * len, this.p);
        const off = side * (hx + flare * t * t * 1.5);
        const w = ss(t, 0, 0.4);
        const wob = Math.sin(this.time * 9 - t * 5 + i * 2) * 0.03 * t;
        // Blend from the body-fixed head onto the travelled path.
        const sx = head.x - r.F.x * t * len + rx * side * flare * t * t * 1.5, sy = head.y - r.F.y * t * len, sz = head.z - r.F.z * t * len + rz * side * flare * t * t * 1.5;
        this.line[m * 3] = lerp(sx, p.x + rx * off, w);
        this.line[m * 3 + 1] = lerp(sy, p.y + hy, w) - 0.12 * t + wob;
        this.line[m * 3 + 2] = lerp(sz, p.z + rz * off, w);
      }
      const I = T.trailGlow * (fx.rich ? 1 : 1.6) * (1 + 0.5 * r.surge);
      o.style = RibbonStyle.Glow; o.color = r.col1; o.intensity = I * 0.6; o.alpha = 0.5 * amt; o.alpha1 = 0;
      o.width = T.trailWidth * 2.6; o.width1 = T.trailWidth * 1.2; o.cover = 0.3; o.core = 0.2; o.seed = i * 0.4; o.param = 1;
      fx.stroke(this.line, SEG, o, tail);
      o.style = RibbonStyle.Line; o.color = r.col; o.intensity = I * 1.4; o.alpha = 0.7 * amt; o.alpha1 = 0;
      o.width = T.trailWidth; o.width1 = T.trailWidth * 0.3; o.cover = 0.4; o.core = 0.4;
      fx.stroke(this.line, SEG, o, tail);
    }
    for (let n = r.emberE.take(16 * amt * r.scale, dt, 4); n > 0; n--) {
      const side = n & 1 ? 1 : -1, p = r.at(side * hx, hy, hz, this.p);
      const d = this.d.copy(r.B).multiplyScalar(fx.range(6, 12)).addScaledVector(r.R, side * fx.range(0.5, 2.5)).addScaledVector(r.U, fx.jit(0.8));
      this.emitSpark(r, p, d.x, d.y, d.z, 0.95, r.col, r.col1, 0.035, fx.range(0.15, 0.3), fx.random() * dt);
    }
  }

  private scrape(r: Rig, dt: number) {
    const T = tuning.feelFx, fx = this.fx, st = r.v.state, h = st.kart?.ext?.handling;
    const touching = (h?.wallTime ?? 0) > 0;
    if (touching && r.wallAge > 0.05) {
      const w = this.w.race?.track.wallAt(r.v.root.position, 1.3)?.normal;
      const l = w ? Math.hypot(w.x, w.z) : 0;
      if (w && l > 1e-3) { r.wn.x = w.x / l; r.wn.z = w.z / l; r.wallAge = 0; } else if (r.wallAge < 0.3) r.wallAge = 0;
    }
    const known = (r.wn.x !== 0 || r.wn.z !== 0) && (h ? touching && r.wallAge < 0.3 : r.wallAge < 0.5) && st.mode === 'ground' && r.speed > 6;
    r.scrape = damp(r.scrape, known ? 1 : 0, known ? 12 : 6, dt);
    if (r.scrape < 0.1) return;
    const { x: nx, z: nz } = r.wn;
    const g = r.scrape * clamp((r.speed - 5) / 15, 0, 1.2) * (1 - Math.abs(r.F.x * nx + r.F.z * nz) * 0.7);
    if (g < 0.08) return;
    const at = this.touch(r, nx, nz, this.q), c = r.carry(7, 0.7), s = g * r.scale;
    for (let n = r.sparkE.take(T.scrapeSparks * s, dt, 16); n > 0; n--) {
      const o = fx.range(1, 4.5), back = fx.range(3, 11), heavy = fx.random() < 0.12;
      this.emitSpark(r, at, nx * o - r.F.x * back, fx.range(0.5, 6), nz * o - r.F.z * back, c, fx.random() < 0.3 ? HOT : WARM, RED, heavy ? 0.06 : fx.range(0.03, 0.045), heavy ? fx.range(0.7, 1.1) : fx.range(0.3, 0.7), fx.random() * dt);
    }
    for (let n = r.smokeE.take(T.scrapeSmoke * s, dt, 2); n > 0; n--) this.emitSmoke(r, at, nx * 1.2, 0.7, nz * 1.2, c, 0.3, 1.0, 0.6, DUST, T.smokeAlpha * 0.8, 0.7);
  }

  // ---- camera-relative ----

  private clearAir() { for (let i = 0; i < MAX_AIR; i++) this.air[i * 6 + 4] = 0; }

  lateUpdate() {
    const T = tuning.feelFx, cam = this.w.camera, r = this.rigs.get(this.w.focus), S = this.screen.s;
    const cf = this.w.services?.get<CameraFxLike>('cameraFx');
    cam.updateMatrixWorld();
    const eye = this.q.setFromMatrixPosition(cam.matrixWorld);
    const cp = cf?.pose?.pos;
    // Another camera is in charge when the view leaves the chase pose.
    const chasing = !!r && r.scale > 0 && cam.isPerspectiveCamera && !cf?.lookBack && eye.distanceToSquared(r.pos) < 400 && (!cp || Math.hypot(cp.x - eye.x, cp.y - eye.y, cp.z - eye.z) < 2);
    const F = (this.cf = cf?.feel), struck = this.sync.track(F, this.comfort);
    if (!r || !chasing) { S.blur = S.vignette = S.contrast = S.desat = S.shade = S.smear = S.bias = 0; this.airK = 0; return; }
    const { motion, pulse, reduced } = this.comfort;
    if (struck > 0) this.env.impact(struck, T, true);
    const dt = this.dt;
    // Launchers outrun any boost, but the camera reports them as cruising.
    this.launch = damp(this.launch, r.flight > 0 ? 1 : 0, r.flight > 0 ? 6 : 3, dt);
    const glide = clamp(r.v.state.glide, 0, 1);
    if (cf) this.speedFx = cf.speedFx;
    else {
      const c = tuning.camera, goal = Math.max(c.speedFxCruise * ss(r.v.state.speed01, c.speedFxStart, 1), r.boost * 0.85) * motion;
      this.speedFx = damp(this.speedFx, goal, goal > this.speedFx ? 8 : 2, dt);
    }
    const lift = T.launchFx * this.launch;
    const sfx = Math.max(this.speedFx, lift * motion * (F ? 1.3 : 1));
    const linked = !!F && this.comfort.kick > 0;
    const surgeRaw = linked ? F!.surge * T.camSurge : this.env.surge;
    const surge = surgeRaw * motion;
    const th = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), tw = th * cam.aspect;

    // Focus of expansion, held near the middle.
    const f = this.d.copy(r.F).transformDirection(cam.matrixWorldInverse);
    const fz = Math.max(0.3, -f.z);
    const span = 0.35 + 0.2 * Math.abs(F?.drift ?? 0);
    const fxu = 0.5 + 0.5 * clamp(f.x / fz / tw, -span, span), fyu = 0.5 + 0.5 * clamp(f.y / fz / th, -0.1, 0.5 - 0.2 * this.launch);
    const snap = cf?.cut || S.time === 0;
    S.focusX = snap ? fxu : damp(S.focusX, fxu, 8, dt); S.focusY = snap ? fyu : damp(S.focusY, fyu, 8, dt);

    const kp = r.at(0, 0.5 + 0.6 * glide, 0, this.p).applyMatrix4(cam.matrixWorldInverse);
    const kd = Math.max(0.5, -kp.z);
    S.kartX = 0.5 + (0.5 * kp.x) / kd / tw; S.kartY = 0.5 + (0.5 * kp.y) / kd / th;
    // Cover the deployed wings too.
    const tips = r.v.anchors.gliderTips, wing = glide * Math.max(0, (tips ? Math.abs(tips[0][0]) : 1.5) + 0.3 - T.kartGuard);
    S.kartR = (T.kartGuard * Math.max(1, r.halfW / 0.8) + wing) / kd / th; S.kartDepth = kd;

    const raw = motion > 0 ? clamp(sfx / motion, 0, 1) : 0;
    const hot = (F ? ss(raw, 0.5, 1) : ss(raw, 0.35, 0.9)) * motion;
    const gain = F ? T.camBlurScale : 1;
    S.blur = (F && linked ? syncedBlur(sfx, F, this.comfort) : blurFor(sfx, this.env.surge, motion) * gain) * lerp(1, T.glideFx, glide);
    S.inner = T.blurInner - 0.06 * surge; S.outer = T.blurOuter; S.far = T.blurFar; S.streak = T.blurStreak;
    const beat = !!F && this.comfort.shake > 0;
    const pk = pulse * (beat ? T.camPulseScale : 1);
    const hit = this.env.pulse() * pk;
    S.vignette = T.vignette * (hot + 0.6 * surge) * gain;
    S.desat = T.pulseDesat * hit;
    S.contrast = 0.3 * hit;
    S.shade = 0.15 * hit;
    S.dirX = this.sync.dirX; S.dirY = this.sync.dirY;
    S.bias = beat && hit > 0 ? T.camImpactBias : 0;
    S.smear = beat ? T.camImpactSmear * F!.impact * motion * Math.min(1, hit * 3) : 0;
    if (!reduced && motion > 0) S.blur *= 1 - Math.min(1, Math.max(hit, beat ? F!.crash : 0));
    S.time = this.time + 0.001;

    if (dt > 0) {
      const o0 = F ? 0.15 : 0;
      const want = motion * (F ? T.camAirScale : 1) * clamp(T.airCruise * ss(raw, 0.15 + o0, 0.35 + o0) + (1 - T.airCruise) * ss(raw, 0.35 + o0, 0.8 + o0) + surgeRaw * 0.5, 0, 1.3) * lerp(ss(-f.z, 0.6, 0.9), 1, this.launch);
      this.airK = damp(this.airK, want * (1 - Math.min(1, hit * 2)), want > this.airK ? 8 : hit > 0 ? 20 : 4, dt);
      if (this.airK > 0.03) this.streaks(r, dt, th, tw);
    }
  }

  /** World-anchored filaments of air that rush past the edges of the view. */
  private streaks(r: Rig, dt: number, th: number, tw: number) {
    const T = tuning.feelFx, fx = this.fx, cam = this.w.camera, A = this.air, o = this.stroke, night = fx.light.night;
    const n = Math.min(MAX_AIR, Math.round(T.airCount * Math.min(1, Math.max(0.5, fx.density))));
    const len = T.airLength * clamp(r.speed / 30, 0.6, 1.4) * (0.7 + 0.5 * this.airK);
    // Above normal speeds, carry the filaments along so they don't blink past in a few frames.
    const tow = Math.max(0, r.speed - 45) * dt, low = r.v.state.mode === 'ground' || r.v.state.mode === 'water';
    for (let i = 0; i < n; i++) {
      const j = i * 6;
      A[j + 3] += dt;
      if (tow > 0) { A[j] += r.F.x * tow; A[j + 1] += r.F.y * tow; A[j + 2] += r.F.z * tow; }
      let depth = A[j + 4] > 0 ? -this.p.set(A[j], A[j + 1], A[j + 2]).applyMatrix4(cam.matrixWorldInverse).z : 0;
      if (A[j + 4] <= 0 || A[j + 3] > A[j + 4] || depth < 1.5) {
        // Seed ahead of the camera around the rim of the view, mostly at the sides.
        const seed = this.time * 7.3 + i * 3.1;
        const lift = (hash(seed) - 0.6) * 1.5, ang = i & 1 ? lift : Math.PI - lift;
        const rad = 0.62 + 0.4 * hash(seed + 2);
        depth = 14 + 16 * hash(seed + 3);
        const p = this.p.set(Math.cos(ang) * rad * tw * depth, Math.sin(ang) * rad * th * depth * 1.1, -depth).applyMatrix4(cam.matrixWorld);
        if (low && p.y < r.floor + 0.3) p.y = r.floor + 0.3 + hash(seed + 4);
        A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = A[j + 4] > 0 ? 0 : hash(i) * 0.3; A[j + 4] = 0.5 + 0.4 * hash(seed + 5); A[j + 5] = hash(seed + 6);
      }
      const u = A[j + 3] / A[j + 4], sd = A[j + 5];
      if (sd > 0.35 + 0.65 * this.airK) continue;
      // Fade filaments that drift toward the middle of the view.
      const v = this.p.set(A[j], A[j + 1], A[j + 2]).applyMatrix4(cam.matrixWorldInverse);
      const rim = Math.hypot(v.x / depth / tw, v.y / depth / th);
      const a = T.airAlpha * Math.min(1, this.airK) * Math.sin(Math.PI * clamp(u, 0, 1)) * ss(rim, 0.5, 0.75) * (0.5 + 0.5 * hash(sd * 91));
      if (a < 0.01) continue;
      const L = len * (0.6 + 0.8 * hash(sd * 37));
      for (let m = 0; m < 4; m++) {
        const s = (m / 3 - 0.5) * L;
        this.line[m * 3] = A[j] + r.F.x * s; this.line[m * 3 + 1] = A[j + 1] + r.F.y * s; this.line[m * 3 + 2] = A[j + 2] + r.F.z * s;
      }
      o.style = RibbonStyle.Rush; o.color = AIR; o.intensity = 2.1 - night * 1.2; o.alpha = o.alpha1 = a;
      o.width = o.width1 = T.airWidth * th * Math.max(4, depth) * (0.7 + 0.8 * hash(sd * 13)); o.cover = 0.25; o.core = 0.3; o.seed = sd; o.param = 1;
      fx.stroke(this.line, 4, o, taper);
    }
  }

  dispose() {
    if (this.post?.overlay === this.screen) this.post.overlay = null;
    this.post = null;
    this.screen.dispose();
    this.light.dispose();
    releaseFx(this.fx);
  }
}
