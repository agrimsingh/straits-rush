// Lays errands, postcards, track entries and roaming rivals over the loaded road network.
import { forkRng, hashSeed, type Rng } from '../../rng';
import { CHARACTERS } from '../../roster';
import { MODES_TUNING } from '../tuning';
import { districtName, flavour, shortRoad, singular } from './names';
import { AREA_MARGIN, dist, Line, Network, Pace, roundHeading, spotOf, type Q, type Way } from './network';
import { goldFor, limitFor, planChase, planClaim, planShadow, tierOf } from './targets';
import type { CollectibleDef, EntryDef, ErrandDef, ErrandKind, FullContent, ObjectiveDef, RivalDef, Spot, StartSpot } from './types';

const R = MODES_TUNING.roam, G = R.city;
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface LandmarksLike {
  get?(id: string): { name?: string; district?: string } | undefined;
  list?(): { id: string; name: string; district?: string; bounds: { center: readonly [number, number, number]; radius: number } }[];
  paths?(): { id: string; kind: string; points: readonly (readonly [number, number, number])[]; width: number; landmark: string }[];
}
export interface EntrySeed { trackId: string; name: string; x: number; z: number; y?: number; aliases?: string[]; area?: string }

export interface GenerateOptions {
  entries?: EntrySeed[];
  landmarks?: LandmarksLike;
  /** Height of drivable ground near y, off the road too. Enables hidden postcards. */
  ground?: (x: number, y: number, z: number) => number | null;
  /** Routes rejected by an earlier measured drive, as `slot#attempt`. */
  skip?: ReadonlySet<string>;
  /** Baked districts. Those whose roads are unchanged are kept and only the rest is generated. */
  keep?: readonly DistrictFile[];
  /** Where players arrive. An errand is added nearby when none is close. */
  spawn?: { x: number; z: number; y?: number; heading?: number };
}

export type Recipe = 'reach' | 'fragile' | 'gates' | 'extend' | 'corners' | 'collect' | 'chase' | 'shadow' | 'claim' | 'stunts';
const KIND: Record<Recipe, ErrandKind> = { reach: 'reach', fragile: 'reach', gates: 'gates', extend: 'gates', corners: 'gates', collect: 'collect', chase: 'chase', shadow: 'shadow', claim: 'claim', stunts: 'stunts' };
const MIX: [Recipe, number][] = [
  ['reach', 1], ['gates', 1], ['collect', 2], ['chase', 1], ['shadow', 2], ['corners', 3], ['claim', 1], ['reach', 2],
  ['stunts', 2], ['collect', 1], ['chase', 2], ['gates', 2], ['fragile', 3], ['shadow', 1], ['extend', 2], ['collect', 3],
  ['claim', 2], ['chase', 3], ['reach', 2], ['gates', 3], ['shadow', 3], ['collect', 1], ['stunts', 1], ['corners', 2],
  ['chase', 2], ['reach', 1], ['claim', 3], ['extend', 1], ['collect', 2], ['shadow', 2], ['gates', 1], ['chase', 3],
  ['reach', 3], ['collect', 2], ['corners', 3],
];

/** A circle enclosing a line, with room to wander. */
function around(L: Line): Spot {
  const xs = L.p.map((p) => p.x), zs = L.p.map((p) => p.z);
  const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: L.p[0].y, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
  return { ...spotOf(c), radius: Math.ceil(Math.max(...L.p.map((p) => dist(p, c))) + 80) };
}

/** Earlier ids kept on one errand of each kind, for tools and links that name them. */
const LEGACY: [string, string, ErrandKind][] = [
  ['kopi_delivery', 'marina-bay', 'reach'], ['gantry_gates', 'singapore-river', 'gates'], ['bayfront_run', 'tanjong-pagar', 'collect'],
  ['courier_chase', 'outram', 'chase'], ['last_ride', 'chinatown', 'shadow'], ['five_foot_slalom', 'civic-district', 'gates'],
  ['chope_patrol', 'cbd', 'claim'], ['merchant_dash', 'gardens-by-the-bay', 'reach'], ['open_lot_drift', 'marina-bay', 'stunts'],
];

const VIEWS = ['morning', 'noon', 'sunset', 'dusk', 'night'];

/** One district's baked content. */
export interface DistrictFile {
  id: string; name: string;
  /** Fingerprint of the district's roads when baked. */
  network?: string;
  skip?: string[];
  errands: ErrandDef[]; entries: EntryDef[]; collectibles: CollectibleDef[]; rivals?: RivalDef[];
}

interface District { id: string; ways: Way[]; len: number; x: number; z: number; quota: number; sig: string; kept?: DistrictFile }
interface At { w: Way; s: number }

export interface Generated { content: FullContent; /** Attempt used per errand id. */ attempts: Record<string, string>; home: Map<string, string>; sigs: Record<string, string> }

class Builder {
  readonly districts: District[] = [];
  readonly home = new Map<string, string>();
  readonly taken: { x: number; z: number }[] = [];
  readonly used = new Map<number, number>();
  readonly names = new Set<string>();
  readonly attempts: Record<string, string> = {};
  private stops = new Map<number, { name: string; s: number }[]>();

  constructor(readonly N: Network, readonly o: GenerateOptions) {
    const raw = new Map<string, District>();
    for (const w of N.live) {
      let d = raw.get(w.district);
      if (!d) raw.set(w.district, (d = { id: w.district, ways: [], len: 0, x: 0, z: 0, quota: 0, sig: '' }));
      d.ways.push(w); d.len += w.length; d.x += w.mid.x * w.length; d.z += w.mid.z * w.length;
    }
    const all = [...raw.values()].sort((a, b) => b.len - a.len || (a.id < b.id ? -1 : 1));
    for (const d of all) { d.x /= d.len; d.z /= d.len; }
    // Thin strips cut off by the edge of the play area join a neighbour.
    const depth = (d: District) => { const xs = d.ways.map((w) => w.mid.x), zs = d.ways.map((w) => w.mid.z); return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)); };
    const big = all.filter((d, i) => i === 0 || (d.len >= G.minDistrict && depth(d) >= G.minDepth));
    for (const d of all) {
      const host = big.includes(d) ? d : big.reduce((a, b) => (dist(b, d) < dist(a, d) ? b : a));
      this.home.set(d.id, host.id);
      if (host !== d) { host.ways.push(...d.ways); host.len += d.len; }
    }
    for (const d of big) {
      let h = hashSeed(d.id);
      for (const w of d.ways) h = Math.imul(h ^ Math.round(w.a.x * 7 + w.b.z * 13 + w.length + w.moves.length), 0x01000193) >>> 0;
      d.sig = h.toString(36);
      const f = o.keep?.find((k) => k.id === d.id);
      if (f && f.network === d.sig) {
        d.kept = f;
        for (const e of f.entries) this.taken.push(e);
      }
    }
    this.districts = big;
    this.share();
    for (const b of N.g.busStops ?? []) {
      const i = N.byLane.get(b.lane);
      if (i !== undefined && b.name) (this.stops.get(i) ?? this.stops.set(i, []).get(i)!).push({ name: b.name, s: b.s });
    }
  }

  /** Split the errand budget by road length. */
  private share() {
    const D = this.districts, total = Math.min(G.maxErrands, Math.max(G.errands, D.length * G.perDistrict[0]));
    const wt = (d: District) => Math.sqrt(d.len), sum = D.reduce((a, d) => a + wt(d), 0);
    for (const d of D) d.quota = Math.max(G.perDistrict[0], Math.min(G.perDistrict[1], Math.floor((total * wt(d)) / sum)));
    let left = total - D.reduce((a, d) => a + d.quota, 0);
    while (left > 0) {
      const open = D.filter((d) => d.quota < G.perDistrict[1]);
      if (!open.length) break;
      open.reduce((a, b) => (wt(b) / b.quota > wt(a) / a.quota ? b : a)).quota++; left--;
    }
    while (left < 0) { const d = D.reduce((a, b) => (b.quota > a.quota ? b : a)); if (d.quota <= 1) break; d.quota--; left++; }
  }

  reset(taken: { x: number; z: number }[]) { this.taken.length = 0; this.taken.push(...taken); this.used.clear(); this.names.clear(); }

  districtOf(w: Way) { return this.home.get(w.district) ?? w.district; }
  gapTo(p: { x: number; z: number }) { let g = 2000; for (const t of this.taken) g = Math.min(g, dist(t, p)); return g; }
  title(base: string, alt: string) { let n = base; if (this.names.has(n)) n = alt; for (let i = 2; this.names.has(n); i++) n = `${alt} ${i}`; this.names.add(n); return n; }
  clearAt(p: Q, r = 1.6) { return !this.N.wall(p.x, p.y, p.z, r); }

  // ------------------------------------------------------------ entries

  entry(e: EntrySeed): EntryDef | null {
    const N = this.N;
    const ok = (w: Way) => w.grade === 'ground' && w.length > 30 && !w.minorLink && w.moves.length > 0 && !N.isBlocked(w);
    const area = (e.area ?? '').toLowerCase(), home = this.districts.find((d) => area.startsWith(districtName(d.id).toLowerCase()))?.id;
    const first = (home ? N.near(e.x, e.z, 700, { filter: (w) => ok(w) && this.districtOf(w) === home }) : null) ?? N.near(e.x, e.z, 400, { filter: (w) => ok(w) && w.rank >= 3 }) ?? N.near(e.x, e.z, 1500, { filter: ok }) ?? N.near(e.x, e.z, 3000);
    if (!first) return null;
    let at: At = { w: first.w, s: Math.max(10, Math.min(first.w.length - 10, first.s)) };
    if (this.gapTo(N.pose(at.w, at.s)) < 80) {
      const alt = N.live.filter((w) => ok(w) && this.gapTo(w.mid) >= 80).sort((a, b) => dist(a.mid, e) - dist(b.mid, e))[0];
      if (alt) at = { w: alt, s: alt.length / 2 };
    }
    const p = N.pose(at.w, at.s), L = N.walk(at.w, at.s, 40, forkRng(G.seed, 'exit', e.trackId)).line;
    const x = L.at(Math.min(30, L.length));
    this.taken.push(p);
    return { trackId: e.trackId, ...(e.aliases ? { aliases: e.aliases } : {}), name: e.name, district: this.districtOf(at.w), ...spotOf(p), exit: { ...spotOf(x), heading: roundHeading(x.heading) } };
  }

  // ------------------------------------------------------------ errands

  private candidates(d: District, rng: Rng, minRank: number, n: number): At[] {
    const own = d.ways.filter((w) => w.district === d.id);
    const pool = own.filter((w) => w.grade === 'ground' && w.length >= 40 && !w.minorLink && w.moves.length > 0 && this.N.inside(w.mid, AREA_MARGIN + 60));
    const main = pool.filter((w) => w.rank >= minRank);
    const list = (main.length >= 4 ? main : pool).map((w) => ({ w, sc: Math.min(this.taken.length ? 700 : 700 - dist(w.mid, d), this.gapTo(w.mid)) + w.rank * 25 + (w.name ? 40 : 0) + rng.next() * 120 }));
    list.sort((a, b) => b.sc - a.sc || a.w.id - b.w.id);
    const out: At[] = [];
    for (const { w } of list) {
      if (out.some((o) => dist(o.w.mid, w.mid) < 120) || this.N.isBlocked(w)) continue;
      out.push({ w, s: Math.min(15, w.length / 3) });
      if (out.length >= n) break;
    }
    return out;
  }

  private start(L: Line): StartSpot { const p = L.at(0); return { ...spotOf(p), heading: roundHeading(L.at(4).heading) }; }

  /** Nearest straight, clear point to s. */
  private clean(L: Line, s: number): number {
    for (let k = 0; k < 14; k++) { const q = s + Math.ceil(k / 2) * 5 * (k % 2 ? 1 : -1); if (q >= 0 && q <= L.length && L.turn(q) < 0.35 && this.clearAt(L.at(q))) return q; }
    return Math.max(0, Math.min(L.length, s));
  }
  private along(L: Line, len: number, gap: number, from: number, zig = 0): Spot[] {
    const n = Math.max(1, Math.round((len - from) / gap));
    return Array.from({ length: n + 1 }, (_, i) => {
      const s = this.clean(L, from + ((len - from) * i) / n), q = L.at(s, (i % 2 ? 1 : -1) * zig);
      return spotOf(zig && this.clearAt(q) && (this.N.roads.isOnRoad?.(q.x, q.z, q.y) ?? true) ? q : L.at(s));
    });
  }
  private path(L: Line, len: number, step = 15): Spot[] { return L.slice(0, len, step).p.map(spotOf); }

  private stopNear(steps: { w: number }[], p: Q): string | null {
    for (const st of steps) for (const b of this.stops.get(st.w) ?? []) if (dist(this.N.pose(this.N.ways[st.w], b.s), p) < 90) return b.name.replace(/^(Opp|Bef|Aft) /, '');
    return null;
  }

  errand(d: District, slot: number | string, recipe: Recipe, difficulty: number, fixed?: At[]): ErrandDef | null {
    const id = `${d.id}_${slot}`;
    const order: Recipe[] = [recipe, ...(['collect', 'gates', 'reach'] as Recipe[]).filter((r) => r !== recipe)];
    for (const rc of order) {
      const rng = forkRng(G.seed, 'errand', id, rc);
      const minRank = rc === 'corners' || rc === 'stunts' || rc === 'claim' ? 2 : 3;
      const cands = fixed ?? this.candidates(d, rng, minRank, rc === 'claim' ? 6 : G.tries);
      let best: { e: ErrandDef; score: number; steps: number[]; key: string } | null = null;
      for (let k = 0; k < cands.length; k++) {
        const key = `${id}:${rc}#${k}`;
        const r = forkRng(G.seed, 'try', key);
        if (this.o.skip?.has(key)) continue;
        const got = rc === 'claim' ? this.claim(id, d, cands[k], difficulty, r) : this.routed(id, d, cands[k], rc, difficulty, r);
        if (!got) continue;
        const score = got.score + Math.min(500, this.gapTo(got.e.start)) / 250;
        if (!best || score > best.score) best = { ...got, score, key };
        if ((k >= 3 && best.score > 2) || (rc === 'claim' && best.score > 2.2)) break;
      }
      if (best) {
        this.names.add(best.e.name);
        for (const w of best.steps) this.used.set(this.N.ways[w].edge, (this.used.get(this.N.ways[w].edge) ?? 0) + 1);
        this.taken.push(best.e.start);
        this.attempts[id] = best.key;
        return best.e;
      }
    }
    return null;
  }

  private unique(base: string, alt: string) { let n = this.names.has(base) ? alt : base; for (let i = 2; this.names.has(n); i++) n = `${alt} ${i}`; return n; }

  private routed(id: string, d: District, at: At, rc: Recipe, difficulty: number, rng: Rng): { e: ErrandDef; score: number; steps: number[] } | null {
    const t = tierOf(difficulty), kind = KIND[rc], windy = rc === 'corners' || rc === 'stunts';
    const want = rc === 'chase' ? G.chaseLen : rc === 'shadow' ? G.shadowLen[t] : rc === 'stunts' ? 950 : rc === 'collect' ? 900 : 850;
    const { line: L, steps } = this.N.walk(at.w, at.s, want, rng, { wind: windy ? 1 : 0, minRank: windy ? 2 : 3, avoid: (w) => (this.used.get(w.edge) ?? 0) * 2.5 });
    const P = new Pace(L), corners = L.corners();
    const road = at.w.name || districtName(d.id), sh = shortRoad(road), F = flavour(d.id);
    const overlap = steps.filter((s) => this.used.has(this.N.ways[s.w].edge)).length / steps.length;
    const base = { id, district: d.id, difficulty, start: this.start(L), estimated: true };
    const ids = steps.map((s) => s.w);
    let score = -overlap * 3 + at.w.rank * 0.2;

    if (rc === 'chase') {
      if (L.length < 1050) return null;
      const tr = P.trace();
      return { e: { ...base, name: this.unique(`${sh} Pursuit`, `${sh} Courier Chase`), description: `A courier has bolted along ${road}. Keep tagging them.`, ...planChase(this.path(L, L.length), tr, 0.5, difficulty) }, score: score - corners.length * 0.6, steps: ids };
    }
    if (rc === 'shadow') {
      if (L.length < want * 0.85) return null;
      const len = L.length, stop = this.stopNear(steps, L.at(len)), plan = planShadow(this.path(L, len), len / P.time(len), difficulty);
      return { e: { ...base, name: this.unique(`${sh} Slipstream`, `${sh} Tail`), description: `Stay close to the rider for ${plan.objective.hold} seconds, then beat them to ${stop ?? 'the stop'}.`, theme: 'bus', ...plan }, score: score - corners.length * 0.6 + (stop ? 0.5 : 0), steps: ids };
    }
    if (rc === 'stunts') {
      if (L.length < 700 || corners.length < 3) return null;
      const reach = corners.filter((c) => P.time(c) < G.driftSeconds - 4).length;
      const target = Math.max(G.driftMin, Math.round((reach * G.driftPerCorner * (0.85 + 0.15 * t)) / 50) * 50);
      return { e: { ...base, name: this.unique(`${sh} Drift`, `${sh} Slide`), description: `Chain drifts through the corners around ${road}. Follow the guide gates or find your own line.`, time: G.driftSeconds, theme: 'drift', objective: { type: 'stunts', target, kinds: ['drift'], area: around(L), line: L.thin(1.5, 30), window: 6 } }, score: score + reach, steps: ids };
    }
    const secs = G.seconds[t] + (rc === 'collect' ? 5 : 0);
    let len = P.reach(secs);
    if (P.time(len) < secs * 0.8) return null;
    len = Math.min(len, L.length - 5);
    const n = L.corners().filter((c) => c < len).length;
    if (windy) { if (n < 2) return null; score += Math.min(n, 4); } else score -= n * (t === 0 ? 1.2 : 0.8);
    let o: ObjectiveDef, name: string, description: string, end = len;
    switch (rc) {
      case 'reach': case 'fragile': {
        end = this.clean(L, len);
        const cargo = rng.pick(F.cargo), stop = this.stopNear(steps, L.at(end)), to = stop ? ` to ${stop}` : '';
        if (rc === 'fragile') { o = { type: 'reach', goal: spotOf(L.at(end)), maxKnocks: 1, knockPenalty: 3 }; name = this.unique(`${sh} Glassware`, `Fragile on ${sh}`); description = `Deliver a crate of glasses${to}. Two hard knocks and it is over.`; }
        else { o = { type: 'reach', goal: spotOf(L.at(end)), knockPenalty: 2 }; name = this.unique(`${singular(cargo)} Delivery`, `${sh} Delivery`); description = `Rush the ${cargo.toLowerCase()}${to || ` along ${road}`}. Hard knocks cost time.`; }
        break;
      }
      case 'gates': case 'extend': case 'corners': {
        const gates = this.along(L, len, rc === 'corners' ? 70 : 85, 70).map((g) => (rc === 'corners' ? { ...g, radius: 11 } : g));
        o = { type: 'gates', gates, ...(rc === 'extend' ? { extend: 3 } : {}) };
        if (rc === 'extend') { name = this.unique(`${sh} Clock`, `${sh} Borrowed Seconds`); description = `Every gate along ${road} buys a little more time.`; }
        else if (rc === 'corners') { name = this.unique(`${sh} Corners`, `${sh} Block Run`); description = `Take the corners around ${road} in order. Drift them for gold.`; }
        else { name = this.unique(`${sh} Gates`, `${sh} Slalom`); description = `Pass through every gate along ${road}.`; }
        break;
      }
      default: {
        const points = this.along(L, len, 45, 60, Math.min(1.6, Math.max(0, at.w.width / 2 - 2))), count = Math.ceil(points.length * 0.8);
        o = { type: 'collect', points, count };
        end = 60 + ((len - 60) * (count - 1)) / Math.max(1, points.length - 1);
        const bits = rng.pick(F.bits);
        name = this.unique(`${singular(bits)} Sweep`, `${sh} Sweep`); description = `Gather the ${bits.toLowerCase()} scattered along ${road}.`;
      }
    }
    const grip = r1(P.time(end) + (kind === 'collect' ? 0.6 : 0)), par = r1(grip - n * G.driftGain);
    const full = limitFor(par, difficulty, grip);
    const e: ErrandDef = { ...base, name, description, objective: o, time: full, par, ...(grip > par ? { grip } : {}), route: L.slice(0, Math.min(L.length, len + 20)).thin() };
    if (o.type === 'gates' && o.extend) { e.gold = goldFor(par, difficulty, grip); e.time = Math.max(8, Math.ceil(full - o.extend * (o.gates.length - 1)) + 4); }
    return { e, score, steps: ids };
  }

  /** Zones spread over the surrounding streets, with a rival driving between them. */
  private claim(id: string, d: District, at: At, difficulty: number, rng: Rng): { e: ErrandDef; score: number; steps: number[] } | null {
    const N = this.N, root = N.roam(at.w, at.s, 260);
    const seen = new Set<number>();
    const pool = N.live.filter((w) => { const c = N.roamCost(root, w, w.length / 2); if (w.length < 30 || w.grade !== 'ground' || w.minorLink || !(c > 50 && c < 240) || seen.has(w.edge) || N.isBlocked(w)) return false; seen.add(w.edge); return true; });
    if (pool.length < G.claimZones) return null;
    const s0 = N.pose(at.w, at.s);
    const picks: At[] = [];
    const keyed = pool.map((w) => ({ w, j: rng.next() * 40, c: N.roamCost(root, w, w.length / 2) }));
    while (picks.length < G.claimZones) {
      let best: Way | null = null, bs = -Infinity;
      for (const { w, j, c } of keyed) {
        const gap = Math.min(dist(w.mid, s0) * 1.4, ...picks.map((p) => dist(p.w.mid, w.mid)));
        if (gap < 60) continue;
        const sc = Math.min(gap, 110) - c * 0.4 + w.rank * 10 + j;
        if (sc > bs) { bs = sc; best = w; }
      }
      if (!best) return null;
      picks.push({ w: best, s: best.length / 2 });
    }
    const trees = picks.map((p) => N.roam(p.w, p.s, 600));
    const cost = (a: number, b: number) => N.roamCost(a < 0 ? root : trees[a], picks[b].w, picks[b].s);
    let sum = 0;
    for (let i = 0; i < picks.length; i++) for (let j = 0; j < picks.length; j++) if (i !== j) { const c = cost(i, j); if (!(c < 420)) return null; sum += c; }
    // The rival sets off from the far side.
    let far = 0;
    picks.forEach((_, i) => { if (cost(-1, i) > cost(-1, far)) far = i; });
    const zones = picks.map((p) => ({ ...spotOf(N.pose(p.w, p.s)), radius: 14 }));
    const legs: Record<string, Spot[]> = {};
    const leg = (T: typeof root, b: number, key: string) => { const L = N.roamLine(T, picks[b].w, picks[b].s); if (L) legs[key] = L.thin(2, 80).slice(1, -1); };
    for (let i = 0; i < picks.length; i++) for (let j = 0; j < picks.length; j++) if (i !== j) leg(trees[i], j, `${i}>${j}`);
    const fs = Math.max(0, picks[far].s - 30), T0 = N.roam(picks[far].w, fs, 700);
    const from = spotOf(N.pose(picks[far].w, fs));
    for (let j = 0; j < picks.length; j++) leg(T0, j, `s>${j}`);
    const plan = planClaim(s0, zones, { from, legs }, difficulty, (a, b) => Math.min(cost(a, b), 900), G.claimNeed);
    const road = at.w.name || districtName(d.id);
    return { e: { id, district: d.id, difficulty, estimated: true, name: this.unique(`${shortRoad(road)} Chope Patrol`, `${shortRoad(road)} Chope`), description: `Hold ${plan.objective.count} spots around ${road} before your rival reserves them.`, start: { ...spotOf(s0), heading: roundHeading(s0.heading) }, ...plan }, score: 3 - sum / (picks.length * (picks.length - 1)) / 150, steps: [] };
  }

  /** An easy errand a short drive ahead of where players arrive. */
  welcome(at: { x: number; z: number; y?: number; heading?: number }): ErrandDef | null {
    const N = this.N, here = N.near(at.x, at.z, 120, { y: at.y, heading: at.heading });
    const d = here && this.districts.find((q) => q.id === this.districtOf(here.w));
    if (!here || !d) return null;
    const T = N.tree(here.w.id, 300, { check: true });
    const cands: At[] = [];
    if (here.w.length - here.s > 90) cands.push({ w: here.w, s: here.s + 70 });
    const ahead = N.live.filter((w) => T.cost[w.id] < 260 && w.length > 30 && w.grade === 'ground' && w.moves.length && !N.isBlocked(w)).sort((a, b) => b.rank - a.rank || T.cost[a.id] - T.cost[b.id]);
    for (const w of ahead.slice(0, 6)) cands.push({ w, s: Math.min(20, w.length / 3) });
    const e = cands.length ? this.errand(d, 'welcome', 'gates', 1, cands) : null;
    return e && { ...e, revealed: true };
  }

  /** How enclosed a spot is: the share of directions with something solid nearby. */
  private cover(p: Q): number {
    let n = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      for (const r of [6, 11]) if (this.N.wall(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 2.5)) { n++; break; }
    }
    return n / 8;
  }

  // ------------------------------------------------------------ postcards

  /** Whether a kart can drive straight from a to b over open ground. */
  private walkable(a: Q, b: Q): Q | null {
    const g = this.o.ground;
    if (!g) return null;
    const n = Math.max(1, Math.ceil(dist(a, b) / 2.5));
    let y = a.y;
    for (let i = 1; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n, h = g(x, y, z);
      if (h === null || Math.abs(h - y) > 0.8 || this.N.wall(x, h, z, 1.4)) return null;
      y = h;
    }
    return this.N.wall(b.x, y, b.z, 2) ? null : { x: b.x, y, z: b.z };
  }

  cards(): CollectibleDef[] {
    const N = this.N, out: CollectibleDef[] = [], placed: Q[] = [];
    for (const d of this.districts) out.push(...(d.kept?.collectibles ?? []));
    type C = { p: Q; name: string; place: 'road' | 'hidden' | 'deck'; w: number };
    const special = new Map<string, C[]>();
    const open = !!this.o.ground && this.districts.some((d) => !d.kept);
    const offer = (d: string, c: C) => (special.get(d) ?? special.set(d, []).get(d)!).push(c);
    const lmName = (id: string) => (this.o.landmarks?.get?.(id)?.name ?? districtName(id)).split(/ [–@-] /)[0];
    if (open) for (const path of this.o.landmarks?.paths?.() ?? []) {
      if ((path.kind !== 'drive' && path.kind !== 'shortcut') || path.width < 5 || path.points.length < 2) continue;
      const L = new Line(path.points.map(([x, y, z]) => ({ x, y, z })));
      if (L.length < 40) continue;
      for (const rev of [false, true]) {
        const line = rev ? new Line([...L.p].reverse()) : L, a = line.p[0];
        const near = N.near(a.x, a.z, 110, { y: a.y, filter: (w) => w.grade === 'ground' });
        if (!near) continue;
        let cur = this.walkable(N.pose(near.w, near.s), a);
        if (!cur) continue;
        let reached = 0;
        for (let s = 5; s <= Math.min(line.length, 220); s += 5) { const q = this.walkable(cur, line.at(s)); if (!q) break; cur = q; reached = s; }
        if (reached < 30) continue;
        const mid = line.at(Math.min(reached, Math.max(25, line.length / 2)));
        if (!N.inside(mid, AREA_MARGIN + 20) || N.roads.isOnRoad?.(mid.x, mid.z, mid.y, 3)) continue;
        const lm = this.o.landmarks?.get?.(path.landmark), d = this.home.get(lm?.district ?? '') ?? this.districtOf(near.w);
        const g0 = N.roads.groundHeight?.(mid.x, mid.z) ?? mid.y;
        offer(d, { p: mid, name: `${lmName(path.landmark)} postcard`, place: mid.y - g0 > 2 ? 'deck' : 'hidden', w: (path.kind === 'shortcut' ? 800 : 700) + (mid.y - g0 > 2 ? 300 : 0) });
        break;
      }
    }
    // Spots tucked against the far side of a landmark.
    if (open) for (const lm of this.o.landmarks?.list?.() ?? []) {
      const [cx, , cz] = lm.bounds.center, rad = Math.min(160, lm.bounds.radius);
      let best: C | null = null, home = '';
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6, ux = Math.cos(a), uz = Math.sin(a);
        const near = N.near(cx + ux * rad, cz + uz * rad, 80, { filter: (w) => w.grade === 'ground' });
        if (!near) continue;
        const from = N.pose(near.w, near.s), span = dist(from, { x: cx, z: cz });
        let cur: Q = from, deep: Q | null = null;
        for (let s = 6; s < Math.min(span, 120); s += 6) {
          const q = this.walkable(cur, { x: from.x + ((cx - from.x) * s) / span, y: cur.y, z: from.z + ((cz - from.z) * s) / span });
          if (!q) break;
          cur = deep = q;
        }
        if (!deep || !N.inside(deep, AREA_MARGIN + 20) || N.near(deep.x, deep.z, 20)) continue;
        const w = 380 + this.cover(deep) * 300 + Math.min(100, dist(from, deep));
        if (!best || w > best.w) { best = { p: deep, name: `${lmName(lm.id)} backlot postcard`, place: 'hidden', w }; home = this.home.get(lm.district ?? '') ?? this.districtOf(near.w); }
      }
      if (best) offer(home, best);
    }
    for (const d of this.districts) {
      if (d.kept) continue;
      placed.length = 0; this.names.clear();
      for (const c of out) this.names.add(c.name);
      const rng = forkRng(G.seed, 'cards', d.id);
      const cands: C[] = [...(special.get(d.id) ?? [])];
      const ways = d.ways.filter((w) => w.grade === 'ground' && w.length > 25 && N.inside(w.mid, AREA_MARGIN + 40)).map((w) => ({ w, j: rng.next() })).sort((a, b) => a.j - b.j).slice(0, 60);
      for (const { w } of ways) {
        const p = N.pose(w, w.length / 2), nm = `${shortRoad(w.name || districtName(d.id))} postcard`;
        let hide: Q | null = null, score = 0;
        if (this.o.ground) for (const side of [1, -1]) {
          // Push as deep off the road as a kart can go.
          let cur: Q = p, deep: Q | null = null, off = 0;
          for (let o = 6; o <= 60; o += 6) { const q = this.walkable(cur, N.pose(w, w.length / 2, side * (w.width / 2 + o))); if (!q) break; cur = q; if (o >= 18) { deep = q; off = o; } }
          if (!deep || !N.inside(deep, AREA_MARGIN + 10) || N.roads.isOnRoad?.(deep.x, deep.z, deep.y, 6) || N.near(deep.x, deep.z, 16)) continue;
          const sc = 120 + off * 2 + this.cover(deep) * 400;
          if (sc > score) { score = sc; hide = deep; }
        }
        if (hide) cands.push({ p: hide, name: nm, place: 'hidden', w: score });
        else if (this.clearAt(p)) cands.push({ p, name: nm, place: 'road', w: w.rank <= 2 ? 60 : 0 });
      }
      const mine: C[] = [];
      for (let i = 0; i < G.cards; i++) {
        let best: C | null = null, bs = -Infinity;
        for (const c of cands) {
          if (mine.includes(c)) continue;
          const gap = Math.min(600, ...placed.map((q) => dist(q, c.p)));
          if (gap < 100 || this.gapTo(c.p) < 30) continue;
          const sc = gap * 0.7 + c.w - (mine.some((m) => m.name === c.name) ? 250 : 0);
          if (sc > bs) { bs = sc; best = c; }
        }
        if (!best) break;
        mine.push(best); placed.push(best.p);
        out.push({ id: `${d.id}_pc${i}`, name: this.title(best.name, best.name.replace(' postcard', ` ${VIEWS[i % VIEWS.length]} postcard`)), district: d.id, ...spotOf(best.p), place: best.place });
      }
    }
    return out;
  }

  // ------------------------------------------------------------ rivals

  rivals(): RivalDef[] {
    const N = this.N, out: RivalDef[] = [];
    const cast = CHARACTERS.filter((c) => !c.reserve);
    for (const [n, d] of this.districts.slice(0, G.rivals).entries()) {
      if (d.kept) { out.push(...(d.kept.rivals ?? [])); continue; }
      const rng = forkRng(G.seed, 'rival', d.id);
      const pool = d.ways.filter((w) => w.rank >= 4 && w.grade === 'ground' && w.length > 60 && w.name && !w.minorLink).map((w) => ({ w, j: rng.next() })).sort((a, b) => a.j - b.j).slice(0, 12);
      for (const { w } of pool) {
        if (w.district !== d.id || N.isBlocked(w)) continue;
        const { line, steps } = N.walk(w, 10, 520, rng, { minRank: 3 });
        if (line.length < 450) continue;
        const end = N.ways[steps[steps.length - 1].w];
        const back = N.steps(N.tree(end.id, 1100, { stop: w.id, check: true }), w.id);
        if (!back) continue;
        const ret = N.line(back, end.length, 10);
        if (ret.length > 1000) continue;
        const head = N.line(steps, 10);
        const loop = new Line([...head.p, ...ret.p.slice(1)]);
        const id = `rival_${d.id}`, c = cast[(n * 3 + 1) % cast.length];
        const who = { racerId: c.id, kartId: c.favoredKarts[0] };
        const longer = N.walk(w, 10, R.duelLen[2], forkRng(G.seed, 'rival', d.id, 'long'), { minRank: 3 }).line;
        const base = { district: d.id, theme: 'duel', start: this.start(line) };
        const first = n % 3 === 2 ? 2 : 1;
        const duel = duelOn({ ...base, id: `${id}_duel`, name: `Duel with ${c.name}`, description: `${c.name} wants a quick race from here. Catch them before the end.`, difficulty: first, time: 30, objective: { type: 'chase', path: [], ...who } }, line);
        const rematch = duelOn({ ...base, id: `${id}_rematch`, name: `Rematch with ${c.name}`, description: `${c.name} is racing flat out this time. Stay in their slipstream, then beat them to the finish.`, difficulty: 3, time: 30, objective: { type: 'shadow', path: [], hold: 6, ...who } }, longer);
        out.push({ id, name: c.name, district: d.id, patrol: loop.thin(1, 40), speed: R.rivalSpeed, ...who, local: true, duel, rematch });
        break;
      }
    }
    return out;
  }
}

/** Generate the whole city set. Deterministic for the same roads and obstacles. */
export function generateCity(N: Network, o: GenerateOptions = {}): Generated {
  const B = new Builder(N, o);
  const kept = B.districts.flatMap((d) => (d.kept ? [d.kept] : []));
  const entries = kept.flatMap((k) => k.entries);
  for (const s of o.entries ?? []) if (!entries.some((e) => e.trackId === s.trackId)) { const e = B.entry(s); if (e) entries.push(e); }
  const errands: ErrandDef[] = kept.flatMap((k) => k.errands);
  // Each district is laid out on its own, so a change in one leaves the others alone.
  let k = 0;
  const plan = new Map<string, [Recipe, number][]>();
  const deck = MIX.slice(0, Math.min(MIX.length, B.districts.reduce((a, d) => a + d.quota, 0)));
  for (let slot = 0; slot < G.perDistrict[1]; slot++) for (const d of B.districts) {
    if (slot >= d.quota) continue;
    const mine = plan.get(d.id) ?? plan.set(d.id, []).get(d.id)!;
    // Avoid repeating a kind within a district.
    const i = deck.findIndex(([rc]) => !mine.some(([q]) => KIND[q] === KIND[rc]));
    mine.push(deck.length ? deck.splice(Math.max(0, i), 1)[0] : MIX[k++ % MIX.length]);
  }
  const gates = [...B.taken];
  for (const d of B.districts) {
    if (d.kept) continue;
    B.reset(gates);
    let owed: [Recipe, number] | null = null;
    (plan.get(d.id) ?? []).forEach((p, slot) => {
      const [rc, diff] = owed ?? p;
      const e = B.errand(d, slot, rc, diff);
      if (!e) return;
      owed = !owed && e.objective.type !== KIND[rc] ? p : null;
      if (slot === 0) e.revealed = true;
      const old = LEGACY.find(([id, dd, kind]) => dd === d.id && kind === e.objective.type && !errands.some((x) => x.id === id));
      if (old) { B.attempts[old[0]] = B.attempts[e.id]; delete B.attempts[e.id]; e.id = old[0]; }
      errands.push(e);
    });
  }
  B.reset([...gates, ...errands.map((e) => e.start)]);
  for (const e of errands) B.names.add(e.name);
  if (o.spawn && !errands.some((e) => dist(e.start, o.spawn!) < G.welcome)) { const e = B.welcome(o.spawn); if (e) errands.push(e); }
  const collectibles = B.cards(), rivals = B.rivals();
  const seen = new Set(kept.flatMap((k) => k.collectibles.map((c) => c.name)));
  for (const c of collectibles) {
    if (kept.some((k) => k.id === c.district)) continue;
    if (seen.has(c.name)) c.name = c.name.replace(' postcard', ` (${districtName(c.district)}) postcard`);
    seen.add(c.name);
  }
  return { content: { districts: Object.fromEntries(B.districts.map((d) => [d.id, districtName(d.id)])), errands, entries, collectibles, rivals }, attempts: B.attempts, home: B.home, sigs: Object.fromEntries(B.districts.map((d) => [d.id, d.sig])) };
}

/** Fingerprints of the districts the network covers. */
export const districtSigs = (N: Network): Record<string, string> => Object.fromEntries(new Builder(N, {}).districts.map((d) => [d.id, d.sig]));

/** Fresh postcards and rivals around content that stays as it is. */
export function refitCity(N: Network, c: FullContent, o: GenerateOptions) {
  const B = new Builder(N, o);
  B.reset([...c.entries, ...c.errands.map((e) => e.start)]);
  return { collectibles: B.cards(), rivals: B.rivals() };
}

/** One more entry, for a course that landed after the set was made. */
export function fitEntry(N: Network, e: EntrySeed, taken: { x: number; z: number }[]): EntryDef | null {
  const B = new Builder(N, {});
  B.taken.push(...taken);
  return B.entry(e);
}

/** A duel of the same kind and difficulty as `base`, laid along a line. */
function duelOn(base: ErrandDef, L: Line): ErrandDef {
  const o = base.objective, diff = base.difficulty ?? 1, who = o.type === 'chase' || o.type === 'shadow' ? { racerId: o.racerId, kartId: o.kartId } : {};
  const len = Math.min(L.length, o.type === 'shadow' ? G.shadowLen[tierOf(diff)] : R.duelLen[tierOf(diff)]), line = L.slice(0, len), P = new Pace(line), path = line.slice(0, len, 15).p.map(spotOf);
  const head = { id: base.id, name: base.name, description: base.description, district: base.district, difficulty: diff, theme: 'duel', start: { ...spotOf(line.at(0)), heading: roundHeading(line.at(4).heading) } };
  if (o.type === 'shadow') {
    const p = planShadow(path, len / P.time(len), diff);
    return { ...head, ...p, objective: { ...p.objective, ...who } };
  }
  const p = planChase(path, P.trace(), 0.5, diff);
  return { ...head, ...p, objective: { ...p.objective, ...who } };
}

/** The duel moved to start where the rival was met. */
export function duelFrom(N: Network, base: ErrandDef, at: StartSpot): ErrandDef | null {
  const here = N.near(at.x, at.z, 40, { y: at.y, heading: at.heading });
  if (!here) return null;
  const want = R.duelLen[tierOf(base.difficulty)];
  const { line } = N.walk(here.w, here.s, want, forkRng(G.seed, 'duel', base.id, here.w.id), { minRank: 3 });
  return line.length >= want * 0.7 ? duelOn(base, line) : null;
}

/** An extra errand near the arrival point, when the set has none close by. */
export function welcomeErrand(N: Network, at: StartSpot, c: { errands?: ErrandDef[]; entries?: EntryDef[] }): ErrandDef | null {
  const errands = c.errands ?? [];
  if (!errands.length || errands.some((e) => dist(e.start, at) < G.welcome)) return null;
  const B = new Builder(N, {});
  B.reset([...(c.entries ?? []), ...errands.map((e) => e.start)]);
  for (const e of errands) B.names.add(e.name);
  const e = B.welcome(at);
  return e && !errands.some((x) => x.id === e.id) ? e : null;
}
