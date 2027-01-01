import { describe, expect, it } from 'vitest';
import type { FieldRoute } from './api';
import { CH, RouteField, TEXEL, TILE, TILE_M } from './bake';

const route = (circuit: boolean): FieldRoute => ({
  circuit, color: [1, 0.95, 0.9], fill: [], barriers: [], blocks: [],
  paths: [{ spacing: 2, closed: false, samples: Array.from({ length: 60 }, (_, i) => ({ x: 12, y: 0, z: 100 - i * 2, heading: 0, half: 6, left: 6, right: 6, wallL: true, wallR: true, s: i * 2, slope: 0 })) }],
  fixtures: [{ p: [5, 9, 12], to: [12, 0, 12], lux: 1, range: 30, cone: 1.1, color: [1, 1, 1] }],
});

function at(f: RouteField, x: number, z: number) {
  const ti = Math.floor(x / TILE_M), tj = Math.floor(z / TILE_M), t = f.tile(ti, tj)!;
  const o = (Math.floor((z - tj * TILE_M) / TEXEL) * TILE + Math.floor((x - ti * TILE_M) / TEXEL)) * CH;
  return [...t.slice(o, o + CH)];
}

describe('night field', () => {
  it('keeps a continuous band along the circuit, lit from the fixture side', () => {
    const f = new RouteField(route(true));
    f.setLights([], []);
    for (const z of [0, 30, 60, 90]) {
      const near = at(f, 8, z), far = at(f, 16, z);
      expect(far[1]! * far[5]!).toBeGreaterThan(0.6);
      expect(near[1]).toBeGreaterThan(far[1]!);
      expect(near[4]).toBeLessThan(-0.2);
    }
  });

  it('fingerprints only the tiles a new light reaches', () => {
    const f = new RouteField(route(false));
    f.setLights([], []);
    const a = f.signature(0, 0), b = f.signature(0, 3);
    f.setLights([], [{ p: [12, 8, 12], to: [12, 0, 12], lux: 1, range: 12, cone: 1, color: [1, 1, 1] }]);
    expect(f.signature(0, 0)).not.toBe(a);
    expect(f.signature(0, 3)).toBe(b);
    expect(f.touches(0, 0)).toBe(true);
    expect(f.touches(40, 40)).toBe(false);
  });

  it('names every texel whose ground height the bake reads', () => {
    const seen: string[] = [];
    const f = new RouteField({ ...route(false), groundAt: (x, z) => { seen.push(`${x},${z}`); return 0; } });
    f.setLights([], []);
    f.tile(1, 0);
    const named = [...f.groundTexels(1, 0)].map((o) => `${TILE_M + ((o % TILE) + 0.5) * TEXEL},${(((o / TILE) | 0) + 0.5) * TEXEL}`);
    expect(seen.length).toBeGreaterThan(0);
    expect(named).toEqual(seen);
  });

  it('pools street light under its fitting', () => {
    const f = new RouteField(route(false));
    f.setLights([], []);
    expect(at(f, 12, 12)[1]).toBeGreaterThan(at(f, 12, 80)[1]! * 2);
    expect(at(f, 12, 12)[4]).toBeLessThan(0);
  });
});
