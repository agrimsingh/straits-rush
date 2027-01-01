// Headless knockout runs: npm run headless -- src/sim/race/batch/knockout.ts --runs 100 --courses all --class standard --proxy mid --out out/knockout
// --proxy band:1 puts the stand-in at that point of each class's skill band.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tierSkill } from '../../ai/skill';
import { createRace } from '../../registry';
import { knockoutOf } from '../knockout';
import { finishRace, raceOf } from '../race';
import { CHARACTERS } from '../roster';
import type { TierId } from '../types';
import { parseArgs } from './batch';
import { Canvas, PALETTE, hex } from './canvas';
import { spearman } from './metrics';
import { pool, realTracks, runtimeFor } from './pool';
import { proxySkill } from './scenarios';

const SELF = 'src/sim/race/batch/knockout.ts';

interface Run {
  course: string; cls: string; seed: number; ok: boolean; time: number; laps: number;
  /** Seconds from the previous gate's first arrival to this one's. */
  legs: number[];
  /** Seconds between the last survivor and the first racer cut. */
  cutGap: number[];
  /** Places changed in the last 15 s before each gate, summed over racers. */
  lateSwaps: number[];
  respawns: number; hits: number; uses: number;
  /** Items spent in the last 8 s by racers in danger, and items they still held when cut. */
  spentLate: number; heldWhenCut: number; cutCount: number;
  skillRho: number; winnerGrid: number; proxyPlace: number; proxyOut: number; crests: number;
  trace?: number[][];
}

async function run(course: string, cls: string, seed: number, proxy: string, ko: object, trace: boolean): Promise<Run> {
  const field = Array.from({ length: 12 }, (_, i) => (i === 11 && proxy !== 'none' ? { proxy: true, skill: proxy.startsWith('band:') ? Math.min(100, tierSkill(cls as TierId, Number(proxy.slice(5)))) : proxySkill(proxy, cls) } : {}));
  const sim = createRace({ track: await runtimeFor(course), config: {
    mode: 'knockout', seed, speedClass: cls, items: true, skipCountdown: true,
    racers: field.map((_, i) => { const c = CHARACTERS[(i + seed) % 12]; return { racerId: c.id, kartId: c.favoredKarts[0], kind: 'ai' as const }; }),
    options: { field, timeLimit: 600, knockout: { watch: true, ...ko } },
  } });
  const race = raceOf(sim)!, K = knockoutOf(sim)!;
  const R: Run = { course, cls, seed, ok: false, time: 0, laps: race.laps, legs: [], cutGap: [], lateSwaps: [], respawns: 0, hits: 0, uses: 0, spentLate: 0, heldWhenCut: 0, cutCount: 0, skillRho: 0, winnerGrid: 0, proxyPlace: 0, proxyOut: -1, crests: 0 };
  const snap: (number[] | null)[] = K.gates.map(() => null), held = race.racers.map(() => 0), hist: number[][] = [];
  sim.on((e: any) => {
    if (e.type === 'respawn' && !race.racers[e.kart].out) R.respawns++;
    if (e.type === 'knockout:pass' && e.arrival === 1) R.legs.push(e.time - (e.gate ? K.racers[K.through[e.gate - 1][0]].times[e.gate - 1] : 0));
    if (e.type === 'knockout:cut') {
      const first = race.racers[e.out[0]];
      R.cutGap.push(first ? Math.max(0, K.gates[e.gate].dist - first.dist) / race.topSpeed : 0);
      const s = snap[e.gate];
      R.lateSwaps.push(s ? s.reduce((a, p, i) => a + (p ? Math.abs(p - race.racers[i].place) : 0), 0) / 2 : 0);
      for (const id of e.out) { R.cutCount++; R.heldWhenCut += held[id]; }
    }
  });
  while (!race.result && race.time < 610) {
    sim.step();
    for (const e of race.items.events) {
      if (e.type === 'hit') R.hits++;
      if (e.type === 'used') { R.uses++; const v = K.seat(e.racer); if (v.eta < 8 && v.margin < 1.5) R.spentLate++; }
    }
    if (sim.tick % 12) continue;
    sim.drainEvents();
    for (const it of race.items.racers) if (!race.racers[it.racer].out) held[it.racer] = (it.slots[0].id ? 1 : 0) + (it.slots[1].id ? 1 : 0);
    const g = K.current;
    if (g < K.gates.length && !snap[g] && K.racers[race.order[0]].eta < 15) snap[g] = race.racers.map((r) => (r.out ? 0 : r.place));
    if (trace && sim.tick % 120 === 0) hist.push(race.racers.map((r) => (r.out ? 0 : r.place)));
  }
  const res = race.result ?? finishRace(race);
  R.ok = res.rows[0] && !res.rows[0].estimated && K.current === K.gates.length && K.gates.every((g, i) => K.through[i].length === g.seats) && res.rows.every((r, i) => r.place === i + 1);
  R.time = res.rows[0].time;
  const lastG = K.gates.length - 1;
  if (K.through[lastG]?.length) R.legs.push(R.time - K.racers[K.through[lastG][0]].times[lastG]);
  R.skillRho = spearman(race.racers.map((r) => -(r.entrant.skill ?? 0)), race.racers.map((r) => r.place));
  R.winnerGrid = res.rows[0].racer + 1;
  R.crests = K.awards?.[0].crests ?? 0;
  if (proxy !== 'none') { R.proxyPlace = race.racers[11].place; R.proxyOut = K.racers[11].outAt; }
  if (trace) R.trace = hist;
  return R;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const mean = (a: number[]) => (a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : 0);
const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? r2((b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2) : 0; };

function sum(rs: Run[]) {
  const col = (f: (r: Run) => number[]) => Array.from({ length: Math.max(...rs.map((r) => f(r).length)) }, (_, i) => med(rs.flatMap((r) => (f(r)[i] === undefined ? [] : [f(r)[i]]))));
  const px = rs.filter((r) => r.proxyPlace);
  return {
    runs: rs.length, completed: rs.filter((r) => r.ok).length, time: med(rs.map((r) => r.time)), maxTime: r2(Math.max(...rs.map((r) => r.time))), ...(rs.every((r) => r.course === rs[0].course) && { laps: rs[0].laps }),
    legSeconds: col((r) => r.legs), cutGap: col((r) => r.cutGap), lateSwaps: col((r) => r.lateSwaps),
    respawnsPerRun: mean(rs.map((r) => r.respawns)), hitsPerRun: mean(rs.map((r) => r.hits)), usesPerRun: mean(rs.map((r) => r.uses)),
    spentLatePerRun: mean(rs.map((r) => r.spentLate)), heldWhenCut: r2(rs.reduce((a, r) => a + r.heldWhenCut, 0) / Math.max(1, rs.reduce((a, r) => a + r.cutCount, 0))),
    skillRho: mean(rs.map((r) => r.skillRho).filter(Number.isFinite)), winnerGrid: mean(rs.map((r) => r.winnerGrid)),
    crests: [1, 2, 3].map((c) => rs.filter((r) => r.crests === c).length),
    proxy: px.length ? { place: mean(px.map((r) => r.proxyPlace)), win: mean(px.map((r) => Number(r.proxyPlace === 1))), final: mean(px.map((r) => Number(r.proxyOut < 0))), outAtGate: [0, 1, 2].map((g) => px.filter((r) => r.proxyOut === g).length) } : null,
  };
}

function chart(rs: Run[]): Uint8Array {
  const cv = new Canvas(1600, 1000, hex('#14171c')), fg = hex('#e8eaed'), dim = hex('#8b939e'), grid = hex('#2c323b');
  cv.text('Last Train positions', 50, 36, 26, fg);
  cv.text(`${rs.length} runs / ${rs.filter((r) => r.ok).length} completed / lines end where a racer is cut`, 50, 80, 15, dim);
  rs.filter((r) => r.trace).slice(0, 6).forEach((r, i) => {
    const x0 = 50 + (i % 3) * 510, y0 = 150 + Math.floor(i / 3) * 420, W = 470, H = 340, t = r.trace!;
    cv.rect(x0, y0, W, H, grid, 0.5);
    cv.text(`${r.course} / ${r.cls} / ${Math.round(r.time)} s`, x0, y0 - 24, 14, dim);
    const X = (k: number) => x0 + 10 + (k / Math.max(1, t.length - 1)) * (W - 20), Y = (p: number) => y0 + 15 + ((p - 1) / 11) * (H - 30);
    let at = 0;
    r.legs.slice(0, -1).forEach((l) => { at += l; cv.line(X(at), y0, X(at), y0 + H, dim, 1.5, 0.6); });
    for (let k = 0; k < 12; k++) {
      const pts: [number, number][] = [];
      t.forEach((f, j) => { if (f[k]) pts.push([X(j), Y(f[k])]); });
      if (pts.length < 2) continue;
      cv.path(pts, k === 11 && r.proxyPlace ? hex('#ffffff') : PALETTE[k], k === 11 && r.proxyPlace ? 3.5 : 2);
      if (!t[t.length - 1][k]) cv.dot(pts[pts.length - 1][0], pts[pts.length - 1][1], 4, hex('#ff3b5c'));
    }
  });
  cv.text('White: stand-in player. Grey lines: first arrival at each gate', 50, 965, 14, dim);
  return cv.jpeg();
}

export default async function (argv: string[]) {
  const o = parseArgs(argv), n = Number(o.runs ?? 20), seed = Number(o.seed ?? 1), proxy = o.proxy ?? 'mid';
  const ids = !o.courses || o.courses === 'all' ? realTracks() : o.courses.split(','), classes = (o.class ?? 'standard').split(',');
  const ko = o.knockout ? JSON.parse(o.knockout) : {};
  const rs = await pool(SELF, argv, o, n, (i) => run(ids[i % ids.length], classes[Math.floor(i / ids.length) % classes.length], seed + i, proxy, ko, i < 6));
  if (!rs) return;
  const group = (f: (r: Run) => string) => Object.fromEntries([...new Set(rs.map(f))].map((k) => [k, sum(rs.filter((r) => f(r) === k))]));
  const m = { proxy, knockout: ko, all: sum(rs), byCourse: group((r) => r.course), byClass: group((r) => r.cls), failed: rs.filter((r) => !r.ok).map(({ trace: _t, ...r }) => r) };
  const dir = o.out ?? 'out/knockout';
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'metrics.json'), JSON.stringify(m, null, 1));
  writeFileSync(join(dir, 'runs.json'), JSON.stringify(rs.map(({ trace: _t, ...r }) => r)));
  writeFileSync(join(dir, 'knockout.jpg'), chart(rs));
  console.log(JSON.stringify(m, null, 1));
}
