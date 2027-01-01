import { describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { pointInRing } from '../../../landmarks/_kit/api';
import { generate } from './build';
import { makeSpace, outline, REFUGES } from './collide';
import { crowds } from './crowd';
import def from './def';
import { lx, lz, VOLUME, world, wx, wz } from './frame';
import * as L from './layout';

const BASE = def.floorY(() => 4);
const gen = generate(true, true);
let r = gen.next();
while (!r.done) r = gen.next();
const C = r.value;

function rig() {
  const w = new WalkWorld();
  w.city = { groundAt: () => ({ y: BASE }), wallAt: () => null };
  const space = makeSpace(C.col, BASE, () => BASE);
  w.add(space);
  return { wk: new Walker(w), space };
}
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
const on = (wk: Walker, y: number) => expect(wk.pos.y).toBeCloseTo(BASE + y, 1);

describe('national-gallery', () => {
  it('stays inside the landmark footprint', () => {
    for (const b of [C.sky, C.treads, ...C.k.all, ...C.rooms.all, ...C.east.all]) for (let i = 0; i < b.pos.n; i += 3) {
      const x = b.pos.a[i], y = b.pos.a[i + 1], z = b.pos.a[i + 2];
      if (!(x > -81 && x < 41 && z > -34 && z < 29 && y > -7 && y < 25.5)) throw new Error(`stray vertex ${x},${y},${z}`);
    }
    if (VOLUME) expect(pointInRing(wx(L.AX, 0), wz(L.AX, 0), VOLUME.ring)).toBe(true);
    const a = def.arrival(BASE).pos;
    expect(L.zoneAt(lx(a.x, a.z), a.y - BASE, lz(a.x, a.z))).toBe('atrium');
  });

  it('walks down into the concourse and up to the courtyard and galleries', () => {
    const { wk } = rig(), [f, b] = L.DOORS;
    expect(wk.place(world(f.x, 0, f.z + 10, BASE))).toBe(true);
    follow(wk, [[-18, 19], [-18, 3]]); on(wk, L.FB);
    follow(wk, [[-15, -4], [0, -4.6], [8, -4.6], [24, -4.6]]); on(wk, L.F0);
    follow(wk, [[29.14, -4.6], [29.14, 12]]); on(wk, L.F0);
    follow(wk, [[29.14, -4.6], [24.57, -8], [24.57, -20]]); on(wk, L.F0);
    follow(wk, [[24.57, -8], [24, -4.6], [8, -4.6], [-15, -5], [-15, -12], [-15, -27.5]]); on(wk, L.F0);
    follow(wk, [[b.x, b.z + 1.5], [b.x, b.z - 8]]); on(wk, 0);
  });

  it('walks from the lower bridge to the library, its mezzanine and the lobby', () => {
    const { wk } = rig();
    wk.place(world(-2, L.F1, -5.6, BASE));
    follow(wk, [[5.5, -5.6], [5.5, -11], [5.5, -5.6], [L.RX, -5.6], [L.RX - 9, -5.6], [L.RX - 9, -6.5], [L.RX - 14.6, -6.5], [L.RX - 14.6, -4.6], [L.RX - 9, -4.6], [L.RX - 9, -5.6], [L.RX - 6.5, -5.6]]);
    on(wk, L.F1 + L.LIB.mezz);
    wk.place(world(-52, L.F1, -5.6, BASE));
    follow(wk, [[-52, 12.6], [-58.2, 12.6], [-58.2, 16], [-70, 16], [-70, 21.5], [-58.2, 21.5]]); on(wk, L.F1);
    wk.place(world(-2, L.F2, -9.6, BASE));
    follow(wk, [[-26, -9.6]]); on(wk, L.F2);
  });

  it('carries an idle rider up each escalator', () => {
    for (const e of L.ESCS) {
      const { wk } = rig(), d = Math.sign(e.zb - e.za), [x, z] = L.fpt(e, e.x, e.za + d * 0.5);
      wk.place(world(x, e.ya, z, BASE));
      for (let i = 0; i < 30 * 20; i++) wk.update(1 / 30, { x: 0, z: 0, run: false, jump: false });
      on(wk, e.yb);
      const [ex, ez] = [lx(wk.pos.x, wk.pos.z), lz(wk.pos.x, wk.pos.z)];
      expect(((e.ax ? ex : ez) - e.zb) * d).toBeGreaterThan(0);
    }
  });

  it('keeps walkers on the bridges', () => {
    const { wk } = rig();
    wk.place(world(-20, L.F1, -5.6, BASE));
    for (let i = 0; i < 120; i++) wk.update(1 / 30, { x: wx(0, 1) - wx(0, 0), z: wz(0, 1) - wz(0, 0), run: true, jump: true });
    expect(wk.pos.y).toBeGreaterThan(BASE + L.F1 - 0.05);
  });

  it('has clear refuges and street exits', () => {
    const { space } = rig();
    for (const [x, y, z] of REFUGES) {
      const p = world(x, y, z, BASE);
      expect(space.groundAt(p, 0.5)?.y).toBeCloseTo(BASE + y, 1);
      if (space.wallAt!(p, 0.6, 1.7)) throw new Error(`refuge blocked ${x},${z}`);
    }
    for (const d of L.DOORS) expect(pointInRing(d.x, d.z + d.out * 6, outline(true))).toBe(false);
  });

  it('places visitors on clear floor', () => {
    const { space } = rig(), bad: string[] = [];
    for (const { group } of crowds(BASE, C.spots)) {
      for (const p of group.paths ?? []) for (let i = 0; i < p.points.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) {
        const a = p.points[i], b = p.points[i + 1], q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const f = space.groundAt(q, 0.6);
        const where = `${group.id} ${lx(q.x, q.z).toFixed(1)},${lz(q.x, q.z).toFixed(1)}`;
        if (!f || Math.abs(f.y - q.y) > 0.3) { bad.push(where + ' off floor'); break; }
        if (p.kind === 'walk' && space.wallAt!(q, 0.2, 1.7)) { bad.push(where + ' blocked'); break; }
      }
      for (const s of group.spots ?? []) if (!s.seatHeight && space.wallAt!(s.pos, 0.15, 1.7)) bad.push(`spot ${s.pose} ${lx(s.pos.x, s.pos.z).toFixed(1)},${lz(s.pos.x, s.pos.z).toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });
});
