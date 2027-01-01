import { describe, expect, it } from 'vitest';
import { blockSpace, Frame, type Block } from './blocks';
import { FollowCam } from './follow';
import { Walker } from './walker';
import { WalkWorld } from './walkWorld';

const O = { x: 0, y: 0, z: 0 };
function setup(blocks: Block[] = [], ceil?: number) {
  const world = new WalkWorld();
  world.city = { groundAt: (p, s) => (p.y + s >= 0 ? { y: 0 } : null), wallAt: () => null };
  world.add(blockSpace({ id: 's', frame: new Frame('f', O), hw: 20, hd: 20, blocks, ...(ceil ? { ceilingAt: () => ceil } : {}) }));
  return { world, cam: new FollowCam(world) };
}

describe('follow camera', () => {
  it('sits behind the walker in the open', () => {
    const { cam } = setup();
    cam.update(O, 0, 0, 0, 0, null, 0, true);
    expect(cam.pos.z).toBeGreaterThan(3);
    expect(cam.pos.y).toBeGreaterThan(1.6);
  });
  it('stops short of walls and eases back out', () => {
    const { cam } = setup([{ x: 0, z: 1.5, hw: 5, hd: 0.1, y0: 0, y1: 4 }]);
    cam.update(O, 0, 0, 0, 0, null, 0, true);
    expect(cam.pos.z).toBeLessThan(1.25);
    const near = cam.dist;
    cam.update(O, 0, Math.PI, 0, 0, null, 1 / 60);
    expect(cam.dist).toBeGreaterThan(near);
    expect(cam.dist).toBeLessThan(2);
  });
  it('stays under ceilings and above floors', () => {
    const { cam } = setup([], 2.3);
    cam.update(O, 0, 0, -1, 0, null, 0, true);
    expect(cam.pos.y).toBeLessThan(2.15);
    cam.update(O, 0, 0, 1.4, 0, null, 0, true);
    expect(cam.pos.y).toBeGreaterThan(0.15);
  });
  it('honours a custom pace', () => {
    const w = new Walker(setup().world);
    w.place(O); w.pace = 1.4;
    for (let i = 0; i < 120; i++) w.update(1 / 60, { x: 0, z: -1, run: false, jump: false });
    expect(w.speed).toBeCloseTo(1.4, 1);
  });
});
