import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createKart, createSession, flatWorld, knockKart, neutralInput, placeKart, stepSession, type KartInput, type SurfaceKind } from '../../../sim/kart';
import { TIER_COLORS, createCoinField, createKartFx, createKartView } from './index';

function drive(collect?: (n: number[]) => void) {
  const world = flatWorld(120);
  const base = world.ground;
  let surface: SurfaceKind = 'road';
  world.ground = (x, y, z, m, o) => { const r = base(x, y, z, m, o); if (r) r.surface = surface; return r; };
  world.coins = [{ id: 0, x: 0, y: 0.7, z: -10 }];
  const s = createSession(world, [{ x: 0, y: 0, z: 0, heading: 0 }, { x: 3, y: 0, z: 0, heading: 0 }], { countdown: 1 });
  const views = [createKartView(0), createKartView(-1)];
  const fx = createKartFx();
  const coins = createCoinField();
  const cam = new THREE.PerspectiveCamera();
  const seen = new Set<string>();
  const run = (sec: number, i: Partial<KartInput>) => {
    for (let f = 0; f < sec * 60; f++) {
      for (let j = 0; j < 2; j++) {
        stepSession(s, [{ ...neutralInput(), ...i }, { ...neutralInput(), throttle: 1, steer: -0.3 }]);
        for (const e of s.events) { seen.add(e.type); fx.onEvent(e); }
      }
      views.forEach((v, n) => v.update(s.karts[n], 1 / 60));
      cam.position.set(s.karts[0].pos.x, 2, s.karts[0].pos.z + 5);
      fx.update(s.karts, 1 / 60, cam);
      coins.update(s.coins, 1 / 60);
    }
  };
  run(3, { throttle: 1 });
  run(3.5, { throttle: 1, steer: 0.9, drift: true });
  run(0.5, { throttle: 1 });
  surface = 'sand';
  run(0.5, { throttle: 1 });
  surface = 'road';
  const ev: typeof s.events = [];
  knockKart(s.karts[0], 0.6, ev);
  ev.forEach((e) => fx.onEvent(e));
  run(0.8, {});
  placeKart(s.karts[0], { x: 0, y: 0, z: -100, heading: 0 }, 25);
  run(1.2, { throttle: 1 });
  run(0.1, { recover: true });
  if (collect) {
    const g = (fx.root.children[4] as THREE.Mesh).geometry;
    collect(Array.from((g.getAttribute('aPos').array as Float32Array).slice(0, 200)));
  }
  run(4.6, {});
  const p = s.karts[0].pos;
  expect(views[0].root.position.toArray()).toEqual([p.x, p.y, p.z]);
  views.forEach((v) => { v.setVisible(false); v.dispose(); v.dispose(); });
  fx.clear(); fx.dispose(); coins.dispose();
  return seen;
}

describe('kartfx', () => {
  it('runs through a drive deterministically', () => {
    const a: number[] = [], b: number[] = [];
    const seen = drive((n) => a.push(...n));
    drive((n) => b.push(...n));
    for (const t of ['go', 'coin', 'chargeLevel', 'boostStart', 'wall', 'recoverStart', 'respawn']) expect(seen).toContain(t);
    expect(a).toEqual(b);
    expect(TIER_COLORS).toHaveLength(3);
  });

  it('fits roughly 2.0 x 1.5 x 1.4 m', () => {
    for (const v of [0, 1, 2]) {
      const view = createKartView(v);
      const box = new THREE.Box3().setFromObject(view.root.children[1]).getSize(new THREE.Vector3());
      expect(box.x).toBeCloseTo(1.5, 1);
      expect(box.y).toBeCloseTo(1.4, 1);
      expect(Math.abs(box.z - 2)).toBeLessThan(0.06);
      view.dispose();
    }
  });

  it('follows glide, ride, water and draft state', () => {
    const view = createKartView(0), fx = createKartFx(), cam = new THREE.PerspectiveCamera();
    const k = createKart(0, { x: 0, y: 0, z: 0, heading: 0 });
    k.speed = 28;
    const cases: [typeof k.mode, Record<string, number>][] = [
      ['glide', { glideDeploy: 1, bodyRoll: 0.3 }],
      ['rail', { moveLevel: 2 }],
      ['wall', { wallSide: 1, bodyRoll: -1.08, moveLevel: 3 }],
      ['wall', {}],
      ['ground', { waterWake: 1, waterBlend: 1, draftLead: 1 }],
    ];
    for (const [mode, ext] of cases) {
      k.mode = mode; k.ext = ext; k.onWater = k.drafting = mode === 'ground';
      for (let i = 0; i < 20; i++) {
        k.pos.z -= 0.5;
        cam.position.set(0, 2.6, k.pos.z + 4.85);
        view.update(k, 1 / 60);
        fx.update([k], 1 / 60, cam);
      }
      if (ext.wallSide) expect(view.root.children[1].children[0].position.x).toBeLessThan(-0.5);
      const pool = (fx.root.children[4] as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry;
      if (k.ext.moveLevel || k.drafting) expect(pool.instanceCount).toBeGreaterThan(5);
    }
    view.dispose(); fx.dispose();
  });

  it('hides collected guli', () => {
    const f = createCoinField();
    f.update([{ id: 0, x: 0, y: 0, z: 0, respawn: 0 }, { id: 1, x: 1, y: 0, z: 0, respawn: 3 }], 0.016);
    expect((f.root.children[0] as THREE.InstancedMesh).count).toBe(1);
    f.dispose();
  });
});
