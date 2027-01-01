import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { asphaltAt } from '../kit/footway';
import type { LayerDef } from '../kit/layer';
import type { RoadEdge } from '../kit/types';
import { rectsOverlap } from '../kit/geom';
import { TARMAC_TOP, tarmacAt, tarmacWalks } from '../surface/tarmac';
import { paintEdge } from './edge-paint';
import { paintFullerton } from './fullerton-paint';
import { paintCorners, paintJunction, reserveBoxes } from './junction-paint';
import { Overlaps } from './overlap';
import { Painter } from './painter';
import { Plan, type EdgePlan } from './plan';
import { STYLE } from './styles';

const planOf = (c: City) => c.memo('markings:plan', () => ({ plan: new Plan(c), over: new Overlaps(c) }));

const hidden = (c: City, clear: Clearance, e: RoadEdge) =>
  !clear.empty && (e.geo.some((g) => clear.isReplaced(g)) || (e.structure >= 0 && !!c.data.structures[e.structure] && clear.skipped(c.data.structures[e.structure])));

const layer: LayerDef = {
  id: 'markings',
  // paint is sub-pixel past ~700 m; skipping LOD2 saves a draw call per far super-tile
  maxLod: 1,
  init(city) { planOf(city); },
  build(ctx) {
    const c = ctx.city, { plan, over } = planOf(c), pt = new Painter(ctx), lod = ctx.lod, road = plan.road;
    const r = ctx.rect, grow = { minX: r.minX - 30, minZ: r.minZ - 30, maxX: r.maxX + 30, maxZ: r.maxZ + 30 };
    const cuts = ctx.clear.zonesIn(grow, 'cut').length > 0;
    const near = c.edgesIn(r, 40);
    const gone = ctx.clear.empty ? new Set<number>() : new Set(near.filter((e) => hidden(c, ctx.clear, e)).map((e) => e.id));
    // only paint that sits on generated carriageway at the same level survives
    pt.ground = {
      varies: road.varies,
      at: gone.size ? (x, z, y) => {
        const o = road.source(x, z, y);
        return gone.has(o) ? null : asphaltAt(c, x, z, y);
      } : (x, z, y) => asphaltAt(c, x, z, y),
    };
    const cut = cuts ? (x: number, y: number, z: number) => ctx.clear.blocked('cut', x, z, 0.3, y - 0.5, y + 0.5) : () => false;
    const step = cuts ? 3 : [10, 20, 60][lod] * (ctx.quality === 'low' ? 1.5 : 1);

    for (const e of near) { const g = plan.edge(e.id); if (g) g.overlaps ??= over.any(e); }
    reserveBoxes(plan, r);
    for (const e of c.edgesIn(r, 2)) {
      const g = plan.edge(e.id);
      if (!g || gone.has(e.id)) continue;
      const any = g.overlaps!;
      g.t.tol = cuts ? 0 : [0.01, 0.08, 0.4][lod];
      pt.reject = (x, y, z) => cut(x, y, z) || plan.reserved(e.id, x, y, z) || (any && over.hit(e, x, y, z) && !held(g, x, z));
      paintEdge(plan, pt, g, any ? Math.min(step, lod ? 10 : 5) : step);
    }
    pt.reject = cut;
    pt.age = 0.55;
    // junction paint can reach outside the tile holding the centre
    for (const j of c.junctionsIn(r, 170)) {
      const d = Math.max(r.minX - j.x, j.x - r.maxX, r.minZ - j.z, j.z - r.maxZ);
      if (d > 60 && j.kind !== 'merge') continue;
      if (gone.size && j.arms.some((a) => gone.has(a.edge))) continue;
      paintJunction(plan, pt, j);
    }
    paintCorners(plan, pt);
    if (r.maxX > -20 && r.minX < 45 && r.maxZ > -240 && r.minZ < -90) paintFullerton(plan, pt);
    for (const w of tarmacWalks(c)) {
      if (!rectsOverlap(w.box, r)) continue;
      pt.ground = null; pt.wear = 1.1;
      for (const q of w.lines) {
        const at = (s: number) => { const [x, z] = tarmacAt(w, s, q.side * (w.half - 0.4)); return { x, y: c.ground(x, z) + TARMAC_TOP, z }; };
        pt.line(STYLE.i, at(q.s0), at(q.s1), (x, z) => c.ground(x, z) + TARMAC_TOP, 4);
      }
    }
  },
};

/** True on the stretch just behind a surveyed stop line. */
function held(g: EdgePlan, x: number, z: number) {
  const h = g.held;
  if (!h) return false;
  const k = (h.x - x) * h.dx + (h.z - z) * h.dz;
  return k > -0.6 && k < 20 && Math.abs((x - h.x) * h.dz - (z - h.z) * h.dx) < g.e.width / 2;
}

export default layer;
