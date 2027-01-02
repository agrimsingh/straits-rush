import { afterEach, describe, expect, it } from 'vitest';
import { Grid } from '../../../world/roads/kit/geom';
import { WorkerPool, type WorkerLike } from '../../../world/engine/stream/pool';
import { setMemSave } from '../flags';
import { evict, FULL_SURFACE, LEAN_SURFACE, lean, onIdle, releaseIdle, setLean } from './lean';
import { SpareWorkers } from './sidePools';
import { SegGrid } from './segGrid';
import { Lanes } from './lanes';
import { TilePoolGovernor, tilePoolPlan, type TilePoolPlan } from './tilePool';

afterEach(() => { setMemSave(false); setLean(false); });

class Fake implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  sent: any[] = [];
  queue: any[] = [];
  dead = false;
  postMessage(m: any) { this.sent.push(m); if (m.type === 'build') this.queue.push(m); }
  terminate() { this.dead = true; }
  reply(extra: object = {}) { const j = this.queue.shift(); if (j) this.onmessage?.({ data: { job: j.job, out: { meshes: [] }, ...extra } }); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const input = { tile: { id: '0_0', tx: 0, tz: 0, size: 256, bounds: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 } }, lod: 0, level: 1, exclusions: [], params: null, assetBase: '' };

describe('tile worker savings', () => {
  it('stays off unless enabled', () => {
    expect(tilePoolPlan()).toBeNull();
    setMemSave(true, ['workers']);
    expect(tilePoolPlan()).toBeNull();
    setMemSave(true);
    expect(tilePoolPlan()!.load).toBe(1);
  });

  it('drops the oldest whole groups of cached cells', () => {
    const fill = () => new Map<number, unknown>(Array.from({ length: 64 }, (_, i) => [i, i]));
    const a = fill(); evict(a, 16);
    expect(a.size).toBe(0);
    expect(lean.surface).toBe(FULL_SURFACE);
    setLean(true);
    expect(lean.surface).toBe(LEAN_SURFACE);
    const b = fill(); evict(b, 16);
    expect(b.size % 16).toBe(0);
    expect(b.size).toBeGreaterThan(0);
    expect(b.has(63) && !b.has(0)).toBe(true);
  });

  it('drops rebuildable caches when idle', () => {
    let n = 0;
    onIdle(() => { n += 10; });
    setLean(true);
    onIdle(() => { n++; });
    const cache = new Map<string, unknown>([['kit.drivable', 1], ['furniture.plan', 2]]);
    releaseIdle(cache);
    expect(n).toBe(1);
    expect([...cache.keys()]).toEqual(['furniture.plan']);
  });

  it('finds the same segments as the road grid', () => {
    const g = new Grid<{ ax: number; az: number; bx: number; bz: number; hw: number; road: boolean }>(16), s = new SegGrid(16);
    let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 400 - 200;
    for (let i = 0; i < 200; i++) {
      const ax = rnd(), az = rnd(), bx = ax + rnd() / 4, bz = az + rnd() / 4, hw = Math.abs(rnd()) / 20, road = i % 2 === 0;
      g.insert({ minX: Math.min(ax, bx) - hw, minZ: Math.min(az, bz) - hw, maxX: Math.max(ax, bx) + hw, maxZ: Math.max(az, bz) + hw }, { ax, az, bx, bz, hw, road });
      s.add(ax, az, bx, bz, hw, road);
    }
    s.seal();
    for (let i = 0; i < 2000; i++) { const x = rnd() * 1.5, z = rnd() * 1.5; expect([...s.cell(x, z)]).toEqual([...g.cell(x, z)]); }
    expect(new SegGrid(16).seal().cell(0, 0)).toEqual([]);
  });

  it('retires extra workers after loading and brings them back for a backlog', async () => {
    const ws: Fake[] = [];
    const plan: TilePoolPlan = { load: 2, play: 1, depth: 3, idleMs: 4000, parkMs: 30000, backlog: 10 };
    const host = { n: 0, race: true, pending() { return this.n; }, loading: () => false, racing() { return this.race; } };
    let t = 0;
    const g = new TilePoolGovernor(() => { const w = new Fake(); ws.push(w); return w; }, host, plan, () => () => {}, () => t);
    const pool = new WorkerPool({ size: g.slots, create: g.create, cancelGraceMs: 0 });
    const run = (n: number) => Array.from({ length: n }, () => pool.run('b', input, new AbortController().signal));
    const finish = async () => { await tick(); while (pool.busy) { for (const w of ws) if (!w.dead) w.reply(); await tick(); } };
    const alive = () => ws.filter((w) => !w.dead).length;

    pool.warm('b', '');
    expect(alive()).toBe(2);
    expect(ws[0].sent.map((m) => m.type)).toEqual(['lean', 'warm']);
    t += 6000; g.tick();
    expect(alive()).toBe(2);
    run(8); await tick();
    expect(ws.map((w) => w.queue.length)).toEqual([3, 3]);
    g.tick(); await finish();
    t += 3000; g.tick();
    expect(alive()).toBe(2);
    t += 1500; g.tick();
    expect(alive()).toBe(1);

    run(5); await tick();
    expect(alive()).toBe(1);
    await finish();

    host.n = 20; run(5); await tick();
    expect(alive()).toBe(2);
    g.tick(); await finish(); host.n = 0;
    t += 5000; g.tick();
    t += 60000; g.tick();
    expect(alive()).toBe(1);

    host.race = false; g.tick();
    expect(alive()).toBe(0);
    const [job] = run(1); await finish();
    expect(await job).toEqual({ meshes: [] });
    g.dispose(); pool.dispose();
    expect(alive()).toBe(0);
  });

  it('adds a helper when near tiles fall behind and drops it later', async () => {
    const ws: Fake[] = [];
    const plan: TilePoolPlan = { load: 1, play: 1, depth: 8, idleMs: 4000, parkMs: 30000, backlog: 40, helpers: 1, playDepth: 2, lateMs: 300, helpMs: 20000 };
    const host = { late: 0, pending: () => 0, loading: () => false, racing: () => true, behind() { return { count: this.late, late: this.late }; } };
    let t = 1;
    const g = new TilePoolGovernor(() => { const w = new Fake(); ws.push(w); return w; }, host, plan, () => () => {}, () => t);
    const pool = new WorkerPool({ size: g.slots, create: g.create, cancelGraceMs: 0 });
    g.limit = (n) => pool.setLimit(n);
    const run = (n: number) => Array.from({ length: n }, () => pool.run('b', input, new AbortController().signal));
    const finish = async () => { await tick(); while (pool.busy) { for (const w of ws) if (!w.dead) w.reply(); await tick(); } };
    run(1); await finish();
    t += 5000; g.tick();
    expect(pool.limit).toBe(2);
    host.late = 2; run(6); await tick();
    expect(ws).toHaveLength(1);
    t += 400; g.tick();
    expect(ws).toHaveLength(2);
    expect(ws[1].queue.map((j) => j.job)).toEqual([-1]);
    ws[1].reply();
    expect(pool.limit).toBe(4);
    expect(ws[1].queue).toHaveLength(2);
    await finish(); host.late = 0;
    t += 10000; g.tick();
    expect(g.lanes.alive).toBe(2);
    t += 15000; g.tick();
    expect(g.lanes.alive).toBe(1);
    expect(pool.limit).toBe(2);
    g.dispose(); pool.dispose();
  });

  it('retries every queued job when a shared worker fails', async () => {
    const ws: Fake[] = [];
    const lanes = new Lanes(() => { const w = new Fake(); ws.push(w); return w; }, 1);
    const pool = new WorkerPool({ size: 3, create: () => lanes.lane(), recover: [1, 1] });
    const jobs = [0, 1, 2].map(() => pool.run('b', input, new AbortController().signal));
    await tick();
    ws[0].reply({ out: undefined, error: 'no module', init: true });
    expect(ws[0].dead).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    ws[1].onmessage!({ data: { job: ws[1].queue[0].job, started: true } });
    ws[1].onerror!({ message: 'boom' });
    await new Promise((r) => setTimeout(r, 20));
    while (pool.busy || pool.queued) { for (const w of ws) if (!w.dead) w.reply(); await tick(); }
    expect(await Promise.all(jobs)).toHaveLength(3);
    pool.dispose();
    expect(lanes.alive).toBe(0);
  });

  it('stops spare building workers and restarts them with the same state', () => {
    const pool: { w: Fake; busy: number }[] = [];
    const got: number[] = [];
    for (let i = 0; i < 3; i++) {
      const p = { w: new Fake(), busy: 0 };
      p.w.onmessage = (e) => { p.busy--; got.push(e.data.job); };
      pool.push(p);
    }
    const third = pool[2].w;
    expect(SpareWorkers.adopt(pool, () => new Fake(), () => ({ t: 'init' }))).toBeNull();
    setMemSave(true);
    const spare = SpareWorkers.adopt(pool, () => new Fake(), () => ({ t: 'init' }))!;
    expect(pool).toHaveLength(2);
    expect(third.dead).toBe(true);
    for (const p of pool) p.w.postMessage({ t: 'modules', on: true });
    pool[0].w.postMessage({ t: 'build', job: 1 });
    const old = pool[1].w;
    pool[1].busy = 1; spare.trim();
    expect(pool).toHaveLength(2);
    pool[1].busy = 0; spare.trim();
    expect(pool).toHaveLength(1);
    expect(old.dead).toBe(true);
    spare.demand(3);
    expect(pool).toHaveLength(1);
    spare.demand(50);
    expect(pool[1].w.sent).toEqual([{ t: 'init' }, { t: 'modules', on: true }]);
    pool[1].busy = 1; pool[1].w.onmessage!({ data: { job: 7 } });
    expect(got).toEqual([7]);
    expect(pool.map((p) => p.busy)).toEqual([0, 0]);
    spare.stop();
  });
});
