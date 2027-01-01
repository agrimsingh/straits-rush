import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { KartController } from '../../../src/sim/sim';
import type { DriftLevel } from '../../../src/sim/types';
import { fitGravity } from './air';
import { createBench, world } from './bench';
import { Canvas, useBuiltinFont } from './canvas';
import command, { TARGETS } from './command';
import type { Results } from './model';
import { sheet } from './plot';
import { report } from './report';
import { runSuite } from './suite';
import { Targets, loadTargets, mergeTargets, normalizeTargets } from './targets';

const T = new Targets(loadTargets(TARGETS).file);
const value = (r: { metrics: Results['metrics'] }, id: string) => r.metrics.find((m) => m.id === id)?.value as number;

/** A deliberately simple kart with known constants: 20 m/s, 10 m/s², 20 m/s² braking, 30°/s, gravity 20. */
function toy(o: { drift?: boolean } = {}): KartController {
  return {
    applyBoost: (k, b) => { k.boost = { time: b.duration, duration: b.duration, power: 1, source: b.source }; },
    applyHit: () => false, respawn() {}, teleport() {},
    step(k, i, dt, sim) {
      const g = sim.track.groundAt(k.pos, 2);
      const cap = 20 * (k.boost.time > 0 ? 1.2 : 1) * (g && g.offroad > 0 ? 0.5 : 1) * (1 + 0.005 * Math.min(k.coins, 8));
      k.boost.time = Math.max(0, k.boost.time - dt);
      if (!k.mods.canDrive) return;
      if (k.boost.time > 0) k.speed = cap;
      else if (i.brake) k.speed = Math.max(0, k.speed - 20 * dt);
      else if (k.speed > cap) k.speed = Math.max(cap, k.speed - 10 * dt);
      else if (i.throttle) k.speed = Math.min(cap, k.speed + 10 * dt);
      else k.speed = Math.max(0, k.speed - 5 * dt);
      const d = k.drift;
      if (o.drift) {
        if (i.drift && !d.active && i.steer && k.speed > 10) { d.active = true; d.dir = i.steer > 0 ? 1 : -1; d.charge = 0; d.level = 0; }
        else if (d.active && (!i.drift || k.speed < 8)) {
          if (d.level) this.applyBoost(k, { duration: d.level * 0.5, source: 'drift' }, sim);
          d.active = false; d.level = 0; d.dir = 0;
        }
        if (d.active) { d.charge += dt; d.level = Math.min(2, Math.floor(d.charge + 1e-9)) as DriftLevel; }
      }
      k.heading += ((d.active ? d.dir * (40 + 20 * i.steer * d.dir) : k.speed > 0.5 ? i.steer * 30 : 0) / (180 / Math.PI)) * dt;
      k.vel.x = -Math.sin(k.heading) * k.speed; k.vel.z = -Math.cos(k.heading) * k.speed;
      k.pos.x += k.vel.x * dt; k.pos.z += k.vel.z * dt;
      const h = sim.track.groundAt(k.pos, 2);
      k.vel.y -= 20 * dt; k.pos.y += k.vel.y * dt;
      k.airborne = !h || k.pos.y > h.y;
      k.mode = k.airborne ? 'air' : 'ground';
      if (!k.airborne) { k.pos.y = h!.y; k.vel.y = 0; }
    },
  };
}
const run = (ids: string[], drift = false) => runSuite({ speedClass: 'standard', controller: () => toy({ drift }), raceHooks: [] }, T, ids);

describe('targets', () => {
  const file = loadTargets(TARGETS).file;
  it('scales with class', () => {
    const t = new Targets(mergeTargets(file, { classes: { slow: { speed: 0.9 } }, params: {} }), 'slow');
    expect(t.val('speed.top', 0)).toBeCloseTo(T.val('speed.top', 0) * 0.9);
    expect(t.val('accel.t50', 0)).toBe(T.val('accel.t50', 1));
    expect(t.val('drift.innerRadius', 0)).toBeCloseTo(T.val('drift.innerRadius', 0) * 0.9);
  });
  it('merges partial and research-style overrides', () => {
    const a = new Targets(mergeTargets(file, normalizeTargets({ 'speed.top': { value: 30, tol: 2 }, 'hop.airtime': null }).file));
    expect(a.band('speed.top')).toMatchObject({ target: 30, lo: 28, hi: 32 });
    expect(a.band('hop.airtime')).toBeNull();
    const n = normalizeTargets({ meta: { version: 2 }, params: { 'speed.classMultiplier': { value: { casual: 0.5 } }, 'boost.stacking': { value: 'max' }, 'speed.top': { value: 40, tol: 1, note: 'x' }, 'other.key': { value: 1 } } });
    const b = new Targets(mergeTargets(file, n.file, true), 'casual');
    expect(b.val('speed.top', 0)).toBe(20);
    expect(b.file.params['other.key']).toBeUndefined();
  });
});

describe('measurements', () => {
  it('recovers known driving constants', () => {
    const r = run(['accel', 'brake', 'turn']);
    expect(r.summary.error).toBe(0);
    expect(value(r, 'speed.top')).toBeCloseTo(20);
    expect(value(r, 'accel.t50')).toBeCloseTo(1, 1);
    expect(value(r, 'brake.brakeTimeToStop')).toBeCloseTo(1, 1);
    expect(value(r, 'brake.coastTimeToStop')).toBeCloseTo(3.96, 1);
    expect(value(r, 'turn.gripYawRate')).toBeCloseTo(30, 1);
    expect(value(r, 'turn.gripRadius')).toBeCloseTo(20 / (Math.PI / 6), 0);
    expect(r.metrics.find((m) => m.id === 'speed.top')!.status).toBe('miss');
  });
  it('recovers drift constants and flags missing tiers', () => {
    const r = run(['hop', 'drift', 'charge'], true);
    expect(r.summary.error).toBe(0);
    expect(Math.abs(value(r, 'drift.entryMinSpeed') - 0.5)).toBeLessThan(0.02);
    expect(value(r, 'drift.innerYawRate')).toBeCloseTo(60, 0);
    expect(Math.abs(value(r, 'boost.chargeTime[1]') - 2)).toBeLessThan(0.03);
    expect(value(r, 'boost.duration[0]')).toBeCloseTo(0.5, 1);
    expect(value(r, 'boost.multiplier[1]')).toBeCloseTo(1.2, 2);
    expect(r.metrics.find((m) => m.id === 'boost.chargeTime[2]')!.status).toBe('miss');
  });
  it('recovers effect and air constants', () => {
    const r = run(['boost', 'coins', 'offroad', 'jump']);
    expect(r.summary.error).toBe(0);
    expect(value(r, 'boost.itemMultiplier')).toBeCloseTo(1.2, 2);
    expect(value(r, 'coins.cap')).toBe(8);
    expect(value(r, 'offroad.speed[1]')).toBeCloseTo(0.5, 2);
    expect(value(r, 'air.gravity')).toBeCloseTo(20, 0);
    expect(fitGravity(Array.from({ length: 50 }, (_, i) => ({ t: i / 60, y: 5 + 3 * (i / 60) - 11 * (i / 60) ** 2 })))).toBeCloseTo(22, 5);
  });
  it('reports absent mechanics as unsupported and crashes as errors', () => {
    const r = run(['hop', 'drift', 'charge', 'water', 'launch', 'slipstream', 'hit', 'wall']);
    expect(r.scenarios.every((s) => s.status === 'unsupported')).toBe(true);
    const broken = runSuite({ speedClass: 'standard', controller: () => { throw new Error('boom'); } }, T, ['accel']);
    expect(broken.scenarios[0]).toMatchObject({ status: 'error', note: 'boom' });
  });
  it('runs core scenarios on the shipped controller without errors', () => {
    const r = runSuite({ speedClass: 'standard' }, T, ['accel', 'brake', 'drift', 'charge']);
    expect(r.scenarios.filter((s) => s.status === 'error')).toEqual([]);
  });
  it('builds bench geometry', () => {
    const b = createBench({ strips: [{ d0: 10, d1: 20, y0: 0, y1: 2, ramp: { launch: 8 } }, { d0: 30, void: true }] });
    expect(b.groundAt(world(15, 0, 1))).toMatchObject({ y: 1, launch: 8, trickable: true });
    expect(b.groundAt(world(15, 0, 1))!.normal.z).toBeGreaterThan(0);
    expect(b.groundAt(world(40))).toBeNull();
    expect(b.project(world(5, 3)).lateral).toBe(3);
    b.walls.push({ d: 50, l: 0, nd: -1, nl: 0 });
    expect(b.wallAt(world(49.5), 1)).toMatchObject({ depth: 0.5 });
  });
});

describe('output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'handling-'));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('draws plots with built-in lettering', () => {
    useBuiltinFont(true);
    try {
      const c = new Canvas(80, 40);
      c.text(2, 30, 'A', { size: 30, color: '#000000' });
      expect(c.svg()).toContain('>A</text>');
      const s = sheet('T & <u>', 'sub', [{ ch: { id: 'a.b', title: 'A & B', x: 'x', y: 'y', series: [{ name: 'n', pts: [[0, 0], [1, 2]] }], zones: [{ y0: 1, y1: 2, target: 1.5 }] }, prev: { id: 'a.b', title: '', x: '', y: '', series: [{ name: 'n', pts: [[0, 1], [1, 1]] }] } }], { compare: { now: 'b', prev: 'a' } });
      expect(s.svg()).toContain('A &amp; B');
      expect(s.svg()).toContain('stroke-dasharray="7 5"');
      expect(s.png(0.5).subarray(1, 4).toString()).toBe('PNG');
    } finally { useBuiltinFont(false); }
  });

  it('writes results, compares runs and honours --strict', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const bad = path.join(dir, 't.json');
      fs.writeFileSync(bad, JSON.stringify({ 'speed.top': { value: 500, tol: 1 } }));
      const a = path.join(dir, 'a');
      expect(await command.run(['--only', 'accel', '--quiet', '--format', 'svg', '--out', a, '--label', 'first', '--class', 'casual'])).toBe(0);
      const r: Results = JSON.parse(fs.readFileSync(path.join(a, 'results.json'), 'utf8'));
      expect(r.meta).toMatchObject({ label: 'first', speedClass: 'casual' });
      expect(fs.existsSync(path.join(a, 'plots/driving.svg'))).toBe(true);
      expect(report(r, r)).toContain('Previous');
      expect(await command.run(['--only', 'accel', '--quiet', '--format', 'none', '--out', a, '--compare', a, '--targets', bad, '--strict'])).toBe(1);
      expect(fs.readFileSync(path.join(a, 'report.md'), 'utf8')).toContain('**first**');
    } finally { log.mockRestore(); }
  });
});
