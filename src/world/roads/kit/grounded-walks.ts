// Lowers walks that the baker raised by mistake to street level when the road data loads.
import { bbox, cumulative, frameAt, project, rectsOverlap, sampleHeight, type Projection } from './geom';
import { KERB_HEIGHT, type RoadData, type RoadEdge, type WalkEdge } from './types';

/**
 * OSM ways tagged with a positive layer but no bridge that run at pavement level.
 * w1381692497: the cycleway along Cecil Street from McCallum Street to Robinson Road, surveyed by LTA at level 0.
 */
const GROUNDED = new Set(['w1381692497']);

const r2 = (v: number) => Math.round(v * 100) / 100;
type Hit = Projection & { e: RoadEdge };

/** Put the listed walks on the ground as the baker would have. Mutates and returns `d`; idempotent. */
export function groundWalks(d: RoadData): RoadData {
  for (const w of d.walks ?? []) if (w.grade === 'elevated' && GROUNDED.has(w.geo.split(':')[0])) lower(d, w);
  return d;
}

function lower(d: RoadData, w: WalkEdge) {
  const p = w.pts, box = bbox(p, 3), cum = cumulative(p), count = cum.length, L = cum[count - 1];
  const roads = d.edges.filter((e) => (e.grade === 'ground' || e.grade === 'ramp') && rectsOverlap(bbox(e.pts, 3), box, 24));
  const near = (x: number, z: number, maxD: number): Hit[] => roads.map((e) => ({ ...project(e.pts, e.cum, x, z), e })).filter((h) => h.dist <= maxD).sort((a, b) => a.dist - b.dist);

  // Same sampling and thresholds as buildWalks in network/scenery.ts.
  const n = Math.min(count, 7), votes = new Map<number, number>();
  let along = 0, across = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.min(count - 2, Math.floor((i * (count - 1)) / n)) * 3;
    const ex = p[k + 3] - p[k], ez = p[k + 5] - p[k + 2], l = Math.hypot(ex, ez) || 1;
    for (const h of near(p[k] + ex / 2, p[k + 2] + ez / 2, 24)) {
      if (h.e.kind === 'service' || h.e.kind === 'motorway') continue;
      const f = frameAt(h.e.pts, h.e.cum, h.s), out = h.dist - h.e.width / 2, cos = Math.abs(f.dx * ex + f.dz * ez) / l;
      if (cos > 0.8 && out < 6.5 && out > -h.e.width && (h.lat > 0 ? h.e.walkL : h.e.walkR) > 0) { along++; votes.set(h.e.id, (votes.get(h.e.id) ?? 0) + 1); break; }
      if (out < 0.5 && cos < 0.6) { across++; break; }
    }
  }
  const alongside = along >= Math.ceil(n * 0.6);
  for (let i = 0; i < p.length; i += 3) {
    const h = alongside || across ? near(p[i], p[i + 2], 20)[0] : undefined;
    p[i + 1] = r2(h && h.dist < h.e.width / 2 + 8 ? h.y + (h.dist > h.e.width / 2 && h.e.kind !== 'service' ? KERB_HEIGHT : 0) : sampleHeight(d.terrain, p[i], p[i + 2]));
  }
  delete w.edge;
  if (alongside) w.edge = [...votes].sort((a, b) => b[1] - a[1])[0][0];
  w.grade = 'ground';
  w.layer = 0;
  w.owner = across > n * 0.8 && L < 45 ? 'none' : 'ground';

  // The emptied structure keeps its slot so later ids stay valid.
  const s = d.structures[w.structure];
  w.structure = -1;
  if (!s) return;
  s.walks = s.walks.filter((i) => i !== w.id);
  s.geo = s.geo.filter((g) => g !== w.geo);
}
