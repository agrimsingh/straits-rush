import { describe, expect, it } from 'vitest';
import { createKart, tuning } from '../../sim/kart';
import { createChaseCamera, type CameraPose } from '../index';
import { feelEnabled } from './flag';
import { ShotDirector, type ShotScene } from './shots';

const scene = (o: Partial<ShotScene> = {}): ShotScene => ({ phase: 'countdown', toGo: 3, mode: 'race', finished: false, own: true, calm: false, others: [], roomLeft: 9, roomRight: 9, ...o });
const gap = (a: CameraPose, b: CameraPose) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z);

function rig() {
  const k = createKart(0, { x: 0, y: 0, z: 0, heading: 0 });
  const cam = createChaseCamera();
  cam.reset(k);
  const chase = cam.update(k, 1 / 60);
  return { k, chase, d: new ShotDirector() };
}

describe('cinematic shots', () => {
  it('has its own switch', () => {
    expect(feelEnabled(new URLSearchParams('feel=shots'), 'shots')).toBe(true);
    expect(feelEnabled(new URLSearchParams('feel=1'), 'shots')).toBe(true);
    expect(feelEnabled(new URLSearchParams('feel=cam'), 'shots')).toBe(false);
  });

  it('sweeps low from the front and lands in the chase view before GO', () => {
    const { k, chase, d } = rig();
    const s = scene({ toGo: 4.2 });
    let p = d.update(chase, k, s, 1 / 60);
    expect(d.kind).toBe('intro');
    expect(p.pos.z).toBeLessThan(0);
    expect(p.pos.y).toBeLessThan(1.2);
    let last = { ...p.pos };
    let worst = 0;
    while (s.toGo > 0) {
      s.toGo -= 1 / 60;
      p = d.update(chase, k, s, 1 / 60);
      worst = Math.max(worst, Math.hypot(p.pos.x - last.x, p.pos.y - last.y, p.pos.z - last.z));
      last = { ...p.pos };
      if (s.toGo < tuning.feelCam.shots.introLand) expect(p).toBe(chase);
    }
    expect(worst).toBeLessThan(0.4);
    expect(tuning.feelCam.shots.introLand).toBeGreaterThanOrEqual(2);
  });

  it('previews later points of the sweep without moving it', () => {
    const { k, chase, d } = rig();
    const s = scene({ toGo: 4.2 });
    expect(d.preview(chase, k, s, 0.5)).toBe(chase);
    const start = { ...d.update(chase, k, s, 0).pos };
    expect(d.preview(chase, k, s, 1)).toBe(chase);
    const mid = { ...d.preview(chase, k, s, 0.5).pos };
    expect(Math.hypot(mid.x - start.x, mid.z - start.z)).toBeGreaterThan(1);
    expect([d.kind, d.progress, s.toGo]).toEqual(['intro', 0, 4.2]);
    expect(d.update(chase, k, s, 0).pos).toEqual(start);
    s.toGo = 3.1;
    expect(d.update(chase, k, s, 0).pos.x).toBeCloseTo(mid.x, 5);
  });

  it('goes round the side away from a neighbouring kart', () => {
    const { k, chase, d } = rig();
    const p = d.update(chase, k, scene({ toGo: 4.2, others: [{ x: -4, y: 0, z: 0 }] }), 1 / 60);
    expect(p.pos.x).toBeGreaterThan(0);
  });

  it('plays a brief finish shot once and returns', () => {
    const { k, chase, d } = rig();
    const s = scene({ phase: 'racing', toGo: 0 });
    expect(d.update(chase, k, s, 1 / 60)).toBe(chase);
    s.finished = true;
    const p = d.update(chase, k, s, 1 / 60);
    expect(d.kind).toBe('finish');
    expect(p.cut).toBe(true);
    expect(p.pos.z).toBeLessThan(0);
    for (let i = 0; i < 200; i++) d.update(chase, k, s, 1 / 60);
    expect(d.update(chase, k, s, 1 / 60)).toBe(chase);
  });

  it('holds the finish shot while results are awaited', () => {
    const { k, chase, d } = rig();
    const s = scene({ phase: 'racing', toGo: 0, hold: true });
    d.update(chase, k, s, 1 / 60);
    s.finished = true;
    let last = { ...d.update(chase, k, s, 1 / 60).pos };
    let worst = 0;
    for (let i = 0; i < 540; i++) {
      const p = d.update(chase, k, s, 1 / 60);
      worst = Math.max(worst, Math.hypot(p.pos.x - last.x, p.pos.y - last.y, p.pos.z - last.z));
      last = { ...p.pos };
    }
    expect(d.kind).toBe('finish');
    expect(d.progress).toBe(1);
    expect(worst).toBeLessThan(0.1);
    s.hold = false;
    expect(d.update(chase, k, s, 1 / 60).cut).toBe(true);
    expect(d.kind).toBe('none');
  });

  it('reports progress through the sweep', () => {
    const { k, chase, d } = rig();
    const s = scene({ toGo: 4.2 });
    d.update(chase, k, s, 1 / 60);
    expect(d.progress).toBe(0);
    s.toGo = 3.1;
    d.update(chase, k, s, 1 / 60);
    expect(d.progress).toBeCloseTo(0.5, 1);
    s.toGo = 1.9;
    d.update(chase, k, s, 1 / 60);
    expect(d.progress).toBe(0);
  });

  it('stays out of the way with reduced motion, for rivals and when joining late', () => {
    for (const o of [{ calm: true }, { own: false }]) {
      const { k, chase, d } = rig();
      expect(d.update(chase, k, scene(o), 1 / 60)).toBe(chase);
      d.update(chase, k, scene({ ...o, phase: 'racing', finished: true }), 1 / 60);
      expect(d.kind).toBe('none');
    }
    const { k, chase, d } = rig();
    expect(gap(d.update(chase, k, scene({ toGo: 1.5 }), 1 / 60), chase)).toBe(0);
  });
});
