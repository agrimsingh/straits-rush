import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../core/math';
import { PARENT } from '../../world/crowds/people/rig';
import { Locomotion, gaitAt, gaitName, type LocoInput } from './locomotion';
import { NBONES, PAR, PIVOT, carryPt, jointAt } from './skeleton';

const DT = 1 / 60;
function sim(ground?: (x: number, y: number, z: number) => number) {
  const L = new Locomotion(ground ?? (() => 0));
  const i: LocoInput = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, view: 0, viewPitch: 0, grounded: true };
  let drift = 0;
  const run = (sec: number, vx = 0, vz = 0) => {
    for (let t = 0; t < sec; t += DT) {
      i.vel.x += (vx - i.vel.x) * 0.3; i.vel.z += (vz - i.vel.z) * 0.3;
      i.pos.x += i.vel.x * DT; i.pos.z += i.vel.z * DT;
      if (ground) i.pos.y = ground(i.pos.x, i.pos.y, i.pos.z);
      const was = L.feet.map((f) => ({ ...f }));
      L.update(DT, i);
      L.feet.forEach((f, k) => { if (f.down && was[k]!.down && L.steps > 0) drift = Math.max(drift, Math.hypot(f.x - was[k]!.x, f.z - was[k]!.z)); });
      for (const p of L.rig.p) if (!p.every(Number.isFinite)) throw new Error('bad pose');
    }
  };
  L.update(0, i);
  return { L, i, run, drift: () => drift };
}

describe('avatar locomotion', () => {
  it('extends the shared skeleton', () => {
    expect(PIVOT.length).toBe(NBONES); expect(PAR.length).toBe(NBONES);
    expect(PAR.slice(0, PARENT.length)).toEqual(PARENT);
  });
  it('turns round while drifting aside', () => {
    const s = sim(), a = { x: 0, z: 0, vx: 0.2, vz: 0, throttle: 1 };
    s.i.aside = a; s.i.intent = { x: 0, z: -1 };
    s.run(1.5, 0, -1.6);
    s.i.intent = { x: 0, z: 1 };
    s.run(1.2, 0, 1.6);
    expect(Math.abs(wrapAngle(s.L.yaw - Math.PI))).toBeLessThan(0.3);
  });
  it('keeps every joint attached to its parent', () => {
    const s = sim();
    s.run(1.3, 0.5, -3);
    const r = s.L.rig;
    for (let i = 1; i < NBONES; i++) {
      if (i === 5 || i === 8) continue; // carried by the clavicles
      const j = jointAt(r, i), p = r.p[i]!;
      expect(Math.hypot(j[0] - p[0], j[1] - p[1], j[2] - p[2])).toBeLessThan(1e-6);
    }
    expect(Math.abs(r.p[11]![1] - PIVOT[11]![1])).toBeGreaterThan(0.005);
  });
  it('blends gaits with speed', () => {
    expect([0, 1.4, 3, 5.2, 8.5].map(gaitName)).toEqual(['idle', 'walk', 'jog', 'run', 'sprint']);
    expect(gaitAt(8.5).cycle).toBeGreaterThan(gaitAt(3).cycle);
    expect(gaitAt(5).duty).toBeLessThan(gaitAt(1.4).duty);
  });
  for (const v of [1.4, 3, 5.2, 8.5]) it(`keeps feet planted and near the body at ${v} m/s`, () => {
    const s = sim();
    s.run(3, 0, -v);
    expect(s.L.steps).toBeGreaterThan(4);
    expect(s.drift()).toBe(0);
    expect(Math.abs(s.L.root.z - s.i.pos.z)).toBeLessThan(0.95);
    for (const f of s.L.feet) expect(Math.abs(f.gz - s.L.root.z)).toBeLessThan(1.2);
    s.run(2);
    expect(s.L.moving).toBe(false);
    for (const f of s.L.feet) { expect(f.down).toBe(true); expect(Math.hypot(f.x - s.L.root.x, f.z - s.L.root.z)).toBeLessThan(0.25); }
    expect(Math.hypot(s.L.root.x - s.i.pos.x, s.L.root.z - s.i.pos.z)).toBeLessThan(0.6);
  });
  it('comes about without leaving the feet behind', () => {
    for (const v of [1.6, 5.2]) {
      const s = sim();
      s.i.intent = { x: 0, z: -1 }; s.run(2, 0, -v);
      s.i.intent = { x: 0, z: 1 };
      for (let n = 0; n < 90; n++) {
        s.run(DT / 2, 0, 1.6);
        expect(s.L.rig.p[0]![1]).toBeGreaterThan(0.8);
        for (const f of s.L.feet) expect(Math.hypot(f.gx - s.L.root.x, f.gz - s.L.root.z)).toBeLessThan(0.95);
      }
      expect(Math.abs(wrapAngle(s.L.yaw - Math.PI))).toBeLessThan(0.15);
      expect(s.drift()).toBe(0);
    }
  });
  it('gathers the feet while braking', () => {
    for (const lead of [2, 2.1, 2.2, 2.3]) {
      const s = sim();
      s.i.intent = { x: 0, z: -1 }; s.run(lead, 0, -5.2);
      s.i.intent = { x: 0, z: 0 }; s.run(0.25);
      for (let n = 0; n < 30; n++) {
        s.run(DT / 2);
        const [a, b] = s.L.feet;
        expect(Math.hypot(a.gx - b.gx, a.gz - b.gz)).toBeLessThan(0.6);
      }
    }
  });
  it('builds up to a run over several strides', () => {
    const s = sim();
    s.i.intent = { x: 0, z: -1 }; s.run(0.15, 0, -5.2);
    expect(s.L.speed).toBeLessThan(2.5);
    s.run(1.5, 0, -5.2);
    expect(s.L.speed).toBeGreaterThan(4.8);
  });
  it('leads an in-place turn with the inside foot', () => {
    const s = sim();
    s.run(0.5); s.i.view = 2; s.run(0.1);
    expect(s.L.feet[0].down).toBe(false); expect(s.L.feet[1].down).toBe(true);
  });
  it('turns toward travel, or strafes when asked', () => {
    const s = sim();
    s.run(1.5, -1.5, 0);
    expect(Math.abs(wrapAngle(s.L.yaw - Math.PI / 2))).toBeLessThan(0.1);
    const t = sim(); t.L.facing = 'strafe';
    t.run(1.5, 0, 1.2);
    expect(Math.abs(wrapAngle(t.L.yaw))).toBeLessThan(0.2);
  });
  it('steps round in place', () => {
    const s = sim();
    s.i.view = 2; s.run(3);
    expect(s.L.yaw).toBeGreaterThan(1.5); expect(s.L.steps).toBeGreaterThan(0);
  });
  it('climbs stairs', () => {
    const s = sim((_x, _y, z) => Math.max(0, Math.min(20, Math.floor(-z / 0.3))) * 0.17);
    s.run(4, 0, -1.1);
    expect(s.L.root.y).toBeGreaterThan(1.8);
    expect(Math.abs(s.L.root.y - s.i.pos.y)).toBeLessThan(0.4);
  });
  it('stays upright and smooth on stairs both ways', () => {
    const st = (_x: number, _y: number, z: number) => Math.max(0, Math.min(30, Math.floor(-z / 0.3))) * 0.17;
    for (const dir of [-1, 1]) {
      const s = sim(st);
      s.i.pos.z = dir < 0 ? 0 : -8; s.i.pos.y = st(0, 0, s.i.pos.z); s.i.view = dir < 0 ? 0 : Math.PI; s.L.reset(); s.L.update(0, s.i);
      s.run(1.5, 0, dir * 0.8);
      let jump = 0, prev = s.L.rig.p.map((p) => [...p]);
      for (let n = 0; n < 150; n++) {
        s.run(DT / 2, 0, dir * 0.8);
        expect(s.L.rig.p[0]![1]).toBeGreaterThan(0.86);
        for (const j of [12, 13, 16, 17]) { const p = s.L.rig.p[j]!, q = prev[j]!; jump = Math.max(jump, Math.hypot(p[0] - q[0]!, p[1] - q[1]!, p[2] - q[2]!)); }
        prev = s.L.rig.p.map((p) => [...p]);
      }
      expect(jump).toBeLessThan(0.07);
    }
  });
  it('swings running arms beside the chest', () => {
    const s = sim();
    s.run(2, 0, -5.2);
    let lo = 9, hi = -9;
    for (let n = 0; n < 60; n++) {
      s.run(DT / 2, 0, -5.2);
      const h = carryPt(s.L.rig, 10, [0.178, 0.75, 0.012]);
      expect(h[0]).toBeGreaterThan(0.15);
      lo = Math.min(lo, h[2]); hi = Math.max(hi, h[2]);
    }
    expect(hi - lo).toBeGreaterThan(0.4);
  });
  it('keeps trunk twist, tilt and sway in the range of real walkers', () => {
    const s = sim();
    s.run(3, 0, -1.6);
    const seen: number[][] = [[], [], [], [], []];
    for (let n = 0; n < 180; n++) {
      s.run(DT / 2, 0, -1.6);
      [0, 2].forEach((b, i) => {
        const a = carryPt(s.L.rig, b, [-0.1, 1, 0]), c = carryPt(s.L.rig, b, [0.1, 1, 0]);
        seen[i * 2]!.push(Math.atan2(c[2] - a[2], c[0] - a[0]) * 57.3); seen[i * 2 + 1]!.push(Math.atan2(c[1] - a[1], c[0] - a[0]) * 57.3);
      });
      seen[4]!.push(s.L.rig.p[4]![0]);
    }
    const [pt, pr, ct, cr, sway] = seen.map((v) => Math.max(...v) - Math.min(...v));
    expect(pt).toBeGreaterThan(4); expect(pt).toBeLessThan(14); expect(pr).toBeLessThan(11);
    expect(ct).toBeGreaterThan(4); expect(ct).toBeLessThan(12); expect(cr).toBeLessThan(7);
    expect(sway).toBeLessThan(0.05);
  });
  it('spreads a quarter turn over several frames', () => {
    const s = sim();
    s.run(2, 0, -1.6); s.run(0.15, -1.6, 0);
    expect(s.L.yaw).toBeLessThan(1.1);
    s.run(1, -1.6, 0);
    expect(s.L.yaw).toBeGreaterThan(1.45);
  });
  it('rotates with a turning carrier', () => {
    const s = sim();
    s.run(1, 0, -1.4);
    s.L.rotate(Math.PI / 2, 0, 0);
    expect(s.L.yaw).toBeCloseTo(Math.PI / 2, 1);
  });
  it('stops upright from a sprint', () => {
    const s = sim();
    s.i.intent = { x: 0, z: -1 }; s.run(3, 0, -8.5);
    s.i.intent = { x: 0, z: 0 }; s.run(1);
    expect(s.L.rig.p[0]![1]).toBeGreaterThan(0.9);
    for (const f of s.L.feet) expect(Math.abs(f.gz - s.L.root.z)).toBeLessThan(0.3);
  });
  it('lands after a jump', () => {
    const s = sim();
    s.i.grounded = false; s.i.vel.y = 4; s.run(0.3); s.i.vel.y = -4; s.run(0.3);
    s.i.grounded = true; s.i.vel.y = 0; s.run(1);
    expect(s.L.feet.every((f) => f.down)).toBe(true);
    expect(s.L.rig.p[0]![1]).toBeGreaterThan(0.85);
  });
});
