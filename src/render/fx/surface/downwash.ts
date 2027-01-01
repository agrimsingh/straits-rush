import * as THREE from 'three';
import { clamp, type Vec3 } from '../../../core/math';
import { waterRipple } from '../../../vehicles/core/renderBridge';
import type { FxBurst } from '../core/types';
import { Emitter, Shape } from '../lib';
import type { SurfaceCtx } from './body';
import { MIST, ROAD_DUST, WATER, type Extra } from './emit';
import { surfaceLook, type SurfaceLook } from './surfaces';

/** Ground under a point. */
export type Probe = (p: Vec3) => { y: number; surface: string; offroad: number } | null;

interface Wash { x: number; y: number; z: number; alt: number; k: number; left: number; look: SurfaceLook; dust: Emitter; ring: Emitter; kart?: number; turn: number }
const p = new THREE.Vector3();
const DUST: Extra = { grav: 0, drag: 2.6, fadeIn: 0.2, fadeOut: 0.25, decay: 0, wind: 0.1, param: 0.6, core: 0.8, aspect: 2.2, rot: 0, spin: 0, push: 0.2 };
const RING: Extra = { flat: true, param: 0.12, fadeIn: 0.15, fadeOut: 0.2 };
const FLOW: Extra = { grav: 0, drag: 2.2, fadeIn: 0.2, fadeOut: 0.3, decay: 0, wind: 0.1, param: 1, core: 0.7, aspect: 2.7, stretch: 0.4, maxStretch: 2.2 };
const WASH_DUST = new THREE.Color(0.54, 0.52, 0.49);
const SKIM: Extra = { grav: 6, drag: 1, wind: 0 };

/**
 * Rotor downwash. One call gives a short pulse; calling at least every 0.3 s from the same
 * source sustains it. Strength falls off with height above the ground.
 */
export class Downwash {
  private list: Wash[] = [];
  constructor(private ctx: SurfaceCtx, private probe: Probe, private ground: (p: Vec3) => number | null) {}

  readonly add: FxBurst = (pos, o = {}) => {
    let w = this.list.find((e) => (o.kart !== undefined ? e.kart === o.kart : e.kart === undefined && Math.hypot(e.x - pos.x, e.z - pos.z) < 5));
    const hit = this.probe(pos);
    let surface: string = o.item ?? hit?.surface ?? ''; const y = hit?.y ?? this.ground(pos);
    const near = o.kart !== undefined ? this.ctx.kart(o.kart)?.k : null;
    if (!surface && near && Math.hypot(near.pos.x - pos.x, near.pos.z - pos.z) < 12) surface = near.surface;
    if (y === null) return;
    const alt = Math.max(0, pos.y - y);
    if (alt > 14) return;
    if (!w) {
      if (this.list.length >= 6) this.list.shift();
      w = { x: 0, y: 0, z: 0, alt: 0, k: 0, left: 0, look: surfaceLook(surface), dust: new Emitter(), ring: new Emitter(), kart: o.kart, turn: 0 };
      w.ring.take(0.9, 1);
      this.list.push(w);
    }
    w.x = pos.x; w.y = y; w.z = pos.z; w.alt = alt; w.left = 0.6;
    w.k = clamp(o.scale ?? 1, 0, 3) * (1 - alt / 16);
    w.look = surfaceLook(surface || 'asphalt', hit?.offroad);
  };

  update(dt: number) {
    const { fx, spray, time } = this.ctx;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i];
      if ((w.left -= dt) <= 0) { this.list.splice(i, 1); continue; }
      p.set(w.x, w.y + 0.06, w.z);
      const s = fx.visible(p, 6) ? fx.lod(p, 20, 90) : 0;
      if (s <= 0 || w.k < 0.03 || w.look.kind === 'none') continue;
      spray.still();
      const water = w.look.kind === 'water', k = w.k * Math.min(1, w.left * 4), R = 0.6 + w.alt * 0.08, R0 = Math.max(1.8, R + 0.8), dim = 1 - 0.4 * fx.light.night;
      if (water && w.ring.take(3.5, dt)) {
        if (this.ctx.renderWater) waterRipple(p, 0.3 + k * 0.4);
        spray.emit(Shape.Ripple, p, 0, 0, 0, 0, R * 1.5, R + 6 * (0.6 + k * 0.4), 1.5, WATER, (this.ctx.renderWater ? 0.25 : 0.45) * Math.min(1, k + 0.2), RING);
      }
      DUST.floor = w.y;
      const col = water ? MIST : w.look.kind === 'paved' ? ROAD_DUST : w.look.dust;
      const rate = (water ? 20 : w.look.loose ? 40 : 36) * Math.min(1.5, k + 0.3) * s;
      if (fx.rich) {
        // A continuous, uneven ring streaming outward.
        FLOW.floor = w.y - 0.2;
        const tint = w.look.kind === 'paved' ? WASH_DUST : col;
        FLOW.param = 2;
        for (let n = w.dust.take(rate * 1.5, dt, 8); n > 0; n--) {
          // Golden-angle steps keep the ring evenly filled.
          w.turn = (w.turn + 2.4) % 6.283;
          const a = w.turn + fx.range(-0.2, 0.2), cx = Math.cos(a), cz = Math.sin(a), v = fx.range(3.5, 5) * (0.6 + k * 0.4);
          const uneven = clamp(0.7 + 0.3 * (Math.sin(a * 3 + time * 0.8) + Math.sin(a * 5 - time * 1.3)), 0.45, 1.15);
          const r = R0 + fx.range(0, 0.8);
          p.set(w.x + cx * r, w.y + 0.3, w.z + cz * r);
          spray.emit(Shape.Volume, p, cx * v, fx.range(0.1, 0.5), cz * v, 0, 1.3, fx.range(2.1, 2.6), fx.range(0.8, 1.2), tint, (water ? 0.25 : w.look.loose ? 0.4 : 0.22 + 0.1 * fx.light.night) * uneven * Math.min(1.2, 0.4 + k), FLOW);
        }
        continue;
      }
      for (let n = w.dust.take(rate, dt, 8); n > 0; n--) {
        // Broken arcs of dust skimming outward, starting clear of the kart.
        const a = fx.range(0, 6.283);
        if (Math.sin(a * 3 + time * 0.8) + Math.sin(a * 5 - time * 1.3) < -0.4) continue;
        const cx = Math.cos(a), cz = Math.sin(a), v = fx.range(3, 5) * (0.6 + k * 0.4);
        p.set(w.x + cx * R0, w.y + 0.2, w.z + cz * R0);
        spray.emit(water ? Shape.Haze : Shape.Billow, p, cx * v, fx.range(0, 0.3), cz * v, 0, 0.45, fx.range(0.8, 1.1), fx.range(0.7, 1.1), col, (water ? 0.2 : w.look.loose ? 0.4 : 0.3) * dim * Math.min(1.2, 0.4 + k), DUST);
        if (water && n % 3 === 0) spray.emit(Shape.Droplets, p, cx * v, fx.range(1, 2), cz * v, 0, 0.5, 0.9, 0.5, WATER, 0.7, SKIM);
        else if (w.look.loose && w.look.kind !== 'sand' && n % 4 === 0) spray.emit(w.look.kind === 'grass' ? Shape.Clippings : Shape.Clods, p, cx * v, fx.range(1, 2), cz * v, 0, 0.4, 0.7, 0.6, w.look.chips[n % w.look.chips.length], 1, SKIM);
      }
    }
  }
}
