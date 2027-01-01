import type { WorldData } from '../../../../sim/world';
import type { CollisionProvider, WallHit } from '../../../../sim/trackTypes';
import { boxContact } from '../../../../explore/geom';
import { Frame } from '../../../../explore/blocks';
import { SITE } from './layout';
import { outline } from './site';

/** Site clearance and kart collision for venues that replace their whole building. */
const MW = new Frame('maxwell', { x: SITE.x, y: 0, z: SITE.z }, SITE.heading);
const ring = (m: number) => outline(m).map(([x, z]) => { const p = MW.toWorld({ x, y: 0, z }, { x: 0, y: 0, z: 0 }); return [p.x, p.z] as [number, number]; });

const kart: CollisionProvider = {
  id: 'interiors:maxwell',
  wallAt(p, r): WallHit | null {
    if (Math.abs(p.x - SITE.x) > 60 || Math.abs(p.z - SITE.z) > 60 || p.y > MW.y + 6) return null;
    const c = boxContact(p.x, p.z, r, MW.x, MW.z, 21, 40, SITE.heading);
    return c ? { point: { x: p.x, y: p.y, z: p.z }, normal: { x: c.nx, y: 0, z: c.nz }, depth: c.depth } : null;
  },
};

export default {
  id: 'interiors', order: 24,
  load(w) { MW.y = w.groundHeight(SITE.x, SITE.z); },
  masks: [
    { ring: ring(0), replaces: [SITE.geoId], appliesTo: ['buildings'] },
    { ring: ring(1.2), appliesTo: ['vegetation', 'props', 'walks', 'crowds'] },
    { ring: ring(-0.5), appliesTo: ['ground'], flags: ['cut'] },
  ],
  colliders: [kart],
} satisfies WorldData;
