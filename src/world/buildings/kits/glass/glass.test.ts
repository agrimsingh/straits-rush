import { describe, expect, it } from 'vitest';
import { buildErrors, buildTile, emitBuilding, makeLayout } from '../../core/build';
import { facadeFrom } from '../../core/facade';
import { hexToRgb, orient } from '../../core/geom';
import { resolveBuilding } from '../../core/resolve';
import { K_PLAIN, Sink } from '../../core/sink';
import { ROOFLINES } from '../../core/types';
import type { BuildCtx } from '../../core/kit';
import type { Override, SrcBuilding, SrcPart, Vec2 } from '../../core/types';
import { KITS, REGISTRY } from '../../registry';
import { dressBlanks, findBlanks } from './blank';
import { CHARACTER, glazing } from './character';
import { calibrator, calmTint, realF0, solidTone } from './finish';
import { calmSeed, towerValue } from './night';
import { tenantAt } from './tenants';
import type { Trade } from './tenants';
import type { Tenant } from './tenants';
import { nearestRoute, routeAhead, tierOf } from './tier';
import { STYLES } from './styles';
import { SURVEY } from './survey';

const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const part = (id: string, poly: Vec2[], y0: number, y1: number, holes: Vec2[][] = []): SrcPart => ({ id, poly, holes, y0, y1, edges: poly.map((_, i) => ({ abut: 0, road: 14, roadClass: i % 3 === 2 ? 0 : 3, street: null })) });
const src = (id: string, parts: SrcPart[]): SrcBuilding => ({ id, poly: parts[0].poly, holes: [], c: [20, 20], tile: '0_0', area: 2000, h: Math.max(...parts.map((p) => p.y1)), hSrc: 0, name: 'Test Tower', type: 'office', district: 'cbd', ground: 4, parts });
const circle = orient(Array.from({ length: 48 }, (_, i) => [Math.cos(i / 7.64) * 28, Math.sin(i / 7.64) * 20] as Vec2));
const L: Vec2[] = orient([[0, 0], [60, 0], [60, 22], [22, 22], [22, 55], [0, 55]]);
const SHAPES = [
  src('a', [part('a', rect(0, 0, 50, 40), 0, 180)]),
  src('b', [part('b', L, 0, 150)]),
  src('c', [part('c', circle, 0, 160), part('c2', rect(-10, -8, 20, 16), 168, 200)]),
  src('d', [part('d', orient([[0, 0], [40, 0], [40, 2], [0, 1]]), 0, 70)]),
  src('e', [part('e', rect(0, 0, 80, 60), 0, 50, [orient(rect(30, 20, 20, 20), true)]), part('e2', rect(0, 0, 20, 20), 10, 11)]),
];

function emit(s: SrcBuilding, o: Override, lod: 0 | 1 | 2) {
  const b = resolveBuilding(s, KITS, { kit: 'glass', ...o }), g = new Sink();
  emitBuilding(g, b, makeLayout(b, REGISTRY), lod, REGISTRY);
  return g.build();
}

describe('glass kit', () => {
  it('builds every style and roofline on awkward footprints', () => {
    SHAPES.forEach((s, i) => STYLES.forEach((style, j) => {
      for (let k = 0; k < ROOFLINES.length; k += 3) {
        const roofline = ROOFLINES[(k + i + j) % ROOFLINES.length];
        const o: Override = { style, roofline, roofH: 18, glowMode: 'crown', x: { terrace: 3, plant: 3, frit: 1, canopy: 10, glassSide: 0.3, crest: ['frame', 'screen', 'hood', 'lantern'][(j + k) % 4] } };
        for (const lod of (k ? [0] : [0, 1, 2]) as (0 | 1 | 2)[]) {
          const d = emit(s, o, lod);
          if (d.tris === 0 || !d.pos.every(Number.isFinite) || !d.uv.every(Number.isFinite)) throw new Error(`${s.id} ${style} ${roofline} lod${lod}`);
          if (lod === 0) expect(d.tris).toBeLessThan(40000);
        }
      }
    }));
    expect(buildErrors).toEqual([]);
  }, 30000);
  it('is deterministic and gives lobbies openable infill', () => {
    const a = emit(SHAPES[0], {}, 0), b = emit(SHAPES[0], {}, 0);
    expect(a.pos).toEqual(b.pos);
    expect(a.infill.map((f) => f.role)).toContain('door');
  });
});

describe('glass hero forms', () => {
  it('keeps every bespoke form valid and within the far budget', () => {
    for (const id of ['w46595384', 'w106193386', 'w407926393', 'w694047464', 'w46595418', 'w106193390', 'w679032154', 'w106193388', 'w47345025']) {
      const s = { ...src(id, [part(id, rect(0, 0, 50, 40), 0, 180)]) };
      const o: Override = { roofline: id === 'w106193386' ? 'slanted' : id === 'w47345025' ? 'spire' : id === 'w106193390' || id === 'w694047464' ? 'flat' : 'crown', roofH: 14, glowMode: 'bands', label: 'Test', x: { terrace: 2 } };
      for (const lod of [0, 1, 2] as const) {
        const d = emit(s, o, lod);
        expect(d.tris).toBeGreaterThan(0);
        expect(d.pos.every(Number.isFinite)).toBe(true);
        if (lod === 2) expect(d.tris).toBeLessThan(260);
      }
    }
    expect(buildErrors).toEqual([]);
  });
  it('draws the same crown signs at every LOD', () => {
    for (const id of ['w679032154', 'w106193386', 'w46595418', 'w47300930']) {
      const s = src(id, [part(id, rect(0, 0, 60, 40), 0, 120)]), o: Override = { roofline: id === 'w106193386' ? 'slanted' : 'crown', roofH: 12, label: 'OUE' };
      const marks = (lod: 0 | 1 | 2) => { const d = emit(s, o, lod); return d.texts.filter((q) => q.text === 'OUE' && d.pos[q.v * 3 + 1] > 80).map((q) => Array.from(d.pos.slice(q.v * 3, q.v * 3 + 12)).map((v) => v)); };
      expect(marks(2).length).toBeGreaterThan(0);
      expect(marks(0)).toEqual(marks(1));
      // core nudges derived LOD2 lettering slightly outward
      for (const m of marks(2)) expect(marks(1).some((q) => q.every((v, i) => Math.abs(v - m[i]) < 0.3))).toBe(true);
    }
  });
});

describe('glass tower characters', () => {
  it('builds every observed character and a spread of generated ones', () => {
    const ids = [...Object.keys(CHARACTER), ...Array.from({ length: 24 }, (_, i) => `gen${i}`)];
    ids.forEach((id, i) => {
      const s = { ...src(id, [part(id, rect(0, 0, 60, 36), 0, i % 4 ? 140 : 50)]), name: `Tower ${i}` };
      const o: Override = CHARACTER[id] ? {} : { style: STYLES[i % STYLES.length] };
      for (const lod of [0, 1, 2] as const) {
        const d = emit(s, o, lod);
        if (!d.tris || !d.pos.every(Number.isFinite)) throw new Error(`${id} lod${lod}`);
        if (lod === 1) expect(d.tris).toBeLessThan(3000);
      }
    });
    expect(buildErrors).toEqual([]);
  }, 30000);
  it('builds features taken from photographs', () => {
    const k = 'w1228196509', s = { ...src(k, [part(k, rect(0, 0, 50, 40), 0, 200), part('slab', rect(50, 0, 60, 30), 9.7, 10.2)]), name: 'Keppel South Central' };
    for (const lod of [0, 1] as const) { const d = emit(s, {}, lod); expect(d.tris).toBeGreaterThan(0); expect(d.pos.every(Number.isFinite)).toBe(true); }
    const m = 'w1061737632', t = { ...src(m, [part(m, rect(0, 0, 50, 30), 0, 72)]), name: 'Mercure' };
    expect(emit(t, {}, 0).texts.some((q) => q.text === 'MERCURE HOTEL')).toBe(true);
    const gf = (o: Override) => makeLayout(resolveBuilding(t, KITS, { kit: 'glass', ...o }), REGISTRY).plans[0]!.height;
    expect(gf({})).toBe(5); expect(gf({ gf: 7 })).toBe(7);
    expect(buildErrors).toEqual([]);
  });
  it('builds the stacked massing of towers beside the tracks', () => {
    const stacks: [string, SrcPart[]][] = [
      ['w45098519', [part('a', rect(0, 0, 90, 34), 0, 7.2), part('b', rect(10, 0, 78, 34), 7.2, 125), part('c', rect(10, 0, 78, 34), 139, 185)]],
      ['w48948265', [part('a', rect(0, 0, 70, 58), 0, 30), part('b', rect(0, 0, 64, 54), 30, 60), part('c', rect(0, 0, 54, 17), 60, 187)]],
      ['w45098517', [part('a', rect(0, 0, 42, 30), 0, 14.4), part('b', rect(10, 8, 24, 12), 14.4, 21.6), part('c', rect(0, -3, 45, 33), 21.6, 64.8)]],
      ['w393410566', [part('a', rect(0, 0, 42, 34), 0, 26), part('b', rect(12, 12, 18, 9), 26, 33.6), part('c', rect(2, 0, 38, 33), 33.6, 89)]],
      ['w627103707', [part('a', rect(0, 0, 58, 50), 0, 235)]],
    ];
    for (const [id, parts] of stacks) {
      const s = { ...src(id, parts), name: 'Tower' }, o: Override = id === 'w45098519' || id === 'w627103707' ? { roofline: 'crown', roofH: 14 } : {};
      for (const lod of [0, 1, 2] as const) {
        const d = emit(s, o, lod);
        expect(d.tris).toBeGreaterThan(0); expect(d.pos.every(Number.isFinite)).toBe(true);
        if (lod === 0) { expect(d.tris).toBeLessThan(40000); expect(d.infill.map((f) => f.role)).toContain('door'); }
        if (lod === 1) expect(d.tris).toBeLessThan(3000);
      }
    }
    expect(buildErrors).toEqual([]);
  });
  it('spends more close detail on high quality', () => {
    const b = resolveBuilding(SHAPES[0], KITS, { kit: 'glass', style: 'mullion' }), it0 = [{ b, layout: makeLayout(b, REGISTRY) }];
    const n = (q: number) => (buildTile(it0, 0, 0, 0, REGISTRY, q, true).close?.idx.length ?? 0) / 3;
    expect(n(0.8)).toBeGreaterThan(0);
    expect(n(1)).toBeGreaterThan(n(0.8));
  });
  it('avoids the long-bar night layout and hits the requested reflectance', () => {
    for (let s = 0; s < 2000; s += 37) expect((towerValue(calmSeed(s)) * 11.3) % 1).toBeGreaterThan(0.4);
    const g = glazing('#30343a', 0.25, true);
    expect(g.reflect).toBeGreaterThan(0.8); expect(g.reflect).toBeLessThan(1.3);
  });
});

describe('glass finish and tiers', () => {
  const item = (id: string, o: Override = {}) => { const b = resolveBuilding({ ...src(id, [part(id, rect(0, 0, 50, 36), 0, 120)]), name: 'Tower' }, KITS, { kit: 'glass', ...o }); return [{ b, layout: makeLayout(b, REGISTRY) }]; };
  it('keeps reflectance, tint and albedo in a believable range', () => {
    expect(realF0(0.75, true)).toBeLessThanOrEqual(0.36);
    expect(realF0(0.015, true)).toBeGreaterThan(0.08);
    const [r, , b] = hexToRgb(calmTint('#2f5a9a'));
    expect(b - r).toBeLessThan(0x9a - 0x2f);
    expect(hexToRgb(solidTone('#ffffff'))[0]).toBeLessThan(240);
    expect(hexToRgb(solidTone('#101010'))[0]).toBeGreaterThan(16);
  });
  it('calibrates reflectance when the facade buffer grows', () => {
    const p = item('gen1', { style: 'mullion' })[0].b.p, g = new Sink();
    const reg = (o: Parameters<typeof facadeFrom>[4]) => g.addFacade(facadeFrom(p, 0, 10, 0, o));
    while (g.build().facades.length < g.raw().fac.length) reg({});
    calibrator(reg, g, p, false)({ interior: 'office' });
    expect(g.build().facades.every(Number.isFinite)).toBe(true);
  });
  it('reads the tier from the sink', () => {
    const g = new Sink();
    expect(tierOf(g)).toBe(1);
    expect([0.5, 0.8, 1, 1.2].map((q) => { g.quality = q; return tierOf(g); })).toEqual([0, 1, 2, 3]);
    expect(nearestRoute(-537, 775).d).toBeLessThan(5);
  });
  it('builds every tier and spends more on high', () => {
    for (const id of ['gen1', 'gen2', 'gen3', 'w47345004', 'w47345003']) {
      const it0 = item(id, CHARACTER[id] ? {} : { style: 'mullion', roofline: 'parapet' });
      const n = (lod: 0 | 1, q: number) => { const d = buildTile(it0, lod, 0, 0, REGISTRY, q, lod === 0); expect(d.pos.every(Number.isFinite)).toBe(true); return d.tris; };
      expect(n(0, 0.5)).toBeGreaterThan(0);
      expect(n(0, 1.2)).toBeGreaterThan(n(0, 0.8));
      expect(n(1, 0.8)).toBeLessThan(3000);
      expect(n(1, 1)).toBeLessThan(6000);
    }
    expect(buildErrors).toEqual([]);
  }, 30000);
});

describe('glass ground-floor tenants', () => {
  it('gives each address a stable tenant unlike its neighbour', () => {
    const row = () => {
      const S = { places: [{ p: { x: 5, z: 0, name: 'Mapped', cat: 'bank', src: 'osm' as const }, used: false }], names: new Set<string>(), let: 0.7 };
      const out: Tenant[] = [];
      for (let i = 0; i < 40; i++) out.push(tenantAt(`b/0/1/${i}`, i * 8, 0, S, out[i - 1]));
      return out;
    };
    const a = row();
    expect(row()).toEqual(a);
    expect(a.some((q) => q.trade === 'bank')).toBe(true);
    for (let i = 1; i < a.length; i++) {
      expect(a[i].trade).not.toBe(a[i - 1].trade);
      expect(a[i].frame).not.toBe(a[i - 1].frame);
    }
  });
  it('signs the units along a long front', () => {
    const s = { ...src('w-tenants', [part('a', rect(-560, 760, 70, 40), 0, 120)]), c: [-525, 780] as Vec2 };
    const b = resolveBuilding(s, KITS, { kit: 'glass', style: 'mullion', gf: 8 });
    const d = buildTile([{ b, layout: makeLayout(b, REGISTRY) }], 0, 0, 0, REGISTRY, 0.8, true);
    expect(d.texts.length).toBeGreaterThan(3);
    expect(d.pos.every(Number.isFinite)).toBe(true);
    expect(buildErrors).toEqual([]);
  });
});

describe('glass surveyed addresses', () => {
  // beside a race route, where ground floors get their full treatment
  const item = (id: string, parts: SrcPart[], o: Override = {}) => {
    const b = resolveBuilding({ ...src(id, parts), c: [-525, 780], name: 'Tower' }, KITS, { kit: 'glass', ...o });
    return [{ b, layout: makeLayout(b, REGISTRY) }];
  };
  const stack = [part('a', rect(-560, 760, 80, 40), 0, 16), part('b', rect(-550, 765, 70, 30), 24, 150)];
  it('builds every surveyed address at every LOD', () => {
    for (const id of Object.keys(SURVEY)) {
      const it0 = item(id, stack);
      for (const lod of [0, 1, 2] as const) {
        const d = buildTile(it0, lod, 0, 0, REGISTRY, 0.8, false);
        if (!d.tris || !d.pos.every(Number.isFinite)) throw new Error(`${id} lod${lod}`);
        if (lod === 1) expect(d.tris).toBeLessThan(3000);
      }
    }
    expect(buildErrors).toEqual([]);
  }, 30000);
  it('models relief proud of the glazing on surveyed towers', () => {
    for (const [id, depth] of [['w47300930', 0.5], ['w47345221', 0.4], ['w48035153', 0.35], ['w172915350', 0.25]] as const) {
      const it0 = item(id, [part('a', rect(-560, 760, 70, 40), 0, 150)], { roofline: 'flat', roofH: 0 });
      const d = buildTile(it0, 0, 0, 0, REGISTRY, 0.8, true);
      let n = 0;
      for (let i = 0; i < d.idx.length; i += 3) {
        const q = [d.idx[i], d.idx[i + 1], d.idx[i + 2]]; if (d.kind[q[0] * 4] !== K_PLAIN) continue;
        const ys = q.map((v) => d.pos[v * 3 + 1]); if (Math.max(...ys) < 40 || Math.min(...ys) > 100) continue;
        const o = Math.max(...q.map((v) => { const x = d.pos[v * 3] + d.ox, z = d.pos[v * 3 + 2] + d.oz; return Math.max(-560 - x, x + 490, 760 - z, z - 800); }));
        if (o >= depth && o < 1.2) n++;
      }
      expect(n, id).toBeGreaterThan(40);
      expect((d.close?.idx.length ?? 0) / 3, id).toBeGreaterThan(1000);
    }
  });
  it('gives Robinson Road offices their own entrances and no shops', () => {
    for (const id of ['w172024966', 'w47345029', 'w172270395']) {
      const G = SURVEY[id].ground!, it0 = item(id, [part('a', rect(-560, 760, 70, 40), 0, 60)]);
      if (G.gf) expect(it0[0].layout.plans[0]!.height).toBe(G.gf);
      expect(it0[0].layout.frontages.every((f) => f.kind === 'lobby')).toBe(true);
      const d = buildTile(it0, 0, 0, 0, REGISTRY, 0.8, false);
      expect(d.texts.map((q) => q.text)).toContain(G.name);
      expect(d.texts.every((q) => q.text === G.name || q.text === 'Tower' || q.text === 'TOWER')).toBe(true);
      expect(item(id, [part('a', rect(-560, 760, 70, 40), 0, 60)], { gf: 6 })[0].layout.plans[0]!.height).toBe(6);
    }
  });
  it('lets shops to the trades seen at a surveyed address', () => {
    const only: Trade[] = ['mart', 'cafe'], S = { places: [], names: new Set<string>(), let: 1, only };
    const a = tenantAt('x/0/0/0', 0, 0, S), b = tenantAt('x/0/0/1', 8, 0, S, a);
    expect(only).toContain(a.trade); expect(only).toContain(b.trade); expect(b.trade).not.toBe(a.trade);
  });
});

describe('glass plain walls', () => {
  it('dresses plain walls seen from a race route', () => {
    const b = resolveBuilding({ ...src('w-plain', [part('a', rect(-560, 760, 60, 40), 0, 40)]), c: [-530, 780], name: 'Tower' }, KITS, { kit: 'glass', pattern: 'blank', base: 'blank', mat: 'concrete', roofline: 'flat', roofH: 0 });
    const kit = KITS.glass!;
    let found = 0, bare = 0;
    const probe = { ...REGISTRY, kits: { ...KITS, glass: { ...kit, build: (ctx: BuildCtx) => {
      const g = ctx.g, m = g.mark();
      // without a tier the kit leaves its walls as they are
      g.quality = undefined; kit.build(ctx); g.quality = 0.8;
      const list = findBlanks(ctx, m), v0 = g.vertexCount;
      dressBlanks(ctx, m, false);
      const P = g.raw().pos;
      for (const q of list) {
        found++;
        let n = 0;
        for (let v = v0; v < g.vertexCount; v++) {
          const x = P[v * 3] + g.ox - q.f.x, z = P[v * 3 + 2] + g.oz - q.f.z, s = x * q.f.tx + z * q.f.tz, d = x * q.f.nx + z * q.f.nz, h = P[v * 3 + 1] - q.f.y;
          if (s > -0.01 && s < q.w + 0.01 && h > -0.01 && h < q.h + 0.01 && d > 0.01 && d < 0.6) n++;
        }
        if (n < 8) bare++;
      }
    } } } };
    buildTile([{ b, layout: makeLayout(b, REGISTRY) }], 0, 0, 0, probe, 0.8, true);
    expect(found).toBeGreaterThan(0);
    expect(bare).toBe(0);
    expect(buildErrors).toEqual([]);
    expect(routeAhead(0, 90000, 0, 1, 100)).toBe(100);
  });
});
