import { defineBuild } from '../_kit/kit';
import bake, { fixtures } from './bake';
import { forecourt } from './front';
import { G } from './g';
import { mainBlock } from './main';
import { M, twins } from './mats';
import { DOOR_F, DOOR_R, HALL, REAR_HALL, Y } from './plan';
import { signMesh } from './signs';
import { reseedWalls } from './walls';

/** Plain stand-in volumes seen through the doorways until the interiors team fills the hall. */
function contents(g: G) {
  const f = Y.floor, { x, z0, z1, top, link } = HALL, lh = f + 3.6;
  const ph = f + 3.2, R = REAR_HALL;
  const room = (hx: number, a: number, b: number, t: number, ends: string) => {
    g.ao = 0.9; g.li = 1;
    g.flat(M.innerFloor, -hx, hx, a, b, f);
    g.flat(M.coffer, -hx, hx, a, b, t, false);
    g.side(M.inner, -hx, f, t, a, b, 1); g.side(M.inner, hx, f, t, a, b, -1);
    for (const s of [-1, 1]) {
      const p = s < 0 ? -hx : Math.min(hx, link), q = s < 0 ? -Math.min(hx, link) : hx;
      if (hx > link) { g.front(M.inner, p, q, f, t, a); g.back(M.inner, p, q, f, t, b); }
    }
    if (!ends) { g.front(M.inner, -link, link, lh, t, a); g.back(M.inner, -link, link, lh, t, b); }
  };
  room(x, z0, z1, top, '');
  // altar screen across the hall so the two doorways do not see through each other
  const sz = z0 + 4;
  g.front(M.innerGold, -3.2, 3.2, f, f + 5, sz); g.back(M.innerGold, -3.2, 3.2, f, f + 5, sz - 0.3);
  g.box(M.inner, -3.4, 3.4, f, f + 1.0, sz - 0.6, sz + 0.8, 'b');
  g.box(M.inner, -3.5, 3.5, f + 5, f + 5.4, sz - 0.6, sz + 0.4, '');
  for (const s of [-1, 1]) g.box(M.inner, s * 3.3 - 0.15, s * 3.3 + 0.15, f, f + 5, sz - 0.45, sz + 0.15, 'tb');
  g.front(M.innerGold, -x + 0.5, -link - 0.5, f + 1, top - 1, z0 + 0.05); g.front(M.innerGold, link + 0.5, x - 0.5, f + 1, top - 1, z0 + 0.05);
  g.side(M.innerGold, -x + 0.05, f + 1, top - 1.5, z0 + 1, z1 - 1, 1); g.side(M.innerGold, x - 0.05, f + 1, top - 1.5, z0 + 1, z1 - 1, -1);
  room(link, z1, DOOR_F.z, lh, 'o');
  room(R.x, R.z0, z0, R.top, '');
  g.front(M.inner, -link, link, ph, lh, R.z0);
  room(link, DOOR_R.z, R.z0, ph, 'o');
  g.back(M.innerGold, -R.x + 0.5, -link - 0.5, f + 1, R.top - 0.6, z0 - 0.05); g.back(M.innerGold, link + 0.5, R.x - 0.5, f + 1, R.top - 0.6, z0 - 0.05);
  g.side(M.innerGold, -R.x + 0.05, f + 1, R.top - 0.6, R.z0 + 1, z0 - 1, 1); g.side(M.innerGold, R.x - 0.05, f + 1, R.top - 0.6, R.z0 + 1, z0 - 1, -1);
  if (g.lod === 0) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const z = z0 + 6 + i * 5.5;
    g.cyl(M.inner, s * 6.5, z, f, top, 0.4, 8);
    if (i < 3) g.cyl(M.inner, s * 4.2, z0 - 3 - i * 4, f, R.top, 0.3, 8);
  }
  if (g.lod === 0) {
    for (let i = 0; i < 3; i++) g.box(M.inner, -R.x, R.x, R.top - 0.35, R.top, z0 - 3.15 - i * 4, z0 - 2.85 - i * 4, 'tlr');
    // gallery along both sides
    for (const s of [-1, 1]) g.box(M.inner, s > 0 ? 7.2 : -x, s > 0 ? x : -7.2, f + 3.9, f + 4.8, z0 + 2, z1 - 4, '');
  }
}

export default defineBuild({
  bake,
  build(b, lod) {
    reseedWalls();
    const g = new G(b);
    if (lod < 2) { g.fx = fixtures[lod] = []; g.twins = twins; }
    g.run(() => { mainBlock(g); forecourt(g); });
    g.fx = null;
    if (lod < 2) b.group('contents:main', [0, 0, 0], () => g.run(() => contents(g)));
    else g.run(() => {
      g.ao = 0.6; g.li = 1;
      g.front(M.innerGold, -2, 2, 0, 4.5, DOOR_F.z - 0.5);
      g.back(M.innerGold, -2, 2, 0, 3.5, DOOR_R.z + 0.8);
    });
    const s = signMesh();
    if (s) b.add(s);
  },
});
