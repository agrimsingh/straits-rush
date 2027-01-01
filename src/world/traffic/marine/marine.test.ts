import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pointInRing, type Ring } from '../../../core/geo';
import { makeMask } from '../../../core/masks';
import type { WorldContext } from '../../../core/world-types';
import { createTrackRuntime, tracks } from '../../../sim/registry';
import marina from '../../../tracks/marina-night/track';
import { clearancesFor, Clearance, NO_CLEARANCE } from '../sim/clearance';
import { MARINE_ID_BASE } from '../sim/shared';
import { boatGeometry, MAST_TOP, seats } from './boat';
import { catamaranGeometry } from './catamaran';
import { Wakes } from './effects';
import { FERRY_PIERS } from './extraData';
import { BOAT, CATAMARAN, CRUISE, FERRY, FERRY_SIZE, MarineFleet, TRI_BUDGET } from './fleet';
import { makeUniforms } from './material';
import { isOpenWater } from './openWater';
import { OBSTACLE_RINGS, WATER_RINGS } from './previewData';
import { ambientLanes, boatRoutes, decode, fullCircuit, LINKED_ROUTE, linkedCircuit } from './routes';
import { HARBOUR_RANGES, harbourGeometry, shipGeometry } from './vessels';

const water = WATER_RINGS.map(decode), obstacles = OBSTACLE_RINGS.map(decode);
const wet = (x: number, z: number) => (water.some((w) => pointInRing(x, z, w)) || [-1.5, 1.5].some((o) => water.some((w) => pointInRing(x + o, z, w)) && water.some((w) => pointInRing(x - o, z, w)))) && !obstacles.some((o) => pointInRing(x, z, o));
const NOON = 14 * 3600;
const corners = (x: number, z: number, h: number) => {
  const fx = -Math.sin(h), fz = -Math.cos(h), out: [number, number][] = [];
  for (const a of [-6.8, 0, 5.5]) for (const b of [-1.9, 1.9]) out.push([x + fx * a - fz * b, z + fz * a + fx * b]);
  return out;
};
const overlap = (a: { x: number; z: number; h: number }, b: { x: number; z: number; h: number }) => {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 15) return false;
  const hit = (p: typeof a, q: typeof a) => corners(p.x, p.z, p.h).some(([x, z]) => {
    const fx = -Math.sin(q.h), fz = -Math.cos(q.h), dx = x - q.x, dz = z - q.z;
    return Math.abs(dx * fx + dz * fz) < BOAT.length / 2 && Math.abs(-dx * fz + dz * fx) < BOAT.width / 2;
  });
  return hit(a, b) || hit(b, a);
};

describe('marine', () => {
  it('publishes every river jetty with an alongside heading', () => {
    const rs = boatRoutes(1, () => 4).slice(1);
    expect(rs.map((r) => r.id)).toEqual(['singapore-river-cruise', 'marina-bay-loop']);
    const ids = rs.flatMap((r) => r.stops.map((s) => s.id)).sort();
    expect(ids).toEqual(['bayfront-north', 'bayfront-south', 'clarke-quay', 'clifford-pier', 'fort-canning', 'merlion-park', 'read-bridge']);
    for (const r of rs) for (const s of r.stops) {
      const lx = -Math.cos(s.heading), lz = Math.sin(s.heading);
      expect((s.landing.x - s.pos.x) * lx + (s.landing.z - s.pos.z) * lz).toBeGreaterThan(0); // jetty to port
      expect(s.pos.y).toBe(1);
      expect(Math.hypot(s.landing.x - s.pos.x, s.landing.z - s.pos.z)).toBeLessThan(40);
      expect(water.some((w) => pointInRing(s.landing.x, s.landing.z, w)) && !obstacles.some((o) => pointInRing(s.landing.x, s.landing.z, o))).toBe(false);
    }
  });
  it('links every jetty on one route for riders', () => {
    const [all, ...own] = boatRoutes(1, () => 4);
    expect(all.id).toBe(LINKED_ROUTE); expect(all.loop).toBe(true);
    const byId = (l: typeof all.stops) => [...l].sort((p, q) => p.id.localeCompare(q.id));
    expect(byId(all.stops)).toEqual(byId(own.flatMap((r) => r.stops)));
    const c = linkedCircuit();
    for (let i = 0; i < c.n; i += 2) for (const [x, z] of corners(c.x[i], c.z[i], c.h[i])) expect(wet(x, z), `${x},${z}`).toBe(true);
    for (const s of c.stops) {
      const i = Math.round(s.s / c.ds) % c.n, d = c.h[i] - s.heading;
      expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))), s.id).toBeLessThan(0.5);
    }
  });
  it('keeps hulls off the banks', () => {
    const f = new MarineFleet(1, 1);
    for (const c of [...f.circuits, ...ambientLanes().map(fullCircuit)]) if (!c.route.def.kind) for (let i = 0; i < c.n; i += 2) for (const [x, z] of corners(c.x[i], c.z[i], c.h[i])) expect(wet(x, z), `${x},${z}`).toBe(true);
  });
  it('is populated at t=0 without overlaps and scales down', () => {
    const f = new MarineFleet(1, 7);
    f.step(0, NOON, 1, false, 0);
    const all = f.near(0, 0, Infinity), n = all.filter((v) => v.kind === 'boat').length;
    expect(n).toBeGreaterThan(10);
    expect(all.some((v) => v.kind === 'ship')).toBe(true);
    expect(all.every((v) => v.id >= MARINE_ID_BASE)).toBe(true);
    f.step(0, NOON, 1, true, 0); f.step(100, NOON, 1, true, 0);
    expect(f.boats.filter((b) => b.on).length).toBeLessThan(n);
    for (let t = 0; t < 1500; t += 3) {
      f.step(t * 3, NOON, 2, false, 0); f.step(t * 3 + 2.5, NOON, 2, false, 0);
      const on = f.boats.filter((b) => b.on);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) if (overlap(on[i], on[j])) expect.fail(`overlap at ${t}`);
    }
  });
  it('reroutes around race corridors and yields to suppress zones', () => {
    const f = new MarineFleet(1, 7);
    const race = new Clearance([{ ax: -700, ay: 1, az: -760, bx: -200, by: 1, bz: -380, r: 60 }]);
    f.setClearance(race);
    expect(f.circuits.length).toBeGreaterThan(1);
    for (const c of f.circuits) for (let i = 0; i < c.n; i++) expect(race.has(c.x[i], 2, c.z[i])).toBe(false);
    for (let t = 0; t < 600; t += 7) {
      f.step(t, NOON, 2, false, 0);
      const on = f.boats.filter((b) => b.on);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) expect(overlap(on[i], on[j])).toBe(false);
    }
    f.setClearance(NO_CLEARANCE); f.step(10, NOON, 1, false, 0);
    const before = f.circuits, b = f.boats[0], ring: Ring = [[b.x - 15, b.z - 15], [b.x + 15, b.z - 15], [b.x + 15, b.z + 15], [b.x - 15, b.z + 15]];
    f.setClearance(NO_CLEARANCE.with([makeMask('suppress:ride', { ring, appliesTo: ['all'] })]));
    f.step(20, NOON, 1, false, 0); f.step(10, NOON, 1, false, 0);
    expect(f.circuits).toBe(before);
    expect(b.on).toBe(false);
  });
  it('keeps lit boats on the bay clear of the marina-night course', () => {
    const c = clearancesFor(createTrackRuntime(marina), 'race', []).water, f = new MarineFleet(1, 3);
    f.setClearance(c);
    expect(f.circuits.length).toBeGreaterThan(0);
    for (const k of f.circuits) for (let i = 0; i < k.n; i++) for (const s of c.segs) {
      if (s.ay > 15) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((k.x[i] - s.ax) * dx + (k.z[i] - s.az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(k.x[i] - s.ax - dx * t, k.z[i] - s.az - dz * t) < s.r + 5) expect.fail(`${k.route.def.name} at ${k.x[i]},${k.z[i]}`);
    }
    f.step(0, 19.4 * 3600, 1, true, 0);
    expect(f.near(350, -250, 400).length).toBeGreaterThanOrEqual(5);
  });
  it('covers the upper river, the channel, the ferry pier and the cruise berth', () => {
    const f = new MarineFleet(1, 3); f.step(0, NOON, 1, false, 0);
    expect(f.near(-1800, -850, 300).length).toBeGreaterThan(0);
    expect(f.near(1600, -300, 500).length).toBeGreaterThan(0);
    expect(f.boats.some((b) => b.on && b.livery === FERRY)).toBe(true);
    expect(f.ships.some((s) => s.on && s.kind === CRUISE)).toBe(true);
  });
  it('keeps ferry hulls clear of the piers', () => {
    const cs = new MarineFleet(1, 1).circuits.filter((c) => c.route.def.kind);
    expect(cs.length).toBeGreaterThan(0);
    for (const c of cs) for (let i = 0; i < c.n; i++) {
      const fx = -Math.sin(c.h[i]), fz = -Math.cos(c.h[i]);
      for (let a = -FERRY_SIZE.length / 2; a <= FERRY_SIZE.length / 2; a += 2) for (const s of [-1, 0, 1]) {
        const o = (s * FERRY_SIZE.width) / 2, x = c.x[i] + fx * a - fz * o, z = c.z[i] + fz * a + fx * o;
        if (FERRY_PIERS.some((p) => pointInRing(x, z, p))) expect.fail(`ferry touches a pier at ${x},${z}`);
      }
    }
  });
  it('hands foam to water wakes while that service is up', () => {
    const w = new Wakes(1, makeUniforms());
    let svc: unknown;
    const ctx = { services: { get: (n: string) => (n === 'waterWakes' ? svc : undefined) } } as unknown as WorldContext;
    const u = (w.mesh.material as THREE.ShaderMaterial).uniforms;
    expect(w.mesh.name).toBe('marine-wakes');
    u.uStrength.value = 0.06;
    expect(w.follow(ctx)).toBe(false); expect(u.uFoamOn.value).toBe(1);
    svc = {};
    expect(w.follow(ctx)).toBe(true); expect(u.uFoamOn.value).toBe(0);
    svc = undefined;
    expect(w.follow(ctx)).toBe(false); expect(u.uFoamOn.value).toBe(1);
    expect(u.uStrength.value).toBe(0.06);
    w.dispose();
    const f = new MarineFleet(1, 3); f.step(0, NOON, 1, false, 0);
    const boats = f.near(0, 0, Infinity).filter((v) => v.kind === 'boat');
    expect(boats.length).toBe(f.boats.filter((b) => b.on).length);
    expect(boats.every((v) => v.length > 0 && v.width > 0)).toBe(true);
  });
  it('stays clear of every registered track and keeps boats nearby', () => {
    const courses = [...tracks.values()].filter((t) => !t.stub).map((t) => [t.id, clearancesFor(createTrackRuntime(t), 'race', []).water] as const);
    // A made-up course straight across the bay, so fitting does not depend on one layout.
    const made = new Clearance([{ ax: 150, ay: 6, az: -300, bx: 650, by: 6, bz: -250, r: 20 }, { ax: -1000, ay: 5, az: -950, bx: -1000, by: 5, bz: -750, r: 15 }]);
    for (const [id, c] of [...courses, ['made-up', made] as const]) {
      const f = new MarineFleet(1, 3); f.setClearance(c);
      for (const k of f.circuits) for (let i = 0; i < k.n; i++) {
        for (const [x, z] of corners(k.x[i], k.z[i], k.h[i])) if (c.has(x, 2, z)) expect.fail(`${id}: ${k.route.def.name} at ${x},${z}`);
        if (k.route.def.kind === 'race' && i % 5 === 0 && !isOpenWater(k.x[i], k.z[i])) expect.fail(`${id}: fitted loop ashore at ${k.x[i]},${k.z[i]}`);
        for (const s of c.segs) {
          if (s.ay > 14 || Math.abs(s.ax - k.x[i]) > 80 || Math.abs(s.az - k.z[i]) > 80) continue;
          const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((k.x[i] - s.ax) * dx + (k.z[i] - s.az) * dz) / (dx * dx + dz * dz || 1)));
          if (Math.hypot(k.x[i] - s.ax - dx * t, k.z[i] - s.az - dz * t) < s.r + 2) expect.fail(`${id}: ${k.route.def.name} under the deck at ${k.x[i]},${k.z[i]}`);
        }
      }
      f.step(0, 20 * 3600, 1, true, 0);
      const close = f.boats.filter((b) => b.on && c.segs.some((s, j) => j % 5 === 0 && Math.hypot(s.ax - b.x, s.az - b.z) < 700));
      if (c.segs.length) expect(close.length, id).toBeGreaterThan(0);
      if (id === 'made-up') expect(f.circuits.some((k) => k.route.def.kind === 'race')).toBe(true);
    }
  }, 30000);
  it('fits the triangle budget', () => {
    const t = (g: { index: { count: number } | null }) => g.index!.count / 3;
    const [a, b, c, s] = [t(boatGeometry(0)), t(boatGeometry(1)), t(boatGeometry(2)), t(shipGeometry())];
    const [d, e, g] = [t(catamaranGeometry(0)), t(catamaranGeometry(1)), t(catamaranGeometry(2))];
    harbourGeometry();
    const [plane, ferry, cruise] = [0, 1, 2].map((i) => (HARBOUR_RANGES[i + 1] - HARBOUR_RANGES[i]) / 3);
    // Per-model ceilings, in line with the traffic bus class.
    expect(a).toBeLessThan(12000); expect(b).toBeLessThan(4000); expect(c).toBeLessThan(350);
    expect(d).toBeLessThan(8000); expect(e).toBeLessThan(2000); expect(g).toBeLessThan(150);
    expect(t(boatGeometry(0, false, true))).toBeLessThan(35000);
    // From any boat on the water, everything within range at its far level leaves room for one near boat.
    const f = new MarineFleet(1, 3); f.step(0, 20 * 3600, 1, false, 0);
    const live = f.boats.filter((q) => q.on);
    let worst = 0;
    for (const v of live) {
      let far = 2500 + f.planes.length * plane;
      for (const q of live) if (Math.hypot(q.x - v.x, q.z - v.z) < 2200) far += q.livery === FERRY ? ferry : q.livery === CATAMARAN ? g : c;
      for (const q of f.ships) if (q.on) far += q.kind === CRUISE ? cruise : s;
      worst = Math.max(worst, far);
    }
    expect(worst + a).toBeLessThan(TRI_BUDGET);
  });
  it('keeps the bumboat contract and clears the lowest bridge', () => {
    expect(seats().length).toBe(28);
    for (const g of [boatGeometry(0), boatGeometry(1), boatGeometry(2), boatGeometry(0, false, true)]) {
      const { min, max } = g.boundingBox!;
      // 3.3 m is the least clearance under the bridges where the mast stays up; allow for heave.
      expect(max.y).toBeLessThanOrEqual(MAST_TOP + 0.001); expect(max.y + 0.15).toBeLessThan(3.3);
      expect(max.z - min.z).toBeLessThan(BOAT.length + 0.2); expect(max.x - min.x).toBeLessThan(BOAT.width + 0.3);
    }
  });
});
