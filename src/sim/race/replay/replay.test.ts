import { expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { fallbackAi, fallbackItems } from '../../fallback/hooks';
import { RaceSim, type RaceConfig } from '../../sim';
import { flowHooks } from '../flow';
import { fixtureTrack } from '../flow/fixtures';
import { recordSim, replaySim, type Recording, type SimMeta } from './index';

const make = (id: string, c: RaceConfig) => new RaceSim(fixtureTrack(id), createFallbackController(), [flowHooks(), fallbackAi, fallbackItems], c);

function record(): Recording<SimMeta> {
  const sim = make('test_loop', { seed: 4, kartCount: 4, skipCountdown: true });
  const r = recordSim(sim);
  for (let i = 0; i < 700; i++) r.step({ 0: { throttle: 1, steer: Math.sin(i / 50) * 0.3, drift: i > 400 && i < 600, item: i === 500, itemAim: -1 } });
  return JSON.parse(JSON.stringify(r.finish()));
}

it('replays recorded input exactly', () => {
  const rec = record();
  const rep = replaySim(rec, make).player.run();
  expect(rep).toMatchObject({ ok: true, ticks: 700, checked: 6 });
});

it('reports the first diverging hash', () => {
  const rec = record();
  let t = 0;
  for (const r of rec.tracks[0].runs) { if (t > 300) r[3] = -200; t += r[0]; }
  const rep = replaySim(rec, make).player.run();
  expect(rep.ok).toBe(false);
  expect(rep.divergedAt).toBe(360);
});
