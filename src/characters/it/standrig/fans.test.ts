import { describe, expect, it } from 'vitest';
import { Caster, fill, MIX as CROWD, type Pose, type Spot } from '../stands/layout';
import { dress, MIX } from './fans';
import { kitMap } from './kit';

const poses: Pose[] = Array.from({ length: 60 }, (_, k) => {
  const g = Math.floor(k / 5), i = k % 5, sit = g < 9 ? 1 : 0, who = g === 0 ? 'obl10' : `g${g}`;
  return { id: `${who}-${i}`, who, i, n: 5, u: i * 0.4, q: 0.4, sit, cls: (g + i) % 3, kind: 'grp', mo: 0, h: sit ? 1.3 : 1.75, hip: [0, 0.5, 0], neck: [0, 1, 0], piv: [[0, 0, 0], [0, 0, 0]], lods: [[0, 1], [0, 1], [0, 1]], old: 0 };
});
const spots: Spot[] = [];
for (let r = 0; r < 12; r++) for (let c = 0; c < 70; c++) spots.push({ x: c * 0.55, y: r * 0.45, z: r * 0.85, h: 0, seat: 0.42, sit: true });
const crowd = () => fill({ seed: 7, spots, covered: false, eye: [-30, -15] }, new Caster(poses), CROWD);
const all = () => true;

describe('grandstand supporters', () => {
  it('keeps everyone in place with the body they were given', () => {
    const a = crowd(), b = crowd();
    dress('stand', b, poses, MIX, all);
    const fixed = (l: typeof a) => l.map((p) => [p.x, p.y, p.z, p.pose, p.sit, ...p.grp]);
    expect(fixed(b)).toEqual(fixed(a));
    for (const p of b) expect(p.tag).toBeLessThan(16384);
  });
  it('dresses part of the crowd and hands out a few flags, the same way each time', () => {
    const a = crowd(), held = dress('stand', a, poses, MIX, all);
    const fans = a.filter((p) => p.tag! & 7).length / a.length, flags = held.length / a.length;
    expect(fans).toBeGreaterThan(0.1); expect(fans).toBeLessThan(0.4);
    expect(flags).toBeGreaterThan(0.015); expect(flags).toBeLessThanOrEqual(MIX.flags + 0.01);
    expect(dress('stand', crowd(), poses, MIX, all)).toEqual(held);
  });
  it('breaks up long runs of one colour, even in a full block', () => {
    const a = crowd();
    dress('stand', a, poses, { ...MIX, loyal: 1 }, all);
    let run = 0, most = 0;
    a.forEach((p, i) => {
      const t = p.tag! & 7, q = a[i - 1];
      run = !t ? 0 : q && t === (q.tag! & 7) && Math.hypot(p.x - q.x, p.z - q.z) <= 1.5 ? run + 1 : 1;
      most = Math.max(most, run);
    });
    expect(most).toBeGreaterThan(1); expect(most).toBeLessThanOrEqual(4);
  });
  it('leaves shirts that take no colour alone', () => {
    const a = crowd(), b = crowd();
    dress('stand', b, poses, MIX, () => false);
    expect(b.map((p) => p.dye)).toEqual(a.map((p) => p.dye));
  });
  it('finds the shirt on a body and leaves the head and legs alone', () => {
    const W = 60, H = 140, col = new Uint8Array(W * H * 4), cloth = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const m = (H - y) / 100, o = (y * W + x) * 4;
      col.set(m > 0.5 && m < 1 ? [60, 90, 160, 255] : m >= 1 ? [200, 150, 120, 255] : [40, 40, 45, 255], o);
      cloth[o + 2] = 255;
    }
    const { map, cover } = kitMap(col, cloth, W, [poses[0]!], [{ x0: 0, y0: 0, x1: W, y1: H, k: 100, ox: 30, oy: H }]);
    const at = (m: number) => map[(H - Math.round(m * 100)) * W * 4 + 30 * 4]!;
    expect(at(0.75)).toBeGreaterThan(200); expect(at(1.2)).toBe(0); expect(at(0.25)).toBe(0);
    expect(cover[0]).toBeGreaterThan(0.8);
  });
});
