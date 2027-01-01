import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { Shape, type FxKit, type ParticleInit, type ShapeId } from '../lib';

/** Optional per-particle settings. */
export interface Extra {
  color1?: THREE.Color; intensity?: number; glow?: THREE.Color; glowI?: number;
  grav?: number; drag?: number; stretch?: number; maxStretch?: number; carryStretch?: number; decay?: number;
  fadeIn?: number; fadeOut?: number; floor?: number; bounce?: number; aspect?: number; turb?: number;
  lit?: boolean; flat?: boolean; param?: number; push?: number; cover?: number; core?: number; wind?: number; rot?: number; spin?: number;
}

const NONE: Extra = {};
const STILL = { x: 0, y: 0, z: 0 };

const template = (): ParticleInit => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, cx: 0, cy: 0, cz: 0, carryDecay: 0, carryStretch: undefined, age: 0,
  shape: Shape.Glow, lit: undefined, life: 1, size: 1, size1: 1, color: 0, color1: undefined, intensity: undefined,
  alpha: 1, fadeIn: undefined, fadeOut: undefined, drag: undefined, gravity: undefined, turb: undefined, wind: undefined,
  floor: undefined, bounce: undefined, stretch: undefined, maxStretch: undefined, ny: undefined, aspect: undefined,
  cover: undefined, core: undefined, param: undefined, glow: undefined, glowI: undefined, push: undefined, rot: undefined, spin: undefined,
});

/** Allocation-free particle emission relative to a moving carrier. */
export class Spray {
  private p = template();
  /** Carrier velocity and night factor for the kart being emitted. */
  carrier: Vec3 = STILL;
  constructor(readonly fx: FxKit) {}

  /**
   * Spawn at `at`, `age` seconds back along the carrier's path.
   * `carry` is the fraction of carrier velocity inherited.
   */
  emit(shape: ShapeId, at: Vec3, vx: number, vy: number, vz: number, carry: number, size: number, size1: number, life: number, color: THREE.Color, alpha: number, o: Extra = NONE, age = 0) {
    const p = this.p, c = this.carrier;
    p.shape = shape; p.lit = o.lit;
    p.x = at.x - c.x * age; p.y = at.y - c.y * age; p.z = at.z - c.z * age; p.age = age;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.cx = c.x * carry; p.cy = c.y * carry; p.cz = c.z * carry;
    p.carryDecay = o.decay ?? 1.5; p.carryStretch = o.carryStretch;
    p.size = size; p.size1 = size1; p.life = life; p.color = color; p.color1 = o.color1; p.alpha = alpha;
    p.intensity = o.intensity; p.glow = o.glow; p.glowI = o.glowI; p.cover = o.cover; p.core = o.core; p.param = o.param;
    p.gravity = o.grav; p.drag = o.drag; p.turb = o.turb; p.wind = o.wind;
    p.stretch = o.stretch; p.maxStretch = o.maxStretch; p.aspect = o.aspect;
    p.fadeIn = o.fadeIn; p.fadeOut = o.fadeOut; p.floor = o.floor; p.bounce = o.bounce;
    p.ny = o.flat ? 1 : undefined; p.push = o.push; p.rot = o.rot; p.spin = o.spin;
    this.fx.spawn(p);
  }
  still() { this.carrier = STILL; }
}

export const WATER = new THREE.Color(0.66, 0.69, 0.71);
export const MIST = new THREE.Color(0.6, 0.64, 0.66);
export const ROAD_DUST = new THREE.Color(0.42, 0.4, 0.37);
export const RED_SPILL = new THREE.Color(1, 0.16, 0.08);
