import { describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { generate } from './build';
import { makeSpace, outline } from './collide';
import { crowds } from './crowd';
import def from './def';
import { DOOR, doorAt, doorO, doorT, F0, OX, OZ, TOP, VOLUME, world } from './frame';
import { HI, MID, PATHS } from './layout';
import { inRing, rotY, type P2 } from './util';

const BASE = def.floorY(() => 4), OUT = BASE - 0.2;
const gen = generate(0.8);
let r = gen.next();
while (!r.done) r = gen.next();
const { f, W, species } = r.value;
const space = makeSpace(f, BASE, () => OUT);

function rig() {
  const w = new WalkWorld();
  w.city = { groundAt: () => ({ y: OUT }), wallAt: () => null };
  w.add(space);
  return new Walker(w);
}
function follow(wk: Walker, pts: P2[]) {
  for (const [x, z] of pts) {
    let t = 0;
    for (;;) {
      const dx = OX + x - wk.pos.x, dz = OZ + z - wk.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.4) break;
      if ((t += 1 / 30) > 30) throw new Error(`stuck at ${(wk.pos.x - OX).toFixed(1)},${(wk.pos.z - OZ).toFixed(1)} heading to ${x.toFixed(1)},${z.toFixed(1)}`);
      wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: false });
    }
  }
}
const route = (id: string): P2[] => PATHS.find((p) => p.id === id)!.pts.filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map((p) => [p[0], p[1]]);

describe('flower-dome', () => {
  it('starts inside the volume', () => {
    expect(VOLUME).toBeTruthy();
    const a = def.arrival(BASE).pos;
    expect(inRing(a.x, a.z, VOLUME!.ring)).toBe(true);
    const wk = rig();
    expect(wk.place(a)).toBe(true);
    expect(wk.pos.y).toBeCloseTo(BASE + F0, 1);
  });

  it('keeps plants under the shell and inside the volume', () => {
    const S = new Map(species.map((s) => [s.id, s]));
    for (const i of W.inst) {
      const g = S.get(i.sp)!.lods[0], P = g.p.a;
      for (let k = 0; k < g.p.n; k += 9) {
        const q = rotY([P[k] * i.s * i.w, P[k + 1] * i.s, P[k + 2] * i.s * i.w], i.rot), x = i.x + q[0], y = i.y + q[1], z = i.z + q[2];
        if (y > f.top(x, z) || y > TOP) throw new Error(`${i.sp} pierces the roof at ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
        if (f.inside(x, z) > 0.5) throw new Error(`${i.sp} leaves the volume at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    for (const g of [W.hard, W.detail]) for (let k = 0; k < g.p.n; k += 3) {
      const x = g.p.a[k], y = g.p.a[k + 1], z = g.p.a[k + 2];
      if (doorO(x, z) > -8 && Math.abs(doorT(x, z)) < 6) continue;
      if (y > Math.max(f.top(x, z), 0.5) + 0.3) throw new Error(`structure pierces the roof at ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
    }
  });

  it('walks through the entrance both ways', () => {
    for (const t of [-2.2, 0, 2.2]) {
      const wk = rig(), [x, z] = doorAt(10, t);
      expect(wk.place({ x: OX + x, y: OUT, z: OZ + z })).toBe(true);
      follow(wk, [doorAt(3, t), doorAt(-4, t), doorAt(-9, 0)]);
      expect(wk.pos.y).toBeCloseTo(BASE + F0, 1);
      follow(wk, [doorAt(-4, t), doorAt(3, t), doorAt(10, t)]);
      expect(wk.pos.y).toBeCloseTo(OUT, 1);
    }
    // Diagonal approaches reach the doors without meeting unseen walls.
    for (const t of [-9, -6, 6, 9]) {
      const wk = rig(), [x, z] = doorAt(5, t);
      expect(wk.place({ x: OX + x, y: OUT, z: OZ + z })).toBe(true);
      follow(wk, [doorAt(2, t * 0.3), doorAt(-4, 0), doorAt(-9, 0)]);
    }
    expect(inRing(...doorAt(6), outline())).toBe(false);
    expect(DOOR.half).toBeGreaterThan(1);
  });

  it.each(PATHS.map((p) => p.id))('walks %s both ways', (id) => {
    const pts = route(id), wk = rig();
    expect(wk.place(world(pts[0][0], f.y(...pts[0]), pts[0][1], BASE))).toBe(true);
    follow(wk, pts); follow(wk, [...pts].reverse());
  });

  it('links the terraces in one circuit', () => {
    const wk = rig();
    wk.place(def.arrival(BASE).pos);
    follow(wk, [[-6, -14], ...route('south-up'), ...route('south')]);
    expect(wk.pos.y).toBeCloseTo(BASE + MID + F0, 1);
    follow(wk, [...route('med').slice(0, 16), ...route('west-down'), ...route('baobab-down').reverse()]);
    expect(wk.pos.y).toBeCloseTo(BASE + HI + F0, 1);
    follow(wk, [...route('baobab-loop').slice(0, 6).reverse(), ...route('baobab-up').reverse()]);
    expect(wk.pos.y).toBeCloseTo(BASE + F0, 1);
  });

  it('holds a wandering runner on the paths', () => {
    const wk = rig(); wk.place(def.arrival(BASE).pos);
    let a = 0;
    for (let i = 0; i < 30 * 120; i++) {
      if (i % 45 === 0) a += 2.4;
      wk.update(1 / 30, { x: Math.cos(a), z: Math.sin(a), run: true, jump: i % 50 === 0 });
      const x = wk.pos.x - OX, z = wk.pos.z - OZ;
      if (doorO(x, z) < 0) expect(f.d(x, z)).toBeLessThan(0.1);
    }
  });

  it('recovers on a clear path', () => {
    for (const p of PATHS) {
      const [x, z] = p.pts[p.pts.length >> 1], q = space.refugeAt!(world(x, f.y(x, z), z, BASE))!.pos;
      expect(space.groundAt(q, 0.5)).toBeTruthy();
      expect(space.wallAt!(q, 0.8, 1.7)).toBeNull();
    }
  });

  it('places visitors on paths', () => {
    for (const { group } of crowds(f, BASE, W.spots)) {
      for (const p of group.paths!) for (const q of p.points) expect(f.d(q.x - OX, q.z - OZ)).toBeLessThan(-0.5);
      for (const s of group.spots!) if (!s.seatHeight) expect(space.wallAt!(s.pos, 0.15, 1.7)).toBeNull();
    }
  });
});

it('places every plant model', () => {
  const used = new Set(W.inst.map((i) => i.sp));
  expect(species.map((s) => s.id).filter((id) => !used.has(id))).toEqual([]);
});

it('builds finite geometry', () => {
  for (const g of [W.ground, W.hard, W.detail, ...species.flatMap((s) => s.lods)]) for (const b of [g.p, g.nr, g.uv]) expect(b.a.subarray(0, b.n).every(Number.isFinite)).toBe(true);
});
