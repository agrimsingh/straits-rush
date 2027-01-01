import * as THREE from 'three';
import { clamp, damp } from '../../../core/math';
import { Emitter, Shape } from '../lib';
import { TIERS } from '../drive/looks';
import type { Body } from './body';
import { ROAD_DUST, type Extra } from './emit';

const p = new THREE.Vector3(), d = new THREE.Vector3(), nrm = new THREE.Vector3(), tmp = new THREE.Vector3();
const SPARK: Extra = { drag: 0.8, grav: 14, stretch: 0.05, maxStretch: 1.2, carryStretch: 0.05, decay: 1.0, cover: 0.8, core: 0.4, bounce: 0.35, fadeOut: 0.6 };
const DEBRIS: Extra = { decay: 0.7, grav: 11, drag: 0.6, wind: 0, fadeOut: 0.75 };
const PUFF: Extra = { drag: 3, grav: -0.2, decay: 2, fadeIn: 0.1, fadeOut: 0.2, stretch: 0.15, maxStretch: 1, carryStretch: 0.1, param: 0.6, core: 0.8 };
const GRIT = [new THREE.Color(0.22, 0.21, 0.2), new THREE.Color(0.06, 0.06, 0.06)];
const GRIND = new THREE.Color(1, 0.6, 0.3), COOL = new THREE.Color(1, 0.36, 0.1), WHITE_HOT = new THREE.Color(1, 0.76, 0.52);
// Continuous grinding reads warmer than a brief impact.
const FILE = new THREE.Color(1, 0.42, 0.1), FILE_COOL = new THREE.Color(1, 0.2, 0.03), CORE = new THREE.Color(1, 0.68, 0.38);
const SPILL = new THREE.Color(1, 0.55, 0.2);

/** Rail grinding, wall riding and scraping, and impact sparks and debris for one kart. */
export class Contact {
  private sparkE = new Emitter(); private puffE = new Emitter(); private bitE = new Emitter();
  private on = 0; private kick = 0; private scrape = 0; private wallAge = 9; private cool = 0;
  private wn = { x: 0, z: 0 };
  private burstK = 0; private burstAt = new THREE.Vector3();

  constructor(private b: Body) {}
  reset() { this.on = this.kick = this.scrape = 0; this.wallAge = 9; }

  private spark(at: THREE.Vector3, vx: number, vy: number, vz: number, c: number, col: THREE.Color, tail: THREE.Color, scale = 1, age = 0, life = 1) {
    const { fx, spray } = this.b.ctx, rich = !!fx.rich, night = fx.light.night;
    const heavy = fx.random() < 0.12, r = fx.random();
    const z = (heavy ? 0.028 : fx.range(0.017, 0.025)) * scale * (rich ? 1 : 1.05);
    const metal = col === GRIND || col === FILE;
    // Pale, nearly white flecks that cool toward amber. Most are short; a few draw long streaks.
    SPARK.param = metal ? (rich ? 2 : 3) : 1;
    SPARK.intensity = metal ? (3.5 + 6 * fx.random() ** 1.5) * (rich ? 1 - 0.25 * night : 1.6 - 0.8 * night) : fx.range(3, 5);
    SPARK.color1 = tail; SPARK.cover = metal ? (rich ? 0.4 : 0.7) : 0.8; SPARK.core = metal ? 0 : 0.7;
    SPARK.stretch = rich ? 0.015 + 0.075 * r * r : 0.022 + 0.08 * r * r; SPARK.maxStretch = rich ? 0.8 : 0.6;
    SPARK.carryStretch = rich ? 0.2 : 0.02;
    SPARK.floor = this.b.mode === 'wall' || this.b.mode === 'rail' ? (this.b.k ? this.b.k.groundY : undefined) : this.b.floor;
    SPARK.bounce = 0.55; SPARK.drag = heavy ? 0.4 : fx.range(0.6, 1.6); SPARK.turb = 6;
    const l = (0.18 + (heavy ? 0.8 : 0.6) * fx.random() ** 1.3) * life * (rich ? 1 : 0.9);
    spray.emit(Shape.Ember, at, vx, vy, vz, c, z, z * 0.8, l, metal && fx.random() < 0.5 ? WHITE_HOT : col, 1, SPARK, age);
  }

  /** The corner of the chassis that meets a wall whose normal is (nx, nz). */
  private touch(nx: number, nz: number) {
    const b = this.b, w = b.v.anchors.wheels;
    const hx = Math.abs(w[3][0]) + 0.1, hz = Math.max(Math.abs(w[0][2]), Math.abs(w[2][2])) + 0.15;
    // Support point of the footprint against the wall, biased forward.
    const lx = -(nx * b.rx + nz * b.rz), lz = -(nx * b.bx + nz * b.bz);
    const x = clamp(lx * 2.5, -1, 1) * hx, z = clamp(lz * 3 - 0.2, -1, 1) * hz;
    return p.set(b.base.x + b.wx(x, z), b.base.y + 0.3, b.base.z + b.wz(x, z));
  }

  private colors() {
    const l = clamp(Math.round(this.b.x.moveLevel ?? 0), 0, 3);
    return l ? TIERS[l] : null;
  }

  /** Sparks where a ride starts. */
  engage() {
    const b = this.b, { fx, spray } = b.ctx;
    this.kick = 1;
    if (b.scale <= 0) return;
    spray.carrier = b.vel;
    b.v.toWorld(UNDER, p);
    for (let i = fx.count(50 * b.scale); i > 0; i--) {
      d.set(0, 0, 0).addScaledVector(b.R, fx.jit(3)).addScaledVector(b.U, fx.range(0.5, 3.5)).addScaledVector(b.B, fx.range(2, 9));
      this.spark(p, d.x, d.y, d.z, b.carry(6, 0.7), GRIND, COOL, 1.1);
    }
  }

  update(dt: number) {
    const b = this.b, { spray } = b.ctx, m = b.mode;
    this.cool -= dt; this.kick = damp(this.kick, 0, 5, dt); this.wallAge += dt;
    if (b.scale <= 0) { this.on = this.scrape = 0; return; }
    spray.carrier = b.vel;
    if (this.burstK > 0.1) { b.heat = this.burstK; b.heatCol.copy(SPILL); b.heatAt.copy(this.burstAt); this.burstK = damp(this.burstK, 0, 9, dt); }
    const riding = (m === 'rail' || m === 'wall') && b.speed > 5;
    this.on = riding ? Math.min(1, this.on + dt * 8) : 0;
    if (riding) this.grind(dt, m === 'wall');
    else if (b.grounded && b.speed > 6) this.rub(dt);
  }

  private grind(dt: number, wall: boolean) {
    const b = this.b, { fx, spray } = b.ctx, T = this.colors();
    const charge = b.x.moveCharge ?? 0, g = (this.on * (wall ? 0.6 : 1) + charge * 0.4 + this.kick) * clamp(b.speed / 22, 0.3, 1.2);
    const c = b.carry(wall ? 7 : 3, 0.8), hot = T?.color ?? FILE, tail = T?.tail ?? FILE_COOL;
    b.busy = true;
    const O = wall ? b.v.anchors.wheels[Math.floor(b.ctx.time * 8) & 1 ? 2 : 3] : UNDER;
    b.v.toWorld(O, p).addScaledVector(b.U, 0.05);
    // A tight, continuous stream pouring back off the contact.
    const pulse = fx.rich ? 0.8 + 0.35 * Math.sin(this.b.ctx.time * 19) + 0.2 * Math.sin(this.b.ctx.time * 7.1) : 1;
    for (let n = this.sparkE.take((b.ctx.lean ? 340 : fx.rich ? (b.focus ? 1500 : 500) : 600) * g * pulse * b.scale, dt, fx.rich ? 90 : 40); n > 0; n--) {
      let life = 1;
      if (!wall) {
        // One stream trailing back along the rail and arcing down. Short-lived flecks crowd the contact point.
        const close = fx.random() < 0.45, stray = fx.random() < (fx.rich ? 0.1 : 0.05);
        const v = close ? fx.range(2.5, 7) : fx.range(6, 12), cone = (stray ? 0.5 : close ? 0.4 : 0.28) * (fx.rich ? 1 : 0.8);
        const lat = (fx.random() + fx.random() - 1) * cone * v;
        d.set(0, 0, 0).addScaledVector(b.R, lat).addScaledVector(b.U, (-0.05 + (stray ? 0.7 : 0.5) * fx.random()) * v).addScaledVector(b.B, v);
        life = close ? 0.55 : 1.3;
      } else {
        d.set(0, 0, 0).addScaledVector(b.R, fx.jit(2.5)).addScaledVector(b.U, fx.range(0.5, 4.5)).addScaledVector(b.B, fx.range(3, 10));
        b.v.toWorld(b.v.anchors.wheels[n & 1 ? 2 : 3], p).addScaledVector(b.U, 0.05);
      }
      const tinted = T && fx.random() < 0.3;
      this.spark(p, d.x, d.y, d.z, c, tinted ? hot : FILE, tinted ? tail : FILE_COOL, 1.1, fx.random() * dt, life);
    }
    fx.draw({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, color: T ? hot : CORE, intensity: fx.range(3, 4.5) * Math.min(1.3, g), size: 0.35 + 0.15 * g, cover: 0.4, core: 0.8, push: 1 });
    for (let n = this.puffE.take((wall ? 8 : 3) * g * b.scale, dt, 3); n > 0; n--) {
      d.set(0, 0, 0).addScaledVector(b.U, 0.8).addScaledVector(b.R, fx.jit(1));
      spray.emit(Shape.Billow, p, d.x, d.y, d.z, b.carry(8, 0.5), 0.25, 0.8, 0.4, ROAD_DUST, 0.2, PUFF);
    }
    b.heat = g * (fx.rich ? 0.6 + 0.1 * fx.light.night : 0.6); b.heatCol.copy(T ? hot : SPILL);
    // Keep the glow under the kart so it does not wash over the driver.
    b.heatAt.copy(p).addScaledVector(b.U, -0.05).addScaledVector(b.B, 0.15);
  }

  private rub(dt: number) {
    const b = this.b, { fx, spray } = b.ctx;
    const touching = (b.h?.wallTime ?? 0) > 0;
    if (touching && this.wallAge > 0.05) {
      const w = b.ctx.wall(b.base);
      if (w) { this.wn.x = w.x; this.wn.z = w.z; this.wallAge = 0; }
      else if (this.wallAge < 0.3) this.wallAge = 0; // keep the normal from the hit that began contact
    }
    const known = (this.wn.x !== 0 || this.wn.z !== 0) && (b.h ? touching && this.wallAge < 0.3 : this.wallAge < 0.5);
    this.scrape = damp(this.scrape, known && b.speed > 6 ? 1 : 0, known ? 12 : 6, dt);
    if (this.scrape < 0.1) return;
    // Only along-wall motion grinds.
    const into = Math.abs(b.fx * this.wn.x + b.fz * this.wn.z);
    const g = this.scrape * clamp((b.speed - 5) / 15, 0, 1.2) * (1 - into * 0.7);
    if (g < 0.08) return;
    b.busy = true;
    const c = b.carry(6, 0.75);
    this.touch(this.wn.x, this.wn.z);
    for (let n = this.sparkE.take((b.ctx.lean ? 220 : fx.rich ? 500 : 260) * g * b.scale, dt, 24); n > 0; n--) {
      const o = fx.range(0.5, 4), back = fx.range(2, 10);
      this.spark(p, this.wn.x * o - b.fx * back, fx.range(-1, 5), this.wn.z * o - b.fz * back, c, GRIND, COOL, 1.1, fx.random() * dt);
    }
    for (let n = this.bitE.take((b.ctx.lean ? 2 : 5) * g * b.scale, dt, 2); n > 0; n--) this.chip(p, this.wn.x * 2, this.wn.z * 2, c, 0.7);
    for (let n = this.puffE.take((b.ctx.lean ? 2 : 6) * g * b.scale, dt, 2); n > 0; n--) spray.emit(Shape.Billow, p, this.wn.x, 0.6, this.wn.z, c, 0.25, 0.8, 0.4, ROAD_DUST, 0.2, PUFF);
    fx.draw({ shape: Shape.Flash, x: p.x, y: p.y, z: p.z, color: CORE, intensity: 3 * g, size: 0.4 * fx.range(0.8, 1.2), cover: 0.5, core: 0.8, push: 0.8 });
    b.heat = g * 0.5; b.heatCol.copy(SPILL); b.heatAt.set(p.x + this.wn.x * 0.6, p.y + 0.2, p.z + this.wn.z * 0.6);
  }

  private chip(at: THREE.Vector3, vx: number, vz: number, c: number, f: number) {
    const { fx, spray } = this.b.ctx, z = fx.range(0.3, 0.45);
    DEBRIS.floor = this.b.floor; DEBRIS.bounce = 0.3;
    spray.emit(Shape.Clods, at, vx * fx.range(0.5, 1.5) + fx.jit(1), fx.range(1.5, 4) * f, vz * fx.range(0.5, 1.5) + fx.jit(1), c, z, z * 1.8, fx.range(0.4, 0.7), GRIT[fx.random() < 0.5 ? 0 : 1], 1, DEBRIS);
  }

  wallHit(impact: number, n: { x: number; z: number }) {
    const b = this.b, l = Math.hypot(n.x, n.z);
    this.wn.x = l > 1e-3 ? n.x / l : -b.fx; this.wn.z = l > 1e-3 ? n.z / l : -b.fz;
    this.wallAge = 0;
    this.touch(this.wn.x, this.wn.z);
    this.impact(clamp((impact - 2) / 14, 0.15, 1), this.wn.x, this.wn.z, 1);
  }

  bump(impact: number, other?: Body) {
    const b = this.b;
    if (other) nrm.set(other.base.x - b.base.x, 0, other.base.z - b.base.z); else nrm.set(b.rx, 0, b.rz);
    const gap = Math.min(nrm.length(), 3) * (other ? 0.5 : 0.8);
    nrm.normalize();
    p.set(b.base.x + nrm.x * gap, b.base.y + 0.35, b.base.z + nrm.z * gap);
    this.impact(clamp((impact - 1) / 12, 0.12, 1), 0, 0, 0.7);
  }

  private impact(f: number, nx: number, nz: number, scale: number) {
    const b = this.b, { fx, spray } = b.ctx;
    if (b.scale <= 0 || this.cool > 0) return;
    this.cool = 0.15;
    spray.carrier = b.vel;
    const at = tmp.copy(p), s = Math.max(0.35, b.scale), c = b.carry(7, 0.6), wet = b.afloat;
    // Throw the fan along the direction of travel, sliding off the wall.
    let tx = b.fx, tz = b.fz;
    const into = tx * nx + tz * nz;
    tx -= nx * into; tz -= nz * into;
    const tl = Math.hypot(tx, tz);
    if (tl > 0.15) { tx /= tl; tz /= tl; } else { tx = -nz; tz = nx; }
    if (!wet) {
      for (let i = fx.count((35 + 120 * f) * scale * s * (b.ctx.lean ? 1.0 : fx.rich ? 2.2 : 1.3)); i > 0; i--) {
        // A loose scatter: most slide on along the wall, some rebound backward or kick down to bounce.
        const rich = !!fx.rich;
        const v = ((rich ? 2.5 : 4) + 9 * fx.random() ** 1.1) * (0.6 + f * 0.6), away = 0.15 + (rich ? 1.0 : 0.7) * fx.random();
        // With fewer sparks, send more of them back toward the chase camera, clear of the bodywork.
        const along = fx.random() < (tl > 0.15 ? (rich ? 0.7 : 0.5) : 0.5) ? fx.range(0.3, 1) : -fx.range(0.2, 0.8);
        const walled = nx !== 0 || nz !== 0, lat = walled ? away : fx.jit(0.8);
        d.set(tx * along + (walled ? nx : -tz) * lat, (rich ? -0.5 : -0.3) + (rich ? 1.6 : 1.4) * fx.random() ** 1.1, tz * along + (walled ? nz : tx) * lat).normalize().multiplyScalar(v);
        this.spark(at, d.x, d.y, d.z, c, GRIND, COOL, 1.1, fx.random() * 0.08, 1.2);
      }
      this.burstK = (1 + f * 1.5) * (1 - 0.4 * fx.light.night) * (fx.rich ? 1 : 0.6); this.burstAt.set(at.x + nx * 0.4, at.y, at.z + nz * 0.4);
      spray.emit(Shape.Flash, at, 0, 0, 0, 1, 0.35 + f * 0.35, 0.4 + f * 0.35, 0.1, CORE, 1, { intensity: 3 + 3 * f, cover: 0.4, decay: 0 });
    }
    if (f > 0.2) for (let i = fx.count((1 + 4 * f) * scale * s * (b.ctx.lean ? 0.6 : 1)); i > 0; i--) this.chip(at, nx * 2.5 + tx * 3, nz * 2.5 + tz * 3, c, 0.7 + f * 0.5);
    if (!wet) for (let i = fx.count((1 + 3 * f) * scale * s * (b.ctx.lean ? 0.6 : 1)); i > 0; i--) spray.emit(Shape.Billow, at, nx + tx * 3, fx.range(0.2, 1), nz + tz * 3, c, 0.3, 0.8 + f * 0.5, 0.45, ROAD_DUST, 0.22, PUFF);
  }
}
const UNDER = [0, 0.1, 0.95] as const;
