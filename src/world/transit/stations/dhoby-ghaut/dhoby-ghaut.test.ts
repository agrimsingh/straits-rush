import { describe, expect, it } from 'vitest';
import { Dispatch } from '../../dispatch';
import type { Atlas } from '../../kit/atlas';
import { Network } from '../../network';
import type { InteriorBuilder, StationDef } from '../types';
import { buildCcl, CCL_L } from './ccl';
import { buildExterior } from './exterior';
import { buildNel, NEL_L } from './nel';
import { buildNsl, NSL_L } from './nsl';
import { B2, B3, B4, B5, EX, ID, PLINTH, S_DOOR, XA, XB, dhobyGhautSite, ez, nelToNsl, type Entrance } from './site';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;
const net = new Network();
const load = (b: InteriorBuilder): StationDef => { const g = b(atlas, net, 4, () => 1); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
type Leg = [StationDef, number, number, number];

describe('dhoby ghaut', () => {
  const nsl = load(buildNsl), nel = load(buildNel), ccl = load(buildCcl), all = [nsl, nel, ccl];
  for (const d of all) for (const g of d.build.gates) g.open = 1;
  const N = (x: number, y: number, z: number): Leg => [nsl, x, y, z], E = (x: number, y: number, z: number): Leg => [nel, x, y, z], C = (x: number, y: number, z: number): Leg => [ccl, x, y, z];

  const walk = (legs: Leg[]) => {
    const w = legs.map(([d, x, y, z]) => d.build.f.w(x, y, z)), p = { ...w[0] };
    w.slice(1).forEach((t, i) => {
      const where = () => { const l = legs[i + 1][0].build.f.toLocal(p); return `${l.x.toFixed(2)},${l.y.toFixed(2)},${l.z.toFixed(2)} -> ${legs[i + 1].slice(1)}`; };
      for (let k = 0; k < 5000 && Math.hypot(t.x - p.x, t.z - p.z) > 0.12; k++) {
        const d = Math.hypot(t.x - p.x, t.z - p.z), s = Math.min(0.08, d);
        p.x += ((t.x - p.x) / d) * s; p.z += ((t.z - p.z) / d) * s;
        for (let j = 0; j < 4; j++) for (const q of all) { const h = q.build.walk.wallAt(p, 0.28, 1.75); if (h) { p.x += h.nx * h.depth; p.z += h.nz * h.depth; } }
        let y = -Infinity; for (const q of all) { const f = q.build.walk.groundAt(p, 0.45); if (f && f.y > y) y = f.y; }
        if (Math.abs(y - p.y) > 0.5) expect.fail(`no floor at ${where()}`);
        p.y = y;
      }
      if (Math.hypot(t.x - p.x, t.z - p.z) > 0.3) expect.fail(`stuck at ${where()}`);
      if (Math.abs(p.y - t.y) > 0.05) expect.fail(`height at ${where()}`);
    });
  };
  const gate = (d: StationDef, i: number) => d.build.gates[i].x;

  const fromExit = (e: Entrance): Leg[] => {
    const s = (S_DOOR[0] + S_DOOR[1]) / 2, g = e === XB ? NSL_L.GW : NSL_L.GE, gx = gate(nsl, e === XB ? 5 : 16), x = EX + 2.15;
    return [N(8.3, e.apron, ez(e, s)), N(3, PLINTH, ez(e, s)), N(x, PLINTH, ez(e, s + 1)), N(x, B2, e.bottom + e.dir * 2.5), N(gx, B2, g - e.dir * 3), N(gx, B2, g + e.dir * 3)];
  };
  const toJunction: Leg[] = [N(7.6, B2, -21), N(24, B2, -28)];
  const [jx, jz] = nelToNsl(86, 64);
  const toNel: Leg[] = [N(jx, B2, jz + 4), E(84, B2, 64), E(44, B2, 64), E(30, B2, 50), E(NEL_L.up.x - NEL_L.up.gap - 0.85, B2, 41), E(NEL_L.up.x - NEL_L.up.gap - 0.85, B3, 24), E(14, B3, 18), E(-0.85, B3, 23), E(-0.85, B5, NEL_L.down1 + 3)];
  const toCcl: Leg[] = [N(33, B2, -21), C(CCL_L.acc.x - 0.85, B2, 3), C(CCL_L.acc.x - 0.85, B3, CCL_L.acc.z + 3), C(6.5, B3, 22), C(1.8, B3, 14), C(0.85, B3, -15), C(0.85, B4, CCL_L.esc - 3)];

  it('serves every line with matching platforms', () => {
    expect(all.flatMap((d) => d.build.faces.map((f) => f.plat.code + f.plat.letter))).toEqual(['NS24A', 'NS24B', 'NE6A', 'NE6B', 'CC1A', 'CC1B']);
    for (const d of [nsl, nel]) for (const f of d.build.faces) {
      const r = net.route(f.route)!, k = r.stopIndex(ID), s = r.stops[k];
      expect(s.platform).toBe(f.plat.letter);
      const a = d.build.f.toLocal({ ...r.at(s.s - 50, { x: 0, z: 0 }), y: 0 }), b = d.build.f.toLocal({ ...r.at(s.s + 50, { x: 0, z: 0 }), y: 0 });
      expect(Math.sign(b.z - a.z)).toBe(f.dirZ); expect(Math.sign(a.x)).toBe(f.side);
    }
    expect(dhobyGhautSite.parts[0].key).toBe(ID);
  });
  it('walks from exit B to the NSL platform and back out', () => {
    const r = [...fromExit(XB), N(3, B2, -26), N(3, B2, -20.5), N(0.85, B2, -20), N(0.85, B3, -4)];
    walk(r); walk([...r].reverse());
  });
  it('walks from exit A to the NSL platform and back out', () => {
    const r = [...fromExit(XA), N(3.5, B2, 42), N(3.5, B2, 22), N(0.85, B2, 20), N(0.85, B3, 4)];
    walk(r); walk([...r].reverse());
  });
  it('transfers to the NEL and back', () => {
    const r = [...fromExit(XB), ...toJunction, ...toNel];
    walk(r); walk(r.slice(5).reverse());
  });
  it('transfers to the CCL and back', () => {
    const r = [...fromExit(XA), N(7.6, B2, 40), ...toJunction, ...toCcl];
    walk(r); walk(r.slice(7).reverse());
  });
  it('reaches the NEL concourse and the other flights', () => {
    walk([E(0.85, B5, NEL_L.down2 - 3), E(0.85, B3, -15), E(4, B3, -15), E(8.15, B3, -3), E(8.15, B2, 13), E(gate(nel, 4), B2, 27), E(gate(nel, 4), B2, 34), E(-2, B2, 56)]);
    walk([C(0.6, B4, CCL_L.stair + 3), C(0.6, B3, 15)]);
    walk([N(0.6, B3, NSL_L.stair - 2), N(0.6, B2, NSL_L.stair + 12)]);
    walk([E(50 - 2, B2, 70.95), E(84, B2, 70.95)]);
  });
  it('boards through a door on every face', () => {
    for (const d of all) for (const f of d.build.faces) walk([[d, f.psdX - f.side * 1.5, f.y, f.doors[5]], [d, f.psdX + f.side * 0.6, f.y, f.doors[5]]]);
  });
  it('turns Circle Line trains back the way they came', () => {
    const d = new Dispatch(net.route('CCL_BRANCH:0')!, ID, 300), t = 12 * 3600;
    d.hurry(t, -1e9, 15);
    expect(d.along(d.step(t, 0)!)).toBeGreaterThan(20);
    expect(d.at(d.step(t + 20, 0))).toBe(true);
    const inbound = net.route(ccl.build.faces[0].accepts!)!;
    for (const i of [0, 100, inbound.trips.length - 1]) expect(d.along(d.seat(d.turnback(inbound, i), t, 9)!)).toBeGreaterThan(20);
  });
  it('keeps the exterior within budget', () => {
    const { B } = buildExterior(atlas, net.stations.get(ID)!, 4), c = B.chunks.get('exterior')!;
    expect((c.o.idx.n + c.g.idx.n) / 3).toBeLessThan(40000);
  });
});
