import { describe, expect, it } from 'vitest';
import { baselineFronts, baselineRoofs } from '../../core/baseline';
import { buildErrors, buildTile, makeLayout } from '../../core/build';
import { obbPoint, orient } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { resolveBuilding } from '../../core/resolve';
import type { KitId, Lod, SrcBuilding, SrcPart, Vec2 } from '../../core/types';
import { REGISTRY as FULL } from '../../registry';
import { setRoomsLive } from '../../rooms/pin';
import { podiumOf } from './podium';
import { SCHEMES } from './podium/schemes';
import { tenantsOf } from './podium/tenants';

// budgets cover the kit itself, independent of the shared layers
const REGISTRY = { ...FULL, roofs: baselineRoofs, fronts: baselineFronts };

const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const part = (poly: Vec2[], y0: number, y1: number, extra: Partial<SrcPart> = {}): SrcPart =>
  ({ id: `p${poly[0]}${y0}`, poly, holes: [], y0, y1, edges: poly.map((_, i) => ({ abut: i === 3 ? 8 : 0, road: 12, roadClass: i % 2 ? 4 : 2, street: null })), ...extra });
const src = (parts: SrcPart[], area: number): SrcBuilding => ({ id: 't1', poly: parts[0].poly, holes: [], c: [0, 0], tile: '0_0', area, h: Math.max(...parts.map((p) => p.y1)), hSrc: 0, name: 'Test Mall', type: 'retail', district: 'cbd', ground: 4, parts, places: [{ x: 0, z: 0, name: 'Kopi', cat: 'cafe', src: 'osm' }] });

const cases: SrcBuilding[] = [
  src([part(rect(0, 0, 280, 180), 0, 24)], 50400),
  src([part(orient([[0, 0], [120, 0], [120, 40], [40, 40], [40, 110], [0, 110]]), 0, 18)], 7600),
  src([part(orient(Array.from({ length: 40 }, (_, i) => obbPoint({ c: [0, 0], u: [1, 0], v: [0, 1], hu: 1, hv: 1 }, Math.cos(i / 40 * 6.283) * 45, Math.sin(i / 40 * 6.283) * 30))), 0, 15)], 4200),
  src([part(rect(0, 0, 40, 1.2), 0, 5)], 48),
  src([part(rect(0, 0, 90, 80), 0, 20, { holes: [orient(rect(30, 30, 25, 20), true)] })], 6700),
  src([part(rect(0, 0, 100, 80), 0, 20), part(rect(100, 0, 60, 60), 0, 16), part(rect(10, 10, 30, 30), 20, 120), part(rect(60, 10, 20, 20), 20, 32, { roofShape: 'pyramidal', roofH: 12 }), part(rect(0, -60, 80, 60), 17, 17.5), part(rect(20, 50, 30, 20), 6, 30)], 12000),
];

describe('mall and utility kits', () => {
  for (const kit of ['mall', 'utility'] as KitId[]) it(`${kit} styles build on any footprint within budget`, () => {
    buildErrors.length = 0;
    for (const style of REGISTRY.kits[kit].styles) for (const s of cases) {
      const b = resolveBuilding(s, REGISTRY.kits, kit === 'mall' ? { kit, style, x: { podium: 'classic' } } : { kit, style });
      const item = [{ b, layout: makeLayout(b, REGISTRY) }];
      for (const lod of [0, 1, 2] as Lod[]) {
        const d = buildTile(item, lod, 0, 0, REGISTRY), tag = `${kit}/${style}/${s.area}/${lod}`;
        expect(d.pos.every(Number.isFinite), tag).toBe(true);
        if (lod === 0) expect(d.tris, tag).toBeGreaterThan(0);
        if (s.parts.length === 1) expect(d.tris, tag).toBeLessThanOrEqual([6000, 700, 60][lod]);
        if (lod === 0 && s === cases[1]) expect(buildTile(item, lod, 0, 0, REGISTRY).pos).toEqual(d.pos);
      }
    }
    expect(buildErrors).toEqual([]);
  }, 30000);

  it('podium schemes build within budget and vary neighbouring tenants', () => {
    buildErrors.length = 0;
    for (const podium of SCHEMES) for (const s of cases) {
      const b = resolveBuilding(s, REGISTRY.kits, { kit: 'mall', style: 'clad', x: { podium } });
      const layout = makeLayout(b, REGISTRY), item = [{ b, layout }];
      for (const lod of [0, 1, 2] as Lod[]) {
        const d = buildTile(item, lod, 0, 0, REGISTRY), tag = `${podium}/${s.area}/${lod}`;
        expect(d.pos.every(Number.isFinite), tag).toBe(true);
        // tenants are part of the kit here
        if (s.parts.length === 1) expect(d.tris, tag).toBeLessThanOrEqual([24000, 900, 60][lod]);
      }
      setRoomsLive(true);
      try { expect(buildTile(item, 0, 0, 0, REGISTRY).pos.every(Number.isFinite), podium).toBe(true); } finally { setRoomsLive(false); }
      const part = b.parts[b.main], P = podiumOf(b, part);
      if (!P) continue;
      const ctx = { b, frontages: layout.frontages, parts: [part] } as unknown as BuildCtx;
      const T = [...tenantsOf(ctx, part, P.ground).values()];
      expect([...tenantsOf(ctx, part, P.ground).values()]).toEqual(T);
      for (let i = 1; i < T.length; i++) if (!T[i].lobby && !T[i - 1].lobby) {
        expect(T[i].pin).not.toBe(T[i - 1].pin); expect(T[i].bg).not.toBe(T[i - 1].bg); expect(T[i].front).not.toBe(T[i - 1].front);
      }
    }
    expect(buildErrors).toEqual([]);
  }, 30000);

  it('podium tenants pin rooms and open into modelled bays', () => {
    buildErrors.length = 0;
    const b = resolveBuilding(cases[1], REGISTRY.kits, { kit: 'mall', style: 'clad', x: { podium: SCHEMES[0] } });
    const item = [{ b, layout: makeLayout(b, REGISTRY) }];
    setRoomsLive(true);
    try {
      const off = buildTile(item, 0, 0, 0, REGISTRY), on = buildTile(item, 0, 0, 0, REGISTRY, 1, true);
      expect(on.idx.length).toBe(off.idx.length);
      let pins = 0;
      for (let i = 0; i < off.idx.length; i += 3) { const v = off.idx[i]; if (off.kind[v * 4] === 2 && off.tint[v * 4 + 1]) pins++; }
      expect(pins).toBeGreaterThan(0);
      expect(on.close!.chunks.some((c) => { const v = on.close!.idx[c.start]; return on.kind[v * 4] === 2 && on.kind[v * 4 + 3] === 2; })).toBe(true);
    } finally { setRoomsLive(false); }
    expect(buildErrors).toEqual([]);
  });
});
