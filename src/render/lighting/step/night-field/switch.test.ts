import { afterEach, describe, expect, it } from 'vitest';
import { FIELD_OFF_TRACKS, fieldInput, fieldOnTrack } from './api';
import { kitRoute } from './kit';

const url = (s: string) => new URLSearchParams(s);
const kit = (id: string) => ({
  track: { id }, theme: { id: 'night-circuit', light: 0xffffff }, fixtures: [], lamps: [], chunks: new Map(), lods: new Map(),
  edgeCover: { barriers: [], taken: [] }, opts: {},
  paths: [{ p: { spacing: 2, closed: false, samples: [{ pos: { x: 0, y: 0, z: 0 }, heading: 0, halfWidth: 6, shoulderL: 1, shoulderR: 1, wallL: false, wallR: false, s: 0, crossSlope: 0, solid: true, kind: 'road' }] } }],
});

describe('night field per track', () => {
  afterEach(() => { fieldInput.live = false; fieldInput.route = null; });

  it('is off on listed tracks unless forced on', () => {
    expect(fieldOnTrack('a', null, ['a'])).toBe(false);
    expect(fieldOnTrack('b', null, ['a'])).toBe(true);
    expect(fieldOnTrack('a', url('nightfield=1'), ['a'])).toBe(true);
    expect(fieldOnTrack('b', url('nightfield=0'), ['a'])).toBe(false);
    expect(fieldOnTrack('b', url('step=0'), ['a'])).toBe(false);
  });

  it('follows track changes within one session', () => {
    const off = FIELD_OFF_TRACKS[0];
    if (!off) return;
    fieldInput.live = true;
    const first = kitRoute(kit('listed-nowhere'));
    expect(fieldInput.route).not.toBeNull();
    const second = kitRoute(kit(off));
    expect(fieldInput.route).toBeNull();
    first(); second();
    const third = kitRoute(kit('listed-nowhere'));
    expect(fieldInput.route).not.toBeNull();
    third();
    expect(fieldInput.route).toBeNull();
  });
});
