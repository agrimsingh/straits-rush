import { describe, expect, it } from 'vitest';
import { mergeMembers, mergeSteps } from './batch';
import type { Member } from './batch';
import { BatchStore } from './batchstore';

function member(x: number, n = 30, px = 64, v = 100): Member {
  const table = new Float32Array(48); table[0] = v; table[27] = 200;
  const misc = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) { misc[i * 4] = i % 2; misc[i * 4 + 1] = i % 3 ? 20000 : 0; misc[i * 4 + 2] = 30000; misc[i * 4 + 3] = 7; }
  const data = new Uint8ClampedArray(px * px * 4).map((_, i) => (i % 4 === 3 ? 255 : (v + i * 7) & 255));
  const idx = Uint32Array.from({ length: n }, (_, i) => i);
  const d = { header: { chunks: [], nslots: 2, table: [0, 0] as [number, number], signs: [] }, origin: [x, 0, 0] as [number, number, number], pos: new Float32Array(n * 3).fill(1), nrm: new Int8Array(n * 4), uv: new Float32Array(n * 2), light: new Uint8Array(n * 4), misc, idx, clear: new Uint32Array(0), table, relief: null };
  return { d, idx, clear: d.clear, relief: px ? { w: px, h: px, data } : null, ground: 4, top: 50 };
}
const done = <T>(g: Generator<void, T>) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

describe('batch store', () => {
  it('matches a plain merge before any edit', () => {
    const l = [member(0), member(100, 60, 128, 30), member(200, 12, 0)];
    for (const room of [1e6, 8000]) {
      const A = mergeMembers(l, 2048, room), B = done(mergeSteps(l, 2048, room)), S = done(BatchStore.build(l.map((m, i) => ({ id: `${i}`, m })), 2048, room, 0));
      for (const k of ['pos', 'misc', 'idx', 'table'] as const) { expect(B[k]).toEqual(A[k]); expect(S.M[k]).toEqual(A[k]); }
      expect(S.M.relief).toEqual(A.relief);
    }
  });

  it('reduces relief by averaging each block', () => {
    const m = member(0, 3, 8), d = m.relief!.data;
    const M = mergeMembers([m], 2048, 30), o = M.relief!.data;
    for (let c = 0; c < 3; c++) expect(o[c]).toBe((d[c] + d[4 + c] + d[32 + c] + d[36 + c]) >> 2);
    expect([o[3], o[16], o[18]]).toEqual([255, 128, 255]);
  });

  it('takes members in place and reuses freed space', () => {
    const a = member(0, 300), b = member(50, 300), S = done(BatchStore.build([{ id: 'a', m: a }, { id: 'b', m: b }], 2048, 1e6, 0.5));
    const c = member(80, 90, 16);
    const w = S.insert('c', c)!;
    expect(w).toEqual({ slot: 2, fresh: true });
    const s = S.slots[2];
    expect(S.M.pos[s.at.v * 3]).toBe(81); expect(S.M.idx[s.at.i]).toBe(s.at.v); expect(S.M.misc[s.at.v * 4]).toBe(4);
    expect(S.M.relief!.data[(s.rect![1] * S.M.relief!.w + s.rect![0]) * 4]).toBe(c.relief!.data[0]);
    expect(S.insert('big', member(0, 3000))).toBeNull();
    S.release(1); expect(S.waste).toBeGreaterThan(0.4);
    expect(S.insert('b', member(50, 300))).toEqual({ slot: 1, fresh: false });
    S.release(1);
    expect(S.insert('d', member(10, 60, 32))).toEqual({ slot: 1, fresh: true });
    expect(S.M.idx[S.slots[1].at.i + 60]).toBe(0);
    expect(S.M.misc[(S.slots[1].at.v) * 4 + 1]).toBe(0);
  });
});
