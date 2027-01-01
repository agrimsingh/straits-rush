import * as THREE from 'three';
import { clamp } from '../../../core/math';
import type { KartState } from '../../../sim/types';
import type { VehicleView } from '../../../vehicles/core/types';
import type { FxKit } from '../lib';
import type { Spray } from './emit';
import type { SkidMarks } from './skids';

/** What every per-kart effect shares. */
export interface SurfaceCtx {
  fx: FxKit;
  spray: Spray;
  marks: SkidMarks;
  /** 0..1 road wetness around the karts. */
  wet: number;
  /** The renderer draws its own water wakes. */
  renderWater: boolean;
  /** Emission multiplier for rivals when many karts emit. */
  crowd: number;
  /** Tighter budget for low and medium quality in races. */
  lean?: boolean;
  /** Lighter smoke from struck karts. */
  clear?: boolean;
  time: number;
  kart(id: number): Body | undefined;
  /** Contact normal of a wall near p, or null. */
  wall(p: { x: number; y: number; z: number }): { x: number; z: number } | null;
}

const O = [0, 0, 0] as const, PX = [1, 0, 0] as const, PY = [0, 1, 0] as const;
type Ext = Record<string, number>;
const NO_EXT: Ext = {};

/** Kinematics of one kart as surface effects see it. */
export class Body {
  /** Ground contact under the kart centre. */
  readonly base = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  /** Horizontal unit right and back axes of the chassis. */
  rx = 1; rz = 0; bx = 0; bz = 1;
  /** Horizontal unit travel direction. */
  fx = 0; fz = -1;
  /** Ground normal. */
  readonly n = new THREE.Vector3(0, 1, 0);
  speed = 0; floor = 0; wet = 0; dist = 0; scale = 0; focus = false; near = true; present = false;
  /** Body axes including roll. */
  readonly R = new THREE.Vector3(1, 0, 0); readonly U = new THREE.Vector3(0, 1, 0); readonly B = new THREE.Vector3(0, 0, 1);
  k: KartState | null = null;
  h: Record<string, any> | null = null;
  x: Ext = NO_EXT;
  /** Set for one frame after a teleport. */
  jumped = false;
  /** 0..1 brightness of contact sparks, for the shared light. */
  heat = 0; readonly heatAt = new THREE.Vector3(); readonly heatCol = new THREE.Color();
  busy = false;
  private prev = new THREE.Vector3();
  private first = true;
  private tmp = new THREE.Vector3();

  constructor(readonly v: VehicleView, readonly ctx: SurfaceCtx) {}

  reset() { this.first = true; }

  read(dt: number, focus: boolean) {
    const v = this.v, st = v.state, kit = this.ctx.fx, b = this.base;
    const k = (this.k = st.kart);
    this.h = k?.ext?.handling ?? null;
    this.x = this.h?.ext ?? NO_EXT;
    b.copy(v.root.position);
    this.focus = focus;

    const e = v.root.matrixWorld.elements, l = Math.hypot(e[0], e[2]);
    if (l > 0.2) { this.rx = e[0] / l; this.rz = e[2] / l; }
    else if (k) { this.rx = Math.cos(k.heading); this.rz = -Math.sin(k.heading); }
    this.bx = -this.rz; this.bz = this.rx;
    v.toWorld(O, this.tmp); v.toWorld(PX, this.R).sub(this.tmp).normalize(); v.toWorld(PY, this.U).sub(this.tmp).normalize();
    this.B.crossVectors(this.R, this.U);

    this.jumped = this.first || b.distanceToSquared(this.prev) > 100;
    if (this.jumped) { this.prev.copy(b); this.first = false; }
    const kv = k?.vel;
    if (kv) {
      this.vel.set(kv.x, kv.y, kv.z);
      if (kv.y === 0 && dt > 0) this.vel.y = clamp((b.y - this.prev.y) / dt, -20, 20);
    } else if (dt > 0) this.vel.subVectors(b, this.prev).divideScalar(dt);
    this.prev.copy(b);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 1.5) { this.fx = this.vel.x / this.speed; this.fz = this.vel.z / this.speed; } else { this.fx = -this.bx; this.fz = -this.bz; }

    const grounded = st.mode === 'ground' || st.mode === 'water';
    const hop = this.h?.hopHeight ?? 0;
    this.floor = grounded && !st.airborne ? b.y - hop : k && Math.abs(k.groundY - b.y) < 200 ? k.groundY : kit.ground(b, b.y);
    if (k && grounded) this.n.set(k.groundNormal.x, Math.max(0.3, k.groundNormal.y), k.groundNormal.z).normalize(); else this.n.set(0, 1, 0);

    this.dist = focus ? 0 : kit.cam.distanceTo(b);
    this.near = this.dist < 18;
    this.present = !v.carry.active && st.mode !== 'respawn' && v.root.visible && !(k?.ext?.race?.out);
    this.scale = !this.present ? 0 : focus ? Math.max(0.6, kit.density) : kit.visible(b, 8) ? (this.ctx.lean ? 0.5 * kit.lod(b, 14, 45) : kit.lod(b, 16, 90)) * this.ctx.crowd : 0;
  }

  /** World point at chassis offset (x right, z back), `y` above the ground plane. */
  at(x: number, y: number, z: number, o: THREE.Vector3) {
    const dx = this.rx * x + this.bx * z, dz = this.rz * x + this.bz * z;
    return o.set(this.base.x + dx, this.floor - (this.n.x * dx + this.n.z * dz) / this.n.y + y, this.base.z + dz);
  }
  wheel(i: number, y: number, back: number, o: THREE.Vector3, out = 0) {
    const w = this.v.anchors.wheels[i];
    return this.at(w[0] + (w[0] < 0 ? -out : out), y, w[2] + back, o);
  }
  /** World X/Z of a chassis-space vector. */
  wx(x: number, z: number) { return this.rx * x + this.bx * z; }
  wz(x: number, z: number) { return this.rz * x + this.bz * z; }

  /**
   * Carry fraction that leaves a particle behind at `lag` m/s whatever the kart speed,
   * never below `min`.
   */
  carry(lag: number, min = 0.5) { return clamp(1 - lag / Math.max(this.speed, 1), min, 1); }

  get mode() { return this.k?.mode ?? this.v.state.mode; }
  get grounded() { const st = this.v.state; return this.mode === 'ground' && !st.airborne && !this.k?.drift.hopping; }
  get afloat() { return this.mode === 'water' || (this.k?.surface === 'water' && this.mode === 'ground'); }
}
