// Single-process breakdown of gameplay cost: npm run headless -- src/sim/race/batch/profile.ts greybox,marina-night [seconds] [out.json]
import { writeFileSync } from 'node:fs';
import { createRace, tracks } from '../../registry';
import type { RaceSim, RaceConfig, StepHooks } from '../../sim';
import { loadWorld } from '../../world';
import { trackFromCourse } from '../engine/track';
import { fixtureCourse } from '../fixtures';
import { coreOf, type RaceCore } from '../race';

const now = () => performance.now();
const cfg: RaceConfig = { seed: 7, speedClass: 'standard', items: true, skipCountdown: true, racers: Array.from({ length: 12 }, () => ({ kind: 'ai' as const })) };
const build = (id: string): RaceSim => createRace({ track: tracks.has(id) ? id : trackFromCourse(fixtureCourse(id)), config: cfg });

function wrap(o: any, key: string, acc: Record<string, number>, name = key) {
  const f = o[key];
  if (typeof f !== 'function') return;
  acc[name] ??= 0;
  o[key] = function (...a: unknown[]) { const t = now(); const r = f.apply(this, a); acc[name] += now() - t; return r; };
}

function plain(id: string, n: number, warm: number) {
  const sim = build(id);
  sim.step(warm);
  const t = now();
  for (let i = 0; i < n; i++) { sim.step(); if (i % 120 === 0) sim.drainEvents(); }
  return (now() - t) / n;
}

function instrument(id: string, n: number, warm: number) {
  const sim = build(id), c = coreOf(sim) as RaceCore & Record<string, any>;
  const acc: Record<string, number> = {};
  sim.hooks.forEach((h: StepHooks, i) => {
    const copy: any = { ...h };
    const g = h.slot === 'race' || h.slot === 'ai' || h.slot === 'items' ? `hook.${h.slot}` : 'hook.other';
    for (const k of ['input', 'preStep', 'postStep', 'lateStep', 'onEvent']) wrap(copy, k, acc, g);
    sim.hooks[i] = copy;
  });
  wrap(sim.controller, 'step', acc, 'controller'); wrap(sim.controller, 'postStepAll', acc, 'controller');
  wrap(c.team, 'update', acc, 'ai');
  c.drivers.forEach((d) => d && wrap(d, 'drive', acc, 'ai'));
  wrap(c.race.items, 'step', acc, 'items');
  for (const m of c.race.items.moves as any[]) for (const k of ['filter', 'after', 'speedScale', 'steerScale', 'offroadScale']) wrap(m, k, acc, 'items');
  wrap(c.bridge, 'pull', acc, 'bridge');
  wrap(c.flow, 'endTick', acc, 'flow');
  sim.step(warm);
  for (const k of Object.keys(acc)) acc[k] = 0;
  for (let i = 0; i < n; i++) { sim.step(); if (i % 120 === 0) sim.drainEvents(); }
  const per = (k: string) => (acc[k] ?? 0) / n;
  const r = (v: number) => Math.round(v * 10000) / 10000;
  const glue = per('hook.race') + per('hook.ai') + per('hook.items');
  return {
    gameplay: r(glue), ai: r(per('ai')), items: r(per('items')), bridge: r(per('bridge')), flow: r(per('flow')),
    glueAndMirror: r(glue - per('ai') - per('items') - per('bridge') - per('flow')), controller: r(per('controller')), otherHooks: r(per('hook.other')),
  };
}

export default async function ([ids = 'greybox,marina-night', secs = '20', out]: string[]) {
  await loadWorld();
  const n = Number(secs) * 120, res: Record<string, unknown> = {};
  for (const id of ids.split(',')) {
    if (id === 'marina-night' && !tracks.has(id)) continue;
    plain(id, 600, 0);
    const total = Math.min(plain(id, n, 240), plain(id, n, 240));
    res[id] = { msPerTick: Math.round(total * 10000) / 10000, ...instrument(id, n, 240) };
    console.log(id, JSON.stringify(res[id]));
  }
  if (out) writeFileSync(out, JSON.stringify(res, null, 1));
}
