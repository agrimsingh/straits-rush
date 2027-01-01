import { describe, expect, it } from 'vitest';
import { parseParams } from '../../core/params';
import type { QualityTier } from '../../core/quality';
import {
  CACHE_KEY, CACHE_TTL_MS, cacheKey, classifyDevice, classifyGpu, featureGate, fuseScore, loadCache, loadPrefs,
  preselectQuality, PREFS_KEY, resolveQuality, SAFARI_CAP, saveCache, savePrefs, selectStartupQuality, type GpuVendor, type KeyValueStore,
} from './index';

const d3d = (v: string, n: string) => `ANGLE (${v}, ${n} (0x00002520) Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const metal = (n: string) => `ANGLE (Apple, ANGLE Metal Renderer: ${n}, Unspecified Version)`;

/** [renderer string, vendor, expected tier at 1080p on a well-equipped desktop] */
const GPU_TABLE: [string, GpuVendor, QualityTier][] = [
  [metal('Apple M1'), 'apple', 'medium'],
  [metal('Apple M2'), 'apple', 'medium'],
  [metal('Apple M3'), 'apple', 'medium'],
  [metal('Apple M4'), 'apple', 'medium'],
  [metal('Apple M2 Pro'), 'apple', 'medium'],
  [metal('Apple M3 Pro'), 'apple', 'medium'],
  [metal('Apple M4 Pro'), 'apple', 'high'],
  [metal('Apple M3 Max'), 'apple', 'high'],
  [metal('Apple M4 Max'), 'apple', 'ultra'],
  [metal('Apple M2 Ultra'), 'apple', 'ultra'],
  [metal('Apple Paravirtual device'), 'apple', 'medium'],
  ['Apple GPU', 'apple', 'medium'],
  ['Apple A14 GPU', 'apple', 'low'],
  [d3d('Intel', 'Intel(R) UHD Graphics 620'), 'intel', 'low'],
  [d3d('Intel', 'Intel(R) HD Graphics 4000'), 'intel', 'low'],
  [d3d('Intel', 'Intel(R) Iris(R) Xe Graphics'), 'intel', 'low'],
  [d3d('Intel', 'Intel(R) Iris(R) Plus Graphics'), 'intel', 'low'],
  ['Mesa Intel(R) Xe Graphics (TGL GT2)', 'intel', 'low'],
  [d3d('Intel', 'Intel(R) Arc(TM) Graphics'), 'intel', 'medium'],
  [d3d('Intel', 'Intel(R) Arc(TM) 140V GPU (16GB)'), 'intel', 'medium'],
  [d3d('Intel', 'Intel(R) Arc(TM) A370M Graphics'), 'intel', 'medium'],
  [d3d('Intel', 'Intel(R) Arc(TM) A750 Graphics'), 'intel', 'high'],
  [d3d('Intel', 'Intel(R) Arc(TM) B390 GPU'), 'intel', 'medium'],
  [d3d('Intel', 'Intel(R) Arc(TM) B370 GPU'), 'intel', 'medium'],
  ['Mesa Intel(R) Arc(tm) B390 (PTL)', 'intel', 'medium'],
  [d3d('Intel', 'Intel(R) Arc(TM) B570 Graphics'), 'intel', 'high'],
  [d3d('Intel', 'Intel(R) Arc(TM) B580 Graphics'), 'intel', 'high'],
  [d3d('AMD', 'AMD Radeon(TM) Graphics'), 'amd', 'medium'],
  [d3d('AMD', 'AMD Radeon(TM) Vega 8 Graphics'), 'amd', 'low'],
  [d3d('AMD', 'AMD Radeon(TM) RX Vega 10 Graphics'), 'amd', 'low'],
  [d3d('AMD', 'AMD Radeon(TM) RX Vega 11 Graphics'), 'amd', 'low'],
  [d3d('AMD', 'Radeon RX Vega'), 'amd', 'medium'],
  ['AMD Radeon RX Vega 56', 'amd', 'medium'],
  ['AMD Radeon RX Vega 64', 'amd', 'medium'],
  ['AMD Radeon RX Vega (vega10, LLVM 15.0.7, DRM 3.49, 6.1.0)', 'amd', 'medium'],
  [d3d('AMD', 'AMD Radeon 660M'), 'amd', 'low'],
  [d3d('AMD', 'AMD Radeon(TM) 780M'), 'amd', 'medium'],
  [d3d('AMD', 'AMD Radeon 890M Graphics'), 'amd', 'medium'],
  ['AMD Radeon Graphics (radeonsi, renoir, ACO, DRM 3.57)', 'amd', 'low'],
  ['AMD Radeon 760M (radeonsi, gfx1103_r1, LLVM 17)', 'amd', 'medium'],
  [d3d('AMD', 'Radeon RX 580 Series'), 'amd', 'medium'],
  [d3d('AMD', 'AMD Radeon RX 6600 XT'), 'amd', 'high'],
  [d3d('AMD', 'AMD Radeon RX 7600M XT'), 'amd', 'high'],
  [d3d('AMD', 'AMD Radeon RX 6800 XT'), 'amd', 'ultra'],
  [d3d('AMD', 'AMD Radeon RX 9070 XT'), 'amd', 'ultra'],
  [d3d('NVIDIA', 'NVIDIA GeForce MX450'), 'nvidia', 'low'],
  [d3d('NVIDIA', 'NVIDIA GeForce GT 1030'), 'nvidia', 'low'],
  [d3d('NVIDIA', 'NVIDIA GeForce GTX 1050 Ti'), 'nvidia', 'medium'],
  [d3d('NVIDIA', 'NVIDIA GeForce GTX 1650'), 'nvidia', 'medium'],
  [d3d('NVIDIA', 'NVIDIA GeForce RTX 3060 Laptop GPU'), 'nvidia', 'medium'],
  [d3d('NVIDIA', 'NVIDIA GeForce RTX 4050 Laptop GPU'), 'nvidia', 'medium'],
  [d3d('NVIDIA', 'NVIDIA GeForce RTX 3060'), 'nvidia', 'high'],
  [d3d('NVIDIA', 'NVIDIA GeForce RTX 4070 Laptop GPU'), 'nvidia', 'high'],
  [d3d('NVIDIA', 'NVIDIA GeForce RTX 4090'), 'nvidia', 'ultra'],
  ['NVIDIA GeForce RTX 5070 Ti/PCIe/SSE2', 'nvidia', 'ultra'],
  ['ANGLE (NVIDIA, Vulkan 1.3.277 (NVIDIA NVIDIA GeForce RTX 3070 (0x00002484)), NVIDIA)', 'nvidia', 'high'],
  [d3d('Qualcomm', 'Qualcomm(R) Adreno(TM) X1-85 GPU'), 'qualcomm', 'medium'],
  [d3d('Qualcomm', 'Qualcomm(R) Adreno(TM) X1-45 GPU'), 'qualcomm', 'low'],
  ['Adreno (TM) 650', 'qualcomm', 'low'],
  ['ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 'qualcomm', 'low'],
  ['Adreno (TM) 830', 'qualcomm', 'medium'],
  ['Mali-G57 MC2', 'arm', 'low'],
  ['Mali-G710 MC10', 'arm', 'low'],
  ['Samsung Xclipse 940', 'samsung', 'low'],
  ['PowerVR Rogue GE8320', 'imgtec', 'low'],
  ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'software', 'low'],
  ['llvmpipe (LLVM 15.0.7, 256 bits)', 'software', 'low'],
  [d3d('Microsoft', 'Microsoft Basic Render Driver'), 'software', 'low'],
  ['SVGA3D; build: RELEASE;', 'virtual', 'low'],
  ['WebKit WebGL', 'unknown', 'medium'],
];

const desk = { width: 1920, height: 1080, dpr: 1, cores: 8, memoryGB: 8 };
const mem = (): KeyValueStore & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('GPU classification', () => {
  it.each(GPU_TABLE)('%s', (renderer, vendor, tier) => {
    const c = classifyDevice({ renderer, ...desk });
    expect([c.gpu.vendor, c.tier]).toEqual([vendor, tier]);
  });

  it('caps by RAM, cores, pixels and form factor', () => {
    const renderer = 'NVIDIA GeForce RTX 4080';
    expect(classifyDevice({ renderer, ...desk }).tier).toBe('ultra');
    expect(classifyDevice({ renderer, ...desk, memoryGB: 4 }).tier).toBe('low');
    expect(classifyDevice({ renderer, ...desk, memoryGB: 2 }).tier).toBe('low');
    expect(classifyDevice({ renderer, ...desk, cores: 4 }).tier).toBe('medium');
    expect(classifyDevice({ renderer: 'Radeon 780M', ...desk, width: 3840, height: 2160 })).toMatchObject({ tier: 'medium', caps: [] });
    expect(classifyDevice({ renderer: 'Apple M4 Pro', width: 1728, height: 1117, dpr: 2, cores: 12 }).tier).toBe('high');
    expect(classifyDevice({ renderer: 'Apple GPU', mobile: true, probeScore: 0.5 }).tier).toBe('low');
    expect(classifyDevice({ renderer: 'Apple M4', mobile: true }).tier).toBe('low');
  });

  it('treats RX Vega 10/11 and Arc B3x0 as integrated and keeps their discrete namesakes', () => {
    for (const r of ['AMD Radeon(TM) RX Vega 10 Graphics', 'AMD Radeon(TM) RX Vega 11 Graphics']) {
      expect(classifyGpu(r)).toMatchObject({ kind: 'integrated', score: classifyGpu('AMD Radeon Vega 8 Graphics').score });
      expect(classifyDevice({ renderer: r, ...desk, probeScore: 6 }).tier).toBe('low');
    }
    for (const r of ['Intel(R) Arc(TM) B390 GPU', 'Intel(R) Arc(TM) B370 GPU']) {
      expect(classifyGpu(r).kind).toBe('integrated');
      for (const probeScore of [undefined, 0.5, 2, 8]) expect(classifyDevice({ renderer: r, ...desk, probeScore }).tier).toBe('medium');
    }
    for (const r of ['Radeon RX Vega', 'Radeon RX Vega 56', 'Radeon RX Vega 64', 'Radeon RX Vega (VEGA10, DRM 3.27.0, 4.20.0, LLVM 8.0.0)']) expect(classifyGpu(r)).toMatchObject({ kind: 'discrete', score: 2.3 });
    for (const r of ['Intel(R) Arc(TM) B570 Graphics', 'Intel(R) Arc(TM) B580 Graphics']) expect(classifyGpu(r)).toMatchObject({ kind: 'discrete', score: 3.6 });
  });

  it('caps 4 GB of RAM at low and leaves 8 GB open', () => {
    for (const renderer of ['NVIDIA GeForce RTX 4080', 'WebKit WebGL', '']) {
      for (const probeScore of [undefined, 6]) expect(classifyDevice({ renderer, ...desk, memoryGB: 4, probeScore })).toMatchObject({ tier: 'low', cap: 'low', caps: expect.arrayContaining(['ram<=low']) });
    }
    expect(classifyDevice({ renderer: 'NVIDIA GeForce RTX 4080', ...desk, memoryGB: 8 })).toMatchObject({ tier: 'ultra', cap: 'ultra', caps: [] });
  });

  it('caps WebKit without a memory figure', () => {
    const safari = { renderer: 'Apple GPU', vendor: 'Apple Inc.', width: 1512, height: 982, dpr: 2, webkit: true };
    for (const cores of [4, 8]) for (const probeScore of [undefined, 1.9, 3, 8]) {
      expect(classifyDevice({ ...safari, cores, probeScore })).toMatchObject({ tier: SAFARI_CAP, cap: SAFARI_CAP, caps: expect.arrayContaining([`safari<=${SAFARI_CAP}`]) });
    }
    // Firefox and Chrome on the same Mac report no WebKit.
    expect(classifyDevice({ ...safari, webkit: false, cores: 8, probeScore: 3 })).toMatchObject({ tier: 'high', caps: [] });
    expect(classifyDevice({ ...safari, renderer: metal('Apple M4 Max'), webkit: false, cores: 8, memoryGB: 8 })).toMatchObject({ tier: 'ultra', caps: [] });
  });

  it('caps phones and tablets at low, also without a probe', () => {
    for (const renderer of ['Apple GPU', 'Apple M4', 'Adreno (TM) 830', 'Immortalis-G925', '']) {
      for (const probeScore of [undefined, 0, 6]) expect(classifyDevice({ renderer, mobile: true, cores: 8, probeScore })).toMatchObject({ tier: 'low', cap: 'low', caps: expect.arrayContaining(['mobile<=low']) });
    }
  });

  it('leaves desktops with a mobile-class GPU as they were', () => {
    expect(classifyDevice({ renderer: 'Adreno (TM) 830', ...desk, mobile: false })).toMatchObject({ tier: 'medium', cap: 'medium', caps: ['mobile<=medium'] });
    expect(classifyDevice({ renderer: d3d('Qualcomm', 'Qualcomm(R) Adreno(TM) X1-85 GPU'), ...desk, mobile: false })).toMatchObject({ tier: 'medium', caps: [] });
  });

  it('trusts the probe for masked strings and tempers it for known ones', () => {
    expect(classifyDevice({ renderer: 'Apple GPU', ...desk, probeScore: 6 }).tier).toBe('ultra');
    expect(fuseScore(classifyGpu('Apple M2'), 100)).toBeLessThan(1.3);
    expect(fuseScore(classifyGpu('llvmpipe'), 3)).toBeLessThan(0.1);
    expect(classifyGpu('').vendor).toBe('unknown');
  });
});

describe('gating and persistence', () => {
  const gate = (q: string, wd = false, k: 'autoq' | 'dynres' = 'dynres') => featureGate(parseParams(q), k, wd).on;
  it('stays off for evaluation and automation', () => {
    expect(gate('')).toBe(true);
    expect(gate('autoplay=1')).toBe(true);
    for (const q of ['manual=1', 'capture=1', 'cam=0,0,0,1,1,1', 'view=x', 'sandbox=x', 'scene=x', 'perf=bench', 'dynres=0']) expect(gate(q)).toBe(false);
    expect(gate('capture=1&dynres=1')).toBe(false);
    expect(gate('', true)).toBe(false);
    expect(gate('dynres=1', true)).toBe(true);
    expect(gate('autoq=1', true, 'autoq')).toBe(true);
    expect(gate('autoq=0', false, 'autoq')).toBe(false);
  });

  it('orders url > saved > auto and detects only when needed', () => {
    let n = 0; const detect = () => { n++; return { tier: 'high' as const, cached: false }; };
    expect(resolveQuality({ url: 'low', saved: 'ultra', auto: true, detect })).toMatchObject({ tier: 'low', source: 'url', mode: 'manual' });
    expect(resolveQuality({ saved: 'ultra', auto: true, detect }).source).toBe('saved');
    expect(n).toBe(0);
    expect(resolveQuality({ saved: 'auto', auto: true, detect })).toMatchObject({ tier: 'high', mode: 'auto' });
    const s = mem(); savePrefs(s, { quality: 'ultra' });
    expect(selectStartupQuality(parseParams('autoq=0'), 'medium', { store: s, webdriver: false }).tier).toBe('ultra');
    expect(selectStartupQuality(parseParams('manual=1'), 'medium', { store: s, webdriver: false })).toMatchObject({ tier: 'medium', active: false });
    expect(preselectQuality(parseParams('manual=1'))).toBeUndefined();
  });

  it('round-trips and expires stored data', () => {
    const s = mem(), key = cacheKey({ renderer: 'x', cores: 8 });
    saveCache(s, { key, at: 1000, tier: 'medium', detected: 'high', score: 2 });
    expect(loadCache(s, key, 2000)?.tier).toBe('medium');
    expect(loadCache(s, 'other', 2000)).toBeNull();
    expect(loadCache(s, key, 1000 + CACHE_TTL_MS + 1)).toBeNull();
    s.setItem(CACHE_KEY, '{bad'); s.setItem(PREFS_KEY, '{"quality":"epic","dynres":false}');
    expect(loadCache(s, key, 2000)).toBeNull();
    expect(loadPrefs(s)).toEqual({ dynres: false });
    savePrefs({ getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); }, removeItem() {} }, { dynres: true });
  });
});

it('honours the quality saved by the settings UI on menu routes', () => {
  const s = mem();
  s.setItem('straits-rush.settings', JSON.stringify({ quality: 'low' }));
  const env = { store: s, webdriver: false };
  expect(selectStartupQuality(parseParams(''), 'medium', env)).toMatchObject({ tier: 'low', source: 'saved' });
  expect(selectStartupQuality(parseParams('quality=high'), 'medium', env).tier).toBe('high');
  expect(selectStartupQuality(parseParams('autoplay=1'), 'medium', env).source).not.toBe('saved');
});
