import { describe, expect, it } from 'vitest';
import { Aerial, type AirIntent } from './aerial';
import { blockSpace, Frame } from './blocks';
import { Walker } from './walker';
import { WalkWorld } from './walkWorld';

const B = { minX: -500, minZ: -500, maxX: 500, maxZ: 500 };
const dt = 1 / 60;

function walker(z: number) {
  const world = new WalkWorld();
  world.city = { groundAt: (p, s) => (p.y + s >= 0 ? { y: 0 } : null), wallAt: () => null };
  const w = new Walker(world);
  w.edge.bounds = B;
  w.place({ x: 0, y: 0, z });
  return { w, world, go: (x: number, zz: number, sec: number) => { for (let i = 0; i < sec * 60; i++) w.update(dt, { x, z: zz, run: true, jump: false }); } };
}

describe('edge on foot', () => {
  it('eases to a stop inside the bounds and slides along', () => {
    const { w, go } = walker(-470);
    go(0, -1, 0.5);
    expect(w.edge.warning).toBeNull();
    go(0, -1, 10);
    expect(w.pos.z).toBeGreaterThanOrEqual(-499.01);
    expect(w.edge.warning?.context).toBe('walk');
    expect(w.edge.warning?.turning).toBe(true);
    go(1, -1, 2);
    expect(w.pos.x).toBeGreaterThan(4);
    go(0, 0, 1);
    expect(w.edge.warning).toBeNull();
    go(0, 1, 6);
    expect(w.edge.warning).toBeNull();
  });

  it('draws a walker placed outside back in', () => {
    const { w, go } = walker(-503);
    go(0, 0, 4);
    expect(w.pos.z).toBeGreaterThan(-499.1);
  });

  it('leaves interiors alone', () => {
    const { w, world, go } = walker(0);
    world.add(blockSpace({ id: 's', frame: new Frame('f', { x: 0, y: 0, z: -500 }), hw: 20, hd: 20, exclusive: true, minY: -8, maxY: 3, blocks: [{ x: 0, z: 0, hw: 10, hd: 10, y0: -8, y1: -4 }] }));
    w.place({ x: 0, y: -4, z: -495 });
    go(0, -1, 2);
    expect(w.pos.z).toBeLessThan(-501);
    expect(w.edge.warning).toBeNull();
  });
});

describe('edge in the aerial camera', () => {
  const fly = (a: Aerial, m: Partial<AirIntent>, sec: number) => {
    let far = 0;
    for (let i = 0; i < sec * 60; i++) { a.update(dt, { forward: 0, left: 0, up: 0, yaw: 0, pitch: 0, run: false, ...m }); far = Math.max(far, Math.abs(a.pos.x), Math.abs(a.pos.z)); }
    return far;
  };
  const make = (x: number, z: number, yaw: number) => { const a = new Aerial(() => 0); a.edge.bounds = B; a.start({ x, y: 150, z }, yaw, 0, false); return a; };

  it('turns back inside the bounds', () => {
    const a = make(0, -200, 0.1);
    expect(fly(a, { forward: 1, run: true }, 6)).toBeLessThan(500);
    expect(Math.cos(a.yaw)).toBeLessThan(0.5);
  });

  it('holds strafing flight at a corner', () => {
    const a = make(400, -400, Math.PI / 4);
    expect(fly(a, { left: -1, run: true }, 6)).toBeLessThan(500);
    expect(a.edge.warning?.context).toBe('air');
    expect(a.edge.warning?.message).toBe('Stopping at the edge');
    fly(a, {}, 3);
    expect(a.edge.warning).toBeNull();
  });

  it('eases back from outside', () => {
    const a = make(0, -560, 0);
    fly(a, {}, dt);
    expect(a.pos.z).toBeLessThan(-555);
    fly(a, {}, 6);
    expect(a.pos.z).toBeGreaterThan(-500);
  });
});
