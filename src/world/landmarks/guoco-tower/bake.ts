// Baked occlusion and fixture light for the podium, lobby and City Room.
import { defineBake, tierSurfaces, type BakeLight, type Vec3 } from '../_kit/kit';
import { NORTH_FRONTS, SOUTH_FRONTS } from './cityroom';
import { M } from './mats';
import { ANNEX, CAFE, CANOPY as C, COURT, LOBBY, PODIUM as P, SLATS, TREES } from './plan';
import { ANNEX_BAYS, at, ATRIUM, BAYS, BOLLARDS, isVehicle, NORMAL, TERRACES } from './site';

const WARM = 0xffc890, SOFT = 0xffdcb4, GAIN = 3;

function lights(lod: number): BakeLight[] {
  const out: BakeLight[] = [];
  const add = (l: BakeLight) => out.push({ ...l, intensity: (l.intensity ?? 1) * GAIN });
  const spill = (pos: Vec3, intensity = 0.9, color = WARM) => add({ type: 'point', pos, color, intensity, reach: 3, range: 10, soften: 0.5, wrap: 0.3, shadows: false });
  for (const b of BAYS) {
    const n = NORMAL[b.f], m = (b.a + b.c) / 2, w = Math.abs(b.c - b.a);
    if (isVehicle(b.kind)) {
      const open = b.kind !== 'drive';
      add({ type: 'strip', points: [at(b.f, b.a + (b.c - b.a) * 0.1, b.h - 1.6, open ? -3 : -2), at(b.f, b.c - (b.c - b.a) * 0.1, b.h - 1.6, open ? -3 : -2)], dir: [0, -1, 0], cone: 70, color: open ? SOFT : 0xe8ecf0, intensity: open ? 1.3 : 0.6, reach: open ? 5 : 3, range: 12, spacing: Math.max(3, w / 5), shadows: false });
      continue;
    }
    const big = b.kind === 'hall' || b.kind === 'entry';
    // spill from the glazing onto the pavement and reveals
    add({ type: 'point', pos: at(b.f, m, 2.6, -b.set + 0.4), color: WARM, intensity: big ? 1.3 : 0.9, reach: 3, range: 11, soften: 0.5, wrap: 0.3, shadows: false });
    if (lod === 0) add({ type: 'strip', points: [at(b.f, b.a, b.h - 1.1, -b.set / 2), at(b.f, b.c, b.h - 1.1, -b.set / 2)], dir: [0, -1, 0], cone: 70, color: SOFT, intensity: 1.2, reach: 3, range: 8, spacing: Math.max(2, w / 3) });
    if (big) add({ type: 'uplight', pos: at(b.f, m, 0.4, 1.5), dir: [-n[0] * 0.3, 1, -n[2] * 0.3], color: WARM, intensity: 0.8, reach: 5, range: 14, cone: 40, wrap: 0.4, shadows: false });
  }
  for (const [x0, x1] of ANNEX_BAYS) spill([(x0 + x1) / 2, 2.4, ANNEX.z1 + 0.5]);
  for (const [x0, x1, y0, y1, d] of [...TERRACES, ATRIUM]) {
    add({ type: 'strip', points: [at('s', x0 + 1, y1 - 0.5, -d / 2), at('s', x1 - 1, y1 - 0.5, -d / 2)], color: WARM, intensity: 1.2, reach: 3, range: 12, spacing: 3, shadows: false });
    for (const x of [x0 - 0.8, x1 + 0.8]) add({ type: 'uplight', pos: at('s', x, y0 - 1.5, 3), target: at('s', x, y0 + 6, 1.4), color: SOFT, intensity: 1.2, reach: 6, range: 20, cone: 30, wrap: 0.4, shadows: false });
  }
  add({ type: 'spot', pos: at('s', -35, 7.2, 3.5), dir: [0, -1, 0], cone: 55, color: SOFT, intensity: 1, reach: 7, range: 12, soften: 0.6, shadows: false });
  // slat frame
  for (const x of [SLATS.x0 + 0.6, SLATS.x1 - 0.6]) add({ type: 'uplight', pos: at('n', x, SLATS.y0 - 1, 4), target: at('n', x, 20, 1.8), color: SOFT, intensity: 0.8, reach: 8, range: 26, cone: 25, wrap: 0.4, shadows: false });
  // lobby front, canopy and the storeys of the fin frame
  for (let z = LOBBY.z0 + 5; z < LOBBY.z1; z += 10) {
    add({ type: 'point', pos: [P.x1 + 0.5, 5, z], color: WARM, intensity: 1.2, reach: 5, range: 16, soften: 0.5, wrap: 0.3, shadows: false });
    add({ type: 'spot', pos: [P.x1 + 5, 11.5, z], dir: [0, -1, 0], cone: 45, color: SOFT, intensity: 1, reach: 10, range: 16, soften: 0.6 });
  }
  for (const y of [LOBBY.h, 17.5, 23]) add({ type: 'strip', points: [at('e', LOBBY.z0 + 1, y + 0.7, 0.8), at('e', LOBBY.z1 - 1, y + 0.7, 0.8)], dir: [-0.4, 1, 0], cone: 50, color: WARM, intensity: 1, reach: 2.5, range: 6, spacing: 5, shadows: false });
  add({ type: 'point', pos: [P.x1 + 9, 1.5, -20], color: SOFT, intensity: 1, reach: 2, range: 6, shadows: false });
  // City Room: uplights on the columns and pools under the beams
  for (const [x, z] of TREES) {
    add({ type: 'uplight', pos: [x, 2, z + 2], target: [x, 12, z], color: WARM, intensity: 1.6, reach: 6, range: 18, cone: 40, soften: 0.5, wrap: 0.5, shadows: false });
    add({ type: 'point', pos: [x, 13.5, z], color: 0xd8c8f0, intensity: 0.9, reach: 4, range: 12, shadows: false });
  }
  for (let x = C.x0 + 10; x < C.x1; x += 18) for (const z of [33, 50]) add({ type: 'spot', pos: [x, 14.5, z], dir: [0, -1, 0], cone: 28, feather: 0.8, color: SOFT, intensity: 0.9, reach: 14, range: 22, soften: 0.6, shadows: false });
  if (lod === 0) for (const [x, z] of BOLLARDS) add({ type: 'point', pos: [x, 0.9, z] as Vec3, color: WARM, intensity: 1, reach: 1.2, range: 4, shadows: false });
  for (const x of [CAFE.x0 + 4, CAFE.x1 - 4]) spill([x, 2.5, CAFE.z1 + 1]);
  // court
  for (const [x0, x1] of SOUTH_FRONTS) spill([(x0 + x1) / 2, 2.4, COURT.z1 - 0.8]);
  for (const [x0, x1] of NORTH_FRONTS) spill([(x0 + x1) / 2, 2.4, COURT.z0 + 0.8]);
  spill([COURT.bridge, 4.2, (COURT.z0 + COURT.z1) / 2], 0.8, SOFT);
  spill([COURT.stair + 4, 3.5, (COURT.z0 + COURT.z1) / 2], 0.7, SOFT);
  return out;
}

export default defineBake({
  lights, size: [2048, 1024, 0], aoRadius: 4, aoFloor: 0.12, aoStrength: 1.2, vertexAo: 0.5, rays: 32, bounce: 1.2, maxLight: 24, lightGain: 1 / GAIN,
  tiers: {
    high: { surfaces: tierSurfaces({ paving: M.paving, stone: M.stone, copper: M.copper, redWall: M.redWall, darkStone: M.darkStone }, { paving: { scanStrength: 1.2 }, stone: { scanStrength: 1.2 }, copper: { scanStrength: 1.1 }, redWall: { scanStrength: 1.2 }, darkStone: { scanStrength: 1.2 } }) },
  },
  regions: [{ min: [-100, -5, -40], max: [72, 34, 80] }],
});
