import type { Ring } from '../core/geo';
import type { Vec3 } from '../core/math';
import { WALKER, type Carrier, Floor, WalkSpace, WalkWall } from './api';
import { boxContact, rectRing } from './geom';

/**
 * Small kit for building a WalkSpace out of boxes and ramps in a local frame.
 * Local heights are relative to the frame origin; x and z likewise.
 */
export interface Block {
  /** Centre and half extents in local x/z. */
  x: number; z: number; hw: number; hd: number;
  /** Bottom and top in local y. */
  y0: number; y1: number;
  rot?: number;
  /** Ramp along local -z (forward): top goes from y1 at +hd to y1 + rise at -hd. */
  rise?: number;
  /** Number of treads for a stepped ramp; omit for a smooth ramp. */
  treads?: number;
  walkable?: boolean;
  solid?: boolean;
  flow?: number;
  surface?: string;
  enabled?: () => boolean;
}

export class Frame implements Carrier {
  x: number; y: number; z: number; heading: number;
  constructor(public id: string, p: Vec3, heading = 0) { this.x = p.x; this.y = p.y; this.z = p.z; this.heading = heading; }
  toWorld(l: Vec3, o: Vec3) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), x = l.x, z = l.z;
    o.x = this.x + x * c + z * s; o.y = this.y + l.y; o.z = this.z - x * s + z * c; return o;
  }
  toLocal(w: Vec3, o: Vec3) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading), x = w.x - this.x, z = w.z - this.z;
    o.x = x * c - z * s; o.y = w.y - this.y; o.z = x * s + z * c; return o;
  }
}

export const blockTop = (b: Block, lz: number) => {
  if (!b.rise) return b.y1;
  const t = Math.min(1, Math.max(0, (b.hd - lz) / (2 * b.hd)));
  return b.y1 + b.rise * (b.treads ? Math.min(b.treads, Math.floor(t * b.treads) + 1) / b.treads : t);
};

export interface BlockSpace extends WalkSpace { blocks: Block[]; frame: Frame; ring: Ring }

export function blockSpace(o: { id: string; frame: Frame; hw: number; hd: number; cx?: number; cz?: number; minY?: number; maxY?: number; blocks: Block[]; moving?: boolean } & Partial<WalkSpace>): BlockSpace {
  const f = o.frame, cx = o.cx ?? 0, cz = o.cz ?? 0;
  const c = f.toWorld({ x: cx, y: 0, z: cz }, { x: 0, y: 0, z: 0 });
  const l = { x: 0, y: 0, z: 0 }, flow = { x: 0, y: 0, z: 0 };
  const floor: Floor = { y: 0 }, wall: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const lb = [0, 0];
  const local = (b: Block) => {
    const r = b.rot ?? 0, cs = Math.cos(r), sn = Math.sin(r), dx = l.x - b.x, dz = l.z - b.z;
    lb[0] = dx * cs - dz * sn; lb[1] = dx * sn + dz * cs;
    return lb;
  };
  const { hw, hd, moving, cx: _cx, cz: _cz, ...rest } = o;
  return {
    ring: rectRing(c.x, c.z, hw, hd, f.heading),
    carriers: moving ? [f] : undefined,
    ...rest,
    minY: f.y + (o.minY ?? -1), maxY: f.y + (o.maxY ?? 30),
    groundAt(p, step) {
      f.toLocal(p, l);
      let best: Block | null = null, top = -Infinity;
      for (const b of o.blocks) {
        if (b.walkable === false || (b.enabled && !b.enabled())) continue;
        if (Math.abs(l.x - b.x) > b.hw + b.hd || Math.abs(l.z - b.z) > b.hw + b.hd) continue;
        const [bx, bz] = local(b);
        if (Math.abs(bx) > b.hw || Math.abs(bz) > b.hd) continue;
        const y = blockTop(b, bz);
        if (y <= l.y + step && y > top) { top = y; best = b; }
      }
      if (!best) return null;
      floor.y = f.y + top; floor.surface = best.surface ?? 'concrete'; floor.carrier = moving ? f : undefined;
      if (best.flow) {
        const h = f.heading + (best.rot ?? 0);
        flow.x = -Math.sin(h) * best.flow; flow.z = -Math.cos(h) * best.flow; floor.flow = flow;
      } else floor.flow = undefined;
      return floor;
    },
    wallAt(p, r, h) {
      f.toLocal(p, l);
      let depth = 0;
      for (const b of o.blocks) {
        if (b.solid === false || (b.enabled && !b.enabled())) continue;
        const reach = b.hw + b.hd + r;
        if (Math.abs(l.x - b.x) > reach || Math.abs(l.z - b.z) > reach || b.y0 >= l.y + h) continue;
        const lim = l.y + (b.walkable === false ? 0.05 : WALKER.step);
        if (b.y1 + Math.max(0, b.rise ?? 0) <= lim) continue;
        if (b.rise) {
          const [, bz] = local(b);
          if (blockTop(b, Math.max(-b.hd, Math.min(b.hd, bz))) <= lim) continue;
        }
        const hit = boxContact(l.x, l.z, r, b.x, b.z, b.hw, b.hd, b.rot ?? 0);
        if (!hit || hit.depth <= depth) continue;
        depth = wall.depth = hit.depth;
        const cs = Math.cos(f.heading), sn = Math.sin(f.heading);
        wall.nx = hit.nx * cs + hit.nz * sn; wall.nz = -hit.nx * sn + hit.nz * cs;
      }
      return depth > 0 ? wall : null;
    },
  };
}
