import { describe, expect, it, vi } from 'vitest';
import { buildErrors, emitBuilding, makeLayout } from '../core/build';
import { buildHorizon } from '../core/farfield';
import { facadeFrom } from '../core/facade';
import { Rng, orient } from '../core/geom';
import { LOD_MID, LOD_NEAR, apparentSize, lodAt, midReach } from '../core/lod';
import { resolveBuilding } from '../core/resolve';
import { skylineLook } from '../core/skyline-look';
import { K_LIGHT, Sink } from '../core/sink';
import type { MeshData } from '../core/sink';
import type { KitId, Lod, SrcBuilding, Vec2 } from '../core/types';
import { hasBespoke } from '../kits/concrete/bespoke';
import { HEROES } from '../kits/concrete/heroes';
import { KITS, REGISTRY } from '../registry';

const ring: Vec2[] = orient([[0, 0], [50, 0], [50, 20], [30, 20], [30, 40], [0, 40]]);
const src: SrcBuilding = { id: 'w1', poly: ring, holes: [], c: [20, 20], tile: '0_0', area: 1600, h: 180, hSrc: 0, name: 'Sample Tower', type: 'office', district: 'cbd', ground: 4,
  parts: [{ id: 'w1', poly: ring, holes: [], y0: 0, y1: 180, edges: ring.map(() => ({ abut: 0, road: 12, roadClass: 4, street: null })) }] };
const emit = (kit: KitId, lod: Lod) => {
  const b = resolveBuilding(src, KITS, { kit, roofline: 'slanted', roofH: 20, glowMode: 'crown' }), g = new Sink(0, 0);
  emitBuilding(g, b, makeLayout(b, REGISTRY), lod, REGISTRY); return g.build();
};
const top = (d: MeshData) => { let m = -1e9; for (let i = 1; i < d.pos.length; i += 3) m = Math.max(m, d.pos[i]); return m; };

describe('skyline', () => {
  it('reduces towers within budget and keeps their height', () => {
    for (const kit of ['glass', 'concrete', 'condo'] as KitId[]) {
      const a = emit(kit, 1), b = emit(kit, 2);
      expect(b.tris).toBeGreaterThan(20); expect(b.tris).toBeLessThanOrEqual(260);
      expect(Math.abs(top(a) - top(b))).toBeLessThan(25);
      expect(b.slot.every((s) => s < b.facades.length / 48)).toBe(true);
      expect(emit(kit, 2).pos).toEqual(b.pos);
    }
    expect(buildErrors).toEqual([]);
  });

  it('keeps crown glow and colours chosen by a fitter', () => {
    const plain = resolveBuilding(src, KITS, { kit: 'glass' });
    const lit = { ...plain, p: { ...plain.p, glowMode: 'crown' as const }, parts: plain.parts.map((q) => ({ ...q, p: { ...q.p, glowMode: 'crown' as const } })) };
    expect(skylineLook(lit, KITS)!.b.parts[0].p.glowMode).toBe('none');
    const fit = skylineLook(resolveBuilding(src, KITS, { kit: 'glass', glowMode: 'crown', glass: '#123456', wall: '#654321' }), KITS)!.b.parts[0].p;
    expect([fit.glowMode, fit.glass, fit.wall]).toEqual(['crown', '#123456', '#654321']);
  });

  it('leaves curated buildings and bespoke output untouched', () => {
    const named = (kit: KitId, name: string, id = 'w1') => resolveBuilding({ ...src, id, name }, KITS, { kit, glowMode: 'crown' });
    for (const b of [named('glass', 'One Raffles Quay'), named('glass', 'Sample Tower', 'w46595384'), named('condo', 'Marina Bay Residences')]) {
      expect(KITS[b.p.kit].curated?.(b), b.src.name).toBe(true);
      expect(skylineLook(b, KITS)).toBeNull();
    }
    const id = 'w46594815', needs = HEROES[id].needs!;
    const parts = needs.map((pid, i) => ({ ...src.parts[0], id: pid, y0: i * 60, y1: i ? 140 : 60 }));
    const b = resolveBuilding({ ...src, id, parts }, KITS, { kit: 'concrete' });
    expect(hasBespoke(b)).toBe(true);
    expect(skylineLook(b, KITS)).toBeNull();
    const layout = makeLayout(b, REGISTRY), bare = { ...REGISTRY, roofs: { build() {} }, fronts: { build() {} } };
    const spy = vi.spyOn(KITS.concrete, 'build');
    const g = new Sink(0, 0); emitBuilding(g, b, layout, 1, bare);
    const ctx = spy.mock.calls[0][0]; spy.mockRestore();
    expect(ctx.b).toBe(b);
    // reference: the kit drawing the original building directly
    const ref = new Sink(0, 0); ref.groundY = b.groundY;
    const cache = new Map<string, number>();
    const spec: typeof ctx.spec = (p, over = {}) => { const f = facadeFrom(p, b.groundY, b.h, b.seed, over), k = JSON.stringify(f); let i = cache.get(k); if (i === undefined) cache.set(k, (i = ref.addFacade(f))); return i; };
    const lead = ctx.parts.find((p) => p.index === b.main && layout.plans[p.index]) ?? ctx.parts[0];
    ref.baseSlot = spec(lead.p); ref.surf('concrete', lead.p.wall);
    KITS.concrete.build({ ...ctx, b, g: ref, spec, rng: new Rng(b.seed + lead.index * 31), parts: ctx.parts.map((p) => b.parts[p.index]), hostFrom: 0 });
    const got = g.build(), want = ref.build();
    expect(ctx.parts.length).toBe(b.parts.length);
    expect(got.pos).toEqual(want.pos); expect(got.facades).toEqual(want.facades);
    expect(buildErrors).toEqual([]);
  });

  it('carries major tower signs into LOD2', () => {
    const b = resolveBuilding(src, KITS, { kit: 'glass', label: 'ACME' }), g = new Sink(0, 0);
    emitBuilding(g, b, makeLayout(b, REGISTRY), 2, REGISTRY);
    expect(g.build().texts.map((t) => t.text)).toContain('ACME');
  });

  it('keeps taller buildings detailed for longer', () => {
    expect(apparentSize(200, 1500)).toBeGreaterThan(apparentSize(40, 1500));
    expect(midReach(0)).toBeLessThan(LOD_MID); expect(midReach(3)).toBeGreaterThan(LOD_MID * 2);
    expect(lodAt(LOD_NEAR - 1, 0)).toBe(0); expect(lodAt(900, 3)).toBe(1); expect(lodAt(900, 1)).toBe(2);
  });

  it('builds the horizon', () => {
    const rows: number[][] = [[3000, -3000, 40, 30, 0.3, 120, 0], [3100, 500, 20, 60, 1, 40, 1]];
    for (let i = 0; i < 400; i++) rows.push([-3000 - (i % 20) * 90, -2000 + Math.floor(i / 20) * 90, 30 + (i % 5) * 12, 28, i * 0.1, 20 + (i % 9) * 22, i % 2], ...(i % 50 ? [] : [[-2600 - i, 100, 140, 60, 0, 150, 0]]));
    const d = buildHorizon(rows, 0, 0);
    expect(d.pos.every(Number.isFinite) && d.uv.every(Number.isFinite)).toBe(true);
    expect(d.tris / rows.length).toBeLessThan(60);
    expect(d.kind.some((k, i) => i % 4 === 0 && k === K_LIGHT)).toBe(false);
  });
});
