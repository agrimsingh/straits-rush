// Seeded batch of scripted races.
// Usage: npm run headless -- src/sim/items/tools/batch.ts [races] [course] [defend|naive|off] [core|full] [out.json]
import { writeFileSync } from 'node:fs';
import { courseFromTrack } from '../../race/engine';
import { FIXTURE_IDS, fixtureCourse } from '../../race/fixtures';
import { createTrackRuntime, getTrackDef } from '../../registry';
import { createRace, stepRace } from '../../race/race';
import { ITEMS, itemDef } from '../catalog';
import { naiveField } from '../testing/harness';
import { defaultItemTuning } from '../tuning';

const T = defaultItemTuning();

type Row = { rolled: number; used: number; hits: number; dealt: number; blocked: number; guarded: number; guardedValue: number; reasons: Record<string, number> };
const fam: Record<string, Row> = {};
for (const d of ITEMS) fam[d.family] ??= { rolled: 0, used: 0, hits: 0, dealt: 0, blocked: 0, guarded: 0, guardedValue: 0, reasons: {} };
const rolled: Record<string, number> = {};

export default function main(args: string[]) {
  const [n0 = '8', id = 'test_loop', mode = 'defend', set = 'full', out] = args;
  const N = Number(n0), extras = set === 'full';
  const totals = { races: N, course: id, mode, ticks: 0, itemMs: 0, raceMs: 0, winTime: 0, unfinished: 0, recoveries: 0, recAfterHit: 0, chains: 0, hits: 0, perRacer: [] as number[], spread: 0, maxEntities: 0, nan: 0 };
  const course = FIXTURE_IDS.includes(id) ? fixtureCourse(id) : courseFromTrack(createTrackRuntime(getTrackDef(id)!));
  for (let s = 1; s <= N; s++) {
    const race = createRace({ course, seed: s, ai: naiveField(s, { defend: mode === 'defend' }), items: { enabled: mode !== 'off', rules: { extras } } });
    const step = race.items.step;
    const n = race.racers.length;
    const last = new Array(n).fill(-99), count = new Array(n).fill(0);
    const bursts = new Set<number>();
    let ms = 0;
    race.items.step = (a, b, c) => { const t = performance.now(); step(a, b, c); ms += performance.now() - t; };
    const t0 = performance.now();
    while (race.phase !== 'done') {
      stepRace(race);
      totals.maxEntities = Math.max(totals.maxEntities, race.items.entities.length);
      for (const e of race.items.events) {
        const d = e.item ? itemDef(e.item) : null, r = d && fam[d.family];
        if (e.type === 'rollStart' && d) { r!.rolled++; rolled[d.id] = (rolled[d.id] ?? 0) + 1; }
        else if (e.type === 'used') r!.used++;
        else if (e.type === 'hit') {
          r!.hits++; r!.dealt += T.hits.tiers[e.tier!].loss;
          totals.hits++; count[e.racer]++;
          if (race.time - last[e.racer] < 5) totals.chains++;
          last[e.racer] = race.time;
        } else if (e.type === 'blocked') { r!.blocked++; if (e.by && fam[e.by]) { fam[e.by].guarded++; if (d!.hitTier) fam[e.by].guardedValue += T.hits.tiers[d!.hitTier].loss; } }
        else if (e.type === 'spawned' && (e.phase === 'strike')) bursts.add(e.entity);
        else if ((e.type === 'expired' || e.type === 'destroyed') && r) {
          if (!bursts.has(e.entity)) r.reasons[e.reason!] = (r.reasons[e.reason!] ?? 0) + 1;
          if (!Number.isFinite(e.pos.x + e.pos.y + e.pos.z)) totals.nan++;
        }
      }
      for (const e of race.session.events) if (e.type === 'recoverStart') { totals.recoveries++; if (race.time - last[e.kart] < 3) totals.recAfterHit++; }
    }
    totals.raceMs += performance.now() - t0;
    totals.itemMs += ms; totals.ticks += race.tick;
    const rows = race.result!.rows;
    totals.winTime += rows[0].time / N;
    totals.spread += (rows[n - 1].time - rows[0].time) / N;
    totals.unfinished += rows.filter((r) => r.estimated).length;
    totals.perRacer.push(...count);
  }
  const sorted = totals.perRacer.sort((a, b) => a - b);
  const json = JSON.stringify({ ...totals, perRacer: undefined, msPerTick: totals.itemMs / totals.ticks, hitsMean: totals.hits / sorted.length, hitsP95: sorted[Math.floor(sorted.length * 0.95)], items: fam, rolled, ...(extras ? {} : { set }) });
  if (out) writeFileSync(out, json); else console.log(json);
}
