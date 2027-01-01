import { describe, expect, it } from 'vitest';
import { ATLAS_H, ATLAS_W, barkCorner, gatherAtlas, gatherUv } from '../dense/palmstands/atlas';
import { BARK, BOOTS, COCO, grow, LEAF, VF, type Kind } from '../dense/palmstands/grow';
import type { VergeBed, VergeKit } from '../dense/verges/lay';
import { fillTrim, GRID, moveChunk, planTrim } from '../dense/verges/trim';
import { decodeChannel, encodePair } from './bc4';
import { plainChain } from './chain';
import { leanMemory } from './flags';
import { indexArray, narrow } from './narrow';

let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

describe('lean vegetation memory', () => {
  it('switches off with ?vegmem=0', () => {
    expect(leanMemory(new URLSearchParams(''))).toBe(true);
    expect(leanMemory(new URLSearchParams('vegmem=0'))).toBe(false);
  });

  it('keeps each channel close and independent', () => {
    const w = 64, h = 40, px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const x = i % w, y = Math.floor(i / w);
      px[i * 4] = 60 + ((x * 3 + y * 2) % 120) + Math.floor(rnd() * 10);
      px[i * 4 + 3] = (x >> 1) % 3 ? 255 : x % 2 ? 0 : 128;
    }
    const enc = encodePair(px, w, h, 0, 3);
    expect(enc.length).toBe(w * h);
    const a = decodeChannel(enc, w, h, 2, 0), b = decodeChannel(enc, w, h, 2, 1);
    let se = 0;
    for (let i = 0; i < w * h; i++) { se += (a[i] - px[i * 4]) ** 2; expect(Math.abs(b[i] - px[i * 4 + 3])).toBeLessThanOrEqual(1); }
    expect(Math.sqrt(se / (w * h))).toBeLessThan(4);
  });

  it('averages mips without drifting brighter', () => {
    const n = 256, data = new Uint8Array(n * n * 4).map(() => 100 + Math.floor(rnd() * 4));
    const chain = plainChain({ w: n, h: n, data });
    expect(chain.length).toBe(9);
    const m = chain[5].data; let s = 0;
    for (const v of m) s += v;
    expect(Math.abs(s / m.length - 101.5)).toBeLessThan(0.6);
  });

  it('narrows vertex data and indices', () => {
    const src = [-100, 5, 300, 50, 25, 310, 0, 10, 305], q = narrow(src, 3, 4);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) expect(Math.abs(q.lo[k] + (q.data[i * 4 + k] / 65535) * q.span[k] - src[i * 3 + k])).toBeLessThan(0.002);
    expect(indexArray(1000, 6)).toBeInstanceOf(Uint16Array);
    expect(indexArray(70000, 6)).toBeInstanceOf(Uint32Array);
  });
});

describe('gathered palm atlas', () => {
  it('holds every leaf and bark the plants draw', () => {
    const uv: [number, number] = [0, 0];
    for (const kind of ['coconut', 'royal', 'hedge', 'strap'] as Kind[]) for (const d of grow(kind, 0).lods) for (let i = 0; i < d.length; i += VF * 4) {
      const k = d[i + 11];
      if (k === LEAF) {
        // A quad stays whole, so its corners move together.
        const a = [...gatherUv(d[i + 6], d[i + 7], uv)], b = gatherUv(d[i + VF * 3 + 6], d[i + VF * 3 + 7], uv);
        const du = (d[i + VF * 3 + 6] - d[i + 6]) * 2048, dv = (d[i + VF * 3 + 7] - d[i + 7]) * 2048;
        const mu = (b[0] - a[0]) * ATLAS_W, mv = (b[1] - a[1]) * ATLAS_H, s = mu / du;
        expect(Math.min(Math.abs(s - 1), Math.abs(s - 0.5))).toBeLessThan(0.01);
        expect(Math.abs(mv / dv - s)).toBeLessThan(0.01);
      } else if (k < 5) expect([BARK, COCO, BOOTS]).toContain(k);
    }
    expect(new Set([BARK, COCO, BOOTS].map((k) => barkCorner(k).join())).size).toBe(3);
  });

  it('copies texels to where the coordinates point', () => {
    const n = 2048, data = new Uint8Array(n * n * 4);
    // Mark one texel inside the shrub cell, painted at (1900, 1400) from the top.
    data.set([10, 20, 30, 255], ((n - 1 - 1400) * n + 1900) * 4);
    const [top] = gatherAtlas([{ w: n, h: n, data }]);
    const [u, v] = gatherUv(1900.5 / n, 1 - 1400.5 / n, [0, 0]);
    const o = (Math.floor(v * ATLAS_H) * ATLAS_W + Math.floor(u * ATLAS_W)) * 4;
    expect([...top.data.subarray(o, o + 4)]).toEqual([10, 20, 30, 255]);
  });
});

describe('trimmed verge atlas', () => {
  const W = 256, H = 128;
  const kit = (): VergeKit => {
    const bin = new ArrayBuffer(128), dv = new DataView(bin);
    [[0.55, 0.2], [0.9, 0.2], [0.55, 0.8]].forEach(([u, v], i) => {
      dv.setInt16(i * 20, i === 1 ? 8192 : 0, true); dv.setInt16(i * 20 + 2, i === 2 ? 8192 : 0, true); dv.setUint8(i * 20 + 6, 2);
      dv.setUint16(i * 20 + 12, Math.round(u * 65535), true); dv.setUint16(i * 20 + 14, Math.round(v * 65535), true);
    });
    new Uint16Array(bin, 64, 3).set([0, 1, 2]);
    const cell = (layer: number, rect: [number, number, number, number]) => ({ layer, rect, aspect: 1, body: 1, fill: 1 });
    const view = { cell: 'far', box: [0, 0, 1, 1] as [number, number, number, number], vis: 1 };
    return { bin, man: { size: [W, H], layers: 4, cells: { mulch: cell(0, [0, 1, 1, 0]), unused: cell(1, [0.1, 0.8, 0.4, 0.2]), leaf: cell(2, [0.55, 0.8, 0.9, 0.2]), far: cell(3, [0.1, 0.8, 0.4, 0.2]) },
      clumps: { a: { size: [2, 1, 1], v: [{ lods: [[0, 3, 64, 3]], top: 1, f: view, s: view }] } } } };
  };
  const beds = [{ rows: [{ f: ['a'], h: 1 }] }] as unknown as VergeBed[];

  it('keeps the used cells and moves their texels with them', () => {
    const plan = planTrim(kit(), beds)!;
    expect(plan.cells[1]).toEqual([]);
    expect(plan.count).toEqual([1, 2]);
    const px = new Uint8Array(W * H * 4 * 4);
    for (let i = 0; i < W * H * 4; i++) px.set([i % W, Math.floor(i / W) % H, Math.floor(i / (W * H)) * 50, 255], i * 4);
    const { sets, coarse } = fillTrim(plan, px);
    expect(coarse[0].width).toBe(W / 16);
    const uv = new Float32Array([0.6, 0.3, 2, 0.8, 0.3, 2, 0.6, 0.7, 2]), { move: m, parts } = moveChunk(plan, uv, new Uint32Array([0, 1, 2]));
    expect(parts[0].length).toBe(3);
    const x = Math.floor(uv[0] * W) + m[0] * GRID, y = Math.floor(uv[1] * H) + m[1] * GRID, o = (y * W + x) * 4;
    expect([...sets[0][0].data.subarray(o, o + 3)]).toEqual([Math.floor(0.6 * W), Math.floor(0.3 * H), 100]);
  });

  it('gives up on geometry outside every cell', () => {
    const k = kit(); delete k.man.cells.leaf;
    expect(planTrim(k, beds)).toBeNull();
  });
});
