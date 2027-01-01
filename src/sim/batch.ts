/** `npm run sim -- [track] [races] [seconds]`: minimal headless race batch. */
import { createRace } from './registry';
import { MAX_KARTS } from './types';
import { loadWorld } from './world';

export default async function batch([track, races = '3', seconds = '30']: string[]) {
  await loadWorld();
  for (let i = 0; i < Number(races); i++) {
    const t0 = performance.now();
    const sim = createRace({ track: track === 'all' ? undefined : track, config: { seed: i + 1, racers: Array.from({ length: MAX_KARTS }, () => ({ kind: 'ai' as const })), skipCountdown: true } });
    const counts: Record<string, number> = {};
    sim.on((e) => (counts[e.type] = (counts[e.type] ?? 0) + 1));
    sim.stepSeconds(Number(seconds));
    const lead = sim.karts[sim.status.order[0]];
    console.log(JSON.stringify({ track: sim.track.def.id, seed: i + 1, ms: Math.round(performance.now() - t0), phase: sim.status.phase, lead: Math.round(lead.progress.distance), counts }));
  }
}
