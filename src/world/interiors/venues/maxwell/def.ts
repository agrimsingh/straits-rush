import * as THREE from 'three';
import { Batch } from '../../kit/batch';
import { interiorMaterial, venueLight } from '../../kit/material';
import type { VenueDef } from '../../types';
import { SITE, stalls } from './layout';
import { buildShell, C } from './shell';
import { SiteFrame, SLABS } from './site';

type Ground = (x: number, z: number) => number;
let fitted: SiteFrame | null = null;
export function siteFrame(ground: Ground) { return (fitted ??= new SiteFrame(ground)); }
export const floorY = (ground: Ground) => (fitted = new SiteFrame(ground)).y;

/** Place an object in the site frame, shearing it to follow the ground. */
export function place(o: THREE.Object3D, f: SiteFrame) {
  o.matrixAutoUpdate = false;
  o.matrix.makeRotationY(f.heading).multiply(new THREE.Matrix4().makeShear(f.gx, 0, 0, 0, 0, f.gz)).setPosition(f.x, f.y, f.z);
  o.matrixWorldNeedsUpdate = true;
}

export const maxwell: VenueDef = {
  id: 'maxwell', name: 'Maxwell Food Centre', kind: 'hawker',
  center: { x: SITE.x, z: SITE.z }, radius: 45, loadDistance: 60, exposure: 3.35,
  floorY,
  arrival() { return { pos: fitted!.toWorld({ x: -1, y: 0, z: -31.5 }, { x: 0, y: 0, z: 0 }), heading: SITE.heading + Math.PI }; },
  shell(ctx) {
    const b = new Batch(), g = (x: number, z: number) => ctx.world.groundHeight(x, z), f = siteFrame(g);
    buildShell(b, (x, z) => f.below(g, x, z), true);
    for (const s of SLABS) b.use(C.granite).floor(s.x0, s.z0, s.x1, s.z1, 0, 200);
    for (const s of stalls) {
      const x0 = Math.min(s.x, s.x - s.face * s.d), x1 = x0 + s.d;
      b.use(s.open ? { c: 0x6a5a48, e: 0.8, p: 0 } : 0x9a968e).box(x0, 0, s.z - s.w / 2, x1, 3, s.z + s.w / 2, 'y');
    }
    const m = new THREE.Mesh(b.build((p, n, o) => {
      if (Math.abs(p.x) < 20.05 && p.y < 3.3 && p.z > -34.6 && p.z < 41.6) { o[0] = 0.35; o[2] = 0.6; }
      if (n.y < -0.5) { o[0] = 0.35; o[2] = 0.4; }
    }), interiorMaterial(venueLight()));
    place(m, f); m.castShadow = true; m.receiveShadow = true;
    return m;
  },
  // Geometry and signage load only when the player comes near.
  load: () => import('./build'),
};
export default maxwell;
