// Runner-agnostic batch core: give it a factory and it produces per-race records.

export interface BatchJob {
  index: number;
  course: string;
  seed: number;
  classId: string;
  items: boolean;
  laps?: number;
  karts?: number;
  timeLimit: number;
  trace: boolean;
  /** Assign a fixed skill spread and rotate the grid so grid and skill separate. */
  spread: boolean;
  options?: Record<string, any>;
  scenario?: string;
  /** Proxy skill 0..100 or a preset name. */
  proxy?: string;
  pacing?: boolean;
  delayAt?: number;
  delay?: number;
}

export interface RacerView {
  id: number;
  name: string;
  skill: number | null;
  human: boolean;
  x: number; y: number; z: number;
  speed: number;
  dist: number;
  s: number;
  lateral: number;
  place: number;
  route: string;
  coins: number;
  held: number;
  finished: boolean;
  finishTime: number;
  stunned: boolean;
  recovering: boolean;
  segTimes: number[];
}

export type BatchEvent =
  | { type: 'respawn'; racer: number; at?: { x: number; z: number; s: number } }
  | { type: 'routeEnter' | 'routeExit'; racer: number; route: string }
  | { type: 'trick' | 'overtake'; racer: number }
  | { type: 'wall'; racer: number; impact: number }
  | { type: 'driftBoost'; racer: number; level: number }
  | { type: 'itemGet' | 'itemUse'; racer: number; item: string }
  | { type: 'hit' | 'block'; racer: number; item: string; by: number; defender?: string };

export interface Outline { route: string; center: [number, number][]; left: [number, number][]; right: [number, number][]; s0?: number; s1?: number }

export interface BatchRace {
  course: string;
  mainRoute: string;
  total: number;
  length: number;
  topSpeed: number;
  outline: Outline[];
  /** Advance one tick and return that tick's events. */
  step(): BatchEvent[];
  /** Race seconds; negative or zero before GO. */
  readonly time: number;
  readonly started: boolean;
  readonly done: boolean;
  readonly racers: readonly RacerView[];
  /** Racer under test in this scenario. */
  subject?: number;
  hash(): string;
}

export type RaceFactory = (job: BatchJob) => BatchRace | Promise<BatchRace>;

export interface Incident { type: 'respawn' | 'wall' | 'hit'; race: number; racer: number; t: number; x: number; z: number; s: number; afterHit?: boolean; v?: number }

export interface RacerRecord {
  grid: number; name: string; skill: number | null; human: boolean;
  place: number; time: number; finished: boolean; segTimes: number[];
  respawns: number; walls: number; driftBoosts: number[]; tricks: number; overtakes: number; cleanOvertakes: number;
  grants: number; uses: number; hits: number; blocks: number; dealt: number; unused: number;
  stunShare: number; longestStuck: number; coinsMid: number; coinsEnd: number; company: number;
}
/** blocks: uses of this item that were stopped. defended: attacks stopped with this item. loss/gain: summed seconds. */
export interface ItemCount { grants: number; uses: number; hits: number; blocks: number; selfHits: number; defended: number; loss: number; lossN: number; gain: number; gainN: number }
export interface RouteUse { use: number; passes: number; failed: number; time: number; mainTime: number; mainPasses: number }

/** Frames: one flat row per racer: x, z, place, dist. */
export interface Trace { hz: number; frames: number[][] }

export interface RaceRecord {
  index: number; course: string; seed: number; classId: string; itemsOn: boolean;
  duration: number; ticks: number; cpuMs: number; hash: string; total: number;
  racers: RacerRecord[];
  leadChanges: number; leadersAfterThird: number; midwayLeaderWon: boolean; spreadAtWin: number | null;
  chains: number; triple: boolean;
  items: Record<string, ItemCount>;
  routes: Record<string, RouteUse>;
  incidents: Incident[];
  subject?: { racer: number; deficit: number; regained: number; end: number };
  lateralSd?: number | null;
  surge?: boolean;
  outline?: Outline[];
  trace?: Trace;
}

export const BATCH = { sampleHz: 4, traceHz: 4, cleanHold: 2, cleanAfter: 10, stuckFrac: 0.1, chain: 5, afterHit: 3, company: 1.5, pace: 3, window: 4 };
const HZ = 120;
const r1 = (v: number) => Math.round(v * 10) / 10;

export async function runJob(factory: RaceFactory, job: BatchJob, now: () => number = () => 0): Promise<RaceRecord> {
  const t0 = now();
  const race = await factory(job);
  const rs = race.racers, n = rs.length;
  const recs: RacerRecord[] = rs.map((r, i) => ({
    grid: i + 1, name: r.name, skill: r.skill, human: r.human, place: i + 1, time: 0, finished: false, segTimes: [],
    respawns: 0, walls: 0, driftBoosts: [0, 0, 0], tricks: 0, overtakes: 0, cleanOvertakes: 0,
    grants: 0, uses: 0, hits: 0, blocks: 0, dealt: 0, unused: 0, stunShare: 0, longestStuck: 0, coinsMid: 0, coinsEnd: 0, company: 0,
  }));
  const items: Record<string, ItemCount> = {};
  const item = (k: string) => (items[k] ??= { grants: 0, uses: 0, hits: 0, blocks: 0, selfHits: 0, defended: 0, loss: 0, lossN: 0, gain: 0, gainN: 0 });
  const incidents: Incident[] = [];
  const hitT: number[][] = rs.map(() => []);
  const live = rs.map(() => 0), stuck = rs.map(() => 0), near = rs.map(() => 0), samples = rs.map(() => 0), mid = rs.map(() => false);
  const inRoute = rs.map(() => null as { route: string; failed: boolean } | null);
  const branches = race.outline.filter((o) => o.route !== race.mainRoute && o.s0 !== undefined && o.s1 !== undefined && o.s1 > o.s0);
  const routes: Record<string, RouteUse> = Object.fromEntries(branches.map((b) => [b.route, { use: 0, passes: 0, failed: 0, time: 0, mainTime: 0, mainPasses: 0 }]));
  const span = rs.map(() => branches.map(() => ({ t: -1, on: 0, all: 0 })));
  let pending: { a: number; b: number; t: number }[] = [];
  const prevPlace = rs.map((r) => r.place);
  let leader = -1, leadChanges = 0, midway = -1, chains = 0, triple = false, spread: number | null = null, ticks = 0;
  const leaders = new Set<number>();
  const trace: Trace | undefined = job.trace ? { hz: BATCH.traceHz, frames: [] } : undefined;
  const frame = () => trace!.frames.push(rs.flatMap((r) => [r1(r.x), r1(r.z), r.place, Math.round(r.dist)]));
  // Rough isolated effect: progress after the event against the field.
  const fieldMove = (a: number[], b: number[], skip: number) => {
    const d: number[] = [];
    for (let j = 0; j < n; j++) if (j !== skip && b[j] < race.total - 50) d.push(b[j] - a[j]);
    d.sort((x, y) => x - y);
    return d.length >= 3 ? d[d.length >> 1] : 0;
  };
  const hist: number[][] = [];
  let probes: { racer: number; t: number; d0: number; f0: number[]; v: number; key: string; kind: 'gain' | 'loss' }[] = [];
  const probe = (i: number, key: string, kind: 'gain' | 'loss', t: number) => {
    const back = Math.round(BATCH.pace * BATCH.sampleHz);
    const prev = probes.find((p) => p.racer === i);
    if (prev && kind === 'gain') return;
    if (prev) probes = probes.filter((p) => p.racer !== i);
    // The victim is already stunned when its hit is seen.
    if (prev?.kind === 'loss' || hist.length <= back || rs[i].recovering || (kind === 'gain' && rs[i].stunned)) return;
    // Pace ratio against the field, from samples taken before this event.
    const a = hist[hist.length - 1 - back], b = hist[hist.length - 1];
    const field = fieldMove(a, b, i), own = b[i] - a[i];
    if (field > 0 && own / BATCH.pace > race.topSpeed * 0.5)
      // Gain uses the field's pace because uses cluster after slow stretches.
      probes.push({ racer: i, t, d0: rs[i].dist, f0: rs.map((r) => r.dist), v: kind === 'gain' ? 1 : own / field, key, kind });
  };
  const subj = race.subject ?? -1;
  let deficit = 0, d0 = 0, dEnd = 0, leadLate: number[] | null = null, surge = false, sdSum = 0, sdN = 0;
  const subjGap = () => { let o = 0; for (let i = 0; i < n; i++) if (i !== subj) o += rs[i].dist; return rs[subj].dist - o / Math.max(1, n - 1); };
  const limit = (job.timeLimit + 30) * HZ;
  let raced = 0;
  if (trace) frame();

  while (!race.done && ticks < limit) {
    const evs = race.step();
    ticks++;
    if (!race.started) continue;
    raced++;
    const t = race.time;
    for (const e of evs) {
      const R = recs[e.racer], r = rs[e.racer];
      if (!R || r.finished) continue;
      const hitAgo = hitT[e.racer].length ? t - hitT[e.racer][hitT[e.racer].length - 1] : 99;
      const mark = (type: Incident['type'], extra: Partial<Incident> = {}) => incidents.push({ type, race: job.index, racer: e.racer, t: r1(t), x: r1(r.x), z: r1(r.z), s: Math.round(r.s), ...extra });
      switch (e.type) {
        case 'respawn':
          R.respawns++;
          mark('respawn', { afterHit: hitAgo < BATCH.afterHit, ...(e.at && { x: r1(e.at.x), z: r1(e.at.z), s: Math.round(e.at.s) }) });
          if (inRoute[e.racer]) inRoute[e.racer]!.failed = true;
          break;
        case 'wall': R.walls++; mark('wall', { v: r1(e.impact) }); break;
        case 'driftBoost': R.driftBoosts[Math.max(0, Math.min(2, e.level - 1))]++; break;
        case 'trick': R.tricks++; break;
        case 'overtake': R.overtakes++; break;
        case 'routeEnter':
          if (e.route !== race.mainRoute) inRoute[e.racer] = { route: e.route, failed: false };
          break;
        case 'routeExit': {
          const u = inRoute[e.racer];
          if (u?.failed && routes[u.route]) routes[u.route].failed++;
          inRoute[e.racer] = null;
          break;
        }
        case 'itemGet': R.grants++; item(e.item).grants++; break;
        case 'itemUse': R.uses++; item(e.item).uses++; probe(e.racer, e.item, 'gain', t); break;
        case 'block': R.blocks++; item(e.item).blocks++; if (e.defender) item(e.defender).defended++; break;
        case 'hit': {
          R.hits++; item(e.item).hits++;
          probe(e.racer, e.item, 'loss', t);
          if (e.by === e.racer) item(e.item).selfHits++;
          else if (recs[e.by]) recs[e.by].dealt++;
          if (hitAgo < BATCH.chain) chains++;
          const h = hitT[e.racer];
          h.push(t);
          if (h.length >= 3 && t - h[h.length - 3] <= 8) triple = true;
          mark('hit');
          break;
        }
        default: { const never: never = e; void never; }
      }
    }

    let lead = 0;
    for (let i = 0; i < n; i++) {
      const r = rs[i], R = recs[i];
      if (r.place === 1) lead = i;
      if (r.finished) continue;
      live[i] += 1 / HZ;
      if (r.stunned) R.stunShare += 1 / HZ;
      if (t > 3 && !r.stunned && !r.recovering && Math.abs(r.speed) < race.topSpeed * BATCH.stuckFrac) {
        stuck[i] += 1 / HZ;
        if (stuck[i] > R.longestStuck) R.longestStuck = stuck[i];
      } else stuck[i] = 0;
      if (!mid[i] && r.dist >= race.total / 2) { mid[i] = true; R.coinsMid = r.coins; if (midway < 0) midway = i; }
      R.coinsEnd = r.coins; R.unused = r.held;
      for (let b = 0; b < branches.length; b++) {
        const o = branches[b], sp = span[i][b], inside = r.s >= o.s0! && r.s <= o.s1!;
        if (inside) {
          if (sp.t < 0) { sp.t = t; sp.on = sp.all = 0; }
          // Junctions flicker, so judge use in the middle half of the span.
          const mid4 = (o.s1! - o.s0!) / 4;
          if (r.s > o.s0! + mid4 && r.s < o.s1! - mid4) { sp.all++; if (r.route === o.route) sp.on++; }
        }
        else if (sp.t >= 0) {
          const u = routes[o.route];
          if (r.s > o.s1!) {
            u.passes++;
            if (sp.on * 2 > sp.all) { u.use++; u.time += t - sp.t; }
            else { u.mainPasses++; u.mainTime += t - sp.t; }
          }
          sp.t = -1;
        }
      }
      if (r.place < prevPlace[i] && t > BATCH.cleanAfter) {
        for (let j = 0; j < n; j++) if (j !== i && prevPlace[j] < prevPlace[i] && rs[j].place > r.place) pending.push({ a: i, b: j, t });
      }
    }
    for (let i = 0; i < n; i++) prevPlace[i] = rs[i].place;
    if (pending.length) pending = pending.filter((p) => {
      if (rs[p.a].place > rs[p.b].place) return false;
      if (t - p.t < BATCH.cleanHold) return true;
      recs[p.a].cleanOvertakes++;
      return false;
    });
    if (leader >= 0 && lead !== leader && t > 2) leadChanges++;
    leader = lead;
    if (rs[lead].dist > race.total / 3) leaders.add(lead);
    if (spread === null && rs[lead].finished) {
      let tail = Infinity;
      for (const r of rs) tail = Math.min(tail, r.dist);
      spread = (race.total - tail) / race.topSpeed;
    }
    if (raced % (HZ / BATCH.sampleHz) === 0) {
      hist.push(rs.map((r) => r.dist));
      if (hist.length > 16) hist.shift();
      probes = probes.filter((p) => {
        if (rs[p.racer].finished) return false;
        if (t - p.t < BATCH.window) return true;
        const field = fieldMove(p.f0, hist[hist.length - 1], p.racer);
        if (field <= 0) return false;
        const exp = field * p.v, diff = ((rs[p.racer].dist - p.d0 - exp) / exp) * (t - p.t), c = item(p.key);
        if (p.kind === 'gain') { c.gain += diff; c.gainN++; } else { c.loss -= diff; c.lossN++; }
        return false;
      });
      if (subj >= 0 && job.delayAt !== undefined) {
        const g = subjGap();
        if (t < job.delayAt) d0 = g;
        else if (!rs[subj].finished && t <= job.delayAt + (job.delay ?? 6) * 2 + 5) deficit = Math.max(deficit, (d0 - g) / race.topSpeed);
        if (spread === null) dEnd = (d0 - g) / race.topSpeed;
      }
      let m = 0, q = 0, cnt = 0;
      for (let i = 0; i < n; i++) if (!rs[i].finished && rs[i].route === race.mainRoute) { m += rs[i].lateral; q += rs[i].lateral ** 2; cnt++; }
      if (cnt > 3 && t > 5) { sdSum += Math.sqrt(Math.max(0, q / cnt - (m / cnt) ** 2)); sdN++; }
      if (!leadLate && rs[lead].dist > race.total * 0.85) leadLate = rs.map((r) => rs[lead].dist - r.dist);
      if (leadLate && !rs[lead].finished) for (let i = 0; i < n; i++) if (!rs[i].finished && (leadLate[i] - (rs[lead].dist - rs[i].dist)) / race.topSpeed > 3) surge = true;
      for (let i = 0; i < n; i++) {
        if (rs[i].finished) continue;
        samples[i]++;
        for (let j = 0; j < n; j++) if (j !== i && !rs[j].finished && Math.abs(rs[j].dist - rs[i].dist) < BATCH.company * race.topSpeed) { near[i]++; break; }
      }
    }
    if (trace && raced % (HZ / BATCH.traceHz) === 0) frame();
  }
  const cpuMs = now() - t0;
  rs.forEach((r, i) => {
    const R = recs[i];
    R.place = r.place; R.finished = r.finished; R.time = r.finishTime; R.segTimes = [...r.segTimes];
    R.stunShare = live[i] ? R.stunShare / live[i] : 0;
    R.company = samples[i] ? near[i] / samples[i] : 0;
    R.skill = r.skill;
  });
  const winner = rs.findIndex((r) => r.place === 1);
  return {
    index: job.index, course: race.course, seed: job.seed, classId: job.classId, itemsOn: job.items,
    duration: race.time, ticks, cpuMs, hash: race.hash(), total: race.total, racers: recs,
    leadChanges, leadersAfterThird: leaders.size, midwayLeaderWon: midway === winner, spreadAtWin: spread, chains, triple, items, routes, incidents, surge, lateralSd: sdN ? sdSum / sdN : null,
    subject: subj >= 0 ? { racer: subj, deficit, end: dEnd, regained: deficit > 0 ? 1 - dEnd / deficit : 0 } : undefined,
    outline: job.index === 0 ? race.outline : undefined, trace,
  };
}

export const runJobs = async (factory: RaceFactory, jobs: BatchJob[], now?: () => number) => {
  const out: RaceRecord[] = [];
  for (const j of jobs) out.push(await runJob(factory, j, now));
  return out;
};
