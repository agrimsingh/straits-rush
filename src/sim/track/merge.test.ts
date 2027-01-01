import { describe, expect, it } from 'vitest';
import { createRace } from '../registry';
import type { StepHooks } from '../sim';
import { corePose } from './adapter';
import { compileData } from './compile';
import { provingSpec } from './fixtures/proving';
import { compileTrack, defineTrack, makeSurfaceHit, Track, trackOf, type Contact, type TrackSpec, type Vec3, type Wall } from './index';
import { clamp, headingOf, wrapAngle } from './math';
import { findSeamLeaks } from './seams';
import zones from './zones.hook';

const fork = (id: string, dx: number, len: number, more: Partial<NonNullable<TrackSpec['branches']>[number]> = {}): TrackSpec => ({
  id, name: id, inCity: false, defaults: { width: 18, walls: true, shoulder: 0 },
  main: [[0, 0], [0, -500], [-300, -500], [-300, 100], [0, 100]],
  branches: [{ id: 'b', kind: 'skill', from: 120, to: 120 + len, points: [[dx, -120 - len / 2]], defaults: { width: 8 }, ...more }],
});
const forks = [fork('shallow', 22, 300), fork('medium', 32, 240), fork('steep', 50, 160)];

const buf = (): Contact[] => Array.from({ length: 6 }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Pairs of walls that end together where a branch merges. */
function tails(t: Track): [Wall, Wall][] {
  const W = t.data.walls, end = (w: Wall) => w.points[w.points.length - 1], out: [Wall, Wall][] = [];
  W.forEach((a, i) => { for (const b of W.slice(i + 1)) if (a.side === -b.side && a.path !== b.path && dist(end(a), end(b)) < 0.5) out.push([a, b]); });
  return out;
}

/** A point `back` metres before the end of a wall, with the normal toward its road. */
function before(w: Wall, back: number) {
  for (let i = w.points.length - 1; i > 0; i--) {
    const a = w.points[i - 1], b = w.points[i], l = dist(a, b);
    if (l < 0.05) continue;
    if (back > l && i > 1) { back -= l; continue; }
    const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l, sg = w.side < 0 ? 1 : -1;
    return { x: b.x - tx * back, y: b.y, z: b.z - tz * back, nx: tz * sg, nz: -tx * sg };
  }
  throw new Error('empty wall');
}

describe('merge wedge tails', () => {
  for (const spec of [provingSpec, ...forks]) {
    it(`pushes each side of the wedge back onto its own road on ${spec.id}`, () => {
      const t = compileTrack(spec, { geometryOnly: true }), c = buf(), found = tails(t);
      expect(found.length).toBeGreaterThan(0);
      for (const pair of found) for (const w of pair) for (let back = 0.5; back <= 30; back += 0.5) {
        const p = before(w, back);
        for (const o of [0.1, 0.4, 0.8]) {
          const n = t.walls(p.x + p.nx * o, p.y, p.z + p.nz * o, 1, c);
          expect(n).toBeGreaterThan(0);
          for (let k = 0; k < n; k++) {
            expect(c[k].depth).toBeLessThan(1.05);
            expect(c[k].nx * p.nx + c[k].nz * p.nz).toBeGreaterThan(0);
          }
        }
      }
    });
  }

  it('leaves no gap inside the wedge and keeps the full catch behind lone walls', () => {
    const t = compileTrack(forks[0], { geometryOnly: true }), c = buf();
    const [a, b] = tails(t)[0];
    for (let back = 2; back <= 20; back += 1) {
      const p = before(a, back), q = before(b, back);
      for (const f of [0.2, 0.5, 0.8]) {
        const x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f;
        expect(t.walls(x, p.y, z, 1, c)).toBeGreaterThan(0);
        if (f !== 0.5 && dist(p, q) > 0.5) expect(c[0].nx * p.nx + c[0].nz * p.nz > 0).toBe(f < 0.5);
      }
    }
    const lone = t.pointAt(0, 60, -11);
    expect(t.walls(lone.x, lone.y, lone.z, 1, c)).toBe(1);
    expect(c[0].depth).toBeCloseTo(3, 1);
    for (const spec of forks) expect(findSeamLeaks(compileTrack(spec, { geometryOnly: true }), 0.95, 50)).toEqual([]);
  });

  it('lets karts slide along either side of a tail without being thrown across', () => {
    const def = defineTrack(forks[1]), t = trackOf(def)!;
    for (const w of tails(t)[0]) {
      const p = before(w, 20), l = t.locateOn(w.path, p.x, p.y, p.z), aim = l.offset + w.side * 1.5;
      let s = l.s;
      // Lean into the wall all the way past the tip.
      const hook: StepHooks = { id: 'lean', slot: 'ai', order: 10, input(sim) {
        const k = sim.karts[0];
        s = t.locateOn(w.path, k.pos.x, k.pos.y, k.pos.z, s).s;
        const q = t.pointAt(w.path, s + 8, aim);
        sim.setInput(0, { throttle: 1, brake: 0, steer: clamp(wrapAngle(headingOf(q.x - k.pos.x, q.z - k.pos.z) - k.heading) * 3, -1, 1) });
      } };
      const sim = createRace({ track: def, hooks: [hook, zones], config: { kartCount: 1, items: false, skipCountdown: true, options: { stuckWatchdog: 0 }, racers: [{ kind: 'ai' }] } });
      const k = sim.karts[0];
      sim.teleport(0, corePose(t.poseAt(w.path, l.s, l.offset - w.side * 1.6)));
      k.speed = 30;
      sim.step(1);
      let worst = 0;
      for (let i = 0; i < 150; i++) {
        const x = k.pos.x, z = k.pos.z, v = Math.abs(k.speed);
        sim.step(1);
        worst = Math.max(worst, Math.hypot(k.pos.x - x, k.pos.z - z) - v / 120);
      }
      expect(worst).toBeLessThan(0.5);
      const tip = w.points[w.points.length - 1];
      expect(t.deltaS(t.toMain(w.path, t.locateOn(w.path, tip.x, tip.y, tip.z).s), k.s)).toBeGreaterThan(0);
    }
  });

  it('ignores weld stubs at the tip', () => {
    const data = compileData(forks[1], { geometryOnly: true });
    const [a] = tails(new Track(data))[0];
    const P = a.points, tip = P[P.length - 1], prev = P[P.length - 2], l = dist(tip, prev);
    const tx = (tip.x - prev.x) / l, tz = (tip.z - prev.z) / l;
    P.push({ ...tip, x: tip.x - tx * 0.12, z: tip.z - tz * 0.12 }, { ...tip, x: tip.x - tx * 0.12 + tz * 0.001, z: tip.z - tz * 0.12 - tx * 0.001 });
    const t = new Track(data), c = buf();
    for (const [u, o] of [[2.2, 0], [2, 0.5], [2, -0.5], [1.5, 1], [1.5, -1], [0.5, 1.2], [0.5, -1.2]]) {
      const n = t.walls(tip.x + tx * u + tz * o, tip.y, tip.z + tz * u - tx * o, 1, c);
      for (let k = 0; k < n; k++) expect(c[k].depth, `${u} ${o}`).toBeLessThan(1);
    }
  });

  it('does not pull karts off an open ledge behind a wall', () => {
    const t = compileTrack(fork('ledge', 0, 200, { points: [[14.5, -180], [14.5, -260]], defaults: { width: 8, edge: 'drop', walls: false } }), { geometryOnly: true });
    const c = buf(), g = makeSurfaceHit();
    let seen = 0;
    for (let s = 0; s < t.data.paths[1].length; s += 1) {
      const m = t.sampleAt(1, s), q = t.pointAt(1, s, m.halfWidth - 0.3);
      if (!t.ground(q.x, q.y, q.z, 1, g) || t.info.path !== 1) continue;
      const l = t.locateOn(0, q.x, q.y, q.z);
      if (l.outside < 0.3 || l.outside > 2.4) continue;
      seen++;
      expect(t.walls(q.x, q.y, q.z, 1, c)).toBe(0);
      // The main road keeps its wall.
      const r = t.pointAt(0, l.s, l.offset + l.outside + 0.5);
      expect(t.walls(r.x, r.y, r.z, 1, c)).toBe(1);
    }
    expect(seen).toBeGreaterThan(5);
  });
});

describe('stuck watchdog at junctions', () => {
  it('still fires while the route flips and shifts s', () => {
    const def = defineTrack(forks[2]), t = trackOf(def)!;
    const at = t.pointAt(0, 120 + 160 - 10, -4);
    let stuck = -1, flips = 0;
    const gas: StepHooks = { id: 'gas', slot: 'ai', order: 10, input(sim) { sim.setInput(0, { throttle: 1, brake: 0, steer: 0 }); } };
    const hold: StepHooks = { id: 'hold', slot: 'track', order: 20, postStep(sim) {
      if (stuck >= 0) return;
      const k = sim.karts[0], hs = sim.services.handling?.state?.(k.id);
      k.pos.x = at.x; k.pos.z = at.z;
      if (hs?.pos) { hs.pos.x = at.x; hs.pos.z = at.z; }
      const flip = Math.floor(sim.tick / 6) % 2;
      k.route = t.data.paths[flip].id; k.s = 270 + flip * 9; flips++;
    } };
    const sim = createRace({ track: def, hooks: [gas, hold, zones], config: { kartCount: 1, items: false, skipCountdown: true, racers: [{ kind: 'ai' }] } });
    sim.teleport(0, corePose(t.poseAt(0, 270, -4)));
    sim.on((e) => { if (e.type === 'stuck' && stuck < 0) stuck = sim.time; });
    sim.stepSeconds(6);
    expect(flips).toBeGreaterThan(100);
    expect(stuck).toBeGreaterThan(3);
    expect(stuck).toBeLessThan(4.5);
  });
});
