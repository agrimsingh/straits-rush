import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodePng } from '../../../../scripts/assets/image.mjs';
import { HeroMesh, LOCAL, frameOn } from './api';
import type { HeroSurface, HeroWindow } from './api';
import { decodeLod } from './decode';
import type { Decoded } from './decode';
import { applyExtra, extraGrid, extraTable, transmitIndices } from './finish-extra';
import type { HeroFinish } from './reflections';
import { FINISH_ATLAS_GLSL, FINISH_GLSL, finishGlsl } from './reflections-glsl';
import { countSamplers } from './sampler-limit';
import { sculptAtlas, sculptLod } from './sculpt/bake';
import { patchSculpt, sculptSetup } from './sculpt/runtime';
import { buildAtlas } from './tools/atlas';
import type { AtlasInfo } from './tools/atlas';
import { bakeLod } from './tools/bake';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

const f = frameOn([0, 0], [40, 0]);
let info: AtlasInfo;

async function bake(m: HeroMesh, finish?: HeroFinish, sculpt = false, lod = 0) {
  sculptLod(sculpt, lod > 0);
  try {
    const b = bakeLod(m, lod, new Lighter(soup(m), [], 0, 4), 0, null, sculpt ? info : null, finish).data;
    return await decodeLod(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, [0, 0, 0]);
  } finally { sculptLod(false); }
}
/** One 2 m quad per surface, side by side. */
function walls(...list: HeroSurface[]) {
  const m = new HeroMesh();
  list.forEach((s, i) => { m.use(s); m.rect(f, i * 2, 0, i * 2 + 2, 2); });
  return m;
}
function panes(...list: Partial<HeroWindow>[]) {
  const m = new HeroMesh();
  list.forEach((w, i) => m.pane(f, 0, 0, 2, 2, 0, { room: 'hotel', lit: 0, seed: 7, ...w }));
  return m;
}
const slot = (d: Decoded, i: number) => Array.from(d.table.slice(i * 24, i * 24 + 24));
/** The table as the finish shader sees it. */
function gpu(d: Decoded) {
  const x = extraTable(sculptSetup(d.table, d.header.sculpt).table, d.header.finishExtra), a = x.table.slice();
  applyExtra(a, d.header.finishExtra!, x.base);
  return a;
}

beforeAll(async () => {
  await MeshoptEncoder.ready;
  const dir = mkdtempSync(join(tmpdir(), 'surface-')), png = join(dir, 'a.png'), man = join(dir, 'sculpt.json');
  writeFileSync(png, encodePng({ width: 8, height: 8, data: new Uint8Array(256).fill(200) }));
  const t = { rect: [0, 0, 0.5, 0.5], size: [2, 1] };
  writeFileSync(man, JSON.stringify({ albedo: png, normal: png, orm: png, tiles: { t, rep: { ...t, repeat: true }, lit: { ...t, glowMask: 'lit' } } }));
  info = buildAtlas(sculptAtlas({ id: 'x', replaces: [], sculpt: man, build() {} })!).info;
});
afterAll(() => { sculptAtlas({ id: 'x', replaces: [], build() {} }); });

describe('finish.combine', () => {
  const stone: HeroSurface = { mat: 'limestone', bounce: 0.5, joints: [1, 2, 0.02, 0.5] };

  it('leaves existing surfaces as they were', async () => {
    const d = await bake(walls(stone, { mat: 'plaster', sculpt: 't', glow: 1, wash: [3, 2] }), {}, true);
    expect(d.header.finishExtra).toBeUndefined();
    expect(slot(d, 1).slice(20)).toEqual([1, 0, 0, 0]);
  });

  it('keeps joints and wash beside sculpt bounce', async () => {
    const d = await bake(walls(stone, { mat: 'limestone', bounce: 0.5, glow: 0.3, wash: [3, 2] }, { mat: 'limestone', bounce: 0.5 }), { combine: true }, true);
    expect(d.header.finishExtra!.surf).toEqual([1, 1, 2, 25020, 3, 0, 0, 2, 0, 3, 2, 0, 0, 0]);
    expect(d.header.sculpt!.desc[0][11]).toBe(0.5);
    const a = gpu(d), at = a[24 + 16] - 1;
    expect(slot(d, 1)[20]).toBe(1);
    expect(at).toBe(d.header.nslots + 1);
    expect(Array.from(a.slice(at * 24, at * 24 + 4))).toEqual([1, 2, 25020, 3]);
  });

  it('applies wash to sculpt tiles, also at LOD1', async () => {
    const m = walls({ mat: 'plaster', sculpt: 't', glow: 0.3, wash: [10, 6], bounce: 0.4 }, { mat: 'plaster', sculpt: 't', glow: 0.3, wash: [20, 6], bounce: 0.4 });
    expect((await bake(m, { combine: true }, true)).header.finishExtra!.surf).toEqual([1, 0, 0, 0, 0, 10, 6, 2, 0, 0, 0, 0, 20, 6]);
    expect((await bake(m, { combine: true }, true, 1)).header.finishExtra!.surf!.slice(0, 7)).toEqual([1, 0, 10, 6, 0, 0, 0]);
  });

  it('applies wash beside joints without sculpt', async () => {
    const d = await bake(walls({ ...stone, glow: 0.3, wash: [3, 2] }, stone), { combine: true });
    expect(d.header.finishExtra!.surf).toEqual([1, 1, 2, 25020, 3 + 8 * 25, 3, 2]);
  });

  it('finds combined mullions', async () => {
    const d = await bake(walls({ mat: 'paint', bounce: 0.2, mullion: true }), { combine: true, mullions: true }, true);
    expect(extraGrid(d.header.finishExtra)).toBe(true);
  });
});

describe('per-window see', () => {
  it('gives each value its own slot', async () => {
    const d = await bake(panes({}, { see: 0.2 }, { see: 1.5, bars: [2, 3] }, { see: 9 }), {});
    expect(d.header.finishExtra!.see).toEqual([2, 0.2, 3, 1.5, 4, 4]);
    const a = gpu(d);
    expect(a[2 * 24 + 17]).toBe(1024 * 11);
    expect(a[3 * 24 + 17]).toBe(3 + 1024 * 76);
    expect(slot(d, 3)[17]).toBe(3);
  });

  it('follows placement overrides and needs finish', async () => {
    const m = new HeroMesh(), mod = m.module('w', (q) => q.pane(LOCAL, 0, 0, 2, 2, 0, { room: 'office', lit: 0 }));
    m.place(mod, f, 0, 0, 0, { win: { see: 0.5 } });
    expect((await bake(m, {})).header.finishExtra!.see![1]).toBe(0.5);
    expect((await bake(m)).header.finishExtra).toBeUndefined();
  });
});

describe('transmission tint', () => {
  it('selects only the tinted panes', async () => {
    const d = await bake(walls({ mat: 'glass-clear' }, { mat: 'glass-clear', transmit: '#80c0a0' }, { mat: 'paint', transmit: '#80c0a0' }), {});
    expect(d.header.finishExtra!.transmit).toEqual([2, 0x80c0a0]);
    expect(gpu(d)[2 * 24 + 14]).toBe(0x80c0a0);
    const idx = transmitIndices(d.clear, d.misc, d.header.finishExtra!);
    expect(idx).toHaveLength(6);
    expect(d.misc[idx[0] * 4]).toBe(2);
  });
});

describe('sculpt tiles', () => {
  const span = (d: Decoded) => {
    const u: number[] = [], v: number[] = [];
    for (let i = 0; i < d.uv.length; i += 2) { u.push(d.uv[i] * 2); v.push(d.uv[i + 1] * 2); }
    return [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)].map((x) => +x.toFixed(3));
  };

  it('repeat along the UVs of a quad', async () => {
    const m = new HeroMesh(); m.use({ mat: 'timber', sculpt: 'rep' }); m.rect(f, 4, 0, 10, 3);
    const d = await bake(m, undefined, true);
    expect(d.header.sculpt!.desc[0][7]).toBe(12);
    expect(span(d)).toEqual([2, 5, 0, 3]);
  });

  it('repeat on one axis of a swept mesh', async () => {
    const m = new HeroMesh(); m.use({ mat: 'timber', sculpt: { tile: 't', repeat: 'v', scale: 2 } });
    const pos = [0, 1, 2].flatMap((i) => [[0, i * 3, 0], [2, i * 3, 0]] as [number, number, number][]);
    m.raw(pos, pos.map(() => [0, 0, 1]), pos.map((p) => [p[0] / 2, p[1]]), [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    const d = await bake(m, undefined, true);
    expect(d.header.sculpt!.desc[0][7]).toBe(8);
    expect(span(d)).toEqual([0, 1, 0, 3]);
  });

  it('mark a textured glow mask', async () => {
    const d = await bake(walls({ mat: 'plaster', sculpt: 'lit', glow: 1 }), undefined, true);
    expect(d.header.sculpt!.desc[0].slice(7, 9)).toEqual([16, 0.6]);
  });
});

it('adds no sampler or varying to the shaders', () => {
  const count = (s: string) => (s.match(/varying /g) ?? []).length;
  const G = FINISH_ATLAS_GLSL, p = patchSculpt(G.vertPars + G.vertMain, G.pars + G.main + G.phys + G.ao);
  expect(count(FINISH_GLSL.vertPars)).toBe(14);
  expect(count(p.v)).toBe(18);
  expect(countSamplers(G.pars + G.main + G.ao)).toBe(12);
  for (const S of [FINISH_GLSL, finishGlsl(true, true)]) { expect(S.main).toContain('fSee'); expect(S.clearLate).toContain('vS3.z'); }
});
