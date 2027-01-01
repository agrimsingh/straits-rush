import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRAME_CAP_MS, sampleFrames } from '../../scripts/qa/lib/frames.mjs';
import { timingStats, timingVerdict } from '../../scripts/qa/lib/rules.mjs';

let queue = new Map<number, (t: number) => void>(), next = 0;
const frame = (gap: number) => {
  vi.advanceTimersByTime(gap);
  const due = [...queue.values()]; queue = new Map();
  for (const f of due) f(performance.now());
};
const run = (gap: number, n: number) => { for (let i = 0; i < n; i++) frame(gap); };
// Serialised as the gate sends it to the page.
const sample: typeof sampleFrames = new Function(`return ${sampleFrames}`)();

beforeEach(() => {
  queue = new Map();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { queue.set(++next, f); return next; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('frame sampling', () => {
  it('records the usual window when frames flow', async () => {
    const started = vi.fn();
    const p = sample({ ms: 800 }, started);
    run(20, 13);
    expect(started).toHaveBeenCalledOnce();
    run(20, 40);
    const r = await p;
    expect(r.waitMs).toBe(260);
    expect(r.frames).toEqual(Array(40).fill(20));
    expect(queue.size).toBe(0);
  });

  it('waits out a long first frame before sampling', async () => {
    const p = sample({ ms: 800 });
    frame(12000); run(50, 2); run(50, 16);
    const r = await p;
    expect(r.waitMs).toBe(12100);
    expect(r.frames).toEqual(Array(16).fill(50));
  });

  it('keeps recording past a frame longer than the window', async () => {
    const p = sample({ ms: 800 });
    run(100, 3); frame(1800); run(30, 4);
    const t = timingStats((await p).frames);
    expect(t.frames).toBe(5);
    expect(timingVerdict(t)).toEqual([['warn', 'long-frames', expect.any(String)]]);
  });

  it('still fails a crawling game', async () => {
    const p = sample({ ms: 800 });
    run(1000, 8);
    expect(timingVerdict(timingStats((await p).frames))[0].slice(0, 2)).toEqual(['fail', 'slow-frames']);
  });

  it('gives up at the cap when no frames come', async () => {
    const p = sample({ ms: 800, cap: FRAME_CAP_MS });
    vi.advanceTimersByTime(FRAME_CAP_MS);
    const r = await p;
    expect(r).toEqual({ frames: [], waitMs: FRAME_CAP_MS });
    expect(timingVerdict(timingStats(r.frames))[0][1]).toBe('no-frames');
    expect(queue.size).toBe(0);
  });

  it('returns what it has when frames stop', async () => {
    const p = sample({ ms: 800, cap: 5000 });
    run(100, 5);
    vi.advanceTimersByTime(5000);
    expect((await p).frames).toEqual([100, 100]);
  });
});
