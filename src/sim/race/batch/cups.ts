// Whole simulated cups: npm run headless -- src/sim/race/batch/cups.ts --cups 16 --class standard --proxy mid,ace --out out/cups
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRace, tracks } from '../../registry';
import { assembleCups, contest, crestThresholds, isCupDone, loadCup, nextCupRace, recordCupResult, serializeCup, standings, startCup, type CupDef, type CupState } from '../cup';
import { finishRace, raceOf } from '../race';
import { CHARACTERS } from '../roster';
import { parseArgs } from './batch';
import { Canvas, PALETTE, hex } from './canvas';
import { pool, realTracks, runtimeFor } from './pool';
import { proxySkill } from './scenarios';

const SELF = 'src/sim/race/batch/cups.ts';

async function playCup(cup: CupDef, cls: string, seed: number, proxy: string, extra: Record<string, unknown>): Promise<CupState> {
  const me = CHARACTERS[seed % 12];
  let s = startCup(cup, proxy === 'none' ? [] : [{ racerId: me.id, kartId: me.favoredKarts[0] }], { classId: cls, seed });
  while (!isCupDone(s)) {
    const n = nextCupRace(s, undefined, { skipCountdown: true, options: { timeLimit: 400, ...extra } })!;
    const cfg = n.config;
    cfg.racers = cfg.racers!.map((r, i) => {
      if (r.kind !== 'player') return r;
      Object.assign(cfg.options!.field[i], { proxy: true, skill: proxySkill(proxy, cls) });
      return { ...r, kind: 'ai' as const };
    });
    const sim = createRace({ track: await runtimeFor(n.track), config: cfg });
    const race = raceOf(sim)!;
    while (!race.result && race.time < 420) { sim.step(60); sim.drainEvents(); }
    s = loadCup(serializeCup(recordCupResult(s, race.result ?? finishRace(race))))!;
  }
  return s;
}

const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) / 100 : 0);
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2 : 0; };

export function summarize(cups: CupState[]) {
  const N = cups[0].cup.trackIds.length, rows = cups.map((s) => {
    const t = standings(s), pre = contest(s, N - 1);
    const leaders = Array.from({ length: N }, (_, i) => contest(s, i + 1).alive[0]);
    const decidedAt = leaders.findIndex((_, i) => contest(s, i + 1).decided) + 1;
    const before = standings({ ...s, results: s.results.slice(0, -1) });
    const me = t.find((r) => r.member.human);
    return {
      seed: s.seed, champion: t[0].member.role || 'player', points: t[0].points, margin: t[0].points - t[1].points, leadBefore: pre.lead, aliveBefore: pre.alive.length,
      closeBefore: before.filter((r) => before[0].points - r.points <= 5).length,
      decidedAt, leadChanges: leaders.filter((l, i) => i > 0 && l !== leaders[i - 1]).length, upset: leaders[N - 2] !== leaders[N - 1],
      winners: new Set(s.results.map((r) => r.finishes[0].member)).size, tie: t[0].tieBreak?.by ?? null,
      player: me && { rank: me.rank, points: me.points, crests: me.crests, places: me.places },
    };
  });
  const by = (k: string) => rows.filter((r) => r.champion === k).length;
  const roles: Record<string, number> = {};
  for (const role of ['contender', 'chaser', 'midfield', 'tail']) roles[role] = mean(cups.flatMap((s) => standings(s).filter((r) => r.member.role === role).map((r) => r.rank)));
  const pl = rows.flatMap((r) => (r.player ? [r.player] : []));
  return {
    cup: cups[0].cup, classId: cups[0].classId, cups: cups.length, crestThresholds: crestThresholds(cups[0].cup),
    winnerTimes: cups[0].cup.trackIds.map((id, i) => ({ id, median: median(cups.map((s) => s.results[i].finishes[0].time)), estimated: cups.reduce((a, s) => a + s.results[i].finishes.filter((f) => f.estimated).length, 0) })),
    championPoints: median(rows.map((r) => r.points)), margin: median(rows.map((r) => r.margin)), marginMax: Math.max(...rows.map((r) => r.margin)),
    openAtFinale: mean(rows.map((r) => Number(r.decidedAt === N))), aliveBeforeFinale: mean(rows.map((r) => r.aliveBefore)), within5BeforeFinale: mean(rows.map((r) => r.closeBefore)),
    leadBeforeFinale: median(rows.map((r) => r.leadBefore)), changedInFinale: mean(rows.map((r) => Number(r.upset))), leadChanges: mean(rows.map((r) => r.leadChanges)),
    distinctWinners: mean(rows.map((r) => r.winners)), ties: rows.filter((r) => r.tie).length,
    champions: { player: by('player'), contender: by('contender'), chaser: by('chaser'), midfield: by('midfield'), tail: by('tail') }, meanRankByRole: roles,
    player: pl.length ? { rank: mean(pl.map((p) => p.rank)), points: median(pl.map((p) => p.points)), win: mean(pl.map((p) => Number(p.rank === 1))), podium: mean(pl.map((p) => Number(p.rank <= 3))), crest1: mean(pl.map((p) => Number(p.crests >= 1))), crest3: mean(pl.map((p) => Number(p.crests === 3))) } : null,
    rows,
  };
}

function chart(cups: CupState[], m: ReturnType<typeof summarize>): Uint8Array {
  const cv = new Canvas(1600, 1000, hex('#14171c')), fg = hex('#e8eaed'), dim = hex('#8b939e'), grid = hex('#2c323b'), hi = hex('#ffae1a');
  cv.text('Cup championships', 50, 36, 26, fg);
  cv.text(`${m.cup.name} / ${m.classId} / ${m.cups} cups / open at finale ${Math.round(m.openAtFinale * 100)}% / median margin ${m.margin} pts`, 50, 80, 15, dim);
  const N = m.cup.trackIds.length;
  cups.slice(0, 8).forEach((s, i) => {
    const x0 = 50 + (i % 4) * 385, y0 = 140 + Math.floor(i / 4) * 420, W = 340, H = 340;
    cv.rect(x0, y0, W, H, grid, 0.5);
    const X = (k: number) => x0 + 15 + (k / N) * (W - 30), Y = (p: number) => y0 + H - 15 - (p / (15 * N)) * (H - 30);
    for (let k = 1; k <= N; k++) cv.line(X(k), y0, X(k), y0 + H, grid, 1);
    const t = standings(s);
    [...t].reverse().forEach((r) => {
      let sum = 0;
      const pts: [number, number][] = [[X(0), Y(0)], ...r.places.map((p, k): [number, number] => [X(k + 1), Y((sum += s.points[p - 1]))])];
      cv.path(pts, r.member.human ? hi : PALETTE[r.rank - 1], r.member.human || r.rank === 1 ? 3.5 : 1.5, r.rank <= 5 || r.member.human ? 1 : 0.4);
    });
    cv.text(`cup ${i + 1}: ${t[0].points} pts, +${m.rows[i].margin}`, x0, y0 + H + 12, 14, dim);
  });
  cv.text('Points after each race. Yellow: stand-in player', 50, 965, 14, dim);
  return cv.jpeg();
}

export default async function (argv: string[]) {
  const o = parseArgs(argv), n = Number(o.cups ?? 8), cls = o.class ?? 'standard', proxy = o.proxy ?? 'mid', seed = Number(o.seed ?? 1);
  const ids = o.tracks ? o.tracks.split(',') : realTracks();
  const [cup] = assembleCups(ids.map((id) => { const d = tracks.get(id); return d ? { id, cup: d.cup, layout: d.layout, order: d.params?.order, params: d.params } : id; }), { minSize: 1 });
  const extra = o.options ? JSON.parse(o.options) : {};
  const proxies = proxy.split(',');
  const all = await pool(SELF, argv, o, n * proxies.length, (i) => playCup(cup, cls, seed + (i % n), proxies[Math.floor(i / n)], extra));
  if (!all) return;
  proxies.forEach((proxy, g) => {
  const cups = all.slice(g * n, g * n + n), m = summarize(cups), base = o.out ?? `out/cups-${cls}-${proxy}`;
  const dir = proxies.length > 1 ? join(base, proxy) : base;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'metrics.json'), JSON.stringify({ proxy, ...m }, null, 1));
  writeFileSync(join(dir, 'cups.json'), JSON.stringify(cups));
  writeFileSync(join(dir, 'cups.jpg'), chart(cups, m));
  const { rows: _r, ...brief } = m;
  console.log(JSON.stringify(brief, null, 1));
  });
}
