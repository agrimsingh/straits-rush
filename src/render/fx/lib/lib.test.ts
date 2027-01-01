import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeLightInfo } from '../../../vehicles/core/renderBridge';
import { FxHost } from '../core/host';
import { FxKit, Shape, emissiveGain, releaseFx, useFx } from './index';

describe('fx lib', () => {
  it('simulates, bounces and expires', () => {
    const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 2, 6);
    const k = new FxKit({ root: new THREE.Group(), camera: cam });
    k.spawn({ shape: Shape.Spark, x: 0, y: 0.5, z: 0, vy: -3, floor: 0, life: 0.5 });
    k.spawn({ shape: Shape.Smoke, x: 0, y: 0.5, z: 0, life: 0.5 });
    k.burst({ x: 0, y: 1, z: 0 }, { count: 10, shape: Shape.Fire });
    k.burst({ x: 0, y: 1, z: 0 }, { count: 2, dir: { x: 0, y: 1, z: 0 } });
    const t = k.trail({ life: 0.3 }), d = k.trail({ lit: true, life: 0.3 });
    for (let i = 0; i < 10; i++) { t.move({ x: i, y: 1, z: 0 }); d.move({ x: i, y: 0, z: 0 }); k.tick(1 / 60); }
    expect(k.stats().draws).toBe(4);
    t.release(); d.clear();
    for (let i = 0; i < 60; i++) k.tick(1 / 60);
    expect(k.stats().draws).toBe(0);
    k.dispose();
  });
  it('keeps the last frame on zero-dt frames', () => {
    const k = new FxKit({ root: new THREE.Group(), camera: new THREE.PerspectiveCamera() });
    const line = [0, 0, -5, 1, 0, -5, 2, 0, -5];
    for (let i = 0; i < 3; i++) k.draw({ x: i, y: 0, z: -5 });
    k.stroke(line, 3, {}); k.stroke(line, 3, {});
    k.step(0.016); k.flush();
    const before = k.stats();
    // One plugin redraws during the pause and another skips.
    k.draw({ x: 0, y: 0, z: -5 }); k.stroke(line, 3, {});
    k.step(0); k.draw({ x: 0, y: 0, z: -5 }); k.flush();
    expect(k.stats()).toEqual(before);
    k.tick(0); k.flush();
    expect(k.stats()).toEqual(before);
    k.tick(0.016);
    expect(k.stats().draws).toBe(0);
    k.dispose();
  });
  it('shares one kit per world and ticks through the host', () => {
    const root = new THREE.Group();
    const h = new FxHost({ root, camera: new THREE.PerspectiveCamera(), renderer: null as never, env: { night: 0, sunDir: { x: 0, y: 1, z: 0 } } as never, quality: null as never, density: 1, vehicles: [], focus: 0, race: null, items: null as never, groundAt: () => 0 }, []);
    const a = useFx(h.world), b = useFx(h.world);
    expect(a).toBe(b);
    a.draw({ x: 0, y: 0, z: -5 });
    h.update(0.016, 0); h.lateUpdate(0.016, 0);
    expect(a.stats().glow).toBe(1);
    releaseFx(a); releaseFx(b); h.dispose();
    expect(root.children.length).toBe(0);
  });
  it('compensates exposure', () => {
    const l = makeLightInfo(); l.exposureComp = 1 / 6; l.night = 1;
    expect(emissiveGain(l) * 6).toBeGreaterThan(1); expect(emissiveGain(l) * 6).toBeLessThan(1.5);
  });
});
