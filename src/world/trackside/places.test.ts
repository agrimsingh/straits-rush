import { describe, expect, it } from 'vitest';
import { compileTrack } from '../../sim/track';
import { buildTrackside } from './build';
import { chaseRoad } from './chase';
import type { Ctx } from './ctx';
import { placeMeta } from './places';
import { SCAN_ROAD, SCAN_ROAD_HEAD } from './scan';
import { parseStyle } from './themes';
import type { TracksideOptions } from './types';

const host = { loadJson: async () => null, loadTexture: async () => null };
const circuit = compileTrack({ id: 'c', name: 'c', closed: false, start: 60, defaults: { width: 18, walls: true }, main: [[0, 0], [0, -900]] });
const smith = compileTrack({ id: 's', name: 's', closed: false, defaults: { width: 12 }, main: [[-1040, 43.5], [-900, 123.8]] });

describe('places and circuit kit', () => {
  it('gives Smith Street its photographed surface unless turned off', () => {
    const at = (o: TracksideOptions) => {
      let s = '';
      buildTrackside(smith, { theme: 'heritage', drawCrowd: false, site: {}, dress: (c: Ctx) => { s = c.style(c.paths[0]!, 60).surface; }, ...o }).dispose();
      return s;
    };
    expect(at({})).toBe('alley');
    expect(at({ dressing: { auto: { places: false } } })).not.toBe('alley');
  });
  it('swaps legacy garden timber for railings', () => {
    expect(parseStyle('railing').barrier).toBe('railing');
    expect(parseStyle('lightgain:0.5').lightGain).toBe(0.5);
    const meta = { styles: { path: { barrier: 'timber' as const } } };
    expect(placeMeta('supertree-loop', meta).styles!.path!.barrier).toBe('railing');
    expect(placeMeta('other', meta)).toBe(meta);
  });
  it('adds circuit hardware on high only', () => {
    const placed = (o: TracksideOptions) => {
      const kit = buildTrackside(circuit, { theme: 'skyline', drawCrowd: false, scanned: true, host, ...o });
      kit.dispose();
      return Object.keys(kit.stats.placed).filter((k) => k.startsWith('kit:'));
    };
    expect(placed({ quality: 'high' }).length).toBeGreaterThan(0);
    expect(placed({ quality: 'medium' })).toEqual([]);
    expect(placed({ quality: 'high', dressing: { auto: { circuitKit: false } } })).toEqual([]);
  });
  it('keeps the concrete section and the anchors other road shaders patch', () => {
    for (const src of [SCAN_ROAD, chaseRoad(SCAN_ROAD)]) {
      expect(src).toContain('} else if (fam == 7) {\n  // Matte');
      expect(src).toContain('#ifdef TS_LOCAL\n// Streets between towers keep their bounce light by day.');
    }
    expect(SCAN_ROAD_HEAD).toContain('// One or two paving seams');
  });
});
