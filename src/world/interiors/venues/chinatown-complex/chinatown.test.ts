import { describe, expect, it } from 'vitest';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { Batch } from '../../kit/batch';
import { generate } from './build';
import { inside, makeSpace } from './collide';
import { crowds, serving } from './crowd';
import def from './def';
import { arc } from './geo';
import * as L from './layout';
import { planMap } from './shade';
import { makeSigns } from './signs';
import { lx, lz, SITE, world, wx, wz } from './site';
import { TENANTS } from './tenants';

function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }
const BASE = SITE.y, sg = run(makeSigns(null)), G = run(generate(sg, 1, -0.15));
const space = makeSpace(G.col, BASE, () => BASE - 0.15);

function walker(x: number, y: number, z: number) {
  const w = new WalkWorld();
  w.city = { groundAt: () => ({ y: BASE - 0.15 }), wallAt: () => null };
  w.add(space);
  const wk = new Walker(w);
  expect(wk.place(world(x, y, z))).toBe(true);
  return wk;
}
const level = (wk: Walker) => wk.pos.y - BASE;

function follow(wk: Walker, pts: L.P2[]) {
  for (const [x, z] of pts) for (let t = 0; ; t += 1 / 30) {
    const dx = wx(x, z) - wk.pos.x, dz = wz(x, z) - wk.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.3) break;
    if (t > 40) throw new Error(`stuck at ${lx(wk.pos.x, wk.pos.z).toFixed(2)},${lz(wk.pos.x, wk.pos.z).toFixed(2)} heading to ${x},${z}`);
    wk.update(1 / 30, { x: dx / d, z: dz / d, run: true, jump: false });
  }
}

describe('chinatown-complex', () => {
  it('gives every stall its own tenant and pictures', () => {
    expect(L.stalls.length).toBe(TENANTS.length);
    expect(new Set(L.stalls.map((s) => s.unit)).size).toBe(TENANTS.length);
    for (const s of sg.sets) for (const p of s.pics) expect(p).toBeTruthy();
  });

  it('walks in from the street, up the stairs, along every aisle and back down', () => {
    const wk = walker(0, -0.15, -6.5);
    follow(wk, [[0, 1], [-1.0, 4.5], [-1.0, 17.5]]);
    expect(level(wk)).toBeCloseTo(L.L2, 2);
    follow(wk, [[3.4, 17.5], [3.4, 5.35], [23.3, 5.35], [23.3, 9.05], [6, 9.05], [23.3, 9.05], [23.3, 17.75], [6, 17.75], [23.3, 17.75], [23.3, 21.45], [6, 21.45], [23.3, 21.45], [23.3, 30.3], [6, 30.3], [3.4, 30.3], [2.6, 29.9], [-4.8, 29.9], [-11.7, 29.9], [-11.7, 6.8], [1.0, 6.8]]);
    follow(wk, [[-4.6, 6.8], [-4.6, 18.2], [-1.0, 17.5], [-1.0, 4.5], [0, 1], [0, -5]]);
    expect(level(wk)).toBeCloseTo(-0.15, 2);
  });

  it('carries idle riders both ways', () => {
    for (const l of L.LANES) {
      const z = l.up ? L.ESC.z0 + 0.6 : L.ESC.z0 + L.ELEN - 0.6;
      const wk = walker(l.x, L.escY(z), z);
      for (let i = 0; i < 30 * 20; i++) wk.update(1 / 30, { x: 0, z: 0, run: false, jump: false });
      expect(level(wk)).toBeCloseTo(l.up ? L.L2 : 0, 1);
    }
  });

  it('refuses entry against the escalators', () => {
    for (const l of L.LANES) {
      const z = l.up ? L.ESC.z0 + L.ELEN + 0.8 : L.ESC.z0 - 0.8, d = l.up ? -1 : 1;
      const wk = walker(l.x, l.up ? L.L2 : 0, z), dx = wx(0, d) - wx(0, 0), dz = wz(0, d) - wz(0, 0);
      for (let i = 0; i < 120; i++) wk.update(1 / 30, { x: dx, z: dz, run: true, jump: false });
      expect(level(wk)).toBeCloseTo(l.up ? L.L2 : 0, 1);
      expect(Math.abs(lz(wk.pos.x, wk.pos.z) - z)).toBeLessThan(1.6);
    }
  });

  it('serves breakfast stalls in the morning only', () => {
    const s = L.stalls.find((t) => t.unit === '02-056')!;
    expect(serving(s, 8)).toBe(true); expect(serving(s, 12)).toBe(false);
  });

  it('opens the claypot stall in the afternoon', () => {
    const s = L.stalls.find((t) => t.unit === '02-198')!;
    expect(serving(s, 12.5)).toBe(false); expect(serving(s, 15)).toBe(true); expect(serving(s, 21)).toBe(false);
    expect(G.shifts.map((q) => q.s.unit)).toContain('02-198');
  });

  it('unwraps curved bands in metres', () => {
    const b = new Batch();
    arc(b, 0, 0, 0.4, -Math.PI / 2, -Math.PI, 5, 6, 1, 4);
    const u = b.uv.a;
    expect(u[3] - u[1]).toBeCloseTo(1, 3);
    expect(u[16] - u[0]).toBeCloseTo(0.4 * Math.PI / 2, 2);
  });

  it('keeps refuges clear and on the same level', () => {
    for (const y of [0, L.L2]) for (let x = -10; x < 24; x += 4) for (let z = 2; z < 34; z += 5) {
      const p = space.refugeAt!(world(x, y, z))!.pos;
      expect(p.y - BASE).toBeCloseTo(y, 2);
      expect(space.wallAt!(p, 0.3, 1.7), `${lx(p.x, p.z)},${lz(p.x, p.z)}`).toBeNull();
      expect(inside(lx(p.x, p.z), y, lz(p.x, p.z))).toBe(true);
    }
    const a = def.arrival(BASE).pos;
    expect(inside(lx(a.x, a.z), 0, lz(a.x, a.z))).toBe(false);
  });

  it('keeps standing people and walking routes out of furniture', () => {
    for (const { group } of crowds(BASE)) {
      for (const s of group.spots ?? []) if (s.pose === 'queue') expect(space.wallAt!(s.pos, 0.15, 1.7), `${group.id} ${lx(s.pos.x, s.pos.z)},${lz(s.pos.x, s.pos.z)}`).toBeNull();
      for (const p of group.paths ?? []) for (let i = 1; i < p.points.length; i++) for (let t = 0; t <= 1; t += 0.02) {
        const a = p.points[i - 1], b = p.points[i], q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        expect(space.wallAt!(q, 0.15, 1.7), `${group.id} ${lx(q.x, q.z)},${lz(q.x, q.z)}`).toBeNull();
      }
    }
  });

  it('stays inside the podium and the triangle budget', () => {
    let tris = 0;
    expect(G.low.b.ni / 3).toBeLessThan(40000);
    for (const b of [G.main, G.low, ...G.chunks.map((c) => c.c)].flatMap((c) => [c.b, c.g, c.d, c.gl, c.m])) {
      tris += b.ni / 3;
      const a = b.pos.a;
      for (let i = 0; i < b.count * 3; i += 3) if (!(a[i + 1] < 10 && a[i] > L.HALL.x0 - 1 && a[i] < L.HALL.x1 + 1 && a[i + 2] > -3.5 && a[i + 2] < L.HALL.z1 + 1)) throw new Error(`stray vertex ${a[i]},${a[i + 1]},${a[i + 2]}`);
    }
    expect(tris).toBeLessThan(600000);
    expect(run(planMap(G.blobs)).image.width).toBe(256);
  });
});
