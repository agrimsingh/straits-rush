import { afterEach, describe, expect, it } from 'vitest';
import { ROOM_SETS } from '../core/scans';
import { Sink } from '../core/sink';
import type { Frame } from '../core/sink';
import { isRoomId, pickRoom, ROOMS, roomInfo, roomSetOf, TRADES } from './catalog';
import { ROOMS_PARS } from './glsl';
import { pinAll, pinnedBay, storefrontRoom, tenantTrade } from './kits';
import { fitRoom, packPin, setRoomsLive } from './pin';

const F: Frame = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 12 };
afterEach(() => setRoomsLive(false));

describe('rooms', () => {
  it('keeps a consistent catalogue', () => {
    expect(new Set(ROOMS.map((r) => r.id)).size).toBe(ROOMS.length);
    expect(ROOMS.length).toBeLessThan(256);
    for (const [t, list] of Object.entries(TRADES)) {
      expect(list.length, t).toBeGreaterThan(0);
      for (const id of list) expect(isRoomId(id), id).toBe(true);
    }
    for (const r of ROOMS) expect(ROOM_SETS).toContain(roomSetOf(r.id));
    expect(ROOMS_PARS).toContain(`B_PIN[${ROOMS.length}]`);
  });

  it('counts its loops upward', () => {
    expect(ROOMS_PARS).not.toMatch(/for\s*\([^)]*;\s*(\w+--|--\w+|\w+\s*-=)/);
  });

  it('picks stable rooms', () => {
    const a = pickRoom('restaurant', '257 South Bridge Road');
    expect(pickRoom('restaurant', '257 South Bridge Road')).toBe(a);
    expect(pickRoom('restaurant', '257 South Bridge Road', { avoid: a })).not.toBe(a);
    expect(pickRoom('restaurant', '257 South Bridge Road', { variant: 1 })).not.toBe(a);
    expect(TRADES.cafe).toContain(pickRoom('unheard-of', 1, { fallback: 'cafe' }));
    expect(pickRoom('korean-grill', 1)).toBe('korean-grill');
    expect(tenantTrade('restaurant', 'Seoul Garden')).toBe('korean');
    expect(tenantTrade('spa', 'Happy Foot Reflexology')).toBe('massage');
  });

  it('encodes pins per pane', () => {
    // without the library the bytes stay free for a kit's stand-in rooms
    expect(packPin({ pin: 'florist' }, 3)).toEqual([0, 0]);
    setRoomsLive(true);
    expect(packPin({}, 3)).toEqual([0, 0]);
    expect(packPin({ pin: 'florist', flip: true, open: true }, 3)).toEqual([roomInfo('florist').code, 1 | 2 | (4 << 2)]);
    expect(packPin({ pin: 'florist', flip: false, closed: true, warm: 1 }, 3)[1]).toBe(7 << 5);
    expect(packPin({ pin: 'florist', flip: false, gain: 9 }, 3)[1]).toBe(7 << 2);
    const g = new Sink();
    g.pane(F, 0, 0, 0, 4, 3, 0, { pin: 'bakery', seed: 5 });
    g.pane(F, 0, 4, 0, 8, 3, 0, { seed: 5 });
    const t = g.build().tint;
    expect(t[1]).toBe(roomInfo('bakery').code);
    expect([t[17], t[18]]).toEqual([0, 0]);
  });

  it('fits rooms around openings', () => {
    for (const [w, h] of [[3, 3.4], [7.3, 3], [16, 4.3]]) {
      const [a, b, c, d] = fitRoom('trattoria', 1, 0, 1 + w, h);
      expect(a).toBeLessThanOrEqual(1); expect(c).toBeGreaterThanOrEqual(1 + w); expect(b).toBe(0); expect(d).toBeGreaterThanOrEqual(h);
    }
  });

  it('leaves kits alone while the library is off', () => {
    const L = { type: 'glazing', cat: 'florist' };
    expect(storefrontRoom(L, 'shop', 1, 5)).toBeUndefined();
    setRoomsLive(true);
    expect(storefrontRoom(L, 'shop', 1, 5)).toBe('florist');
    expect(storefrontRoom({ type: 'condo', cat: '' }, 'warm', 1, 8)).toBe('condo-lobby');
    expect(storefrontRoom({ type: 'office', cat: '', hotel: true }, 'warm', 1, 10)).toBe('hotel-lobby-grand');
    const g = new Sink();
    pinAll(g, { pin: 'condo-lobby' }, () => g.pane(F, 0, 0, 0, 4, 3));
    g.pane(F, 0, 4, 0, 8, 3);
    pinnedBay(g, F, 0, 'bar', 0, 0, 5, 3, 0.5, 1);
    const d = g.build();
    expect([d.tint[1], d.tint[17], d.tint[d.tint.length - 3]]).toEqual([roomInfo('condo-lobby').code, 0, roomInfo('bar').code]);
  });
});
