// Check Clock Run pacers and targets on every shipped course.
// npm run headless -- src/sim/race/modes/tools/pacers.ts [out.json|-] [classes=standard,expert] [trackId]
import { writeFileSync } from 'node:fs';
import { createRace, createTrackRuntime, tracks } from '../../../registry';
import type { TrackDef } from '../../../trackTypes';
import { loadWorld } from '../../../world';
import { setAutopilot } from '../../race';
import type { Race } from '../../types';
import { DeltaTable, echoTime, encodeEcho, F, tryDecodeEcho } from '../clockrun/echo';
import { setPacerRuntime, type ClockRun } from '../clockrun/mode';
import { memoryStore, setModeStore } from '../storage';

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Build the pacer the way the app does, then race it on autopilot and file the result. */
export function checkPacer(def: TrackDef, speedClass = 'standard', laps?: number) {
  setModeStore(memoryStore());
  setPacerRuntime((t) => createTrackRuntime(t.def));
  const issues: string[] = [];
  try {
    const sim = createRace({ track: def, config: { mode: 'timetrial', speedClass, ...(laps ? { laps } : {}), options: { countdown: 1, echo: 'pacer', pacerBuild: 'sliced', record: true, autoItems: true } } });
    const race = sim.services.race as Race, c = sim.services.clockRun as ClockRun;
    if (!c) return { track: def.id, speedClass, issues: ['no clock run'] };
    const t0 = performance.now();
    while (!c.pump(600)) { /* build */ }
    const buildMs = Math.round(performance.now() - t0);
    const e = c.pacer;
    if (!e || c.source !== 'pacer') return { track: def.id, speedClass, buildMs, issues: [`pacer ${c.pacerState}`] };
    const h = e.header, target = echoTime(e);
    if (!tryDecodeEcho(encodeEcho(e))) issues.push('echo does not round-trip');
    if (Math.abs(h.totalDist - race.totalDist) > 1) issues.push('pacer distance differs');
    if (race.course.closed && h.lapTimes.length !== c.key.laps) issues.push(`pacer has ${h.lapTimes.length} laps`);
    const g = c.goals!;
    c.records.laps.set(def.id, c.key.laps!);
    if (c.records.goals(def.id, speedClass)?.silver !== g.silver) issues.push('targets not listed');
    const table = new DeltaTable(e);
    let prev = -1;
    for (let d = 0; d <= h.totalDist; d += h.totalDist / 100) { const t = table.timeAt(d); if (!(t >= prev)) { issues.push('delta table not monotonic'); break; } prev = t; }
    const modes: Record<string, number> = {};
    let cuts = 0;
    for (let i = 0; i < e.n; i++) {
      for (const m of ['air', 'glide', 'rail', 'wall', 'water'] as const) if (e.flags[i] & F[m]) modes[m] = (modes[m] ?? 0) + 1 / h.hz;
      if (e.flags[i] & F.cut) cuts++;
    }
    for (const m in modes) modes[m] = r2(modes[m]);
    const respawns = e.events.filter((x) => x.kind === 'respawn').length;
    setAutopilot(race, c.kart, true);
    let worst = 0, last: number | null = null;
    while (!c.result && race.time < target * 1.6 + 20) {
      sim.step();
      if (c.delta !== null && sim.tick % 60 === 0) {
        if (!Number.isFinite(c.delta)) { issues.push('delta not finite'); break; }
        if (last !== null && !c.result) worst = Math.max(worst, Math.abs(c.delta - last));
        last = c.delta;
      }
    }
    const res = c.result;
    if (!res) issues.push('autopilot run did not finish');
    else {
      if (res.beatPacer === null) issues.push('no pacer verdict');
      if (res.lapTimes.length !== h.lapTimes.length) issues.push(`laps ${res.lapTimes.length} vs ${h.lapTimes.length}`);
      if (!res.outcome) issues.push('run not recorded');
      if (c.splits.length !== h.splits.length) issues.push(`splits ${c.splits.length} vs ${h.splits.length}`);
      if (c.splits.some((s) => s.delta === null || !Number.isFinite(s.delta))) issues.push('split without delta');
    }
    return {
      track: def.id, speedClass, laps: c.key.laps, distance: Math.round(h.totalDist),
      expert: r2(h.time), target: r2(target), gold: r2(g.gold), bronze: r2(g.bronze), pace: r2(h.totalDist / h.time), splits: h.splits.length,
      respawns, cuts, boosts: e.events.filter((x) => x.kind === 'boost').length, modes, buildMs,
      autopilot: res ? r2(res.time) : null, beatPacer: res?.beatPacer ?? null, tier: res?.tier ?? null, deltaJump: r2(worst), issues,
    };
  } finally { setModeStore(null); setPacerRuntime(null); }
}

export default async function ([out, classes = 'standard,expert', only]: string[]) {
  await loadWorld();
  const rows = [];
  for (const def of tracks.values()) {
    if (def.layout === 'open' || (only && def.id !== only)) continue;
    for (const cls of classes.split(',')) {
      const row = checkPacer(def, cls);
      console.log(JSON.stringify(row));
      if (row.issues.length) process.exitCode = 1;
      rows.push(row);
    }
  }
  if (out && out !== '-') writeFileSync(out, JSON.stringify(rows, null, 1));
}
