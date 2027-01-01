// Cup championship. All state is plain JSON; every transition returns a new object.
import { Rng, hashString } from '../../../core/rng';
import type { RaceConfig, RacerSetup, SimApi } from '../../sim';
import type { KartStats } from '../../types';
import { classesUpTo, type ClassId } from '../classes';
import { CHARACTERS } from '../roster';
import type { Entrant, RaceConfig as GameConfig, RaceResult, SpeedClassId } from '../types';
import data from './cups.json';

export * from './book';

export type Trophy = 'gold' | 'silver' | 'bronze';
export type CupRole = 'contender' | 'chaser' | 'midfield' | 'tail';

interface Authored { cupId: string; trackIds: string[] }

export interface CupDef {
  id: string;
  name: string;
  color: string;
  trackIds: string[];
  /** Points below the maximum allowed for 3, 2 and 1 crests. */
  crestGaps: [number, number, number];
}

/** A track on offer. Pass a bare id, or details so grouping and ordering can use them. */
export type TrackOffer = string | { id: string; cup?: string; layout?: string; order?: number; params?: Record<string, any> };

export interface AssembleOptions {
  /** Smallest cup. Default 3; pass 1 or 2 for testing with few tracks. */
  minSize?: number;
}

export const CUP_POINTS: readonly number[] = data.points;
const norm = (id: string) => { const k = id.toLowerCase().replace(/-/g, '_'); return (data.aliases as Record<string, string>)[k] ?? k; };
const FIELD: FieldEntry[] = CHARACTERS.map((c) => ({ racerId: c.id, name: c.name, karts: c.favoredKarts, reserve: c.reserve }));

export function crestGapsFor(n: number): [number, number, number] {
  const g = (data.crestGaps as Record<string, number[]>)[String(n)];
  if (g) return [g[0], g[1], g[2]];
  const max = CUP_POINTS[0] * n;
  // Thresholds round up, so gaps round down.
  return data.crestGapFrac.map((f) => Math.floor(max * f)) as [number, number, number];
}

export function makeCup(id: string, trackIds: string[], over: Partial<CupDef> = {}): CupDef {
  const c = data.cups.find((x) => x.id === id);
  return { id, name: c?.name ?? id, color: c?.color ?? '#888888', trackIds: [...trackIds], crestGaps: crestGapsFor(trackIds.length), ...over };
}

function cupSizes(n: number): number[] {
  const { target, maxSingle } = data.assembly;
  if (n <= maxSingle) return [n];
  const k = Math.ceil(n / target);
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
}

/**
 * Build cups from whatever tracks exist. Authored layouts are used when every track they name is offered;
 * otherwise tracks are ordered (known roster order first, finale last) and dealt into balanced cups.
 */
export function assembleCups(offers: readonly TrackOffer[], o: AssembleOptions = {}): CupDef[] {
  const minSize = Math.max(1, o.minSize ?? data.assembly.minSize);
  const seen = new Set<string>();
  const list = offers
    .map((t, i) => (typeof t === 'string' ? { id: t, cup: undefined, layout: undefined, order: undefined, key: norm(t), i } : { id: t.id, cup: t.cup, layout: t.layout, order: t.order, key: norm(t.params?.rosterId ?? t.params?.identityId ?? t.id), i }))
    .filter((t) => t.layout !== 'open' && !seen.has(t.key) && !!seen.add(t.key));
  if (list.length < minSize) return [];
  const byKey = new Map(list.map((t) => [t.key, t.id]));
  const rankOf = (t: (typeof list)[number]) => {
    if (t.order !== undefined) return t.order;
    if (data.finale.includes(t.key)) return 20000 - data.finale.indexOf(t.key);
    const k = data.trackOrder.indexOf(t.key);
    return k >= 0 ? k : 1000 + t.i;
  };
  const sorted = [...list].sort((a, b) => rankOf(a) - rankOf(b));
  const cupId = (i: number) => data.cups[i]?.id ?? `${data.cups[i % data.cups.length].id}_${Math.floor(i / data.cups.length) + 1}`;

  const explicit = list.some((t) => t.cup);
  if (!explicit) {
    for (const layout of data.layouts as { cups: Authored[] }[]) {
      const all = layout.cups.flatMap((c) => c.trackIds);
      if (all.length === list.length && all.every((id) => byKey.has(id))) return layout.cups.map((c) => makeCup(c.cupId, c.trackIds.map((id) => byKey.get(id)!)));
    }
  }
  if (list.length <= Math.max(minSize, data.assembly.maxSingle)) {
    const first = sorted[0].cup;
    const same = first && sorted.every((t) => t.cup === first);
    // The authored cup keeps its running order, easiest first and showpiece last, for any subset of its tracks.
    const plan = data.defaultCup.trackIds;
    if ((!same || first === data.defaultCup.cupId) && list.every((t) => plan.includes(t.key)))
      return [makeCup(data.defaultCup.cupId, [...list].sort((a, b) => plan.indexOf(a.key) - plan.indexOf(b.key)).map((t) => t.id))];
    return [makeCup(same ? first : data.defaultCup.cupId, sorted.map((t) => t.id))];
  }

  const cups: CupDef[] = [];
  let rest = sorted;
  if (explicit) {
    const ids = [...new Set([...data.cups.map((c) => c.id), ...sorted.map((t) => t.cup ?? '')])];
    for (const id of ids) {
      const g = sorted.filter((t) => id && t.cup === id);
      if (g.length >= minSize) {
        cups.push(makeCup(id, g.map((t) => t.id)));
        rest = rest.filter((t) => t.cup !== id);
      }
    }
  }
  if (rest.length && rest.length < minSize && cups.length) {
    rest.forEach((t, i) => {
      const j = i % cups.length;
      cups[j] = makeCup(cups[j].id, [...cups[j].trackIds, t.id]);
    });
  } else if (rest.length) {
    // Known cups keep their authored members where possible.
    const authored = (data.layouts as { cups: Authored[] }[])[0].cups;
    const pool = [...rest];
    const sizes = rest.length < minSize ? [rest.length] : cupSizes(rest.length);
    const groups: (typeof rest)[] = sizes.map((n, i) =>
      (authored[i]?.trackIds ?? []).flatMap((id) => pool.find((t) => t.key === id) ?? []).slice(0, n));
    groups.forEach((g) => g.forEach((t) => pool.splice(pool.indexOf(t), 1)));
    let n = cups.length;
    sizes.forEach((size, i) => {
      const g = [...groups[i], ...pool.splice(0, size - groups[i].length)].sort((a, b) => rankOf(a) - rankOf(b));
      while (cups.some((c) => c.id === cupId(n))) n++;
      const ids = g.map((t) => t.id);
      const auth = authored.find((a) => a.trackIds.length === g.length && a.trackIds.every((id) => g.some((t) => t.key === id)));
      cups.push(makeCup(cupId(n), auth ? auth.trackIds.map((id) => byKey.get(id)!) : ids));
    });
  }
  return cups;
}

// ---------------------------------------------------------------- state

export interface CupPlayer { racerId: string; kartId: string; name?: string; assist?: boolean }
export interface FieldEntry { racerId: string; name: string; karts: string[]; reserve?: boolean }

export interface CupMember {
  /** Stable across the cup. Players are 'p1', 'p2'; AI are 'ai<slot draw>'. */
  id: string;
  racerId: string;
  kartId: string;
  name: string;
  human: boolean;
  assist: boolean;
  /** Pacing role, fixed for the whole cup. Empty for humans. */
  role: CupRole | '';
  skill?: number;
}

/** Per-slot extras RacerSetup cannot carry. Found at config.options.field[kartId]. */
export interface FieldSlot { member: string; role: CupRole | ''; skill?: number; coins: number }

export interface CupFinish { member: string; place: number; time: number; estimated?: boolean }
export interface CupRaceResult { trackId: string; finishes: (CupFinish & { points: number })[] }

export interface CupState {
  v: 1;
  cup: CupDef;
  classId: string;
  seed: number;
  points: number[];
  members: CupMember[];
  /** Member ids in grid order for the next race, pole first. */
  grid: string[];
  results: CupRaceResult[];
  /** Seed of the run this one restarted. */
  restartedFrom?: number;
}

export interface CupOptions {
  classId?: ClassId | string;
  seed?: number;
  size?: number;
  field?: readonly FieldEntry[];
  points?: readonly number[];
  /** Optional skill for a role; otherwise the AI assigns it from the role. */
  skillFor?: (role: CupRole, slot: number, rng: Rng) => number | undefined;
}

function shuffle<T>(xs: T[], rng: Rng): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = rng.int(0, i + 1);
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
}

export function rolesFor(n: number): CupRole[] {
  const roles = (data.roles as CupRole[]).slice(0, 11);
  while (roles.length < n) roles.push('midfield');
  while (roles.length > n) {
    const drop = data.dropOrder.find((r) => roles.includes(r as CupRole))!;
    roles.splice(roles.lastIndexOf(drop as CupRole), 1);
  }
  return roles;
}

export function startCup(cup: CupDef, players: readonly CupPlayer[], o: CupOptions = {}): CupState {
  if (!cup.trackIds.length) throw new Error('Cup has no tracks');
  const seed = o.seed ?? 1;
  const field: readonly FieldEntry[] = o.field ?? FIELD;
  const size = Math.max(players.length, Math.min(12, o.size ?? data.gridSize));
  const rng = new Rng(`${seed}:cup:${cup.id}`);
  const taken = new Set(players.map((p) => p.racerId));
  const free = field.filter((f) => !taken.has(f.racerId));
  const pool = [...shuffle(free.filter((f) => !f.reserve), rng), ...shuffle(free.filter((f) => f.reserve), rng)];
  const roles = rolesFor(size - players.length);
  const skillRng = new Rng(`${seed}:cupskill`);
  const ai: CupMember[] = roles.map((role, i) => {
    const f = pool[i % Math.max(1, pool.length)] ?? { racerId: `racer${i}`, name: `Racer ${i + 1}`, karts: ['quayside'] };
    const m: CupMember = { id: `ai${i + 1}`, racerId: f.racerId, kartId: rng.pick(f.karts.slice(0, 2)) ?? 'quayside', name: f.name, human: false, assist: false, role };
    const skill = o.skillFor?.(role, i, skillRng);
    if (skill !== undefined) m.skill = skill;
    return m;
  });
  const humans: CupMember[] = players.map((p, i) => ({
    id: `p${i + 1}`, racerId: p.racerId, kartId: p.kartId, name: p.name ?? field.find((f) => f.racerId === p.racerId)?.name ?? p.racerId,
    human: true, assist: p.assist ?? false, role: '',
  }));
  return {
    v: 1, cup: { ...cup, trackIds: [...cup.trackIds] }, classId: o.classId ?? 'standard', seed, points: [...(o.points ?? CUP_POINTS)],
    members: [...ai, ...humans],
    grid: [...shuffle(ai.map((m) => m.id), rng), ...humans.map((m) => m.id).reverse()],
    results: [],
  };
}

export const isCupDone = (s: CupState): boolean => s.results.length >= s.cup.trackIds.length;
export const nextTrack = (s: CupState): string | null => s.cup.trackIds[s.results.length] ?? null;
export const memberOf = (s: CupState, id: string): CupMember => {
  const m = s.members.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown cup member ${id}`);
  return m;
};
export const contenders = (s: CupState): CupMember[] => s.members.filter((m) => m.role === 'contender');

/** Same cup and players from the first race. There is no single-race retry. */
export function restartCup(s: CupState, seed = s.seed + 1, o: CupOptions = {}): CupState {
  return { ...startCup(s.cup, s.members.filter((m) => m.human), { classId: s.classId, seed, size: s.members.length, points: s.points, ...o }), restartedFrom: s.seed };
}

export function cupGrid(s: CupState, statsFor?: (racerId: string, kartId: string) => Partial<KartStats>): RacerSetup[] {
  return s.grid.map((id) => {
    const m = memberOf(s, id);
    const r: RacerSetup = { name: m.name, racerId: m.racerId, kartId: m.kartId, kind: m.human ? 'player' : 'ai', assist: m.assist };
    if (statsFor) r.stats = statsFor(m.racerId, m.kartId);
    return r;
  });
}

export function cupSlots(s: CupState): FieldSlot[] {
  return s.grid.map((id, i) => {
    const m = memberOf(s, id);
    const slot: FieldSlot = { member: id, role: m.role, coins: Math.floor(i / data.startCoinsPerSlots) };
    if (m.skill !== undefined) slot.skill = m.skill;
    return slot;
  });
}

/** Arguments for createRace() from src/sim/registry. Null once the cup is over. */
export function nextCupRace(s: CupState, statsFor?: (racerId: string, kartId: string) => Partial<KartStats>, extra: RaceConfig = {}): { track: string; config: RaceConfig } | null {
  const track = nextTrack(s);
  if (track === null) return null;
  return {
    track,
    config: {
      mode: 'gp', items: true, ...extra,
      seed: hashString(`${s.seed}:${s.results.length}`), speedClass: s.classId, racers: cupGrid(s, statsFor),
      options: { ...extra.options, cup: { id: s.cup.id, race: s.results.length, of: s.cup.trackIds.length, state: s }, field: cupSlots(s) },
    },
  };
}

export function recordCupRace(s: CupState, finishes: readonly CupFinish[]): CupState {
  const trackId = nextTrack(s);
  if (trackId === null) throw new Error('Cup is already over');
  const ids = new Set(finishes.map((f) => f.member));
  if (finishes.length !== s.members.length || s.members.some((m) => !ids.has(m.id))) throw new Error('Cup result must list every member once');
  const rows = [...finishes].sort((a, b) => a.place - b.place || a.time - b.time)
    .map((f, i) => ({ member: f.member, place: i + 1, time: f.time, estimated: !!f.estimated, points: s.points[i] ?? 0 }));
  return { ...s, grid: rows.map((r) => r.member), results: [...s.results, { trackId, finishes: rows }] };
}

/** Map per-kart rows (kart id = grid slot) onto members and record them. */
export function recordCupSlots(s: CupState, rows: readonly { kart: number; place: number; time: number; estimated?: boolean }[]): CupState {
  return recordCupRace(s, rows.map((r) => ({ member: s.grid[r.kart], place: r.place, time: r.time, estimated: r.estimated })));
}

/** Config for a standalone createRace(); the caller adds the course. */
export function cupRaceConfig(s: CupState): Omit<GameConfig, 'course'> | null {
  const n = nextCupRace(s);
  if (!n) return null;
  const slots = cupSlots(s);
  return {
    seed: n.config.seed as number, mode: 'island_series', classId: s.classId as SpeedClassId, items: { enabled: true },
    entrants: s.grid.map((id, i): Entrant => {
      const m = memberOf(s, id);
      return { character: m.racerId, kart: m.kartId, controller: m.human ? 'human' : 'ai', coins: slots[i].coins, member: id, ...(m.role && { role: m.role }), ...(m.skill !== undefined && { skill: m.skill }) };
    }),
  };
}

export function recordCupResult(s: CupState, result: RaceResult): CupState {
  return recordCupRace(s, result.rows.map((r) => ({ member: r.member ?? s.grid[r.racer], place: r.place, time: r.time, estimated: r.estimated })));
}

/** Read a finished sim's outcome, preferring the gameplay result table. */
export function finishesFromSim(sim: SimApi, total = 0): { kart: number; place: number; time: number; estimated: boolean }[] {
  const res = (sim.data.race?.result) as RaceResult | null | undefined;
  if (res) return res.rows.map((r) => ({ kart: r.racer, place: r.place, time: r.time, estimated: r.estimated }));
  let last = 0;
  return sim.status.order.map((id, i) => {
    const p = sim.karts[id].progress;
    const t = sim.status.clock;
    const time = p.finishTime ?? Math.max(last + 0.01, t + Math.max(0, total - p.distance) / Math.max(10, p.distance / Math.max(1, t)));
    last = time;
    return { kart: id, place: i + 1, time, estimated: p.finishTime === null };
  });
}

// ---------------------------------------------------------------- standings

export type TieBreak = 'countback' | 'recent' | 'time' | 'entry';

export interface StandingRow {
  rank: number;
  member: CupMember;
  points: number;
  /** Points and place in the latest race. */
  gained: number;
  lastPlace: number;
  /** Rank before the latest race. */
  prevRank: number;
  places: number[];
  time: number;
  /** Why this row sits above the next one on equal points. `place` is set for countback. */
  tieBreak: { by: TieBreak; place?: number } | null;
  trophy: Trophy | null;
  crests: number;
}

type Tally = Pick<StandingRow, 'member' | 'points' | 'places' | 'time'> & { count: number[]; entry: number };

function compare(a: Tally, b: Tally): { d: number; why: StandingRow['tieBreak'] } {
  if (a.points !== b.points) return { d: b.points - a.points, why: null };
  if (a.places.length) {
    for (let i = 0; i < a.count.length; i++) if (a.count[i] !== b.count[i]) return { d: b.count[i] - a.count[i], why: { by: 'countback', place: i + 1 } };
    const n = a.places.length - 1;
    if (a.places[n] !== b.places[n]) return { d: a.places[n] - b.places[n], why: { by: 'recent' } };
    if (a.time !== b.time) return { d: a.time - b.time, why: { by: 'time' } };
  }
  return { d: a.entry - b.entry, why: a.places.length ? { by: 'entry' } : null };
}

function tally(s: CupState, upto: number): Tally[] {
  const rows: Tally[] = s.members.map((member, entry) => ({ member, entry, points: 0, places: [], time: 0, count: s.members.map(() => 0) }));
  for (const r of s.results.slice(0, upto))
    for (const f of r.finishes) {
      const t = rows.find((x) => x.member.id === f.member)!;
      t.points += f.points; t.time += f.time; t.places.push(f.place); t.count[f.place - 1]++;
    }
  return rows.sort((a, b) => compare(a, b).d);
}

export function trophyFor(rank: number): Trophy | null {
  return (data.trophies[rank - 1] as Trophy | undefined) ?? null;
}

/** Minimum points for 3, 2 and 1 crests. */
export function crestThresholds(cup: CupDef, points: readonly number[] = CUP_POINTS): [number, number, number] {
  const max = points[0] * cup.trackIds.length;
  return cup.crestGaps.map((g) => max - g) as [number, number, number];
}

export function crestsFor(cup: CupDef, rank: number, total: number, points: readonly number[] = CUP_POINTS): number {
  if (rank !== 1) return 0;
  const i = crestThresholds(cup, points).findIndex((t) => total >= t);
  return i < 0 ? 0 : 3 - i;
}

export function standings(s: CupState): StandingRow[] {
  const n = s.results.length, done = isCupDone(s);
  const now = tally(s, n), before = n ? tally(s, n - 1) : now;
  return now.map((t, i) => ({
    rank: i + 1, member: t.member, points: t.points,
    gained: n ? s.results[n - 1].finishes[t.places[n - 1] - 1].points : 0,
    lastPlace: n ? t.places[n - 1] : 0,
    prevRank: before.findIndex((b) => b.member.id === t.member.id) + 1,
    places: t.places, time: t.time,
    tieBreak: i + 1 < now.length ? compare(t, now[i + 1]).why : null,
    trophy: done ? trophyFor(i + 1) : null,
    crests: done ? crestsFor(s.cup, i + 1, t.points, s.points) : 0,
  }));
}

// ---------------------------------------------------------------- persistence

export const serializeCup = (s: CupState): string => JSON.stringify(s);

/** Returns null when the text is not a usable cup save. */
export function loadCup(text: string): CupState | null {
  try {
    const s = JSON.parse(text) as CupState;
    if (s?.v !== 1 || !Array.isArray(s.cup?.trackIds) || !Array.isArray(s.members) || !Array.isArray(s.grid) || !Array.isArray(s.results) || !Array.isArray(s.points)) return null;
    if (s.cup.crestGaps?.length !== 3 || s.results.length > s.cup.trackIds.length || s.grid.length !== s.members.length) return null;
    const ids = new Set(s.members.map((m) => m.id));
    if (ids.size !== s.members.length || new Set(s.grid).size !== ids.size || s.grid.some((g) => !ids.has(g))) return null;
    for (const r of s.results) if (r.finishes?.length !== ids.size || r.finishes.some((f, i) => !ids.has(f.member) || f.place !== i + 1)) return null;
    return s;
  } catch {
    return null;
  }
}

/** Best result per cup and class. */
export interface CupRecord { rank: number; crests: number; points: number; trackIds: string[] }
export type CupRecords = Record<string, Record<string, CupRecord>>;

const better = (a: CupRecord, b?: CupRecord) => !b || a.rank < b.rank || (a.rank === b.rank && (a.crests > b.crests || (a.crests === b.crests && a.points > b.points)));

/** Credit a finished cup to its class and every slower class, using the best human result. */
export function creditCup(records: CupRecords, s: CupState): CupRecords {
  const best = isCupDone(s) ? standings(s).find((r) => r.member.human) : undefined;
  if (!best) return records;
  const rec: CupRecord = { rank: best.rank, crests: best.crests, points: best.points, trackIds: [...s.cup.trackIds] };
  const mine = { ...records[s.cup.id] };
  for (const c of classesUpTo(s.classId)) if (better(rec, mine[c])) mine[c] = rec;
  return { ...records, [s.cup.id]: mine };
}

/** How open the title still is. */
export interface CupContest {
  racesLeft: number;
  /** Most points one racer can still score. */
  remaining: number;
  /** Points between first and second. */
  lead: number;
  /** Members who can still finish on top, in standing order. */
  alive: string[];
  /** True once nobody can catch the leader. */
  decided: boolean;
}

export function contest(s: CupState, upto = s.results.length): CupContest {
  const rows = tally(s, upto), left = s.cup.trackIds.length - upto;
  const top = (s.points[0] ?? 0) * left, floor = (s.points[s.members.length - 1] ?? 0) * left;
  const lead = rows[0];
  const alive = rows.filter((r) => r === lead || (left > 0 && r.points + top >= lead.points + floor)).map((r) => r.member.id);
  return { racesLeft: left, remaining: top, lead: rows.length > 1 ? lead.points - rows[1].points : 0, alive, decided: alive.length === 1 };
}
