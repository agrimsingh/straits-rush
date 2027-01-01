// Office floors of 71 Robinson Road: continuous sea-green glazing between projecting aluminium bands.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { floorRuns, GLASS, M, PALE } from './look';
import { BASE, CROWN, DEP, F, FH, FLOORS, GLASS_IN, LEN, outline, P, ROOF, run, seg } from './plan';
import type { Station } from './plan';

const pt = (k: Kit, q: Station, d: number, h: number): Vec3 => { const [x, z] = P(q.u + q.nu * d, q.v + q.nv * d); return [x, k.g + h, z]; };

/** Sweep a [d, h] profile, listed bottom to top, along a run. Each profile edge takes its own surface. */
export function sweep(k: Kit, path: Station[], prof: [number, number][], surf: (i: number) => HeroSurface, caps = true) {
  for (let e = 0; e + 1 < prof.length; e++) {
    const [d0, h0] = prof[e], [d1, h1] = prof[e + 1], l = Math.hypot(d1 - d0, h1 - h0) || 1, nd = (h1 - h0) / l, nh = -(d1 - d0) / l;
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    path.forEach((q, i) => {
      const a = P(0, 0), b = P(q.nu, q.nv), n: Vec3 = [(b[0] - a[0]) * nd, nh, (b[1] - a[1]) * nd];
      pos.push(pt(k, q, d0, h0), pt(k, q, d1, h1)); nrm.push(n, n); uv.push([q.s, h0], [q.s, h0 + l]);
      if (i) { const o = i * 2 - 2; idx.push(o, o + 2, o + 3, o, o + 3, o + 1); }
    });
    k.use(surf(e)); k.m.raw(pos, nrm, uv, idx);
  }
  if (!caps) return;
  k.use(surf(0));
  for (const [q, o, dir] of [[path[0], path[1], 1], [path[path.length - 1], path[path.length - 2], -1]] as const) {
    const f = dir > 0 ? seg(q, o) : seg(o, q);
    k.polyT(prof.map(([d, h]) => pt(k, q, d, h)), [-f.t[0] * dir, 0, -f.t[1] * dir]);
  }
}

/** A projecting band with a chamfered nose. */
export function ledge(k: Kit, path: Station[], h0: number, h1: number, d: number, back = 0) {
  const c = Math.min(0.08, (h1 - h0) / 4);
  sweep(k, path, [[back, h0], [d - c, h0], [d, h0 + c], [d, h1 - c], [d - c, h1], [back, h1]], (i) => (i === 0 ? M.under : M.lip));
}

/** The two faces hidden from the route. */
export const hidden = (inset: number): HeroFrame[] => [F(LEN, inset, LEN, DEP), F(LEN, DEP, inset, DEP)];

export function tower(k: Kit) {
  const arc = k.near ? 6 : 3;
  const far = (f: HeroFrame) => k.pane(f, 0, BASE, f.len, ROOF, 0, { room: 'office', tint: GLASS, lit: 0.7, litShare: 0.3, kelvin: 4600, cell: [6, FH], bars: [4, 1], frame: [0, 0.34], frameColor: PALE });
  if (!k.near) {
    const path = run(GLASS_IN, arc);
    for (let i = 0; i + 1 < path.length; i++) far(seg(path[i], path[i + 1]));
    if (k.lod === 1) for (let j = 0; j <= FLOORS; j++) sweep(k, path, [[0, BASE + j * FH], [0.45, BASE + j * FH], [0.45, BASE + j * FH + 0.35], [0, BASE + j * FH + 0.35]], () => M.lip, false);
  } else {
    const path = run(GLASS_IN, 10), bays = run(GLASS_IN, arc, DEP, LEN, 1.5);
    for (let j = 0; j < FLOORS; j++) {
      const h = BASE + j * FH, wins = floorRuns(bays.length - 1, j);
      // Spandrel with a projecting sill and head.
      sweep(k, path, [[0.1, h + 0.3], [0.1, h + 1.25]], () => M.band, false);
      ledge(k, path, h - 0.05, h + 0.28, 0.4);
      ledge(k, path, h + 1.27, h + 1.55, 0.4);
      for (let i = 0; i + 1 < bays.length; i++) {
        const f = seg(bays[i], bays[i + 1]);
        k.pane(f, 0, h + 1.5, f.len, h + FH, 0, wins[i]);
        if (i % 2 === 0 && bays[i].u < 50) { k.use(M.mull); k.box(f, -0.04, h + 1.6, 0, 0.04, h + FH - 0.1, 0.1, 13); }
      }
    }
  }
  for (const f of hidden(GLASS_IN)) far(f);
  // Crown: an open louvred screen around the roof plant.
  const top = run(GLASS_IN, k.near ? 10 : 3);
  k.use(M.roof); k.cap(outline(GLASS_IN, arc), ROOF);
  k.use(M.plant); k.prism(outline(GLASS_IN + 3, arc, DEP - 3, LEN - 3), ROOF, CROWN - 0.4);
  if (k.near) {
    for (let i = 0; i < 5; i++) ledge(k, top, ROOF + i * 0.75, ROOF + i * 0.75 + 0.4, 0.5, -0.2);
    k.use(M.dark);
    const posts = run(GLASS_IN, 3, DEP, LEN, 4.5);
    for (const q of posts) { const [x, z] = P(q.u, q.v); k.cyl(x, z, 0.12, ROOF, CROWN - 0.4, 6, 0.12, false); }
  } else sweep(k, top, [[0.3, ROOF], [0.3, CROWN]], () => M.band, false);
  k.use(M.band);
  for (const f of hidden(GLASS_IN)) k.rect(f, 0, ROOF, f.len, CROWN - 0.2);
}
