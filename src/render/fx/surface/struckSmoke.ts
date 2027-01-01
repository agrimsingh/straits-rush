/** Lighter tyre smoke and landing dust for struck karts on medium and low, so the kart stays in view. */
import * as THREE from 'three';
import { clamp } from '../../../core/math';
import { Emitter, Shape } from '../lib';
import type { Body } from './body';
import { ROAD_DUST, type Extra } from './emit';
import type { SurfaceLook } from './surfaces';

const p = new THREE.Vector3();
const SMOKE = new THREE.Color(0.58, 0.63, 0.72);
const LOW: Extra = { grav: 0, drag: 3, decay: 1.2, fadeIn: 0.08, fadeOut: 0.3, core: 0.8, aspect: 2, rot: 0, spin: 0, wind: 0.1, param: 0.3 };
/** Seconds the lighter smoke outlasts the knock, covering the tail of the slide. */
const TAIL = 0.6;

export class StruckSmoke {
  private e = new Emitter();
  private left = 0;
  private flip = 0;

  constructor(private b: Body) {}

  /** Mark a hit, so a landing on the way down counts too. */
  hit() { this.left = Math.max(this.left, TAIL); }
  reset() { this.left = 0; }

  /** Whether this kart is struck or just recovering. */
  step(dt: number, spinning: boolean) {
    if (spinning || this.b.h?.mode === 'knocked') this.left = TAIL;
    else if (this.left > 0) this.left -= dt;
    return this.left > 0;
  }
  get on() { return this.left > 0 || this.b.h?.mode === 'knocked'; }

  /** One low puff leaving sideways across the view, thinner in front of the kart. */
  private puff(side: number, back: number, v: number, size: number, life: number, col: THREE.Color, a: number, age = 0) {
    const b = this.b, cam = b.ctx.fx.cam;
    let cx = cam.x - b.base.x, cz = cam.z - b.base.z;
    const l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l;
    const sx = -cz * side, sz = cx * side, o = 0.85;
    p.set(b.base.x + sx * o + cx * back, b.floor + 0.2, b.base.z + sz * o + cz * back);
    LOW.floor = b.floor - 0.25;
    const k = b.focus ? 0.8 : 1;
    b.ctx.spray.emit(Shape.Billow, p, sx * v + cx * 0.5, 0.15, sz * v + cz * 0.5, b.carry(5, 0.6), 0.25, size, life, col, a * k, LOW, age);
  }

  trail(L: SurfaceLook, effort: number, s: number, dt: number) {
    const fx = this.b.ctx.fx, col = L.kind === 'paved' ? SMOKE : L.dust;
    LOW.param = L.loose ? 1 : 0.3;
    for (let n = this.e.take(L.rate * 1.1 * effort * s, dt, 6); n > 0; n--) {
      const side = (this.flip ^= 1) ? 1 : -1;
      this.puff(side, fx.range(-0.4, 0.5), fx.range(1.5, 3), fx.range(0.55, 0.7), fx.range(0.4, 0.55), col, L.alpha * 1.4 * clamp(effort + 0.3, 0.5, 1), fx.random() * dt);
    }
  }

  land(L: SurfaceLook, f: number, s: number, dull: number) {
    const fx = this.b.ctx.fx, col = L.loose || L.kind === 'ice' ? L.dust : ROAD_DUST;
    LOW.param = L.loose ? 1 : 0.5;
    const count = fx.count((4 + 6 * f) * s * dull);
    for (let n = 0; n < count; n++) this.puff(n & 1 ? 1 : -1, fx.range(-0.6, 0.4), fx.range(2.5, 4.5), 0.5 + f * 0.3, fx.range(0.35, 0.5), col, (L.loose ? L.alpha + 0.1 : 0.3) * 0.7);
  }
}
