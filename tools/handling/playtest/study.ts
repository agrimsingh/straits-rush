// npm run headless -- tools/handling/playtest/study.ts <expert|assist|stats> [--seeds N] [--out file.json] [--greybox module] [--only course]
// See README.md in this folder.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classSpec } from '../../../src/sim/kart/classes';
import { defaultTuning, type Tuning } from '../../../src/sim/kart/tuning';
import { buildGreybox } from '../../../src/tracks/greybox/layout';
import type { GreyboxTrack } from '../../../src/tracks/greybox/layout/types';
import { CONDITIONS, analyse, combos, conditionRun } from './balance';
import { DRIVERS, type DriverModel } from './driver';
import { mean, runOne, sd, summarise, type RunOpts, type RunResult, type Setup, type Summary } from './run';
import { SCENARIOS, buildLoop, type Course, type Edge } from './worlds';

let args: string[] = [];
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
/**
 * Compensation for an expert multiplier, interpolated from standard (1.0) to the v0 proposal at 1.5:
 * half boost gain and drift entry at 35% of top speed. `yawShare` is the share of the extra speed
 * given back as extra drift yaw (0 = none, 1 = same radius as standard). launchScale trims a little
 * of the extra carry that raised ramp lips add at speed.
 */
export function expertSetup(m: number, yawShare = 0.33): Setup {
  const f = (m - 1) / 0.5;
  const t = defaultTuning();
  const gap = t.hop.minDriftSpeedFrac - t.drift.minSpeedFrac;
  const entry = t.hop.minDriftSpeedFrac + (0.35 - t.hop.minDriftSpeedFrac) * f;
  return { speedScale: m, mods: { boostGain: r3(1 - 0.5 * f), launchScale: r3(1 - 0.15 * Math.max(0, m - 1)), yawScale: r3(1 + yawShare * (m - 1)), driftMinFrac: f > 0 ? r3(entry - gap) : 0 } };
}

interface Cell { key: Record<string, string | number>; opts: Omit<RunOpts, 'seed'>; seeds: number }

let greybox: Course | null = null;
async function loadGreybox() {
  // Defaults to the greybox in this checkout when it has real features.
  const gb = flag('greybox');
  let g: GreyboxTrack;
  if (gb) g = ((await import(/* @vite-ignore */ pathToFileURL(resolve(gb)).href)) as { buildGreybox: () => GreyboxTrack }).buildGreybox();
  else g = buildGreybox();
  if (!g.layout.features.length) return;
  const rb = g.layout.ribbons[0];
  greybox = { name: 'greybox', world: g.world, length: rb.length, closed: rb.closed, finish: rb.length - 10, start: g.world.poseAt!(1, 0), corners: 0 };
}

const courses = new Map<string, Course>();
const course = (name: string): Course => {
  let c = courses.get(name);
  if (!c) {
    const [n, e] = name.split(':');
    if (n === 'greybox') c = greybox!;
    else if (SCENARIOS[n]) c = SCENARIOS[n](e as Edge | undefined);
    else c = buildLoop(n as Parameters<typeof buildLoop>[0]);
    courses.set(name, c);
  }
  return c;
};

/** Lean on the assist: the skilled driver overdriving every drift toward the inside edge, hard and mildly. */
const leaner: DriverModel = { ...DRIVERS.skilled, name: 'leaner', pushRoom: 5, greedy: true, brake: false };
const edger: DriverModel = { ...leaner, name: 'edger', pushRoom: 3.2 };

function cells(study: string, seeds: number): Cell[] {
  const out: Cell[] = [];
  if (study === 'expert') {
    const names = ['corner', 'corner-wide', 's-bend', 'sweeper', 'corner:drop', 's-bend:drop', 'sweeper:drop', 'jump', 'jump-ballistic', 'jump-drop', 'balanced'];
    if (greybox) names.push('greybox');
    const setups: [string, Setup][] = [['100', expertSetup(1)]];
    for (const m of [1.25, 1.35, 1.5]) setups.push([String(Math.round(m * 100)), expertSetup(m)]);
    for (const m of [1.25, 1.35, 1.5]) setups.push([`${Math.round(m * 100)}-noyaw`, expertSetup(m, 0)]);
    for (const [label, setup] of setups) for (const n of names) {
      if (label.endsWith('noyaw') && n.startsWith('jump')) continue;
      for (const d of ['skilled', 'average']) {
        const long = n === 'balanced' || n === 'greybox';
        out.push({ key: { setup: label, mult: setup.speedScale, course: n, driver: d }, opts: { course: course(n), driver: DRIVERS[d], setup, startJitter: true }, seeds: long ? Math.max(4, seeds >> 2) : seeds });
      }
    }
  } else if (study === 'assist') {
    const capped: Tuning = defaultTuning();
    capped.drift.assistMaxLevel = 2;
    const open: Tuning = defaultTuning();
    open.drift.assistMaxLevel = 3;
    const half: Tuning = defaultTuning();
    half.drift.assistMaxLevel = 3;
    half.assist.strength = 0.5;
    const modes: [string, boolean, Tuning][] = [['off', false, open], ['capped', true, capped], ['uncapped', true, open], ['half-strength', true, half]];
    for (const n of ['balanced', 'carousel', 'technical', ...(greybox ? ['greybox'] : [])])
      for (const d of [DRIVERS.novice, DRIVERS.average, DRIVERS.skilled, edger, leaner])
        for (const [mode, assist, tuning] of modes)
          out.push({ key: { course: n, driver: d.name, mode }, opts: { course: course(n), driver: d, setup: classSpec('standard'), assist, tuning, startJitter: true }, seeds });
  } else if (study === 'stats') {
    const conds = [...CONDITIONS];
    if (greybox) conds.push({ name: 'greybox', course: 'greybox', driver: DRIVERS.reference, hitsAt: [0.5] });
    for (const c of combos()) for (const q of conds)
      out.push({ key: { course: q.name, racer: c.racer, kart: c.kart }, opts: { ...conditionRun(q, course(q.course), c.stats), setup: classSpec('standard') }, seeds });
  }
  return out;
}

interface Row extends Summary { key: Cell['key']; times: number[] }
const SELF = 'tools/handling/playtest/study.ts';
const launcher = () => (existsSync('scripts/headless.mjs') ? ['scripts/headless.mjs', SELF] : [...process.execArgv, resolve(SELF)]);

export default async function main(a: string[] = []) {
  args = a;
  await loadGreybox();
  const study = args[0] ?? 'expert';
  const seeds = Number(flag('seeds') ?? (study === 'stats' ? 4 : 40));
  const only = flag('only');
  const all = cells(study, seeds).filter((c) => !only || c.key.course === only);
  const shard = flag('shard');
  const runCell = (c: Cell): Row => {
    const rs: RunResult[] = [];
    for (let i = 1; i <= c.seeds; i++) rs.push(runOne({ ...c.opts, seed: i }));
    return { key: c.key, ...summarise(rs), times: rs.map((r) => r3(r.time)) };
  };
  if (shard) {
    const [i, n] = shard.split('/').map(Number);
    const res = all.map((c, j) => [j, c] as const).filter(([j]) => j % n === i).map(([j, c]) => [j, runCell(c)]);
    process.stdout.write(JSON.stringify(res));
    return;
  }
  const n = Math.max(1, cpus().length - 1);
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => new Promise<[number, Row][]>((ok, bad) => {
    const ch = spawn(process.execPath, [...launcher(), ...args, '--shard', `${i}/${n}`]);
    let buf = '';
    ch.stdout.on('data', (d) => (buf += d));
    ch.stderr.pipe(process.stderr);
    ch.on('close', (code) => (code ? bad(new Error(`shard ${i} failed`)) : ok(JSON.parse(buf))));
  })));
  const rows = parts.flat().sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  const file = flag('out');
  if (file) writeFileSync(file, JSON.stringify(rows));
  report(study, rows);
}

const f = (v: number, d = 2) => v.toFixed(d);
function table(head: string[], body: (string | number)[][]) {
  console.log(`| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|`);
  for (const b of body) console.log(`| ${b.join(' | ')} |`);
  console.log();
}

function report(study: string, rows: Row[]) {
  const H = ['Time s', 'Drift brake s', 'Wall hits', 'Off-road s', 'Falls', 'Avg tier'];
  const M = (r: Row) => [f(r.time), f(r.brake), f(r.wallHits), f(r.offroad), f(r.falls), f(r.tier)];
  if (study === 'expert') {
    for (const d of ['skilled', 'average']) {
      console.log(`### ${d} driver\n`);
      const cs = [...new Set(rows.map((r) => r.key.course))];
      table(['Course', 'Setup', ...H, 'Min line r m', 'Jump m (p5–p95 width)'], cs.flatMap((c) => rows.filter((r) => r.key.course === c && r.key.driver === d)
        .map((r) => [c, r.key.setup, ...M(r), r.radius ? f(r.radius, 1) : '', r.jumpMean ? `${f(r.jumpMean, 1)} (${f(r.jumpSpread, 1)})` : ''])));
    }
  } else if (study === 'stats') {
    const conds = [...new Set(rows.map((r) => r.key.course))];
    const names = [...new Set(rows.map((r) => `${r.key.racer} / ${r.key.kart}`))];
    const b = analyse(names.map((_, i) => conds.map((_, j) => rows[i * conds.length + j].time)));
    const pc = (v: number) => f((v - 1) * 100);
    console.log(`Best-to-worst spread of mean lap time: ${f(b.spread * 100)}%. One combo wins every condition: ${b.sweep ? 'yes' : 'no'}.\n`);
    conds.forEach((c, j) => console.log(`- ${c}: ${names[b.winners[j]]}`));
    console.log('\n% versus the mean of all combos, negative is faster.\n');
    table(['Combo', 'Mean', ...conds.map(String)], names.map((_, i) => i).sort((x, y) => b.avg[x] - b.avg[y]).map((i) => [names[i], pc(b.avg[i]), ...b.rel[i].map(pc)]));
  } else if (study === 'stats') {
    const conds = [...new Set(rows.map((r) => r.key.course))];
    const names = [...new Set(rows.map((r) => `${r.key.racer} / ${r.key.kart}`))];
    const b = analyse(names.map((_, i) => conds.map((_, j) => rows[i * conds.length + j].time)));
    const pc = (v: number) => f((v - 1) * 100);
    console.log(`Best-to-worst spread of mean lap time: ${f(b.spread * 100)}%. One combo wins every condition: ${b.sweep ? 'yes' : 'no'}.\n`);
    conds.forEach((c, j) => console.log(`- ${c}: ${names[b.winners[j]]}`));
    console.log('\n% versus the mean of all combos, negative is faster.\n');
    table(['Combo', 'Mean', ...conds.map(String)], names.map((_, i) => i).sort((x, y) => b.avg[x] - b.avg[y]).map((i) => [names[i], pc(b.avg[i]), ...b.rel[i].map(pc)]));
  } else if (study === 'assist') {
    table(['Course', 'Driver', 'Assist', ...H, 'Tier 3s', 'Assist on s', 'Δ vs off s (±95%)', 'Δ vs skilled off s'], rows.map((r) => {
      const same = (d: unknown) => rows.find((q) => q.key.course === r.key.course && q.key.driver === d && q.key.mode === 'off')!;
      const diff = r.times.map((x, i) => x - same(r.key.driver).times[i]);
      return [r.key.course, r.key.driver, r.key.mode, ...M(r), f(r.tier3), f(r.assist, 1), `${f(mean(diff))} ± ${f((1.96 * sd(diff)) / Math.sqrt(diff.length))}`, f(r.time - same('skilled').time)];
    }));
  }
}
if (process.argv[1]?.endsWith(SELF)) await main(process.argv.slice(2));
