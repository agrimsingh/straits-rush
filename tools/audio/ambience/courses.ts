// Snapshot compiled courses for the placement generator.
// npm run headless -- tools/audio/ambience/courses.ts [out.json] [extra-spec.json ...]
// Extra specs (e.g. from unmerged branches) never replace a track that is already registered.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getTrack, listSpecs } from '../../../src/tracks/registry';
import { compileTrack } from '../../../src/sim/track/track';
import type { TrackData, Vec3 } from '../../../src/sim/track/types';
import { loadWorld } from '../../../src/sim/world';

const r1 = (v: number) => Math.round(v);
const xyz = (p: Vec3) => [r1(p.x), r1(p.y), r1(p.z)];

function snap(d: TrackData, source: string) {
  const main = d.paths[0];
  const step = Math.max(1, Math.round(20 / main.spacing));
  const line: unknown[] = [];
  main.samples.forEach((s, i) => {
    const prev = main.samples[i - 1];
    if (i % step && prev && prev.kind === s.kind && prev.mode === s.mode && i !== main.samples.length - 1) return;
    line.push([...xyz(s.pos), r1(s.s), s.kind, r1(s.halfWidth), s.style || '']);
  });
  const crowd: number[][] = [];
  for (const g of d.spectators) {
    let last: Vec3 | null = null;
    for (const p of g.points) {
      if (last && Math.hypot(p.x - last.x, p.z - last.z) < 60) continue;
      if (crowd.some((c) => Math.hypot(c[0] - p.x, c[2] - p.z) < 70)) continue;
      last = p;
      crowd.push([...xyz(p), g.points.length]);
    }
  }
  const covered: unknown[] = [];
  for (const p of d.paths) {
    let last = -1e9;
    for (const s of p.samples) {
      const roof = s.kind === 'interior' || /tunnel|hall|concourse|five-foot|arcade|covered|underpass/i.test(s.style || '');
      if (!roof || s.overlap || s.s - last < 30) continue;
      last = s.s;
      covered.push([...xyz(s.pos), s.kind, s.style || '', p.id]);
    }
  }
  const corners = d.corners.filter((c) => c.path === 0 && c.turnDeg > 50).map((c) => {
    const s = main.samples[Math.floor(c.apex / main.spacing) % main.samples.length];
    return [...xyz(s.pos), r1(s.s)];
  });
  return {
    id: d.id, source, closed: d.closed, hour: d.timeOfDay, weather: d.weather, length: r1(d.length), finishS: r1(d.finishS),
    line, crowd, covered, corners,
    sections: d.sections.filter((s) => s.path === 0).map((s) => [s.name, r1(s.s0), r1(s.s1), s.tag || '']),
    branches: d.paths.slice(1).map((p) => [p.id, ...p.samples.filter((_, i) => i % (step * 2) === 0).map((s) => xyz(s.pos))]),
  };
}

export default async function main(args: string[]) {
  const out = args[0] ?? 'tools/audio/ambience/courses.json';
  await loadWorld();
  const all: Record<string, ReturnType<typeof snap>> = {};
  if (existsSync(out)) for (const c of JSON.parse(readFileSync(out, 'utf8'))) all[c.id] = c;
  const live = new Set<string>();
  for (const s of listSpecs()) {
    if (s.inCity === false) continue;
    const t = getTrack(s.id);
    if (t) { all[s.id] = snap(t.data, 'main'); live.add(s.id); }
  }
  for (const f of args.slice(1)) {
    const spec = JSON.parse(readFileSync(f, 'utf8'));
    if (live.has(spec.id)) continue;
    try { all[spec.id] = snap(compileTrack(spec).data, 'draft'); } catch (e) { console.warn('skip', f, String(e)); }
  }
  writeFileSync(out, '[\n' + Object.keys(all).sort().map((k) => JSON.stringify(all[k])).join(',\n') + '\n]\n');
  for (const c of Object.values(all)) console.log(c.id, c.source, c.hour, c.line.length, 'crowd', c.crowd.length, 'covered', c.covered.length);
}
