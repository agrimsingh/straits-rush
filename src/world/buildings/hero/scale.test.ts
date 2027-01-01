import { beforeAll, describe, expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { createBuildingIndex } from '../api';
import { buildBlock } from '../core/build';
import { packRing } from '../core/data';
import { orient } from '../core/geom';
import type { Vec2 } from '../core/types';
import { REGISTRY } from '../registry';
import { HeroMesh, SIDES, frameOn } from './api';
import { atlasUnused, mergeMembers } from './batch';
import { applyHeroCollision } from './catalogue';
import { decodeLod } from './decode';
import type { HeroEntry } from './format';
import { FRAG_PARS } from './glsl';
import { heroBudget, heroReach, planLods } from './plan';
import type { Candidate } from './plan';
import { bakeLod } from './tools/bake';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const entry = (x: number, z: number, h: number): HeroEntry => ({ id: `h${x}_${z}`, replaces: [], min: [x, 0, z], max: [x + 20, h, z + 20], ground: 0, lights: [], lods: [60000, 8000, 1500].map((tris) => ({ file: '', tris, bytes: 0 })) });
const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const bake = async (m: HeroMesh, o: [number, number, number] = [0, 0, 0]) => decodeLod(ab(bakeLod(m, 0, new Lighter(soup(m), [], -1, 16), 0, null).data), o);

describe('hero scaling', () => {
  beforeAll(() => MeshoptEncoder.ready);

  it('keeps hundreds of heroes inside the budgets', () => {
    const B = heroBudget(1), list: Candidate[] = [];
    for (let i = 0; i < 400; i++) {
      const e = entry((i % 20) * 60 - 600, Math.floor(i / 20) * 60 - 600, i % 5 ? 15 : 150);
      list.push({ d: Math.hypot(e.min[0], e.min[2]), tris: e.lods.map((l) => l.tris), reach: heroReach(e, 'medium'), prev: -1 });
    }
    const plan = planLods(list, B), sum = (f: (w: number) => boolean) => plan.reduce((s, w, i) => s + (w >= 0 && f(w) ? list[i].tris[w] : 0), 0);
    expect(sum((w) => w === 0)).toBeLessThanOrEqual(B.near * 1.5);
    expect(sum((w) => w === 1)).toBeLessThanOrEqual(B.mid);
    expect(sum(() => true)).toBeLessThanOrEqual(B.total);
    expect(plan.filter((w) => w >= 0).length).toBeLessThanOrEqual(B.farCount!);
    expect(plan.filter((w) => w === 0).length).toBeGreaterThan(5);
  });

  it('culls low buildings sooner than towers', () => {
    const c = (h: number, d: number) => ({ d, tris: [1000, 100, 10], reach: heroReach(entry(0, 0, h), 'medium'), prev: -1 });
    expect(planLods([c(10, 1000), c(150, 1000), c(150, 5000)], heroBudget(1))).toEqual([-1, 2, -1]);
  });

  it('merges members and remaps slots and relief', async () => {
    const mk = async (x: number) => { const m = new HeroMesh(); m.use('granite'); m.prism(rect(x, 0, 10, 10), 0, 10); const d = await bake(m, [x, 0, 0]); for (let i = 0; i < d.misc.length; i += 4) { d.misc[i + 1] = 30000; d.misc[i + 2] = 30000; } return { d, idx: d.idx, clear: d.clear, relief: { w: 64, h: 32, data: new Uint8Array(64 * 32 * 4).fill(200) }, ground: 3, top: 13 }; };
    const a = await mk(0), b = await mk(100), M = mergeMembers([a, b]);
    const nv = a.d.pos.length / 3;
    expect(M.idx.length).toBe(a.idx.length + b.idx.length);
    expect(M.pos[nv * 3]).toBeCloseTo(b.d.pos[0] + 100);
    expect(M.misc[nv * 4]).toBe(b.d.misc[0] + a.d.header.nslots);
    expect(M.table[M.misc[nv * 4] * 24 + 17]).toBe(13);
    expect(Math.max(...M.idx)).toBeLessThan(M.pos.length / 3);
    const wide = { w: 2048, h: 64, data: new Uint8Array(2048 * 64 * 4).fill(200) };
    expect(mergeMembers([{ ...a, relief: wide }, { ...b, relief: wide }], 1024).relief!.w).toBeLessThanOrEqual(1024);
  });

  it('spots LODs that never sample their atlas', async () => {
    const m = new HeroMesh(), f = frameOn([0, 0], [4, 0]);
    m.use('granite'); m.rect(f, 0, 0, 4, 4); m.pane(f, 0, 4, 4, 8, 0, { room: 'office', lit: 0.5, cell: [2, 2] });
    const d = await bake(m), e = entry(0, 0, 10);
    const slots = Array.from({ length: d.header.nslots }, (_, i) => i * 24);
    expect(slots.some((s) => d.table[s + 3] > 199.5 && d.table[s + 15] > 0.5)).toBe(true);
    expect(atlasUnused(e, d)).toBe(true);
    expect(atlasUnused(e, { ...d, header: { ...d.header, sculpt: { desc: [] } } })).toBe(false);
    expect(atlasUnused(e, { ...d, header: { ...d.header, traced: { desc: [], look: [0, 0, 1, 0] } } })).toBe(false);
    expect(atlasUnused({ ...e, photoGlaze: { bytes: 0, styles: [] } }, { ...d, header: { ...d.header, photoGlaze: [1, 2] } })).toBe(false);
    const t = d.table.slice(); t[slots.find((s) => t[s + 3] < 199.5)! + 15] = 1;
    expect(atlasUnused(e, { ...d, table: t })).toBe(false);
  });

  it('borrows the city reflection helpers', () => { expect(FRAG_PARS).toContain('vec4 bTowers('); expect(FRAG_PARS).toContain('float bRes('); });

  it('lights closed shells and vertices buried behind a moulding', async () => {
    const m = new HeroMesh(); m.cyl(0, 0, 0.4, 2, 8, 16);
    const d = await bake(m); let lo = 255; for (let i = 3; i < d.light.length; i += 4) lo = Math.min(lo, d.light[i]);
    expect(lo).toBeGreaterThan(200);
    const w = new HeroMesh(), f = frameOn([0, 0], [6, 0]);
    w.rect(f, 0, 20, 6, 24); w.box(f, -1, 23.4, -0.1, 7, 25, 0.5, SIDES.all);
    const e = await bake(w);
    for (let i = 0; i < e.pos.length / 3; i++) if (Math.abs(e.pos[i * 3 + 1] - 24) < 0.01) expect(e.light[i * 4 + 3]).toBeGreaterThan(100);
  });

  it('records toggle spans and applies authored collision', () => {
    const p = rect(0, 0, 20, 20);
    const idx = createBuildingIndex({ v: 1, release: 't', bounds: [-500, -500, 500, 500], strs: [''], b: [{ i: 'w1', p: packRing(p), c: [100, 100], m: [{ i: 'w1a', p: packRing(p), o: [], y: [0, 30], e: p.flatMap(() => [0, 8, 4, 1]) }], h: 30, q: 0, d: 0, g: 4 }] } as any, null);
    const d = buildBlock([{ key: 'k', items: [{ b: idx.resolved('w1')!, layout: idx.layout('w1')!, toggle: true }] }], 1, 0, 0, REGISTRY);
    expect(d.parts!.w1[1]).toBe(d.idx.length);
    const e = { ...entry(0, 0, 30), replaces: ['w1'] };
    applyHeroCollision(idx, [{ ...e, collision: { replace: false, solids: [{ ring: rect(20, 0, 80, 10), minY: 0, maxY: 20 }] } }]);
    expect(idx.roofHeightAt(90, 5)).toBe(20); expect(idx.roofHeightAt(10, 10)).toBeGreaterThan(20);
    applyHeroCollision(idx, [{ ...e, collision: { replace: true, solids: [] } }]);
    expect(idx.roofHeightAt(10, 10)).toBeNull();
  });
});
