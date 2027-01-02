import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KTX2Loader as ThreeKTX2Loader, type KTX2LoaderWorkerConfig } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { WorkerPool } from 'three/examples/jsm/utils/WorkerPool.js';
import { setMemSave } from '../flags';
import { KTX2Loader, ktxPool } from './ktx2';
import { SharedPool, type Client, type PoolWorker } from './pool';

class FakeWorker implements PoolWorker {
  inbox: any[] = [];
  dead = false;
  private fn: (e: MessageEvent) => void = () => {};
  constructor(readonly key = '') {}
  postMessage(msg: unknown) { this.inbox.push(msg); }
  addEventListener(_: 'message', fn: (e: MessageEvent) => void) { this.fn = fn; }
  terminate() { this.dead = true; }
  reply(data: unknown = this.inbox[this.inbox.length - 1]) { this.fn({ data } as MessageEvent); }
}

function rig(size = 2) {
  const pool = new SharedPool(size, 1000), workers: FakeWorker[] = [];
  const client = (limit = 4, key = 'a'): Client => ({ limit, key, create: () => { const w = new FakeWorker(key); workers.push(w); return w; } });
  return { pool, workers, client };
}

describe('shared transcoder pool', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('bounds workers across clients and serves the least busy first', async () => {
    const { pool, workers, client } = rig(2);
    const a = client(), b = client();
    const got = [1, 2, 3, 4].map((i) => pool.post(a, i));
    got.push(pool.post(b, 5));
    expect(workers.length).toBe(2);
    workers[0].reply();
    expect(workers[0].inbox).toEqual([1, 5]);
    workers[0].reply(); workers[1].reply(); workers[0].reply(); workers[1].reply();
    expect((await Promise.all(got)).map((e) => e.data)).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps each client within its own limit', () => {
    const { pool, workers, client } = rig(4);
    const a = client(1);
    for (let i = 0; i < 3; i++) void pool.post(a, i);
    expect(workers.length).toBe(1);
    expect(pool.queued).toBe(2);
  });

  it('stops idle workers and starts new ones on demand', async () => {
    const { pool, workers, client } = rig();
    const a = client();
    void pool.post(a, 1);
    vi.advanceTimersByTime(5000);
    expect(pool.live).toBe(1);
    workers[0].reply();
    vi.advanceTimersByTime(1000);
    expect(workers[0].dead).toBe(true);
    expect(pool.live).toBe(0);
    const again = pool.post(a, 2);
    workers[1].reply();
    expect((await again).data).toBe(2);
  });

  it('drops only the disposed client', async () => {
    const { pool, workers, client } = rig(1);
    const a = client(), b = client();
    let settled = false;
    void pool.post(a, 1).then(() => { settled = true; });
    void pool.post(a, 2);
    const other = pool.post(b, 3);
    pool.drop(a);
    workers[0].reply();
    expect(workers[0].inbox).toEqual([1, 3]);
    workers[0].reply();
    expect((await other).data).toBe(3);
    expect(settled).toBe(false);
  });

  it('never runs a task on a worker set up for other formats', () => {
    const { pool, workers, client } = rig(1);
    void pool.post(client(4, 'x'), 1);
    void pool.post(client(4, 'y'), 2);
    workers[0].reply();
    expect(workers.map((w) => [w.key, w.dead])).toEqual([['x', true], ['y', false]]);
  });
});

describe('shared KTX2Loader', () => {
  const cfg = (dxt: boolean) => ({ astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: dxt, bptcSupported: false, pvrtcSupported: false }) as KTX2LoaderWorkerConfig;
  afterEach(() => { setMemSave(false); vi.restoreAllMocks(); ktxPool.shutdown(); });

  it('is the plain loader when the saving is off', () => {
    setMemSave(false);
    const l = new KTX2Loader();
    expect(l.workerPool.constructor).toBe(WorkerPool);
    const spy = vi.spyOn(ThreeKTX2Loader.prototype, 'dispose');
    l.dispose();
    expect(spy).toHaveBeenCalledOnce();
  });

  it('loads the transcoder once per path and honours each config', async () => {
    setMemSave(true);
    const made: FakeWorker[] = [], paths: string[] = [];
    vi.spyOn(ThreeKTX2Loader.prototype, 'init').mockImplementation(function (this: ThreeKTX2Loader) {
      return (this.transcoderPending ??= Promise.resolve().then(() => {
        paths.push(this.transcoderPath);
        this.workerPool.setWorkerCreator(() => { const w = new FakeWorker(String(this.workerConfig.dxtSupported)); made.push(w); return w as unknown as Worker; });
      }));
    });
    const make = (dxt: boolean, path = 'one/') => { const l = new KTX2Loader().setTranscoderPath(path).setWorkerLimit(1); l.workerConfig = cfg(dxt); return l; };
    const a = make(true), b = make(true);
    await Promise.all([a.init(), b.init()]);
    expect(paths).toEqual(['one/']);
    const first = a.workerPool.postMessage(1);
    made[0].reply();
    expect((await first).data).toBe(1);
    a.dispose();
    const second = b.workerPool.postMessage(2);
    expect(made.length).toBe(1);
    made[0].reply();
    expect((await second).data).toBe(2);
    const c = make(false, 'two/');
    await c.init();
    expect(paths).toEqual(['one/', 'two/']);
    void c.workerPool.postMessage(3);
    expect(made[1].key).toBe('false');
    made[1].reply();
  });
});
