// Baked occlusion and restrained night light from fittings on the tower and the front.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { CENTRE, CENTRE_Z, CORNICE, FLOOR, FRONT, HALL_X, HALL_Z, OUTER, PAV_Z, PORTICO_W, PORTICO_X, PORTICO_Z, SHAFT, TH, THEATRE_X, TZ } from './layout';
import { COOL, LIT, THIN, WARM } from './look';

const G = 2; // stored brighter and scaled back down to avoid banding
const soft = { soften: 0.5, wrap: 0.4, radius: 0.15, feather: 0.9, only: LIT };
const lights: BakeLight[] = [];
const up = (pos: Vec3, target: Vec3, k: number, color = WARM, cone = 24, reach = 4, range = 12, shadows = true) =>
  lights.push({ ...soft, type: 'uplight', pos, target, cone, color, intensity: k * G, reach, range, shadows });

// Tower
for (let i = 0; i < 4; i++) {
  const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
  const P = (x: number, y: number, z: number): Vec3 => [x * c + z * s, y, TZ - x * s + z * c];
  for (const k of [-1, 1]) {
    up(P(k * 3.2, CORNICE + 1.5, TH + 2.2), P(k * 3.0, CORNICE + 12, TH), 1.0, WARM, 18, 7, 22, false);
    up(P(k * 3.2, SHAFT - 2.2, TH + 1.2), P(k * 3.2, SHAFT, TH + 0.3), 0.8, WARM, 35, 2, 5);
    up(P(k * 2.8, SHAFT + 0.4, TH + 0.6), P(k * 2.7, SHAFT + 5, 3.4), 1.5, WARM, 30, 3, 8);
  }
  lights.push({ type: 'point', pos: P(0, SHAFT + 2.5, 2.5), color: WARM, intensity: 1.8 * G, reach: 2, range: 5, soften: 0.5, wrap: 0.5, shadows: false, only: LIT });
}

// Porticos
for (const k of [-1, 1]) {
  const c = k * PORTICO_X;
  for (const x of [-5.95, -2.15, 2.15, 5.95]) up([c + x, FLOOR + 1.1, PORTICO_Z - 0.6], [c + x, FLOOR + 9, PORTICO_Z + 0.5], 1.0);
  for (const x of [-3.5, 3.5]) up([c + x, CORNICE + 0.6, PORTICO_Z - 2.5], [c + x * 0.5, CORNICE + 2, PORTICO_Z], 0.4, WARM, 60, 3.5, 8, false);
  for (const x of [-6.4, -2.15, 2.15, 6.4]) up([c + x, 0.3, PORTICO_Z - 1.2], [c + x, 6, PORTICO_Z], 0.4, WARM, 22, 3, 9);
  // Bays beside the tower and at the ends
  for (const x of [CENTRE + 0.5, (CENTRE + PORTICO_X - PORTICO_W) / 2, PORTICO_X - PORTICO_W - 0.5]) up([k * x, FLOOR + 0.2, FRONT - 1.0], [k * x, FLOOR + 8, FRONT], 0.9, COOL);
  for (const x of [PORTICO_X + PORTICO_W + 0.5, (OUTER + PORTICO_X + PORTICO_W) / 2, OUTER - 0.5]) up([k * x, FLOOR + 0.2, FRONT - 1.0], [k * x, FLOOR + 8, FRONT], 0.7);
  up([k * 3.85, FLOOR + 1, CENTRE_Z - 1.2], [k * 3.85, FLOOR + 9, CENTRE_Z - 0.3], 1.1);
  up([k * 2.5, CORNICE + 0.6, CENTRE_Z - 2.2], [k * 1.2, CORNICE + 2, CENTRE_Z], 0.5, WARM, 60, 3, 7, false);
  lights.push({ type: 'point', pos: [k * 3.3, 3.8, CENTRE_Z - 0.8], color: WARM, intensity: 0.8 * G, reach: 2, range: 6, soften: 0.5, shadows: false });
}
lights.push({ type: 'point', pos: [0, 4.2, CENTRE_Z + 1.8], color: WARM, intensity: 1.0 * G, reach: 3, range: 9, soften: 0.5, shadows: false });

// Sparser fittings on the sides
for (let z = PAV_Z + 2; z < 22; z += 8.8) up([THEATRE_X + 1.2, FLOOR + 0.2, z], [THEATRE_X, FLOOR + 8, z], 0.6);
for (let z = PAV_Z + 4.8; z < HALL_Z; z += 9.6) up([HALL_X - 1.2, FLOOR + 0.2, z], [HALL_X, FLOOR + 5, z], 0.6);
for (const z of [FRONT + 4, HALL_Z + 6]) up([-OUTER - 1.2, FLOOR + 0.2, z], [-OUTER, FLOOR + 8, z], 0.6);

const thin = new Set(THIN);
export default defineBake({
  lights, size: [2048, 1024, 0], aoRadius: 3, vertexAo: 0.3, lightGain: 0.5 / G, maxLight: 12,
  regions: [{ test: (_x, _y, _z, s) => !thin.has(s) }],
});
