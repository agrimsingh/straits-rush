import type { Mesh, Object3D, ShaderMaterial, Vector4 } from 'three';
import { forwardX, forwardZ } from '../../core/math';
import type { TrafficService } from '../../world/traffic/api';
import type { Hull } from './wakes';

export const MAX_HULLS = 8;
const RANGE = 420;

/** Collects the hulls nearest the camera: boats from the traffic service, plus unmatched wake emitters. */
export class HullSet {
  private boats: Hull[] = [];
  private list: Hull[] = [];
  private age = Infinity;
  private cx = 0;
  private cz = 0;

  update(dt: number, x: number, z: number, level: number, traffic: TrafficService | undefined, emitters: Hull[], a: Vector4[], b: Vector4[]): number {
    this.age += dt;
    // Snapshots allocate, so refresh at 10 Hz and dead-reckon in between.
    if (this.age > 0.1 || Math.hypot(x - this.cx, z - this.cz) > 50) {
      this.age = 0; this.cx = x; this.cz = z;
      this.boats = [];
      for (const v of traffic?.near?.(x, z, RANGE, 'boat') ?? []) {
        if (!(v.length > 0 && v.width > 0)) continue;
        this.boats.push({ x: v.pos.x, y: v.pos.y, z: v.pos.z, fx: forwardX(v.heading), fz: forwardZ(v.heading), halfL: v.length / 2, halfW: v.width / 2, speed: v.speed, strength: Math.min(1, Math.max(0, v.speed / 3)) });
      }
    }
    const list = this.list;
    list.length = 0;
    for (const h of this.boats) if (Math.abs(h.y - level) < 1) list.push({ ...h, x: h.x + h.fx * h.speed * this.age, z: h.z + h.fz * h.speed * this.age });
    const nb = list.length;
    for (const e of emitters) {
      if (Math.abs(e.y - level) > 2.5) continue;
      let owned = false;
      for (let i = 0; i < nb && !owned; i++) owned = Math.hypot(list[i]!.x - e.x, list[i]!.z - e.z) < list[i]!.halfL + 2;
      if (!owned) list.push(e);
    }
    const d = (h: Hull) => Math.hypot(h.x - x, h.z - z) / Math.max(h.halfL, 2);
    if (list.length > MAX_HULLS) list.sort((p, q) => d(p) - d(q));
    const n = Math.min(list.length, MAX_HULLS);
    for (let i = 0; i < n; i++) {
      const h = list[i]!;
      const fade = 1 - Math.min(1, Math.max(0, (Math.hypot(h.x - x, h.z - z) - RANGE * 0.75) / (RANGE * 0.25)));
      a[i]!.set(h.x, h.z, h.fx, h.fz);
      b[i]!.set(h.halfL, h.halfW, h.speed, h.strength * fade);
    }
    return n;
  }
}

/**
 * Traffic draws its own foam decals over the same boats. While this system draws the wakes,
 * keep those decals faint so the two do not stack into a long white band.
 */
export class ForeignWakes {
  private held = new Map<{ value: number }, number>();
  private root: Object3D | null = null;

  damp(scene: Object3D, rescan: boolean): void {
    if (rescan && !this.root?.parent) {
      this.restore();
      this.root = scene.children.find((o) => o.userData.perfLayer === 'traffic')?.children.find((o) => o.name === 'marine') ?? null;
      const u = ((this.root?.getObjectByName('marine-wakes') as Mesh | undefined)?.material as ShaderMaterial | undefined)?.uniforms?.uStrength as { value: number } | undefined;
      if (u && typeof u.value === 'number') this.held.set(u, u.value);
    }
    for (const [u, v] of this.held) u.value = Math.min(v, 0.06);
  }

  restore(): void {
    for (const [u, v] of this.held) u.value = v;
    this.held.clear();
    this.root = null;
  }
}
