import * as THREE from 'three';
import { clamp, damp } from '../../../core/math';
import type { TimedSimEvent } from '../../../sim/events';
import type { BoostSource } from '../../../sim/types';
import type { VehicleView } from '../../../vehicles/core/types';
import type { FxInstance, FxWorld } from '../core/types';
import { Emitter, FxLight, RibbonStyle, Shape, releaseFx, useFx, type FxKit, type ParticleInit } from '../lib';
import { TIERS, boostLook, type BoostLook } from './looks';

const SMOKE = new THREE.Color(0.62, 0.62, 0.64), SOOT = new THREE.Color(0.09, 0.09, 0.09);
const AIR = new THREE.Color(0.8, 0.9, 1.0), WARM = new THREE.Color(1.0, 0.82, 0.55), VAPOUR = new THREE.Color(0.85, 0.86, 0.88);
const MINT = new THREE.Color(0.45, 0.85, 0.75);
const ARC_N = 15, PATH_N = 48, SNAP = 0.1;

export class DriveFx implements FxInstance {
  readonly fx: FxKit;
  private karts = new Map<number, KartFx>();
  private list: KartFx[] = [];
  private queue: TimedSimEvent[] = [];
  private lights: FxLight[];
  private ranked: KartFx[] = [];

  constructor(readonly w: FxWorld) {
    this.fx = useFx(w);
    const n = [1, 2, 3, 4][w.quality?.level ?? 1] ?? 2;
    this.lights = Array.from({ length: n }, () => new FxLight(w.light, 6));
    w.on((e) => {
      switch (e.type) {
        case 'driftLevel': case 'boost': case 'rocketStart': case 'trick': case 'slipstream': case 'respawn': case 'driftEnd':
          this.queue.push(e);
          break;
        default: break;
      }
    });
  }

  update(dt: number) {
    dt = Math.min(dt, 0.1);
    const vs = this.w.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v) continue;
      let k = this.karts.get(v.id);
      if (!k) { k = new KartFx(v, this.fx); this.karts.set(v.id, k); this.list.push(k); }
      k.read(dt, v.id === this.w.focus);
    }
    for (let i = 0; i < this.queue.length; i++) {
      const e = this.queue[i];
      this.karts.get((e as { kart: number }).kart)?.event(e);
    }
    this.queue.length = 0;
    if (dt <= 0) return;
    for (const k of this.list) { k.crowd = this.crowd; k.update(dt); }
    this.light();
    this.pending = true;
  }

  private pending = false;
  /** Screen-edge streaks are placed after the camera has moved. */
  lateUpdate() {
    if (!this.pending) return;
    this.pending = false;
    for (const k of this.list) if (k.focus && k.scale > 0) k.streaks();
  }

  private crowd = 1;
  /** Fewer particles each when many karts are emitting at once, and lights for the nearest. */
  private light() {
    const r = this.ranked; r.length = 0;
    let active = 0;
    for (const k of this.list) { if (k.power > 0.05) { active++; if (k.dist < 45) r.push(k); } }
    this.crowd = active > 4 ? Math.max(0.45, 4 / active) : 1;
    r.sort(byDist);
    for (let i = 0; i < this.lights.length; i++) {
      const k = r[i];
      // Foam on water catches a low light far more than asphalt does.
      if (k) this.lights[i].set(k.lightPos, k.lightCol, k.power * (2 + 2 * this.w.light.night) * (k.v.state.mode === 'water' ? 0.12 : 1), this.fx.rich ? 6 : 5);
      else this.lights[i].off();
    }
  }

  dispose() {
    for (const k of this.list) k.dispose();
    for (const l of this.lights) l.dispose();
    releaseFx(this.fx);
  }
}
const byDist = (a: KartFx, b: KartFx) => a.dist - b.dist;

class KartFx {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  /** Body axes: right, up, back. */
  readonly R = new THREE.Vector3(); readonly U = new THREE.Vector3(); readonly B = new THREE.Vector3();
  /** Unit travel direction. */
  readonly F = new THREE.Vector3(0, 0, -1);
  readonly m = new THREE.Matrix4();
  dist = 0; scale = 0; crowd = 1; focus = false; floor = 0; speed = 0;
  power = 0; readonly lightPos = new THREE.Vector3(); readonly lightCol = new THREE.Color();

  private prev = new THREE.Vector3();
  private first = true;
  private frame: number;
  private p = new THREE.Vector3(); private q = new THREE.Vector3(); private d = new THREE.Vector3();
  private toEye = new THREE.Vector3();

  private sparkE = new Emitter(); private wispE = new Emitter();
  private emberE = new Emitter();

  private lifted = 0; private grow = 0; private driftT = 0; private level = 0; private flare = 0; private flicker = 1;
  private src: BoostSource = 'drift'; private srcLevel = 0; private pop = 0; private jet = 0;
  private look: BoostLook = boostLook('other');
  private trickT = -1; private trickDir = 1; private stallT = 0; private stallNext = 0;
  private slipOn = false; private slip = 0; private air = 0;
  private arc = new Float32Array(ARC_N * 3); private arcJ = new Float32Array(ARC_N); private arcNext = 0;
  private line = new Float32Array(12 * 3);
  /** World-space history of each rear contact patch: x, y, z, time. Newest first. */
  private path = [new Float32Array(PATH_N * 4), new Float32Array(PATH_N * 4)]; private pathN = 0;
  /** Seconds into the pull toward the exhausts after a release, or -1. */
  private snapT = -1; private snapLevel = 0; private pull = 0; private held: [BoostSource, number, number] | null = null;
  private kick = 0; private kickT = 9;
  private goal = new THREE.Vector3();
  private time = 0;
  private s: ParticleInit = { x: 0, y: 0, z: 0, shape: Shape.Ember, vx: 0, vy: 0, vz: 0, cx: 0, cy: 0, cz: 0, carryDecay: 0, carryStretch: 0.08, cover: 0.8, core: 0.6, param: 0, life: 1, size: 0.05, stretch: 0.04, maxStretch: 0.7, color: WARM, color1: WARM, intensity: 6, floor: 0, drag: 1.2, gravity: 9.8, turb: 0, bounce: 0.4, age: 0 };

  constructor(readonly v: VehicleView, readonly fx: FxKit) {
    this.frame = fx.frame();
    this.time = v.state.seed * 3.1;
  }

  at(x: number, y: number, z: number, o = this.p) { return o.set(x, y, z).applyMatrix4(this.m); }
  dir(x: number, y: number, z: number, o = this.d) { return o.set(0, 0, 0).addScaledVector(this.R, x).addScaledVector(this.U, y).addScaledVector(this.B, z); }

  read(dt: number, focus: boolean) {
    const v = this.v, st = v.state;
    // Recover the body frame (includes roll) from three probes.
    v.toWorld(O, this.pos); v.toWorld(PX, this.R).sub(this.pos); v.toWorld(PY, this.U).sub(this.pos);
    this.B.crossVectors(this.R, this.U).normalize();
    this.R.normalize(); this.U.normalize();
    this.m.makeBasis(this.R, this.U, this.B).setPosition(this.pos);
    const base = v.root.position;
    this.focus = focus;
    const kv = st.kart?.vel;
    if (this.first || base.distanceToSquared(this.prev) > 100) {
      this.pathN = 0;
      this.prev.copy(base); this.first = false;
      if (dt > 0 && !kv) this.vel.copy(this.B).multiplyScalar(-st.speed);
    }
    if (kv && (Math.abs(kv.x) + Math.abs(kv.y) + Math.abs(kv.z) > 0.01 || Math.abs(st.speed) < 0.5)) {
      this.vel.set(kv.x, kv.y, kv.z);
      // Scripted and some sim states omit vertical speed.
      if (kv.y === 0 && dt > 0) this.vel.y = clamp((base.y - this.prev.y) / dt, -20, 20);
    } else if (dt > 0 && base.distanceToSquared(this.prev) > 0) this.vel.subVectors(base, this.prev).divideScalar(dt);
    this.prev.copy(base);
    this.speed = this.vel.length();
    if (this.speed > 2) this.F.copy(this.vel).divideScalar(this.speed); else this.F.copy(this.B).negate();
    this.fx.setFrame(this.frame, this.vel);
    this.floor = st.airborne || st.mode !== 'ground' ? st.kart?.groundY ?? this.fx.ground(base, base.y) : base.y;
    this.dist = focus ? 0 : this.fx.cam.distanceTo(base);
    const gone = v.carry.active || st.mode === 'respawn' || !v.root.visible;
    this.scale = gone ? 0 : focus ? Math.max(0.6, this.fx.density) : this.fx.visible(base, 6) ? this.fx.lod(base, 16, 100) : 0;
  }

  event(e: TimedSimEvent) {
    switch (e.type) {
      case 'slipstream': this.slipOn = e.active; return;
      case 'respawn': this.first = true; this.trickT = -1; this.stallT = 0; this.pop = this.flare = 0; this.snapT = -1; this.held = null; this.level = 0; return;
      default: break;
    }
    if (e.type === 'boost' && e.source !== 'coins') { this.src = e.source; this.srcLevel = e.level ?? 0; }
    if (this.scale <= 0) return;
    switch (e.type) {
      case 'driftLevel': if (e.level > 0) this.tierUp(e.level); break;
      case 'boost':
        if (e.source === 'coins') this.coinPuff();
        else if (e.source === 'drift' && (this.snapT >= 0 || this.level > 0)) {
          // Hold the jets while the charge is drawn into the exhausts.
          if (this.snapT < 0) this.shed(e.level || this.level);
          this.held = [e.source, e.level ?? 0, e.duration];
        } else this.ignite(e.source, e.level ?? 0, e.duration);
        break;
      case 'driftEnd': if (e.level > 0) this.shed(e.level); break;
      case 'rocketStart': if (e.quality === 'burnout') { this.stallT = this.v.state.kart?.ext?.handling?.stallTime || 1.4; this.stallNext = 0; } else this.jumpStart(e.quality === 'perfect' ? 1 : 0.65); break;
      case 'trick': this.trick(); break;
      default: break;
    }
  }

  // ---- spawning helpers ----

  /** Spark from p with body-space velocity, carried at `c` of kart velocity. */
  private spark(p: THREE.Vector3, x: number, y: number, z: number, c: number, col: THREE.Color, col1: THREE.Color, life: number, size: number, stretch: number, power: number, age = 0) {
    const s = this.s, v = this.vel, d = this.dir(x, y, z);
    s.x = p.x - v.x * age; s.y = p.y - v.y * age; s.z = p.z - v.z * age; s.age = age;
    s.vx = d.x; s.vy = d.y; s.vz = d.z;
    if (this.speed > 30) c = 1 - ((1 - c) * 30) / this.speed;
    s.cx = v.x * c; s.cy = v.y * c; s.cz = v.z * c; s.carryDecay = 1.2;
    s.color = col; s.color1 = col1; s.life = life; s.size = size; s.stretch = stretch; s.intensity = power;
    s.floor = this.floor;
    // Tier sparks keep their full colour; only the head runs toward white.
    const cue = col === TIERS[1].color || col === TIERS[2].color || col === TIERS[3].color;
    s.param = cue ? 1 : 0; s.core = cue ? 0.8 : 0.6; s.cover = cue ? 0.9 : 0.8;
    this.fx.spawn(s);
    s.gravity = 9.8; s.turb = 0; s.bounce = 0.4; s.drag = 1.2;
  }
  private puff(p: THREE.Vector3, vx: number, vy: number, vz: number, c: number, o: Partial<ParticleInit>) {
    const v = this.vel;
    this.fx.spawn({ shape: Shape.Smoke, x: p.x, y: p.y, z: p.z, vx, vy, vz, cx: v.x * c, cy: v.y * c, cz: v.z * c, carryDecay: 1.5, color: SMOKE, ...o });
  }
  private wheel(i: number, y = 0.06, dz = 0.12, o = this.p) {
    const w = this.v.anchors.wheels[2 + i];
    return this.at(w[0] + (i ? 0.04 : -0.04), w[1] + y, w[2] + dz, o);
  }
  private exhaust(i: number, o = this.p) { const e = this.v.anchors.exhausts[i]; return e ? this.at(e[0], e[1], e[2], o) : this.at(i ? 0.2 : -0.2, 0.35, 1, o); }
  private get nEx() { return Math.min(4, this.v.anchors.exhausts.length || 2); }

  // ---- one-shots ----

  private tierUp(l: number) {
    const T = TIERS[l], fx = this.fx, s = this.scale;
    this.flare = 1;
    for (let i = 0; i < 2; i++) {
      const p = this.wheel(i, 0.06, 0.16), side = i ? 1 : -1;
      const n = fx.count((8 + l * 16) * s);
      for (let j = 0; j < n; j++) this.spark(p, side * fx.range(-0.5, 4 + l), fx.range(0.5, 3.5 + l), fx.range(0, 5), 0.94, T.color, T.tail, fx.range(0.2, 0.5), T.size * fx.range(0.8, 1.6), fx.range(0.03, 0.07), fx.range(3, 6));
      fx.spawn({ shape: Shape.Flash, x: p.x, y: p.y + 0.04, z: p.z, frame: this.frame, color: T.color, intensity: 3, size: 0.5 + l * 0.12, life: 0.14, cover: 0.6, core: 0.7, param: 1 });
    }
  }

  private shed(l: number) {
    if (this.snapT >= 0) return;
    this.snapT = 0; this.snapLevel = clamp(l, 1, 3);
  }

  private ignite(src: BoostSource, lvl: number, dur: number) {
    const L = boostLook(src, lvl), fx = this.fx, s = this.scale;
    const tierK = src === 'drift' ? clamp(lvl, 1, 3) : 0;
    const k = src === 'slipstream' ? 0.5 : tierK ? 0.4 + tierK * 0.4 : clamp(0.6 + dur * 0.25, 0.7, 1.2);
    this.pop = Math.max(this.pop, k); this.look = L; this.jet = Math.max(this.jet, 0.7);
    this.kick = k; this.kickT = 0;
    const T = tierK ? TIERS[tierK] : null;
    for (let i = 0; i < this.nEx; i++) {
      const p = this.exhaust(i);
      fx.spawn({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, frame: this.frame, color: T?.color ?? L.color, intensity: 2.5 + k, size: 0.35 + 0.4 * k, size1: 0.45 + 0.5 * k, life: 0.12, cover: 0.3, core: 0.8 });
      for (let n = fx.count((tierK ? 6 + tierK * tierK * 4.5 : 10 * k) * s); n > 0; n--) {
        const sp = 1.5 + k * 2.2;
        this.spark(p, fx.jit(sp), fx.jit(sp * 0.7) + 0.6, fx.range(3, 9), 0.95, T?.color ?? L.color, T?.tail ?? L.sheath, fx.range(0.15, 0.25 + 0.2 * k), fx.range(0.035, 0.07), fx.range(0.03, 0.07), fx.range(6, 11));
      }
    }
  }

  private coinPuff() {
    for (let i = 0; i < this.nEx; i++) {
      const p = this.exhaust(i), d = this.dir(0, 0.4, 2.5);
      this.puff(p, d.x, d.y, d.z, 0.92, { shape: Shape.Smoke, color: SMOKE, fadeIn: 0.15, glow: MINT, glowI: 0.3, alpha: 0.28, size: 0.2, size1: 0.6, life: 0.4 });
      const v = this.vel;
      this.fx.spawn({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, cx: v.x, cy: v.y, cz: v.z, color: MINT, intensity: 3, size: 0.5, life: 0.18, cover: 0.6 });
    }
  }

  private jumpStart(k: number) {
    const fx = this.fx, s = this.scale, L = boostLook('start');
    this.pop = Math.max(this.pop, 1.1 * k);
    for (let i = 0; i < this.nEx; i++) {
      const p = this.exhaust(i);
      const side = i % 2 ? 1 : -1;
      for (let n = fx.count(24 * k * s); n > 0; n--) this.spark(p, side * fx.range(0.5, 5), fx.range(-0.5, 3.5), fx.range(3, 8), 0.9, L.color, L.sheath, fx.range(0.25, 0.5), fx.range(0.04, 0.075), fx.range(0.03, 0.06), 8);
    }
  }

  private sputter(k: number) {
    const fx = this.fx, i = Math.floor(fx.random() * this.nEx), p = this.exhaust(i, this.q);
    const L = boostLook('start');
    fx.spawn({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, frame: this.frame, color: L.color, intensity: 4 * k, size: 0.8, life: 0.12, cover: 0.6 });
    const ax = this.dir(0, 0.15, 0.6 * k);
    fx.spawn({ shape: Shape.Plume, x: p.x, y: p.y, z: p.z, ax: ax.x, ay: ax.y, az: ax.z, frame: this.frame, color: L.color, glow: L.sheath, glowI: 4, intensity: 4, size: 0.5, life: 0.12, param: 2, cover: 0.5 });
    const sx = Math.sign(this.v.anchors.exhausts[i]?.[0] ?? 1) || 1;
    for (let n = 0; n < 3; n++) {
      const d = this.dir(sx * fx.range(0.5, 2.2), fx.range(0.8, 2.2), fx.range(0.8, 2.2));
      this.puff(p, d.x, d.y, d.z, 0.6, { color: SOOT, alpha: 0.75, size: 0.25, size1: 1.0 + k * 0.3, life: fx.range(0.9, 1.3), gravity: -1.2, fadeIn: 0.05, glow: SMOKE, glowI: 0.15 * fx.light.night });
    }
    for (let n = fx.count(6 * k * this.scale); n > 0; n--) this.spark(p, fx.jit(2), fx.range(0, 3), fx.range(2, 5), 0.8, L.color, L.tail, 0.3, 0.045, 0.03, 7);
  }

  private trick() {
    const st = this.v.state;
    this.trickT = 0;
    this.trickDir = st.kart?.ext?.handling?.trickDir || Math.sign(st.steer) || 1;
  }

  // ---- continuous ----

  update(dt: number) {
    this.time += dt;
    const st = this.v.state;
    this.flare = damp(this.flare, 0, 6, dt);
    this.pop = damp(this.pop, 0, 7, dt);
    this.power = 0;
    if (this.scale <= 0) {
      this.snapT = -1; this.held = null; this.level = 0; this.pathN = 0;
      this.jet = this.slip = this.air = 0; this.trickT = -1; this.stallT = 0; this.driftT = 0;
      return;
    }
    const k = st.kart;
    this.drift(dt, k ? k.drift.active : st.drift > 0.5);
    if (this.snapT >= 0) this.snap(dt);
    this.boost(dt);
    this.wind(dt);
    if (this.trickT >= 0) this.tricking(dt);
    if (this.stallT > 0) {
      this.stallT -= dt; this.stallNext -= dt;
      if (this.stallNext <= 0 && this.stallT > 0) { this.sputter(0.6 + Math.min(0.6, this.stallT * 0.5)); this.stallNext = this.fx.range(0.22, 0.42); }
    }
  }

  private drift(dt: number, on: boolean) {
    const st = this.v.state, fx = this.fx, k = st.kart;
    const grounded = !st.airborne && st.mode !== 'air' && st.mode !== 'glide' && !(k?.drift.hopping);
    this.lifted = grounded ? 0 : this.lifted + dt;
    // Ride through brief hops so a charged drift does not flicker.
    const lvl = on && (grounded || (this.level > 0 && this.lifted < 0.25)) ? clamp(Math.round(k ? k.drift.level : st.driftLevel), 0, 3) : 0;
    this.driftT = on ? this.driftT + dt : 0;
    const s = this.scale * (this.focus ? 1 : this.crowd);
    const water = st.mode === 'water';

    if (on && grounded && lvl === 0 && !water) {
      const f: number = k?.ext?.handling?.chargeFrac ?? Math.min(1, this.driftT / 1.1);
      for (let n = this.wispE.take((8 + 22 * f) * s, dt); n > 0; n--) {
        const i = n & 1, side = i ? 1 : -1, p = this.wheel(i, 0.12, 0.15);
        // A few stray sparks as the charge builds; the surface plugin owns tyre smoke.
        if (f > 0.4 && fx.random() < f * 0.6) this.spark(p, side * fx.range(0.5, 2), fx.range(0.5, 1.5), fx.range(2, 4), 0.85, TIERS[1].color, TIERS[1].tail, 0.15, 0.035, 0.025, 4);
      }
    }

    // Scripted states release without an event.
    if (!k && !on && this.level > 0 && this.snapT < 0) this.shed(this.level);
    this.grow = lvl === this.level || (lvl > this.level && this.level >= 2) ? damp(this.grow, 1, 10, dt) : 0.2;
    this.level = lvl;
    if (lvl === 0) { if (this.snapT < 0) this.pathN = 0; return; }
    this.record();

    const T = TIERS[lvl];
    this.flicker = damp(this.flicker, fx.range(0.6, 1.4), 30, dt);
    // Outward throw: the tail slides to the outside of the turn.
    const out = st.driftDir || 1; // +1 = drifting left, outside is +X
    const boostF = 1 + this.flare * 0.6;
    const far = this.focus ? 1 : 1.15 + clamp((this.dist - 10) / 30, 0, 1);

    // Tier 1 comes in irregular clusters; the others surge gently.
    const gate = lvl === 1 ? (Math.sin(this.time * 17) + Math.sin(this.time * 7.3) > -0.6 ? 1.25 : 0.7) : 1 + 0.2 * Math.sin(this.time * 13) + 0.15 * Math.sin(this.time * 5.3);
    const night = fx.light.night, rich = fx.rich ? (this.focus ? 1.5 - 0.4 * night : 1) : 0;
    // A few more streaks in daylight, where they are harder to see.
    const day = (lvl === 1 ? 1.25 - 0.3 * night : 1) * (fx.rich || lvl === 1 ? 1 : 0.8);
    for (let n = this.sparkE.take(T.rate * day * (rich || 1) * gate * s * boostF * (this.focus ? 1 : 0.6), dt, rich ? 48 : 32); n > 0; n--) {
      const i = fx.random() < 0.5 + out * 0.12 ? 1 : 0, side = i ? 1 : -1;
      const p = this.wheel(i, 0.05, 0.18);
      const kind = fx.random(), heavy = kind < 0.12, curving = kind > 0.7;
      const sp = T.speed * (0.45 + 1.1 * fx.random() ** 1.2);
      // A fan leaving the contact point, leaning with the slide. Surge throws wider and lower.
      const fan = lvl === 3 ? fx.range(0.2, 1.3) : fx.range(-0.15, 1);
      const x = side * sp * (0.15 + 0.85 * fan) - out * 0.8 * Math.min(1, this.speed / 20);
      const y = fx.range(0.15, 1.1) * T.lift * (1.2 - fan * 0.5);
      const z = sp * fx.range(0.6, 1.2);
      let life = T.life * fx.range(0.5, 1.2);
      if (curving) { this.s.gravity = 16; this.s.turb = 8; this.s.bounce = 0.65; this.s.drag = 0.6; life *= 1.3; }
      const size = T.size * far * (heavy ? 1.4 : fx.range(0.8, 1.2)) * (rich ? 0.85 : 1);
      this.spark(p, x, y, z, 0.97, T.color, T.tail, life, size, T.stretch * fx.range(0.6, 1.5) * (rich ? 0.9 : 1), T.power * fx.range(0.7, 1.4), fx.random() * dt);
    }

    const lit = !!fx.rich?.lit;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, p = this.wheel(i, 0.06, 0.18);
      const fl = clamp(this.flicker, 0.85, 1.15);
      fx.draw({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, color: T.color, intensity: 3 * fl + this.flare * 2, size: T.halo * far * (0.85 + 0.25 * fl) * (fx.rich || lvl === 1 ? 1 : 0.8), cover: 0.7, core: 0.7, push: 1, param: 1 });
      if (!water && st.mode !== 'rail') {
        // A small pool of the tier's colour around each contact patch.
        const g = this.wheel(i, 0.03, 0.3, this.q).addScaledVector(this.R, side * 0.08);
        fx.draw({ shape: Shape.Glow, x: g.x, y: g.y, z: g.z, nx: this.U.x, ny: this.U.y, nz: this.U.z, color: T.color, intensity: (0.9 + 0.3 * night) * fl + this.flare * 0.6, alpha: lit ? 0.5 - 0.15 * night : 0.75, size: T.pool * (lit ? 1 : 0.8), cover: 0.35, core: 0, param: -3.5 });
        if (lit && (this.focus || this.dist < 20)) fx.rich!.spill(g.addScaledVector(this.U, 0.25), T.color, (0.7 + lvl * 0.15) * fl + this.flare, 2.2);
      }
      if (lvl >= 2 && (s > 0.2 || this.focus)) this.streamer(i, side, lvl, out);
    }
    if (lvl === 3) this.surgeArc(dt);

    // On the rich tier the per-wheel pools carry the light.
    if (lit) return;
    this.power = (0.25 + lvl * 0.12) * this.flicker + this.flare * 0.5;
    this.lightCol.copy(T.color);
    this.at(0, 0.4, 1.6, this.lightPos);
  }

  /** Remember where each rear tyre has been. */
  private record() {
    for (let i = 0; i < 2; i++) {
      const h = this.path[i], p = this.wheel(i, 0.05, 0.15);
      h.copyWithin(4, 0, (PATH_N - 1) * 4);
      h[0] = p.x; h[1] = p.y; h[2] = p.z; h[3] = this.time;
    }
    this.pathN = Math.min(PATH_N, this.pathN + 1);
  }

  /** Point `d` metres back along tyre i's path, continuing straight past the oldest sample. */
  private along(i: number, d: number, o: THREE.Vector3) {
    const h = this.path[i];
    const head = this.wheel(i, 0.05, 0.15, o);
    let x = head.x, y = head.y, z = head.z;
    for (let m = 0; m < this.pathN; m++) {
      const j = m * 4, dx = h[j] - x, dy = h[j + 1] - y, dz = h[j + 2] - z, l = Math.hypot(dx, dy, dz);
      if (l > d) return o.set(x + (dx / l) * d, y + (dy / l) * d, z + (dz / l) * d);
      d -= l; x = h[j]; y = h[j + 1]; z = h[j + 2];
    }
    return o.set(x - this.F.x * d, y - this.F.y * d, z - this.F.z * d);
  }

  /** Draw the stored stroke points toward `g` during a release. */
  private gather(n: number, g: THREE.Vector3) {
    if (this.pull <= 0) return;
    for (let m = 0; m < n; m++) {
      const j = m * 3, k = this.pull;
      this.arc[j] += (g.x - this.arc[j]) * k; this.arc[j + 1] += (g.y - this.arc[j + 1]) * k; this.arc[j + 2] += (g.z - this.arc[j + 2]) * k;
    }
  }

  /** One low trail per rear wheel following the path the tyre took. */
  private streamer(i: number, side: number, lvl: number, out: number) {
    const fx = this.fx, T = TIERS[lvl];
    const near = this.focus || this.dist < 14, N = near ? ARC_N : 7;
    const slip = clamp(Math.abs(this.F.dot(this.R)) * 2.2, 0, 1), pace = clamp(this.speed / 25, 0.4, 1.3);
    const wob = Math.sin(this.time * 3.1 + i * 2.3) * 0.5 + Math.sin(this.time * 7.7 + i) * 0.25;
    let len = (lvl === 2 ? 1.7 : 2.1) * (0.6 + 0.4 * pace) * (0.9 + 0.2 * slip) * (1 + wob * 0.1) * this.grow;
    // Sideways axis of the travel direction.
    const rx = -this.F.z, rz = this.F.x;
    const reach = (0.12 + 0.2 * slip) * (1 + wob * 0.35) * (lvl === 2 ? 1 : 1.6);
    // Lengthen whichever trail is foreshortened from the camera.
    const o = this.wheel(i, 0.05, 0.15, this.q);
    const eye = this.toEye.subVectors(o, fx.cam).normalize();
    const fore = Math.abs(eye.dot(this.F));
    len *= 1 + 0.3 * THREE.MathUtils.smoothstep(fore, 0.75, 1);
    for (let m = 0; m < N; m++) {
      const t = m / (N - 1), ph = this.time * 11 - t * 6 + i * 1.7;
      const p = this.along(i, t * len, this.p);
      const x = side * reach * Math.sin(t * 1.8) + out * 0.08 * slip * t + Math.sin(ph) * 0.035 * t;
      const y = 0.04 + (lvl === 2 ? 0.2 : 0.06) * t * t + Math.cos(ph * 0.8) * 0.02 * t;
      this.arc[m * 3] = p.x + rx * x; this.arc[m * 3 + 1] = p.y + y; this.arc[m * 3 + 2] = p.z + rz * x;
    }
    this.gather(N, this.exhaust(Math.min(i, this.nEx - 1), this.goal));
    const w = (lvl === 2 ? 0.3 : 0.36) * (1 - this.pull * 0.5);
    fx.stroke(this.arc, N, { style: RibbonStyle.Charge, color: T.color, intensity: 3.2 + this.pull * 2, width: w * 0.8, width1: w * 1.3, cover: 0.9, core: 0.8, seed: i * 0.37 + 0.1, param: lvl === 2 ? 1 : 1.4 }, tipIn);
  }

  /** Third tier: a steady arc joining the rear wheels under the bumper, swelling about three times a second. */
  private surgeArc(dt: number) {
    const fx = this.fx, T = TIERS[3], w = this.v.anchors.wheels;
    const ph = (this.time * 3) % 1, pulse = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2);
    const hw = Math.abs(w[3][0] - w[2][0]) / 2, z0 = w[2][2] + 0.12, y0 = w[2][1] + 0.07;
    let zb = z0 + 0.3;
    for (const e of this.v.anchors.exhausts) zb = Math.max(zb, e[2] - 0.05);
    zb = Math.min(zb, z0 + 0.5);
    this.arcNext -= dt;
    if (this.arcNext <= 0) { this.arcNext = 0.07; for (let i = 0; i < ARC_N; i++) this.arcJ[i] = fx.jit(1); }
    const near = this.focus || this.dist < 14, N = near ? 11 : 7;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), e = Math.sin(t * Math.PI), c = t * 2 - 1;
      const p = this.at(c * hw, y0 + (0.05 + 0.03 * pulse + this.arcJ[i] * 0.015) * e, z0 + (zb - z0) * Math.sqrt(e));
      this.arc[i * 3] = p.x; this.arc[i * 3 + 1] = p.y; this.arc[i * 3 + 2] = p.z;
    }
    if (this.pull > 0) this.gather(N, this.at(0, this.v.anchors.exhausts[0]?.[1] ?? 0.35, this.v.anchors.exhausts[0]?.[2] ?? 1, this.goal));
    fx.stroke(this.arc, N, { style: RibbonStyle.Bridge, color: T.color, intensity: 2.6 + 1.6 * pulse + this.flare, width: (0.2 + 0.07 * pulse) * (near ? 1 : 1.3), cover: 0.9, core: 0.7 + 0.3 * pulse, seed: 0.3, param: ph }, rootIn);
  }

  /** Pull ribbons and arc into the exhausts, then fire the held boost. */
  private snap(dt: number) {
    this.snapT += dt;
    const l = this.snapLevel, u = Math.min(1, this.snapT / SNAP);
    if (u < 1) {
      this.pull = 0.85 * u * u * (1.6 - 0.6 * u);
      const out = this.v.state.driftDir || 1;
      for (let i = 0; i < 2; i++) {
        if (l >= 2) this.streamer(i, i ? 1 : -1, l, out);
        else {
          // Spark has no ribbon, so a short filament carries the charge across.
          const a = this.wheel(i, 0.05, 0.15, this.q), g = this.exhaust(Math.min(i, this.nEx - 1), this.goal);
          for (let m = 0; m < 6; m++) {
            const t = Math.min(1, u * 0.8 + (m / 5) * 0.4);
            this.p.lerpVectors(a, g, t);
            this.arc[m * 3] = this.p.x; this.arc[m * 3 + 1] = this.p.y; this.arc[m * 3 + 2] = this.p.z;
          }
          this.fx.stroke(this.arc, 6, { style: RibbonStyle.Bridge, color: TIERS[1].color, intensity: 3, width: 0.12, cover: 0.7, core: 0.7 }, taper);
        }
      }
      if (l === 3) this.surgeArc(dt);
      this.pull = 0;
      this.power = 0.4 + l * 0.2; this.lightCol.copy(TIERS[l].color); this.at(0, 0.5, 1.3, this.lightPos);
      return;
    }
    this.snapT = -1; this.pathN = 0;
    const h = this.held; this.held = null;
    if (h) this.ignite(h[0], h[1] || l, h[2]);
  }

  private boost(dt: number) {
    const st = this.v.state, k = st.kart, fx = this.fx;
    let on: boolean;
    if (k) {
      on = k.boost.time > 0 && k.boost.source !== 'coins';
      if (on) { this.srcLevel = k.boost.level ?? (this.src === k.boost.source ? this.srcLevel : 0); this.src = k.boost.source; }
    } else on = st.boost > 0.5;
    if (this.snapT >= 0 && this.src === 'drift') on = false;
    if (on) this.look = boostLook(this.src, this.srcLevel);
    this.jet = damp(this.jet, on ? 1 : 0, on ? 22 : 8, dt);
    this.kickT += dt;
    if (this.jet < 0.04) return;
    const L = this.look, j = this.jet, s = this.scale * (this.focus ? 1 : this.crowd);
    const n = this.nEx, share = n > 2 ? 0.75 : n === 1 ? 1.3 : 1;
    const ease = k && on ? 0.55 + 0.45 * clamp(k.boost.time / 0.3, 0, 1) : 1;
    // Length overshoots on ignition and settles with one small undershoot.
    const over = this.kick * 0.6 * Math.exp(-this.kickT * 9) * Math.cos(this.kickT * 14);
    const gain = 0.9 + 0.2 * clamp(((k?.boost.power ?? 1) - 1) * 2, 0, 1);
    for (let i = 0; i < n; i++) {
      const e = this.v.anchors.exhausts[i];
      const p = this.exhaust(i);
      // Each outlet burns on its own uneven rhythm.
      const fl = 0.92 + 0.07 * Math.sin(this.time * 23 + i * 2) + 0.05 * Math.sin(this.time * 37.7 + i * 5) + fx.jit(0.03);
      const len = L.length * share * j * ease * fl * gain * (1 + over) * (fx.rich ? 0.85 : 1);
      const wid = L.width * share * (0.6 + 0.4 * j) * (1 + Math.max(0, over) * 0.4) * (1.5 - fl * 0.5) * (fx.rich ? 1.15 : 1);
      const side = e ? Math.sign(e[0]) : i ? 1 : -1;
      const a = this.dir(side * 0.06 * len, 0.03 * len, len);
      const I = 3.2 * L.power * j * (1 + this.pop * 0.3) * (fl * 2 - 0.84);
      fx.draw({ shape: Shape.Plume, x: p.x, y: p.y, z: p.z, ax: a.x, ay: a.y, az: a.z, size: wid, color: L.color, glow: L.sheath, glowI: I, intensity: I, param: L.diamonds, seed: i * 0.41 + this.v.id * 0.13, cover: fx.rich ? 0.8 : 0.5, core: fx.rich ? 0.35 : 0.55 });
      fx.draw({ shape: Shape.Glow, x: p.x + a.x * 0.03, y: p.y + a.y * 0.03, z: p.z + a.z * 0.03, size: wid * 0.45, param: 5, color: L.spill, intensity: 0.6, alpha: j * 0.5, cover: 0, core: 0.4, push: 0.5 });
    }
    for (let m = this.emberE.take((fx.rich ? 16 : 14) * j * s, dt); m > 0; m--) {
      const p = this.exhaust(m % n);
      this.spark(p, fx.jit(0.8), fx.jit(0.6), fx.range(6, 10), 0.97, L.color, L.tail, fx.range(0.1, 0.2), 0.03, 0.03, 6, fx.random() * dt);
    }
    const g = this.at(0, 0.03, 1.5, this.q);
    if (!st.airborne && st.mode === 'ground' && !fx.rich?.lit) fx.draw({ shape: Shape.Glow, x: g.x, y: g.y, z: g.z, nx: this.U.x, ny: this.U.y, nz: this.U.z, color: L.spill, intensity: (0.08 + 0.1 * fx.light.night + this.pop * 0.12) * j, size: 2.2, cover: 0, core: 0.1 });
    if (j * 1.3 > this.power) { this.power = j * 0.55 + this.pop * 0.7; this.lightCol.copy(L.spill); this.at(0, 0.6, 1.6, this.lightPos); }
  }

  private wind(dt: number) {
    const fx = this.fx, k = this.v.state.kart, st = this.v.state, night = fx.light.night;
    const flat = this.q.set(this.F.x, 0, this.F.z).normalize();
    const rx = -flat.z, rz = flat.x, fxw = flat.x, fzw = flat.z;
    const base = this.v.root.position;

    // Slipstream: lines flowing around the flanks.
    const charge = k ? k.slipstream : 0;
    const drafting = k?.ext?.handling ? !!k.ext.handling.drafting || this.slipOn : this.slipOn || charge > 0;
    const target = drafting ? 0.35 + 0.65 * clamp(charge, 0, 1) : this.jet > 0.3 && this.src === 'slipstream' ? 0.6 : 0;
    this.slip = damp(this.slip, this.speed > 8 ? target : 0, 4, dt);
    if (this.slip > 0.05 && (this.focus || this.dist < 35)) {
      const nL = this.focus ? 6 : 2;
      for (let i = 0; i < nL; i++) {
        // Each line cycles along a path that hugs the body and parts toward the back.
        const cyc = this.time * 1.7 + i * 0.618, ph = cyc % 1, id = Math.floor(cyc) * 7.1 + i * 3.3;
        const h = Math.sin(id * 12.9898) * 43758.5453, r = h - Math.floor(h);
        const half = (i >> 1) / Math.max(1, nL / 2 - 1), base0 = -0.1 + half * 1.2 + (r - 0.5) * 0.25;
        const ang = i & 1 ? Math.PI - base0 : base0;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const head = 4 - ph * 7;
        for (let m = 0; m < 12; m++) {
          const z = head + (m / 11) * 3.2;
          const open = 0.7 + 0.4 * (1 - THREE.MathUtils.smoothstep(z, 0, 8)) + r * 0.35 + 0.15 * THREE.MathUtils.smoothstep(-z, 0, 3);
          const x = ca * (open * 1.25 + 0.15), y = 0.3 + sa * open * 1.45;
          this.line[m * 3] = base.x + rx * x + fxw * z; this.line[m * 3 + 1] = base.y + y; this.line[m * 3 + 2] = base.z + rz * x + fzw * z;
        }
        fx.stroke(this.line, 12, { style: RibbonStyle.Soft, color: AIR, intensity: 2.2 - night * 1.6, alpha: Math.sin(ph * Math.PI) * this.slip * (0.6 - night * 0.3), width: 0.06 + 0.06 * this.slip, width1: 0.04 + 0.03 * this.slip, cover: 0.45, core: 0.1 }, taper);
      }
    }

    if (!this.focus) return;
    const want = (this.jet * 0.7 + this.pop * 0.5) * clamp((st.speed01 - 0.6) * 2.5, 0, 1);
    this.air = damp(this.air, want, want > this.air ? 8 : 4, dt);
  }

  /** Short tapered streaks in the outer fifth of each side, below the horizon. */
  streaks() {
    const fx = this.fx, night = fx.light.night, base = this.v.root.position;
    const cam = fx.ctx.camera as THREE.PerspectiveCamera;
    if (this.air < 0.03 || !cam.isPerspectiveCamera) return;
    cam.updateMatrixWorld();
    if (this.q.setFromMatrixPosition(cam.matrixWorld).distanceToSquared(base) > 225) return;
    const th = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), tw = th * cam.aspect;
    const M = cam.matrixWorld.elements, depth = 4;
    // Screen height of the horizon in NDC.
    const fy = -M[9], horizon = -fy / Math.max(0.2, Math.sqrt(Math.max(0, 1 - fy * fy))) / th;
    const top = Math.min(0.3, horizon - 0.12), bottom = -0.85;
    if (top - bottom < 0.2) return;
    // Vanishing point of travel, kept near the middle so streaks always run outward.
    const vx = this.F.x * M[0] + this.F.y * M[1] + this.F.z * M[2], vy = this.F.x * M[4] + this.F.y * M[5] + this.F.z * M[6];
    const vz = Math.max(0.3, -(this.F.x * M[8] + this.F.y * M[9] + this.F.z * M[10]));
    const cx = clamp(vx / vz / tw, -0.3, 0.3), cy = clamp(vy / vz / th, -0.2, 0.6);
    // Off the chase axis the streaks would stand in mid-air.
    const axis = fx.rich ? THREE.MathUtils.smoothstep(-(this.F.x * M[8] + this.F.y * M[9] + this.F.z * M[10]), 0.8, 0.95) : 1;
    if (axis <= 0) return;
    const strength = Math.min(1, this.air * 1.6) * axis;
    for (let i = 0; i < 16; i++) {
      const cyc = this.time * (2.2 + 1.8 * hash(i + 0.5)) + hash(i * 3.7) * 5, ph = cyc % 1, id = Math.floor(cyc) * 13.1 + i * 7.3;
      if (hash(id + 1.3) > 0.45 + 0.4 * strength) continue;
      const side = i & 1 ? 1 : -1;
      const x0 = side * (0.64 + 0.3 * hash(id + 2.1)), y0 = bottom + (top - bottom) * hash(id + 3.9);
      let dx = (x0 - cx) * cam.aspect, dy = y0 - cy;
      const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const len = 0.16 + 0.4 * hash(id + 5.5) ** 1.5, travel = ph * 0.3;
      for (let m = 0; m < 5; m++) {
        const d = travel + (m / 4) * len;
        const sx = Math.max(0.62, Math.abs(x0 + (dx * d) / cam.aspect)) * side, sy = Math.min(top + 0.06, y0 + dy * d);
        const p = this.p.set(sx * tw * depth, sy * th * depth, -depth).applyMatrix4(cam.matrixWorld);
        this.line[m * 3] = p.x; this.line[m * 3 + 1] = p.y; this.line[m * 3 + 2] = p.z;
      }
      fx.stroke(this.line, 5, { style: RibbonStyle.Rush, color: AIR, intensity: 2.1 - night * 1.2, alpha: Math.sin(ph * Math.PI) ** 0.7 * strength * (0.25 + 0.25 * hash(id + 8.1)), width: (0.02 + 0.02 * hash(id + 9.4)) * th * depth, cover: 0.25 });
    }
  }

  /** Thin vapour shed by the rear wheels along the roll the body makes. */
  private tricking(dt: number) {
    const fx = this.fx, st = this.v.state;
    this.trickT += dt;
    const now = this.trickT / 0.55;
    // The body stops rolling early when it lands.
    if (now >= 0.92 || (now > 0.3 && !st.airborne && st.kart)) { this.trickT = -1; return; }
    const c = this.v.root.position, F = this.F, w = this.v.anchors.wheels;
    this.q.set(-F.z, 0, F.x).normalize();
    const roll = (t: number) => t * t * (3 - 2 * t) * Math.PI * 2 * this.trickDir;
    const fade = THREE.MathUtils.smoothstep(now, 0.02, 0.18) * (1 - THREE.MathUtils.smoothstep(now, 0.6, 0.9));
    const span = Math.min(now, 0.14), N = ARC_N;
    const eye = this.toEye;
    for (let i = 0; i < 2; i++) {
      const wx = w[2 + i][0] * 1.15, wy = w[2 + i][1] - 0.5, wz = w[2 + i][2];
      for (let m = 0; m < N; m++) {
        const t = m / (N - 1), tt = now - t * span, ang = roll(tt), ca = Math.cos(ang), sa = Math.sin(ang);
        const x = wx * ca - wy * sa, y = 0.5 + Math.sin(tt * Math.PI) * 0.25 + wx * sa + wy * ca, backD = wz + t * 1.1;
        // Push the older part away from the eye so the body hides it.
        const away = 0.25 + 1.3 * THREE.MathUtils.smoothstep(t, 0, 0.25);
        const p = this.p.set(c.x + this.q.x * x - F.x * backD, c.y + y, c.z + this.q.z * x - F.z * backD);
        p.addScaledVector(eye.subVectors(p, fx.cam).normalize(), away);
        this.arc[m * 3] = p.x; this.arc[m * 3 + 1] = p.y; this.arc[m * 3 + 2] = p.z;
      }
      fx.stroke(this.arc, N, { lit: true, style: RibbonStyle.Smear, color: VAPOUR, width: 0.2, width1: 0.36, alpha: 0.6 * fade, seed: i * 0.43 + 0.2, param: 0.5 }, head1);
    }
  }

  dispose() {
    this.fx.freeFrame(this.frame);
  }
}

const head1 = (t: number) => Math.min(1, 0.6 + t * 8);
const hash = (n: number) => { const h = Math.sin(n * 12.9898) * 43758.5453; return h - Math.floor(h); };
const tipIn = (t: number) => Math.min(1, 0.7 + t * 5);
const rootIn = (t: number) => Math.min(1, 0.5 + Math.min(t, 1 - t) * 6);
const taper = (t: number) => Math.sin(t * Math.PI) ** 0.7;
const O = [0, 0, 0] as const, PX = [1, 0, 0] as const, PY = [0, 1, 0] as const;
