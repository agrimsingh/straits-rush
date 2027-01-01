import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackOf } from '../../../sim/track';
import river from '../../../tracks/river-run/track';
import { buildTrackside } from '..';
import { Frame, Geo } from '../geo';
import { craft } from './boats';
import { steer, type Crossing } from './crossing';
import { waterDecals } from './foam';

const track = trackOf(river)!;

describe('water dressing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('adds foam to the decal shader', () => {
    expect(waterDecals('if (k == 0) {\n}\nalpha = a * wear * vMat.w;')).toContain('k >= 13');
  });

  it('heads along each pass and turns at the ends', () => {
    const x = { heading: 0, period: 8, phase: 0, turn: 0.1 } as Crossing;
    expect(steer(x, 0).yaw).toBeCloseTo(0);
    expect(steer(x, 4).yaw).toBeCloseTo(Math.PI);
    expect(steer(x, 2).k).toBe(0);
    expect(steer(x, 0).k).toBeCloseTo(1);
  });

  it.each(['river', 'bay', 'night'] as const)('builds a %s craft', (look) => {
    const g = new Geo();
    craft(g, Frame.at([0, 0, 0], 0), look, 3, 1);
    expect(g.pos.out().every(Number.isFinite)).toBe(true);
  });

  it('costs no more than the earlier dressing at medium and moves the wake with the boat', () => {
    const opts = { theme: 'river', quality: 'medium', scanned: true, drawCrowd: false, holdBake: true } as const;
    const kit = buildTrackside(track, opts);
    expect(kit.stats.placed.pontoons).toBeGreaterThan(0);
    const boat = kit.layers.feature!.find((o) => !o.name)!;
    const dec = (kit.layers.decal!.find((o) => o.name.startsWith('trackside-decal')) as THREE.Mesh).geometry;
    const A = dec.attributes.aMat!, P = dec.attributes.position!;
    let i = 0; while (A.getX(i) !== 15) i++;
    kit.update(0.1, undefined, 0, 0);
    const before = P.getX(i);
    kit.update(0.1, undefined, 1, 1);
    expect(P.getX(i)).not.toBe(before);
    expect(Math.hypot(P.getX(i) - boat.position.x, P.getZ(i) - boat.position.z)).toBeLessThan(20);
    vi.stubGlobal('location', { search: '?tsWater=0' });
    const old = buildTrackside(track, opts);
    expect(old.stats.placed.pontoons).toBeUndefined();
    expect(kit.stats.triangles).toBeLessThanOrEqual(old.stats.triangles);
    expect(kit.stats.meshes).toBeLessThanOrEqual(old.stats.meshes);
    kit.dispose(); old.dispose();
  });
});
