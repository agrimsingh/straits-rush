import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createBuildingIndex } from '../../api';
import { buildErrors, emitBuilding, frontageFrame } from '../../core/build';
import type { Registry } from '../../core/build';
import { packRing } from '../../core/data';
import type { CityFile } from '../../core/data';
import { Rng, orient } from '../../core/geom';
import { F_ALL, Sink, frameOf } from '../../core/sink';
import { KIT_IDS } from '../../core/types';
import type { Lod } from '../../core/types';
import { REGISTRY } from '../../registry';
import { GLYPH_ASSET } from '../../text';
import { FontPack, shape } from '../../text/glyphs';
import { onRoute } from './budget';
import { signCopy } from './copy';
import layer, { FRONTS, MAX_TRIS, SCHEMES, describeFront } from './index';
import { TRADES } from './names';
import { MENU_WORDS } from './props';
import { FLAG_WORDS } from './tenants';
import { isRoomId } from '../../rooms/catalog';
import { BAY_TAG, setRoomsLive } from '../../rooms/pin';

const CATS = ['restaurant', 'kopitiam', 'bar', 'goldsmith', 'convenience', 'tcm', 'cafe', 'bank', 'florist', 'clinic'];

function city(d = 6, named = true) {
  const ring = (x: number): [number, number][] => orient([[x, 100], [x + 48, 100], [x + 48, 130], [x, 130]]);
  const f: CityFile = {
    v: 1, release: 't', bounds: [-2000, -500, 0, 500], strs: ['', 'South Bridge Road', ...CATS],
    b: KIT_IDS.map((_, i) => {
      const x = -1900 + i * 100, p = packRing(ring(x));
      return { i: `w${i}`, p, c: [(x + 24) * 10, 1150] as [number, number], m: [{ i: `w${i}a`, p, y: [0, 14] as [number, number], e: [0, 4, 3, 1, 0, 4, 4, 1, 0, 6, 3, 1, 0, 4, 2, 1] }], h: 14, q: 0, d, g: 4, n: 'Harbour House',
        pl: (named ? CATS : []).map((c, k) => [(x + k * 5) * 10, 1010, `Sample ${c} House`, k + 2, 1, k % 3 ? 0 : { zh: '金莊咖啡' }, 0] as any) };
    }),
  };
  return createBuildingIndex(f, null);
}

describe('storefronts', () => {
  const idx = city();
  const costs: number[] = [];
  const reg: Registry = { ...REGISTRY, fronts: { begin: layer.begin, build: (c, f, fr, p) => { const t = c.g.triCount; layer.build(c, f, fr, p); costs.push(c.g.triCount - t); } } };
  const run = (id: string, lod: Lod) => { const g = new Sink(); emitBuilding(g, idx.resolved(id)!, idx.layout(id)!, lod, reg); return g.build(); };

  it('stay within budget for every type and scheme', () => {
    let seen = 0;
    KIT_IDS.forEach((kit, i) => FRONTS.forEach((t, j) => {
      idx.setOverride(`w${i}`, { kit, base: j % 4 === 3 ? 'lobby' : 'shops', arcade: j % 2 ? 2.4 : 0, x: { storefront: t, signScheme: SCHEMES[(i + j) % 6], signage: 1, shopAwning: i % 2 } });
      costs.length = 0; const d = run(`w${i}`, 0); seen += costs.length;
      expect(Math.max(0, ...costs)).toBeLessThanOrEqual(MAX_TRIS);
      expect(d.pos.every(Number.isFinite)).toBe(true);
      costs.length = 0; run(`w${i}`, 1);
      expect(Math.max(0, ...costs)).toBeLessThanOrEqual(8);
    }));
    expect(seen).toBeGreaterThan(200);
    expect(buildErrors).toEqual([]);
  }, 30000);

  it('spend more on high tiers and keep interiors inside the infill', () => {
    idx.setOverride('w1', { kit: 'concrete', base: 'shops', arcade: 2.4, x: { storefront: 'glazing', signage: 1 } });
    const b = idx.resolved('w1')!, L = idx.layout('w1')!;
    const bare: Registry = { ...REGISTRY, roofs: { build() {} }, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, autoRelief: false, build() {}, plan: undefined } } };
    const tris = (q: number) => {
      costs.length = 0; const g = new Sink(); g.quality = q; g.closeOn = q > 0.6; emitBuilding(g, b, L, 0, reg, q);
      expect(Math.max(0, ...costs)).toBeLessThanOrEqual(MAX_TRIS);
      return costs.reduce((s, v) => s + v, 0);
    };
    const low = tris(0.5), mid = tris(0.8), high = tris(1), ultra = tris(1.2);
    expect(low).toBeLessThan(mid); expect(mid).toBeLessThan(high); expect(high).toBeLessThanOrEqual(ultra);
    const g = new Sink(); g.quality = 1.2; g.closeOn = true; emitBuilding(g, b, L, 0, bare, 1.2);
    const d = g.build(), gone = new Set<number>();
    for (const q of d.infill) for (let i = q.istart; i < q.istart + q.icount; i++) gone.add(i);
    let left = 0, removed = 0;
    for (const f of L.frontages) {
      const fr = frontageFrame(f);
      const inside = (vi: number) => { const x = d.pos[vi * 3] - fr.x, z = d.pos[vi * 3 + 2] - fr.z, s = x * fr.tx + z * fr.tz; return s > f.opening.from + 0.3 && s < f.opening.to - 0.3 && x * fr.nx + z * fr.nz < -1.2 && x * fr.nx + z * fr.nz > -10; };
      for (let i = 0; i < d.idx.length; i++) if (inside(d.idx[i])) { if (gone.has(i)) removed++; else left++; }
      for (const vi of d.close?.idx ?? []) if (inside(vi)) left++;
    }
    expect(removed).toBeGreaterThan(0); expect(left).toBe(0);
    expect(onRoute(600, -760)).toBe(true); expect(onRoute(-1900, 100)).toBe(false);
  });

  it('leave the doorway clear in full opening', () => {
    for (const t of FRONTS) {
      idx.setOverride('w1', { kit: 'concrete', base: 'shops', arcade: 0, x: { storefront: t } });
      const g = new Sink();
      const bare: Registry = { ...REGISTRY, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, build() {}, plan: undefined } } };
      const L = idx.layout('w1')!; emitBuilding(g, idx.resolved('w1')!, L, 0, bare);
      const d = g.build(), f = L.frontages[0], fr = frontageFrame(f);
      const gone = new Set<number>();
      for (const q of d.infill) for (let i = q.istart; i < q.istart + q.icount; i++) gone.add(i);
      expect(d.infill.some((q) => q.frontage === f.id)).toBe(true);
      for (let i = 0; i < d.idx.length; i++) {
        if (gone.has(i)) continue;
        const v = d.idx[i] * 3, x = d.pos[v] - fr.x, z = d.pos[v + 2] - fr.z, h = d.pos[v + 1] - fr.y;
        const s = x * fr.tx + z * fr.tz, dd = x * fr.nx + z * fr.nz, door = f.doors[0];
        const blocking = Math.abs(s - door.along) < door.width / 2 - 0.15 && h > 0.2 && h < 2 && Math.abs(dd) < 0.8;
        expect(blocking, t).toBe(false);
      }
    }
  });

  it('keep downtown fronts within budget and leave doorways clear', () => {
    const city1 = city(1), costs1: number[] = [];
    const reg1: Registry = { ...REGISTRY, fronts: { begin: layer.begin, build: (c, f, fr, p) => { expect(describeFront(c, f, p).urban).toBe(true); const t = c.g.triCount; layer.build(c, f, fr, p); costs1.push(c.g.triCount - t); } } };
    let seen = 0;
    for (const kit of ['concrete', 'mall', 'condo'] as const) for (const t of ['glazing', 'office', 'entrance', 'condo', 'kopitiam', 'minimart', 'goldsmith']) for (const arcade of [0, 3]) {
      city1.setOverride('w1', { kit, base: 'shops', arcade, x: { storefront: t, signage: 1, canopy: arcade ? 0 : 5 } });
      const b = city1.resolved('w1')!, L = city1.layout('w1')!;
      costs1.length = 0; const g = new Sink(); emitBuilding(g, b, L, 0, reg1); seen += costs1.length;
      expect(Math.max(0, ...costs1)).toBeLessThanOrEqual(MAX_TRIS);
      expect(g.build().pos.every(Number.isFinite)).toBe(true);
      costs1.length = 0; emitBuilding(new Sink(), b, L, 1, reg1);
      expect(Math.max(0, ...costs1)).toBeLessThanOrEqual(8);
      if (arcade || kit !== 'concrete') continue;
      const bare: Registry = { ...REGISTRY, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, build() {}, plan: undefined } } };
      const h = new Sink(); emitBuilding(h, b, L, 0, bare);
      const d = h.build(), f = L.frontages[0], fr = frontageFrame(f), door = f.doors[0], gone = new Set<number>();
      for (const q of d.infill) for (let i = q.istart; i < q.istart + q.icount; i++) gone.add(i);
      let blocked = 0;
      for (let i = 0; i < d.idx.length; i++) {
        if (gone.has(i)) continue;
        const v = d.idx[i] * 3, x = d.pos[v] - fr.x, z = d.pos[v + 2] - fr.z, y = d.pos[v + 1] - fr.y;
        if (Math.abs(x * fr.tx + z * fr.tz - door.along) < door.width / 2 - 0.15 && y > 0.2 && y < 2 && Math.abs(x * fr.nx + z * fr.nz) < 0.8) blocked++;
      }
      expect(blocked, t).toBe(0);
    }
    expect(seen).toBeGreaterThan(100);
    expect(buildErrors).toEqual([]);
  }, 30000);

  it('mount lobby names on the host canopy and keep tenants stable across LODs', () => {
    const c1 = city(1, false);
    c1.setOverride('w1', { kit: 'concrete', base: 'lobby', arcade: 0 });
    let L = c1.layout('w1')!; const b = c1.resolved('w1')!, f = L.frontages[0], fr = frontageFrame(f);
    const host: Registry = { ...REGISTRY, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, build(c) { c.g.surf('metal', '#888888'); c.g.box(fr, -1, 4, 0, f.width + 1, 4.6, 5, F_ALL); } } } };
    const g = new Sink(); emitBuilding(g, b, L, 0, host);
    const d = g.build(), v = d.texts[0].v * 3;
    expect((d.pos[v] - fr.x) * fr.nx + (d.pos[v + 2] - fr.z) * fr.nz).toBeGreaterThan(5);
    expect(d.pos[v + 1] - fr.y).toBeGreaterThan(3.7);

    c1.setOverride('w1', { kit: 'concrete', base: 'shops' });
    L = c1.layout('w1')!;
    const names = (lod: Lod) => { const m = new Map<string, string>(); emitBuilding(new Sink(), c1.resolved('w1')!, L, lod, { ...REGISTRY, fronts: { begin: layer.begin, build: (c, q, _r, p) => { m.set(q.id, describeFront(c, q, p).copy?.main ?? ''); } } }); return m; };
    const near = names(0), far = names(1);
    expect([...near.values()].filter(Boolean).length).toBeGreaterThan(near.size / 2);
    for (const [id, n] of far) expect(near.get(id)).toBe(n);
    // distant signs keep their lettering and lit bays light the pavement
    const g1 = new Sink(); emitBuilding(g1, c1.resolved('w1')!, L, 1, { ...REGISTRY, fronts: layer });
    const d1 = g1.build();
    expect(d1.texts.filter((t) => t.far).length).toBeGreaterThan(near.size / 2);
    expect(d1.spill?.length).toBeGreaterThan(0);
  });

  it('give each address a stable tenant unlike its neighbour', () => {
    const c1 = city(1, false);
    c1.setOverride('w1', { kit: 'concrete', base: 'shops', arcade: 2.4, x: { signage: 1 } });
    const L = c1.layout('w1')!;
    const tenants = (lod: Lod, q: number) => {
      const m: ReturnType<typeof describeFront>[] = [], g = new Sink(); g.quality = q;
      emitBuilding(g, c1.resolved('w1')!, L, lod, { ...REGISTRY, fronts: { begin: layer.begin, build: (c, f, _r, p) => { m.push(describeFront(c, f, p)); } } }, q);
      return m;
    };
    const a = tenants(0, 0.8), b = tenants(1, 1.2);
    const byKey = new Map(a.map((l) => [l.tenant.key, l.tenant]));
    expect(b.length).toBeGreaterThan(0);
    for (const l of b) expect(l.tenant).toEqual(byKey.get(l.tenant.key));
    expect(new Set(a.map((l) => l.tenant.key)).size).toBe(a.length);
    a.forEach((l, i) => {
      expect(isRoomId(l.tenant.room)).toBe(true);
      if (i) { expect(l.bg).not.toBe(a[i - 1].bg); expect(l.tenant.sign.layout).not.toBe(a[i - 1].tenant.sign.layout); }
    });
  });

  it('furnish bays and add relief in front of live rooms without changing the base mesh', () => {
    const c1 = city(1, false);
    const bare: Registry = { ...REGISTRY, roofs: { build() {} }, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, autoRelief: false, build() {}, plan: undefined } }, fronts: layer };
    setRoomsLive(true);
    try {
      for (const arcade of [0, 2.4]) {
        c1.setOverride('w1', { kit: 'concrete', base: 'shops', arcade, x: { storefront: 'glazing', signage: 1 } });
        const b = c1.resolved('w1')!, L = c1.layout('w1')!;
        const make = (close: boolean) => { const g = new Sink(); g.quality = 1; g.closeOn = close; emitBuilding(g, b, L, 0, bare, 1); return g.build(); };
        const off = make(false), on = make(true);
        expect(on.idx.length).toBe(off.idx.length);
        expect(on.pos.every(Number.isFinite)).toBe(true);
        expect(on.close!.idx.length / 3).toBeGreaterThan(L.frontages.length * 100);
        expect(on.close!.chunks.some((q) => q.frontage && q.shadow === 'swap')).toBe(true);
        // furnished bays carry baked light and close on a marked pane
        let lit = 0, backs = 0;
        for (let i = 0; i < off.kind.length; i += 4) {
          if (off.kind[i] === 4 && off.kind[i + 3] > 8 && off.kind[i + 3] < 248) lit++;
          if (off.kind[i] === 2 && off.nrm[i + 3] === BAY_TAG) backs++;
        }
        expect(lit).toBeGreaterThan(200); expect(backs).toBeGreaterThan(0);
        // no shared bay opens behind a furnished one
        const own = new Set(on.infill.filter((f) => { for (let i = f.istart; i < f.istart + f.icount; i += 3) if (on.nrm[on.idx[i] * 4 + 3] === BAY_TAG && on.kind[on.idx[i] * 4] === 2) return true; return false; }).map((f) => f.frontage));
        for (const c of on.close!.chunks) { const v = on.close!.idx[c.start]; if (on.kind[v * 4] === 2 && on.kind[v * 4 + 3] === 2) expect(own.has(c.frontage!)).toBe(false); }
      }
      expect(buildErrors).toEqual([]);
    } finally { setRoomsLive(false); }
  });

  it('dress blind downtown walls only', () => {
    const c1 = city(1, false);
    const tris = (wallDress: number, glazed: boolean) => {
      c1.setOverride('w1', { kit: 'concrete', base: 'plain', x: { wallDress } });
      const b = c1.resolved('w1')!, L = c1.layout('w1')!; let n = 0;
      const reg2: Registry = { ...REGISTRY, roofs: { build() {} }, kits: { ...REGISTRY.kits, concrete: { ...REGISTRY.kits.concrete, build(c) {
        for (const e of c.parts[0].edges) { if (glazed) c.g.facade(c.spec(c.parts[0].p, { pattern: 'grid' })); else c.g.surf('concrete', '#999999'); c.g.rect(frameOf(e, c.b.groundY), 0, 0, e.len, 10); }
      } } }, fronts: { begin: (c) => { const t = c.g.triCount; layer.begin!(c); n += c.g.triCount - t; }, build() {} } };
      emitBuilding(new Sink(), b, L, 0, reg2);
      return n;
    };
    expect(tris(1, false)).toBeGreaterThan(50);
    expect(tris(1, true)).toBe(0);
    expect(tris(0, false)).toBe(0);
  });

  const pack = `public/__cursor/assets/${GLYPH_ASSET}`;
  it.skipIf(!existsSync(pack))('spell invented names with shipped glyphs', () => {
    const p = new FontPack(new Uint8Array(readFileSync(pack)));
    for (const w of [...FLAG_WORDS, ...MENU_WORDS]) expect(shape(p, w, 'bold').length, w).toBe(w.length);
    for (const t of TRADES) for (const ch of new Set(t.copy.main + (t.copy.sub ?? ''))) if (ch.trim()) expect(shape(p, ch, t.copy.face).length, ch).toBeGreaterThan(0);
  });

  it('prefer recorded names and keep generic copy appropriate', () => {
    const r = new Rng(3), f = { name: 'Pizza Roma', names: {}, category: 'restaurant', kind: 'food' as const, cuisine: 'italian' };
    expect(signCopy(f, 'zh', false, r)!.sub).toBeUndefined();
    expect(signCopy({ ...f, name: 'Hup Seng', names: { zh: '合成' } }, null, false, r)).toMatchObject({ main: '合成', sub: 'Hup Seng', generic: false });
    expect(signCopy({ ...f, name: 'Kumar Stores', category: 'convenience', kind: 'shop', cuisine: undefined }, 'ta', false, { chance: () => true, pick: r.pick.bind(r) } as unknown as Rng)!.lang).toBe('ta');
  });
});
