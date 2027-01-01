/** Masks and street-level collision for MRT entrances. */
import type { WorldData } from '../../sim/world';
import type { MaskDef } from '../../core/masks';
import type { CollisionProvider, WallHit } from '../../sim/trackTypes';
import { ENTRANCES } from './stations/entrances/site';
import { SITES, partFrame } from './stations/sites';
import { WalkModel } from './walk';

const data: WorldData = {
  id: 'transit', order: 22,
  load(w) {
    const g = (x: number, z: number) => w.groundHeight(x, z);
    const masks: MaskDef[] = [];
    const walks: { m: WalkModel; r: number }[] = [];
    for (const s of [...SITES, ...ENTRANCES]) for (const p of s.parts) {
      const f = partFrame(p, g), walk = new WalkModel(f);
      let r = 0;
      for (const e of p.exits(f)) {
        const [m0, m1, m2, m3] = e.mouth, F = e.frame;
        masks.push({ ring: F.ring(m0 - 0.4, m1, m2 + 0.4, m3 + 0.4), appliesTo: ['ground', 'props'], flags: ['cut'] });
        masks.push({ ring: F.ring(...e.shell), appliesTo: ['props', 'vegetation'] });
        for (const c of e.clear ?? []) masks.push({ ring: F.ring(...c.r), appliesTo: c.of });
        masks.push({ ring: F.ring(...e.shell), appliesTo: ['rain'], maxY: F.y + 3.6 });
        if (e.replace) masks.push({ replaces: [e.replace], appliesTo: ['buildings'] });
      }
      for (const [x0, z0, x1, z1, h] of p.masses) {
        walk.solid(x0, -1, z0, x1, h, z1);
        r = Math.max(r, Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1));
      }
      if (r) walks.push({ m: walk, r: r * 1.42 + 10 });
    }
    const hit: WallHit = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, depth: 0, kind: 'transit' };
    const col: CollisionProvider = {
      id: 'transit',
      wallAt(pos, r) {
        for (const { m, r: R } of walks) {
          if (Math.abs(pos.x - m.f.x) > R || Math.abs(pos.z - m.f.z) > R) continue;
          const c = m.wallAt(pos, r, 1.2);
          if (!c) continue;
          hit.normal.x = c.nx; hit.normal.z = c.nz; hit.depth = c.depth;
          hit.point.x = pos.x - c.nx * (r - c.depth); hit.point.y = pos.y; hit.point.z = pos.z - c.nz * (r - c.depth);
          return hit;
        }
        return null;
      },
    };
    data.masks = masks; data.colliders = [col];
  },
};
export default data;
