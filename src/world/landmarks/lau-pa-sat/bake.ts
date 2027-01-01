// Baked occlusion and lamp light for the hall.
import { defineBake, type BakeLight, type Vec3 } from '../_kit/kit';
import { ANNEXES, COLLINE, KIOSK_X, DECK, E, LAMPS, LANT, RUNS, inRect, toPlan } from './plan';

const WARM = 0xffe2c0;
const P = (k: number, u: number, y: number, d: number): Vec3 => { const [x, z] = toPlan(k, u, d); return [x, y, z]; };

function lights(): BakeLight[] {
  const out: BakeLight[] = [];
  LAMPS.forEach(([x, y, z], i) => out.push({ type: 'point', pos: [x, y - 0.2, z], color: WARM, intensity: 2.4 + 0.6 * Math.sin(i * 2.4), reach: 4, range: 11, soften: 0.3, wrap: 0.2, radius: 0.15 }));
  for (const r of RUNS) {
    const a = inRect(r, -r.w / 2 + 0.4, r.d / 2 + 0.7), b = inRect(r, r.w / 2 - 0.4, r.d / 2 + 0.7);
    out.push({ type: 'strip', points: [[a[0], 2.3, a[1]], [b[0], 2.3, b[1]]], color: 0xfff0e0, intensity: 1.4, reach: 2, range: 8, spacing: 1.8, wrap: 0.3 });
  }
  for (let k = 0; k < 8; k++) {
    // gable uplights
    out.push({ type: 'uplight', pos: P(k, 0, E - 0.2, COLLINE + 1.2), target: P(k, 0, E + 3.5, COLLINE - 0.5), color: 0xffd09a, intensity: 2.5, reach: 3, range: 9, cone: 55, wrap: 0.4 });
    // spill from under the eaves onto the forecourt
    out.push({ type: 'point', pos: P(k, 0, 4, COLLINE + 0.5), color: WARM, intensity: 0.8, reach: 4, range: 12, soften: 0.5, shadows: false });
    out.push({ type: 'point', pos: [P(k, 0, 2.2, 5.2)[0] + KIOSK_X, 2.2, P(k, 0, 2.2, 5.2)[2]], color: 0xffecd8, intensity: 1.2, reach: 2, range: 7, shadows: false });
  }
  out.push({ type: 'point', pos: [0, 11, 0], color: WARM, intensity: 1.6, reach: 5, range: 16, soften: 0.5, wrap: 0.4 });
  for (let i = 0; i < 4; i++) out.push({ type: 'uplight', pos: P(i * 2, 0, DECK + 0.6, LANT + 0.9), target: P(i * 2, 0, DECK + 6, LANT), color: 0xffe4c4, intensity: 0.6, reach: 3, range: 14, cone: 45, wrap: 0.4 });
  for (const a of ANNEXES) for (const s of [-1, 1]) out.push({ type: 'point', pos: P(a.k, a.u, a.eave - 0.6, a.d + s * (a.len / 2 + 0.3)), color: WARM, intensity: 1.2, reach: 3, range: 10, shadows: false });
  return out;
}

export default defineBake({ lights, size: [2048, 0, 0], aoRadius: 3, aoFloor: 0.25, rays: 48, bounce: 0.9, ground: -0.05 });
