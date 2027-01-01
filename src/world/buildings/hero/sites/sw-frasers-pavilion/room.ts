// The dining room behind the glass: a photographic sushi bar at the back, with tables and hanging lamps in front of it.
import { LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import { F } from './kit';
import type { Kit } from './kit';
import * as L from './look';

const CEIL = L.RAIL + 0.05;

function chair(k: Kit, x: number, z: number, dir: 1 | -1) {
  const f: HeroFrame = { ...LOCAL, o: [0, z] };
  k.use(L.inner('#a39784', 0.26, 'fabric'));
  k.box(f, x - 0.22, 0.4, -0.22, x + 0.22, 0.48, 0.22, 63);
  const b = x + dir * 0.22;
  k.box(f, b - 0.05, 0.45, -0.22, b + 0.05, 0.9, 0.22, 31);
  k.use(L.inner('#8a6a48', 0.3, 'timber'));
  for (const [u, v] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) k.box(f, x + u - 0.025, 0, v - 0.025, x + u + 0.025, 0.4, v + 0.025, 15);
}

function table(k: Kit) {
  const f = LOCAL;
  k.use(L.inner('#a08464', 0.34, 'timber')).box(f, -0.38, 0.71, -0.5, 0.38, 0.76, 0.5, 63);
  k.use(L.inner('#2e2a28', 0.3)).box(f, -0.05, 0, -0.05, 0.05, 0.71, 0.05, 15);
  chair(k, 0.62, 0.05, 1); chair(k, -0.62, -0.05, -1);
  k.use(L.inner('#2e2a28', 0.2)).cyl(0, 0, 0.012, 2.3, CEIL, 4, 0.012, false);
  k.use(L.BULB).cyl(0, 0, 0.13, 2.1, 2.3, 8, 0.07);
  k.cyl(0, 0, 0.07, 2.04, 2.1, 8, 0.13, false);
}

/** Crop of the bar photograph for each visible side of the core: [u0, u1]; u0 > u1 mirrors it. */
const CROPS: Record<number, [number, number]> = { 0: [0.05, 0.65], 1: [0.02, 0.98], 2: [0.92, 0.25], 3: [0.6, 0.95], 8: [0.7, 0.05] };

export function room(k: Kit) {
  if (!k.near) return;
  k.use(L.inner('#6e6660', 0.35, 'marble', { rough: 0.4 })).cap(L.WALL, 0);
  k.use(L.inner('#3e3834', 0.3)).cap(L.WALL, CEIL, true);
  L.CORE.forEach((p, i) => {
    const c = CROPS[i];
    if (!c) return;
    const f = F(p, L.CORE[(i + 1) % L.CORE.length]);
    k.use(L.art('back', 1.4, { indoor: 0.45, bounce: 0 })).cell(f, 0, 0, f.len, CEIL, 0, [c[0], 0.01, c[1], 0.99]);
  });
  const seats: [number, number][] = [[0, 2.6], [0, 6.0], [2, 2.0], [2, 6.9], [3, 2.4]];
  for (const [i, s] of seats) k.inst('table', L.FACES[i], s, 0, -1.35, table);
  k.use(L.BULB);
  for (const i of [0, 2, 3]) {
    const f = L.FACES[i];
    for (let s = 1; s < f.len - 0.5; s += 1.8) k.flat(f, s - 0.07, s + 0.07, -1.9, -1.76, CEIL - 0.02, true);
  }
}
