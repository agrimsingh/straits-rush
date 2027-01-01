import { describe, expect, it } from 'vitest';
import { openHealthy, unfit } from './recover';
import type { PageInfo } from './recover';

const Q: PageInfo = { timer: 'query', hasQuery: true }, S: PageInfo = { timer: 'sync', hasQuery: true };

function run(seq: (PageInfo | Error)[], o: { retries?: number; wantQuery?: boolean } = {}) {
  const closed: number[] = [], resets: string[] = [];
  let n = 0;
  const p = openHealthy({
    open: async () => { const i = seq[n++]; if (i instanceof Error) throw i; return { info: i, n }; },
    close: async (x) => closed.push(x.n), reset: async (w) => resets.push(w),
    retries: 2, wantQuery: true, sleep: async () => {}, ...o,
  });
  return { p, closed, resets, tries: () => n };
}

describe('benchmark page recovery', () => {
  it('keeps a healthy page', async () => {
    const r = run([Q]);
    expect((await r.p).recovered).toBeUndefined();
    expect(r.tries()).toBe(1);
  });
  it('reopens after a failed start and after sync timing', async () => {
    const r = run([new Error('Error creating WebGL context.\n at x'), S, Q]);
    const p = await r.p;
    expect(p.info).toBe(Q);
    expect(p.recovered).toEqual(['Error creating WebGL context.', 'fell back to sync timing']);
    expect(r.closed).toEqual([2]);
    expect(r.resets).toHaveLength(2);
  });
  it('settles for sync timing on the last attempt', async () => {
    const r = run([S, S, S]);
    expect((await r.p).info).toBe(S);
    expect(r.tries()).toBe(3);
  });
  it('gives up when every start fails or loses its context', async () => {
    await expect(run([new Error('a'), new Error('b'), new Error('c')]).p).rejects.toThrow('c');
    const L = { ...S, lost: true };
    await expect(run([L, L, L]).p).rejects.toThrow('context lost');
  });
  it('leaves expected sync timing alone', async () => {
    expect(unfit(S, false)).toBeNull();
    expect(unfit({ timer: 'sync', hasQuery: false }, true)).toBeNull();
    expect(unfit({ ...S, renderer: 'ANGLE SwiftShader' }, true)).toBeNull();
    expect((await run([S], { retries: 0 }).p).info).toBe(S);
  });
});
