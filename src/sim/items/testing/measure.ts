// Twin-run measurements on a straight: the same drive with and without an event.
import type { SpeedClassId } from '../../race/types';
import { Lab } from './harness';
import type { HitTier, ItemId } from '../types';

const SETUP: Record<HitTier, [number, ItemId, boolean, -1 | 1]> = {
  nudge: [120, 'ice_kacang', true, -1],
  spin: [25, 'durian_trap', true, -1],
  crash: [20, 'takraw_ball', false, 1],
  slam: [150, 'sky_toll', false, 1],
};

/** Seconds lost by a cruising kart hit in the given tier, measured 8 s after impact. */
export function measureHit(tier: HitTier, classId: SpeedClassId = 'standard', hitScale = 1): number {
  const [gap, id, back, aim] = SETUP[tier];
  const L = new Lab(2, { classId, items: { rules: { hitScale } } });
  const v = back ? 1 : 0, a = 1 - v;
  L.at(0, 400).at(1, 400 - gap).run(0.1);
  const ref = L.k(v).speed;
  L.use(a, id, aim);
  if (tier === 'nudge') {
    // Arrive beside the burst as its fuse runs out.
    const e = L.sys.entities[0];
    L.run(1.2);
    L.at(1, e.s - ref, 5.5);
  }
  if (!L.until(() => L.ev('hit', v).length > 0, 12)) return NaN;
  L.lane[a] = 9;
  const d0 = L.race.racers[v].dist;
  L.run(8);
  return 8 - (L.race.racers[v].dist - d0) / ref;
}

/** Seconds gained by racer 1 over `win` seconds against a run without the item. */
export function measureGain(id: ItemId, o: { presses?: number; every?: number; win?: number; gap?: number; classId?: SpeedClassId } = {}): number {
  const { presses = 1, every = 1.5, win = 12, gap = 600, classId = 'standard' } = o;
  const run = (use: boolean) => {
    const L = new Lab(2, { classId });
    L.at(0, 300 + gap, gap < 100 ? 3 : 0).at(1, 300).run();
    const d0 = L.race.racers[1].dist;
    if (use) L.sys.give(1, id);
    let t = 0;
    for (let i = 0; use && i < presses; i++) { L.use(1); L.run(every); t += every + 2 / 120; }
    L.run(win - t);
    return [L.race.racers[1].dist - d0, L.race.topSpeed];
  };
  const [a, V] = run(true), [b] = run(false);
  return (a - b) / V;
}
