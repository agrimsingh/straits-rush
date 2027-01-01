import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { StreamBudget } from '../../engine/stream/budget';
import { defineMeta, ringRect } from './meta';
import { extendUber } from './material';
import { levelBytes, Residency } from './residency';
import { buildLod, LandmarkInstance, type LandmarkDef } from './runtime';

const meta = defineMeta({ id: 'res-test', name: 'T', district: 'cbd', tier: 'standard', origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], sources: [{ title: 'none' }], exclusion: [{ ring: ringRect(0, 0, 10, 10) }], colliders: [] });
const def: LandmarkDef = { ...meta, build: (b) => { b.block({ color: 0x888888 }, 0, 0, 0, 4, 4, 4); } };

async function make(r: (all: () => LandmarkInstance[]) => Residency) {
  const i = new LandmarkInstance(def), res = r(() => [i]);
  i.clock = () => res.now();
  for (const l of [0, 1, 2] as const) { await i.ensure(l); i.levels[l]!.bytes = levelBytes(i.levels[l]!.root); res.built(i, l); }
  return { i, res };
}

describe('landmark residency', () => {
  it('keeps levels while comfortable and frees the oldest hidden ones under pressure', async () => {
    const { i, res } = await make((all) => new Residency(all));
    i.show(0); res.tick(100); i.show(1); res.tick(100); i.show(2); res.tick(100);
    expect(i.levels.every(Boolean)).toBe(true);
    expect(res.reclaim(1)).toBeGreaterThan(0);
    expect(i.levels.map(Boolean)).toEqual([false, true, true]);
    res.reclaim(1e9);
    expect(i.levels.map(Boolean)).toEqual([false, false, true]);
    await i.ensure(0); res.built(i, 0);
    expect(res.counters.rebuilds).toBe(1);
  });

  it('frees finer levels the camera has left behind', async () => {
    const { i, res } = await make((all) => new Residency(all));
    const cam = new THREE.Vector3(0, 5, 5000);
    res.view = () => ({ cam, bias: 1 });
    i.offload = async () => null;
    i.show(0); res.tick(100); res.tick(100);
    for (let k = 0; k < 20; k++) res.tick(1);
    expect(i.levels.every(Boolean)).toBe(true);
    i.show(2);
    for (let k = 0; k < 20; k++) res.tick(0.1);
    expect(i.levels.map(Boolean)).toEqual([false, false, true]);
  });

  it('spares pinned and recently hidden levels', async () => {
    const { i, res } = await make((all) => new Residency(all));
    i.show(2);
    expect(res.reclaim(1e9)).toBe(0);
    res.tick(100); i.pinned = true;
    expect(res.reclaim(1e9)).toBe(0);
  });

  it('reports to the shared budget', async () => {
    const pool = new StreamBudget();
    const { res } = await make((all) => new Residency(all, pool));
    expect(pool.used).toBe(res.usage().total);
    expect(pool.stats().leases[0].id).toBe('landmarks');
    res.dispose();
    expect(pool.size).toBe(0);
  });

  it('draws faint glass in one pass and leaves unknown glass alone', async () => {
    const other = extendUber({ id: 'res-test-glass', pass: 'glass', code: '' });
    const { root } = await buildLod({ ...meta, build: (b) => { b.block({ opacity: 0.3 }, 0, 0, 0, 1, 1, 1); b.block({ opacity: 0.3, uber: other }, 3, 0, 0, 1, 1, 1); } }, 0);
    const mats = root.children.map((c) => (c as THREE.Mesh).material as THREE.Material);
    expect(mats.find((m) => m.name === 'landmark-glass')!.forceSinglePass).toBe(true);
    expect(other.forceSinglePass).toBe(false);
  });
});
