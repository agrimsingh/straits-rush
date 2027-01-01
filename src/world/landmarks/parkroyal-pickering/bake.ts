// Warm fittings baked into the building: uplights under the soffits, downlights in the colonnade, corridor lamps.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { NEAR } from './mats';
import { CABANAS, CORES, CORR, COURTS, DECK, DROP, GLAZE, GROUND, LOW_COLS, PERGOLA, SIGN, LZ0, LZ1, REAR_BAYS, SITE, STRATA, TERRACES, UNDER_LOW, WINGS, at, edge, floorY, resample, sOfX, stratumEdge } from './plan';
import { CUT_X, TIER_LINES, TIER_Y, outline } from './parkroyal-mat-plan';

const warm = { color: 0xffdcb8, soften: 0.3, wrap: 0.3, radius: 0.3 };
const L: BakeLight[] = [];
const up = (pos: Vec3, intensity: number, reach: number, cone = 45, dir: Vec3 = [0, 1, 0]) => L.push({ ...warm, type: 'uplight', pos, dir, cone, feather: 1, intensity, reach, range: reach * 2.6 });
const down = (pos: Vec3, intensity: number, reach: number, share?: string) => L.push({ ...warm, type: 'spot', pos, dir: [0, -1, 0], cone: 55, feather: 1, intensity, reach, range: reach * 2.2, share });
const pt = (pos: Vec3, intensity: number, reach: number) => L.push({ ...warm, type: 'point', pos, intensity, reach, range: reach * 3 });

// Uplights washing the undersides of the wings.
for (const [x0, x1] of WINGS) for (const x of [x0 + 3, x1 - 3]) for (const z of [-11, -2, 7, 14]) up([x, DECK + 1.2, z], 2.6, 9, 40);
for (const [x0, x1, z0, z1] of CORES) for (const z of [z0 - 1.5, z1 + 1.5]) up([(x0 + x1) / 2, DECK + 0.8, z], 1.2, 5, 35, [0, 1, z < z0 ? 0.3 : -0.3]);
for (const [x0, x1] of COURTS) for (let x = x0 + 4; x < x1 - 2; x += 6.6) { up([x, DECK + 1.2, LZ0 + 3], 2.2, 9, 40); up([x, DECK + 1.2, LZ1 + 3], 1.4, 9, 40); }

// Sky terraces: uplights from the terrace below into each soffit, and small lamps in the beds.
for (const t of TERRACES) {
  const e = edge(resample(t.line, 2));
  const n = t.rear ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const q = at(e, ((i + 0.5) / n) * e.len, t.rear ? -1.3 : -2.4);
    const x = Math.min(t.x1 - 1, Math.max(t.x0 + 1, q.x));
    if (t.tier > 0) up([x, t.y - 9, q.z], t.rear ? 1.3 : 2.0, 8, 45);
    else up([x, DECK + 1.5, q.z], 2.0, 8, 45);
    pt([x, t.y + 1.6, q.z], 0.5, 1.5);
  }
}
// Corridor lamps.
for (const [x0, x1] of COURTS) for (let k = 0; k < 11; k++) for (let x = x0 + 3.2; x < x1 - 1; x += 8.58) pt([x, floorY(k) + 2.4, LZ1 - CORR + 0.8], 0.5, 1.6);

// Podium: uplights in the ledges.
for (const s of STRATA) if (s.planted && s.y1 < DECK) {
  const e = stratumEdge(s, 3);
  for (let d = 4; d < sOfX(CUT_X) - 2; d += 8) { const q = at(e, d, 1.2); up([q.x, s.y1 - 0.4, q.z], 1.2, 2.5, 50, [-q.nx * 0.6, 1, -q.nz * 0.6]); }
}
TIER_LINES.forEach((l, k) => {
  const e = outline(l, 1, 3);
  for (let d = 4; d < e.len - 4; d += 8) {
    const q = at(e, d, 1.2);
    if (k < 2) up([q.x, TIER_Y[k][1] - 0.4, q.z], 1.2, 2.5, 50, [-q.nx * 0.6, 1, -q.nz * 0.6]);
    if (k > 0) { const r = at(e, d, -2); up([r.x, TIER_Y[k][0] - 1.2, r.z], 0.8, 3, 50); }
  }
});
for (const [x, z] of CABANAS) pt([x, DECK + 5.2, z], 0.8, 3);

// Colonnade and drop-off.
LOW_COLS.forEach(([x, z], i) => {
  if (i % 2 === 0) up([x, 0.6, z - 1.0], 1.0, 6, 18, [0, 1, 0.12]);
  if (z < -14 && i % 2) up([x + 4, 8, -19], 0.6, 8, 30, [0, 1, 0.3]);
  if (x > 75) up([x + 5, 8, z], 0.7, 8, 30, [-0.3, 1, 0]);
  if (z < -14 || x < -50) down([x + 4, UNDER_LOW - 0.4, z < -14 ? -9.5 : z + 3.5], 0.3, 10, i % 4 === 1 ? 'arcade' : undefined);
});
for (let a = 0; a < 6; a++) up([DROP[0] + Math.cos(a) * 9, 4, DROP[1] + Math.sin(a) * 9], 1.0, 8, 50);
for (let x = -44; x < 72; x += 7) up([x, 7.4, GROUND.z0 - 3.5], 1.6, 5, 50);
for (let x = GROUND.x0 + 6; x < GLAZE.x1; x += 13.5) {
  L.push({ ...warm, type: 'area', pos: [x, 3, GROUND.z0 - 0.3], u: [4, 0, 0], v: [0, 2, 0], dir: [0, 0, -1], intensity: 0.35, reach: 3, range: 9 });
  pt([x, 3.4, GROUND.z0 + 3.5], 0.6, 3);
}
pt([GROUND.x0 - 1.6, 3.3, 1], 0.8, 3);
for (let z = PERGOLA.z0 + 3; z < PERGOLA.z1; z += 6) down([(PERGOLA.x0 + PERGOLA.x1) / 2, PERGOLA.h - 0.2, z], 0.6, 3);
for (const dx of [-4, 0, 4]) up([SIGN.x + dx, 0.4, SIGN.z - 0.8], 0.5, 2, 40, [0, 1, 0.4]);

// Rear service frontage.
for (const [a, c, , h, k] of REAR_BAYS) {
  const x = (a + c) / 2;
  if (k === 'loading') for (const dx of [-1.8, 1.8]) down([x + dx, h - 0.2, SITE.z1 - 2], 0.9, 4);
  else if (k === 'door' || k === 'recess') down([x, h - 0.2, SITE.z1 - 0.4], 0.8, 2.5);
  else if (k === 'stair') for (const y of [3.6, 7.9]) pt([a + 3.6, y, SITE.z1 - 2.6], 0.9, 3);
}

export default defineBake({
  folder: 'parkroyal-pickering/geo3',
  lights: L, size: [2048, 1024, 0], aoRadius: 4, bounce: 0.8, spill: 0.4, maxLight: 10, lightGain: 0.9, exposure: 0.5, rays: 32,
  surfaces: [[NEAR.glassFar, { bake: { light: 0.2, density: 0.3, emit: { color: 0xffb870, intensity: 0.6 } } }]],
});
