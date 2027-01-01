import type { PickupDef, RoutePoint, TrackDef } from '../trackTypes';
import { createFallbackTrack } from './track';

const pts: RoutePoint[] = [];
for (let i = 0; i < 96; i++) {
  const a = (i / 96) * Math.PI * 2;
  const r = 1 + 0.18 * Math.sin(a * 3);
  pts.push({ x: 300 * r * Math.cos(a), y: 6 + 3 * Math.sin(a * 2), z: 180 * r * Math.sin(a), width: 18 });
}
const base: TrackDef = {
  id: 'greybox', name: 'Greybox Circuit', layout: 'circuit', laps: 3, stub: true, inCity: false, killY: -20,
  main: { id: 'main', points: pts },
  boostPads: [{ id: 'pad-1', shape: { sStart: 300, sEnd: 308, lateralMin: -3, lateralMax: 3 } }],
  ramps: [{ id: 'ramp-1', shape: { sStart: 700, sEnd: 704, lateralMin: -5, lateralMax: 5 }, launch: 9, trickable: true }],
};
const rt = createFallbackTrack(base);
const pickups: PickupDef[] = [];
for (const s of [150, 600, 1100]) for (const l of [-6, -2, 2, 6]) pickups.push({ kind: 'itemBox', pos: rt.pointAt(s, l) });
for (let i = 0; i < 5; i++) pickups.push({ kind: 'coin', pos: rt.pointAt(450 + i * 6, 3) });
export const greybox: TrackDef = { ...base, pickups };
