import * as THREE from 'three';
import { clamp, damp } from '../../../core/math';
import { Emitter, RibbonStyle, Shape, type StrokeOpts } from '../lib';
import type { Body } from './body';
import { MIST, RED_SPILL, ROAD_DUST, type Extra } from './emit';
import { TIERS } from '../drive/looks';
import { MarkStrip } from './skids';
import { StruckSmoke } from './struckSmoke';
import { surfaceLook, type SurfaceLook } from './surfaces';

const p = new THREE.Vector3(), ROAD_MIST = new THREE.Color(0.62, 0.65, 0.68);
const CLOUD: Extra = { grav: -0.2, drag: 3, decay: 2.5, fadeIn: 0.06, fadeOut: 0.25 };
const SPIN = new Set(['spinout', 'tumble', 'stunned']);
const SMOKE: Extra = { grav: -0.7, drag: 2.4, decay: 1.6, fadeIn: 0.12, fadeOut: 0.3, core: 0.6, stretch: 0.07, maxStretch: 1.3, carryStretch: 0.6, wind: 0.3, push: 0.1, turb: 3 };
const ROOT: Extra = { grav: -0.5, drag: 2.5, decay: 0.8, fadeIn: 0.1, fadeOut: 0.35, core: 0.5, stretch: 0.05, maxStretch: 0.6, carryStretch: 0.5, wind: 0, push: 0.05 };
// Overlapping puffs stretched along the path, so the plume stays joined to the tyre.
const PLUME: Extra = { grav: -0.3, drag: 2.4, decay: 0.9, fadeIn: 0.03, fadeOut: 0.4, core: 0.6, stretch: 0.08, maxStretch: 0.9, carryStretch: 0.6, wind: 0.3, push: 0.1, turb: 0.8, param: 2 };
const CHIP: Extra = { decay: 0.6, wind: 0, fadeOut: 0.75 };
const DROP: Extra = { grav: 9.8, drag: 0.8, stretch: 0.05, maxStretch: 0.5, carryStretch: 0.03, decay: 0.8, fadeIn: 0.05, fadeOut: 0.6, wind: 0 };
const VEIL: Extra = { grav: 0.8, drag: 2.2, decay: 1.0, fadeIn: 0.1, fadeOut: 0.25, wind: 0.1, aspect: 1.8, rot: 0, spin: 0, push: 0.5 };

const VOL: Extra = { grav: -0.6, drag: 2.2, decay: 1.8, fadeIn: 0.04, fadeOut: 0.3, core: 0.8, stretch: 0.15, maxStretch: 2, carryStretch: 0.15, wind: 0.4, turb: 4 };
// Photographed tyre smoke is faintly blue.
const TYRE_SMOKE = new THREE.Color(0.58, 0.63, 0.72), TURF_HAZE = new THREE.Color(0.3, 0.27, 0.21);
const FOG: Extra = { grav: 0.3, drag: 2.6, decay: 1.6, fadeIn: 0.06, fadeOut: 0.3, core: 0.4, param: 3, aspect: 2.2, stretch: 0.15, maxStretch: 3, carryStretch: 0.2, wind: 0.2 };
const WET_MIST = new THREE.Color(0.74, 0.77, 0.8);
const CONE_N = 8, cone = new Float32Array(CONE_N * 3), coneUp = new THREE.Vector3();
const CONE: StrokeOpts & { lit: boolean } = { lit: true, style: RibbonStyle.Mist, color: ROAD_MIST, width: 0.3, param: 2.5, up: coneUp };

/** Marks, smoke, dust, clippings and wet-road spray from one kart's tyres. */
export class Tyres {
  private strips = [new MarkStrip(), new MarkStrip(), new MarkStrip(), new MarkStrip()];
  private smokeE = new Emitter(); private chipE = new Emitter(); private sprayE = new Emitter(); private dropE = new Emitter(); private flip = 0; private puff = 0;
  private slide = 0; private brakeT = 0; private spinT = 0; private burn = 0; private scrub = 0;
  private spun = 0;
  look: SurfaceLook = surfaceLook('asphalt');

  private light: StruckSmoke | null;

  constructor(private b: Body) { this.light = b.ctx.clear ? new StruckSmoke(b) : null; }

  launch(k: number) { this.burn = k; }
  spin(t: number) { this.spinT = Math.max(this.spinT, t); this.struck(); }
  struck() { this.light?.hit(); }
  stop() { for (const s of this.strips) this.b.ctx.marks.end(s); }
  reset() { this.stop(); this.slide = this.brakeT = this.spinT = this.burn = this.scrub = 0; this.light?.reset(); }

  private spinning(): boolean {
    const b = this.b;
    if (this.spinT > 0) return true;
    if (!b.k) return b.v.state.hit > 0.5;
    if (b.h?.mode === 'knocked') return (b.h.groundDist ?? 0) < 0.2;
    for (const e of b.k.effects) if (SPIN.has(e.kind) && !b.h) return true;
    return false;
  }

  update(dt: number) {
    const b = this.b, { fx, spray } = b.ctx, st = b.v.state, k = b.k;
    this.burn = damp(this.burn, 0, 2.2, dt);
    this.scrub = damp(this.scrub, 0, 5, dt);
    if (this.spinT > 0) this.spinT -= dt;
    const light = this.light?.step(dt, this.spinning()) ?? false;
    const L = (this.look = surfaceLook(k?.surface, k?.offroad));
    if (b.jumped || !b.present || !L.mark || !b.grounded) {
      this.stop();
      this.slide = damp(this.slide, 0, 10, dt);
      return;
    }
    spray.carrier = b.vel;
    const sp = b.speed, wet = b.wet, night = fx.light.night;
    const go = clamp((sp - 4) / 10, 0, 1);
    const drifting = k ? k.drift.active : st.drift > 0.5;
    const level = drifting ? (k ? k.drift.level : st.driftLevel) : 0;
    const slipA = Math.abs(k ? k.drift.angle : 0.3);
    const spin = this.spinning() && sp > 1.5;
    const brake = (k?.prevInput.brake || st.brake) > 0.6 && st.speed > 9;
    this.brakeT = brake ? this.brakeT + dt : 0;
    const hard = brake ? clamp((this.brakeT - 0.08) * 8, 0, 1) : 0;
    const burn = this.burn > 0.15 ? this.burn : 0;

    const drift = drifting ? clamp(0.55 + slipA * 1.2, 0, 1) * go : 0;
    const want = Math.max(drift, hard * go, spin ? clamp(sp / 6, 0.4, 1) : 0, burn * 0.8, this.scrub * go);
    this.spun = spin && fx.rich ? 1 : damp(this.spun, 0, 2, dt);
    this.slide = damp(this.slide, want, want > this.slide ? 9 : 7, dt);

    // Marks persist even for rivals behind the camera, so they are there when it turns.
    if (b.dist < 70) {
      const marks = b.ctx.marks, spacing = b.focus ? 0.8 : 1.3;
      const m = L.loose ? Math.max(want, clamp((sp - 2) / 8, 0, 0.8)) : Math.max(drift, hard * go * 0.9, spin ? want : 0, burn * 0.7, this.scrub * go * 0.7);
      const str = L.loose ? m : m * (1 - wet * 0.7);
      const w0 = b.v.anchors.wheelRadius;
      for (let i = 0; i < 4; i++) {
        // Front tyres mark only under hard braking, spins and loose ground.
        const f = i >= 2 ? str : (spin ? str * 0.8 : Math.max(hard * go * 0.8, L.loose && b.near ? str * 0.6 : 0)) ;
        if (f > 0.18 && (b.focus || b.near || i >= 2 || b.ctx.crowd > 0.6)) {
          b.wheel(i, 0, 0, p);
          marks.extend(this.strips[i], p, b.n, w0 * (i >= 2 ? 1.05 : 0.85) * (L.loose ? 1.25 : 1) + (drift ? 0.04 : 0), f, L.mark, spacing);
        } else marks.end(this.strips[i]);
      }
    } else this.stop();

    const s = b.scale;
    if (s <= 0) return;
    // The tail slides to the outside of a drift: +X when drifting left.
    const out = drifting ? (k?.drift.dir || st.driftDir || 0) : 0;
    const off = clamp((sp - 2) / 10, 0, 1.2) * (L.loose ? clamp(0.6 + (k?.offroad ?? 1) * 0.6, 0, 1) : 1);
    let effort = L.loose ? Math.max(off * 0.8, this.slide * 1.2) : this.slide * (1 - wet * 0.85);
    if (L.loose) effort *= 1 - wet * 0.8;
    if (!L.loose && level >= 1) effort *= level >= 2 ? 0.7 : 0.8;
    const big = b.focus || b.near ? 1 : 1.3;
    // Keep clouds light between the chase camera and the followed kart.
    const soft = (b.focus ? (L.loose ? 0.85 : 0.75) : 1.05) * (L.loose ? 1 - 0.35 * night : 1);
    const time = b.ctx.time + b.v.id * 1.7, loose = L.loose, trim = b.ctx.lean ? 0.85 : 1;
    const surge = (i: number) => 0.7 + 0.3 * Math.sin(time * (i === 3 ? 5.3 : 3.7) + i) + 0.2 * Math.sin(time * 11.7 + i * 4);

    SMOKE.floor = ROOT.floor = b.floor - 0.3; SMOKE.param = ROOT.param = loose ? 1 : 0; SMOKE.turb = loose ? 6 : 3;
    SMOKE.glow = ROOT.glow = RED_SPILL; SMOKE.glowI = 0.01 * night; ROOT.glowI = 0.02 * night;
    if (fx.rich) this.volumes(L, effort, s, out, surge, dt);
    else if (light && !drifting) this.light!.trail(L, effort, s, dt);
    else if (L.kind === 'paved') {
      PLUME.floor = b.floor - 0.25;
      PLUME.glow = level > 0 ? TIERS[clamp(Math.round(level), 1, 3)].color : RED_SPILL; PLUME.glowI = level > 0 ? 0.03 + 0.05 * night : 0.015 * night;
      const count = this.smokeE.take(L.rate * 2.6 * effort * s * trim, dt, 12);
      for (let n = 0; n < count; n++) {
        // Alternate tyres and space births evenly through the frame.
        const i = 2 + (this.flip ^= 1), side = i === 3 ? 1 : -1, sg = 0.35 + 0.6 * surge(i);
        const load = 1 + side * out * 0.25;
        // Neighbouring puffs share most of their motion, so the plume bends as one body.
        // Every third puff drifts inward to join the two trails behind the kart.
        const join = (this.puff = (this.puff + 1) % 3) === 0;
        const sway = join ? -1.6 : 0.8 + Math.sin(time * 3.1 + i * 2) * 0.6;
        const vx = side * (sway + fx.jit(1.0)) + out * 0.6, vz = fx.range(0.6, 1.2), vy = fx.range(0.4, 1.3) * sg;
        const sz = L.size * 0.6 * big * fx.range(0.9, 1.15) * (0.75 + 0.35 * effort) * (0.8 + 0.3 * sg);
        const a = L.alpha * soft * 1.15 * load * (0.6 + 0.5 * Math.min(1, effort)) * (0.7 + 0.45 * sg) / trim;
        b.wheel(i, 0.22, 0.2, p, 0.08);
        spray.emit(Shape.Billow, p, b.wx(vx, vz), vy, b.wz(vx, vz), b.carry(5, 0.6), 0.55, sz * 1.15, fx.range(0.55, 0.65), TYRE_SMOKE, a, PLUME, ((n + fx.random()) / count) * dt);
      }
    }
    else for (let n = this.smokeE.take(L.rate * 2.1 * effort * s * trim, dt, 12); n > 0; n--) {
      // The outside tyre carries more of the load, and each plume surges on its own rhythm.
      const i = fx.random() < 0.5 + out * 0.18 ? 3 : 2, side = i === 3 ? 1 : -1, sg = surge(i);
      const root = fx.random() < 0.4;
      const vx = side * (loose ? fx.range(-1.2, 2.6) : fx.range(0.6, 2.2)) * (0.5 + sg * 0.7) + out * 0.7, vz = fx.range(0.5, 2), vy = fx.range(0.4, loose ? 2.4 : 1.6) * (0.5 + sg * 0.7);
      const sz = L.size * 0.88 * big * fx.range(0.75, 1.3) * (0.7 + 0.4 * effort) * (0.75 + 0.4 * sg);
      const a = L.alpha * soft * (0.6 + 0.5 * Math.min(1, effort)) * (0.65 + 0.5 * sg) / trim, age = fx.random() * dt;
      if (root) {
        // Denser smoke hugging the contact patch, kept just outside the tyre.
        b.wheel(i, 0.2, 0.3, p, 0.14);
        spray.emit(Shape.Billow, p, b.wx(vx, vz), vy * 0.6, b.wz(vx, vz), b.carry(3.5, 0.7), 0.35, sz * 0.6, fx.range(0.3, 0.45), L.dust, a * (loose ? 0.9 : 1.2), ROOT, age);
      } else {
        b.wheel(i, loose ? 0.35 : 0.3, loose ? 0.6 : 0.4, p, loose ? 0 : 0.15);
        spray.emit(Shape.Billow, p, b.wx(vx, vz), vy, b.wz(vx, vz), b.carry(5 + (i === 3 ? 1.2 : 0)), sz * 0.4, sz * 1.25, fx.range(0.8, 1.15) * (loose ? 1.15 : 1), L.dust, a * 0.8, SMOKE, age);
      }
    }
    if (effort > 0.2) b.busy = true;

    if (L.loose) this.chips(L, L.chipRate * Math.max(off, this.slide) * s * (b.dist < 40 ? 1 : 0), dt, out);
    if (wet > 0.08 && L.kind === 'paved') this.wetSpray(wet, dt, s);
  }

  /** Fewer, larger raymarched puffs that roll outward and linger over the road. */
  private volumes(L: SurfaceLook, effort: number, s: number, out: number, surge: (i: number) => number, dt: number) {
    const b = this.b, { fx, spray } = b.ctx, loose = L.loose;
    const tyre = L.kind === 'paved';
    VOL.floor = b.floor - 0.1; VOL.param = loose ? 1 : tyre ? 4 : 0; VOL.turb = loose ? 6 : 4; VOL.drag = tyre ? 1.6 : 2.2;
    // A spin leaves two low, thin trails.
    const sp = this.spun;
    VOL.aspect = (loose ? 1.1 : tyre ? 1.9 : 1.35) + sp; VOL.grav = (loose ? -0.6 : tyre ? -0.2 : -0.35) * (1 - sp);
    const grass = L.kind === 'grass', col = L.kind === 'paved' ? TYRE_SMOKE : grass ? TURF_HAZE : L.dust;
    const rate = L.rate * (fx.rich!.tier > 1 ? 1.4 : 1) * (b.focus ? 1 : 0.6) * (1 - 0.5 * sp) * (grass ? 0.6 : 1);
    for (let n = this.smokeE.take(rate * effort * s, dt, 8); n > 0; n--) {
      const i = fx.random() < 0.5 + out * 0.18 ? 3 : 2, side = i === 3 ? 1 : -1, sg = surge(i);
      // Smoke leaves the contact patch low and the two trails merge behind the kart.
      const vx = side * fx.range(loose ? -0.5 : tyre ? -2.2 : -0.4, tyre ? 4.4 : 1.8) * (0.5 + sg * 0.7) + out * 0.8, vz = fx.range(0.5, 2.5), vy = fx.range(0.2, loose ? 2.0 : tyre ? 0.8 : 1.1) * (0.5 + sg * 0.7);
      const sz = L.size * (tyre ? 1.3 : 1) * fx.range(1.0, 1.5) * (0.75 + 0.4 * effort) * (0.8 + 0.35 * sg);
      const a = L.alpha * (1 - 0.5 * sp) * (b.focus ? 0.85 : 1.15) * (1 - 0.25 * fx.light.night) * (0.6 + 0.5 * Math.min(1, effort)) * (0.7 + 0.45 * sg) * (grass ? 0.6 : 1);
      b.wheel(i, 0.22, 0.2, p, 0.08);
      spray.emit(Shape.Volume, p, b.wx(vx, vz), vy, b.wz(vx, vz), b.carry(3, 0.6), 0.55, sz * 1.2 * (1 - 0.4 * sp), fx.range(0.85, 1.25) * (1 - 0.4 * sp), col, a, VOL, fx.random() * dt);
    }
  }

  private chips(L: SurfaceLook, rate: number, dt: number, out: number) {
    const b = this.b, { fx, spray } = b.ctx, grass = L.kind === 'grass';
    for (let n = this.chipE.take(rate, dt, 6); n > 0; n--) {
      const i = fx.random() < 0.5 ? 2 : 3, side = i === 3 ? 1 : -1;
      b.wheel(i, 0.2, 0.25, p);
      const ci = (fx.random() * L.chips.length) | 0, blade = grass && (ci !== 3 || fx.random() < 0.7);
      const vx = side * fx.range(0, 2.4) + out, vz = fx.range(0.5, 3.5), vy = fx.range(2.5, 5);
      const z = fx.range(0.3, 0.45);
      spray.emit(blade ? Shape.Clippings : Shape.Clods, p, b.wx(vx, vz), vy, b.wz(vx, vz), b.carry(5, 0.6), z, z * 1.8, fx.range(0.45, 0.7), L.chips[blade && ci === 3 ? 0 : ci], 1, CHIP, fx.random() * Math.min(dt, 0.05));
    }
  }

  private wetSpray(wet: number, dt: number, s: number) {
    const b = this.b, { fx, spray } = b.ctx, night = fx.light.night;
    const amt = wet * clamp((b.speed - 6) / 20, 0, 1.3);
    if (amt < 0.03) return;
    b.busy = true;
    VEIL.floor = b.floor - 0.3; VEIL.glow = RED_SPILL; VEIL.glowI = 0.02 * night;
    const soft = b.focus ? 0.7 : 1, lean = !!b.ctx.lean;
    // A low, widening cone of mist off each rear tread.
    if (fx.rich) {
      // One low, wide cone of mist behind the axle.
      FOG.floor = b.floor - 0.25;
      for (let n = this.sprayE.take(30 * amt * s * (b.focus ? 1 : 0.6), dt, 4); n > 0; n--) {
        const x = fx.jit(0.7);
        b.at(x, 0.3, 0.8, p);
        spray.emit(Shape.Volume, p, b.wx(x * 3, 2), fx.range(0.4, 1.1), b.wz(x * 3, 2), b.carry(3.5, 0.75), 0.8, fx.range(1.9, 2.4), fx.range(0.5, 0.75), WET_MIST, (0.42 - 0.2 * night) * soft, FOG, fx.random() * dt);
      }
    } else if (lean ? b.focus : b.near) for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, len = (1.5 + b.speed * 0.12) * (lean ? 0.7 : 1);
      b.wheel(i + 2, 0.15, 0.2, p);
      for (let m = 0; m < CONE_N; m++) {
        const t = m / (CONE_N - 1), d = len * t, o = side * t * 0.5;
        cone[m * 3] = p.x - b.fx * d + b.rx * o; cone[m * 3 + 1] = p.y + t * 0.35; cone[m * 3 + 2] = p.z - b.fz * d + b.rz * o;
      }
      // Tilt the sheet a little toward the chase camera.
      coneUp.set(-b.fx * 0.5, 1, -b.fz * 0.5);
      CONE.width1 = (1.2 + amt) * (lean ? 0.8 : 1); CONE.alpha = (lean ? 0.7 : 0.3) * Math.min(1, amt) * soft; CONE.seed = i * 0.5 + b.v.id * 0.13;
      fx.stroke(cone, CONE_N, CONE);
    }
    if (!fx.rich) for (let n = this.sprayE.take((lean ? 26 : 50) * amt * s, dt, 6); n > 0; n--) {
      const i = 2 + (this.flip ^= 1), side = i === 3 ? 1 : -1;
      b.wheel(i, 0.22, 0.25, p);
      const vx = side * fx.range(-0.8, 2.4), vz = fx.range(2, 4), z = fx.range(0.8, 1.1) * (b.near ? 1 : 1.25) * (lean ? 0.85 : 1);
      spray.emit(Shape.Haze, p, b.wx(vx, vz), fx.range(0.5, 1.2), b.wz(vx, vz), b.carry(4, 0.75), 0.4, z, fx.range(0.4, 0.6), ROAD_MIST, (lean ? 0.55 : 0.25) * soft, VEIL, fx.random() * dt);
    }
    if (b.dist > 30) return;
    DROP.glow = RED_SPILL; DROP.glowI = 0.05 * night;
    for (let n = this.dropE.take((lean ? 18 : fx.rich ? 50 : 30) * amt * s, dt, 6); n > 0; n--) {
      const i = fx.random() < 0.8 ? 2 + (n & 1) : n & 1, side = i & 1 ? 1 : -1;
      b.wheel(i, 0.12, 0.25, p);
      const vx = side * fx.range(-1, 3), vz = fx.range(2, 5);
      spray.emit(Shape.Droplets, p, b.wx(vx, vz), fx.range(1, 2.6), b.wz(vx, vz), b.carry(5, 0.7), 0.35, 0.8, fx.range(0.3, 0.45), ROAD_MIST, 0.9 * soft, DROP, fx.random() * dt);
    }
    DROP.glowI = 0;
  }

  /** Landing cloud. `f` 0..1. */
  land(L: SurfaceLook, f: number, air: number) {
    const b = this.b, { fx, spray } = b.ctx, s = b.scale;
    if (!L.mark) return;
    spray.carrier = b.vel;
    if (air > 0.35) this.scrub = 0.4 + f * 0.6;
    if (this.light?.on) { this.light.land(L, f, s, L.loose ? 1 - b.wet * 0.6 : 1 - b.wet); return; }
    const loose = L.loose, col = loose || L.kind === 'ice' ? L.dust : ROAD_DUST;
    CLOUD.floor = b.floor; CLOUD.param = loose ? 1 : 0.5;
    const dull = loose ? 1 - b.wet * 0.6 : 1 - b.wet;
    const count = fx.count((6 + 14 * f) * s * dull);
    for (let n = 0; n < count; n++) {
      const a = ((n + fx.random()) / count) * 6.283;
      const cx = Math.cos(a), cz = Math.sin(a) * 1.2;
      // Start at the four contact patches so the cloud hugs the footprint.
      b.wheel((cz > 0 ? 2 : 0) + (cx > 0 ? 1 : 0), 0.15, 0, p);
      const v = fx.range(2, 4.5) * (0.6 + f * 0.7);
      spray.emit(Shape.Billow, p, b.wx(cx * v, cz * v), fx.range(0.2, 1.0), b.wz(cx * v, cz * v), b.carry(4, 0.6), 0.4, (0.9 + f * 0.9) * (loose ? 1.3 : 1), fx.range(0.6, 1.0), col, (loose ? L.alpha + 0.1 : 0.3) * (0.6 + 0.5 * f), CLOUD);
    }
    if (loose) this.chips(L, (4 + 8 * f) * s, 1, 0);
    else if (b.wet > 0.2) {
      DROP.glowI = 0;
      for (let n = fx.count(10 * f * s); n > 0; n--) {
        const i = n & 3, a = fx.range(0, 6.28);
        b.wheel(i, 0.1, 0, p);
        spray.emit(Shape.Droplets, p, Math.cos(a) * 3, fx.range(1.5, 4), Math.sin(a) * 3, b.carry(4, 0.6), 0.4, 0.9, 0.45, MIST, 0.8, DROP);
      }
    }
  }
}
