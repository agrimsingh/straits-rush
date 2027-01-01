import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { SHARED_TREES, toTrack } from './layout';
import { CM, M, cmRib } from './mats';
import { geoDomes } from './conservatories-geo-shape';
import { GEO_ON } from './conservatories-geo-site';
import { cmArc } from './conservatories-mat-geo';
import { add, lrp, sub } from './mesh';
import { TUBE_BAYS, TUBE_LIGHT, beside } from './passage';
import { BRANCH_LIVE, CF, CF_DOOR, FD, FD_DOOR, LANE_HALF, TUBE_H, TUBE_HALF, floorY, tubeAt, tubeS } from './shape';
import { archFeet } from './shell';

function lights(): BakeLight[] {
  const L: BakeLight[] = [];
  // Uplights either side of every arch foot.
  for (const D of [FD, GEO_ON ? geoDomes().cf : CF]) for (const a of D.arches) for (const f of archFeet(D, a)) {
    const s: Vec3 = [-a.c.d[1], 0, a.c.d[0]], k = f.north ? 1 : 0.6;
    for (const sg of [-1, 1]) {
      const p = add([f.p[0], 1.0, f.p[2]], s, sg * 2.2);
      L.push({ type: 'uplight', pos: p, target: lrp(f.p, f.up, 1.2), color: 0xfff1e0, intensity: 3.2 * k, reach: 7, range: 34, cone: 32, soften: 0.5, wrap: 0.5, feather: 0.8, shadows: false, only: [cmRib(cmArc(D, a).L)] });
    }
    if (f.north) L.push({ type: 'point', pos: [f.p[0], 2.5, f.p[2]], color: 0xffe8cc, intensity: 0.8, reach: 3, range: 8, shadows: false, only: [M.concrete, M.asphalt, M.strip, M.mulch, M.cobble, M.edging] });
  }
  // Passage: fittings at the hoop feet and under the crown, mostly off while no track uses it.
  for (let i = 0; i <= TUBE_BAYS; i++) {
    const f = i / TUBE_BAYS, end = i === 0 || i === TUBE_BAYS;
    if (!BRANCH_LIVE && (end || i % 3)) continue;
    for (const q of [0.06, 0.94]) {
      const p = tubeAt(f, q, -0.6), s = tubeS(f, q < 0.5 ? -TUBE_HALF : TUBE_HALF);
      L.push({ type: 'point', pos: [p[0], floorY(s) + 1.6, p[2]], color: end ? 0xd8ecff : 0xffe6c4, intensity: (end ? 1.8 : 0.9) * (BRANCH_LIVE ? 1 : TUBE_LIGHT * 2), reach: 2.5, range: end ? 14 : 8, wrap: 0.4, shadows: false });
    }
    if (BRANCH_LIVE && i % 2) L.push({ type: 'spot', pos: tubeAt(f, 0.5, -0.6), target: beside(tubeS(f, 0), 0, 0), color: 0xffe8cc, intensity: 0.6, reach: TUBE_H, range: 16, cone: 45, feather: 0.9, wrap: 0.3, shadows: false });
  }
  if (BRANCH_LIVE) for (const sg of [-1, 1]) L.push({ type: 'strip', points: Array.from({ length: 16 }, (_, i) => { const s = tubeS(i / 15, sg * LANE_HALF); return beside(s, sg * (LANE_HALF - 0.2), floorY(s) + 0.5); }), color: 0xffe6c4, intensity: 0.4, reach: 1, range: 5, spacing: 2, shadows: false });
  // Uplights on the trees facing the main line, shared with render so they reach the vegetation system's plants.
  SHARED_TREES.forEach((t, i) => {
    const { u } = toTrack(t.x, t.z);
    L.push({ type: 'spot', pos: [t.x + u[0] * 4, 1.5, t.z + u[1] * 4], target: [t.x, t.h * 0.75, t.z], color: i % 3 ? 0xffd0a0 : 0xfff0dc, intensity: (5 * t.h * t.h) / 49, reach: 7, range: t.h * 2, cone: 50, feather: 0.8, shadows: false, only: [BRANCH_LIVE ? M.kerb : CM.kerb], share: 'shop' });
  });
  // Entrances.
  for (const [d, n] of [[FD_DOOR, [0.45, 0.89]], [CF_DOOR, [-1, 0]]] as const) {
    const p: Vec3 = [d[0] + n[0] * 2.2, 3.3, d[1] + n[1] * 2.2];
    L.push({ type: 'spot', pos: p, dir: sub([d[0] + n[0] * 4, 0, d[1] + n[1] * 4], p), color: 0xffd2a0, intensity: 1.6, reach: 4, range: 14, cone: 60, feather: 0.8, wrap: 0.4 });
  }
  return L;
}

export default defineBake({ lights, folder: GEO_ON ? 'flower-dome-cloud-forest/cm2/geo2' : 'flower-dome-cloud-forest/cm2', size: [2048, 1024, 0], aoRadius: 3, vertexAo: 0.3, spill: 0.5, bounce: 0.6 });
