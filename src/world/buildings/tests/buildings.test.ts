import { describe, expect, it } from 'vitest';
import { createBuildingIndex } from '../api';
import { buildErrors, buildTile } from '../core/build';
import { packRing } from '../core/data';
import type { CityFile, PackedBuilding } from '../core/data';
import { area, orient, simplify, triangulate } from '../core/geom';
import { KIT_IDS } from '../core/types';
import type { Lod, Vec2 } from '../core/types';
import { REGISTRY } from '../registry';

const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const L: Vec2[] = orient([[0, 0], [40, 0], [40, 15], [15, 15], [15, 35], [0, 35]]);
const circle: Vec2[] = orient(Array.from({ length: 32 }, (_, i) => [Math.cos(i / 32 * 6.2832) * 20, Math.sin(i / 32 * 6.2832) * 20] as Vec2));
const edges = (r: Vec2[]) => r.flatMap((_, i) => [0, i % 2 ? 99 : 8, i % 2 ? 0 : 4, 1]);

function fixture(): { f: CityFile; kit: Record<string, string> } {
  const shapes: [Vec2[], number, Vec2[][]][] = [[rect(0, 0, 5, 20), 11, []], [rect(0, 0, 50, 14), 36, []], [L, 140, []], [circle, 60, []], [rect(0, 0, 90, 70), 20, [orient(rect(30, 25, 20, 20), true)]]];
  const b: PackedBuilding[] = [], kit: Record<string, string> = {};
  KIT_IDS.forEach((k, ki) => shapes.forEach(([r, h, holes], si) => {
    const ox = ki * 400, oz = si * 200, mv = (q: Vec2): Vec2 => [q[0] + ox, q[1] + oz], p = r.map(mv), id = `w${ki}${si}`;
    kit[id] = k;
    const m = [{ i: id + 'a', p: packRing(p), o: holes.map((q) => packRing(q.map(mv))), y: [0, h] as [number, number], e: edges(p) }];
    if (si === 3) m.push({ i: id + 'b', p: packRing(rect(-8, -8, 16, 16).map(mv)), o: [], y: [h, h + 30] as [number, number], e: edges(rect(0, 0, 1, 1)) });
    b.push({ i: id, p: packRing(p), c: [(p[0][0]) * 10, p[0][1] * 10], m, h, q: 0, d: ki % 9, g: 4, n: 'Test House', no: '123', pl: [[p[0][0] * 10, p[0][1] * 10, 'Kopi Corner', 2, 1, { zh: '咖啡店' }, 1]] });
  }));
  return { f: { v: 1, release: 't', bounds: [-500, -500, 4000, 2000], strs: ['', 'Main Road', 'cafe'], b }, kit };
}

describe('buildings', () => {
  const { f, kit } = fixture();
  const make = () => { const i = createBuildingIndex(f, null); for (const id in kit) i.setOverride(id, { kit: kit[id] as any, ...(kit[id] === 'utility' ? {} : { base: 'shops' as const }) }); return i; };

  it('triangulates with holes facing up', () => {
    const t = triangulate(rect(0, 0, 10, 10), [orient(rect(4, 4, 2, 2), true)]);
    let a = 0; for (let i = 0; i < t.idx.length; i += 3) { const [p, q, r] = [0, 1, 2].map((k) => t.pts[t.idx[i + k]]); a += ((q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1])) / 2; }
    expect(a).toBeCloseTo(96); expect(area(simplify(circle, 2))).toBeGreaterThan(1000);
  });

  it('every kit builds valid geometry at every LOD', () => {
    const i = createBuildingIndex(f, null);
    for (const id in kit) i.setOverride(id, { kit: kit[id] as any });
    for (const id in kit) for (const lod of [0, 1, 2] as Lod[]) {
      const d = buildTile([{ b: i.resolved(id)!, layout: i.layout(id)! }], lod, 0, 0, REGISTRY);
      expect(d.pos.every(Number.isFinite), id).toBe(true);
      expect(d.facades.every(Number.isFinite), id).toBe(true);
      if (lod === 0) expect(d.tris, id).toBeGreaterThan(0);
    }
    expect(buildErrors).toEqual([]);
  });

  it('opens frontages and colliders', () => {
    const i = make(), fr = i.frontages('w11').find((q) => q.openable)!;
    expect(fr).toBeTruthy();
    const d = fr.doors[0], px = d.position[0] - fr.normal[0], pz = d.position[2] - fr.normal[1];
    expect(i.resolveCircle(px, fr.floorY, pz, 0.4).hit).toBe(true);
    expect(i.setFrontageOpen(fr.id, 'full')).toBe(true);
    expect(i.resolveCircle(px, fr.floorY, pz, 0.4).hit).toBe(false);
    i.clearOpenFrontages();
    expect(i.getOpenMode(fr.id)).toBe('closed');
    i.setExclusions('lm', [{ id: 'x', replaces: ['w11'] }]);
    expect(i.getBuilding('w11')!.excluded).toBe(true);
    expect(i.resolveCircle(px, fr.floorY, pz, 0.4).hit).toBe(false);
  });

  it('widens arcades inside a clearance', () => {
    const i = make(), id = 'w30', before = i.layout(id)!.plans[0]!.recess;
    i.addClearance({ id: 'race', polygon: rect(1190, -10, 30, 40), mode: 'arcade', width: 5 });
    expect(i.layout(id)!.plans[0]!.recess).toBe(5);
    expect(i.modFor(id)!.adj?.arcade).toBe(5);
    i.removeClearance('race');
    expect(i.layout(id)!.plans[0]!.recess).toBe(before);
  });
});
