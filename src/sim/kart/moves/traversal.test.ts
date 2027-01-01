import { describe, expect, it } from 'vitest';
import { applyBoost, knockKart, startRecovery } from '../kart';
import { applyClass } from '../classes';
import { createSession, kartMoves, stepSession } from '../session';
import { flatWorld } from '../test-world';
import { tuning } from '../tuning';
import { neutralInput } from '../types';
import { glideDistance, makeRailSet, readTraversal, traversalMoves, type RailInput } from './traversal';
import { Driver, box, synthWorld } from './traversal/fixture';

const tv = tuning.traversal;
const drive = (w = synthWorld({}), x = 0, y = 0, z = 0, heading = 0, scale = 1) => new Driver(w, traversalMoves, { x, y, z, heading }, scale);

const cliff = (drop: number, launch = 0) =>
  synthWorld({ boxes: [box(-5, 100, drop), box(-20, -5, drop, { surface: 'glidePad', ramp: launch > 0, launch })] });

function glideRun(drop: number, pitch = 0, scale = 1, launch = 0) {
  const d = drive(cliff(drop, launch), 0, drop, 20, 0, scale);
  expect(d.until(() => d.k.mode === 'glide')).toBe(true);
  const z0 = d.k.pos.z;
  expect(d.until(() => d.k.mode === 'ground', 40, { pitch })).toBe(true);
  return z0 - d.k.pos.z;
}

describe('idle', () => {
  it('leaves ordinary driving and hop-drifting unchanged', () => {
    const script = [{ steer: 0 }, { drift: true }, { drift: true, steer: 1 }, { drift: true, steer: 0.5 }, {}, { drift: true, steer: -1 }, { steer: -0.4 }];
    const lens = [0.5, 0.2, 0.6, 0.6, 0.5, 0.8, 0.5];
    const a = new Driver(flatWorld(), traversalMoves);
    const b = new Driver(flatWorld(), []);
    script.forEach((i, n) => {
      a.run(lens[n], i);
      b.run(lens[n], i);
    });
    expect(b.count('driftStart')).toBe(2);
    expect(a.k).toEqual(b.k);
    expect(a.events).toEqual(b.events);
  });

  it('still drifts when the direction comes just after the hop lands', () => {
    const a = drive();
    const b = new Driver(synthWorld({}), []);
    for (const d of [a, b]) {
      d.until(() => !d.k.hopping && d.k.driftArmed, 1, { drift: true });
      d.run(0.06, { drift: true }).run(0.5, { drift: true, steer: 1 });
    }
    expect(a.k.driftDir).toBe(1);
    expect(a.k).toEqual(b.k);
  });

  it('is wired into the session', () => {
    expect(kartMoves).toContain(traversalMoves[0]);
    const s = createSession(cliff(10), [{ x: 0, y: 10, z: 0, heading: 0 }]);
    s.karts[0].speed = 28;
    for (let i = 0; i < 150; i++) stepSession(s, [{ ...neutralInput(), throttle: 1 }]);
    expect(s.karts[0].mode).toBe('glide');
  });
});

describe('glide', () => {
  it('sinks slowly with no throttle needed', () => {
    const d = drive(cliff(40), 0, 40, 0).run(1.5);
    expect(d.count('glideStart')).toBe(1);
    d.run(1);
    const z0 = d.k.pos.z;
    const y0 = d.k.pos.y;
    d.run(2);
    expect((y0 - d.k.pos.y) / 2).toBeCloseTo(tv.glide.sink, 1);
    expect((z0 - d.k.pos.z) / (y0 - d.k.pos.y)).toBeCloseTo(glideDistance(1, 0, tuning), 1);
    expect(readTraversal(d.k).glideDeploy).toBe(1);
  });

  it('dives faster and shorter, climbs slower and further', () => {
    const probe = (pitch: number) => {
      const d = drive(cliff(60), 0, 60, 0).run(2);
      d.run(1.8, { pitch });
      return { speed: d.k.speed, view: readTraversal(d.k) };
    };
    const n = probe(0);
    const f = probe(1);
    const b = probe(-1);
    expect(f.speed / n.speed).toBeCloseTo(1.05, 2);
    expect(b.speed / n.speed).toBeCloseTo(0.95, 2);
    expect(f.view.pitch).toBeLessThan(0);
    expect(b.view.pitch).toBeGreaterThan(0);
    const dn = glideRun(15);
    expect(glideRun(15, 1)).toBeLessThan(dn * 0.8);
    expect(glideRun(15, -1)).toBeGreaterThan(dn * 1.15);
  });

  it('banks left and levels out when released', () => {
    const d = drive(cliff(80), 0, 80, 0).run(2);
    d.run(1, { steer: 1, pitch: 1 });
    const v = readTraversal(d.k);
    expect(d.k.heading).toBeGreaterThan(0.25);
    expect(v.roll).toBeGreaterThan(0.3);
    expect(v.pitch).toBeLessThan(-0.1);
    d.run(2.5);
    const w = readTraversal(d.k);
    expect(Math.abs(w.roll)).toBeLessThan(0.02);
    expect(Math.abs(w.pitch)).toBeLessThan(0.03);
  });

  it('keeps distance across speed classes', () => {
    for (const launch of [0, 10]) {
      const ref = glideRun(25, 0, 1, launch);
      for (const s of [0.8, 0.9, 1.35, 1.5]) expect(Math.abs(glideRun(25, 0, s, launch) / ref - 1)).toBeLessThan(0.03);
      const refClimb = glideRun(10, -1, 1, launch);
      expect(Math.abs(glideRun(10, -1, 1.35, launch) / refClimb - 1)).toBeLessThan(0.04);
    }
  });

  it('lands cleanly, keeps a ramp trick and retracts', () => {
    const d = drive(cliff(10, 8), 0, 10, 0);
    d.until(() => d.k.mode === 'glide');
    d.run(0.05, { drift: true });
    expect(d.count('trick')).toBe(1);
    d.until(() => d.k.mode === 'ground');
    expect(d.count('glideEnd')).toBe(1);
    expect(d.count('land')).toBe(1);
    expect(d.last('boostStart')?.source).toBe('trick');
    d.run(2);
    expect(d.k.ext).toEqual({});
  });

  it('ends on a wall impact', () => {
    const w = synthWorld({ boxes: [box(-20, 50, 50, { surface: 'glidePad' })], walls: [{ x0: -50, z0: -60, x1: 50, z1: -60, rideable: false }] });
    const d = drive(w, 0, 50, 0);
    expect(d.until(() => d.count('glideEnd') > 0)).toBe(true);
    expect(d.last('glideEnd')!.level).toBe(1);
    expect(d.k.mode).toBe('air');
    expect(d.k.pos.z).toBeGreaterThan(-60);
  });

  it('stays on the same path in the expert class', () => {
    const ref = glideRun(20, 0, 1, 8);
    const d = drive(cliff(20, 8), 0, 20, 20, 0, 1.35);
    applyClass(d.k, 'expert');
    d.k.speed = 28 * d.k.speedScale;
    d.until(() => d.k.mode === 'glide');
    const z0 = d.k.pos.z;
    d.until(() => d.k.mode === 'ground', 40);
    expect(Math.abs((z0 - d.k.pos.z) / ref - 1)).toBeLessThan(0.03);
  });

  it('shifts sideways on a mid-air trick without a reward', () => {
    const d = drive(cliff(5), 0, 5, 0).run(1.5);
    d.tick({ drift: true, steer: -1 });
    expect(d.count('trick')).toBe(1);
    d.run(0.1).tick({ drift: true });
    d.until(() => d.k.mode === 'ground');
    expect(d.k.pos.x).toBeCloseTo(tv.glide.shift, 0);
    expect(d.count('boostStart')).toBe(0);
  });

  it('may cross a void deeper than the fall limit', () => {
    const w = synthWorld({ floor: null, boxes: [box(-20, 50, 0, { surface: 'glidePad' }), box(-3000, -200, -60)] });
    const d = drive(w);
    d.until(() => d.k.mode === 'ground' && d.k.pos.z < -100, 30);
    expect(d.k.mode).toBe('ground');
    expect(d.count('recoverStart')).toBe(0);
  });
});

describe('charge jump', () => {
  it('charges, slows slightly and jumps high with a side hop', () => {
    const d = drive().run(1.3, { drift: true });
    expect(readTraversal(d.k).level).toBe(1);
    expect(d.k.speed).toBeLessThan(28 * 0.95);
    d.run(0.1, { drift: true, steer: 1 });
    expect(d.k.driftDir).toBe(0);
    const x0 = d.k.pos.x;
    d.tick({ steer: 1 });
    expect(d.k.mode).toBe('air');
    expect(d.last('hop')!.level).toBe(1);
    let top = 0;
    d.until(() => {
      top = Math.max(top, d.k.pos.y);
      return d.k.mode === 'ground';
    });
    expect(top).toBeGreaterThan(1.5);
    expect(x0 - d.k.pos.x).toBeGreaterThan(3);
    expect(d.k.boostTime).toBeGreaterThan(0);
  });

  it('does nothing on an early release', () => {
    const d = drive().run(0.7, { drift: true }).run(0.1);
    expect(d.k.mode).toBe('ground');
    expect(d.k.ext).toEqual({});
  });

  it('charges at full speed under a boost', () => {
    const d = drive();
    applyBoost(d.k, 3, 'trick', d.events);
    d.run(1.2, { drift: true });
    expect(readTraversal(d.k).level).toBe(1);
    expect(d.k.speed).toBeCloseTo(28 * d.k.boostMult, 1);
  });

  it('enters a rail and a wall', () => {
    const rails: RailInput[] = [{ id: 1, points: [{ x: -3.5, y: 1.5, z: 0 }, { x: -3.5, y: 1.5, z: -300 }] }];
    const d = drive(synthWorld({ rails })).run(1.3, { drift: true });
    d.tick({ steer: 1 });
    expect(d.until(() => d.k.mode === 'rail', 2)).toBe(true);

    const e = drive(synthWorld({ walls: [{ x0: 4, z0: 10, x1: 4, z1: -400 }] })).run(1.3, { drift: true });
    e.tick({ steer: -1 });
    expect(e.until(() => e.k.mode === 'wall', 2)).toBe(true);
    expect(readTraversal(e.k).wallSide).toBe(-1);
  });
});

const rail = (id: number, x: number, y = 3, len = 400): RailInput => ({ id, points: [{ x, y, z: 0 }, { x, y, z: -len }] });

describe('rails', () => {
  it('answers queries on a polyline set', () => {
    const set = makeRailSet([
      { id: 7, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -10 }, { x: 0, y: 10, z: -10 }] },
      { id: 9, closed: true, points: [{ x: 100, y: 0, z: 0 }, { x: 110, y: 0, z: 0 }, { x: 110, y: 0, z: 10 }] },
    ]);
    const h = set.nearestRail(0.5, 0, -4, 1)!;
    expect(h.id).toBe(7);
    expect(h.s).toBeCloseTo(4);
    expect(h.dir.z).toBeCloseTo(-1);
    expect(set.nearestRail(5, 0, -4, 1)).toBeNull();
    expect(set.nearestRail(0.5, 0, -4, 5000)!.id).toBe(7);
    expect(set.railAt(7, 15)!.pos.y).toBeCloseTo(5);
    expect(set.railAt(7, 99)!.pos.y).toBeCloseTo(10);
    expect(set.railAt(8, 0)).toBeNull();
    expect(set.railAt(9, set.length(9) + 2)!.pos.x).toBeCloseTo(102);
  });

  it('snaps, charges and exits with a boost, both ways', () => {
    for (const back of [false, true]) {
      const d = drive(synthWorld({ rails: [rail(1, 0, 3, 150)] }), 0.5, 4, back ? -150 : 0, back ? Math.PI : 0).air();
      expect(d.until(() => d.k.mode === 'rail', 1)).toBe(true);
      d.run(2.5);
      expect(Math.abs(d.k.pos.x)).toBeLessThan(0.05);
      expect(back ? d.k.vel.z : -d.k.vel.z).toBeGreaterThan(25);
      expect(readTraversal(d.k).level).toBe(2);
      d.until(() => d.k.mode === 'ground');
      expect(d.last('railEnd')!.level).toBe(0);
      expect(d.last('boostStart')!.source).toBe('rail');
      expect(d.last('boostStart')!.level).toBe(3);
      d.until(() => d.k.mode === 'ground', 3);
      expect(d.k.mode).toBe('ground');
    }
  });

  it('eases off speed held from a boost that ended on the rail', () => {
    const d = drive(synthWorld({ rails: [rail(1, 0, 3, 70)] }), 0, 4, 0, 0, 1.35).air();
    expect(d.until(() => d.k.mode === 'rail', 1)).toBe(true);
    applyBoost(d.k, 0.8, 'pad', [], 0, tuning, 1.7);
    expect(d.until(() => d.k.mode === 'ground', 5)).toBe(true);
    const v = d.k.speed;
    expect(v).toBeGreaterThan(tuning.speed.topSpeed * 1.35 * 1.25);
    d.run(0.3);
    expect(v - d.k.speed).toBeLessThan(tv.landDecel * 1.35 * 0.3 + 0.2);
  });

  it('does not reward mashing hops over riding to the end', () => {
    for (const cls of ['standard', 'expert'] as const) for (const fed of [false, true]) {
      const time = (style: 'clean' | 'once' | 'mash') => {
        const d = drive(synthWorld({ rails: [rail(1, 0, 0.2, 110)] }), 0, 0, 5);
        applyClass(d.k, cls);
        d.k.speed = tuning.speed.topSpeed * d.k.speedScale;
        if (fed) applyBoost(d.k, 0.6, 'pad', [], 0, tuning, 1.7);
        let hopped = false;
        for (let i = 0; i < 120 * 15; i++) {
          const left = 110 + d.k.pos.z;
          let tap = d.k.mode === 'rail' && left < d.k.speed * 0.25;
          if (d.k.mode === 'rail' && style === 'mash' && i % 12 === 0) tap = true;
          if (d.k.mode === 'rail' && style === 'once' && !hopped && left < 60) tap = hopped = true;
          d.tick({ drift: tap });
          if (d.k.pos.z < -220) return i / 120;
        }
        return Infinity;
      };
      const clean = time('clean'), tag = `${cls} ${fed}`;
      expect(time('mash'), tag).toBeGreaterThan(clean + 0.02);
      expect(Math.abs(time('once') - clean), tag).toBeLessThan(0.12);
    }
  });

  it('follows a curved, climbing rail', () => {
    const pts = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 59) * Math.PI;
      return { x: -60 + 60 * Math.cos(a), y: 3 + i * 0.2, z: -60 * Math.sin(a) };
    });
    const d = drive(synthWorld({ rails: [{ id: 1, points: pts }] }), 0, 3.5, -1).air();
    d.run(3.3);
    expect(d.k.mode).toBe('rail');
    expect(d.k.heading).toBeGreaterThan(1.2);
    expect(Math.hypot(d.k.pos.x + 60, d.k.pos.z)).toBeCloseTo(60, 0);
    expect(readTraversal(d.k).pitch).toBeGreaterThan(0);
    expect(readTraversal(d.k).roll).toBeGreaterThan(0);
  });

  it('accepts a ground-level start only near the entry and rejects crossing approaches', () => {
    expect(drive(synthWorld({ rails: [rail(1, 0, 0.1)] }), 0, 0, 10).run(1).k.mode).toBe('rail');
    expect(drive(synthWorld({ rails: [rail(1, 0, 0.1)] }), 0, 0, -50).run(0.5).k.mode).toBe('ground');
    expect(drive(synthWorld({ rails: [rail(1, 0)] }), 3, 3.5, -50, Math.PI / 2).air().run(1).count('railStart')).toBe(0);
  });

  it('hops along, across and off rails', () => {
    const d = drive(synthWorld({ rails: [rail(1, 0), rail(2, -5, 3.5)] }), 0, 3.5, -5).air().run(1.2);
    d.tick({ drift: true });
    expect(d.k.mode).toBe('air');
    d.run(0.25);
    expect(d.k.pos.y).toBeGreaterThan(3.5);
    expect(d.until(() => d.k.mode === 'rail', 1)).toBe(true);
    expect(d.last('boostStart')!.source).toBe('rail');
    d.run(0.3).tick({ drift: true, steer: 1 });
    expect(d.until(() => d.k.mode === 'rail', 1)).toBe(true);
    d.run(0.3);
    expect(d.k.pos.x).toBeCloseTo(-5, 1);
    d.tick({ drift: true, steer: 1 });
    d.until(() => d.k.mode === 'ground', 3);
    expect(d.k.mode).toBe('ground');
    expect(d.k.pos.x).toBeLessThan(-8);
  });

  it('keeps riders on one rail apart without repeated bumps', () => {
    const spawns = [0, -4].map((z) => ({ x: 0, y: 0, z, heading: 0 }));
    const s = createSession(synthWorld({ rails: [rail(1, 0, 0.2, 600)] }), spawns);
    for (const k of s.karts) k.speed = 28;
    let bumps = 0;
    for (let i = 0; i < 600; i++) {
      if (i === 60) applyBoost(s.karts[0], 4, 'item', []);
      stepSession(s, spawns.map(() => ({ ...neutralInput(), throttle: 1 })));
      bumps += s.events.filter((e) => e.type === 'bump' && i > 30).length;
    }
    expect(s.karts.map((k) => k.mode)).toEqual(['rail', 'rail']);
    expect(bumps).toBe(0);
    expect(s.karts[0].pos.z - s.karts[1].pos.z).toBeGreaterThan(tv.rail.spacing - 0.1);
  });

  it('spaces out karts that join a rail together without a jump', () => {
    const spawns = [0, 1, 2, 3].map((i) => ({ x: 0, y: 0, z: -20 + i * 5, heading: 0 }));
    for (const len of [600, 30]) {
      const s = createSession(synthWorld({ rails: [rail(1, 0, 0.2, len)] }), spawns);
      for (const k of s.karts) k.speed = 28;
      stepSession(s, spawns.map(() => ({ ...neutralInput(), throttle: 1 })));
      // Bunch them up as if they had joined side by side.
      s.karts.forEach((k, j) => { k.ext.tvRailS = 8 - j * 0.4; k.pos.z = -k.ext.tvRailS; });
      let jump = 0, loss = 0, bumps = 0, most = 0;
      for (let i = 0; i < 360; i++) {
        const was = s.karts.map((k) => ({ x: k.pos.x, z: k.pos.z, v: k.speed, on: k.mode === 'rail' }));
        if (i === 40) applyBoost(s.karts[3], 2, 'item', []);
        // One rider hops along the rail while the queue forms.
        stepSession(s, spawns.map((_, j) => ({ ...neutralInput(), throttle: 1, drift: j === 1 && i === 60 })));
        most = Math.max(most, s.karts.filter((k) => k.mode === 'rail').length);
        if (len > 100) bumps += s.events.filter((e) => e.type === 'bump').length;
        s.karts.forEach((k, j) => {
          const w = was[j];
          jump = Math.max(jump, Math.hypot(k.pos.x - w.x, k.pos.z - w.z) - w.v / 120);
          if (w.on && k.mode === 'rail') loss = Math.max(loss, w.v - k.speed);
        });
      }
      expect(most).toBe(4);
      expect(bumps).toBe(0);
      expect(jump).toBeLessThan(0.25);
      expect(loss).toBeLessThan(1);
      if (len > 100) {
        const z = s.karts.map((k) => k.pos.z).sort((a, b) => a - b);
        for (let j = 1; j < 4; j++) expect(z[j] - z[j - 1]).toBeGreaterThan(tv.rail.spacing - 0.15);
      }
    }
  });

  it('does not recover a kart leaving a rail far below its start', () => {
    const rails = [{ id: 1, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: -30, z: -200 }] }];
    const d = drive(synthWorld({ floor: null, rails, boxes: [box(-900, -215, -34)] }), 0, 0.5, -5).air();
    expect(d.until(() => d.k.mode === 'ground', 15)).toBe(true);
    expect(d.count('recoverStart')).toBe(0);
  });
});

describe('wall ride', () => {
  const wallAt = (x: number, o = {}) => ({ x0: x, z0: 20, x1: x, z1: -400, ...o });
  const approachWall = (o = {}, angle = 0.35) => drive(synthWorld({ walls: [wallAt(-4, o)] }), 0, 2, 0, angle).air(4);

  it('pays more for a full ride and keeps tier 3 in reach in every class', () => {
    for (const cls of ['relaxed', 'standard', 'expert'] as const) for (const fed of [false, true]) {
      const run = (after: number) => {
        const d = drive(synthWorld({ walls: [wallAt(-4)] }), -2, 3, 0, 0.3).air(4);
        applyClass(d.k, cls);
        d.k.speed = tuning.speed.topSpeed * d.k.speedScale;
        if (fed) applyBoost(d.k, 0.3, 'pad', [], 0, tuning, 1.7);
        expect(d.until(() => d.k.mode === 'wall', 1)).toBe(true);
        let i = 0;
        while (d.k.mode === 'wall' && i < after * 120) { d.tick(); i++; }
        const tier = readTraversal(d.k).level;
        d.tick({ drift: true });
        for (i++; d.k.pos.z > -200 && i < 2000; i++) d.tick();
        return { time: i / 120, tier };
      };
      const full = run(1.8), early = run(0.3);
      expect(full.tier, cls).toBe(3);
      expect(early.time - full.time, `${cls} ${fed}`).toBeGreaterThan(0.15);
    }
  });

  it('eases onto the wall', () => {
    const d = drive(synthWorld({ walls: [wallAt(-4)] }), -2, 2, 0, 0.12).air(4);
    let worst = 0;
    for (let i = 0; i < 600 && (d.k.mode !== 'wall' || d.k.pos.x > -2.97); i++) {
      const x = d.k.pos.x;
      d.tick();
      worst = Math.max(worst, x - d.k.pos.x);
      if (d.k.mode === 'wall' && d.k.ext.tvOffX === undefined) break;
    }
    expect(d.k.mode).toBe('wall');
    expect(worst).toBeLessThan(0.12);
    expect(d.k.pos.x).toBeCloseTo(-4 + tuning.wall.radius + tv.wall.gap, 1);
  });

  it('attaches without a collision, rides an arc and times out', () => {
    const d = approachWall();
    expect(d.until(() => d.k.mode === 'wall', 1)).toBe(true);
    expect(d.count('wall')).toBe(0);
    expect(d.k.speed).toBeGreaterThan(27);
    const y0 = d.k.pos.y;
    d.run(0.6);
    const v = readTraversal(d.k);
    expect(v.wallSide).toBe(1);
    expect(v.roll).toBeLessThan(-0.8);
    expect(d.k.pos.y).toBeGreaterThan(y0 + 0.3);
    expect(Math.abs(d.k.heading)).toBeLessThan(0.02);
    d.until(() => d.k.mode !== 'wall', 5);
    expect(d.last('wallRideEnd')!.value).toBeCloseTo(tv.wall.duration, 1);
    d.until(() => d.k.mode === 'ground', 3);
    expect(d.count('wallRideStart')).toBe(1);
  });

  it('rejects steep and unrideable walls and plain falls', () => {
    const fall = drive(synthWorld({ walls: [wallAt(-4)] }), 0, 2, 0, 0.35).air(4, false).run(1);
    expect(fall.count('wallRideStart')).toBe(0);
    expect(approachWall({}, 1.4).run(1).count('wallRideStart')).toBe(0);
    expect(approachWall({ rideable: false }).run(1).count('wallRideStart')).toBe(0);
  });

  it('steers up and down', () => {
    const y = (steer: number) => {
      const d = approachWall();
      d.until(() => d.k.mode === 'wall', 1);
      return d.run(1, { steer }).k.pos.y;
    };
    expect(y(1)).toBeGreaterThan(y(0) + 0.4);
    expect(y(-1)).toBeLessThan(y(0) - 0.4);
  });

  it('jumps off with a boost and can chain to a facing wall', () => {
    const d = drive(synthWorld({ walls: [wallAt(-4), wallAt(4)] }), 0, 2, 0, 0.35).air(4);
    d.until(() => d.k.mode === 'wall', 1);
    d.run(0.6).tick({ drift: true, steer: -1 });
    expect(d.k.mode).toBe('air');
    expect(d.until(() => d.k.mode === 'wall', 1.5)).toBe(true);
    expect(d.last('boostStart')!.source).toBe('wall');
    expect(readTraversal(d.k).wallSide).toBe(-1);
  });

  it('follows a curved wall and leaves at its end', () => {
    const R = 80;
    const d = drive(
      synthWorld({
        onWalls: (x, z, r) => {
          const dx = x + R - 4, dz = z, l = Math.hypot(dx, dz);
          if (z < -50 || R - l >= r) return null;
          return { nx: -dx / l, nz: -dz / l, depth: r - (R - l), rideable: true };
        },
      }),
      0, 2, 0, -0.35,
    ).air(4);
    expect(d.until(() => d.k.mode === 'wall', 1)).toBe(true);
    d.run(1);
    expect(d.k.mode).toBe('wall');
    expect(d.k.heading).toBeGreaterThan(0.25);
    d.until(() => d.k.mode !== 'wall', 2);
    expect(d.last('wallRideEnd')!.level).toBe(2);
    d.run(2);
    expect(d.count('boostStart')).toBe(0);
  });

  it('holds through kinks and leaves at a free end alike at every speed', () => {
    const ride = (scale: number, kink: number | null) => {
      const walls = [wallAt(-4, { z1: -15 })];
      const a = ((kink ?? 0) * Math.PI) / 180;
      if (kink !== null) walls.push({ x0: -4, z0: -15, x1: -4 - Math.sin(a) * 400, z1: -15 - Math.cos(a) * 400 });
      const d = drive(synthWorld({ walls }), -2, 6, 0, 0.3, scale).air(4);
      expect(d.until(() => d.k.mode === 'wall', 1)).toBe(true);
      d.until(() => d.k.mode !== 'wall', 4);
      return d;
    };
    for (const scale of [0.8, 1, 1.35, 1.7, 2.3]) {
      for (const kink of [-20, 10, 17, 20]) expect(ride(scale, kink).last('wallRideEnd')!.level, `${kink} at ${scale}`).toBe(0);
      for (const kink of [null, 60, 90]) {
        const d = ride(scale, kink);
        expect(d.last('wallRideEnd')!.level).toBe(2);
        expect(Math.abs(d.k.heading)).toBeLessThan(0.05);
        expect(d.k.pos.z).toBeGreaterThan(-16);
      }
    }
  });

  it('leaves at a free end instead of wrapping round it', () => {
    const d = approachWall({ z1: -35 });
    expect(d.until(() => d.k.mode === 'wall', 1)).toBe(true);
    d.until(() => d.k.mode !== 'wall', 3);
    expect(d.last('wallRideEnd')!.level).toBe(2);
    d.run(1);
    expect(Math.abs(d.k.heading)).toBeLessThan(0.05);
    expect(d.count('wallRideStart')).toBe(1);
  });
});

describe('interrupts', () => {
  it('recovers from knocks and respawns mid-ride', () => {
    const w = synthWorld({ rails: [rail(1, 0, 3)] });
    const d = drive(w, 0, 3.5, -5).air().run(1);
    knockKart(d.k, 1, d.events);
    expect(readTraversal(d.k).charge).toBe(0);
    d.run(4);
    expect(d.k.mode).toBe('ground');
    const e = drive(cliff(30), 0, 30, 0).run(2);
    startRecovery(e.k, e.world, e.events);
    e.run(3);
    expect(e.k.ext).toEqual({});
    expect(e.count('glideEnd')).toBe(0);
  });

  it('emits an end event when knocked off a ride', () => {
    const g = drive(cliff(30), 0, 30, 0).run(2);
    knockKart(g.k, 1, g.events);
    expect(g.last('glideEnd')!.level).toBe(4);
    const r = drive(synthWorld({ rails: [rail(1, 0)] }), 0, 3.5, -5).air().run(1);
    knockKart(r.k, 1, r.events);
    expect(r.last('railEnd')!.level).toBe(4);
    expect(r.last('railEnd')!.value).toBeCloseTo(1, 1);
    const w = drive(synthWorld({ walls: [{ x0: -4, z0: 20, x1: -4, z1: -400 }] }), 0, 2, 0, 0.35).air(4).run(1);
    expect(w.k.mode).toBe('wall');
    knockKart(w.k, 1, w.events);
    expect(w.last('wallRideEnd')!.level).toBe(4);
  });

  it('measures the void fall budget from where a ride was lost', () => {
    const w = synthWorld({ floor: null, boxes: [box(-20, 50, 0, { surface: 'glidePad' })] });
    const d = drive(w);
    d.until(() => d.k.pos.y < -30);
    expect(d.k.mode).toBe('glide');
    const y0 = d.k.pos.y;
    knockKart(d.k, 5, d.events);
    d.run(0.5);
    expect(d.k.mode).toBe('knocked');
    expect(d.until(() => d.k.mode === 'recover', 5)).toBe(true);
    expect(d.last('recoverStart')!.pos.y).toBeCloseTo(y0 - tuning.recovery.fallBelowSafe, 0);
    expect(d.k.fallFromY).toBeUndefined();
  });
});
