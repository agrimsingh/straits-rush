import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FEEL_DEFAULTS, FEEL_KEY, FEEL_PARTS, feelAny, feelEnabled, feelForced, feelPreference, onFeelChange, setFeelMaster, setFeelPreference, useFeelStore } from './feel';

let m: Map<string, string>;
beforeEach(() => { m = new Map(); useFeelStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }); });
afterEach(() => useFeelStore(null));
const on = (q: string) => FEEL_PARTS.filter((p) => feelEnabled(p, new URLSearchParams(q)));

describe('feel switch', () => {
  it('follows the defaults', () => expect(on('')).toEqual(FEEL_PARTS.filter((p) => FEEL_DEFAULTS[p])));
  it('reads the URL', () => {
    expect(on('feel=1')).toEqual([...FEEL_PARTS]);
    expect(on('feel=0')).toEqual([]);
    expect(on('feel=hud, shots')).toEqual(['hud', 'shots']);
    expect(feelEnabled('fx', '?a=1&feel=fx')).toBe(true);
  });
  it('persists preferences below the URL', () => {
    setFeelPreference(true);
    expect(JSON.parse(m.get(FEEL_KEY)!)).toEqual({ cam: true, fx: true, hud: true, shots: true });
    expect(on('')).toEqual([...FEEL_PARTS]);
    expect(on('feel=0')).toEqual([]);
    expect(on('feel=cam')).toEqual(['cam']);
    setFeelPreference(false, 'fx');
    expect(feelPreference('fx')).toBe(false);
    expect(feelEnabled('fx', '')).toBe(false);
    setFeelPreference(null);
    expect(m.has(FEEL_KEY)).toBe(false);
    expect(feelPreference('cam')).toBeNull();
  });
  it('follows the master setting below per-part choices and the URL', () => {
    m.set('straits-rush.settings', JSON.stringify({ streetFeel: false }));
    expect(on('')).toEqual([]);
    expect(on('feel=1')).toEqual([...FEEL_PARTS]);
    setFeelMaster(true);
    expect(on('')).toEqual([...FEEL_PARTS]);
    setFeelMaster(false);
    setFeelPreference(true, 'hud');
    expect(on('')).toEqual(['hud']);
  });
  it('ignores junk and notifies listeners', () => {
    m.set(FEEL_KEY, '{oops');
    expect(feelPreference('hud')).toBeNull();
    expect([feelForced('feel=nope'), feelForced('feel=0')]).toEqual([false, true]);
    expect(feelAny('feel=shots')).toBe(true);
    let n = 0; const off = onFeelChange(() => n++);
    setFeelPreference(true, 'hud'); off(); setFeelPreference(false, 'hud');
    expect(n).toBe(1);
  });
});
