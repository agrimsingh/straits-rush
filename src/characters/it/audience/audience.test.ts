import { describe, expect, it } from 'vitest';
import type { City } from '../../../world/crowds/sim/city';
import { bounds } from '../../../world/crowds/sim/geom';
import { ORIGIN, TERR, terrRing } from '../../../world/landmarks/marina-bay-sands/podium-plan';
import { fillTerrace, seatGround, seatRow, type Spot } from './audience';
import { audienceLevel, DEFAULT_LEVEL } from './config';
import { inAisle, terracesOf } from './site';

function terrace(k: number) {
  const ring = terrRing(k, k + 1).map(([x, z]) => [x + ORIGIN[0], z + ORIGIN[2]] as [number, number]);
  const deck = { ring, box: bounds(ring), y: () => 5, landmark: 'marina-bay-sands', step: { k, line: [ring[0]!], front: [ring[0]!], depth: TERR.dr } };
  return terracesOf({ src: { decks: [deck] } } as unknown as City)[0]!;
}

describe('audience', () => {
  it('reads its switch', () => {
    expect(audienceLevel(new URLSearchParams(''))).toBe(DEFAULT_LEVEL);
    expect(audienceLevel(new URLSearchParams('audience=0'))).toBe(0);
  });

  it('fills a terrace without crowding anyone or blocking the aisles', () => {
    const T = terrace(3), all: Spot[] = [];
    expect(T.arc).toBeDefined();
    const open = (x: number, z: number) => all.every((s) => Math.hypot(s.x - x, s.z - z) >= 0.74);
    fillTerrace(T, 0.85, 1, open, (_, S) => all.push(...S));
    expect(all.length).toBeGreaterThan(20);
    for (const s of all) {
      expect(inAisle(T, s.x, s.z)).toBe(false);
      const d = Math.hypot(s.x - T.arc!.cx, s.z - T.arc!.cz) - T.arc!.r;
      expect(d).toBeGreaterThan(0.7); expect(d).toBeLessThan(TERR.dr - 0.3);
    }
  });

  it('keeps everyone in a party apart', () => {
    const T = terrace(2);
    for (const n of [2, 3, 4, 5]) for (let key = 1; key < 20; key++) for (const S of [seatGround(0, 0, 0, 0.7, n, key, () => true), seatRow(T, T.len * 0.3, 1.5, n, key, 1, () => true)]) {
      if (!S) continue;
      expect(S.length).toBe(n);
      S.forEach((a, i) => S.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6)));
    }
    expect(seatGround(0, 0, 0, 0, 3, 1, () => false)).toBeNull();
  });
});
