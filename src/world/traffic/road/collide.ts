/** Forgiving arcade contact between the player's kart and traffic. */
import type { SimApi } from '../../../sim/sim';
import { hasEffect, type KartState } from '../../../sim/types';
import type { Parking } from './parking';
import { angDiff, type TrafficSim, type Veh } from './sim';

export class KartContact {
  alpha = 1;
  enabled = true;
  private cool = 0;
  parking: Parking | null = null;
  /** Opacity applied when drawing; vehicles hidden by it cannot be hit. */
  veil: ((x: number, y: number, z: number, length: number) => number) | null = null;
  constructor(readonly traffic: TrafficSim, private onHit: (v: Veh, strength: number, x: number, y: number, z: number) => void) {}

  step(sim: SimApi, dt: number) {
    this.cool -= dt;
    if (!this.enabled) return;
    for (const k of sim.karts) if (k.kind === 'player' && k.mode !== 'respawn' && k.mode !== 'rail' && k.mode !== 'wall') this.solve(sim, k, dt);
  }

  private solve(sim: SimApi, k: KartState, dt: number) {
    const r = Math.min(1, k.radius || 0.9) * 0.9;
    const parked = this.parking?.live;
    if (parked) for (let i = 0; i < parked.length; i++) this.hit(sim, k, dt, r, parked[i].body, 1);
    for (const v of this.traffic.cars) if (v.alive && v.fade >= 0.5) this.hit(sim, k, dt, r, v, 0.5);
  }

  private hit(sim: SimApi, k: KartState, dt: number, r: number, v: Veh, solid: number) {
    const al = this.alpha;
    const x = v.px + (v.x - v.px) * al, z = v.pz + (v.z - v.pz) * al;
    const dx = k.pos.x - x, dz = k.pos.z - z;
    if (Math.abs(dx) > 9 || Math.abs(dz) > 9 || k.pos.y > v.y + v.C.height || k.pos.y < v.y - 1.5) return;
    if (this.veil && this.veil(x, v.y, z, v.C.length) < solid) return;
    const h = v.ph + angDiff(v.h - v.ph) * al, fx = -Math.sin(h), fz = -Math.cos(h), lx = fz, lz = -fx;
    // Rounded box
    const hl = v.half, hw = v.C.width / 2, a = dx * fx + dz * fz, b = dx * lx + dz * lz;
    const ca = Math.max(-hl, Math.min(hl, a)), cb = Math.max(-hw, Math.min(hw, b));
    let na = a - ca, nb = b - cb, depth: number;
    const d = Math.hypot(na, nb);
    if (d >= r) return;
    if (d > 1e-4) { na /= d; nb /= d; depth = r - d; }
    else if (hl - Math.abs(a) < hw - Math.abs(b)) { na = a < 0 ? -1 : 1; nb = 0; depth = r + hl - Math.abs(a); }
    else { na = 0; nb = b < 0 ? -1 : 1; depth = r + hw - Math.abs(b); }
    const nx = na * fx + nb * lx, nz = na * fz + nb * lz;
    const two = v.C.kind === 'rider';
    // At most ~6 m/s of correction beyond the kart's own motion, so nothing teleports.
    const push = Math.min(depth, 0.25 + Math.abs(k.speed) * dt) * (two ? 0.6 : 1);
    const vx = fx * v.v, vz = fz * v.v;
    const rel = -((k.vel.x - vx) * nx + (k.vel.z - vz) * nz);
    k.pos.x += nx * push; k.pos.z += nz * push;
    if (hasEffect(k, 'invincible')) { v.stun = 1.5; v.v = 0; return; }
    if (rel <= 0) return;
    const dirn = k.speed < 0 ? -1 : 1, kx = -Math.sin(k.heading) * dirn, kz = -Math.cos(k.heading) * dirn;
    const into = Math.max(0, -(kx * nx + kz * nz));
    const sp = Math.abs(k.speed);
    // Shed the into-surface component, slide along the rest.
    if (na > 0.5 && sp < v.v) {
      // Bumped from behind: carry the kart along gently.
      k.speed = Math.max(k.speed, Math.min(v.v, k.speed + 20 * dt));
    } else if (into > 0.05) {
      let tx = kx + nx * into, tz = kz + nz * into, tl = Math.hypot(tx, tz);
      if (tl < 0.25 && Math.abs(na) > 0.7) { const side = b >= 0 ? 1 : -1; tx = lx * side; tz = lz * side; tl = 1; }
      else if (tl < 0.25) { const side = v.v > 1 || a > 0 ? 1 : -1; tx = fx * side; tz = fz * side; }
      const want = Math.atan2(-tx * dirn, -tz * dirn);
      const turn = angDiff(want - k.heading), maxT = (into > 0.7 ? 3 : 6) * dt + (this.cool <= 0 && rel > 6 ? 0.25 : 0);
      k.heading += Math.max(-maxT, Math.min(maxT, turn));
      const keep = Math.max(1 - into * 0.85, 0.3);
      const along = Math.max(0, (vx * tx + vz * tz) / (tl || 1));
      const target = Math.max(along * 0.8, sp * (this.cool <= 0 ? keep : 1 - into * 4 * dt));
      k.speed = dirn * Math.max(0, Math.min(sp, target));
    }
    if (rel > 3 && this.cool <= 0) {
      this.cool = 0.6;
      const strength = Math.min(1, rel / 25);
      if (sim.services.handling) sim.controller.applyHit(k, { kind: 'bump', source: 'traffic', dir: { x: nx, y: 0, z: nz } }, sim);
      else { k.vel.x += nx * 2; k.vel.z += nz * 2; }
      if (two || strength > 0.25) { v.stun = two ? 2 : 1.2; v.v *= 0.5; }
      this.onHit(v, strength, k.pos.x, k.pos.y, k.pos.z);
    }
  }
}
