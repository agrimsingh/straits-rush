import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { CLASSES } from '../sim/classes';
import type { LifeFrame, VehicleView } from '../sim/shared';
import part from './fleet.part';
import { GLARE, glareTexels } from './glare';
import { lorry } from './lorry';
import { LIVERIES } from './livery';
import type { Fleet } from './renderer';
import { seamFields } from './seams';
import { allPlates, DEST, TextAtlas } from './text';

const frame = { dt: 0 } as FrameInfo;
const life: LifeFrame = { time: 1, clock: 0, night: 0, scale: 1, racing: false, focus: { x: 0, y: 0, z: 0 }, player: null };
const view = (i: number, o: Partial<VehicleView> = {}): VehicleView => ({
  id: i, cls: i % CLASSES.length, seed: Math.imul(i + 1, 2654435761) >>> 0, x: ((i % 10) - 5) * 4, y: 0, z: -10 - Math.floor(i / 10) * 8,
  heading: 0, pitch: 0, roll: 0, dive: 0, speed: 5, odometer: i, steer: 0, brake: 0, indicator: 0, fade: 1, ...o,
});

let fleet: Fleet;
beforeAll(async () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  scene.add(root); camera.position.set(0, 3, 0);
  fleet = (await part.create({ scene, camera, cityRoot: root } as unknown as WorldContext, root)) as Fleet;
});

describe('traffic fleet', () => {
  it('fits every class with a model of matching size', () => {
    CLASSES.forEach((c, i) => {
      for (let s = 0; s < 20; s++) {
        const a = fleet.appearance(i, s * 7919), d = fleet.models[a.model].def;
        expect(Math.abs((d.L * a.sz) / c.length - 1)).toBeLessThan(0.03);
        expect(Math.abs((d.W * a.sx) / c.width - 1)).toBeLessThan(0.03);
        expect(!!d.twoWheeler).toBe(c.kind === 'rider');
        expect(d.id.startsWith('bus')).toBe(c.kind === 'bus');
      }
    });
  });

  it('keeps geometry finite, grounded and inside LOD budgets', () => {
    for (const m of fleet.models) {
      expect(m.tris[0]).toBeLessThan(13000);
      expect(m.tris[1]).toBeLessThan(m.tris[0] * 0.45);
      expect(m.tris[2]).toBeLessThan(800);
      for (const g of m.geo) {
        for (const k of ['position', 'aUv']) expect((g.getAttribute(k).array as Float32Array).every(Number.isFinite)).toBe(true);
        g.computeBoundingBox();
        const b = g.boundingBox!;
        expect(Math.abs(b.min.y)).toBeLessThan(0.02);
        expect(Math.abs(b.max.z - b.min.z - m.def.L) / m.def.L).toBeLessThan(0.06);
      }
    }
  });

  it('batches 600 vehicles within the frame budget', () => {
    const list = Array.from({ length: 600 }, (_, i) => view(i));
    fleet.draw(list, list.length, frame, life);
    const s = fleet.stats();
    expect(s.visible).toBeGreaterThan(500);
    expect(s.draws).toBeLessThanOrEqual(25);
    expect(s.tris).toBeLessThanOrEqual(135000);
    expect(s.gpuMB).toBeLessThan(25);
    expect(s.textureMB).toBeLessThan(15);
    const few = list.slice(0, 150);
    fleet.draw(few, few.length, frame, life);
    expect(fleet.stats().tris).toBeLessThanOrEqual(135000);
    expect(fleet.stats().draws).toBeLessThanOrEqual(25);
    expect(fleet.stats().hero).toBeGreaterThan(0);
    for (let k = 0; k < 60; k++) {
      const dense = Array.from({ length: 60 + k }, (_, i) => view(i, { x: ((i % 8) - 4) * 3.5, z: -5 - Math.floor(i / 8) * (4 + (k % 9)) - (k % 13) * 0.37 }));
      fleet.draw(dense, dense.length, frame, life);
      expect(fleet.stats().tris).toBeLessThanOrEqual(135000);
    }
  });

  it('draws distant traffic in one shared batch', () => {
    const list = Array.from({ length: 300 }, (_, i) => view(i, { x: ((i % 20) - 10) * 8, z: -300 - Math.floor(i / 20) * 25 }));
    fleet.draw(list, list.length, frame, { ...life, night: 1 });
    const s = fleet.stats();
    expect(s.visible).toBe(300);
    expect(s.draws).toBe(2);
    expect(s.tris / 300).toBeLessThan(500);
  });

  it('offers several bodies per private class', () => {
    for (const id of ['sedan', 'suv', 'mpv']) {
      const c = CLASSES.findIndex((k) => k.id === id);
      expect(new Set(Array.from({ length: 100 }, (_, s) => fleet.appearance(c, s).model)).size).toBeGreaterThan(1);
    }
  });

  it('mixes lorries into van traffic', () => {
    const c = CLASSES.findIndex((k) => k.id === 'van');
    const ids = new Set(Array.from({ length: 60 }, (_, s) => fleet.models[fleet.appearance(c, s).model].def.id));
    expect(ids).toEqual(new Set(['van', 'lorry']));
  });

  it('culls hidden and faded vehicles', () => {
    fleet.draw([view(1, { fade: 0 }), view(2, { z: 500 })], 2, frame, life);
    expect(fleet.stats().visible).toBe(0);
    expect(fleet.stats().draws).toBe(0);
  });

  it('keeps headlamp beams on the road and fades them', () => {
    const night = { ...life, night: 1 }, step = { dt: 0.1 } as FrameInfo;
    const beams = fleet.group.getObjectByName('fleet-beams') as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const ground = fleet.group.getObjectByName('fleet-ground')!;
    const level = () => (beams.visible ? beams.geometry.getAttribute('gC').getZ(0) : 0);
    expect(beams.renderOrder).toBeLessThan(ground.renderOrder);
    // a car behind the camera still lights the road in view
    const car = view(0, { id: 9001, x: 0, z: 16 });
    fleet.draw([car], 1, frame, night);
    expect(fleet.stats().visible).toBe(0);
    expect(level()).toBe(1);
    fleet.draw([{ ...car, parked: true }], 1, step, night);
    expect(level()).toBeCloseTo(0.75);
    for (let i = 0; i < 4; i++) fleet.draw([{ ...car, parked: true }], 1, step, night);
    expect(level()).toBe(0);
    const near = view(0, { id: 9002, x: 0, z: -20 });
    fleet.draw([near], 1, step, life);
    fleet.draw([near], 1, step, night);
    expect(level()).toBeCloseTo(0.25);
    const list = Array.from({ length: 600 }, (_, i) => view(i));
    fleet.draw(list, list.length, frame, night);
    expect(fleet.stats().draws).toBeLessThanOrEqual(25);
  });

  it('paints SBS legacy livery only on SBS buses', () => {
    const bus = CLASSES.findIndex((c) => c.id === 'bus-dd');
    const names = (op: string) => new Set(Array.from({ length: 200 }, (_, s) => LIVERIES[fleet.appearance(bus, s, op).livery].name));
    expect(names('SBST').has('sbs legacy')).toBe(true);
    expect(names('SMRT').has('sbs legacy')).toBe(false);
  });

  it('recycles destination slots that are not in use', () => {
    const t = new TextAtlas();
    for (let i = 0; i < DEST.n; i++) t.dest(String(i), 'X', true, 0);
    t.touch(0, 10);
    const slot = t.dest('new', 'Y', true, 10);
    expect(slot).toBeGreaterThan(0);
    expect(t.dest('0', 'X', false)).toBe(0);
  });

  it('ends the lorry cab just behind its door', () => {
    const h = lorry().hull!;
    expect(h.s(h.rearZ(0, 1.2))).toBeCloseTo(1.62, 1);
  });

  it('keeps meeting shut lines in separate signed fields', () => {
    const clip: [number, number] = [-99, 99];
    const [a, b] = seamFields([{ pts: [[4, 10], [60, 10]], clip }, { pts: [[30, 10], [30, 40]], clip }], 64, 48);
    expect(a[9 * 64 + 20]).toBeCloseTo(-a[10 * 64 + 20]);
    expect(Math.abs(a[9 * 64 + 20])).toBeCloseTo(0.5);
    expect(b[25 * 64 + 29]).toBeCloseTo(-b[25 * 64 + 30]);
  });

  it('bakes lamp glare with a hot core that fades out before the edge', () => {
    const t = glareTexels(), at = (x: number, y: number) => t[(y * GLARE + x) * 4], h = GLARE / 2;
    expect(at(h, h)).toBeGreaterThan(200);
    expect(at(h + 16, h)).toBeLessThan(at(h, h));
    expect(at(0, h)).toBe(0);
  });

  it('invents distinct plates', () => {
    expect(new Set(allPlates()).size).toBe(60);
  });
});
