import { describe, expect, it } from 'vitest';
import { createRace } from '../../sim/registry';
import { Session } from '../../app/session';
import { itemFeed, type ItemEvt } from './items';

describe('item feed', () => {
  it('follows a real race', () => {
    const sim = createRace({ config: { seed: 7, skipCountdown: true } });
    sim.karts[0].kind = 'ai';
    const s = new Session(sim), f = itemFeed(s), evs: ItemEvt[] = [];
    f.on((e) => evs.push(e));
    let most = 0;
    for (let i = 0; i < 60 * 20; i++) { sim.step(6); most = Math.max(most, f.entities.length); void f.karts; }
    if (sim.services.items) {
      expect(evs.some((e) => e.type === 'pickup')).toBe(true);
      expect(evs.some((e) => e.type === 'used')).toBe(true);
      expect(most).toBeGreaterThan(0);
    }
  });
});
