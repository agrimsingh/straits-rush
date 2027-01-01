// npm run headless -- tools/trackeditor/sim/run.ts <track-id | path/to/track.json | proving> [--laps 12] [--seed 1] [--heat 4]
//   [--class standard] [--trials 4] [--driver internal|ai] [--out out/tracks] [--svg] [--strict]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tracks } from '../../../src/sim/registry';
import { createRuntime, defineTrack, specOf, trackOf } from '../../../src/sim/track';
import { provingSpec } from '../../../src/sim/track/fixtures/proving';
import type { TrackDef } from '../../../src/sim/trackTypes';
import { loadWorld } from '../../../src/sim/world';
import { runBatch } from './batch';
import { reportSvg } from './svg';

export default async function main(args: string[]) {
  const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args[i + 1]; };
  const num = (n: string, d: number) => Number(flag(n) ?? d);
  const target = args[0] && !args[0].startsWith('--') ? args[0] : 'proving';
  await loadWorld();
  let defs: TrackDef[];
  if (target.endsWith('.json') && existsSync(target)) defs = [defineTrack(JSON.parse(readFileSync(target, 'utf8')))];
  else if (target === 'all') defs = [...tracks.values()].filter((d) => specOf(d));
  else if (tracks.has(target)) defs = [tracks.get(target)!];
  else if (target === 'proving') defs = [defineTrack(provingSpec)];
  else throw new Error(`unknown track "${target}". Known: proving, ${[...tracks.keys()].join(', ')}, or a .json path`);
  const out = flag('out') ?? 'out/tracks';
  mkdirSync(out, { recursive: true });
  let bad = false;
  for (const def of defs) {
    const drv = flag('driver');
    const r = runBatch(def, { laps: num('laps', 12), seed: num('seed', 1), heat: num('heat', 4), speedClass: flag('class'), shortcutTrials: num('trials', 4), ai: drv ? drv === 'ai' : undefined });
    writeFileSync(join(out, `${def.id}.json`), JSON.stringify(r, null, 1));
    if (args.includes('--svg')) writeFileSync(join(out, `${def.id}.svg`), reportSvg(trackOf(createRuntime(def))!.data, r));
    const { heatmap: _h, runs: _r, ...brief } = r;
    console.log(JSON.stringify(brief, null, 1));
    console.log(`wrote ${join(out, def.id)}.json${args.includes('--svg') ? ' and .svg' : ''}`);
    for (const k of r.hazardPockets) console.warn(`WARNING: hazard "${k.id}" (${k.path} s=${k.s}) leaves ${k.gap} m to the ${k.side} wall, too narrow for a kart; move it`);
    if (r.classIgnored) { console.warn(`WARNING: class "${r.speedClass}" was ignored by this build's controller; results are for standard`); if (args.includes('--strict')) throw new Error(`class ${r.speedClass} ignored`); }
    if (r.completed < r.laps || r.seamLeaks.length > 0 || r.noses.some((n) => n.cleared < n.trials)) bad = true;
  }
  if (bad && args.includes('--strict')) throw new Error('some laps did not finish or a branch junction trapped a kart or leaked');
}
