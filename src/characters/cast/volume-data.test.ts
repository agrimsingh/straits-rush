import { deflateRawSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { decodeVolumes, STRIDE } from './volume-data';

function planes(rows: number[][]) {
  const cols = rows[0]!.length, lo: number[] = [], hi: number[] = [];
  for (let c = 0; c < cols; c++) rows.forEach((r, i) => { const d = (r[c]! - (i ? rows[i - 1]![c]! : 0)) & 0xffff; lo.push(d & 255); hi.push(d >> 8); });
  return [...lo, ...hi];
}

it('decodes delta-coded spectator geometry', async () => {
  const raw = Uint8Array.from([
    ...planes([[250, 500, -100, 0], [200, 850, -50, -100], [0, 0, 0, 50]]),
    ...planes([[400, 800], [0, 400], [800, 0]]),
    ...planes([[2], [0], [1]]),
    31, 0, 0, 0, 31, 0, 0, 0, -31, 31, 31, 31,
  ]);
  const z = deflateRawSync(raw), buf = z.buffer.slice(z.byteOffset, z.byteOffset + z.length) as ArrayBuffer;
  const { src, idx } = await decodeVolumes(buf, 3, 3, [200, 200]);
  expect([...idx]).toEqual([2, 0, 1]);
  expect([...src.subarray(STRIDE, STRIDE + 10)].map((v) => +v.toFixed(3))).toEqual([0.4, 1.7, -0.1, -1, 0, 1, 0, 1, 0, 0.5]);
  await expect(decodeVolumes(buf, 4, 3, [200, 200])).rejects.toThrow();
});
