// npm run headless -- tools/trackeditor/sim/export.ts <track.json | track-id | all>... [--out file.json] [--step 10] [--flat]
// Writes compiled centrelines, sections and branches as JSON (stdout without --out).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { tracks } from '../../../src/sim/registry';
import { defineTrack, specOf, trackOf, type Track, type TrackData } from '../../../src/sim/track';
import { loadWorld } from '../../../src/sim/world';

const r1 = (v: number) => Math.round(v * 10) / 10;
type Path = TrackData['paths'][number];

function line(p: Path, step: number): number[][] {
  const S = p.samples, n = Math.max(1, Math.round(step / p.spacing)), out: number[][] = [];
  const add = (i: number) => out.push([r1(S[i].pos.x), r1(S[i].pos.y), r1(S[i].pos.z)]);
  for (let i = 0; i < S.length; i += n) add(i);
  if (!p.closed && (S.length - 1) % n) add(S.length - 1);
  return out;
}

export function exportTrack(t: Track, step = 10) {
  const d = t.data, main = d.paths[0], b = d.bounds;
  const start = t.poseAt(0, d.startS);
  // Runs of one kind along the main path.
  const kinds: { kind: string; fromM: number; toM: number; widthM: number }[] = [];
  main.samples.forEach((m, i) => {
    const last = kinds[kinds.length - 1], end = Math.min(d.length, (i + 1) * main.spacing);
    if (last && last.kind === m.kind) last.toM = r1(end);
    else kinds.push({ kind: m.kind, fromM: r1(m.s), toM: r1(end), widthM: r1(m.halfWidth * 2) });
  });
  return {
    id: d.id, identityId: d.identityId, name: d.name, area: d.area, version: d.version, closed: d.closed, laps: d.laps,
    lengthM: r1(d.length), lapLengthM: r1(d.lapLength), startS: r1(d.startS), finishS: r1(d.finishS),
    timeOfDay: d.timeOfDay, color: d.accent,
    start: { x: r1(start.x), y: r1(start.y), z: r1(start.z), bearingDeg: Math.round((((-start.heading * 180) / Math.PI) % 360 + 360) % 360) % 360 },
    bounds: { minX: r1(b.minX), minY: r1(b.minY), minZ: r1(b.minZ), maxX: r1(b.maxX), maxY: r1(b.maxY), maxZ: r1(b.maxZ) },
    centreline: line(main, step),
    sections: d.sections.map((s) => ({ id: s.id, name: s.name, tag: s.tag, path: d.paths[s.path].id, fromM: r1(s.s0), toM: r1(s.s1) })),
    kinds,
    branches: d.paths.slice(1).map((p) => {
      const q = p.branch!;
      return { id: p.id, name: q.name, kind: q.kind, parent: d.paths[q.parent].id, fromM: r1(q.mainSplitS), toM: r1(q.mainMergeS), lengthM: r1(p.length), needsBoost: q.needsBoost, timeGain: q.timeGain, hidden: q.hidden, points: line(p, step) };
    }),
  };
}

export default async function main(args: string[]) {
  const opt: Record<string, string> = {}, targets: string[] = [];
  let flat = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--flat') flat = true;
    else if (args[i] === '--out' || args[i] === '--step') opt[args[i].slice(2)] = args[++i];
    else targets.push(args[i]);
  }
  if (!targets.length) throw new Error('usage: export.ts <track.json | track-id | all>... [--out file.json] [--step 10] [--flat]');
  if (!flat) await loadWorld();
  const step = Math.max(1, Number(opt.step ?? 10));
  const defs = targets.flatMap((a) => {
    if (a === 'all') return [...tracks.values()].filter((d) => specOf(d));
    if (existsSync(a)) return [defineTrack(JSON.parse(readFileSync(a, 'utf8')))];
    const d = tracks.get(a);
    if (!d || !specOf(d)) throw new Error(`unknown track "${a}"`);
    return [d];
  });
  const json = JSON.stringify({ schema: 'tracks.export', version: 1, frame: 'world-xyz', units: 'metres', stepM: step, notes: 'points are [x,y,z] in driving order; closed loops do not repeat the first point', tracks: defs.map((d) => exportTrack(trackOf(d)!, step)) });
  if (!opt.out) { console.log(json); return; }
  mkdirSync(dirname(opt.out), { recursive: true });
  writeFileSync(opt.out, json);
  console.log(`wrote ${defs.length} track(s) to ${opt.out}`);
}
