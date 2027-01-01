// Handling check for one course: a parallel race batch plus targeted feature sweeps.
// npm run headless -- tools/handling/check-track.ts <track> [outdir] [--races=2] [--jobs=N] [--only=races|sweeps] [--reuse]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTrackRuntime, getTrackDef } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track';
import { loadWorld } from '../../src/sim/world';
import { sweep, type Case } from './lib/sweeps';

const CLASSES = ['relaxed', 'casual', 'standard', 'expert'];
const SELF = 'tools/handling/check-track.ts';
interface Rec { kind: string; tag: string; s: number; lat: number; x: number; z: number; route: string; who: string; v: number; sp: number; cls: string }
interface Race { cls: string; seed: number; who: string; counts: Record<string, number>; tries: Record<string, [number, number]>; recs: Rec[]; finish: { who: string; time: number | null; dist: number }[] }

function child(args: string[]): Promise<string> {
  return new Promise((res) => {
    const c = spawn(process.execPath, ['tools/eval/lib/node.mjs', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    c.stderr.on('data', (b) => (err += b));
    c.on('close', (code) => res(code ? `${args.join(' ')}\n${err.slice(0, 600)}` : ''));
  });
}

function clusters(recs: Rec[], width = 50) {
  const m = new Map<string, Rec[]>();
  for (const r of recs) { const key = `${r.route}:${Math.floor(r.s / width)}`; (m.get(key) ?? m.set(key, []).get(key)!).push(r); }
  return [...m.values()].sort((a, b) => b.length - a.length);
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function where(c: Rec[]) {
  const by: Record<string, number> = {};
  for (const r of c) by[r.cls] = (by[r.cls] ?? 0) + 1;
  const ai = c.filter((r) => r.who === 'ai').length, hit = c.filter((r) => r.tag.endsWith('*')).length;
  return `s ${Math.round(mean(c.map((r) => r.s)))}${c[0].route === 'main' ? '' : ' ' + c[0].route} lat ${mean(c.map((r) => r.lat)).toFixed(1)}: ${c.length} (ai ${ai}, noisy ${c.length - ai}, after hit ${hit}; ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ')})`;
}

export default async function main(args: string[]) {
  if (args[0] === '--sweep') { await loadWorld(); fs.writeFileSync(args[4], JSON.stringify(sweep(args[1], args[2], args[3]))); return; }
  const pos = args.filter((a) => !a.startsWith('--'));
  const opt = (k: string, d: string) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
  const track = pos[0];
  if (!track || !getTrackDef(track) || getTrackDef(track)!.id !== track) throw new Error(`unknown track '${track}'`);
  const dir = pos[1] ?? path.join(os.tmpdir(), 'check-' + track);
  fs.mkdirSync(dir, { recursive: true });
  const n = Number(opt('races', '2')), only = opt('only', ''), reuse = args.includes('--reuse');

  const jobs: { file: string; args: string[]; race: boolean }[] = [];
  for (const c of CLASSES) {
    if (only !== 'sweeps') for (let i = 0; i < n; i++) {
      const who = i % 2 ? 'mix' : 'ai', file = path.join(dir, `race-${c}-${i + 1}.json`);
      jobs.push({ file, race: true, args: ['tools/handling/trace-course.ts', track, c, String(i + 1), who, file, '1'] });
    }
    if (only !== 'races') for (const part of ['gain', 'features']) {
      const file = path.join(dir, `sweep-${c}-${part}.json`);
      jobs.push({ file, race: false, args: [SELF, '--sweep', track, c, part, file] });
    }
  }
  const todo = jobs.filter((j) => !reuse || !fs.existsSync(j.file));
  const errors: string[] = [];
  await Promise.all(Array.from({ length: Number(opt('jobs', String(Math.max(1, os.cpus().length)))) }, async () => {
    for (let j; (j = todo.shift());) { fs.rmSync(j.file, { force: true }); const e = await child(j.args); if (e) errors.push(e); }
  }));
  const read = (race: boolean) => jobs.filter((j) => j.race === race && fs.existsSync(j.file)).map((j) => JSON.parse(fs.readFileSync(j.file, 'utf8')));
  const races: Race[] = read(true), cases: Case[] = read(false).flat();

  const lines: string[] = [];
  let flags = 0, warns = 0;
  const say = (level: 'PASS' | 'WARN' | 'FLAG' | 'INFO', text: string, more: string[] = []) => {
    if (level === 'FLAG') flags++; if (level === 'WARN') warns++;
    lines.push(`${level}  ${text}`, ...more.map((m) => '        ' + m));
  };
  for (const e of errors) say('FLAG', 'job failed: ' + e);

  const recs = races.flatMap((r) => r.recs.map((x) => ({ ...x, cls: r.cls })));
  if (races.length) {
    const fin = races.flatMap((r) => r.finish), laps = fin.length;
    // The race closes on stragglers after a grace period; only those far behind count.
    const dnf = races.reduce((a, r) => { const far = Math.max(...r.finish.map((f) => f.dist)); return a + r.finish.filter((f) => f.time === null && f.dist < far * 0.85).length; }, 0);
    say(dnf ? 'FLAG' : 'PASS', `${races.length} races, ${laps} kart-laps, ${dnf} unfinished`);
    say('INFO', CLASSES.map((c) => `${c} ${mean(races.filter((r) => r.cls === c).flatMap((r) => r.finish.map((f) => f.time ?? NaN)).filter(Number.isFinite)).toFixed(1)} s`).join(', '));
    const of = (k: string) => recs.filter((r) => r.kind === k);
    const group = (label: string, L: Rec[], min: number, hard: number) => {
      const C = clusters(L).filter((c) => c.length >= min);
      say(C.some((c) => c.length >= hard) ? 'FLAG' : C.length ? 'WARN' : 'PASS', `${label}: ${L.length}`, C.slice(0, 6).map(where));
    };
    const per = (f: number) => Math.max(2, Math.round(laps * f));
    const clean = (L: Rec[]) => L.filter((r) => !r.tag.endsWith('*'));
    const falls = of('fall'), wedges = of('wedge');
    group('falls', clean(falls), 2, 3);
    if (falls.length > clean(falls).length) group('falls after a hit', falls.filter((r) => r.tag.endsWith('*')), per(0.03), per(0.08));
    group('wedges', wedges, 1, 2);
    group('wall hits', clean(of('wall')), per(0.05), per(0.1));
    group('wall hits after a hit', of('wall').filter((r) => r.tag.endsWith('*')), per(0.08), 1e9);
    group('awkward landings', clean(of('landing')).filter((r) => r.tag !== 'unauthored-air'), per(0.04), per(0.1));
    group('unexplained air', clean(of('landing')).filter((r) => r.tag === 'unauthored-air'), per(0.08), 1e9);
    group('jolts', clean(of('jolt')).filter((r) => !r.tag.includes('+')), 3, per(0.08));
    for (const kind of ['landing', 'jolt']) {
      const tags: Record<string, number> = {};
      for (const r of clean(of(kind))) tags[r.tag] = (tags[r.tag] ?? 0) + 1;
      const top = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (top.length) say('INFO', `${kind} kinds: ${top.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
    const T: Record<string, [number, number]> = {};
    for (const r of races) for (const [key, [a, b]] of Object.entries(r.tries)) {
      const i = key.indexOf(':'), g = (key.startsWith('ai:') ? 'ai ' : 'noisy ') + key.slice(i + 1);
      const q = (T[g] ??= [0, 0]); q[0] += a; q[1] += b;
    }
    const tries = Object.entries(T).filter(([k]) => k.includes('try:'));
    if (tries.length) {
      const low = tries.filter(([, [a, b]]) => b >= 5 && a / b < 0.6);
      say(low.length ? 'WARN' : 'PASS', 'ride entries in races: ' + tries.map(([k, [a, b]]) => `${k.replace('try:', '')} ${a}/${b}`).join(', '));
    }
    const used = Object.entries(T).filter(([k]) => / (branch|glide):/.test(k));
    if (used.length) say('INFO', 'used in races: ' + used.map(([k, [a]]) => `${k} ${a}`).join(', '));
  }

  const kinds = [...new Set(cases.map((c) => c.kind))];
  for (const kind of kinds) {
    const L = cases.filter((c) => c.kind === kind), bad = L.filter((c) => !c.ok);
    const ids = [...new Set(L.map((c) => c.id))];
    const detail = ids.flatMap((id) => {
      const I = L.filter((c) => c.id === id);
      if (kind === 'payoff') return [`${id}: gain ${I.map((c) => (c.data?.gain ?? NaN).toFixed(2)).join(' / ')} s`];
      if (kind === 'branch') return [`${id} ${[...new Set(I.map((c) => c.name))].map((nm) => `${nm} ${I.filter((c) => c.name === nm).map((c) => c.data?.gain?.toFixed(2)).join(' / ')}`).join('; ')} s (authored ${I[0].data?.authored})`];
      if (kind === 'rings') return [`${id}: ${I.reduce((a, c) => a + c.data!.hit, 0)}/${I.reduce((a, c) => a + c.data!.n, 0)} rings`];
      if (kind === 'rail' || kind === 'wall') return [`${id}: ${I.reduce((a, c) => a + c.data!.ok, 0)}/${I.reduce((a, c) => a + c.data!.n, 0)}`];
      return [];
    });
    say(bad.some((c) => !c.soft) ? 'FLAG' : bad.length ? 'WARN' : 'PASS', `${kind}: ${L.length - bad.length}/${L.length} ok`, [...detail, ...bad.map((c) => `! ${c.id} ${c.name} [${c.cls}] ${c.note}`)]);
  }
  const text = `${track}: ${flags ? `${flags} FLAG` : 'PASS'}${warns ? `, ${warns} WARN` : ''}\n${lines.join('\n')}\n`;
  fs.writeFileSync(path.join(dir, 'summary.txt'), text);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify({ track, flags, warns, cases, recs }));
  await loadWorld();
  const t = trackOf(createTrackRuntime(getTrackDef(track)!));
  if (t) fs.writeFileSync(path.join(dir, 'outline.json'), JSON.stringify({ paths: t.data.paths.map((p) => p.samples.filter((_, i) => i % 2 === 0).map((q) => [q.mainS, q.pos.x, q.pos.z, q.surface === 'water' ? 1 : q.mode === 'glide' ? 2 : 0])), sections: t.data.sections.map((s) => [s.name, s.s0]) }));
  console.log(text + `-> ${dir}`);
}
