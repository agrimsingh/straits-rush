import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CAMERAS, cameraAt } from '../../../src/debug/replay/core/cameras';
import { encodeReplay, verifyReplay, type RaceFactory } from '../../../src/debug/replay';
import { RaceSim } from '../../../src/sim/sim';
import { createFallbackController } from '../../../src/sim/fallback/controller';
import { createFallbackTrack } from '../../../src/sim/fallback/track';
import { greybox } from '../../../src/sim/fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from '../../../src/sim/fallback/hooks';
import { parseInput } from '../capture/spec';
import command, { filmPlan } from './command';
import { poseInterval, ghostOf, parseSeconds, pickKart, readReplay, recordHeadless } from './headless';

import { isolated, isolatedAsync, playbackConfig, raceFactory, sandboxConfig } from '../../../src/debug/replay/factory';
import { defaultTrackId } from '../../../src/sim/registry';

const storeMod = Object.values(import.meta.glob<any>('../../../src/sim/race/modes/storage.ts', { eager: true }))[0];

const factory: RaceFactory = (_t, config) => new RaceSim(createFallbackTrack(greybox), createFallbackController(), [fallbackRace, fallbackAi, fallbackItems], config);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const rec = (o: object = {}) => recordHeadless({ factory, track: 'greybox', seconds: 4, config: { seed: 5, kartCount: 4, skipCountdown: true }, ...o });

describe('replay cli', () => {
  it('records re-simulable races with every driver', () => {
    const ai = rec(), bot = rec({ driver: 'bot' }), script = rec({ inputs: parseInput([{ hold: 2, throttle: 1 }, { hold: 1, throttle: 1, steer: 1 }]) });
    expect(ai.inputs).toHaveLength(0);
    expect(ai.karts[0].autoplay).toBe(true);
    expect(bot.inputs[0].changes.length).toBeGreaterThan(2);
    expect(script.inputs[0].changes[0].forced).toBe(true);
    for (const r of [ai, bot, script]) expect(verifyReplay(r, factory).ok).toBe(true);
  });
  it('parses times, karts and film ranges', () => {
    expect(parseSeconds('1:05.5', 0)).toBe(65.5);
    expect(() => parseSeconds('soon', 0)).toThrow();
    const r = rec();
    expect(pickKart(r, '2')).toBe(2);
    expect(() => pickKart(r, '9')).toThrow();
    expect(filmPlan(60, { from: '10', to: '20', speed: '0.5' }).seconds).toBe(20);
    expect(filmPlan(60, { from: '10', seconds: '4', speed: '2' }).to).toBe(18);
    expect(() => filmPlan(60, { from: '70' })).toThrow();
  });
  it('computes finite cameras', () => {
    const t = rec().poses[1];
    for (const c of CAMERAS) if (c !== 'chase') for (const at of [0, 1.7, 3.1, 4]) {
      const p = cameraAt(c, t, at);
      expect(Number.isFinite(p.pos.x + p.pos.y + p.pos.z + p.target.x + p.fov!)).toBe(true);
      expect(Math.hypot(p.pos.x - p.target.x, p.pos.y - p.target.y, p.pos.z - p.target.z)).toBeGreaterThan(2);
    }
  });
  it('prints info and cuts ghosts', async () => {
    const f = path.join(dir, 'a.replay'), g = path.join(dir, 'a.ghost');
    fs.writeFileSync(f, encodeReplay(rec()));
    const lines: string[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation((s) => void lines.push(String(s)));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await command.run(['info', f, '--json']);
      await command.run(['info', f, '--events']);
      await command.run(['ghost', f, '--kart', '2', '--out', g]);
    } finally { log.mockRestore(); err.mockRestore(); }
    expect(JSON.parse(lines[0]).karts).toHaveLength(4);
    expect(ghostOf(g).name).toBe(readReplay(f).karts[2].name);
    expect(() => readReplay(g)).toThrow(/ghost/);
    await expect(command.run(['record', '--track', '__nope__', '--seconds', '1', '--out', f])).rejects.toThrow(/unknown track/);
  });
  it('validates flags', async () => {
    expect(poseInterval(15)).toBe(8);
    expect(() => poseInterval(7)).toThrow(/pose-hz/);
    await expect(command.run(['record', '--no-countdown', '--mode', '__nope__'])).rejects.toThrow(/unknown --mode/);
    await expect(command.run(['record', '--countdown', '--mode', '__nope__'])).rejects.toThrow(/unknown --mode/);
  });
  it('keeps re-simulation and playback away from saved records', async () => {
    expect(sandboxConfig({ options: { roamStore: {} } }).options!.roamStore).toBeUndefined();
    const cfg = playbackConfig({ mode: 'timetrial' });
    expect(cfg.options!.modes).toBe(false);
    if (!storeMod?.memoryStore) return;
    const saved = storeMod.memoryStore({ keep: '1' });
    storeMod.setModeStore(saved);
    try {
      isolated(() => { const s = storeMod.getModeStore(); expect(s.get('keep')).toBe('1'); s.set('x', '2'); s.remove('keep'); expect(s.keys()).toEqual(['x']); });
      await isolatedAsync(async () => storeMod.getModeStore().set('y', '3'));
      for (const mode of ['timetrial', 'freeroam']) {
        const writes = vi.spyOn(saved, 'set');
        const sim = raceFactory(defaultTrackId()!, { mode, skipCountdown: true });
        sim.step(10);
        expect(writes).not.toHaveBeenCalled();
        expect(raceFactory(defaultTrackId()!, cfg).karts.length).toBeGreaterThan(0);
      }
      expect(storeMod.getModeStore()).toBe(saved);
      expect(saved.keys()).toEqual(['keep']);
    } finally { storeMod.setModeStore(null); }
  });
});
