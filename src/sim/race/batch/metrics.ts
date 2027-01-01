// Aggregates race records. `metrics` is deterministic; timing lives separately in `cpu`.
import type { Incident, ItemCount, RaceRecord, RacerRecord, RouteUse } from './runner';

const rd = (v: number, d = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const mean = (a: number[]) => (a.length ? sum(a) / a.length : NaN);
function pct(a: number[], p: number) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo);
}
export function stats(a: number[]) {
  const m = mean(a);
  return { n: a.length, mean: rd(m), sd: rd(Math.sqrt(mean(a.map((v) => (v - m) ** 2)))), min: rd(pct(a, 0)), p05: rd(pct(a, 0.05)), median: rd(pct(a, 0.5)), p95: rd(pct(a, 0.95)), max: rd(pct(a, 1)) };
}

function ranks(a: number[]) {
  const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = a.map(() => 0);
  for (let i = 0; i < o.length;) {
    let j = i;
    while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++;
    for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
}
export function spearman(a: number[], b: number[]): number {
  const x = ranks(a), y = ranks(b), mx = mean(x), my = mean(y);
  let c = 0, vx = 0, vy = 0;
  for (let i = 0; i < x.length; i++) { c += (x[i] - mx) * (y[i] - my); vx += (x[i] - mx) ** 2; vy += (y[i] - my) ** 2; }
  return vx && vy ? c / Math.sqrt(vx * vy) : NaN;
}

/** Add counts per key in sorted key order. */
function merge<T>(list: Record<string, T>[]): [string, any][] {
  const out: Record<string, any> = {};
  for (const rec of list) for (const [k, v] of Object.entries(rec)) {
    const o = (out[k] ??= {});
    for (const [f, n] of Object.entries(v as any)) o[f] = (o[f] ?? 0) + (n as number);
  }
  return Object.keys(out).sort().map((k) => [k, out[k]]);
}

function hotspots(inc: Incident[], racers: number, bin = 40) {
  const bins = new Map<number, Incident[]>();
  for (const i of inc) { const b = Math.floor(i.s / bin); (bins.get(b) ?? bins.set(b, []).get(b)!).push(i); }
  return [...bins].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]).slice(0, 10)
    .map(([b, l]) => ({ s: b * bin + bin / 2, count: l.length, perRacer: rd(l.length / racers, 4), x: rd(mean(l.map((i) => i.x)), 1), z: rd(mean(l.map((i) => i.z)), 1) }));
}

export function aggregate(records: RaceRecord[]) {
  const recs = [...records].sort((a, b) => a.index - b.index);
  const all = recs.flatMap((r) => r.racers), N = all.length;
  const per = (f: (r: RacerRecord) => number) => all.map(f);
  const race = (f: (r: RaceRecord) => number) => recs.map(f);
  const inc = recs.flatMap((r) => r.incidents);
  const of = (t: Incident['type']) => inc.filter((i) => i.type === t);
  const gap1: number[] = [], gapN: number[] = [], gapPct: number[] = [];
  for (const r of recs) {
    const ts = r.racers.filter((x) => x.finished).map((x) => x.time).sort((a, b) => a - b);
    if (ts.length > 1) gap1.push(ts[1] - ts[0]);
    if (ts.length > 1 && ts.length === r.racers.length) { gapN.push(ts[ts.length - 1] - ts[0]); gapPct.push((100 * (ts[ts.length - 1] - ts[0])) / ts[0]); }
  }
  const finite = (a: number[]) => a.filter(Number.isFinite);
  const gridRho = finite(race((r) => spearman(r.racers.map((x) => x.grid), r.racers.map((x) => x.place))));
  const skillRho = finite(race((r) => (r.racers.every((x) => x.skill !== null) ? spearman(r.racers.map((x) => -x.skill!), r.racers.map((x) => x.place)) : NaN)));
  const K = recs[0]?.racers.length ?? 0, third = Math.max(1, Math.round(K / 3));
  const best = recs.filter((r) => r.racers.every((x) => x.skill !== null) && r.racers.some((x) => x.skill !== r.racers[0].skill)).map((r) => Number([...r.racers].sort((a, b) => b.skill! - a.skill! || a.grid - b.grid)[0].place === 1));
  const blocks = mean(race((r) => r.duration)) / 50;
  const hits = sum(per((r) => r.hits)), resp = of('respawn'), grants = sum(per((r) => r.grants));
  const subs = recs.filter((r) => r.subject).map((r) => ({ ...r.subject!, me: r.racers[r.subject!.racer], all: r.racers }));
  // Fairness: hits on the subject against rivals who finished nearby.
  const rivals = subs.flatMap((q) => q.all.filter((x) => x !== q.me && Math.abs(x.place - q.me.place) <= 2).map((x) => x.hits));
  return {
    course: recs[0]?.course, classId: recs[0]?.classId, items: recs[0]?.itemsOn, races: recs.length, racers: N,
    completion: {
      finishRate: rd(mean(per((r) => Number(r.finished))), 4),
      allFinished: rd(mean(race((r) => Number(r.racers.every((x) => x.finished)))), 4),
      finishTime: stats(all.filter((r) => r.finished).map((r) => r.time)),
      winnerTime: stats(recs.flatMap((r) => r.racers.filter((x) => x.place === 1 && x.finished).map((x) => x.time))),
      segmentTime: stats(all.flatMap((r) => r.segTimes)),
    },
    spread: { firstToSecond: stats(gap1), firstToLast: stats(gapN), firstToLastPct: stats(gapPct), atWin: stats(finite(recs.flatMap((r) => (r.spreadAtWin === null ? [] : [r.spreadAtWin])))) },
    respawns: {
      total: resp.length, perRacer: rd(resp.length / N, 4), unforcedPerRacer: rd(resp.filter((i) => !i.afterHit).length / N, 4),
      afterHitPerHit: rd(resp.filter((i) => i.afterHit).length / hits, 4), hotspots: hotspots(resp, N), locations: resp.slice(0, 500),
    },
    driving: {
      wallsPerRacer: rd(mean(per((r) => r.walls))), wallsPer50s: rd(mean(per((r) => r.walls)) / blocks), wallHotspots: hotspots(of('wall'), N),
      driftBoostsPerRacer: rd(mean(per((r) => sum(r.driftBoosts)))), driftByLevel: [0, 1, 2].map((l) => sum(per((r) => r.driftBoosts[l]))),
      tricksPerRacer: rd(mean(per((r) => r.tricks))), longestStuck: stats(per((r) => r.longestStuck)), company: rd(mean(per((r) => r.company))), lateralSd: rd(mean(recs.flatMap((r) => (r.lateralSd == null ? [] : [r.lateralSd])))),
    },
    action: {
      overtakes: stats(race((r) => sum(r.racers.map((x) => x.overtakes)))), cleanOvertakes: stats(race((r) => sum(r.racers.map((x) => x.cleanOvertakes)))),
      leadChanges: stats(race((r) => r.leadChanges)), leadersAfterThird: stats(race((r) => r.leadersAfterThird)), midwayLeaderWins: rd(mean(race((r) => Number(r.midwayLeaderWon)))), lateSurge: rd(mean(race((r) => Number(!!r.surge)))),
    },
    routes: Object.fromEntries(merge<RouteUse>(recs.map((r) => r.routes)).map(([k, u]: [string, RouteUse]) => [k, {
      uses: u.use, passes: u.passes, share: rd(u.use / u.passes), success: rd(u.use ? Math.max(0, 1 - u.failed / u.use) : NaN),
      seconds: rd(u.time / u.use), mainSeconds: rd(u.mainTime / u.mainPasses), gain: rd(u.mainTime / u.mainPasses - u.time / u.use),
    }])),
    itemStats: Object.fromEntries(merge<ItemCount>(recs.map((r) => r.items)).map(([k, c]: [string, ItemCount]) => [k, {
      grants: c.grants, uses: c.uses, hits: c.hits, blocks: c.blocks, defended: c.defended, selfHits: c.selfHits,
      grantsPerRace: rd(c.grants / recs.length), usesPerRace: rd(c.uses / recs.length), share: rd(c.grants / grants, 4),
      hitRate: rd(c.hits / c.uses), blockRate: rd(c.blocks / c.uses), defendedPerUse: rd(c.defended / c.uses),
      lossPerHit: rd(c.loss / c.lossN, 2), gainPerUse: rd(c.gain / c.gainN, 2),
    }])),
    hits: {
      perRacer: stats(per((r) => r.hits)), grantsPerRacer: rd(mean(per((r) => r.grants))), usesPerRacer: rd(mean(per((r) => r.uses))),
      blocksPerRacer: rd(mean(per((r) => r.blocks))), unusedAtEnd: rd(mean(per((r) => r.unused))), chainRate: rd(sum(race((r) => r.chains)) / hits),
      tripleRaces: rd(mean(race((r) => Number(r.triple)))), stunShare: rd(mean(per((r) => r.stunShare)), 4),
      coinsMid: rd(pct(per((r) => r.coinsMid), 0.5)), coinsEnd: rd(pct(per((r) => r.coinsEnd), 0.5)),
      coinSpread: K > 1 ? rd(mean(all.filter((r) => r.place <= third).map((r) => r.coinsMid)) - mean(all.filter((r) => r.place > K - third).map((r) => r.coinsMid))) : null,
    },
    correlation: {
      grid: rd(mean(gridRho)), skill: rd(mean(skillRho)), topSkillWinRate: rd(mean(best)),
      frontVsBack: rd(mean(all.filter((r) => r.grid > K - third).map((r) => r.place)) - mean(all.filter((r) => r.grid <= third).map((r) => r.place))),
    },
    subject: subs.length ? {
      winRate: rd(mean(subs.map((q) => Number(q.me.place === 1)))), top6: rd(mean(subs.map((q) => Number(q.me.place <= 6)))), place: rd(mean(subs.map((q) => q.me.place))),
      skill: rd(mean(subs.map((q) => q.me.skill ?? NaN))), time: rd(pct(subs.map((q) => q.me.time), 0.5)), company: rd(mean(subs.map((q) => q.me.company))),
      hits: rd(mean(subs.map((q) => q.me.hits))), rivalHits: rd(mean(rivals)), hitBias: rd(mean(subs.map((q) => q.me.hits)) / mean(rivals) - 1),
      deficit: rd(mean(subs.map((q) => q.deficit))), endDeficit: rd(mean(subs.map((q) => q.end))), regained: rd(mean(subs.filter((q) => q.deficit > 0).map((q) => q.regained))),
    } : null,
    perRace: recs.map((r) => ({ index: r.index, seed: r.seed, hash: r.hash, duration: rd(r.duration), finished: r.racers.filter((x) => x.finished).length })),
  };
}

export function cpuStats(records: RaceRecord[], workers: number, wallMs: number) {
  const ms = records.map((r) => r.cpuMs), ticks = sum(records.map((r) => r.ticks));
  return { workers, wallSeconds: rd(wallMs / 1000), totalCpuSeconds: rd(sum(ms) / 1000), msPerRace: stats(ms), msPerTick: rd(sum(ms) / ticks, 4) };
}

export type Metrics = ReturnType<typeof aggregate>;
