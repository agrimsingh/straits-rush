import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { rampHeight, trackOf } from '../../../../sim/track';
import def from '../../../../tracks/skyline-glide/track';
import { buildTrackside } from '../../build';
import { attachStunts } from '../stunts';
import { Build, LOOKS as SETS } from '../stunts-c/kit';
import { promenade } from './beds';
import { LOOKS, RAMP, TRACK, lookOf, paving } from './flag';

const q = (s: string) => new URLSearchParams(s);
const t = trackOf(def)!, r = t.data.ramps.find((x) => x.id === RAMP)!;

describe('waterfront-landing', () => {
  it('reads its switch', () => {
    expect(lookOf(TRACK, q(''))).toBe(LOOKS[0]);
    expect(lookOf(TRACK, q('it.waterfront-landing=drop'))).toBe('drop');
    expect(lookOf(TRACK, q('it.waterfront-landing=dev'))).toBe('dev');
    expect(lookOf(TRACK, q('it.waterfront-landing=0'))).toBeNull();
    expect(lookOf(TRACK, q('it.stunts-c=fleet'))).toBeNull();
    expect(lookOf('river-run', q(''))).toBeNull();
  });

  it('paves the jump along its simulated surface', () => {
    const g = globalThis as unknown as Record<string, unknown>;
    g.location = { search: '?it.waterfront-landing=dev' }; g.window = g;
    try {
      const kit = buildTrackside(t, { quality: 'medium' });
      attachStunts(kit);
      const rise = kit.group.getObjectByName('waterfront-landing')!;
      // Without the promenade paving the timber jump stays.
      expect(rise.visible).toBe(false);
      paving.lend(new THREE.MeshBasicMaterial());
      expect(rise.visible).toBe(true);
      const pos = (rise.getObjectByName('waterfront-landing-pave') as THREE.Mesh).geometry.attributes.position!;
      expect(rise.getObjectByName('waterfront-landing-pave')!.userData.depthFirst).toBe(true);
      let top = 0;
      for (let i = 0; i < pos.count; i++) {
        const l = t.locateOn(0, pos.getX(i), pos.getY(i), pos.getZ(i), r.s), h = pos.getY(i) - l.y;
        expect(l.s).toBeGreaterThan(r.s - r.length - 0.1); expect(l.s).toBeLessThan(r.s + 0.1);
        expect(h).toBeLessThan(rampHeight(r, Math.min(1, Math.max(0, (l.s - (r.s - r.length)) / (r.length - 0.02))), l.offset - r.offset) + 0.12);
        top = Math.max(top, h);
      }
      expect(top).toBeGreaterThan(r.height);
      const live = g.__waterfrontLanding as { show(v: string | null): unknown };
      live.show('drop'); expect(rise.visible).toBe(false);
      live.show('stone'); expect(rise.visible).toBe(true);
      kit.dispose();
      expect(g.__waterfrontLanding).toBeUndefined();
    } finally { paving.lend(null); delete g.location; delete g.window; }
  });

  it('keeps the beds off the walk', () => {
    const K = new Build(t, SETS.stands, {}, false, false, () => 14, () => t.sampleAt(0, r.s).pos.y);
    expect(promenade(K, r, 'drop')).toBeUndefined();
    expect(promenade(K, r, 'steps')).toBeTypeOf('function');
    for (const p of K.pieces) for (let i = 0; i < p.g.b.n; i += 7) {
      const a = p.g.b.a, o = i * 20, l = t.locateOn(0, a[o]!, a[o + 1]!, a[o + 2]!, p.s);
      expect(Math.abs(l.offset)).toBeGreaterThan(l.halfWidth - 0.1);
    }
    expect(K.people.length).toBeGreaterThan(60);
  });
});
