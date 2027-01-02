import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureDef, Ui } from '../../ui/core/types';
import { coursePhotos, fetchPhoto, setCourses } from '../../ui/brand/courseArt';
import { frameOf, M, preload, url } from '../../ui/redesign/plates';
import { setPhone } from '../mode';
import { phoneArt, phoneThumb } from './art';
import baked from './baked.json';
import { ImageShelf, onMenuRelease, releaseMenus } from './release';
import { beforeRaceLoad, createPhoneFeature, dropScreen, phoneScreens, screensChanged } from './shell';

class FakeImage {
  onload: unknown = null; onerror: unknown = null; src = '';
  attrs = new Set(['src']);
  removeAttribute(k: string) { this.attrs.delete(k); this.src = ''; }
  setAttribute(k: string, v: string) { this.attrs.add(k); if (k === 'src') this.src = v; }
  getAttribute(k: string) { return k === 'src' ? this.src : null; }
  addEventListener() {}
  decode() { return this.src.includes('missing') ? Promise.reject(new Error('missing')) : Promise.resolve(); }
}
const img = () => new FakeImage() as unknown as HTMLImageElement & FakeImage;

beforeEach(() => { vi.stubGlobal('Image', FakeImage); });
afterEach(() => { vi.unstubAllGlobals(); setPhone(false); });

describe('phone menu art', () => {
  it('covers every plate and garage combination', () => {
    for (const p of Object.values(M.plates)) expect(baked.plates).toContain(p.file);
    for (const [r, ks] of Object.entries(M.combos)) for (const k of ks) expect(baked.combos).toContain(`${r}.${k}.webp`);
  });
  it('maps desktop art and leaves the rest alone', () => {
    expect(phoneArt('/__cursor/assets/ui/impact/title.webp')).toBe('/__cursor/assets/phone/menus/plate/title.webp');
    expect(phoneArt('http://x.test/__cursor/assets/vehicles/ui/racer/mika.webp?v=1')).toBe('/__cursor/assets/phone/menus/face/mika.webp');
    expect(phoneThumb('/__cursor/assets/ui/impact/mika.quayside.webp')).toBe('/__cursor/assets/phone/menus/thumb/mika.quayside.webp');
    for (const s of ['blob:abc', 'data:image/png;base64,AA', '/__cursor/assets/ui/impact/nope.webp']) expect(phoneArt(s)).toBe(s);
  });
  it('only swaps art on phones', () => {
    setPhone(false);
    expect(frameOf('title')!.src).toBe('/__cursor/assets/ui/impact/title.webp');
    setPhone(true);
    expect(frameOf('title')!.src).toBe('/__cursor/assets/phone/menus/plate/title.webp');
    expect(url('road2-night.mika.quayside.webp')).toBe('/__cursor/assets/ui/impact/road2-night.mika.quayside.webp');
    setCourses({ courses: { a: { hero: baked.courses[0], thumb: 't.webp' } } });
    const [c] = coursePhotos({ id: 'a', version: '1' } as any, true);
    expect(c.src).toBe(`/__cursor/assets/phone/menus/course/${baked.courses[0]}`);
    expect(c.low).toBe('/__cursor/assets/ui/courses/t.webp');
  });
});

describe('menu teardown', () => {
  it('holds a few images and remembers outcomes after clearing', async () => {
    const made: FakeImage[] = [];
    const s = new ImageShelf(async (u, i) => { made.push(i as any); return u !== 'bad'; }, 2);
    for (const u of ['a', 'b', 'c']) expect(await s.get(u).done).toBe(true);
    expect(await s.get('bad').done).toBe(false);
    expect(s.size).toBe(2);
    expect(made[0].attrs.has('src')).toBe(false);
    s.clear();
    expect(s.size).toBe(0);
    expect(made.every((i) => !i.attrs.has('src'))).toBe(true);
    expect(s.get('a').ok).toBe(true);
    expect(made.length).toBe(4);
  });
  it('answers a load that was under way when cleared', async () => {
    let i!: FakeImage;
    const s = new ImageShelf(async (_u, x) => { i = x as any; return true; });
    const e = s.get('a'); s.clear();
    expect(await e.done).toBe(true);
    expect(i.attrs.has('src')).toBe(false);
  });
  it('releases caches only when no menu covers a race', () => {
    const seen: string[] = [], off = onMenuRelease((w) => seen.push(w));
    screensChanged({ race: null } as Ui, 0);
    screensChanged({ race: {} } as Ui, 1);
    beforeRaceLoad();
    screensChanged({ race: {} } as Ui, 0);
    off(); releaseMenus();
    expect(seen).toEqual(['loading', 'closed']);
  });
  it('keeps working after a release', async () => {
    setPhone(true);
    expect(await preload('/a.webp')).toBe(true);
    expect(await preload('/missing.webp')).toBe(false);
    releaseMenus();
    expect(await fetchPhoto('/b.webp').done).toBe(true);
    expect(await preload('/a.webp')).toBe(true);
  });
  it('empties a closed screen', () => {
    const i = img(), c = { width: 64, height: 64 }, replaceChildren = vi.fn();
    dropScreen({ querySelectorAll: (q: string) => (q === 'img' ? [i] : [c]), replaceChildren } as any);
    expect(i.attrs.has('src')).toBe(false);
    expect(c.width + c.height).toBe(0);
    expect(replaceChildren).toHaveBeenCalled();
  });
  it('leaves the city map out', () => {
    expect([...phoneScreens(new Map([['home', 1], ['map', 2], ['pause', 3]])).keys()]).toEqual(['home', 'pause']);
    const made: string[] = [];
    const def = (id: string): FeatureDef => ({ id, create: () => { made.push(id); return {}; } });
    createPhoneFeature(def('map'), {} as Ui); createPhoneFeature(def('hud'), {} as Ui);
    expect(made).toEqual(['hud']);
  });
});
