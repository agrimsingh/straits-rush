import type { CollideDef } from '../kit/layer';
import type { Collider } from '../kit/types';
import { ribSpan, sAt } from './axis';
import { modelOf, styleOf } from './model';
import { spansOf } from './spans';

const box = (x: number, z: number, dx: number, dz: number, a: number, w: number, y0: number, y1: number): Collider => {
  const pts: number[] = [];
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]) pts.push(x + dx * a * s + dz * w * t, z + dz * a * s - dx * w * t);
  return { pts, y0, y1, layer: 'structures' };
};

/** Piers and lift cores at ground level. Parapets and trench walls come from network. */
const collide: CollideDef = (city) => {
  const M = modelOf(city), out: Collider[] = [];
  for (const e of city.data.edges) {
    if (e.grade !== 'elevated') continue;
    if (styleOf(M.structure(e)) === 'elgin' && M.hasDeck(e)) {
      // bowstring ribs stand inboard of the network's parapet walls
      const ax = M.axis(e)!, sp = ribSpan(ax, e), d = M.deck(e), mid = d.sta[d.sta.length >> 1];
      if (sp) for (const q of [0, 1]) {
        const sg = q ? -1 : 1, side = mid.side[q];
        if (side.join >= 0) continue;
        const o = sg * (side.walk ? side.k + 0.6 : side.o), pts: number[] = [];
        let y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i <= 4; i++) {
          const f = city.at(e.id, sAt(ax, e, sp[0] + ((sp[1] - sp[0]) * i) / 4) ?? 0);
          pts.push(f.x + f.dz * o, f.z - f.dx * o); y0 = Math.min(y0, f.y - 1); y1 = Math.max(y1, f.y + 3);
        }
        out.push({ pts, r: 0.5, y0, y1, layer: 'structures' });
      }
    }
    for (const u of M.supports(e)) {
      if (u.wet) continue;
      for (const o of u.shafts) out.push(box(u.x + u.dz * o, u.z - u.dx * o, u.dx, u.dz, u.thick, u.shaft, u.y0, u.y1));
    }
  }
  for (const c of spansOf(city).all()) {
    for (const a of c.access) {
      if (a.kind === 'lift') out.push(box(a.x, a.z, a.dx, a.dz, 1.4, 1.4, a.g - 0.5, a.y + 3));
      if (a.kind === 'stairs') {
        const s = 1.3 + a.run / 2, o = 1.2 * a.flights;
        out.push(box(a.x + a.dx * s + a.dz * o, a.z + a.dz * s - a.dx * o, a.dx, a.dz, a.run / 2, 2.2, a.g - 0.5, a.g + 3));
      }
    }
    if (c.kind !== 'foot') for (const p of c.piers) if (city.isLandFast(p.x, p.z)) out.push({ pts: [p.x, p.z], r: 0.55, y0: p.y0, y1: p.y1, layer: 'structures' });
  }
  return out;
};
export default collide;
