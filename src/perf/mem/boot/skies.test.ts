import { Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { blendAt } from '../../../render/sky/hdri/model';
import { SkyShelf, skiesFor } from './skies';

function make(missing?: string) {
  const jobs: Promise<unknown>[] = [], closed: string[] = [];
  let arrived = 0;
  const shelf = new SkyShelf<string, string>(['a', 'b', 'c'], {
    load: async (id) => (id === missing ? null : id),
    decode: async (id) => new Texture({ close: () => closed.push(id) } as unknown as HTMLImageElement),
    track: (p) => { jobs.push(p); },
    arrived: () => { arrived++; },
  });
  return { shelf, closed, settle: () => Promise.all(jobs), arrived: () => arrived };
}

describe('SkyShelf', () => {
  it('decodes only the wanted skies and frees the old ones', async () => {
    const s = make();
    expect(s.shelf.need(['a'])).toBe(false);
    expect(await s.shelf.open()).toBe(true);
    expect(s.shelf.need(['a'])).toBe(false);
    await s.settle();
    expect(s.arrived()).toBe(1);
    expect(s.shelf.need(['a'])).toBe(true);
    expect(s.shelf.need(['b', 'c'])).toBe(false);
    await s.settle();
    s.shelf.trim();
    expect(s.shelf.resident.sort()).toEqual(['b', 'c']);
    expect(s.closed).toEqual(['a']);
    s.shelf.dispose();
    expect(s.closed.sort()).toEqual(['a', 'b', 'c']);
  });

  it('drops a decode that is no longer wanted', async () => {
    const s = make();
    await s.shelf.open();
    s.shelf.need(['a']);
    s.shelf.need(['b']);
    await s.settle();
    expect(s.shelf.resident).toEqual(['b']);
    expect(s.closed).toEqual(['a']);
  });

  it('stays unavailable when a file is missing', async () => {
    const s = make('c');
    expect(await s.shelf.open()).toBe(false);
    expect(s.shelf.available).toBe(false);
  });

  it('covers every texture the dome pass samples', () => {
    for (let e = -60; e <= 90; e += 0.25) {
      const { a, b, t } = blendAt(e);
      const ids = skiesFor(a.id, b.id, t);
      expect(ids[0]).toBe(t >= 1 ? b.id : a.id);
      if (t > 0 && t < 1) expect(ids).toContain(b.id);
    }
  });
});
