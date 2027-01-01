import { describe, expect, it } from 'vitest';
import { Caster, fill, MIX, type Block, type Pose, type Spot } from './layout';

const poses: Pose[] = Array.from({ length: 60 }, (_, k) => {
  const g = Math.floor(k / 5), i = k % 5, sit = g < 9 ? 1 : 0;
  return { id: `g${g}-${i}`, who: `g${g}`, i, n: 5, u: i * 0.4, q: 0.4, sit, cls: g % 3, kind: 'grp', mo: 0, h: sit ? 1.3 : 1.75, hip: [0, 0.5, 0], neck: [0, 1, 0], piv: [[0, 0, 0], [0, 0, 0]], lods: [[0, 1], [0, 1], [0, 1]], old: 0 };
});
const spots: Spot[] = [];
for (let r = 0; r < 10; r++) for (let c = 0; c < 40; c++) spots.push({ x: c * 0.57, y: r * 0.45, z: r * 0.85, h: 0, seat: 0.42, sit: true });
const block: Block = { seed: 7, spots, covered: false, eye: [-30, -15] };

describe('grandstand fill', () => {
  const C = new Caster(poses);
  it('fills every seat, the same way each time', () => {
    const a = fill(block, C, MIX);
    expect(a.length).toBe(spots.length);
    expect(fill(block, C, MIX)).toEqual(a);
  });
  it('keeps each group in its photographed order from the near end', () => {
    for (const ex of [-30, 50]) {
      const a = fill({ ...block, eye: [ex, -15] }, C, MIX);
      let pairs = 0;
      for (let k = 1; k < a.length; k++) {
        const p = a[k - 1]!, q = a[k]!, P = poses[p.pose]!, Q = poses[q.pose]!;
        if (q.grp[1] === 0) continue;
        pairs++;
        expect(Q.who).toBe(P.who);
        expect(Q.i).toBe(P.i + 1);
        expect(Math.abs(q.x - ex)).toBeGreaterThan(Math.abs(p.x - ex));
      }
      expect(pairs).toBeGreaterThan(100);
    }
  });
  it('mixes seated and standing people and shades those behind others', () => {
    const a = fill(block, C, MIX);
    for (const p of a) expect(!!poses[p.pose]!.sit).toBe(p.sit);
    expect(a.some((p) => !p.sit) && a.some((p) => p.sit)).toBe(true);
    expect(a.some((p) => p.shade > 0)).toBe(true);
  });
});
