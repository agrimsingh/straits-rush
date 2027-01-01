import { sameFamily } from './events';
import { BIN_STRIDE, INCIDENT_KINDS, SPREAD_STEPS, r1, r2, r3, type ItemHit, type JobResult, type RaceRecord, type Spot, type TrackInfo } from './model';
import { cluster, correlation, dist, histogram, mean, median, sum, type Hotspot } from './stats';
import { sectionAt } from './track';

export type Gates = Record<string, number | null>;

/** Incremental merge on the parent, so per-race grids need not be kept. */
export class TrackAcc {
  info?: TrackInfo;
  results: { record: RaceRecord; wallMs: number }[] = [];
  bins?: Float64Array;
  gridN?: Float64Array;
  gridV?: Float64Array;
  lines: { index: number; lines: number[][] }[] = [];
  saved?: (run: [number, number, number]) => number;
  constructor(readonly id: string) {}
  add(r: JobResult) {
    if (r.info && !this.info) {
      this.info = r.info;
      this.bins = new Float64Array(r.info.bins * BIN_STRIDE);
      this.gridN = new Float64Array(r.info.gw * r.info.gh);
      this.gridV = new Float64Array(r.info.gw * r.info.gh);
    }
    if (r.acc && this.bins) {
      // Integer accumulation keeps the sum independent of arrival order.
      for (let i = 0; i < this.bins.length; i++) this.bins[i] += Math.round(r.acc.bins[i] * 1000);
      const g = r.acc.grid;
      for (let i = 0; i < g.length; i += 3) { this.gridN![g[i]] += g[i + 1]; this.gridV![g[i]] += g[i + 2]; }
      if (r.acc.lines.length) this.lines.push({ index: r.record.index, lines: r.acc.lines });
    }
    this.results.push({ record: r.record, wallMs: r.wallMs });
  }
  sortedResults() { return [...this.results].sort((a, b) => a.record.index - b.record.index); }
}

const opt = (v: number | null | undefined, f = r3) => (v === null || v === undefined || !Number.isFinite(v) ? null : f(v));

export interface IncidentSummary { count: number; perRace: number; perKart: number; sd: number; racesAffected: number; source: 'events' | 'derived'; hotspots: Hotspot[] }
export interface SlowSpot { rank: number; s0: number; s1: number; x: number; z: number; section: string; pace: number; relative: number; lostPerPass: number; backward: number }

/** [x, z, s, raceIndex] for clustering. */
function spots(recs: RaceRecord[], get: (r: RaceRecord) => Spot[] | undefined, o = 0) {
  const out: number[][] = [];
  recs.forEach((r, i) => { for (const p of get(r) ?? []) out.push([p[o], p[o + 1], p[o + 2], i]); });
  return out;
}

export function summarizeItems(recs: RaceRecord[], karts: number, hazards: string[] = [], window = 5, saved?: (run: [number, number, number], r: RaceRecord) => number | null) {
  interface Row { got: number; byPlace: number[]; uses: number; back: number; users: number[]; gain: number[]; adv: number[]; caused: number; taken: number; self: number; blocked: number }
  const rows = new Map<string, Row>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { got: 0, byPlace: Array(karts).fill(0), uses: 0, back: 0, users: [], gain: [], adv: [], caused: 0, taken: 0, self: 0, blocked: 0 }));
    return r;
  };
  const gotAt = Array(karts).fill(0);
  const other: Record<string, number> = {};
  let taken = 0;
  for (const r of recs) for (const g of r.items.gets) {
    const w = row(g.item), i = Math.max(0, Math.min(karts - 1, g.place - 1));
    w.got++; w.byPlace[i]++; gotAt[i]++;
  }
  for (const r of recs) for (const u of r.items.uses) {
    const w = row(u.item);
    w.uses++; w.users.push(u.place); if (u.back) w.back++;
    if (u.gain !== null) w.gain.push(u.gain);
    const g = u.run && saved ? saved(u.run, r) : null;
    if (g !== null) w.adv.push(g);
  }
  const known = [...rows.keys()].sort();
  const hz = new Set(hazards);
  const resolve = (h: ItemHit): string | null => {
    if (h.item && rows.has(h.item)) return h.item;
    const src = h.source.replace(/^items?[:/.]/i, '');
    if (rows.has(src)) return src;
    const fam = known.find((k) => sameFamily(k, src));
    if (fam) return fam;
    // A hit credited to another racer is treated as an item hit unless it names a hazard.
    return h.by !== null && !hz.has(h.source) && src !== 'unknown' && !/^(kart|wall|bump|hazard|traffic|obstacle)/i.test(src) ? src : null;
  };
  for (const r of recs) for (const h of r.items.hits) {
    const id = resolve(h);
    if (!id) { if (!h.blocked) other[h.source] = (other[h.source] ?? 0) + 1; continue; }
    const w = row(id);
    if (h.blocked) { w.blocked++; continue; }
    w.taken++; taken++;
    if (h.by === h.victim) w.self++; else if (h.by !== null) w.caused++;
  }
  const items = [...rows.entries()].map(([id, w]) => ({
    id, got: w.got, gotByPlace: w.byPlace, meanGetPlace: w.got ? r2(sum(w.byPlace.map((c, i) => c * (i + 1))) / w.got) : null,
    uses: w.uses, usesPerRace: r2(w.uses / (recs.length || 1)), backwardShare: w.uses ? r3(w.back / w.uses) : 0,
    meanUsePlace: w.uses ? r2(mean(w.users)) : null,
    hitsCaused: w.caused, hitsTaken: w.taken, selfHits: w.self, blocked: w.blocked, hitsPerUse: w.uses ? r3(w.caused / w.uses) : null,
    gain: w.gain.length ? r3(mean(w.gain)) : null, gainSd: dist(w.gain)?.sd ?? null, gainSamples: w.gain.length,
    gainDist: { lost: w.gain.filter((g) => g < 0).length, same: w.gain.filter((g) => g === 0).length, one: w.gain.filter((g) => g === 1).length, more: w.gain.filter((g) => g > 1).length },
    timeGained: w.adv.length ? r2(mean(w.adv)) : null,
  })).sort((a, b) => b.got - a.got || b.uses - a.uses || (a.id < b.id ? -1 : 1));
  return {
    window, gets: sum(gotAt), uses: sum(items.map((i) => i.uses)), hits: taken, getsAtPlace: gotAt, items,
    otherHits: Object.fromEntries(Object.entries(other).sort()),
  };
}
export type ItemSummary = ReturnType<typeof summarizeItems>;

export function summarize(acc: TrackAcc, o: { itemWindow: number; hotspots?: number; overtakes?: string }) {
  const res = acc.sortedResults();
  const all = res.map((r) => r.record), recs = all.filter((r) => r.end !== 'crash'), crashed = all.filter((r) => r.end === 'crash');
  const N = recs.length || 1, top = o.hotspots ?? 8;
  const info = acc.info;
  const ends: Record<string, number> = {};
  for (const r of all) ends[r.end] = (ends[r.end] ?? 0) + 1;
  const kartsAll = recs.flatMap((r) => r.karts), fin = kartsAll.filter((k) => k.finished);
  const karts = Math.max(0, ...recs.map((r) => r.karts.length));
  // Crashed races count as unfinished entries in the finish rate.
  const expected = kartsAll.length + crashed.length * (karts || 1);
  const finishRate = expected ? fin.length / expected : 0;
  const simSec = sum(recs.map((r) => r.simSeconds)), wall = sum(res.filter((r) => r.record.end !== 'crash').map((r) => r.wallMs)) / 1000;
  const base = {
    id: acc.id, name: info?.name ?? acc.id, layout: info?.layout ?? '', length: r1(info?.length ?? 0), laps: recs[0]?.laps ?? info?.laps ?? 0,
    karts, speedClass: info?.speedClass ?? '', itemsOn: info?.itemsOn ?? false, hooks: info?.hooks ?? [],
    races: all.length, completed: recs.length, crashes: crashed.length, ends,
    errors: crashed.slice(0, 10).map((r) => ({ index: r.index, seed: r.seed, error: r.error ?? '' })),
    finishRate: r3(finishRate), dnfRate: r3(1 - finishRate),
  };
  const speed = { simSeconds: r1(simSec), cpuSeconds: r2(wall), realtimeFactor: wall ? r1(simSec / wall) : 0, msPerRace: Math.round((wall / N) * 1000) };
  const I: TrackInfo = info ?? { id: acc.id, name: acc.id, layout: '', length: 1, loop: false, laps: 0, speedClass: '', itemsOn: false, hooks: [], sections: [], shortcuts: [], hazards: [], outline: [], bounds: [0, 0, 1, 1], cell: 1, gw: 1, gh: 1, bins: 0 };

  const secName = (s: number) => I.sections[sectionAt(I.sections, s, I.length)]?.name ?? '-';
  const radius = Math.max(10, Math.min(40, I.length / 60));

  const lapT = kartsAll.flatMap((k) => k.laps), raceT = fin.map((k) => k.time!);
  const winners = recs.filter((r) => r.karts[0]?.finished).map((r) => r.karts[0].time!);
  const byLap = Array.from({ length: Math.max(0, ...kartsAll.map((k) => k.laps.length)) }, (_, i) => opt(median(kartsAll.filter((k) => k.laps[i] !== undefined).map((k) => k.laps[i]))));

  // Incidents.
  const stuckEvents = recs.some((r) => r.incidents.stuck?.length);
  const pick = (kind: string) => (r: RaceRecord) => (kind === 'stuck' && !stuckEvents ? r.stuckDerived : (r.incidents as any)[kind]);
  const incidents: Record<string, IncidentSummary> = {};
  for (const kind of INCIDENT_KINDS) {
    const pts = spots(recs, pick(kind));
    const per = recs.map((r) => pick(kind)(r)?.length ?? 0);
    incidents[kind] = {
      count: pts.length, perRace: r3(pts.length / N), perKart: r3(pts.length / (kartsAll.length || 1)), sd: dist(per)?.sd ?? 0,
      racesAffected: r3(per.filter((c) => c > 0).length / N),
      source: kind === 'backslide' || (kind === 'stuck' && !stuckEvents) ? 'derived' : 'events',
      hotspots: cluster(pts, radius, top, N, secName),
    };
  }

  // Overtakes.
  const evPasses = recs.some((r) => r.overtakes.length > 0);
  const useEv = o.overtakes === 'events' ? true : o.overtakes === 'derived' ? false : evPasses;
  const passes = (r: RaceRecord) => (useEv ? r.overtakes : r.overtakesDerived);
  const perRace = recs.map((r) => passes(r).length);
  const ppts = spots(recs, passes, 1);
  const secCount = I.sections.map(() => 0), secTrouble = I.sections.map(() => 0);
  for (const p of ppts) { const i = sectionAt(I.sections, p[2], I.length); if (i >= 0) secCount[i]++; }
  for (const kind of ['stuck', 'fall', 'wallHit', 'backslide']) for (const p of spots(recs, pick(kind))) { const i = sectionAt(I.sections, p[2], I.length); if (i >= 0) secTrouble[i]++; }

  // Progress profile.
  const B = acc.bins ?? new Float64Array(0), nb = I.bins, bw = I.length / nb;
  const prof = Array.from({ length: nb }, (_, i) => {
    const t = B[i * 4] / 1000, d = B[i * 4 + 1] / 1000, v = B[i * 4 + 2] / 1000, back = B[i * 4 + 3] / 1000;
    return { s: i * bw, t, d, speed: t ? v / t : 0, rate: t ? d / t : 0, back: t ? back / t : 0 };
  });
  const valid = prof.filter((p) => p.t > 0.5 && p.d > 0);
  const ref = valid.length ? median(valid.map((p) => p.rate)) : 0;
  const traverse = median(valid.map((p) => p.d / bw)) || 1;
  const centerAt = (s: number) => {
    const pts = I.outline[0]?.pts ?? [];
    let best = pts[0] ?? [0, 0];
    for (const p of pts) if (Math.abs(p[6] - s) < Math.abs(best[6] - s)) best = p;
    return best;
  };
  const slow: SlowSpot[] = [];
  for (let i = 0; i < nb && ref > 0; i++) {
    const isSlow = (j: number) => prof[j].t > 0.5 && prof[j].t >= (traverse * bw) / ref * 0.2 && prof[j].rate < ref * 0.75;
    if (!isSlow(i)) continue;
    let j = i;
    while (j + 1 < nb && isSlow(j + 1)) j++;
    const run = prof.slice(i, j + 1), t = sum(run.map((p) => p.t)), d = sum(run.map((p) => p.d)), len = run.length * bw;
    const lost = t / traverse - len / ref;
    if (lost > 0.15) {
      const mid = (i + j + 1) / 2 * bw, c = centerAt(mid);
      slow.push({ rank: 0, s0: r1(i * bw), s1: r1((j + 1) * bw), x: r1(c[0]), z: r1(c[1]), section: secName(mid), pace: r2(d / t), relative: r2(d / t / ref), lostPerPass: r2(lost), backward: r3(sum(run.map((p) => p.back * p.t)) / t) });
    }
    i = j;
  }
  slow.sort((a, b) => b.lostPerPass - a.lostPerPass);
  slow.forEach((s, i) => (s.rank = i + 1));

  const sections = I.sections.map((c, i) => {
    const len = c.s1 >= c.s0 ? c.s1 - c.s0 : c.s1 + I.length - c.s0;
    const ps = prof.filter((p) => sectionAt(I.sections, p.s + bw / 2, I.length) === i);
    const t = sum(ps.map((p) => p.t)), d = sum(ps.map((p) => p.d));
    const per = secCount[i] / N;
    return { name: c.name, s0: r1(c.s0), s1: r1(c.s1), overtakes: secCount[i], overtakesPerRace: r3(per), overtakesPer100m: r3((per / (len || 1)) * 100), pace: t ? r2(d / t) : null, incidentsPerRace: r3(secTrouble[i] / N) };
  });
  const lapsN = Math.max(1, base.laps);
  const byRaceLap = Array(lapsN).fill(0);
  for (const r of recs) {
    const marks = r.karts[0]?.laps ?? [];
    for (const p of passes(r)) { let i = 0, acc2 = marks[0] ?? Infinity; while (i < lapsN - 1 && p[0] > acc2) acc2 += marks[++i] ?? Infinity; byRaceLap[i]++; }
  }

  // Shortcuts.
  const scRows = [...I.shortcuts.map((c) => ({ ...c, known: true })), ...[...new Set(recs.flatMap((r) => r.shortcuts.map((p) => p.id)))].filter((id) => !I.shortcuts.some((c) => c.id === id)).map((id) => ({ id, s0: 0, s1: 0, span: 0, length: 0, requires: undefined, known: false }))];
  const shortcuts = scRows.map((c) => {
    const ps = recs.flatMap((r) => r.shortcuts.filter((p) => p.id === c.id));
    const a = ps.filter((p) => p.took), b = ps.filter((p) => !p.took && !p.partial);
    const ta = c.known ? dist(a.map((p) => p.time)) : null, tb = dist(b.map((p) => p.time));
    const clean = (l: typeof ps) => dist(l.filter((p) => !p.trouble).map((p) => p.time));
    const ca = c.known ? clean(a) : null, cb = clean(b);
    const rate = (l: typeof ps) => (l.length ? r3(l.filter((p) => p.trouble > 0).length / l.length) : null);
    return {
      id: c.id, s0: c.known ? r1(c.s0) : null, s1: c.known ? r1(c.s1) : null, span: r1(c.span), length: r1(c.length),
      requires: c.requires ?? null,
      passes: ps.length, taken: a.length, partial: c.known ? ps.length - a.length - b.length : 0, usage: c.known && ps.length ? r3(a.length / ps.length) : null, perRace: r2(a.length / N),
      shortcutTime: ta, mainTime: tb,
      payoff: ta && tb ? r2(tb.p50 - ta.p50) : null, meanPayoff: ta && tb ? r2(tb.mean - ta.mean) : null,
      cleanPayoff: ca && cb ? r2(cb.p50 - ca.p50) : null,
      incidentRate: c.known ? rate(a) : null, mainIncidentRate: rate(b),
    };
  });

  // Spread.
  const gaps: number[] = [], corr: number[] = [];
  const matrix = Array.from({ length: karts }, () => Array(karts).fill(0) as number[]);
  for (const r of recs) {
    const f = r.karts.filter((k) => k.finished);
    if (f.length >= 2) gaps.push(f[f.length - 1].time! - f[0].time!);
    const c = correlation(r.karts.map((k) => k.start), r.karts.map((k) => k.place));
    if (c !== null) corr.push(c);
    for (const k of r.karts) matrix[k.start - 1][k.place - 1]++;
  }
  const gapSeries = Array.from({ length: SPREAD_STEPS }, (_, i) => {
    const v = recs.map((r) => r.spread[i]).filter((x): x is number[] => !!x);
    const progress = r2((i + 1) / SPREAD_STEPS);
    if (!v.length) return { progress, races: 0, time: null, meanGap: null, spread: null, spreadP90: null };
    const d = dist(v.map((x) => x[2]))!;
    return { progress, races: v.length, time: r2(median(v.map((x) => x[0]))), meanGap: r2(mean(v.map((x) => x[1]))), spread: r2(d.p50), spreadP90: r2(d.p90) };
  });
  const events: Record<string, number> = {};
  for (const r of recs) for (const [k, v] of Object.entries(r.events)) events[k] = (events[k] ?? 0) + v;
  // Time saved against the typical pace over the same stretch of track.
  const cum = [0];
  for (let i = 0; i < nb; i++) cum.push(cum[i] + bw / Math.max(ref * 0.2, (prof[i].t > 0.5 ? prof[i].rate : ref) || ref || 1));
  const timeAt = (g: number) => {
    const lapN = I.loop ? Math.floor(g / I.length) : 0, x = Math.max(0, Math.min(nb, (g - lapN * I.length) / bw)), i = Math.min(nb - 1, Math.floor(x));
    return lapN * cum[nb] + cum[i] + (cum[i + 1] - cum[i]) * (x - i);
  };
  acc.saved = nb && ref > 0 ? ([s0, d, dt]) => timeAt(s0 + d) - timeAt(s0) - dt : undefined;
  const items = summarizeItems(recs, karts, I.hazards, o.itemWindow, acc.saved);
  const lap = dist(lapT), race = dist(raceT), win = dist(winners), gap = dist(gaps), ot = dist(perRace);
  const rho = corr.length ? r3(mean(corr)) : null;
  const derivedPerRace = r2(sum(recs.map((r) => r.overtakesDerived.length)) / N);

  // Flat metric table shared by gates and compare.
  const metrics: Gates = {
    races: all.length, crashes: crashed.length, 'finish-rate': base.finishRate, 'dnf-rate': base.dnfRate,
    'timeout-rate': r3(all.length ? (ends.timeout ?? 0) / all.length : 0),
    stuck: incidents.stuck.perRace, falls: incidents.fall.perRace, respawns: incidents.respawn.perRace,
    'wall-hits': incidents.wallHit.perRace, hits: incidents.hit.perRace, bumps: incidents.bump.perRace,
    backslides: incidents.backslide.perRace, 'slow-loss': r2(sum(slow.map((s) => s.lostPerPass))),
    lap: lap?.p50 ?? null, race: race?.p50 ?? null, 'winner-time': win?.p50 ?? null,
    overtakes: ot?.mean ?? null, spread: gap?.p50 ?? null, correlation: rho, 'item-uses': r2(items.uses / N),
  };
  return {
    ...base, metrics,
    times: { lap, winner: win, race, lapMedianByLap: byLap, lapHistogram: histogram(lapT), raceHistogram: histogram(raceT) },
    incidents,
    // Wall hits and respawns together, as numbered on the crash map.
    crashHotspots: cluster([...spots(recs, pick('wallHit')), ...spots(recs, pick('respawn'))], radius, top, N, secName),
    slowSpots: slow.slice(0, top), medianPace: r2(ref),
    profile: prof.filter((_, i) => i % Math.ceil(nb / 200) === 0).map((p) => ({ s: r1(p.s), pace: r1(p.rate), speed: r1(p.speed) })),
    overtakes: { source: useEv ? 'events' : 'derived', count: ppts.length, perRace: r2(ppts.length / N), perLap: r2(ppts.length / N / lapsN), dist: ot, derivedPerRace, perRaceByLap: byRaceLap.map((c) => r2(c / N)), hotspots: cluster(ppts, radius, top, N, secName) },
    sections, shortcuts, items,
    spread: { gap, gapHistogram: histogram(gaps, 20), gapSeries, startFinishCorrelation: rho, correlationDist: dist(corr), startFinish: matrix },
    events: Object.fromEntries(Object.entries(events).sort()),
    speed,
  };
}
export type TrackSummary = ReturnType<typeof summarize>;
