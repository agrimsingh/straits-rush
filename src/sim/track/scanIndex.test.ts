import { describe, expect, it } from 'vitest';
import minimal from './fixtures/minimal.json';
import { provingSpec } from './fixtures/proving';
import { compileTrack, makeLoc, type Track, type XZ } from './index';

function compare(t: Track, n: number) {
  let seed = 11;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const a = makeLoc(), b = makeLoc();
  let bad = 0;
  for (const st of t.strips) for (let k = 0; k < n; k++) {
    const i = Math.floor(r() * st.n), R = [8, 40, 300][k % 3]!;
    const x = st.x[i]! + (r() - 0.5) * 2 * R, z = st.z[i]! + (r() - 0.5) * 2 * R, y = k % 2 ? 5 : st.y[i]! + (r() - 0.5) * 30;
    t.locateOn(st.index, x, y, z, undefined, a); t.locateOnFast(st.index, x, y, z, b);
    if (JSON.stringify(a) !== JSON.stringify(b)) bad++;
  }
  return bad;
}

describe('locateOnFast', () => {
  it('matches the whole-path scan', () => {
    expect(compare(compileTrack(provingSpec), 1500)).toBe(0);
    expect(compare(compileTrack(JSON.parse(JSON.stringify(minimal))), 1500)).toBe(0);
  });
  it('matches on tight bends and open paths', () => {
    const pts: XZ[] = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 120 : 220; return [r * Math.cos(a), r * Math.sin(a)]; });
    expect(compare(compileTrack({ id: 'star', name: 'star', closed: true, main: pts }), 2000)).toBe(0);
    expect(compare(compileTrack({ id: 'open', name: 'open', closed: false, main: pts.slice(0, 16) }), 2000)).toBe(0);
  });
});
