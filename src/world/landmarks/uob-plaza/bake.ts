// Baked occlusion for the whole complex and baked night light at street level.
// The tower uplights stay in the facade shader so all three LODs match.
import { defineBake, ringEdges, type BakeLight, type Ring } from '../_kit/kit';
import { octo } from './shared-plan';
import { A2, BASE1, HALL, PASS, PIERS, POD, POSTS, T2, TREES } from './plan';

const NEUTRAL = 0xfff0dc, LAMP = 0xffdcb0;

/** Spill from the clear lower panes of a lobby. */
function spill(ring: Ring, cx: number, cz: number, k: number, h: number): BakeLight[] {
  return ringEdges(ring).filter((e) => e.len > 5).map((e): BakeLight => {
    const dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len;
    return { type: 'area', pos: [cx + e.mid[0] + e.n[0] * 0.4, 1 + h, cz + e.mid[1] + e.n[1] * 0.4], u: [dx * e.len * 0.4, 0, dz * e.len * 0.4], v: [0, h, 0], dir: [e.n[0], 0, e.n[1]], color: NEUTRAL, intensity: k, reach: 3, range: 14, shadows: false };
  });
}

const lights: BakeLight[] = [...spill(BASE1, 0, 0, 0.35, 2.5), ...spill(octo(A2, 24.6), T2[0], T2[1], 0.3, 1.4), ...spill(HALL, 0, 0, 0.4, 2.5)];
// downlights in the soffit of the city room
for (let z = POD.z0 + 7; z < POD.z1 - 5; z += 9) for (const x of [PASS.x0 + 5, PASS.x1 - 5, POD.x0 + 2])
  lights.push({ type: 'spot', pos: [x, POD.soffit - 0.4, z], dir: [0, -1, 0], cone: 40, feather: 0.8, color: NEUTRAL, intensity: 0.35, reach: 10, range: 18, soften: 0.5, wrap: 0.3 });
lights.push({ type: 'area', pos: [PASS.mid - 6, 7, 5], u: [14, 0, 0], v: [0, 0, 24], dir: [0, 1, 0], color: NEUTRAL, intensity: 0.15, reach: 5, range: 9, shadows: false });
// uplights grazing the podium piers
for (const x of [PIERS.xw, PIERS.xe]) for (const s of [-2, 2])
  lights.push({ type: 'uplight', pos: [x + s, 0.4, POD.z0 - 0.8], dir: [0, 1, 0.25], cone: 28, feather: 0.7, color: LAMP, intensity: 0.6, reach: 5, range: 14, soften: 0.5, wrap: 0.4 });
for (const [x, z] of POSTS) lights.push({ type: 'spot', pos: [x, 5.2, z], dir: [0, -1, 0], cone: 60, feather: 0.8, color: LAMP, intensity: 0.5, reach: 5, range: 12, shadows: false });
for (const [x, z] of TREES) lights.push({ type: 'uplight', pos: [x + 0.8, 0.5, z], dir: [0, 1, 0], cone: 35, color: LAMP, intensity: 0.4, reach: 3, range: 8, shadows: false });

export default defineBake({
  folder: 'uob-plaza/geo2',
  lights,
  size: [2048, 1024, 0],
  aoRadius: 5,
  aoFloor: 0.2,
  vertexAo: 0.6,
  lightGain: 1,
  rays: 32,
  regions: [
    { min: [-40, -5, -40], max: [140, 30, 45], density: 1 },
    { min: [-40, 30, -40], max: [140, 300, 45], density: 0.5 },
  ],
  tiers: { high: { aoStrength: 1.1 } },
});
