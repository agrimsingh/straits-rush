import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { CITY_ASSET, createBuildingIndex, type Frontage } from '../../../buildings/api';
import { buildTile, makeLayout } from '../../../buildings/core/build';
import type { CityFile } from '../../../buildings/core/data';
import { pointInPoly } from '../../../buildings/core/geom';
import type { GroundPlan } from '../../../buildings/core/types';
import { REGISTRY } from '../../../buildings/registry';
import { Batch } from '../../kit/batch';
import snapshot from './building.fixture.json';
import { Colliders, makeSpace, shellColliders } from './collide';
import { crowds } from './crowd';
import { market } from './dress';
import { CORE_HALF, fitFront, LOBBY_END, WALL, WING_END, type Front } from './front';
import type { Ctx } from './geo';
import * as L from './layout';
import { lower } from './shell';
import { makeSigns } from './signs';
import { BUILDING, lx, lz, SITE, world, wx, wz } from './site';

function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

// The synced city data when present; otherwise a copy of the same building's record.
const asset = `public/__cursor/assets/${CITY_ASSET}`;
const city = (existsSync(asset) ? JSON.parse(readFileSync(asset, 'utf8')) : snapshot) as CityFile;
const index = createBuildingIndex(city, null);
const sg = run(makeSigns(null));

function groundFloor(F: Front) {
  const c: Ctx = { b: new Batch(), g: new Batch(), gl: new Batch(), d: new Batch(), m: new Batch(), col: new Colliders(), blobs: [], sg, detail: 1, fans: [] };
  shellColliders(c.col, F); run(lower(c, -0.15, F)); run(market(c, F));
  return c;
}

/** Walk from the street through every gap to the foot of the stair and the escalator. */
function walkIn(F: Front) {
  const base = F.bay.floorY, space = makeSpace(groundFloor(F).col, base, () => base - 0.15, F);
  for (const [a, e] of F.gaps) {
    const w = new WalkWorld();
    w.city = { groundAt: () => ({ y: base - 0.15 }), wallAt: () => null };
    w.add(space);
    const wk = new Walker(w), x = (a + e) / 2;
    expect(wk.place(world(x, -0.15, F.z - 4, base))).toBe(true);
    for (const [tx, tz] of [[x, F.z + 1.6], [Math.min(Math.max(-1, F.v0 + 0.8), F.v1 - 0.8), 4.2], [-1.0, 4.6], [0.9, 4.4]]) for (let t = 0; ; t++) {
      const dx = wx(tx, tz) - wk.pos.x, dz = wz(tx, tz) - wk.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.3) break;
      if (t > 600) throw new Error(`stuck at ${lx(wk.pos.x, wk.pos.z).toFixed(2)},${lz(wk.pos.x, wk.pos.z).toFixed(2)} from gap at ${x.toFixed(2)}`);
      wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: false });
    }
  }
  for (const { group } of crowds(base, F)) for (const p of group.paths ?? []) if (p.kind === 'stairs') {
    for (let i = 1; i < 3; i++) {
      const a = p.points[i - 1], b = p.points[i];
      for (let t = 0; t <= 1; t += 0.05) expect(space.wallAt!({ x: a.x + (b.x - a.x) * t, y: a.y, z: a.z + (b.z - a.z) * t }, 0.15, 1.7)).toBeNull();
    }
  }
}

describe('chinatown-complex on the real building', () => {
  const F = fitFront(index.frontages(BUILDING));

  it('opens a frontage and clears the way through the city collider', () => {
    expect(F, `no frontage of ${BUILDING} fits the entrance`).not.toBeNull();
    expect(index.setFrontageOpen(F!.bay.id!, 'full')).toBe(true);
    for (const id of F!.clear) expect(index.setFrontageOpen(id, 'door', { hideCollider: 'opening' })).toBe(true);
    for (const [a, e] of F!.gaps) for (let z = F!.z - 1.5; z < F!.z + 1.5; z += 0.25) {
      const x = (a + e) / 2;
      expect(index.resolveCircle(wx(x, z), F!.bay.floorY + 0.2, wz(x, z), 0.3, 1.2).hit, `city collider at ${x},${z}`).toBe(false);
    }
    index.clearOpenFrontages();
  });

  it('keeps the hall and lobby inside the podium', () => {
    const f = index.getFrontage(F!.bay.id!)!, part = index.resolved(BUILDING)!.parts[f.part];
    for (const [x, z] of [[L.HALL.x0, L.HALL.z0], [L.HALL.x1, L.HALL.z0], [L.HALL.x0, L.HALL.z1], [L.HALL.x1, L.HALL.z1], [F!.v0, F!.z + 0.1], [F!.v1, F!.z + 0.1]])
      expect(pointInPoly(wx(x, z), wz(x, z), part.poly, part.holes), `${x},${z}`).toBe(true);
    expect(F!.bay.floorY + L.ROOF).toBeLessThan(part.y1);
  });

  it('has no city geometry left in the doorway or on the ground floor', () => {
    const d = buildTile([{ ...index.visual(BUILDING), mod: index.modFor(BUILDING) }], 0, SITE.x, SITE.z, REGISTRY, 1, true);
    const gone = new Set([F!.bay.id, ...F!.clear]), hidden = new Uint8Array(d.idx.length);
    for (const i of d.infill) if (gone.has(i.frontage)) hidden.fill(1, i.istart, i.istart + i.icount);
    const V = (v: number) => { const x = d.pos[v * 3] + d.ox, z = d.pos[v * 3 + 2] + d.oz; return [lx(x, z), d.pos[v * 3 + 1] - F!.bay.floorY, lz(x, z)]; };
    // x0, x1, y0, y1, z0, z1
    const vols = [
      ...F!.gaps.map(([a, e]) => [a + 0.02, e - 0.02, 0.1, F!.top - 0.02, F!.z - 1, F!.z + WALL]),
      [F!.v0 + 0.05, F!.v1 - 0.05, 0.1, L.SOFFIT - 0.05, F!.z + WALL, LOBBY_END],
      [F!.l0 + 0.05, F!.l1 - 0.05, 0.1, L.SOFFIT - 0.05, F!.link, LOBBY_END],
      [F!.v0 + 0.05, -CORE_HALF, 0.1, L.SOFFIT - 0.05, LOBBY_END, WING_END],
      [L.MARKET.x0 + 0.05, L.MARKET.x1 - 0.05, 0.1, L.SOFFIT - 0.05, LOBBY_END, L.MARKET.z1],
      [L.CORE.x0, L.SIDE.x1 - 0.05, 0.1, L.SOFFIT - 0.05, L.MARKET.z1, L.SIDE.z1],
    ].filter((v) => v[1] > v[0]);
    for (let k = 0; k < d.idx.length; k += 3) {
      if (hidden[k]) continue;
      const p = [V(d.idx[k]), V(d.idx[k + 1]), V(d.idx[k + 2])];
      const lo = [0, 1, 2].map((i) => Math.min(p[0][i], p[1][i], p[2][i])), hi = [0, 1, 2].map((i) => Math.max(p[0][i], p[1][i], p[2][i]));
      for (const v of vols) {
        if ([0, 1, 2].some((i) => hi[i] <= v[i * 2] || lo[i] >= v[i * 2 + 1])) continue;
        const n = Math.min(40, Math.ceil(Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 0.2) + 1);
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
          const q = [0, 1, 2].map((a) => p[0][a] + ((p[1][a] - p[0][a]) * i + (p[2][a] - p[0][a]) * j) / n);
          if ([0, 1, 2].every((a) => q[a] > v[a * 2] && q[a] < v[a * 2 + 1])) throw new Error(`city geometry inside the venue at ${q.map((s) => s.toFixed(2))}`);
        }
      }
    }
  });

  it('lets visitors walk in', () => { walkIn(F!); });
});

describe('chinatown-complex on other facades', () => {
  /** Frontages the same building would get from a kit with a different ground plan. */
  const refit = (plan: Partial<GroundPlan>): Frontage[] => {
    const b = index.resolved(BUILDING)!, kit = REGISTRY.kits[b.p.kit];
    const kits = { ...REGISTRY.kits, [b.p.kit]: { ...kit, plan: (q: typeof b, part: (typeof b.parts)[number]) => ({ ...kit.plan!(q, part), edgeUnit: undefined, unitKind: undefined, ...plan }) } };
    return makeLayout(b, { ...REGISTRY, kits }).frontages;
  };
  const cases: [string, Partial<GroundPlan>][] = [
    ['4 m bays', { unit: 4 }], ['6 m bays', { unit: 6 }], ['7.3 m bays', { unit: 7.3 }], ['8 m bays', { unit: 8 }], ['12 m bays', { unit: 12 }], ['20 m bays', { unit: 20 }],
    ['flush front', { recess: 0 }], ['shallow arcade', { recess: 1.5 }], ['deeper arcade', { recess: 3.8 }],
  ];
  for (const [name, plan] of cases) it(`fits ${name}`, () => {
    const list = refit(plan), F = fitFront(list);
    expect(F).not.toBeNull();
    expect(list.some((f, i) => Math.abs(f.width - index.frontages(BUILDING)[i]?.width) > 0.1 || Math.abs(f.recess - index.frontages(BUILDING)[i].recess) > 0.1)).toBe(true);
    for (const r of F!.rooms) expect(r.x1 <= F!.v0 || r.x0 >= F!.v1).toBe(true);
    walkIn(F!);
  });
});
