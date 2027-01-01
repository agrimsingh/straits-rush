import { describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { landmarkIndex, pointInRing } from '../../../landmarks/_kit/api';
import { generate } from './build';
import { makeSpace, spaceOutline } from './collide';
import { crowds } from './crowd';
import def from './def';
import { lx, lz, TOP, VOLUME, world, wx, wz } from './frame';
import * as L from './layout';
import { TENANTS } from './tenants';

const BASE = def.floorY(() => 4);
const gen = generate(0.7);
let r = gen.next();
while (!r.done) r = gen.next();
const G = r.value;

function rig() {
  const w = new WalkWorld();
  w.city = { groundAt: () => ({ y: BASE }), wallAt: () => null };
  const space = makeSpace(G.col, BASE, () => BASE);
  w.add(space);
  return { wk: new Walker(w), space };
}
const at = (d: L.Door, o: number): [number, number] => [d.x + d.out[0] * o, d.z + d.out[1] * o];

/** Steer toward each waypoint; fails if one isn't reached. */
function follow(wk: Walker, pts: [number, number][]) {
  for (const [x, z] of pts) {
    let t = 0;
    for (;;) {
      const dx = wx(x, z) - wk.pos.x, dz = wz(x, z) - wk.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.35) break;
      if ((t += 1 / 30) > 40) throw new Error(`stuck at ${lx(wk.pos.x, wk.pos.z).toFixed(2)},${lz(wk.pos.x, wk.pos.z).toFixed(2)},${(wk.pos.y - BASE).toFixed(2)} heading to ${x},${z}`);
      wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: false });
    }
  }
}

describe('the-shoppes', () => {
  it('fits inside the landmark volume', () => {
    expect(VOLUME).toBeTruthy();
    for (const b of [[G.mask, G.leaves], [G.shell, ...G.chunks.map((c) => c.k)].flatMap((k) => k.all), ...G.chunks.flatMap((c) => c.cells.flatMap((e) => [e.d, e.f]))].flat()) {
      const a = b.pos.a;
      for (let i = 0; i < b.pos.n; i += 3) {
        const x = a[i], y = a[i + 1], z = a[i + 2];
        if (!pointInRing(wx(x, z), wz(x, z), VOLUME!.ring) || BASE + y > VOLUME!.topY + 0.01) throw new Error(`outside volume at ${x},${y},${z}`);
      }
    }
    // The upper hall is drawn folded into the shell from every reachable eye height.
    for (const b of [G.top.sky, G.top.ends, ...G.top.k.all]) for (let i = 0; i < b.pos.n; i += 3) {
      const [x, y, z] = [b.pos.a[i], b.pos.a[i + 1], b.pos.a[i + 2]];
      if (!pointInRing(wx(x, z), wz(x, z), VOLUME!.ring) || y > L.HIGH || BASE + L.foldY(y, L.F0 + 1) > VOLUME!.topY) throw new Error(`upper hall outside volume at ${x},${y},${z}`);
    }
    for (const c of [1, 2, 6.5, 8.5]) for (let y = L.KNEE; y < L.HIGH; y += 0.5) expect(L.foldY(y + 0.5, c)).toBeGreaterThan(L.foldY(y, c));
    expect(TOP).toBeLessThanOrEqual(VOLUME!.topY - VOLUME!.floorY);
    expect(def.arrival(BASE).pos.y).toBeCloseTo(BASE + L.F0);
  });

  it('has a tenant for every slot', () => {
    for (const k of Object.keys(TENANTS)) expect(L.SLOTS.filter((s) => (s.side < 0 ? 'c' : 'v') + s.level === k).length).toBe(TENANTS[k].length);
  });

  it('connects both published entrances on foot', () => {
    const anchors = landmarkIndex.get('marina-bay-sands')!.anchors;
    for (const d of L.DOORS) {
      const { wk } = rig(), a = anchors.find((q) => q.id === d.id)!;
      const [ox, oz] = at(d, 26);
      expect(wk.place(world(ox, 0, oz, BASE))).toBe(true);
      follow(wk, [at(d, 14), at(d, 2), at(d, -3), at(d, 2), at(d, 14)]);
      expect(Math.hypot(a.pos[0] - wx(d.x, d.z), a.pos[2] - wz(d.x, d.z))).toBeLessThan(25);
      expect(wk.place({ x: a.pos[0], y: BASE, z: a.pos[2] })).toBe(true);
      follow(wk, [at(d, 3), at(d, -3)]);
      expect(wk.pos.y).toBeCloseTo(BASE + L.F0, 2);
    }
  });

  it('walks the route from the promenade over both levels to Bayfront Avenue', () => {
    const { wk } = rig();
    const [d, , e] = L.DOORS, up = L.ESCALATORS[0], down = L.ESCALATORS[3];
    const [sx, sz] = at(d, 12);
    wk.place(world(sx, 0, sz, BASE));
    follow(wk, [at(d, -2), [-6, 28], [-7.5, 45], [up.x, L.escBase(up) - 1.5], [up.x, up.zTop + 3]]);
    expect(wk.pos.y).toBeCloseTo(BASE + L.F1, 2);
    follow(wk, [[9, 77], [9.2, 90], [9, 112.5], [down.x, 112.5]]);
    follow(wk, [[down.x, L.escBase(down) - 1]]);
    expect(wk.pos.y).toBeCloseTo(BASE + L.F0, 2);
    follow(wk, [[5.5, L.escBase(down) - 1], [5.8, 107], [4, 112], at(e, -3), at(e, 12)]);
    expect(wk.pos.y).toBeCloseTo(BASE, 2);
  });

  it('carries an idle rider up each escalator', () => {
    for (const e of L.ESCALATORS) {
      const { wk } = rig();
      const s = e.up ? 1 : L.ELEN - 1;
      wk.place(world(e.x, L.escY(s), L.escBase(e) + s * e.dir, BASE));
      for (let i = 0; i < 30 * 16; i++) wk.update(1 / 30, { x: 0, z: 0, run: false, jump: false });
      expect(wk.pos.y).toBeCloseTo(BASE + (e.up ? L.F1 : L.F0), 1);
    }
  });

  it.each(L.ESCALATORS.map((e, i) => [i, e] as const))('boards escalator lane %i from the deck and from below', (_i, e) => {
    const z = (s: number) => L.escBase(e) + e.dir * s;
    for (const off of [-0.2, 0, 0.2]) {
      const { wk } = rig();
      expect(wk.place(world(e.x + off, L.F1, z(L.ELEN + 2.5), BASE))).toBe(true);
      follow(wk, [[e.x + off, z(L.ELEN - 3)], [e.x, z(-1.2)]]);
      expect(wk.pos.y).toBeCloseTo(BASE + L.F0, 2);
      follow(wk, [[e.x + off, z(3)], [e.x, z(L.ELEN + 2)]]);
      expect(wk.pos.y).toBeCloseTo(BASE + L.F1, 2);
    }
  });

  it('walks under the high end of each escalator', () => {
    for (const e of L.ESCALATORS.filter((_, i) => i % 2 === 0)) {
      const { wk, space } = rig(), c = e.x + L.PITCH / 2, z = L.escBase(e) + L.UNDER + 0.8;
      wk.place(world(c - 3, L.F0, z, BASE));
      follow(wk, [[c + 3, z]]);
      expect(wk.pos.y).toBeCloseTo(BASE + L.F0, 2);
      expect(space.ceilingAt!(world(c, L.F0, z, BASE))).toBeLessThan(BASE + L.F1);
      expect(space.ceilingAt!(world(e.x, L.escY(L.UNDER + 0.8), z, BASE))).toBeGreaterThan(BASE + L.F1);
    }
  });

  it('recovers on the same level and drives from the nearest street exit', () => {
    const space = makeSpace(G.col, BASE, () => BASE);
    for (const y of [L.F0, L.F1]) for (let z = 30; z < 118; z += 6) for (const x of [-13, -9, 0, 9, 13]) {
      const p = space.refugeAt!(world(x, y, z, BASE))!.pos;
      expect(p.y).toBeCloseTo(BASE + y);
      expect(space.groundAt(p, 0.5)?.y).toBeCloseTo(BASE + y);
      expect(space.wallAt!(p, 1, 1.7)).toBeNull();
    }
    // repeated recovery keeps moving on
    let p = world(0, L.F0, 60, BASE); const seen = new Set<string>();
    for (let i = 0; i < 4; i++) { p = space.refugeAt!(p)!.pos; seen.add(`${p.x},${p.z}`); }
    expect(seen.size).toBe(4);
    for (const [z, d] of [[40, L.DOORS[0]], [110, L.DOORS[2]]] as const) {
      const p = space.exitAt!(world(0, L.F0, z, BASE))!.pos, [t, o] = L.doorLocal(d, lx(p.x, p.z), lz(p.x, p.z));
      expect(Math.abs(t)).toBeLessThan(5);
      expect(o).toBeGreaterThan(d.reach);
    }
    const ring = spaceOutline();
    for (const d of L.DOORS) expect(pointInRing(...at(d, 8), ring)).toBe(false);
  });

  it('opens every open-fronted restaurant', () => {
    const seen: Record<string, number> = {};
    for (const s of L.SLOTS) {
      const k = (s.side < 0 ? 'c' : 'v') + s.level, t = TENANTS[k][(seen[k] = (seen[k] ?? -1) + 1)];
      if (t.style.front === 'open') expect(s.open && s.gap > L.OPEN_HALF).toBe(true);
    }
  });

  it('keeps the walker on the upper gallery', () => {
    const { wk } = rig();
    wk.place(world(-9.3, L.F1, 40, BASE));
    follow(wk, [[-9, 60], [-9, 100], [-6, 113.5], [8, 113], [9, 60], [5, 36], [-4, 36]]);
    for (let i = 0; i < 30 * 6; i++) wk.update(1 / 30, { x: wx(0, 1) - wx(0, 0), z: wz(0, 1) - wz(0, 0), run: true, jump: true });
    expect(wk.pos.y).toBeGreaterThan(BASE + L.F1 - 0.05);
  });

  it('lets the player into walk-in bays', () => {
    for (const s of L.SLOTS.filter((q) => q.open)) {
      const { wk } = rig(), m = (s.z0 + s.z1) / 2;
      wk.place(world(s.x - s.side * 2, s.y, m, BASE));
      follow(wk, [[s.x + s.side * 1.8, m], [s.x - s.side * 2, m]]);
    }
  });

  it('places crowd spots and paths on floors', () => {
    const { space } = rig();
    const groups = crowds(BASE, G.seats);
    expect(groups.length).toBeGreaterThanOrEqual(2);
    for (const { group } of groups) {
      for (const p of group.paths ?? []) for (let i = 0; i < p.points.length - 1; i++) for (let t = 0; t <= 1; t += 0.1) {
        const a = p.points[i], b = p.points[i + 1], q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const f = space.groundAt(q, 0.6);
        expect(f && Math.abs(f.y - q.y) < 0.6).toBe(true);
        if (p.kind === 'walk' && space.wallAt!(q, 0.2, 1.7)) throw new Error(`${group.id} path blocked at ${lx(q.x, q.z)},${lz(q.x, q.z)}`);
      }
      for (const s of group.spots ?? []) {
        if (s.seatHeight) continue;
        if (space.wallAt!(s.pos, 0.15, 1.7)) throw new Error(`${group.id} spot ${s.pose} blocked at ${lx(s.pos.x, s.pos.z)},${lz(s.pos.x, s.pos.z)}`);
      }
    }
  });
});
