import { beforeAll, describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { pointInRing } from '../../../landmarks/_kit/api';
import { AW, CELLS } from './atlas';
import { generate } from './build';
import { crowds, occupancy, spots } from './crowd';
import type { B } from './ctx';
import def from './def';
import { ARRIVAL, FRONT, LIVE, lx, lz, REAR, VOL, VOLUME, world, wx, wz } from './frame';
import { face, G } from './geo';
import * as L from './layout';
import { sculptReady } from './sculpt';
import { run } from './sdf';
import { makeSpace, outline, streetSpot, type Bodies } from './walk';

const BASE = def.floorY(() => 4);
let b: B;
beforeAll(async () => { await sculptReady(); b = run(generate(0.5)); });

function rig(bodies?: Bodies) {
  const w = new WalkWorld();
  w.city = { groundAt: () => ({ y: BASE }), wallAt: () => null };
  const space = makeSpace(b.grid, BASE, () => BASE, bodies);
  w.add(space);
  return { wk: new Walker(w), space };
}
function follow(wk: Walker, pts: [number, number][]) {
  for (const [x, z] of pts) {
    for (let t = 0; ; t += 1 / 30) {
      const dx = wx(x, z) - wk.pos.x, dz = wz(x, z) - wk.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.3) break;
      if (t > 40) throw new Error(`stuck at ${lx(wk.pos.x, wk.pos.z).toFixed(2)},${lz(wk.pos.x, wk.pos.z).toFixed(2)} heading to ${x},${z}`);
      wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: false });
    }
  }
}

const ROUTE: [number, number][] = [[0, 16.5], [0, 9], [7, 8.5], [7, -14], [7.55, -16.5], [7.55, -18.5], [0, -18.5], [-7.55, -18.5], [-7.55, -16.5], [-7, -14], [-7, -8.4], [0, -8.4], [-1.25, -8], [-1.25, -3], [0, -2], [0, 9]];
const everyone = (): Bodies => { const s = spots(); return { xz: Float32Array.from(s.flatMap((q) => [q.x, q.z])), n: s.length }; };
const badNormals = (g: G) => { let n = 0; for (let i = 0; i < g.nor.n; i += 3) if (!(Math.abs(Math.hypot(g.nor.a[i], g.nor.a[i + 1], g.nor.a[i + 2]) - 1) < 0.01)) n++; return n; };

describe('buddha-tooth', () => {
  it('gives every vertex a unit normal', () => {
    for (const [name, g] of [['shell', b.a], ['detail', b.d], ['ornament', b.c], ['figures', b.fig], ...b.inst.map((i) => [i.name, i.g])] as [string, G][]) expect(badNormals(g), name).toBe(0);
  });

  it('collapses degenerate quads', () => {
    const g = new G();
    face(g, [0, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1]);
    face(g, [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0], [0, 0, -1]);
    face(g, [0, 0, 0], [1, 0, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1]);
    expect(g.ni).toBe(6); expect(badNormals(g)).toBe(0);
    expect(g.nor.a[2]).toBeCloseTo(1); expect(g.nor.a[11]).toBeCloseTo(-1);
  });

  it('keeps the rear passage under the landmark ceiling', () => {
    for (const g of [b.a, b.d]) for (let i = 0; i < g.pos.n; i += 3) if (g.pos.a[i + 2] < L.ZB - 0.1) expect(g.pos.a[i + 1]).toBeLessThan(3.2);
  });

  it('stops the player at worshippers without closing the aisles', () => {
    const { wk, space } = rig(everyone());
    for (const s of spots()) expect(space.wallAt!(world(s.x, 0, s.z, BASE), 0.28, 1.7)).not.toBeNull();
    wk.place(world(ARRIVAL.x, 0, ARRIVAL.z, BASE));
    follow(wk, ROUTE);
    const s = spots().find((q) => q.pinned && q.pose === 'pray')!;
    wk.place(world(s.x, 0, s.z + 1.5, BASE));
    const dx = wx(0, -1) - wx(0, 0), dz = wz(0, -1) - wz(0, 0);
    for (let i = 0; i < 90; i++) wk.update(1 / 30, { x: dx, z: dz, run: false, jump: false });
    expect(Math.hypot(lx(wk.pos.x, wk.pos.z) - s.x, lz(wk.pos.x, wk.pos.z) - s.z)).toBeGreaterThan(0.45);
    expect(lz(wk.pos.x, wk.pos.z)).toBeGreaterThan(s.z);
  });

  it('keeps geometry inside the hall volume and the hero budget', () => {
    let tris = 0;
    for (const g of [b.a, b.d, b.c, b.fig]) {
      tris += g.ni / 3;
      for (let i = 0; i < g.pos.n; i += 3) {
        const x = g.pos.a[i], y = g.pos.a[i + 1], z = g.pos.a[i + 2];
        const ok = Math.abs(x) <= VOL.x + 0.05 && y <= VOL.top + 0.05 && y > -0.1 && z >= (LIVE ? L.rearEnd : VOL.z0) - 0.05 && z <= (LIVE ? L.frontEnd : VOL.z1) + 0.05;
        if (!ok) throw new Error(`outside volume at ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`);
      }
    }
    for (const i of b.inst) tris += (i.g.ni / 3) * i.at.length;
    expect(tris).toBeLessThan(1_000_000);
    expect(b.inst.find((i) => i.name === 'niches')!.at.length).toBe(100);
    expect(b.inst.length + 4).toBeLessThan(60);
    if (VOLUME) expect(L.CEIL).toBeLessThanOrEqual(VOLUME.topY - VOLUME.floorY + 0.01);
  });

  it('is a calm walking space', () => {
    const { wk, space } = rig();
    expect(space.noKart && space.noJump && space.exclusive).toBe(true);
    expect(space.maxSpeed).toBe(2);
    expect(wk.place(def.arrival(BASE).pos)).toBe(true);
    const x0 = wk.pos.x, z0 = wk.pos.z, dx = wx(0, 0) - x0, dz = wz(0, 0) - z0, d = Math.hypot(dx, dz);
    for (let i = 0; i < 90; i++) { wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: true }); expect(wk.pos.y).toBeCloseTo(BASE, 2); }
    expect(Math.hypot(wk.pos.x - x0, wk.pos.z - z0)).toBeLessThan(6.2);
  });

  it('connects the vestibule, both aisles and the rear corridor', () => {
    const { wk } = rig();
    expect(wk.place(world(ARRIVAL.x, 0, ARRIVAL.z, BASE))).toBe(true);
    follow(wk, [...ROUTE]);
  });

  it.runIf(LIVE)('walks through both landmark doorways', () => {
    const { wk } = rig();
    wk.place(world(FRONT!.x, 0, L.frontEnd + 2, BASE));
    follow(wk, [[FRONT!.x, 15], [FRONT!.x, L.frontEnd + 2]]);
    wk.place(world(REAR!.x, 0, L.rearEnd - 2, BASE));
    follow(wk, [[REAR!.x, -18.5], [REAR!.x, L.rearEnd - 2]]);
  });

  it('recovers inside and exits to the street', () => {
    const { space } = rig(), ring = outline();
    for (let z = -18; z < 17; z += 5) for (const x of [-7, 0, 7]) {
      const p = world(x, 0, z, BASE), r = space.refugeAt!(p)!.pos, e = space.exitAt!(p)!.pos;
      expect(space.wallAt!(r, 0.5, 1.7)).toBeNull();
      expect(pointInRing(lx(e.x, e.z), lz(e.x, e.z), ring)).toBe(false);
    }
    const seen = new Set<string>(); let p = world(0, 0, 2, BASE);
    for (let i = 0; i < 5; i++) { p = space.refugeAt!(p)!.pos; seen.add(`${p.x},${p.z}`); }
    expect(seen.size).toBe(5);
    for (const f of [true, false]) { const p = streetSpot(f, BASE, () => 4).pos; expect(L.inside(lx(p.x, p.z), lz(p.x, p.z))).toBe(false); }
  });

  it('places worshippers inside during visiting hours', () => {
    expect(occupancy(3)).toBe(0); expect(occupancy(11)).toBe(1);
    for (const c of crowds(BASE)) for (const s of c.group.spots ?? []) expect(L.inside(lx(s.pos.x, s.pos.z), lz(s.pos.x, s.pos.z))).toBe(true);
  });

  it('packs the atlas without overlap', () => {
    const c = Object.values(CELLS);
    c.forEach(([x, y, w, h], i) => {
      expect(x + w <= AW && y + h <= AW).toBe(true);
      for (const [a, q, e, f] of c.slice(i + 1)) expect(x < a + e && a < x + w && y < q + f && q < y + h).toBe(false);
    });
  });
});
