import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { describe, expect, it } from 'vitest';
import type { WorldContext } from '../../core/world-types';
import { landmarkIndex } from '../../world/landmarks/_kit/api';
import { inflate, MAGIC, parseLandmarks, wantedMaps, type LandmarkFile } from './format';
import { landmarksFor, landmarkTracks, provideLandmarks } from './service';

const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('phone landmarks', () => {
  it('covers the five tracks with real landmarks', () => {
    expect(landmarkTracks().sort()).toEqual(['chinatown-sprint', 'marina-night', 'river-run', 'skyline-glide', 'supertree-loop']);
    for (const t of landmarkTracks()) {
      const s = landmarksFor(t);
      expect(s.ids.length).toBeGreaterThan(5);
      for (const c of s.clear) {
        expect(landmarkIndex.get(c.id), c.id).toBeTruthy();
        expect(c.footprint.length).toBeGreaterThan(0);
      }
    }
    expect(landmarksFor('marina-night').ids).toContain('marina-bay-sands');
    expect(landmarksFor('chinatown-sprint').ids).toContain('lau-pa-sat');
    expect(landmarksFor('supertree-loop').ids).toContain('supertrees');
    expect(landmarksFor('greybox').ids).toEqual([]);
  });

  it('follows the current race', () => {
    const map = new Map<string, unknown>();
    const ctx = { race: null, params: { raw: new URLSearchParams() }, services: { get: (k: string) => map.get(k), provide: (k: string, v: unknown) => map.set(k, v) } } as any;
    const svc = provideLandmarks(ctx as WorldContext);
    expect(map.get('phoneLandmarks')).toBe(svc);
    expect(svc.ids).toEqual([]);
    ctx.race = { track: { def: { id: 'river-run' } } };
    expect(svc.ids).toContain('uob-plaza');
    expect(svc.clear.length).toBe(svc.ids.length);
  });

  it('loads only the atlases the hour needs', () => {
    expect(wantedMaps(0)).toEqual({ day: true, night: false });
    expect(wantedMaps(1)).toEqual({ day: false, night: true });
    expect(wantedMaps(0.6)).toEqual({ day: true, night: true });
  });

  it('decodes a baked file', async () => {
    await MeshoptEncoder.ready;
    const v = new Uint16Array(18).map((_, i) => i * 100), n = new Int8Array(12).fill(60), i = new Uint32Array([0, 1, 2]);
    const u8 = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const parts = [MeshoptEncoder.encodeGltfBuffer(u8(v), 3, 12, 'ATTRIBUTES', 0), MeshoptEncoder.encodeGltfBuffer(u8(n), 3, 4, 'ATTRIBUTES', 0), MeshoptEncoder.encodeGltfBuffer(u8(i), 3, 4, 'TRIANGLES', 0)];
    const file: LandmarkFile = { track: 't', ids: ['a'], pages: [], tris: 1, chunks: [{ page: 0, min: [0, 0, 0], size: [1, 1, 1], max: [1, 1, 1], verts: 3, indices: 3,
      v: [0, parts[0].length], n: [parts[0].length, parts[1].length], i: [parts[0].length + parts[1].length, parts[2].length] }] };
    const json = Buffer.from(JSON.stringify(file)), head = Buffer.alloc(8 + Math.ceil(json.length / 4) * 4);
    head.writeUInt32LE(MAGIC, 0); head.writeUInt32LE(json.length, 4); json.copy(head, 8);
    const { chunks } = await parseLandmarks(await inflate(ab(gzipSync(Buffer.concat([head, ...parts])))));
    expect([...chunks[0].vertices]).toEqual([...v]);
    expect([...chunks[0].normals]).toEqual([...n]);
    expect(chunks[0].indices).toBeInstanceOf(Uint16Array);
    await expect(parseLandmarks(new ArrayBuffer(16))).rejects.toThrow();
  });

  it('keeps the supertree skyway to the trees alone', async () => {
    const f = 'public/__cursor/assets/phone/landmarks/supertree-loop.bin';
    if (!existsSync(f)) return;
    const { direct } = await parseLandmarks(await inflate(ab(readFileSync(f))));
    expect(direct.map((d) => d.set.set).sort()).toEqual(['grove', 'hall']);
    expect(direct.find((d) => d.set.set === 'hall')!.glass).toBeTruthy();
  });

  it('adds close-range frontages beside the road', async () => {
    for (const t of ['marina-night', 'skyline-glide', 'river-run', 'chinatown-sprint']) {
      const f = `public/__cursor/assets/phone/landmarks/${t}.bin`;
      if (!existsSync(f)) return;
      const { direct } = await parseLandmarks(await inflate(ab(readFileSync(f))));
      expect(direct.map((d) => d.set.set), t).toEqual(['front']);
    }
  });

  const dir = 'public/__cursor/assets/phone/landmarks';
  it.runIf(existsSync(dir))('keeps every track inside the budget', async () => {
    for (const t of landmarkTracks()) {
      const { file } = await parseLandmarks(await inflate(ab(readFileSync(`${dir}/${t}.bin`))));
      expect(file.ids).toEqual([...landmarksFor(t).ids]);
      expect(file.tris).toBeLessThanOrEqual(320000);
      expect(file.chunks.length).toBeLessThanOrEqual(40);
      for (const d of file.direct ?? []) for (const x of d.textures) expect(existsSync('public/__cursor/assets/' + x.path)).toBe(true);
      for (const p of file.pages) { expect(Math.max(p.w, p.h)).toBeLessThanOrEqual(2048); expect(existsSync('public/__cursor/assets/' + p.night)).toBe(true); }
    }
  });
});
