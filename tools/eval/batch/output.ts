import fs from 'node:fs';
import path from 'node:path';
import { writeOut } from '../lib/args';
import { encodePng } from '../lib/png';
import { summarize, summarizeItems, type ItemSummary, type TrackAcc, type TrackSummary } from './aggregate';
import { renderCharts, renderMaps } from './charts';
import { checkGates, type Gate, type GateResult } from './gates';
import { r1, r2, r3, type RunOptions } from './model';
import { renderReport } from './report';
import { sum } from './stats';

export interface Summary {
  tool: 'eval-batch';
  version: 1;
  settings: { tracks: string[]; races: number; seed: number | string; karts: number | null; config: Record<string, any>; run: RunOptions; overtakes: string };
  overall: { races: number; crashes: number; finishRate: number; dnfRate: number };
  gates: { pass: boolean; results: GateResult[] };
  tracks: TrackSummary[];
  items: ItemSummary;
  perf: { workers: number; wallSeconds: number; racesPerMinute: number; realtimeFactor: number; perWorkerRealtimeFactor: number };
  /** Commit of the checkout, when known. */
  commit?: string;
  images?: Record<string, Record<string, string>>;
}

export const safeName = (id: string) => id.replace(/[^a-zA-Z0-9._-]+/g, '').replace(/^\W+/, '') || 'track';

export function buildSummary(accs: TrackAcc[], settings: Summary['settings'], gates: Gate[], perf: { workers: number; wallSeconds: number }): Summary {
  const o = { ...settings.run, overtakes: settings.overtakes };
  const tracks = accs.map((a) => summarize(a, o));
  const races = sum(tracks.map((t) => t.races)), crashes = sum(tracks.map((t) => t.crashes));
  const entries = (t: TrackSummary) => t.races * (t.karts || 1);
  const finishRate = races ? sum(tracks.map((t) => t.finishRate * entries(t))) / sum(tracks.map(entries)) : 0;
  const recs = accs.flatMap((a) => a.sortedResults().map((r) => r.record)).filter((r) => r.end !== 'crash');
  const results = checkGates(gates, tracks);
  const saved = new Map(accs.map((a) => [a.id, a.saved]));
  const sim = sum(tracks.map((t) => t.speed.simSeconds)), cpu = sum(tracks.map((t) => t.speed.cpuSeconds)), w = perf.wallSeconds || 1e-3;
  return {
    tool: 'eval-batch', version: 1, settings,
    overall: { races, crashes, finishRate: r3(finishRate), dnfRate: r3(1 - finishRate) },
    gates: { pass: results.every((g) => g.pass), results },
    tracks,
    items: summarizeItems(recs, Math.max(0, ...tracks.map((t) => t.karts)), accs.flatMap((a) => a.info?.hazards ?? []), settings.run.itemWindow, (run, r) => saved.get(r.track)?.(run) ?? null),
    perf: { workers: perf.workers, wallSeconds: r2(w), racesPerMinute: r1(((races - crashes) / w) * 60), realtimeFactor: r1(sim / w), perWorkerRealtimeFactor: cpu ? r1(sim / cpu) : 0 },
  };
}

export function writeOutputs(dir: string, s: Summary, accs: TrackAcc[], images = true) {
  fs.mkdirSync(dir, { recursive: true });
  // Drop images of an earlier run so the folder matches summary.json.
  const prev = path.join(dir, 'summary.json');
  try {
    const old = JSON.parse(fs.readFileSync(prev, 'utf8')) as Summary;
    if (old.tool === 'eval-batch') for (const m of Object.values(old.images ?? {})) for (const f of Object.values(m)) if (!f.includes('..') && f.endsWith('.png')) fs.rmSync(path.join(dir, f), { force: true });
  } catch { /* first run */ }
  s.images = {};
  if (images) accs.forEach((a, i) => {
    const t = s.tracks[i];
    if (!a.info || !t.completed) return;
    const map: Record<string, string> = (s.images![t.id] = {});
    for (const [name, img] of Object.entries({ ...renderMaps(a, t), ...renderCharts(t) })) {
      map[name] = `${safeName(t.id)}-${name}.png`;
      writeOut(path.join(dir, map[name]), encodePng(img));
    }
  });
  const fd = fs.openSync(path.join(dir, 'races.jsonl'), 'w');
  try { for (const a of accs) for (const r of a.sortedResults()) fs.writeSync(fd, JSON.stringify(r.record) + '\n'); } finally { fs.closeSync(fd); }
  writeOut(prev, s);
  writeOut(path.join(dir, 'report.md'), renderReport(s));
}
