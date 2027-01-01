import { describe, expect, it } from 'vitest';
import type { GlideReserve } from '../../sim/contact';
import { createFallbackTrack } from '../../sim/fallback/track';
import { createHandlingController } from '../../sim/kart/core/controller';
import type { CorridorFlight } from '../../sim/kart/core/corridors';
import { tuning } from '../../sim/kart/tuning';
import { RaceSim } from '../../sim/sim';
import type { GlideZoneDef, TrackDef } from '../../sim/trackTypes';
import { GlideMeter, glideDock, glideMeterEnabled, readGlide, type GlideState } from './glide';

const DT = 1 / 60;
const res = (fill: number, surge = 0, refillable = true): GlideReserve => ({ fill, surge, refillable });
const hold = (m: GlideMeter, r: GlideReserve | null, secs = 0.5) => { for (let t = 0; t < secs; t += DT) m.step(r, DT); return m.state; };
const rise = (m: GlideMeter, from: number, secs = 0.3) => { for (let t = 0; t < secs; t += DT) m.step(res(from + t * 0.3, -0.03), DT); return m.state; };

describe('glide meter flag', () => {
  it('is on unless ?glidemeter=0', () => {
    const on = (q: string) => glideMeterEnabled(new URLSearchParams(q));
    expect([on(''), on('glidemeter=1'), on('feel=0')]).toEqual([true, true, true]);
    expect([on('glidemeter=0'), on('glidemeter=off'), on('feel=0&glidemeter=false')]).toEqual([false, false, false]);
  });
});

describe('glide meter', () => {
  it('shows only during a glide', () => {
    const m = new GlideMeter();
    hold(m, null);
    expect(m.on).toBe(false);
    expect(m.step(res(0.4), DT)).toBe(true);
    expect([m.on, m.state, m.fill, m.trail]).toEqual([true, 'ready', 0.4, 0.4]);
    m.step(null, DT);
    expect(m.on).toBe(true);
    hold(m, null);
    expect(m.on).toBe(false);
  });

  it('tells draining, filling and the resting states apart', () => {
    const m = new GlideMeter();
    expect(hold(m, res(0.3, 0.1))).toBe('drain');
    expect(m.label).toBe('Dive');
    expect(hold(m, res(0, 0.02))).toBe('empty');
    expect(rise(m, 0.2)).toBe('fill');
    expect(hold(m, res(1, -0.02))).toBe('full');
    expect(hold(m, res(0.6, 0.002))).toBe('ready');
  });

  it('marks a reserve that cannot be refilled', () => {
    const m = new GlideMeter();
    expect(hold(m, res(0.5, -0.02, false))).toBe('ready');
    expect(m.locked).toBe(true);
    expect(hold(m, res(0.4, 0.1, false))).toBe('drain');
    expect(m.hint).toBe('No refill');
    expect(hold(m, res(0, 0, false))).toBe('spent');
    expect(m.hint).toBe('');
  });

  it('rides out a brief dip in the surge and trails a drain', () => {
    const m = new GlideMeter();
    hold(m, res(0.8, 0.12));
    m.step(res(0.7, 0.12), DT);
    expect(m.trail).toBeGreaterThan(m.fill);
    expect(hold(m, res(0.7, 0), 0.1)).toBe('drain');
    expect(hold(m, res(0.7, 0), 0.6)).toBe('ready');
    expect(m.trail).toBe(0.7);
  });

  it('says refill only while the reserve rises', () => {
    const m = new GlideMeter();
    expect(hold(m, res(0.4, -0.03))).toBe('ready');
    expect(rise(m, 0.4)).toBe('fill');
    m.step(res(m.fill, -0.03), 0);
    expect(m.state).toBe('fill');
    m.step(res(m.fill, -0.03), DT);
    expect(m.state).toBe('ready');
    m.step(res(m.fill, -0.03, false), DT);
    expect([m.hint, m.lockAge]).toEqual(['No refill', 0]);
  });

  it('moves beside the speedometer only when headroom is short', () => {
    expect(glideDock({ above: 100, grow: 50, beside: 400, wide: 250 })).toEqual({ side: false, lift: 50 });
    expect(glideDock({ above: 20, grow: 50, beside: 400, wide: 250 })).toEqual({ side: true, lift: 0 });
    expect(glideDock({ above: 20, grow: 50, beside: 100, wide: 250 })).toEqual({ side: false, lift: 20 });
  });

  it('follows a real guided glide from take-off to a spent reserve', () => {
    const H = 100, LEN = 1400, Y0 = H + 3.5;
    const flight = { y0: Y0, slope: -Y0 / (LEN + 40), halfWidth: 30, landing: 100, above: 100, below: 20, updrafts: [] };
    const zone: GlideZoneDef & { flight: CorridorFlight } = { id: 'long', shape: { sStart: 100, sEnd: 100 + LEN }, flight };
    const def: TrackDef = {
      id: 'corridor', name: 'Corridor', layout: 'sprint', laps: 1, killY: -100, glideZones: [zone],
      main: { id: 'main', points: [
        { x: 0, y: H, z: 0, width: 30, walls: 'none' }, { x: 0, y: H, z: -100, width: 30, walls: 'none', gap: true },
        { x: 0, y: 0, z: -100 - LEN, width: 30, walls: 'none' }, { x: 0, y: 0, z: -2000, width: 30, walls: 'none' }] },
    };
    const sim = new RaceSim(createFallbackTrack(def), createHandlingController(), [], { kartCount: 1 });
    const m = new GlideMeter();
    sim.step(2);
    expect(readGlide(sim, 0)).toBeNull();
    sim.teleport(0, { pos: { x: 0, y: Y0 + flight.slope * 10, z: -110 }, heading: 0 });
    sim.karts[0].speed = sim.controller.topSpeed!(sim.karts[0], sim);
    const seen: GlideState[] = [];
    let pitch = 0, first = -1;
    for (let i = 0; i < 60 * 40 && m.state !== 'spent'; i++) {
      sim.setInput(0, { throttle: 1, pitch });
      sim.step(2);
      m.step(readGlide(sim, 0), DT);
      if (!m.on) continue;
      if (first < 0) first = m.fill;
      if (seen[seen.length - 1] !== m.state) seen.push(m.state);
      if (i === 20 || m.state === 'full' || m.locked) pitch = 1;
      else if (m.state === 'empty') pitch = -1;
    }
    expect(first).toBeCloseTo(tuning.glideGuide.diveBank / tuning.glideGuide.bankMax, 2);
    expect(seen.slice(0, 6)).toEqual(['ready', 'drain', 'empty', 'fill', 'full', 'drain']);
    expect(m.state).toBe('spent');
  });
});
