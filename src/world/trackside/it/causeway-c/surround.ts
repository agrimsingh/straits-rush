// Reads what already stands beside the corridors: buildings, landmarks and the street furniture of Bayfront Avenue.
import type { Track } from '../../../../sim/track';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import { pointInRing, ringRect } from '../../../landmarks/_kit/pure';
import { BEDS as MORE_BEDS, ITEMS, RUNS, sizeOf } from '../../../roads/iterate/bayfront-bake/layout';
import { BEDS, BESIDE, LINKWAY, LINK_BRANCH, STOPS } from '../../../roads/iterate/bayfront-photo/layout';
import type { Trackside } from '../../types';
import type { Surround } from './corridor';

type Ring = readonly (readonly [number, number])[];
interface Body { ring: Ring; y0: number; y1: number; box: [number, number, number, number] }
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }

const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * u, z - az - dz * u);
};

export function surround(t: Track, ts: Trackside | undefined, roads: Roads | undefined, ground: (x: number, z: number) => number, furniture: boolean, more: boolean): Surround {
  const site = ts?.site, bodies: Body[] = [], seen = new Set<string>();
  for (const s of [1150, 2650, 3050]) {
    const c = t.pointAt(0, s, 0);
    for (const l of landmarkIndex.near(c.x, c.z, 260)) {
      if (seen.has(l.id)) continue; seen.add(l.id);
      for (const k of l.colliders) {
        if ((k.kind ?? 'solid') === 'camera' || k.y0 > 30) continue;
        const ring: Ring = k.shape === 'prism' ? k.ring : k.shape === 'box' ? ringRect(k.x, k.z, k.w, k.d, k.rotY) : Array.from({ length: 10 }, (_, i): [number, number] => [k.x + Math.cos(i * 0.6283) * k.r, k.z + Math.sin(i * 0.6283) * k.r]);
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        bodies.push({ ring, y0: k.y0, y1: k.y1, box: [x0, z0, x1, z1] });
      }
    }
  }
  // Street furniture as capsules [ax, az, bx, bz, r].
  const caps: number[][] = [];
  if (furniture) {
    const out = (s: number, side: number, e: number) => t.pointAt(0, s, side * (t.sampleAt(0, s).halfWidth + e));
    for (const b of more ? [...BEDS, ...MORE_BEDS] : BEDS) for (let i = 0; i + 5 < b.pts.length; i += 3) caps.push([b.pts[i]!, b.pts[i + 1]!, b.pts[i + 3]!, b.pts[i + 4]!, b.pts[i + 2]! / 2 + 0.5]);
    for (const line of [LINKWAY, LINK_BRANCH]) for (let i = 0; i + 1 < line.length; i++) caps.push([line[i]![0], line[i]![1], line[i + 1]![0], line[i + 1]![1], 2.5]);
    for (const q of STOPS) {
      if (q.a && q.b) caps.push([q.a[0], q.a[1], q.b[0], q.b[1], 3.5]);
      else if (q.s0 !== undefined) for (let s = q.s0; s < q.s1!; s += 10) { const a = out(s, q.side!, q.col!), b = out(Math.min(q.s1!, s + 10), q.side!, q.col!); caps.push([a.x, a.z, b.x, b.z, 4]); }
    }
    for (const [, s0, s1, side, e, w] of BESIDE) for (let s = s0; s < s1; s += 8) { const a = out(s, side, e + w / 2), b = out(Math.min(s1, s + 8), side, e + w / 2); caps.push([a.x, a.z, b.x, b.z, w / 2 + 0.5]); }
    if (more) {
      for (const r of RUNS) {
        const d = sizeOf(r.models[0]!)[1], mid = (r.back ?? 0) + d / 2;
        for (let i = 0; i + 1 < r.line.length; i++) {
          const [ax, az] = r.line[i]!, [bx, bz] = r.line[i + 1]!, l = Math.hypot(bx - ax, bz - az) || 1, ox = ((bz - az) / l) * r.side * mid, oz = (-(bx - ax) / l) * r.side * mid;
          caps.push([ax + ox, az + oz, bx + ox, bz + oz, d / 2 + 0.6]);
        }
      }
      for (const { at: [x, z] } of ITEMS) caps.push([x, z, x, z, 1.5]);
    }
  }
  const solid = (x: number, z: number, y0: number, y1: number) => {
    for (const b of bodies) if (x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && b.y1 > y0 && b.y0 < y1 && pointInRing(x, z, b.ring)) return true;
    return false;
  };
  return {
    solid(x, z, y0, y1) {
      if (solid(x, z, y0, y1)) return true;
      if (site?.inBuilding?.(x, z, 0.8)) {
        // A roof well below the deck carries scaffold like any other ground.
        const r = site.roofAt?.(x, z) ?? 0;
        if (!(r > 0 && ground(x, z) + r < y0 - 1.5)) return true;
      }
      if (x > 590 && x < 920) for (const c of caps) if (Math.abs(c[0]! - x) < 70 && Math.abs(c[1]! - z) < 70 && segDist(x, z, c[0]!, c[1]!, c[2]!, c[3]!) < c[4]!) return true;
      return false;
    },
    level(x, z, y) {
      const r = site?.roofAt?.(x, z) ?? 0;
      if (r > 0 && site?.inBuilding?.(x, z, 0)) return ground(x, z) + r;
      const h = roads?.surfaceAt?.(x, z, y);
      if (h && h.kind !== 'water') return h.y;
      return site?.waterAt?.(x, z) ?? ground(x, z);
    },
  };
}
