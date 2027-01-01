// npm run headless -- src/sim/race/modes/tools/report.ts [out.json|-] [plot.jpg]
import { writeFileSync } from 'node:fs';
import { createRace } from '../../../registry';
import type { TrackRuntime } from '../../../trackTypes';
import { trackFromCourse } from '../../engine/track';
import { FIXTURE_IDS, fixtureCourse } from '../../fixtures';
import { recoverRacer, setAutopilot } from '../../race';
import type { Race } from '../../types';
import { buildPacer, type ClockRun } from '../clockrun/mode';
import { decodeEcho, echoTime, encodeEcho, sampleEcho } from '../clockrun/echo';
import { contentFor } from '../roam/content';
import type { FreeRoam } from '../roam/runtime';
import type { ErrandDef } from '../roam/types';
import { coursePath, follow } from './drive';
import { plotModes } from './plot';
import { memoryStore, setModeStore } from '../storage';

/** Simple follower used to check that reach, gate, collect and chase errands are drivable. */
function drive(track: TrackRuntime, d: ErrandDef) {
  const sim = createRace({ track, config: { mode: 'freeroam', skipCountdown: true, options: { roamStore: memoryStore(), errandCountdown: 0, errand: d.id } } });
  const st = (sim.services.freeroam as FreeRoam).active!;
  const e = follow(sim, coursePath(track, d), 0).res;
  return { id: d.id, kind: st.kind, result: e.grade ?? e.reason, time: +e.time.toFixed(1), gold: st.gold, limit: st.limit };
}

export default function report([out, jpg]: string[]) {
  const echoes = FIXTURE_IDS.map((id) => {
    const t0 = performance.now();
    const e = buildPacer(fixtureCourse(id))!;
    const ms = performance.now() - t0, size = encodeEcho(e).length;
    return { track: id, runSeconds: +e.header.time.toFixed(1), pacerSeconds: +echoTime(e).toFixed(1), buildMs: Math.round(ms), encodedKB: +(size / 1024).toFixed(1), bytesPerSample: +((size * 0.75) / e.n).toFixed(2) };
  });

  // One recorded run with a respawn, replayed against the pacer.
  const course = fixtureCourse('test_loop'), track = trackFromCourse(course);
  setModeStore(memoryStore());
  const sim = createRace({ track, config: { mode: 'timetrial', laps: 1, options: { countdown: 1, echo: 'pacer' } } });
  const race = sim.services.race as Race, c = sim.services.clockRun as ClockRun;
  setAutopilot(race, 0, true);
  const delta: number[][] = [];
  let cut = false;
  while (!c.result && sim.time < 120) {
    sim.step();
    if (!cut && race.time > 20) { recoverRacer(race, 0); cut = true; }
    if (sim.tick % 30 === 0 && c.delta !== null) delta.push([race.time, c.delta]);
  }
  const echo = decodeEcho(c.result!.echo!);
  const trace = Array.from({ length: Math.floor(echo.n / 4) }, (_, i) => { const p = sampleEcho(echo, (i * 4) / echo.header.hz); return [p.pos.x, p.pos.z, p.boost ? 1 : p.drift ? 2 : 0]; });

  const errands = FIXTURE_IDS.flatMap((id) => { const t = trackFromCourse(fixtureCourse(id)); return contentFor(t).errands.filter((e) => !['stunts', 'shadow', 'claim'].includes(e.objective.type)).map((e) => drive(t, e)); });
  const metrics = { echoes, sampleRun: { time: +c.result!.time.toFixed(2), deltaToPacer: +(c.result!.delta ?? 0).toFixed(2), splits: c.splits.length, events: echo.events.length }, errands };
  console.log(JSON.stringify(metrics, null, 1));
  const loop = contentFor(track);
  if (out && out !== '-') writeFileSync(out, JSON.stringify(metrics, null, 1));
  if (jpg) writeFileSync(jpg, plotModes(course.routes[0].samples.filter((_, i) => i % 3 === 0).map((s) => [s.pos.x, s.pos.z]), trace, delta, loop));
}
