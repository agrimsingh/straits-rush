import * as THREE from 'three';
import { clamp, damp } from '../../../core/math';
import { waterRipple, waterSplash } from '../../../vehicles/core/renderBridge';
import { Emitter, RibbonStyle, Shape, type StrokeOpts, type Trail } from '../lib';
import type { Body } from './body';
import { MIST, WATER, type Extra } from './emit';

const FOAM = new THREE.Color(0.6, 0.62, 0.62), WHITEWATER = new THREE.Color(0.8, 0.82, 0.84);
const p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3();
const N = 10, line = new Float32Array(N * 3);
const SHEET: Extra = { grav: 9.8, drag: 0.8, stretch: 0.07, maxStretch: 0.6, carryStretch: 0.02, decay: 0.3, wind: 0, fadeIn: 0.1 };
const DROP: Extra = { grav: 9.8, drag: 0.5, stretch: 0.04, maxStretch: 0.4, carryStretch: 0.02, decay: 0.6, fadeIn: 0.05, fadeOut: 0.6, wind: 0 };
const CLOUD: Extra = { grav: 0.3, drag: 2.2, decay: 1.8, fadeIn: 0.2, fadeOut: 0.2, stretch: 0.08, maxStretch: 2, wind: 0.3 };
const CHURN: Extra = { grav: 9.8, drag: 0.8, stretch: 0.06, maxStretch: 0.5, carryStretch: 0.02, decay: 0.3, wind: 0, fadeIn: 0.06, fadeOut: 0.6, push: 0.5 };
const RING: Extra = { flat: true, param: 0.09, fadeIn: 0.1, fadeOut: 0.15 };
const FAN: StrokeOpts & { lit: boolean } = { lit: true, style: RibbonStyle.Curtain, color: WATER, param: 1.6 };
// Rises off the hull, crests and falls back.
const fanShape = (t: number) => 0.3 + 0.7 * Math.sin(Math.min(1, t * 0.95 + 0.05) * Math.PI) ** 0.8;

/** Hull spray, mist, splashes and close-in wake foam for one kart. */
export class Hull {
  private sheetE = [new Emitter(), new Emitter()]; private dropE = [new Emitter(), new Emitter()]; private mistE = [new Emitter(), new Emitter()]; private washE = new Emitter(); private idleE = new Emitter();
  private centre: Trail | null = null; private arms: Trail[] = [];
  private slipGuess = 0; private power = 0; private surge = 0; private lastLand = -1; private pending = 0; private pendingAt = 0;

  constructor(private b: Body) {}

  private trails() {
    if (this.centre) return;
    const { fx, renderWater } = this.b.ctx;
    // With the renderer's broad wake underneath, add only short, crisp foam near the hull.
    if (renderWater && fx.rich) {
      // The rich tier adds only the churned whitewater right behind the stern.
      this.centre = fx.trail({ lit: true, style: RibbonStyle.Wake, color: WHITEWATER, life: 0.45, spacing: 0.8, maxPoints: 32, fadeOut: 0.4, width: 1.3, width1: 2.2, alpha: 0.85 });
      return;
    }
    const life = renderWater ? 0.7 : 2.2, maxPoints = renderWater ? 48 : 96;
    const o = { lit: true, style: RibbonStyle.Wake, color: FOAM, life, spacing: 1, maxPoints, fadeOut: 0.15 };
    this.centre = fx.trail({ ...o, width: 1.2, width1: 3.2, alpha: 0.6 });
    // Over the renderer's wake the arms read as flat wedges, so leave them out.
    this.arms = renderWater ? [] : [0, 1].map(() => fx.trail({ ...o, life: life * 1.2, width: 0.6, width1: 1.6, alpha: 0.6 }));
  }
  private stop(clear = false) {
    if (!this.centre) return;
    for (const t of [this.centre, ...this.arms]) { if (clear) t.clear(); else t.stop(); }
  }

  landed() { this.lastLand = this.b.ctx.time; }
  /** `impact` 0..1. Deferred a frame so a matching `land` is known. */
  splash(impact: number) {
    const m = impact > 1.5 ? clamp(impact / 16, 0, 1) : clamp(impact, 0, 1);
    this.pending = Math.max(this.pending, m, 0.15); this.pendingAt = this.b.ctx.time;
  }

  update(dt: number) {
    const b = this.b, { fx, spray } = b.ctx, x = b.x, k = b.k;
    if (b.jumped) this.stop();
    spray.carrier = b.vel;
    if (this.pending > 0) { const m = this.pending; this.pending = 0; if (b.scale > 0) this.burst(m); }
    const touching = b.present && b.afloat && !k?.drift.hopping && (x.waterContact === undefined || x.waterContact > 0);
    if (!touching) { this.power = 0; this.surge = 0; this.stop(); return; }

    // Sideways slide in m/s, positive toward the kart's left.
    const slide = x.waterSlipSpeed !== undefined && x.waterWake !== undefined ? x.waterSlipSpeed : this.slipGuess = damp(this.slipGuess, -(b.vel.x * b.rx + b.vel.z * b.rz) - (k?.yawRate ?? 0) * Math.min(b.speed, 30) * 0.25, 5, dt);
    const want = x.waterWake !== undefined ? x.waterWake * 1.15 : clamp((b.speed / 28) * 0.92 + Math.abs(slide) / 20, 0, 1.1);
    this.power = damp(this.power, clamp((want - 0.06) * 1.1, 0, 1.15), 10, dt);
    this.surge = Math.max(damp(this.surge, 0, 3, dt), (x.waterSplash ?? 0) * 0.6);
    const slip = clamp(slide / 10, -1, 1), P = this.power;
    const hw = Math.abs(b.v.anchors.wheels[1][0]) || 0.6, y0 = 0.05;
    const sx = -b.fz, sz = b.fx; // right of travel

    const lean = !!b.ctx.lean;
    if (P > 0.05 && b.dist < 80 && !(lean && b.ctx.renderWater && !b.focus)) {
      this.trails();
      if (!b.ctx.renderWater || (fx.rich && b.near)) this.centre!.move(b.at(0, y0, 1.1, p), 0.7 + 0.5 * P, Math.min(1, P * 1.3), UP);
      const spread = Math.min(4.5, b.speed * 0.16);
      this.arms.forEach((t, i) => {
        const s = i ? 1 : -1;
        t.drift.set(sx * s * spread, 0, sz * s * spread);
        t.move(b.at(s * hw, y0, -0.3, p), 1, Math.min(1, P * 1.2 + Math.max(0, -s * slip) * 0.6), UP);
      });
    } else this.stop();

    const s = b.scale * (b.dist > 50 ? 0.5 : 1);
    if (s <= 0) return;
    if (P < 0.25 && b.near) {
      for (let n = this.idleE.take(1.6, dt); n > 0; n--) {
        b.at(0, y0, 0, p);
        if (b.ctx.renderWater) waterRipple(p, 0.35);
        else spray.emit(Shape.Ripple, p, 0, 0, 0, 0, 1.4, 4.5, 1.8, WATER, 0.4, RING);
      }
    }
    if (P < 0.04) return;
    b.busy = true;
    SHEET.floor = CLOUD.floor = CHURN.floor = b.floor - 0.05;
    const rich = !!fx.rich;
    const soft = b.focus ? 0.85 : 1;
    const dirX = b.fx, dirZ = b.fz, time = b.ctx.time;

    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      // The leading flank throws more water in a slide.
      const lead = clamp(-side * slip, -1, 1), push = Math.max(0, lead);
      const g = clamp(P * (0.85 + lead * 0.5) + this.surge * 0.4 + push * 0.15, 0.05, 1.4);
      const ox = i ? (b.rx + sx) / 2 : -(b.rx + sx) / 2, oz = i ? (b.rz + sz) / 2 : -(b.rz + sz) / 2;
      const oo = 0.8 + g + push * 0.8;

      // Flat ribbons show their edges from low angles, so the rich tier builds the spray from clumps alone.
      if (!rich && (lean ? b.focus : b.near) && g > 0.2) {
        // Thin sheets of water peeling off the hull, leaning outward and falling back.
        const tilt = 0.6 + 0.2 * push;
        // side = cross(tangent, up); with the tangent pointing back, choose up so +across is the lip.
        const lx = side * tilt, ly = 1 - tilt * 0.4, ux = ly, uy = -lx;
        nrm.set(-dirZ * ux, uy, dirX * ux);
        FAN.up = nrm;
        for (let l = 0; l < (lean ? 1 : 2); l++) {
          b.at(side * (hw + 0.05), 0, -0.5 + l * 0.6, p);
          const fl = 0.88 + 0.1 * Math.sin(time * 7 + l * 2.1 + i * 1.3) + 0.06 * Math.sin(time * 17 + l);
          const len = (1.6 + 1.5 * g) * fl, out = (0.5 + 0.6 * oo) * fl * (1 - l * 0.3), hgt = (0.55 + 0.6 * g + 0.6 * push) * fl * (1 - l * 0.25);
          for (let m = 0; m < N; m++) {
            const t = m / (N - 1), w = hgt * fanShape(t) * 0.5, o = out * t * (2 - t) * 0.9 + w * tilt, d = len * t;
            line[m * 3] = p.x - dirX * d + ox * o; line[m * 3 + 1] = p.y + w * ly; line[m * 3 + 2] = p.z - dirZ * d + oz * o;
          }
          FAN.width = FAN.width1 = hgt; FAN.alpha = Math.min(1, g * 1.2) * soft; FAN.seed = i * 0.37 + l * 0.21 + b.v.id * 0.11;
          fx.stroke(line, N, FAN, fanShape);
        }
      }
      const c = b.carry(2.5, 0.8);
      if (rich) {
        // A heavy, low mass of whitewater off the flank, with clumps of drops thrown past its lip.
        const k2 = 0.6 + g * 0.6, share = b.focus ? 1 : 0.6;
        for (let n = this.sheetE[i].take(44 * g * s * share, dt, 8); n > 0; n--) {
          // The lower, denser half stays at the waterline; the rest fans up and out.
          const low = n & 1;
          b.at(side * (hw + 0.15), 0.12, fx.range(-0.9, 0.9), p);
          const o = fx.range(1.2, 2.6) * oo * (low ? 0.8 : 1.1), z = fx.range(0.35, 0.55) * (0.7 + g * 0.5), back = fx.range(0.5, 3);
          const up = (low ? fx.range(0.8, 1.8) : fx.range(2.2, 3.8)) * k2 * (1 + push * 0.3);
          spray.emit(Shape.Curtain, p, ox * o - dirX * back, up, oz * o - dirZ * back, c, z, z * 1.9, fx.range(0.4, 0.6), WHITEWATER, (low ? 0.95 : 0.7) * soft, CHURN, fx.random() * dt);
        }
        if (b.dist < 45) for (let n = this.dropE[i].take(32 * g * s * share, dt, 8); n > 0; n--) {
          b.at(side * (hw + 0.3), 0.25, fx.range(-0.7, 1.2), p);
          const o = fx.range(1.8, 3.4) * oo, z = fx.range(0.4, 0.6);
          spray.emit(Shape.Droplets, p, ox * o, fx.range(2.6, 4.4) * k2, oz * o, c, z, z * 1.7, fx.range(0.45, 0.7), WHITEWATER, 1, DROP, fx.random() * dt);
        }
        for (let n = this.mistE[i].take(5 * g * s, dt, 2); n > 0; n--) {
          b.at(side * (hw + 0.6), 0.3, fx.range(0.6, 1.4), p);
          const o = fx.range(0.8, 2.2) * oo;
          spray.emit(Shape.Haze, p, ox * o - dirX, fx.range(0.5, 1.1), oz * o - dirZ, b.carry(5, 0.6), 0.5, fx.range(1.2, 1.7), fx.range(0.5, 0.8), MIST, 0.13 * soft, CLOUD, fx.random() * dt);
        }
        continue;
      }
      for (let n = this.sheetE[i].take((lean ? 8 : 12) * g * s, dt, 6); n > 0; n--) {
        b.at(side * hw, 0.1, fx.range(-0.7, 0.6), p);
        const o = fx.range(0.9, 2.0) * oo, z = fx.range(0.4, 0.6) * (0.7 + g * 0.5);
        spray.emit(Shape.Curtain, p, ox * o, fx.range(2.4, 4) * (0.6 + g * 0.6), oz * o, c, z, z * 2, fx.range(0.4, 0.6), WATER, (0.7 + 0.3 * fx.light.night) * soft, SHEET, fx.random() * dt);
      }
      if (b.dist < (lean ? 30 : 45)) for (let n = this.dropE[i].take((lean ? 13 : 22) * g * s, dt, 8); n > 0; n--) {
        b.at(side * (hw + 0.15), 0.2, fx.range(-0.6, 0.9), p);
        const o = fx.range(1.5, 3.4) * oo, z = fx.range(0.4, 0.65);
        spray.emit(Shape.Droplets, p, ox * o, fx.range(2.2, 4.5) * (0.6 + g * 0.5), oz * o, c, z, z * 1.7, fx.range(0.45, 0.7), WATER, 1, DROP, fx.random() * dt);
      }
      for (let n = this.mistE[i].take((lean ? 3 : 6) * g * s, dt, 3); n > 0; n--) {
        b.at(side * (hw + 0.4), 0.3, fx.range(0.2, 1), p);
        const o = fx.range(0.8, 2.2) * oo;
        spray.emit(Shape.Haze, p, ox * o - dirX, fx.range(0.6, 1.4), oz * o - dirZ, b.carry(5, 0.6), 0.5, fx.range(1.2, 1.8) * (lean ? 0.7 : 1), fx.range(0.6, 0.9), MIST, 0.14 * soft, CLOUD, fx.random() * dt);
      }
    }
    // Stern wash.
    if (P > 0.4) for (let n = this.washE.take(10 * P * s, dt, 4); n > 0; n--) {
      b.at(fx.jit(0.3), 0.1, 1, p);
      spray.emit(Shape.Droplets, p, -dirX * 3 + fx.jit(1), fx.range(1.2, 2.4), -dirZ * 3 + fx.jit(1), b.carry(6, 0.4), 0.4, 0.8, 0.4, WATER, 0.7 * soft, DROP);
    }
  }

  private burst(m: number) {
    const b = this.b, { fx, spray, renderWater } = b.ctx, s = Math.max(0.35, b.scale);
    this.surge = Math.max(this.surge, m);
    const cx = b.base.x, cz = b.base.z, y = b.k && b.mode !== 'water' ? b.k.groundY : b.floor;
    SHEET.floor = CLOUD.floor = y - 0.05;
    const c = b.carry(4.5, 0.6), f = 0.55 + m * 0.6, soft = b.focus ? 0.85 : 1;
    p.set(cx, y + 0.06, cz);
    // The renderer already splashes on `land`; cover drive-ins and hops.
    if (renderWater && Math.abs(this.lastLand - this.pendingAt) > 0.15) waterSplash(p, 0.2 + m * 0.5);
    if (!renderWater) spray.emit(Shape.Ripple, p, 0, 0, 0, c * 0.5, 1.5, 5 + 4 * m, 0.8 + m * 0.6, WATER, 0.55, RING);
    if (fx.rich) {
      CHURN.floor = y - 0.05;
      const n = fx.count((20 + 24 * m) * s);
      for (let i = 0; i < n; i++) {
        const a = ((i + fx.random()) / n) * 6.283, lx = Math.cos(a), lz = Math.sin(a), ax = b.wx(lx, lz), az = b.wz(lx, lz);
        const k = lz > 0.3 ? 0.3 : lz < -0.7 ? 0.6 : 1;
        p.set(cx + ax * 0.8, y + 0.15, cz + az * 0.8);
        const o = fx.range(2.6, 4.4) * f, up = fx.range(2.6, 4.8) * f * k, z = fx.range(0.5, 0.75) * (0.7 + f * 0.4), life = 0.6 + 0.4 * m;
        if (k > 0.5) spray.emit(Shape.Curtain, p, ax * o, up, az * o, c, z, z * 2, fx.range(0.6, 0.9) * life, WHITEWATER, 0.8 * soft, CHURN);
        spray.emit(Shape.Droplets, p, ax * o * 1.3, up * fx.range(1.1, 1.5) + 0.8, az * o * 1.3, c, z, z * 2.2, fx.range(0.7, 1) * life, WHITEWATER, Math.max(0.5, k), DROP);
        // A low collar of foam around the waterline.
        if (i & 1) spray.emit(Shape.Curtain, p, ax * o * 1.1, fx.range(1, 1.8) * f, az * o * 1.1, c, z, z * 2, 0.7 * life, WHITEWATER, (k > 0.5 ? 0.9 : 0.5) * soft, CHURN);
      }
      return;
    }
    const lean = !!b.ctx.lean, n = fx.count((12 + 16 * m) * s * (lean ? 0.65 : 0.9));
    for (let i = 0; i < n; i++) {
      // A crown around the hull, lighter toward the chase camera.
      const a = ((i + fx.random()) / n) * 6.283, lx = Math.cos(a), lz = Math.sin(a), ax = b.wx(lx, lz), az = b.wz(lx, lz);
      const k = lz > 0.4 ? 0.5 : lz < -0.7 ? 0.7 : 1;
      p.set(cx + ax * 0.7, y + 0.15, cz + az * 0.7);
      const o = fx.range(1.8, 3.4) * f, up = fx.range(4, 6.5) * f * k, z = fx.range(0.65, 0.9) * (0.7 + f * 0.4) * (lean ? 0.8 : 1), life = 0.6 + 0.4 * m;
      spray.emit(Shape.Curtain, p, ax * o, up, az * o, c, z, z * 2, fx.range(0.55, 0.85) * life, WATER, (lean ? 0.9 : 0.65) * soft * (0.4 + 0.6 * k), SHEET);
      if (!lean || i & 1) spray.emit(Shape.Droplets, p, ax * o * 1.3, up * fx.range(0.9, 1.3), az * o * 1.3, c, z, z * 2, fx.range(0.65, 0.95) * life, WATER, 0.8 * k, DROP);
    }
    for (let i = fx.count((2 + 4 * m) * s * (b.ctx.lean ? 0.5 : 1)); i > 0; i--) {
      const lx = i & 1 ? 1 : -1, lz = fx.jit(0.6), ax = b.wx(lx, lz), az = b.wz(lx, lz), o = fx.range(1.5, 3.5) * f;
      p.set(cx + ax, y + 0.4, cz + az);
      spray.emit(Shape.Haze, p, ax * o, fx.range(1, 2.5) * f, az * o, c, 0.7, 1.8 + 1.2 * m, fx.range(0.8, 1.2) * (0.5 + 0.5 * m), MIST, 0.18, CLOUD);
    }
  }

  dispose() { this.centre?.release(); for (const t of this.arms) t.release(); }
}
