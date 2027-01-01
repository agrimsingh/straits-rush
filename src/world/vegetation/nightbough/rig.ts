/** The circuit's floodlights, read from the lamps drawn on the truss and the lights authored stretches register. */
import * as THREE from 'three';
import { registeredLights } from '../../../render/lighting/shared';
import { hash01 } from '../runtime/field';

interface Lamp { x: number; y: number; z: number; k: number; fx: number; fz: number }
const REACH = 70, CELL = 70;
/** Metres over which light carries in front of a lamp and behind it. */
const FRONT = 28, BACK = 20;

/** Banks of lamps throw unevenly, so light pools along a row. */
const bank = (x: number, z: number) => 0.7 + 0.5 * hash01(Math.floor(x / 22) * 7.3 + 1, Math.floor(z / 22) * 3.1 + 5);

export class Rig {
  version = -1;
  count = 0;
  private grid = new Map<number, Lamp[]>();
  private drawn: Lamp[] = [];
  private looked = 0;

  private scene: THREE.Object3D;
  private line: { x: number; z: number }[];

  constructor(scene: THREE.Object3D, line: { x: number; z: number }[]) { this.scene = scene; this.line = line; }

  /** Lamps face across the track. */
  private lamp(x: number, y: number, z: number, k: number, aimed = true): Lamp {
    let best = 1e9, fx = 0, fz = 0;
    if (aimed) for (const p of this.line) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < best) { best = e; fx = p.x - x; fz = p.z - z; } }
    const l = Math.hypot(fx, fz);
    return l > 3 ? { x, y, z, k, fx: fx / l, fz: fz / l } : { x, y, z, k, fx: 0, fz: 0 };
  }

  /** Each truss lamp carries a glow sprite: aMat holds kind 2, strength, size and whether it is aimed. */
  private scan() {
    let root: THREE.Object3D | undefined;
    this.scene.traverse((o) => { if (!root && o.name.startsWith('trackside:')) root = o; });
    if (!root) return false;
    root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || !o.name.startsWith('trackside-fx')) return;
      const P = g.getAttribute('position'), M = g.getAttribute('aMat');
      if (!P || !M || !(P as THREE.BufferAttribute).array) return;
      for (let i = 0; i < P.count; i += 4) {
        if (M.getX(i) !== 2) continue;
        const k = M.getY(i), size = M.getZ(i);
        // The circuit's own floods, and the softer glows of the Raffles Avenue truss.
        if (k < 1.3 && !(Math.abs(k - 0.6) < 0.01 && Math.abs(size - 1.5) < 0.01)) continue;
        const x = P.getX(i), z = P.getZ(i);
        this.drawn.push(this.lamp(x, P.getY(i), z, bank(x, z)));
      }
    });
    return true;
  }

  /** Reread the lights. True when they changed. */
  sync() {
    const { version, batches } = registeredLights();
    let fresh = false;
    if (this.looked >= 0 && this.looked++ % (this.looked < 100 ? 10 : 100) === 0 && this.scan()) { this.looked = -1; fresh = true; }
    if (version === this.version && !fresh) return false;
    this.version = version; this.grid.clear(); this.count = 0;
    for (const l of this.drawn) this.add(l);
    for (const b of batches) for (const l of b) {
      const k = (l.intensity ?? 0) * (l.gain ?? 1);
      if (!l.direction || (l.range ?? 0) < 24 || k < 100 || l.mode === 'always' || (l.preset !== 'window' && l.preset !== 'flood')) continue;
      const { x, y, z } = l.position;
      // The track's hidden spill spots sit evenly on both sides, truss or not.
      if (l.range === 26 && l.cone === 1 && this.drawn.length) { this.add(this.lamp(x, y, z, 0.2 * bank(x, z), false)); continue; }
      if (this.drawn.some((d) => Math.abs(d.x - x) < 8 && Math.abs(d.z - z) < 8)) continue;
      this.add(this.lamp(x, y, z, bank(x, z) * Math.min(1.2, 0.6 + k / 800)));
    }
    return true;
  }

  private add(l: Lamp) {
    const key = this.key(Math.floor(l.x / CELL), Math.floor(l.z / CELL));
    let c = this.grid.get(key); if (!c) this.grid.set(key, (c = []));
    c.push(l); this.count++;
  }

  private key(i: number, j: number) { return (i + 512) * 1024 + j + 512; }

  /** Exposure of a crown of radius r, the horizontal direction it comes from and the strongest lamp. */
  at(x: number, y: number, z: number, r: number) {
    let e = 0, dx = 0, dz = 0, top: Lamp | null = null;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const c = this.grid.get(this.key(i, j)); if (!c) continue;
      for (const l of c) {
        const ax = l.x - x, ay = l.y - y, az = l.z - z, h = Math.hypot(ax, az) || 1;
        if (h > REACH || ay < -10) continue;
        const face = Math.min(1, Math.max(0, (-(ax * l.fx + az * l.fz) / h) * 1.5 + 0.3));
        const d = Math.max(0, Math.hypot(h, ay) - r * 0.6) / (BACK + (FRONT - BACK) * face);
        const w = l.k / (1 + d * d) ** 1.5;
        if (w > e) { e = w; top = l; }
        dx += (ax / h) * w * w; dz += (az / h) * w * w;
      }
    }
    const n = Math.hypot(dx, dz) || 1;
    return { e, dx: dx / n, dz: dz / n, x: top?.x ?? x, y: top?.y ?? y, z: top?.z ?? z };
  }
}
