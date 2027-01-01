// Dusk office light: tenants switch on runs of bays along a floor, each run with its own colour and level.
import { hash } from './kit';
import type { Win } from './kit';
import { look } from './look';

export interface Tenancy { lit: number; kelvin: number; blind: number; seed: number; room: Win['room'] }

const KELVIN = [3400, 3900, 4300, 4800, 5400];

/**
 * Light of bay `i` of `n` on floor `fl`. `plan` overrides the lit runs of chosen floors:
 * [first bay, last bay, level].
 */
export function tenancy(salt: number, fl: number, i: number, n: number, share: number, plan?: Record<number, [number, number, number][]>): Tenancy {
  const len = 2 + Math.floor(hash(fl, salt, 1) * 2), off = Math.floor(hash(fl, salt, 2) * len);
  let run = Math.floor((i + off) / len), level = 0;
  const fixed = plan?.[fl];
  if (fixed) {
    fixed.forEach(([a, b, l], r) => { if (i >= a && i <= b) { level = l; run = 10 + r; } });
  } else {
    const floor = 0.45 + 1.1 * hash(fl, salt, 3);
    if (hash(run, fl, salt + 4) < share * floor) level = 0.45 + 0.7 * hash(run, fl, salt + 5);
    else if (hash(i, fl, salt + 6) < 0.06) { level = 0.45; run = 20 + i; }
  }
  const r = hash(run, fl, salt + 7), b = hash(i, fl, salt + 8);
  return {
    lit: +(level * look.win * (0.9 + 0.2 * hash(i, fl, salt + 9))).toFixed(2),
    kelvin: KELVIN[Math.floor(hash(fl, salt + (run % 2), 10) * KELVIN.length)],
    blind: b < 0.18 ? 0.25 + 0.3 * Math.floor(r * 3) / 2 : 0,
    seed: 1 + ((salt * 131 + fl * 17 + run * 5 + (n > 8 ? i >> 2 : 0)) % 9000),
    room: r < 0.5 ? 'office-open' : r < 0.85 ? 'office' : 'meeting',
  };
}
