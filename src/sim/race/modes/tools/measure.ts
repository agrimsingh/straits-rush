// Measure errand times in the courses.
// npm run headless -- src/sim/race/modes/tools/measure.ts [out.json|-] [bake|check|missing] [plot.jpg|-] [trackId]
// `bake` stores the times in roam/measured.json so generated errands use them. `missing` only lists errands without them.
import { writeFileSync } from 'node:fs';
import { createRace, tracks } from '../../../registry';
import type { RaceSim } from '../../../sim';
import { trackOf } from '../../../track/adapter';
import { Driver } from '../../../track/driver';
import type { TrackDef, TrackRuntime } from '../../../trackTypes';
import { loadWorld } from '../../../world';
import { trackFromCourse } from '../../engine/track';
import { FIXTURE_IDS, fixtureCourse } from '../../fixtures';
import { contentAlong, contentFor, layoutSig, MEASURED, missingTargets, type Measured } from '../roam/content';
import type { FreeRoam } from '../roam/runtime';
import type { ErrandDef } from '../roam/types';
import { memoryStore } from '../storage';
import { calibrate, examine, type Bench } from './calibrate';
import { coursePath, type P } from './drive';
import { plotCourses, type CourseRow } from './plot';

export function launch(track: TrackDef | TrackRuntime, errand?: string | ErrandDef): { sim: RaceSim; r: FreeRoam } {
  const own = typeof errand === 'object' ? errand : undefined;
  const sim = createRace({ track, config: { mode: 'freeroam', skipCountdown: true, options: { roamStore: memoryStore(), errandCountdown: 0, errand: own ? own.id : errand, roam: own ? { errands: [own] } : {} } } });
  return { sim, r: sim.services.freeroam };
}

/** The same errand along the racing line, where the course has one of its own. */
function onLine(sim: RaceSim, limit = 60): number | null {
  const t = trackOf(sim.track);
  if (!t) return null;
  const r = sim.services.freeroam as FreeRoam, d = new Driver(t, { patience: 0 }), t0 = sim.time;
  r.active!.remaining += limit;
  while (r.active && sim.time - t0 < limit) {
    sim.setInput(0, d.drive(sim.karts[0], sim, 1 / 120));
    sim.step();
  }
  if (r.active) { r.quit(); return null; }
  return r.last!.status === 'passed' ? r.last!.time : null;
}

function bench(rt: TrackRuntime, e: ErrandDef): Bench {
  const hint = rt.project({ x: e.start.x, y: e.start.y ?? 0, z: e.start.z }).s + 250;
  const pr = (p: P) => rt.project({ x: p.x, y: p.y ?? 0, z: p.z }, hint, rt.def.main?.id).s;
  const route = (a: P, b: P) => { const s = pr(a), d = rt.deltaS(s, pr(b)), n = Math.ceil(Math.abs(d) / 15); return Array.from({ length: Math.max(0, n - 1) }, (_, i) => rt.pointAt(s + (d * (i + 1)) / n)); };
  const k = e.objective.type;
  return { open: (x) => launch(rt, x).sim, path: k === 'claim' ? [] : coursePath(rt, e), half: e.theme === 'rail' ? 2 : 7, route, alt: trackOf(rt) && (k === 'reach' || k === 'chase' || e.theme === 'glide') ? onLine : undefined };
}

function record(e: ErrandDef, f: ErrandDef): Measured {
  const o = f.objective, sig = layoutSig(e);
  if (o.type === 'chase') return { sig, par: f.par!, chase: { lead: o.lead!, catches: o.catches!, burst: o.burst!, share: o.share!, speed: o.speed!, profile: o.profile!, gold: f.gold!, time: f.time } };
  if (o.type === 'stunts') return { sig, par: 0, target: o.target, gold: f.gold!, time: f.time };
  if (o.type === 'claim' || o.type === 'shadow') return { sig, par: f.par!, gold: f.gold!, time: f.time, ...(o.type === 'claim' && o.driver ? { rival: { speed: o.driver.speed, hold: o.driver.hold! } } : {}) };
  return { sig, par: f.par!, grip: f.grip ?? f.par!, ...(e.theme ? { time: f.time } : {}) };
}

export default async function ([out, mode, jpg, only]: string[]) {
  await loadWorld();
  const chart: CourseRow[] = [];
  const res: Record<string, unknown[]> = {}, table: Record<string, Measured> = only ? { ...MEASURED } : {};
  const all: (TrackDef | TrackRuntime)[] = [...FIXTURE_IDS.map((id) => trackFromCourse(fixtureCourse(id))), ...tracks.values()];
  for (const t of all) {
    if (only && ('def' in t ? t.def.id : t.id) !== only) continue;
    const rt = launch(t).sim.track;
    if (mode === 'missing') {
      const m = missingTargets(rt);
      res[rt.def.id] = m;
      if (m.length) { console.warn(`${rt.def.id}: ${m.length} errands without measured targets (${m.join(', ')}). Run tools/measure.ts - bake - ${rt.def.id}`); process.exitCode = 1; }
      continue;
    }
    const rough = rt.length > 300 && rt.def.layout !== 'open' ? contentAlong(rt, undefined, {}).errands!.filter((e) => e.estimated) : [];
    if (mode === 'bake') for (const e of rough) {
      const f = calibrate(e, bench(rt, e));
      if (!f) { console.error(e.id, 'undrivable'); continue; }
      MEASURED[e.id] = table[e.id] = record(e, f);
    }
    const est = new Map(rough.map((e) => [e.id, e.par]));
    for (const id of missingTargets(rt)) { console.error(`${id}: no measured target; rerun with bake`); process.exitCode = 1; }
    res[rt.def.id] = contentFor(rt).errands.filter((e) => est.has(e.id)).map((e) => {
      const x = { ...examine(e, bench(rt, e)), estimate: est.get(e.id) ?? null };
      chart.push({ ...x, track: rt.def.id });
      return x;
    });
    for (const x of res[rt.def.id]) console.log(JSON.stringify(x));
  }
  if (out && out !== '-') writeFileSync(out, JSON.stringify(res, null, 1));
  if (mode === 'bake') writeFileSync(only ? `${process.env.MEASURE_DIR ?? "."}/measured-${only}.json` : 'src/sim/race/modes/roam/measured.json', `{\n${Object.entries(table).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  if (jpg && jpg !== '-') writeFileSync(jpg, plotCourses(chart));
}
