import { describe, expect, it } from 'vitest';
import type { Atlas } from '../../kit/atlas';
import { Network } from '../../network';
import { Frame, WalkModel } from '../../walk';
import { buildExterior } from './exterior';
import { buildInterior } from './interior';
import { DT, DZ, E, FX, GX, MN, MS, MX, NZ, RUN_C, RUN_M, RUN_T, SZ } from './layout';
import { B1, B2, B3, B4, PAV, PAVS, PLINTH, RUN_IN, pavZ, rafflesPlaceSite } from './site';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;
type Pt = [number, number, number];

function load() {
  const g = buildInterior(atlas, new Network(), 4, () => 1);
  let r = g.next(); while (!r.done) r = g.next();
  return r.value;
}

describe('raffles place', () => {
  const def = load(), B = def.build;
  const L = Object.assign(Object.create(WalkModel.prototype), B.walk, { f: new Frame(0, 0, 0, 0) }) as WalkModel;
  for (const g of B.gates) g.open = 1;

  const walk = (pts: Pt[]) => {
    const p = { x: pts[0][0], y: pts[0][1], z: pts[0][2] };
    for (const [tx, ty, tz] of pts.slice(1)) {
      for (let i = 0; i < 5000 && Math.hypot(tx - p.x, tz - p.z) > 0.1; i++) {
        const d = Math.hypot(tx - p.x, tz - p.z), s = Math.min(0.08, d);
        p.x += ((tx - p.x) / d) * s; p.z += ((tz - p.z) / d) * s;
        for (let k = 0; k < 4; k++) { const w = L.wallAt(p, 0.28, 1.75); if (!w) break; p.x += w.nx * w.depth; p.z += w.nz * w.depth; }
        const y = L.floorLocal(p.x, p.y, p.z, 0.45);
        expect(Math.abs(y - p.y), `floor at ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeLessThan(0.5);
        p.y = y;
      }
      expect(Math.hypot(tx - p.x, tz - p.z), `stuck at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} going to ${tx},${tz}`).toBeLessThan(0.3);
      expect(p.y).toBeCloseTo(ty, 1);
    }
  };
  const both = (pts: Pt[]) => { walk(pts); walk([...pts].reverse()); };

  // Lane centres: stairs are used so each route is valid both ways; escalators are checked in their own direction.
  const stairX = MX - 3.6 + 1.2 - 0.5;
  const toHall = (i: number, lane = 0.6): Pt[] => {
    const p = PAVS[i], x = p.x + lane, foot = pavZ(p, PAV.top + RUN_IN + 4);
    return [[p.x, 0, pavZ(p, -3.5)], [x, 0, pavZ(p, -1)], [x, PLINTH, pavZ(p, 5)], [x, B1, foot], [-14, B1, foot]];
  };
  const gate = (i: number) => B.gates[i].z;
  const southIn: Pt[] = [[-14, B1, MS + RUN_M + 4], [stairX, B1, MS + RUN_M + 4], [stairX, B2, MS - 3], [-17, B2, gate(19)], [GX + 3, B2, gate(19)]];
  const northIn: Pt[] = [[-14, B1, MN - RUN_M - 4], [stairX, B1, MN - RUN_M - 4], [stairX, B2, MN + 3], [-17, B2, gate(11)], [GX + 3, B2, gate(11)]];
  const door = B.faces[0].doors[14];

  it('pairs the platforms as the timetable does', () => {
    const net = new Network();
    expect(B.faces.map((f) => f.plat.letter).join('')).toBe('ABCD');
    for (const f of B.faces) {
      const r = net.route(f.route)!, k = r.stopIndex('raffles-place');
      expect(r.stops[k].platform).toBe(f.plat.letter);
      expect(r.stops[k + 1].station).toBe(f.plat.next);
      expect(f.doors.length).toBe(24);
      const fr = B.f, a = r.at(r.stops[k].s, { x: 0, z: 0 }), b = r.at(r.stops[k].s + 30, { x: 0, z: 0 });
      const la = fr.toLocal({ x: a.x, y: 0, z: a.z }), lb = fr.toLocal({ x: b.x, y: 0, z: b.z });
      expect(Math.sign(la.x)).toBe(f.side); expect(Math.sign(lb.z - la.z)).toBe(f.dirZ);
    }
    expect(rafflesPlaceSite.parts[0].exits(B.f).map((e) => e.id)).toEqual(['A', 'B']);
  });

  it('walks from exit A to platforms A and B and back', () => {
    const c = 0.8 - 0.5 + 0.3; // right half of the southern stair
    for (const s of [-1, 1]) both([...toHall(0), ...southIn, [-8, B2, SZ + RUN_C + 4], [c, B2, SZ + RUN_C + 4], [c, B3, SZ - 4], [s * 6.5, B3, SZ - 6], [s * (E - 1), B3, door]]);
  });
  it('walks from exit B to platforms A and B and back', () => {
    const c = -0.8 - 0.5 + 0.3;
    for (const s of [-1, 1]) both([...toHall(1), ...northIn, [-8, B2, NZ - RUN_C - 4], [c, B2, NZ - RUN_C - 4], [c, B3, NZ + 4], [s * 6.5, B3, NZ + 5], [s * (E - 1), B3, B.faces[0].doors[8]]]);
  });
  it('reaches platforms C and D and returns', () => {
    // direct escalators
    walk([[-8, B2, DT - 3.5], [-FX, B2, DT - 3.5], [-FX, B4, DZ + 3], [-(E - 1), B4, DZ + 3]]);
    walk([[E - 1, B4, DZ + 3], [FX, B4, DZ + 3], [FX, B2, DT - 3.5], [-8, B2, DT - 3.5]]);
    // transfer escalators
    walk([[FX, B3, NZ + 4], [FX, B4, NZ - RUN_T - 3], [E - 1, B4, NZ - RUN_T - 4]]);
    walk([[-FX, B4, NZ - RUN_T - 3], [-FX, B3, NZ + 4]]);
    walk([[-FX, B3, SZ - 4], [-FX, B4, SZ + RUN_T + 3], [-(E - 1), B4, SZ + RUN_T + 4]]);
    walk([[FX, B4, SZ + RUN_T + 3], [FX, B3, SZ - 4]]);
    // along the full length of both decks
    for (const y of [B3, B4]) for (const x of [-6.2, 6.2]) walk([[x, y, -68], [x, y, 68]]);
  });
  it('rides every escalator in its own direction', () => {
    for (const e of B.escs) {
      const x = (e.r[0] + e.r[2]) / 2, sg = Math.sign(e.p1 - e.p0);
      const a: Pt = [x, e.y0, e.p0 - sg * 1.6], b: Pt = [x, e.y1, e.p1 + sg * 1.6];
      walk(e.dir > 0 ? [a, b] : [b, a]);
    }
  });
  it('boards every platform', () => {
    for (const f of B.faces) for (const d of [f.doors[0], f.doors[12], f.doors[23]]) both([[f.psdX - f.side * 2, f.y, d], [f.x - f.side * 1.2, f.y, d]]);
  });
  it('keeps the paid area closed and crowds on the floor', () => {
    for (const g of B.gates) g.open = 0;
    expect(L.wallAt({ x: GX, y: B2, z: 45 }, 0.28, 1.75)).not.toBeNull();
    expect(L.wallAt({ x: GX, y: B2, z: gate(0) }, 0.28, 1.75)).not.toBeNull();
    for (const g of B.gates) g.open = 1;
    for (const g of B.groups) for (const s of g.spots) if (s.pose !== 'work') expect(L.floorLocal(s.p[0], s.p[1], s.p[2], 0.3), `${g.id} ${s.p}`).toBeCloseTo(s.p[1], 1);
    expect(B.groups.reduce((a, g) => a + g.share, 0)).toBeLessThan(1.05);
  });
  it('opens one guarded well over both direct escalators', () => {
    const mid = (DZ + DT) / 2 + 3;
    expect(Math.abs(L.floorLocal(0, B3, mid, 0.3) - B3) < 0.1).toBe(false);
    expect(def.chunkVisible('concourse', B4, mid)).toBe(true);
    walk([[-6, B3, DZ + 1], [6, B3, DZ + 1]]);
  });
  it('stays within triangle budgets', () => {
    let n = 0; for (const c of B.chunks.values()) n += (c.o.idx.n + c.g.idx.n) / 3;
    const ext = buildExterior(atlas, new Network().stations.get('raffles-place')!, 4).B.chunks.get('exterior')!;
    expect(n).toBeLessThan(700000);
    expect((ext.o.idx.n + ext.g.idx.n) / 3).toBeLessThan(40000);
  });
});
