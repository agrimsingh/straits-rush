import { describe, expect, it } from 'vitest';
import { createBuildingIndex } from '../../api';
import { buildErrors, buildTile } from '../../core/build';
import { packRing } from '../../core/data';
import type { CityFile, PackedBuilding } from '../../core/data';
import { orient } from '../../core/geom';
import type { Lod, Vec2 } from '../../core/types';
import { REGISTRY } from '../../registry';
import { isRoomId } from '../../rooms/catalog';
import { LAYERS, WANTED, pinOf, readCarriers, roomFor } from './interiors';
import { analyse } from './layout';
import { STYLES } from './styles';
import { SURVEY } from './survey';

// A row of lots facing south (+z) with party walls between and a back lane to the north.
function lot(id: string, x: number, w: number, left: number, right: number): PackedBuilding {
  const r: Vec2[] = orient([[x, 0], [x + w, 0], [x + w, 22], [x, 22]]);
  const e = r.flatMap((a, i) => {
    const b = r[(i + 1) % 4];
    if (a[1] === 22 && b[1] === 22) return [0, 4, 3, 1];
    if (a[1] === 0 && b[1] === 0) return [0, 2, 1, 0];
    return [a[0] === x ? left : right, 30, 0, 0];
  });
  return { i: id, c: [Math.round((x + w / 2 - 1000) * 10), 1110], m: [{ p: packRing(r.map(([px, pz]) => [px - 1000, pz + 100] as Vec2)), y: [0, 10], e }], h: 10, l: 3, q: 0, d: 6, g: 4 };
}
const file: CityFile = { v: 1, release: 't', bounds: [-2000, -2000, 2000, 2000], strs: ['', 'Temple Street'], b: [lot('a', 0, 5, 0, 10), lot('b', 5, 5.5, 10, 10), lot('c', 10.5, 31, 10, 0)] };

describe('shophouse kit', () => {
  it('keeps one continuous five-foot way and splits merged terraces', () => {
    const i = createBuildingIndex(file, null);
    for (const id of ['a', 'b', 'c']) {
      i.setOverride(id, { kit: 'shophouse' });
      const b = i.resolved(id)!, L = analyse(b.parts[0], b.src);
      expect(L.floors).toBe(3);
      expect(L.front.n[1]).toBeCloseTo(1);
    }
    expect(i.frontages('a')).toHaveLength(1);
    expect(i.frontages('c')).toHaveLength(6);
    for (let x = 0.6; x < 41; x += 0.5) expect(i.resolveCircle(x - 1000, 4.3, 120.6, 0.5).hit).toBe(false);
    expect(i.resolveCircle(-997, 4.3, 115, 0.5).hit).toBe(true);
  });

  it('builds every style deterministically within budget', () => {
    const i = createBuildingIndex(file, null);
    const run = (lod: Lod) => buildTile([{ b: i.resolved('b')!, layout: i.layout('b')! }], lod, -1000, 100, REGISTRY);
    for (const style of STYLES) {
      i.setOverride('b', { kit: 'shophouse', style });
      const near = run(0);
      expect(near.tris).toBeLessThan(4000);
      expect(run(1).tris).toBeLessThan(300);
      expect(run(2).tris).toBeLessThanOrEqual(40);
      expect(run(0).pos).toEqual(near.pos);
    }
    expect(buildErrors).toEqual([]);
  });

  it('adds close-tier relief without changing the base layout', () => {
    const i = createBuildingIndex(file, null);
    const bare = { ...REGISTRY, fronts: { build() {} }, roofs: { build() {} } };
    for (const style of STYLES) {
      i.setOverride('b', { kit: 'shophouse', style, x: { ornament: 0.9, open: 0.5 } });
      const items = [{ b: i.resolved('b')!, layout: i.layout('b')! }];
      const cost: number[] = [];
      for (const q of [0.8, 1]) {
        const off = buildTile(items, 0, -1000, 100, bare, q);
        expect(off.close).toBeUndefined();
        const d = buildTile(items, 0, -1000, 100, bare, q, true);
        expect(d.tris).toBe(off.tris);
        const c = d.close!, tris = c.idx.length / 3;
        cost.push(tris);
        expect(c.chunks.every((ch) => (ch.reach ?? 1) > 0.3 && (ch.reach ?? 1) <= 1)).toBe(true);
        expect(tris).toBeGreaterThan(200);
        expect(tris).toBeLessThan(14000);
        expect(d.pos.every(Number.isFinite)).toBe(true);
        expect(Math.max(...d.slot)).toBeLessThan(d.facades.length / 48);
        // swapped-out base ranges never overlap removable infill
        for (const ch of c.chunks) for (let h = 0; h < ch.hide.length; h += 2) for (const f of d.infill)
          expect(ch.hide[h] + ch.hide[h + 1] <= f.istart || ch.hide[h] >= f.istart + f.icount).toBe(true);
      }
      expect(cost[1]).toBeGreaterThan(cost[0]);
    }
    expect(buildErrors).toEqual([]);
  });

  it('closes party walls when a neighbour is removed', () => {
    const i = createBuildingIndex(file, null);
    i.setOverride('b', { kit: 'shophouse', style: 'late', x: { rear: 'full', well: 'none' } });
    const bare = { ...REGISTRY, fronts: { build() {} }, roofs: { build() {} } };
    // whether a triangle on the wall shared with lot 'a' covers a point 1.5 m above ground
    const covered = (lod: Lod) => {
      const d = buildTile([{ b: i.resolved('b')!, layout: i.layout('b')! }], lod, -1000, 100, bare);
      const y = 5.5, z = 6.3;
      for (let k = 0; k < d.idx.length; k += 3) {
        const v = [0, 1, 2].map((n) => d.idx[k + n] * 3);
        if (!v.every((o) => Math.abs(d.pos[o] - 5) < 0.01)) continue;
        const side = v.map((o, n) => { const p = v[(n + 1) % 3]; return (d.pos[p + 1] - d.pos[o + 1]) * (z - d.pos[o + 2]) - (d.pos[p + 2] - d.pos[o + 2]) * (y - d.pos[o + 1]); });
        if (side.every((q) => q >= 0) || side.every((q) => q <= 0)) return true;
      }
      return false;
    };
    const exposed = () => { const b = i.resolved('b')!; return analyse(b.parts[0], b.src, b.override).exposed; };
    const before = i.frontages('b').map((f) => f.id);
    for (const lod of [0, 1, 2] as Lod[]) expect(covered(lod)).toBe(false);
    let dirty = 0; i.onDirty(() => dirty++);
    i.setExclusions('t', [{ id: 'x', replaces: ['a'] }]);
    expect(dirty).toBeGreaterThan(0);
    expect(exposed().filter(Boolean)).toHaveLength(1);
    expect(i.modFor('b')?.adj?.gone).toHaveLength(1);
    expect(i.frontages('b').map((f) => f.id)).toEqual(before);
    for (const lod of [0, 1, 2] as Lod[]) expect(covered(lod)).toBe(true);
    i.setExclusions('t', []);
    expect(exposed().some(Boolean)).toBe(false);
    i.setBuildingOverride('a', { hideVisual: true });
    expect(exposed().filter(Boolean)).toHaveLength(1);
    i.setBuildingOverride('a', null);
    expect(exposed().some(Boolean)).toBe(false);
  });

  it('follows surveyed houses unless overridden', () => {
    const ids = Object.keys(SURVEY);
    const streets = ['South Bridge Road', 'Circular Road', 'North Canal Road', 'Boat Quay', 'Smith Street', 'Telok Ayer Street'];
    const city: CityFile = { ...file, strs: ['', ...streets], b: ids.map((id, k) => ({ ...lot(id, k * 8, 6, 0, 0), st: 1 + (k % streets.length) })) };
    const i = createBuildingIndex(city, null);
    for (const id of ids) {
      i.setOverride(id, { kit: 'shophouse' });
      const b = i.resolved(id)!, S = SURVEY[id];
      expect(b.p.style).toBe(S.style);
      expect(b.p.wall).toBe(S.c[0]);
      expect(analyse(b.parts[0], b.src, b.override).floors).toBe(S.floors);
      for (const lod of [0, 1, 2] as Lod[]) {
        const d = buildTile([{ b, layout: i.layout(id)! }], lod, b.src.c[0], b.src.c[1], REGISTRY, 1, lod === 0);
        expect(d.pos.every(Number.isFinite)).toBe(true);
      }
    }
    expect(buildErrors).toEqual([]);
    const id = ids[0];
    i.setOverride(id, { kit: 'shophouse', wall: '#123456', floors: 4, x: { awning: 0.5 } });
    const b = i.resolved(id)!;
    expect(b.p.wall).toBe('#123456');
    expect(b.p.x.awning).toBe(0.5);
    expect(analyse(b.parts[0], b.src, b.override).floors).toBe(4);
  });

  it('keeps owned fronts removable when opened', () => {
    const i = createBuildingIndex(file, null);
    i.setOverride('b', { kit: 'shophouse', style: 'riverside' });
    const b = i.resolved('b')!, layout = i.layout('b')!;
    const d = buildTile([{ b, layout }], 0, -1000, 100, REGISTRY);
    expect(d.infill.some((f) => f.role === 'door')).toBe(true);
  });

  it('carries pre-rendered rooms and plants above low quality', () => {
    const i = createBuildingIndex(file, null);
    i.setOverride('c', { kit: 'shophouse', style: 'riverside' });
    const items = [{ b: i.resolved('c')!, layout: i.layout('c')! }];
    const d = buildTile(items, 0, -1000, 100, REGISTRY, 0.8), { cards } = readCarriers(d);
    const rooms = cards.filter((c) => !c.flat);
    expect(rooms.length).toBeGreaterThan(2);
    for (const c of rooms) {
      expect(c.layer).toBeLessThan(LAYERS.indexOf('menus'));
      expect(d.infill.some((f) => c.v >= f.start && c.v < f.start + f.count)).toBe(true);
    }
    expect(readCarriers(buildTile(items, 1, -1000, 100, REGISTRY, 0.8)).cards.length).toBe(rooms.length);
    expect(readCarriers(buildTile(items, 0, -1000, 100, REGISTRY, 0.5))).toEqual({ cards: [], sown: [] });
  });

  it('picks varied rooms from the shared catalogue', () => {
    expect(roomFor('dining', 'Supulae Korean BBQ', 3)).toBe('korean-grill');
    expect(roomFor('jewel', '發當 HENG FATT Pawnshop', 3)).not.toBe(roomFor('jewel', '金裕源 Kim Joo Guan', 4));
    expect(roomFor('cafe', 'Somewhere', 10)).not.toBe(roomFor('cafe', 'Elsewhere', 11));
    expect(roomFor('provisions', 'Somewhere', 10, undefined, 'pharmacy')).toBe('pharmacy');
    expect(roomFor('cafe', 'Somewhere', 10, 'bar')).toBe('bar');
    for (const n of Object.keys(WANTED) as (keyof typeof WANTED)[]) expect(isRoomId(pinOf(n))).toBe(true);
  });
});
