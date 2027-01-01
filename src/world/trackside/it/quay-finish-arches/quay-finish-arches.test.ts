import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import { Soup, v } from '../../../../tracks/skyline-glide/mesh';
import def from '../../../../tracks/skyline-glide/track';
import { BUILDS, modeOf } from './flag';
import { mountArches } from './live';
import { markerPosts } from './posts';

const t = trackOf(def)!;

describe('quay-finish-arches', () => {
  it('is on by default and off with 0', () => {
    expect(modeOf(null)).toBe(BUILDS[0]);
    expect(modeOf('0')).toBeNull();
    expect(modeOf('dev')).toBe('dev');
  });

  it('keeps the marker posts off the road', () => {
    const p = markerPosts(t, true).pos;
    expect(p.length).toBeGreaterThan(0);
    let inside = 0;
    for (let i = 0; i < p.length; i += 9) {
      const l = t.locateOn(0, p[i]!, p[i + 1]!, p[i + 2]!, t.data.finishS - 40);
      if (Math.abs(l.offset) < l.halfWidth + 0.5) inside++;
    }
    expect(inside).toBe(0);
  });

  it('shows one build at a time and lights only the earlier arches', () => {
    const root = new THREE.Group(), m = new THREE.MeshBasicMaterial(), S = new Soup();
    S.box(v(0, 0, 0), 1, 1, 1, 0, 0xffffff);
    let lit = 0;
    const off = mountArches('dev', t, root, { surf: m, glow: m, shadows: false, rich: false }, { body: S, glow: S, light: () => { lit++; return () => { lit--; }; } });
    const sw = (globalThis as any).__quayArches, shown = () => root.children.filter((c) => c.visible).map((c) => c.name);
    expect(shown()).toEqual([`quay-finish-arches-${BUILDS[0]}`]);
    expect(lit).toBe(0);
    sw.set(false); sw.set(false);
    expect(shown()).toEqual(['quay-finish-arches-0']);
    expect(lit).toBe(1);
    sw.set(true);
    expect(lit).toBe(0);
    sw.set(false); off();
    expect(lit).toBe(0);
  });
});
