import { describe, expect, it } from 'vitest';
import { BufferGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three';
import { plant, resolvePlant } from '../core/api';
import { toSource, VegField } from '../runtime/field';
import { assetIO, setAssetReader } from '../../../core/assets-io';
import { writePack } from '../../../../scripts/assets/pack.mjs';
import { DenseHost, loadLayout, resetBundles } from './host';
import { areaOf, footprint, readLayout } from './layout';
import { DenseRunner } from './index';
import { guardRoute, Route, seatOn } from './route';
import { Jobs } from './stream';
import { planReplaced, hideReplaced } from './hide';
import { grow } from './palms/grow';
import { runWork, type Grown } from './work';
import { denseZoneOn, setDenseZone } from './zones';
import type { DenseInstance, DenseModule, V2 } from './types';

const box: V2[] = [[0, 0], [20, 0], [20, 20], [0, 20]];
const layout = readLayout({
  track: 't', trees: [{ pos: [5, 0, 5], form: 'oval-crown' }],
  beds: [{ form: 'clipped-hedge', inner: [[0, 0, 0], [4, 0, 0]], outer: [[0, 0, 2], [4, 0, 2]] }],
  clear: [{ what: ['trees', 'understory', 'grass'], polygon: box }],
});
const good: DenseModule = { build: async () => ({ object: new Group(), update() {}, stats: () => ({ tris: 100, draws: 1, texMB: 1 }), dispose() {} }) };

function setup() {
  const field = new VegField({ groundY: 0 });
  field.setCity([toSource([resolvePlant({ species: 'rain-tree', position: [5, 0, 5] }), resolvePlant({ species: 'ixora', position: [8, 0, 8] })])], null);
  field.sync();
  const errors: unknown[] = [];
  const ctx: any = { quality: { tier: 'medium' }, params: { manual: true, raw: new URLSearchParams() }, camera: new PerspectiveCamera(), scene: new Scene(), cityRoot: new Group(), renderer: { shadowMap: {}, compileAsync: async () => {} }, events: { emit: (_: string, e: unknown) => errors.push(e) }, track: (p: unknown) => p, services: { get: () => undefined } };
  const shown = () => Array.from(field.d.on.slice(0, field.d.n));
  return { field, ctx, veg: { ctx, field, view: null } as any, shown, errors };
}

describe('dense foliage host', () => {
  it('reads layouts leniently', () => {
    const l = readLayout({ trees: [{ pos: [1, 2, 3] }, { pos: [NaN, 0, 0] }, { pos: [0, 0, 0], form: 'none' }], beds: [{ inner: [[0, 0, 0]], outer: [] }], clear: [{ what: ['trees'], polygon: [] }] }, 'x');
    expect(l.track).toBe('x');
    expect(l.trees).toHaveLength(1);
    expect(l.beds).toHaveLength(0);
    expect(() => readLayout({ version: 2 })).toThrow();
  });

  it('derives areas under plants', () => {
    const c = footprint(layout.trees, layout.beds);
    expect(areaOf(c, 'trees').has(5, 6)).toBe(true);
    expect(areaOf(c, 'understory').has(2, 1)).toBe(true);
    expect(areaOf(c, 'understory').has(2, 3)).toBe(false);
  });

  it('replaces stock plants and restores them', async () => {
    const s = setup();
    const h = await new DenseHost(s.ctx, s.veg, layout, { modules: { trees: good, hedges: good } }).load();
    expect(s.shown()).toEqual([0, 0]);
    expect(h.stats()).toMatchObject({ tris: 200, draws: 2, hidden: 2 });
    expect(s.field.hidesGrass(3, 3)).toBe(true);
    const late = plant({ species: 'ixora', position: [9, 0, 9] });
    s.field.sync();
    expect(s.shown()).toEqual([0, 0, 0]);
    late.remove(); s.field.sync();
    h.setActive(false);
    expect(s.shown().slice(0, 2)).toEqual([1, 1]);
    h.setActive(true); h.dispose();
    expect(s.shown().slice(0, 2)).toEqual([1, 1]);
    expect(s.ctx.cityRoot.children).toHaveLength(0);
  });

  it('hides the same plants when planned ahead', async () => {
    const s = setup(), r = { trees: areaOf(layout.clear, 'trees') };
    await planReplaced(s.field, r, async () => {});
    const undo = hideReplaced(s.field, r, () => s.ctx.camera);
    expect(s.shown()).toEqual([0, 1]);
    undo();
    expect(s.shown()).toEqual([1, 1]);
  });

  it('packs palm models for the worker', async () => {
    const { result, move } = await runWork({ type: 'palm', species: 'cycad', variant: 0 });
    const g = result as Grown, m = grow('cycad', 0);
    expect(g.height).toBe(m.height);
    expect(g.lods.map((l) => l.length / 8)).toEqual(m.lods.map((l) => l.length / 16));
    expect(move).toHaveLength(3);
  });

  it('keeps stock plants when a part fails or declines a form', async () => {
    const s = setup();
    const bad: DenseModule = { build: async () => { throw new Error('nope'); } };
    const h = await new DenseHost(s.ctx, s.veg, layout, { modules: { trees: bad, hedges: good } }).load();
    expect(s.shown()).toEqual([1, 0]);
    expect(h.stats().errors[0]).toContain('nope');
    h.dispose();
    const two = { ...layout, trees: [...layout.trees, { ...layout.trees[0], pos: [100, 0, 100] as [number, number, number], form: 'other' }] };
    const k = await new DenseHost(s.ctx, s.veg, two, { modules: { trees: { ...good, forms: ['other'] } } }).load();
    expect(s.shown()).toEqual([1, 1]);
    k.dispose();
  });

  it('keeps palms, wall plants and rooftop planting', async () => {
    const s = setup();
    const at = (species: any, x: number, y: number) => resolvePlant({ species, position: [x, y, 6] });
    s.field.setCity([toSource([at('rain-tree', 5, 0), at('royal-palm', 7, 0), at('rain-tree', 9, 30), at('bougainvillea-drape', 3, 1), at('ixora', 2, 0)])], null);
    const h = await new DenseHost(s.ctx, s.veg, layout, { modules: { trees: good, hedges: good } }).load();
    expect(s.shown()).toEqual([0, 1, 1, 1, 0]);
    h.dispose();
    const all = { ...layout, clear: [{ ...layout.clear[0], all: true }] };
    const k = await new DenseHost(s.ctx, s.veg, all, { modules: { trees: good, hedges: good } }).load();
    expect(s.shown()).toEqual([0, 0, 0, 0, 0]);
    k.dispose();
  });

  const inst = (o: Partial<DenseInstance> = {}): DenseInstance => ({ object: new Group(), update() {}, stats: () => ({ tris: 100, draws: 1, texMB: 1 }), dispose() {}, ...o });

  it('gives up on a hung build and frees its late result', async () => {
    const s = setup();
    let finish!: (i: DenseInstance) => void, freed = 0, aborted = false;
    const slow: DenseModule = { build: (p) => { p.signal.addEventListener('abort', () => (aborted = true)); return new Promise((ok) => (finish = ok)); } };
    const h = await new DenseHost(s.ctx, s.veg, layout, { timeoutMs: 20, modules: { trees: slow, hedges: good } }).load();
    expect(s.shown()).toEqual([1, 0]);
    expect(aborted).toBe(true);
    finish(inst({ dispose: () => freed++ }));
    await new Promise((r) => setTimeout(r, 0));
    expect(freed).toBe(1);
    h.dispose();
  });

  it('falls back when a running part throws or its shader breaks', async () => {
    const s = setup();
    let boom = false;
    const mat = new MeshBasicMaterial();
    const mesh = new Mesh(new BufferGeometry(), mat);
    const h = await new DenseHost(s.ctx, s.veg, layout, { modules: {
      trees: { build: async () => inst({ update() { if (boom) throw new Error('boom'); } }) },
      hedges: { build: async () => inst({ object: mesh }) },
    } }).load();
    expect(s.shown()).toEqual([0, 0]);
    boom = true; h.update(0.016);
    expect(s.shown()).toEqual([1, 0]);
    const program = { program: {}, diagnostics: { runnable: false } };
    s.ctx.renderer.properties = { get: () => ({ currentProgram: program }) };
    s.ctx.renderer.getContext = () => ({ isContextLost: () => false, getProgramParameter: () => false });
    await h.settle();
    expect(s.shown()).toEqual([1, 1]);
    expect(h.stats().errors).toHaveLength(2);
    h.dispose();
  });

  it('honours declined entries and hides lookdev plants', async () => {
    const s = setup();
    const root = new Group(); root.name = 'nature-plants';
    const mats = new Float32Array(16).fill(1);
    Object.defineProperty(root, 'scatter', { value: { groups: [{ model: { name: 'oak', tall: true }, items: [{ x: 5, y: 0, z: 5 }], mats }], update() {} } });
    const h = await new DenseHost(s.ctx, s.veg, layout, { modules: { trees: good, hedges: { build: async () => inst({ declined: ['b0'] }) } } }).load();
    expect(s.shown()).toEqual([0, 1]);
    s.ctx.scene.add(root);
    await h.settle();
    expect(mats[15]).toBe(0);
    h.dispose();
    expect(mats[15]).toBe(1);
  });

  it('keeps the racing surface clear', () => {
    const route = new Route([[{ x: 0, y: 0, z: 0, l: 5, r: 5 }, { x: 100, y: 0, z: 0, l: 5, r: 5 }]]);
    const l = readLayout({
      trees: [{ pos: [10, 0, 2] }, { pos: [20, 0, 8], height: 14, crown: 12, clear: 3 }, { pos: [30, 0, 30], clear: 3 }],
      beds: [{ inner: [0, 2, 4, 6, 8, 10].map((x) => [x, 0, x === 4 ? 3 : 7] as [number, number, number]), outer: [0, 2, 4, 6, 8, 10].map((x) => [x, 0, 9] as [number, number, number]) }],
    });
    const g = guardRoute(route, l.trees, l.beds);
    expect(g.trees.map((t) => t.clear)).toEqual([5, 3]);
    expect(g.beds.map((b) => b.inner.length)).toEqual([2, 3]);
  });

  it('runs background jobs nearest first', async () => {
    const j = new Jobs(() => ({ x: 0, z: 0 }), 1), seen: number[] = [];
    for (const x of [30, 10, 20]) void j.add([x, 0, 0], () => { seen.push(x); });
    await j.drain();
    expect(seen).toEqual([10, 20, 30]);
  });

  it('drops to stock on the low tier', async () => {
    const s = setup();
    const r = new DenseRunner(s.ctx, s.veg);
    await r.start('t', layout);
    s.ctx.quality.tier = 'low'; r.update(0.016); await new Promise((ok) => setTimeout(ok, 0));
    expect(r.stats().skipped).toEqual({ all: 'low tier' });
    r.dispose();
  });

  it('routes palms and bamboo to the palms part', async () => {
    const s = setup();
    s.field.setCity([toSource([resolvePlant({ species: 'rain-tree', position: [5, 0, 5] }), resolvePlant({ species: 'royal-palm', position: [15, 0, 15] })])], null);
    const l = { ...layout, trees: [...layout.trees, { ...layout.trees[0], id: 'p', pos: [15, 0, 15] as [number, number, number], form: 'tall-palm' }] };
    const got: Record<string, string[]> = {};
    const rec = (k: string): DenseModule => ({ build: async (p) => { got[k] = p.trees.map((t) => t.form); return inst(); } });
    const h = await new DenseHost(s.ctx, s.veg, l, { modules: { trees: rec('t'), palms: rec('p') } }).load();
    expect(got).toEqual({ t: ['oval-crown'], p: ['tall-palm'] });
    expect(h.stats().parts.palms.budget).toBe(100e3);
    expect(s.shown()).toEqual([0, 0]);
    h.dispose();
    const k = await new DenseHost(s.ctx, s.veg, l, { modules: { trees: rec('t') } }).load();
    expect(got.t).toEqual(['oval-crown']);
    expect(s.shown()).toEqual([0, 1]);
    k.dispose();
  });

  it('leaves zoned entries out until switched on', async () => {
    const s = setup();
    const l = readLayout({ ...layout, trees: [{ ...layout.trees[0], zone: 'grove' }] });
    const make = () => new DenseHost(s.ctx, s.veg, l, { modules: { trees: good }, zoneOn: (z, p) => denseZoneOn(z, p) }).load();
    (await make()).dispose();
    const h = await make();
    expect(s.shown()).toEqual([1, 1]);
    h.dispose();
    setDenseZone('grove', true);
    const k = await make();
    expect(s.shown()).toEqual([0, 1]);
    k.dispose();
    expect(denseZoneOn('grove', 'trees', new URLSearchParams('vegdensezones=-grove'))).toBe(false);
    setDenseZone('grove', null);
    expect(denseZoneOn('grove', 'trees', new URLSearchParams('vegdensezones=all'))).toBe(true);
  });

  it('includes embankments in the ground', async () => {
    const s = setup(), made = (x: number) => (x < 6 ? 2 : -Infinity);
    s.ctx.services.get = (k: string) => (k === 'trackside' ? { madeGround: made } : undefined);
    let got: number[] = [];
    const trees: DenseModule = { build: async (p) => { got = [p.ground(5, 5), p.ground(9, 5), p.trees[0].pos[1]]; return good.build(p); } };
    (await new DenseHost(s.ctx, s.veg, layout, { modules: { trees }, route: new Route([]) }).load()).dispose();
    expect(got).toEqual([2, 0, 2]);
    expect(seatOn(made, [], layout.beds).beds[0].inner[0][1]).toBe(2);
  });

  it('reads bundled assets and prefers loose ones', async () => {
    const files: Record<string, Buffer> = {}, D = 'vegetation/dense/';
    const json = (o: unknown) => Buffer.from(JSON.stringify(o));
    const use = (index: boolean) => {
      resetBundles();
      setAssetReader(async (p) => {
        const b = files[p];
        if (!b) throw Object.assign(new Error(p), { code: 'ENOENT' });
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      }, index ? { index: { format: 'asset-index', version: 1, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.length])) } as any } : {});
    };
    files[D + 'layout.pack.bin'] = writePack([{ name: 't.json', data: json(layout) }], { mount: 'layout', meta: { bundles: ['layout', 'trees'] } });
    files[D + 'trees.pack.bin'] = writePack([{ name: 'kit.json', data: json({ v: 'packed' }) }], { mount: 'trees' });
    const seen: string[] = [];
    const trees: DenseModule = { build: async (p) => { seen.push((await assetIO.json(p.dir + 'kit.json')).v); return good.build(p); } };
    const s = setup();
    const run = async () => (await new DenseHost(s.ctx, s.veg, (await loadLayout('t'))!, { modules: { trees } }).load()).dispose();
    for (const index of [false, true]) {
      use(index);
      await run();
      expect(await loadLayout('none')).toBeNull();
    }
    files[D + 'trees/kit.json'] = json({ v: 'loose' });
    files[D + 'layout/t.json'] = json({ ...layout, beds: [] });
    use(true);
    expect((await loadLayout('t'))!.beds).toHaveLength(0);
    await run();
    expect(seen).toEqual(['packed', 'packed', 'loose']);
    resetBundles();
  });
});
