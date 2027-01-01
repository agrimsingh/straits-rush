import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../../../core/math';
import { BOARDING, seats } from '../../../traffic/marine/boat';
import { BOAT } from '../../../traffic/marine/fleet';
import { boatRoutes } from '../../../traffic/marine/routes';
import { BOARDING as OWN_BOARDING, DIM, seats as fallbackSeats } from './boat';
import { cabinHalf, cabinOf } from './cabin';
import { approachCurve, boardingCurve, RideCamera, viewsFor } from './camera';
import { conflict, corridor } from './clearance';
import { buildFittings } from './fittings';
import { setDetail } from './geo';
import { buildJetty } from './jetty';
import { berthLanding, layoutStop, shoreNear, standable, type Ground } from './landing';
import { BoatPath, usableRoute } from './path';
import type { Signs } from './signs';

// Water south of z = 0, a quay to the north, a wall along the edge and a pier reaching into the water.
const ground: Ground = {
  wet: (_x, z) => z > 0,
  terrain: () => 4,
  floor: (p) => (p.z <= 0 || (Math.abs(p.x - 50) < 3 && p.z < 20) ? { y: 4 } : null),
  blocked: (p, r) => Math.abs(p.x - 50) > 3 && Math.abs(p.z) < r,
};

describe('traffic routes', () => {
  const paths = boatRoutes(1, () => 4).filter(usableRoute).map((r) => new BoatPath(r));
  it('keeps every stop and turns smoothly', () => {
    expect(paths.length).toBeGreaterThan(0);
    for (const [i, r] of boatRoutes(1, () => 4).entries()) expect(paths[i].calls.length).toBe(r.stops.length);
    for (const p of paths) {
      let worst = 0;
      for (let i = 1; i < p.n; i++) worst = Math.max(worst, Math.abs(wrapAngle(p.h[i] - p.h[i - 1])));
      expect(worst).toBeLessThan(0.2);
    }
    expect(paths.some((p) => p.crossings.length >= 3)).toBe(true);
  });
});

describe('landings', () => {
  it('rejects water and walls', () => {
    expect(standable(ground, 0, 5, 1)).toBeNull();
    expect(standable(ground, 0, -0.3, 1)).toBeNull();
    expect(standable(ground, 0, -5, 1)).not.toBeNull();
  });
  it('draws an inland landing up to the edge', () => {
    const p = berthLanding(ground, { x: 0, z: -15 }, { x: 0, z: 5 }, 1)!;
    expect(p.z).toBeGreaterThan(-4);
    expect(p.z).toBeLessThan(0);
  });
  it('accepts piers over water at stops only', () => {
    expect(berthLanding(ground, { x: 50, z: 12 }, { x: 58, z: 12 }, 1)!.z).toBeGreaterThan(5);
    expect(shoreNear(ground, { x: 50, z: 30 }, 1)!.z).toBeLessThan(0);
  });
  it('lays out the stop on solid ground', () => {
    const berth = { x: 0, z: 5 }, L = layoutStop(ground, berthLanding(ground, { x: 0, z: -8 }, berth, 1)!, berth, 1);
    expect(L.sign).not.toBeNull();
    for (const p of [L.stand, L.sign!, ...L.wait]) expect(standable(ground, p.x, p.z, 1, false)).not.toBeNull();
    expect(Math.hypot(L.sign!.x - L.stand.x, L.sign!.z - L.stand.z)).toBeGreaterThan(2);
  });
});

describe('views and clearance', () => {
  it('offers views inside both boat models', () => {
    for (const d of [{ ...BOAT, seats: seats() }, { ...DIM, seats: fallbackSeats() }]) {
      const v = viewsFor(d);
      expect(v.length).toBeGreaterThanOrEqual(3);
      expect(v[0].seat).toBeGreaterThanOrEqual(0);
      for (const q of v) if (!q.outside) { expect(Math.abs(q.eye.z)).toBeLessThan(d.length / 2); expect(Math.abs(q.eye.x)).toBeLessThan(d.width / 2); }
    }
    expect(viewsFor({}).length).toBeGreaterThanOrEqual(2);
  });
  it('detects only boats in the way', () => {
    const p = new BoatPath(boatRoutes(1, () => 4)[0]), q = p.pose(1000);
    const other = (off: number) => ({ pos: { x: q.x - Math.cos(q.heading) * off, z: q.z + Math.sin(q.heading) * off }, heading: q.heading, speed: 3 });
    expect(conflict(p, 950, -20, 100, [other(0)])).not.toBeNull();
    expect(conflict(p, 950, -20, 100, [other(30)])).toBeNull();
    expect(corridor(p, 900, 1300, 2).length).toBeGreaterThan(20);
  });
});

describe('boarding and outside camera', () => {
  const traffic = { ...BOAT, seats: seats(), boarding: BOARDING }, own = { ...DIM, seats: fallbackSeats(), boarding: OWN_BOARDING };
  it('knows both cabins and enters through the rear door', () => {
    expect(cabinOf({})).toBeNull();
    for (const d of [traffic, own]) {
      const c = cabinOf(d)!, seat = viewsFor(d)[0].eye;
      for (const [x, z, route] of [[-9, 6, 0], [9, 12, 0], [-4, 13, 1], [5, 14, 1], [-6, 0, 0]]) {
        const curve = boardingCurve(d, new THREE.Matrix4(), new THREE.Vector3(x, 4.6, z), seat, 3, undefined, route)!;
        for (let i = 0; i <= 400; i++) {
          const p = curve.getPointAt(i / 400);
          if (Math.abs(p.x) < cabinHalf(c, p.z) + 0.3 && p.z > c.z0 - 0.4 && p.z < c.z1 + 0.4 && p.y < 3.5) {
            expect(p.y).toBeLessThan(2.0);
            if (Math.abs(p.z - c.z0) < 0.2 || Math.abs(p.z - c.z1) < 0.2) expect(Math.abs(p.x + 0.15)).toBeLessThan(0.3);
          }
          if (Math.abs(Math.abs(p.z) - 6.7) < 0.1 && Math.abs(p.x) < 1.8) expect(p.y).toBeGreaterThan(2.0);
        }
        expect(curve.getPointAt(1).distanceTo(seat)).toBeLessThan(1e-6);
      }
      expect(boardingCurve(d, new THREE.Matrix4(), new THREE.Vector3(-9, 4.6, 6), seat, 3, () => true)).toBeNull();
    }
  });
  it('fades into the seat when boarding from ahead', () => {
    const seat = viewsFor(traffic)[0].eye, from = new THREE.Vector3(-5, 4.6, -12);
    expect(boardingCurve(traffic, new THREE.Matrix4(), from, seat, 3)).toBeNull();
    for (const [x, z] of [[-5, -12], [8, -14], [-7, -2], [-5, 20]]) for (const r of [0, 1]) {
      const c = approachCurve(new THREE.Matrix4(), new THREE.Vector3(x, 4.6, z), r)!;
      for (let i = 0; i <= 50; i++) { const p = c.getPointAt(i / 50); expect(Math.abs(p.x) > 3 || Math.abs(p.z) > 9).toBe(true); }
    }
    const cam = new THREE.PerspectiveCamera(), root = new THREE.Object3D(), c = new RideCamera(viewsFor(traffic), () => true);
    cam.position.copy(from);
    c.board(cam, approachCurve(root.matrixWorld, from)!, new THREE.Vector3(0, 1.4, 0));
    let cuts = 0;
    for (let i = 0; i < 200; i++) { c.update(cam, 1 / 60, { yaw: 0, pitch: 0, zoom: 0 }, root, root, 0, 0); if (c.jumped) { cuts++; expect(c.veil).toBe(1); } }
    expect(cuts).toBe(1); expect(c.gliding).toBe(false); expect(c.veil).toBe(0);
    expect(cam.position.distanceTo(seat)).toBeLessThan(1e-6);
  });
  it('swings the outside camera off a quay and resets zoom between views', () => {
    const cam = new THREE.PerspectiveCamera(), root = new THREE.Object3D();
    // Land to port.
    const c = new RideCamera(viewsFor(traffic, 1), (x) => x > -3);
    c.setView(c.views.length - 1); c.zoom = 2; c.setView(c.views.length - 1);
    expect(c.zoom).toBe(1);
    c.update(cam, 0, { yaw: 0, pitch: 0, zoom: 0 }, root, root, 0, 0);
    expect(cam.position.x).toBeGreaterThan(-3);
    expect(Math.hypot(cam.position.x, cam.position.z)).toBeGreaterThan(11);
  });
  it('breaks up the long traffic legs', () => {
    const p = boatRoutes(1, () => 4).map((r) => new BoatPath(r)).sort((a, b) => b.length - a.length)[0];
    expect(p.sights.length).toBeGreaterThanOrEqual(6);
  });
});

describe('relief geometry', () => {
  const signs = { get: () => [0, 0, 1, 1] } as unknown as Signs;
  const check = (g: THREE.BufferGeometry) => {
    for (const k of ['position', 'normal']) expect(Array.from(g.attributes[k].array).every(Number.isFinite)).toBe(true);
    const near = g.drawRange.count; setDetail(g, false);
    expect(g.drawRange.count).toBeLessThan(near);
    return near / 3;
  };
  it('builds both kiosks with a lighter distant cut', () => {
    const L = { stand: { x: 0, y: 4, z: 0 }, heading: 0, pitch: 0, sign: { x: 5, y: 4, z: 0, h: 1, kiosk: true }, ring: { x: -3, y: 4, z: 0, h: 0 }, wait: [] };
    for (const id of ['clarke-quay', 'fort-canning']) {
      const j = buildJetty(signs, id, L);
      expect(check(j.body!)).toBeLessThan(30000); check(j.text!);
      expect(buildJetty(signs, id, { ...L, sign: { ...L.sign, kiosk: false } }).glass).toBeNull();
    }
  });
  it('builds cabin fittings for both boats', () => {
    for (const d of [{ ...BOAT, seats: seats(), boarding: BOARDING }, { ...DIM, seats: fallbackSeats(), boarding: OWN_BOARDING }]) expect(check(buildFittings(signs, cabinOf(d)!, []).body)).toBeLessThan(30000);
  });
});
