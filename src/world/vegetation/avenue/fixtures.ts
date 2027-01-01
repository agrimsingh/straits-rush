/** Signs, boards, flags and gantry legs that the temporary race kit stands behind the barrier line. */
import type * as THREE from 'three';
import type { Track } from '../../../sim/track';

/** Root of the kit's meshes; its far level holds every lasting piece. */
const KIT = 'it-street-b';
const CELL = 0.5;

export interface Fixture {
  /** Occupied ground, one point per cell. */
  pts: [number, number][];
  x: number; z: number; r: number;
  /** Metres above the road. */
  h: number;
  /** A flag pole or mast, which may rise out of a bed. */
  pole: boolean;
}

const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

export function fixturesNear(root: THREE.Object3D | undefined, t: Track, box: readonly number[], s0: number, s1: number): Fixture[] {
  const kit = root?.getObjectByName(KIT);
  if (!kit) return [];
  const hint: { s: number; x: number; z: number }[] = [];
  for (let s = s0 - 20; s <= s1 + 20; s += 10) { const p = t.pointAt(0, s, 0); hint.push({ s, x: p.x, z: p.z }); }
  const cells = new Map<number, { i: number; j: number; h: number }>();
  const mark = (x: number, y: number, z: number) => {
    if (x < box[0] || z < box[1] || x > box[2] || z > box[3]) return;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = key(i, j);
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { i, j, h: y }));
    else if (y > c.h) c.h = y;
  };
  for (const o of kit.children) {
    const g = (o as THREE.Mesh).geometry;
    if (!g || !o.name.endsWith('-far')) continue;
    const b = g.boundingBox;
    if (b && (b.max.x < box[0] || b.max.z < box[1] || b.min.x > box[2] || b.min.z > box[3])) continue;
    const P = g.attributes.position, I = g.index;
    if (!P || !I) continue;
    for (let n = 0; n + 2 < I.count; n += 3) for (let q = 0; q < 3; q++) {
      const a = I.getX(n + q), c = I.getX(n + ((q + 1) % 3));
      const ax = P.getX(a), ay = P.getY(a), az = P.getZ(a), dx = P.getX(c) - ax, dy = P.getY(c) - ay, dz = P.getZ(c) - az;
      // Long boards have corners only, so walk their edges.
      const steps = Math.min(40, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.8)));
      for (let m = 0; m <= steps; m++) { const u = steps ? m / steps : 0; mark(ax + dx * u, ay + dy * u, az + dz * u); }
    }
  }
  // Keep what stands behind the barrier line.
  for (const [k, c] of cells) {
    const x = (c.i + 0.5) * CELL, z = (c.j + 0.5) * CELL;
    let best = hint[0], bd = Infinity;
    for (const q of hint) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = q; } }
    const l = t.locateOn(0, x, c.h, z, best.s), f = t.frameAt(0, l.s);
    const e = Math.abs(l.offset) - Math.max(f.hw, l.offset > 0 ? f.L : f.R);
    c.h -= l.y;
    if (e < 1.1 || e > 8 || c.h < 0.6) cells.delete(k);
  }
  const out: Fixture[] = [];
  for (const [k, first] of cells) {
    cells.delete(k);
    const todo = [first], pts: [number, number][] = [];
    let h = 0, x = 0, z = 0;
    while (todo.length) {
      const c = todo.pop()!, px = (c.i + 0.5) * CELL, pz = (c.j + 0.5) * CELL;
      pts.push([px, pz]); x += px; z += pz; h = Math.max(h, c.h);
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        const n = key(c.i + i, c.j + j), d = cells.get(n);
        if (d) { cells.delete(n); todo.push(d); }
      }
    }
    x /= pts.length; z /= pts.length;
    let r = 0;
    for (const [px, pz] of pts) r = Math.max(r, Math.hypot(px - x, pz - z));
    out.push({ pts, x, z, r, h, pole: r < 1.3 && h > 3.5 && h < 7 });
  }
  return out;
}

/** Whether a fixture stands within `r` metres of a point. */
export function touchesFixture(f: Fixture, x: number, z: number, r: number) {
  if ((f.x - x) ** 2 + (f.z - z) ** 2 > (f.r + r) ** 2) return false;
  for (const [px, pz] of f.pts) if ((px - x) ** 2 + (pz - z) ** 2 < r * r) return true;
  return false;
}
