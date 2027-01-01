import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../core/math';
import type { WalkSpace } from './api';
import { blockSpace, Frame, type Block } from './blocks';
import { Interactions } from './interactions';
import { parseStart } from './parse';
import { Walker } from './walker';
import { WalkWorld } from './walkWorld';

const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
function setup(blocks: Block[] = [], o: Partial<WalkSpace> = {}, city: (x: number, z: number) => boolean = () => true) {
  const world = new WalkWorld();
  world.city = { groundAt: (p, s) => (city(p.x, p.z) && p.y + s >= 0 ? { y: 0 } : null), wallAt: () => null };
  if (blocks.length || o.exclusive) world.add(blockSpace({ id: 's', frame: new Frame('f', V(0, 0, 0)), hw: 20, hd: 20, blocks, ...o }));
  return { world, w: new Walker(world) };
}
function go(w: Walker, x: number, z: number, sec: number, run = false, each?: () => void) {
  for (let i = 0; i < Math.round(sec * 60); i++) { each?.(); w.update(1 / 60, { x, z, run, jump: false }); }
}

describe('walker', () => {
  it('walks, runs and stops', () => {
    const { w } = setup();
    expect(w.place(V(0, 0, 0))).toBe(true);
    go(w, 0, -1, 2);
    expect(w.speed).toBeCloseTo(2.1, 1);
    go(w, 0, -1, 1, true);
    expect(w.speed).toBeCloseTo(5.2, 1);
    go(w, 0, 0, 1);
    expect(w.speed).toBe(0);
  });

  it('climbs and descends stairs', () => {
    const { w } = setup([{ x: 0, z: -6, hw: 2, hd: 3, y0: 0, y1: 0, rise: 3, treads: 18 }, { x: 0, z: -14, hw: 2, hd: 5, y0: 0, y1: 3 }]);
    w.place(V(0, 0, 0));
    go(w, 0, -1, 4.5, true);
    expect(w.pos.y).toBeCloseTo(3, 3);
    go(w, 0, 1, 3.2, true);
    expect(w.pos.y).toBeCloseTo(0, 3);
    expect(w.grounded).toBe(true);
  });

  it('slides along walls and cannot pass thin ones at speed', () => {
    const { w } = setup([{ x: 0, z: -5, hw: 15, hd: 0.03, y0: 0, y1: 3 }]);
    w.place(V(0, 0, 0));
    for (let i = 0; i < 25; i++) w.update(0.1, { x: 0.5, z: -1, run: true, jump: false });
    expect(w.pos.z).toBeGreaterThan(-5);
    expect(w.pos.x).toBeGreaterThan(3);
  });

  it('stops at ledges and slides along them', () => {
    const { w } = setup([], {}, (_x, z) => z > -5);
    w.place(V(0, 0, 0));
    go(w, 0.6, -0.8, 3);
    expect(w.pos.z).toBeGreaterThan(-5);
    expect(w.pos.x).toBeGreaterThan(1);
  });

  it('jumps and lands', () => {
    const { w } = setup();
    w.place(V(0, 0, 0));
    let impact = 0; w.onLand = (i) => (impact = i);
    w.update(1 / 60, { x: 0, z: 0, run: false, jump: true });
    expect(w.grounded).toBe(false);
    go(w, 0, 0, 1);
    expect(w.grounded).toBe(true);
    expect(impact).toBeGreaterThan(3);
  });

  it('descends into an exclusive space under city ground', () => {
    const { w, world } = setup([{ x: 0, z: 0, hw: 2, hd: 6, y0: -8, y1: -4, rise: 4, rot: Math.PI }, { x: 0, z: -12, hw: 4, hd: 6, y0: -8, y1: -4 }], { exclusive: true, minY: -8, maxY: 3 });
    world.add({ id: 'apron', ring: [[-3, 6], [3, 6], [3, 20], [-3, 20]], minY: -2, maxY: 3, groundAt: () => ({ y: 0 }) });
    world.add({ id: 'apron2', ring: [[-2, 5], [2, 5], [2, 7], [-2, 7]], minY: -2, maxY: 3, groundAt: (p) => (p.z >= 6 ? { y: 0 } : null) });
    w.place(V(0, 0, 10));
    go(w, 0, -1, 5, true);
    expect(w.pos.y).toBeCloseTo(-4, 2);
  });

  it('rides escalator flow', () => {
    const { w } = setup([{ x: 0, z: -8, hw: 1, hd: 8, y0: 0, y1: 0.01, rise: 5, flow: 1.5 }]);
    w.place(V(0, 0, -0.5));
    go(w, 0, 0, 4);
    expect(w.pos.z).toBeCloseTo(-6.5, 0);
    expect(w.pos.y).toBeGreaterThan(1.9);
  });

  it('strides across narrow platform gaps at any frame rate', () => {
    for (const gap of [0.02, 0.05, 0.1, 0.2]) for (const hz of [30, 60, 144]) for (const run of [false, true]) {
      const { w, world } = setup([], {}, () => false);
      const f = new Frame('car', V(gap + 1.5, -6, 0));
      world.add(blockSpace({ id: 'plat', frame: new Frame('p', V(0, -6, 0)), hw: 8, hd: 8, minY: -3, exclusive: true, blocks: [{ x: -3, z: 0, hw: 3, hd: 5, y0: -2, y1: 0 }, { x: 0, z: 0, hw: 6, hd: 5, y0: -2.5, y1: -2 }] }));
      world.add(blockSpace({ id: 'car', frame: f, hw: 1.5, hd: 6, moving: true, roam: 8, exclusive: true, blocks: [{ x: 0, z: 0, hw: 1.5, hd: 5, y0: -0.5, y1: 0 }] }));
      w.place(V(-1.5, -6, 0));
      for (let i = 0; i < hz * 3 && w.pos.x < 1.2; i++) w.update(1 / hz, { x: 1, z: 0, run, jump: false });
      expect(w.frameId).toBe('car');
      expect(w.pos.y).toBeCloseTo(-6, 3);
      w.place(V(-0.5, -6, 0));
      for (let i = 0; i < hz * 3 && w.pos.x < gap / 2; i++) w.update(1 / hz, { x: 0.2, z: 0, run: false, jump: false });
      for (let i = 0; i < hz; i++) w.update(1 / hz, { x: 0, z: 0, run: false, jump: false });
      expect(w.grounded && Math.abs(w.pos.y + 6) < 0.01).toBe(true);
    }
    const { w } = setup([], {}, (x) => x < 0 || x > 0.8);
    w.place(V(-1, 0, 0)); go(w, 1, 0, 2);
    expect(w.pos.x).toBeLessThan(0.01);
  });

  it('steps back onto the platform when a train leaves under a bridged seam', () => {
    const { w, world } = setup([], {}, () => false);
    const f = new Frame('car', V(1.7, -6, 0));
    world.add(blockSpace({ id: 'plat', frame: new Frame('p', V(0, -6, 0)), hw: 8, hd: 8, minY: -3, exclusive: true, blocks: [{ x: -3, z: 0, hw: 3, hd: 5, y0: -2, y1: 0 }, { x: 0, z: 0, hw: 6, hd: 5, y0: -2.5, y1: -1.2 }] }));
    world.add(blockSpace({ id: 'car', frame: f, hw: 1.5, hd: 6, moving: true, roam: 8, exclusive: true, blocks: [{ x: 0, z: 0, hw: 1.5, hd: 5, y0: -0.5, y1: 0 }] }));
    w.place(V(-0.5, -6, 0));
    for (let i = 0; i < 300 && w.pos.x < 0.06; i++) w.update(1 / 60, { x: 0.2, z: 0, run: false, jump: false });
    go(w, 0, 0, 0.3);
    expect(w.pos.x).toBeGreaterThan(0);
    f.z += 50; go(w, 0, 0, 0.5);
    expect(w.pos.y).toBeCloseTo(-6, 3);
    expect(w.grounded).toBe(true);
  });

  it('keeps pace over a single kerb', () => {
    const { w } = setup([{ x: 0, z: -12, hw: 5, hd: 8, y0: 0, y1: 0.3 }]);
    w.place(V(0, 0, 2));
    let low = 9;
    go(w, 0, -1, 2.5, true, () => { if (w.pos.z < -2) low = Math.min(low, w.speed); });
    expect(low).toBeGreaterThan(4.6);
  });

  it('tells open floor from a pen', () => {
    const pen: Block[] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => ({ x: x * 0.8, z: z * 0.8, hw: x ? 0.1 : 1, hd: x ? 1 : 0.1, y0: 0, y1: 3 }));
    const { world } = setup(pen);
    expect(world.roomy(V(0, 0, 0))).toBe(false);
    expect(world.roomy(V(5, 0, 5))).toBe(true);
  });

  it('carries the player on a moving, turning carrier', () => {
    const { w, world } = setup();
    const f = new Frame('car', V(0, 1, -10));
    world.add({ id: 'plat', exclusive: true, ring: [[-6, -20], [0, -20], [0, 0], [-6, 0]], minY: -2, maxY: 6, groundAt: () => ({ y: 1 }) });
    world.add(blockSpace({ id: 'car', frame: f, hw: 1.6, hd: 8, moving: true, roam: 12, exclusive: true, blocks: [{ x: 0, z: 0, hw: 1.5, hd: 8, y0: 0, y1: 0 }, { x: 1.6, z: 0, hw: 0.1, hd: 8, y0: 0, y1: 2.4 }] }));
    w.place(V(-3, 1, -10));
    go(w, 1, 0, 1.6); go(w, 0, 0, 0.5);
    expect(w.frameId).toBe('car');
    const l0 = f.toLocal(w.pos, V(0, 0, 0));
    let turned = 0;
    go(w, 0, 0, 5, false, () => { f.z -= 20 / 60; f.heading += 0.5 / 60 / 5; turned += w.turn; });
    turned += w.turn;
    const l1 = f.toLocal(w.pos, V(0, 0, 0));
    expect(Math.hypot(l1.x - l0.x, l1.z - l0.z)).toBeLessThan(0.01);
    expect(turned).toBeCloseTo(0.5, 2);
    w.update(1 / 60, { x: 0, z: 0, run: false, jump: true });
    go(w, 0, 0, 1, false, () => { f.z -= 20 / 60; });
    expect(w.frameId).toBe('car');
  });

  it('escapes when a door closes on the player and survives broken spaces', () => {
    let shut = false;
    const { w, world } = setup();
    world.onError = () => {};
    world.add(blockSpace({ id: 'door', frame: new Frame('d', V(0, 0, 0)), hw: 5, hd: 5, blocks: [{ x: 0, z: 0, hw: 2, hd: 0.1, y0: 0, y1: 2, enabled: () => shut }] }));
    world.add({ id: 'bad', ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]], minY: -1, maxY: 1, groundAt: () => { throw new Error('x'); } });
    w.place(V(0, 0, 0.01));
    shut = true;
    go(w, 0, 0, 0.5);
    expect(Math.abs(w.pos.z)).toBeGreaterThan(0.3);
  });

  it('waits for a floor that loads late', () => {
    let ready = false;
    const { w, world } = setup();
    world.add({ id: 'late', exclusive: true, ring: [[-5, -5], [5, -5], [5, 5], [-5, 5]], minY: -10, maxY: 0, groundAt: () => (ready ? { y: -8 } : null) });
    expect(w.place(V(0, -8, 0))).toBe(false);
    go(w, 0, 1, 1);
    ready = true; go(w, 0, 0, 0.1);
    expect(w.waiting).toBe(false);
    expect(w.pos.y).toBe(-8);
  });
});

describe('helpers', () => {
  it('picks the best interaction', () => {
    const I = new Interactions(); let n = 0;
    const off = I.add({ id: 'a', pos: V(0, 0, -1), radius: 2, label: 'A', activate: () => n++ });
    I.add({ id: 'b', pos: () => V(0, 0, 1.2), radius: 2, label: () => 'B', activate: () => {} });
    expect(I.pick(V(0, 0, 0), 0, 'foot')?.id).toBe('a');
    I.activate(); expect(n).toBe(1);
    off(); off();
    expect(I.pick(V(0, 0, 0), 0, 'foot')?.id).toBe('b');
    expect(I.pick(V(0, 0, 0), 0, 'kart')).toBeNull();
  });
  it('parses start parameters', () => {
    expect(parseStart('1')?.kind).toBe('here');
    expect(parseStart('10,20,90')).toMatchObject({ x: 10, z: 20 });
    expect(parseStart('10,5,20,0')).toMatchObject({ x: 10, y: 5, z: 20 });
    expect(parseStart('geo:1.283,103.853')?.x).toBeCloseTo(0);
    expect(parseStart('course')?.id).toBe('course');
  });
});
