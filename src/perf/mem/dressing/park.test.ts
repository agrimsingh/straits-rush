import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { Buf, G, STRIDE, mergeBufs } from '../../../world/lookdev/stretch/dress/geo';
import { Geo, mat } from '../../../world/trackside/geo';
import { Mesh } from '../../../world/trackside/it/circuit-c/mesh';
import { setMemSave } from '../flags';
import { contextLoss } from '../../../core/contextLoss';
import { dropBakeMaps, emptyGeo, flushParked } from './park';
import { dressingStats } from './stats';

const lazy = (o: object, k: string) => !!Object.getOwnPropertyDescriptor(o, k)?.get;

afterEach(() => { flushParked(); setMemSave(false); contextLoss.canRelease = false; });

describe('parked builders', () => {
  it('leaves builders alone when off', () => {
    setMemSave(false);
    const g = new G(); g.box(0, 0, 0, 1, 1, 1); g.b.geometry(); flushParked();
    expect(lazy(g.b, 'a')).toBe(false);
  });

  it('reads through the attribute and leaves released copies alone', () => {
    setMemSave(true);
    const g = new G(); g.box(0, 0, 0, 1, 1, 1);
    const buf = (g.b.geometry().attributes.position as unknown as { data: { array: Float32Array } }).data, was = buf.array;
    let reads = 0;
    Object.defineProperty(buf, 'array', { configurable: true, get() { reads++; return was; } });
    flushParked();
    expect(lazy(g.b, 'a')).toBe(true);
    expect(reads).toBe(0);
    expect(g.b.a[0]).toBe(was[0]);
    expect(reads).toBe(1);
  });

  it('does not keep the geometry array alive', async () => {
    setMemSave(true);
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const release = (geo: { attributes: Record<string, unknown> }) => {
      const buf = (geo.attributes.position as { data: { array: unknown } }).data, ref = new WeakRef(buf.array as object);
      Object.defineProperty(buf, 'array', { configurable: true, get: () => new Float32Array(0) });
      return ref;
    };
    const g = new G(); g.box(0, 0, 0, 1, 1, 1);
    const m = new Mesh(); for (let i = 0; i < 50; i++) m.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]);
    const refs = (() => { const geos = [m.geometry(), g.b.geometry()]; flushParked(); return geos.map(release); })();
    await new Promise((r) => setTimeout(r, 0));
    gc(); gc();
    expect(refs.map((r) => !!r.deref())).toEqual([false, false]);
    expect(lazy(g.b, 'a') && lazy(m, 'a')).toBe(true);
  });

  it('keeps storage that changed after the copy', () => {
    setMemSave(true);
    const g = new G(); g.box(0, 0, 0, 1, 1, 1); g.b.geometry();
    expect(lazy(g.b, 'a')).toBe(false);
    g.b.a[0] = 99; flushParked();
    expect(lazy(g.b, 'a')).toBe(false);
    expect(g.b.a[0]).toBe(99);
  });

  it('drops dressing storage and restores a private copy on demand', () => {
    setMemSave(true);
    const g = new G(); g.box(1, 2, 3, 1, 1, 1);
    const was = g.b.a.slice(0, g.b.n * STRIDE), idx = g.b.idx.slice(0, g.b.ni), cap = g.b.a.length;
    const geo = g.b.geometry(); flushParked();
    expect(lazy(g.b, 'a') && lazy(g.b, 'idx')).toBe(true);
    expect(g.b.tris).toBe(idx.length / 3);
    expect(lazy(g.b, 'a')).toBe(true);
    const merged = mergeBufs([g.b]);
    expect(Array.from(merged.a)).toEqual(Array.from(was));
    expect(Array.from(merged.idx)).toEqual(Array.from(idx));
    expect(g.b.a.length).toBe(cap);
    expect(g.b.a).not.toBe(geo.attributes.position!.array);
    g.box(0, 0, 0, 1, 1, 1);
    g.b.geometry(); flushParked();
    expect(lazy(g.b, 'a')).toBe(false);
    const empty = new Buf(); empty.geometry(); flushParked();
    expect(empty.a.length).toBeGreaterThan(0);
  });

  it('restores trackside and circuit builders', () => {
    setMemSave(true);
    const g = new Geo();
    g.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], mat(0xffffff));
    g.build(); flushParked();
    expect(lazy(g.pos, 'a') && lazy(g, 'idx')).toBe(true);
    expect(g.triangles).toBe(2);
    expect(lazy(g, 'idx')).toBe(true);
    expect(g.idx).toEqual([0, 1, 2, 0, 2, 3]);
    expect(g.pos.a[3]).toBe(1);
    g.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], mat(0xffffff));
    expect(g.build().attributes.position!.count).toBe(8);

    const e = emptyGeo(new Geo());
    expect(e.pos.a.length).toBe(0);
    e.tri3([0, 0, 0], [1, 0, 0], [0, 1, 0], mat(0xffffff));
    expect(e.pos.a[3]).toBe(1);

    const m = new Mesh();
    m.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]);
    const geo2 = m.geometry(); flushParked();
    expect(lazy(m, 'a') && lazy(m, 'idx')).toBe(true);
    expect(m.a[16]).toBe(1);
    expect(m.a).not.toBe(geo2.attributes.position!.array);
    expect(m.idx.length).toBe(6);
    m.v([0, 0, 0], [0, 1, 0], 0, 0);
    expect(m.n).toBe(5);
  });

  it('drops bake maps', () => {
    contextLoss.canRelease = true;
    setMemSave(true, ['dressing']);
    const b = { light: new Float32Array(8), aux: new Float32Array(8), rubber: new Uint8Array(4) };
    dropBakeMaps(b);
    expect(b.light.length).toBe(8);
    setMemSave(true);
    dropBakeMaps(b);
    expect(b.light.length + b.aux.length + b.rubber.length).toBe(0);
    expect(dressingStats.freed['trackside bake']).toBe(68);
  });
});
