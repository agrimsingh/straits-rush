import { describe, expect, it } from 'vitest';
import { RaceSim, type StepHooks } from '../../sim';
import { createFallbackTrack } from '../../fallback/track';
import type { GlideZoneDef, TrackDef } from '../../trackTypes';
import { tuning } from '../tuning';
import { createHandlingController } from './controller';
import type { CorridorFlight } from './corridors';

const H = 100, LEN = 900, Y0 = H + 3.5;
function corridorTrack() {
  const flight = { y0: Y0, slope: -Y0 / (LEN + 40), halfWidth: 30, landing: 100, above: 100, below: 20, updrafts: [] };
  const zone: GlideZoneDef & { flight: CorridorFlight } = { id: 'long', shape: { sStart: 100, sEnd: 100 + LEN }, flight };
  const def: TrackDef = {
    id: 'corridor', name: 'Corridor', layout: 'sprint', laps: 1, killY: -100, glideZones: [zone],
    main: { id: 'main', points: [
      { x: 0, y: H, z: 0, width: 30, walls: 'none' }, { x: 0, y: H, z: -100, width: 30, walls: 'none', gap: true },
      { x: 0, y: 0, z: -100 - LEN, width: 30, walls: 'none' }, { x: 0, y: 0, z: -1400, width: 30, walls: 'none' }] },
  };
  return { rt: createFallbackTrack(def), ref: (z: number) => Y0 + flight.slope * (-z - 100) };
}

function fly(o: { pitch?: number; steer?: number; cls?: string; cycle?: (t: number) => number; bias?: number }) {
  const { rt, ref } = corridorTrack();
  const sim = new RaceSim(rt, createHandlingController(), [], { kartCount: 1, recordEvents: true, speedClass: o.cls });
  const k = sim.karts[0];
  sim.teleport(0, { pos: { x: 0, y: ref(-110), z: -110 }, heading: 0 });
  k.speed = sim.controller.topSpeed!(k, sim);
  sim.setInput(0, { throttle: 1, pitch: o.pitch ?? 0, steer: o.steer ?? 0 });
  let off = 0, wide = 0, time = 0;
  for (let i = 0; i < 120 * 60; i++) {
    if (o.cycle) sim.setInput(0, { throttle: 1, pitch: o.cycle(i / 120), steer: 0 });
    const st = sim.services.handling.state(0)?.core.guide;
    if (st && o.bias) st.bias = o.bias;
    sim.step();
    // Timed to a fixed point, since pitch moves the touchdown.
    if (!time && -k.pos.z > LEN + 50) time = (i + 1) / 120;
    if (i === 5) { expect(k.mode).toBe('glide'); expect(k.attachment).toBe('long'); }
    if (-k.pos.z > 300 && -k.pos.z < 800) { off = k.pos.y - ref(k.pos.z); wide = Math.max(wide, Math.abs(k.pos.x)); }
    if (k.mode !== 'glide' && i > 10) break;
  }
  return { off, wide, time, at: -k.pos.z - 100 - LEN, log: sim.eventLog.map((e) => e.type) };
}

describe('glide corridors', () => {
  it('carries a 900 m flight along its line in every class', () => {
    for (const cls of ['relaxed', 'standard', 'expert']) {
      const r = fly({ cls });
      expect(Math.abs(r.off)).toBeLessThan(2.5);
      expect(r.at).toBeGreaterThan(-5);
      expect(r.at).toBeLessThan(100);
      expect(r.log).not.toContain('fall');
    }
  });

  it('pays a held dive only briefly and rewards climbing to recharge it', () => {
    for (const cls of ['standard', 'expert']) {
      const plain = fly({ cls }).time;
      const held = plain - fly({ cls, pitch: 1 }).time;
      expect(held).toBeGreaterThan(0.03);
      expect(held).toBeLessThan(0.3);
      const climbed = fly({ cls, pitch: -1 }).time - plain;
      expect(climbed).toBeLessThan(0.3);
      const cycled = plain - fly({ cls, cycle: (t) => (t % 8 < 5 ? -1 : 1) }).time;
      expect(cycled).toBeGreaterThan(held + 0.1);
      expect(cycled).toBeLessThan(0.7);
    }
  });

  it('never strands full inputs', () => {
    for (const cls of ['standard', 'expert']) for (const [pitch, steer] of [[1, 1], [-1, -1], [1, -1]]) {
      const r = fly({ cls, pitch, steer });
      expect(r.wide).toBeLessThan(36);
      expect(r.at).toBeGreaterThan(-5);
      expect(r.at).toBeLessThan(100);
      expect(r.log).not.toContain('fall');
    }
  });

  it('lets pitch and steering move within the corridor', () => {
    expect(fly({ pitch: 1 }).off).toBeLessThan(-4);
    expect(fly({ pitch: -1 }).off).toBeGreaterThan(4);
    const r = fly({ steer: 1 });
    expect(r.wide).toBeLessThan(36);
    expect(r.log).not.toContain('fall');
  });

  it('flies a route bias at neutral pitch and still lands', () => {
    expect(tuning.glideGuide.routeBias).toBe(1);
    const base = fly({}).off;
    expect(Math.abs(fly({ bias: 8 }).off - base - 8)).toBeLessThan(0.5);
    expect(Math.abs(fly({ bias: -6 }).off - base + 6)).toBeLessThan(0.5);
    expect(fly({ bias: 8, pitch: -1 }).off).toBeGreaterThan(fly({ pitch: -1 }).off + 5);
    for (const bias of [-60, 30]) {
      const r = fly({ bias });
      expect(r.at).toBeGreaterThan(-5);
      expect(r.at).toBeLessThan(100);
      expect(r.log).not.toContain('fall');
    }
  });

  it('holds a kart carried by a scripted hook', () => {
    const { rt } = corridorTrack();
    const carry: StepHooks = { id: 'carry', preStep: (s) => { s.karts[0].mods.gravity = 0; }, postStep: (s) => { const p = s.karts[0].pos; p.z -= 0.3; p.y += 0.1; } };
    const sim = new RaceSim(rt, createHandlingController(), [carry], { kartCount: 1, recordEvents: true });
    sim.teleport(0, { pos: { x: 0, y: H, z: -95 }, heading: 0 });
    sim.stepSeconds(2);
    expect(sim.karts[0].mode).toBe('air');
    expect(sim.karts[0].pos.y).toBeCloseTo(H + 24, 3);
    expect(sim.eventLog).toHaveLength(0);
  });
});
