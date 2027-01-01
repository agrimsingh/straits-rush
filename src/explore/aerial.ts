import { clamp, damp, type Vec3 } from '../core/math';
import { RoamGuide } from '../sim/race/edge/guide';

export interface AirIntent { forward: number; left: number; up: number; yaw: number; pitch: number; run: boolean }

/** Smooth free-flying camera. */
export class Aerial {
  pos: Vec3 = { x: 0, y: 0, z: 0 };
  vel: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0; pitch = 0; roll = 0;
  private rise = 0;
  /** Soft limit on the playable edge; replaces the outer clamp when set. */
  readonly edge = new RoamGuide();
  private bounds = { minX: -2500, maxX: 2300, minZ: -1900, maxZ: 2500 };

  constructor(private ground: (x: number, z: number) => number) {}

  start(pos: Vec3, yaw: number, pitch: number, lift: boolean) {
    this.pos = { x: pos.x, y: pos.y, z: pos.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = yaw; this.pitch = pitch; this.roll = 0;
    this.rise = lift ? 1.8 : 0;
    this.edge.reset();
  }

  get altitude() { return this.pos.y - this.ground(this.pos.x, this.pos.z); }

  update(dt: number, m: AirIntent) {
    this.yaw += m.yaw;
    this.pitch = clamp(this.pitch + m.pitch, -1.55, 1.4);
    if (dt <= 0) return;
    const alt = this.altitude;
    const speed = clamp(10 + alt * 0.55, 10, 110) * (m.run ? 3 : 1);
    const f = m.forward, l = m.left, u = m.up;
    if (Math.abs(f) + Math.abs(l) + Math.abs(u) > 0.2) this.rise = 0;
    // Forward movement stays nearly level; looking steeply down descends faster.
    const tilt = (Math.abs(this.pitch) < 0.5 ? 0 : (this.pitch - Math.sign(this.pitch) * 0.5) * 1.3) + this.pitch * 0.15, ch = Math.cos(tilt);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let tx = (-sy * f * ch - cy * l) * speed, ty = (Math.sin(tilt) * f + u * 0.6) * speed, tz = (-cy * f * ch + sy * l) * speed;
    if (this.rise > 0) {
      this.rise -= dt;
      const e = Math.sin(Math.PI * clamp(1 - this.rise / 1.8, 0, 1));
      ty = 24 * e + 2; tx = sy * 8 * e; tz = cy * 8 * e;
      this.pitch = damp(this.pitch, -0.38, 1.6, dt);
    }
    const k = this.rise > 0 ? 5 : Math.abs(f) + Math.abs(l) + Math.abs(u) > 0.05 ? 2.6 : 3.2;
    this.vel.x = damp(this.vel.x, tx, k, dt); this.vel.y = damp(this.vel.y, ty, k, dt); this.vel.z = damp(this.vel.z, tz, k, dt);
    const b = this.bounds;
    if (this.edge.bounds) {
      const turn = this.edge.fly(this.pos, this.vel, dt, f > 0.3);
      // Only turn the view when flying forward; strafing and backing up just ease off.
      if (f > 0.3) this.yaw += turn;
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    } else {
      this.pos.x = clamp(this.pos.x + this.vel.x * dt, b.minX, b.maxX);
      this.pos.z = clamp(this.pos.z + this.vel.z * dt, b.minZ, b.maxZ);
    }
    const floor = Math.max(this.ground(this.pos.x, this.pos.z), 1) + 1.5;
    this.pos.y = clamp(this.pos.y + this.vel.y * dt, Math.min(floor, this.pos.y + 6 * dt), 1100);
    if (this.pos.y <= floor + 1e-3 && this.vel.y < 0) this.vel.y = 0;
    const side = (this.vel.x * -cy + this.vel.z * sy) / speed;
    const turn = clamp(m.yaw / dt, -2, 2);
    this.roll = damp(this.roll, clamp(side * 0.035 + turn * 0.012, -0.05, 0.05), 4, dt);
  }
}
