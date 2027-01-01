import { describe, expect, it } from 'vitest';
import { createBuildingIndex } from '../../api';
import { buildErrors, buildTile } from '../../core/build';
import type { Registry } from '../../core/build';
import { packRing } from '../../core/data';
import type { CityFile, PackedBuilding } from '../../core/data';
import { orient } from '../../core/geom';
import { PATTERNS, ROOFLINES } from '../../core/types';
import type { Lod, Override, Vec2 } from '../../core/types';
import { REGISTRY } from '../../registry';
import { SCHEMES, TOPPERS } from './character';
import { HEROES } from './heroes';
import { calmLights, towerValue } from './night';
import { FORMS, STYLES } from './styles';

const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const shapes: { r: Vec2[]; h: number; holes?: Vec2[][]; up?: [Vec2[], number, number] }[] = [
  { r: rect(0, 0, 40, 25), h: 32 },
  { r: rect(0, 0, 2, 30), h: 20 },
  { r: rect(0, 0, 14, 10), h: 4 },
  { r: rect(0, 0, 100, 16), h: 90 },
  { r: orient([[0, 0], [50, 0], [50, 20], [20, 20], [20, 45], [0, 45]]), h: 60 },
  { r: orient(Array.from({ length: 48 }, (_, i) => [Math.cos((i / 48) * 6.2832) * 22, Math.sin((i / 48) * 6.2832) * 22] as Vec2)), h: 50, up: [rect(-8, -8, 16, 16), 50, 90] },
  { r: rect(0, 0, 80, 60), h: 16, holes: [orient(rect(30, 20, 20, 20), true)], up: [rect(0, 0, 25, 18), 16, 70] },
];

function fixture(): CityFile {
  const b = shapes.map((s, i): PackedBuilding => {
    const mv = (r: Vec2[]) => r.map((q): Vec2 => [q[0] + i * 300, q[1]]);
    const part = (id: string, r: Vec2[], y0: number, y1: number, holes: Vec2[][] = []) =>
      ({ i: id, p: packRing(r), o: holes.map((q) => packRing(mv(q))), y: [y0, y1] as [number, number], e: r.flatMap((_, k) => [0, k ? 99 : 8, k ? 0 : 4, 1]) });
    const r = mv(s.r), id = `t${i}`, m = [part(id + 'a', r, 0, s.h, s.holes)];
    if (s.up) m.push(part(id + 'b', mv(s.up[0]), s.up[1], s.up[2]));
    return { i: id, p: packRing(r), c: [r[0][0] * 10, r[0][1] * 10], m, h: s.up?.[2] ?? s.h, q: 0, d: 3, g: 4, n: 'Sample House' };
  });
  return { v: 1, release: 't', bounds: [-500, -500, 3000, 1000], strs: ['', 'Main Road'], b };
}

const bare: Registry = { ...REGISTRY, roofs: { ...REGISTRY.roofs, build() {} }, fronts: { build() {} } };

describe('concrete kit', () => {
  const idx = createBuildingIndex(fixture(), null);
  const build = (id: string, o: Override, lod: Lod) => {
    idx.setOverride(id, { kit: 'concrete', ...o });
    return buildTile([{ b: idx.resolved(id)!, layout: idx.layout(id)! }], lod, 0, 0, bare);
  };

  it('builds every style and form on awkward footprints within budget', () => {
    let k = 0;
    for (const style of STYLES) for (const form of FORMS) {
      const id = `t${k++ % shapes.length}`;
      const o: Override = { style, arcade: k % 2 ? 3 : 0, glowMode: 'edges', x: { form, relief: 1, core: k % 3 ? 0.3 : 0.7, crown: k % 2 ? 4 : 0, ac: 0.6, canopy: 5, ends: k % 2 === 0 } };
      const near = build(id, o, 0), mid = build(id, o, 1);
      expect(near.pos.every(Number.isFinite) && mid.pos.every(Number.isFinite), `${id} ${style} ${form}`).toBe(true);
      expect(near.tris).toBeGreaterThan(0);
      expect(near.tris).toBeLessThan(12000);
      expect(mid.tris).toBeLessThan(900);
    }
    PATTERNS.forEach((pattern, i) => build(`t${i % shapes.length}`, { pattern, roofline: ROOFLINES[i], ledge: i % 2 ? 0.8 : 0, fins: [1.5, 0.6] }, 0));
    expect(buildErrors).toEqual([]);
  });

  it('keeps tower features and signs at every level of detail', () => {
    for (const lod of [0, 1, 2] as Lod[]) {
      const plain = build('t3', { label: '', x: { scheme: 'none' } }, lod).tris;
      const rich = build('t3', { label: 'Tower', x: { deckBand: 3, slots: 6, segments: 12, signColor: 'red', accentCrown: true, crown: 5 } }, lod);
      expect(rich.pos.every(Number.isFinite)).toBe(true);
      if (lod === 2) expect(rich.tris).toBeGreaterThan(plain);
      expect(build('t3', { label: 'Tower', x: { crown: 0 } }, lod).tris).toBeGreaterThan(0);
    }
    expect(buildErrors).toEqual([]);
  });

  it('falls back to the shared generator when a hero lacks its mapped parts', () => {
    const city = fixture(); city.b[3].i = Object.keys(HEROES)[0];
    const other = createBuildingIndex(city, null), id = city.b[3].i;
    other.setOverride(id, { kit: 'concrete' });
    for (const lod of [0, 1, 2] as Lod[]) expect(buildTile([{ b: other.resolved(id)!, layout: other.layout(id)! }], lod, 0, 0, bare).tris).toBeGreaterThan(0);
    expect(buildErrors).toEqual([]);
  });

  it('composes every scheme and crown, with close detail', () => {
    SCHEMES.forEach((scheme, i) => {
      for (const id of ['t0', 't3', 't4', 't6']) {
        idx.setOverride(id, { kit: 'concrete', x: { scheme, topper: TOPPERS[(i + Number(id[1])) % TOPPERS.length] } });
        const it0 = [{ b: idx.resolved(id)!, layout: idx.layout(id)! }];
        const near = buildTile(it0, 0, 0, 0, bare, 1, true), mid = buildTile(it0, 1, 0, 0, bare);
        expect(near.pos.every(Number.isFinite) && mid.pos.every(Number.isFinite), `${id} ${scheme}`).toBe(true);
        expect(near.tris).toBeLessThan(24000);
        expect(mid.tris).toBeLessThan(900);
        if (id === 't0') expect(near.close?.idx.length ?? 0).toBeGreaterThan(0);
      }
    });
    expect(buildErrors).toEqual([]);
  });

  it('leaves fitted buildings on the classic generator', () => {
    idx.setOverride('t0', { kit: 'concrete', wall: '#aa9988', pattern: 'grid' });
    expect(idx.resolved('t0')!.p.x.scheme).toBe('none');
    idx.setOverride('t0', { kit: 'concrete' });
    expect(SCHEMES).toContain(idx.resolved('t0')!.p.x.scheme);
  });

  it('keeps night windows off the long-bar layout', () => {
    for (let s = 1; s < 4000; s += 37) {
      const seed = Math.imul(s, 0x9e3779b1) >>> 0, o = calmLights({}, 'office', 0.8, seed);
      const layout = (towerValue(o.seed!) * 11.3) % 1;
      expect(o.cluster! < 0.4 || layout > 0.4).toBe(true);
      expect(o.lit!).toBeLessThan(0.6); expect(o.emit!).toBeLessThanOrEqual(0.8);
    }
    expect(calmLights({ floorRun: 60 }, 'office', 1, 5)).toEqual({ floorRun: 60 });
  });

  it('is deterministic', () => {
    expect(Array.from(build('t0', {}, 0).pos)).toEqual(Array.from(build('t0', {}, 0).pos));
  });
});
