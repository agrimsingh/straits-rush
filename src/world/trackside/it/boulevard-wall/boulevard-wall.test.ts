import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/skyline-glide/track';
import { Route } from '../../../lookdev/stretch/dress/site';
import { buildTrackside } from '../../build';
import { attachModules } from '../stunts2';
import { FOOT, LOOKS, TRACK, WALL, link, lookOf } from './flag';
import { hedges, hostWall } from './host';

const q = (s: string) => new URLSearchParams(s);

describe('boulevard-wall', () => {
  it('reads its switch', () => {
    expect(lookOf(TRACK, q(''))).toBe(LOOKS[0]);
    expect(lookOf(TRACK, q('it.boulevard-wall=clear'))).toBe('clear');
    expect(lookOf(TRACK, q('it.boulevard-wall=dev'))).toBe('dev');
    expect(lookOf(TRACK, q('it.boulevard-wall=0'))).toBeNull();
    expect(lookOf(TRACK, q('it.stunts2=civic'))).toBeNull();
    expect(lookOf(TRACK, q('it.boulevard-wall-cues=0'))).toBe('glass');
    expect(lookOf(TRACK, q('it.boulevard-wall-cues=dev'))).toBe('dev');
    expect(lookOf(TRACK, q('it.boulevard-wall=0&it.boulevard-wall-cues=dev'))).toBeNull();
    expect(lookOf('marina-night', q(''))).toBeNull();
  });

  const t = trackOf(def)!, w = t.data.wallRides.find((x) => x.id === WALL)!, R = new Route(t, 3890, 4150);

  it('keeps the hedge behind the riding face', () => {
    const beds = hedges(R, w.s0, w.s1);
    expect(beds.length).toBeGreaterThan(0);
    for (const b of beds) for (const p of b.inner) expect(R.loc(p[0], p[2], b.at).outside).toBeGreaterThan(0.4);
  });

  it('replaces the earlier wall and switches back', () => {
    const g = globalThis as unknown as Record<string, unknown>;
    g.location = { search: '?it.boulevard-wall-cues=dev' }; g.window = g;
    try {
      const kit = buildTrackside(t, { quality: 'medium' });
      attachModules(kit);
      expect(link.mode).toBe('dev');
      const seen: (string | null)[] = [];
      link.host({ shadows: true, show: (l) => seen.push(l) });
      const live = g.__boulevardWall as { show(v: string | null): { tris: number } };
      for (const look of LOOKS) {
        expect(live.show(look).tris).toBeGreaterThan(500);
        const set = kit.group.getObjectByName(`boulevard-wall-${look}`)!;
        expect(set.visible).toBe(true);
        const glass = (set.getObjectByName('boulevard-wall-fence') as unknown as { geometry: { attributes: { position: { array: ArrayLike<number> } } } }).geometry.attributes.position.array;
        // The glazing spans the whole riding face above the foot.
        let top = 0, lo = Infinity, hi = -Infinity;
        for (let i = 0; i < glass.length; i += 3) {
          const l = t.locateOn(0, glass[i]!, glass[i + 1]!, glass[i + 2]!, 3940);
          expect(glass[i + 1]! - l.y).toBeGreaterThan(FOOT - 0.05);
          top = Math.max(top, glass[i + 1]! - l.y); lo = Math.min(lo, l.s); hi = Math.max(hi, l.s);
        }
        expect(top).toBeCloseTo(w.height, 1);
        expect(lo).toBeLessThan(w.s0 + 0.5); expect(hi).toBeGreaterThan(w.s1 - 0.5);
      }
      const cues = g.__boulevardCues as { set(on: boolean): { look: string } };
      expect(cues.set(false).look).toBe('glass');
      expect(cues.set(true).look).toBe('low');
      live.show(null);
      expect(seen[seen.length - 1]).toBeNull();
      expect(kit.group.getObjectByName('boulevard-wall-clear')!.visible).toBe(false);
      kit.dispose();
      expect(hostWall(R, w)).toBeNull();
      expect(g.__boulevardCues).toBeUndefined();
    } finally { delete g.location; delete g.window; }
  });
});
