/** Drives one RaceSim to completion and records what happened. */
import type { RaceSim } from '../../../src/sim/sim';
import { SIM_HZ, type KartState } from '../../../src/sim/types';
import { byOf, canonical, itemOf, kartOf, posOf, sameFamily } from './events';
import {
  BIN_STRIDE, SPREAD_STEPS, r1, r2, r3, 
  type IncidentKind, type ItemGet, type ItemHit, type ItemUse, type RaceAcc, type RaceEnd, type RaceRecord, type RunOptions, type Spot, type TrackInfo,
} from './model';

const SAMPLE = 6; // ticks between samples: 20 Hz
const DT = SAMPLE / SIM_HZ;
const WARMUP = 4;
const DEBOUNCE: Partial<Record<string, number>> = { wallHit: 0.5, bump: 0.5, respawn: 2, hit: 0.3, stuck: 2, fall: 1, hazard: 1 };
const MAX_SPOTS = 4000;
const SIDE_KIND: Record<string, string> = { granted: 'itemGet', pickup: 'itemGet', rollStart: 'itemGet', used: 'itemUse', hit: 'hit', blocked: 'hit' };

interface Window { end: number; span: number; t0: number; on: number; trouble: number; others: Map<string, number> }
interface K {
  k: KartState;
  g: number; maxG: number; lastS: number;
  x: number; z: number; s: number;
  gx: number; gz: number; gs: number; gT: number;
  start: number; finT: number | null;
  lapMarks: number[]; lastLapT: number;
  anchorG: number; anchorT: number; stalled: boolean;
  peak: number; peakSpot: Spot; losing: boolean; low: number; recSpot: Spot | null; jumped: boolean; sinceEv: number;
  last: Record<string, number>;
  passes: (number | undefined)[];
  win: (Window | null)[];
  evRoute: string | null; route: string | null;
  out: boolean;
  recent: string[];
  line: number[] | null;
}
interface Q { type: string; kart: number; raw: any }

export const autoMaxSeconds = (info: TrackInfo, laps: number) =>
  Math.min(1800, Math.max(120, Math.ceil((info.length * Math.max(1, laps)) / 10 + 60)));
export const autoCutoff = (winner: number) => Math.max(30, winner * 0.5);

export function emptyRecord(track: string, index: number, seed: number | string): RaceRecord {
  return {
    track, index, seed, end: 'crash', duration: 0, simSeconds: 0, laps: 0, karts: [], events: {}, incidents: {},
    stuckDerived: [], overtakes: [], overtakesDerived: [], shortcuts: [], items: { gets: [], uses: [], hits: [] }, spread: [],
  };
}

// Adapters for the gameplay race expose it on sim.services. These lookups are best effort.
function findRace(services: Record<string, any>): any | null {
  for (const v of Object.values<any>(services ?? {})) for (const c of [v, v?.race]) {
    if (c && Array.isArray(c.racers) && c.course && Array.isArray(c.course.routes)) return c;
  }
  return null;
}
function findItemSystem(services: Record<string, any>): { events: any[] } | null {
  for (const v of Object.values<any>(services ?? {})) {
    if (!v || typeof v !== 'object') continue;
    for (const c of [v, v.items, v.race?.items]) if (c && Array.isArray(c.events) && Array.isArray(c.racers) && !c.course) return c;
  }
  return null;
}

/** Counts rank swaps that persist: the passer must lead by `margin` metres, or for `hold` seconds when distance is unknown. */
export function overtakeDetector(order: number[], margin: number, hold = 0.75) {
  const stable = [...order];
  const pending = new Map<number, number>();
  return {
    stable,
    update(dt: number, rank: ArrayLike<number>, lead: (passer: number, passed: number) => number, onPass: (passer: number, passed: number) => void) {
      for (let i = 1; i < stable.length; i++) {
        for (let j = i; j > 0; j--) {
          const a = stable[j - 1], b = stable[j], key = a * 64 + b;
          if (rank[b] >= rank[a]) { if (pending.size) pending.delete(key); break; }
          const d = lead(b, a);
          const held = (pending.get(key) ?? 0) + dt;
          if (!(Number.isNaN(d) ? held + 1e-9 >= hold : d >= margin)) { pending.set(key, held); break; }
          pending.delete(key);
          stable[j - 1] = b; stable[j] = a;
          onPass(b, a);
        }
      }
    },
  };
}

export function runRace(sim: RaceSim, info: TrackInfo, o: RunOptions, meta: { index: number; seed: number | string; trace?: boolean }): { record: RaceRecord; acc: RaceAcc } {
  const rec = emptyRecord(info.id, meta.index, meta.seed);
  const L = info.length || 1, loop = info.loop;
  const laps = Math.max(1, sim.status.laps || sim.config.laps || 1);
  rec.laps = laps;
  // Hooks may count sectors as laps on point-to-point tracks.
  const loops = loop ? laps : 1;
  const priv = findRace(sim.services ?? {});
  const privRoute = (id: number): string | null => {
    const r = priv?.racers[id]?.loc?.route;
    return r > 0 ? priv.course.routes[r]?.id ?? null : null;
  };
  const limit = o.maxSeconds > 0 ? o.maxSeconds : autoMaxSeconds(info, loops);
  const mainId = sim.track.def.main?.id ?? 'main';
  const isBranch = (r: string | undefined | null): r is string => !!r && r !== 'main' && r !== mainId;
  const dS = (a: number, b: number) => {
    let d = b - a;
    if (loop) { d = ((d % L) + L) % L; if (d > L / 2) d -= L; }
    return d;
  };
  const initG = (s: number) => (loop && s > L / 2 ? s - L : s);
  const kz: K[] = sim.karts.map((k) => ({
    k, g: initG(k.s), maxG: initG(k.s), lastS: k.s, x: k.pos.x, z: k.pos.z, s: k.s, gx: k.pos.x, gz: k.pos.z, gs: k.s, gT: 0,
    start: k.id + 1, finT: null, lapMarks: [], lastLapT: 0, anchorG: initG(k.s), anchorT: 0, stalled: false,
    peak: initG(k.s), peakSpot: [], losing: false, low: 0, recSpot: null, jumped: false, sinceEv: 0, last: {}, passes: [], win: info.shortcuts.map(() => null), evRoute: null, route: null,
    out: false, recent: [], line: meta.trace ? [] : null,
  }));
  const n = kz.length;
  const bins = new Float64Array(info.bins * BIN_STRIDE);
  const gridN = new Uint32Array(info.gw * info.gh), gridV = new Float64Array(info.gw * info.gh);
  const [bx, bz] = info.bounds;
  const lines: number[][] = [];
  const hazards = new Set(info.hazards);
  const knownSc = new Set(info.shortcuts.map((c) => c.id));
  const unknownSc = new Map<string, number>();

  let t = 0, prevT = 0, winnerT = -1, started = false, raceTicks = 0;
  // Fall back to shortcut events only while k.route itself never reports a branch.
  let sawRoute = false, rankedByDist = true;
  let end: RaceEnd | null = null;
  let queue: Q[] = [];
  let uses: { u: ItemUse; g0: number; s0: number }[] = [];
  const sideGets: ItemGet[] = [], sideRolls: ItemGet[] = [], sidePicks: ItemGet[] = [];
  const sideUses: ItemUse[] = [], sideHits: ItemHit[] = [], sideSpots: Spot[] = [];

  const spot = (q: K, x = q.k.pos.x, z = q.k.pos.z, s = q.k.s, v?: number): Spot =>
    v === undefined ? [r1(x), r1(z), r1(s), q.k.id, r1(t)] : [r1(x), r1(z), r1(s), q.k.id, r1(t), r1(v)];
  const live = (q: K) => q.finT === null && !q.out;
  const trouble = (q: K) => { for (const w of q.win) if (w) w.trouble++; };
  const incident = (kind: IncidentKind, sp: Spot) => { const l = (rec.incidents[kind] ??= []); if (l.length < MAX_SPOTS) l.push(sp); };
  const fresh = (q: K, kind: string) => {
    const l = q.last[kind];
    if (l !== undefined && t - l < (DEBOUNCE[kind] ?? 0)) { if (kind !== 'respawn' && kind !== 'hit') q.last[kind] = t; return false; }
    q.last[kind] = t;
    return true;
  };
  const rank = new Int32Array(n);
  const readRanks = () => {
    const ord = sim.status.order ?? [];
    rank.fill(0);
    let c = 0;
    if (ord.length === n) for (let i = 0; i < n; i++) { const id = ord[i]; if (kz[id] && !rank[id]) { rank[id] = i + 1; c++; } }
    if (c !== n) {
      const by = [...kz].sort((a, b) => (a.k.progress.place || 99) - (b.k.progress.place || 99) || a.k.id - b.k.id);
      by.forEach((q, i) => (rank[q.k.id] = i + 1));
    }
  };
  const placeOf = (q: K) => q.k.progress.place || q.k.id + 1;

  let closed = false, mirrored = false;
  const detail: any[] = [];
  const off = sim.on((e: any) => {
    rec.events[e.type] = (rec.events[e.type] ?? 0) + 1;
    const type = canonical(String(e.type));
    if (type) { queue.push({ type, kart: kartOf(e), raw: e }); return; }
    // Detailed mirrors published by the gameplay adapter.
    if (e.type === 'item:event') detail.push({ ...e, type: e.kind });
    else if (e.type === 'race:event' && (e.kind === 'eliminated' || e.kind === 'resultsReady')) queue.push({ type: e.kind, kart: kartOf(e), raw: e });
  });
  let side = findItemSystem(sim.services ?? {});
  let lastSide: any = null;

  let origin = 0, step = (L * loops) / SPREAD_STEPS;

  const finishKart = (q: K) => {
    if (q.finT !== null) return;
    const ft = q.k.progress.finishTime;
    // A finish time ahead of the clock is an estimate from a hook that ended the race early.
    if (typeof ft === 'number' && ft > t + 2) { q.out = true; return; }
    q.finT = typeof ft === 'number' && Number.isFinite(ft) && ft > 0 ? ft : t;
    q.lapMarks.push(q.finT - q.lastLapT);
    if (winnerT < 0 || q.finT < winnerT) winnerT = q.finT;
    // Some race hooks register the finish a few metres early.
    for (let i = SPREAD_STEPS, m = origin + i * step; i > 0 && m > q.maxG; m = origin + --i * step) if (m - q.maxG < Math.max(40, step)) q.passes[i - 1] = q.finT;
  };
  const closeUse = (p: (typeof uses)[number]) => {
    const q = kz[p.u.kart];
    p.u.gain = p.u.place - placeOf(q);
    if (q.finT === null && t - p.u.t >= o.itemWindow * 0.99) p.u.run = [Math.round(p.s0), Math.round(q.g - p.g0), r2(t - p.u.t)];
  };
  const distOf = (q: K) => q.k.progress.distance;
  let useDist = false;
  const prog = (q: K) => (useDist ? distOf(q) : q.g);

  const endLoss = (q: K) => {
    q.peakSpot.push(r1(q.peak - q.low));
    incident('backslide', q.peakSpot);
    q.losing = false; q.peak = q.g;
  };
  const disrupt = (q: K) => {
    if (q.losing) endLoss(q);
 q.peak = -Infinity; q.anchorT = t; q.anchorG = NaN; q.stalled = false;
    if (q.line?.length) { lines.push(q.line); q.line = []; }
  };

  const addUse = (q: K, item: string, back: boolean, into: ItemUse[]) => {
    const u: ItemUse = { item, kart: q.k.id, place: placeOf(q), t: r1(t), gain: null };
    if (back) u.back = true;
    into.push(u);
    q.recent.push(item); if (q.recent.length > 6) q.recent.shift();
    uses.push({ u, g0: q.g, s0: q.k.s });
  };
  const attribute = (source: string, by: number | null): string | null => {
    if (by === null || !kz[by]) return null;
    const r = kz[by].recent;
    for (let i = r.length - 1; i >= 0; i--) if (r[i] === source) return r[i];
    for (let i = r.length - 1; i >= 0; i--) if (sameFamily(r[i], source)) return r[i];
    // Contact hits and unnamed knocks credit the attacker's latest item.
    return /^(invincib|items?$|unknown$|ram$|contact$)/i.test(source) ? r[r.length - 1] ?? null : null;
  };
  const addHit = (q: K, source: string, by: number | null, blocked: boolean, into: ItemHit[], core: boolean) => {
    if (hazards.has(source) && by === null) { if (!blocked && fresh(q, 'hazard')) { incident('hazard', spot(q)); trouble(q); } return; }
    into.push({ source, item: attribute(source, by), victim: q.k.id, by, blocked });
    if (core && !blocked && fresh(q, 'hit')) { incident('hit', spot(q)); trouble(q); }
  };

  const handle = ({ type, kart, raw: e }: Q) => {
    if (type === 'resultsReady') { closed = true; return; }
    const q = kz[kart];
    if (!q) return;
    if (type === 'finish') { if (live(q)) { if (e.estimated) q.out = true; else finishKart(q); } return; }
    if (type === 'lap') {
      if (q.finT === null && !q.k.progress.finished && t - q.lastLapT > 0.5) { q.lapMarks.push(t - q.lastLapT); q.lastLapT = t; }
      return;
    }
    if (type === 'eliminated') { q.out = true; return; }
    if (type === 'hit' || type === 'blocked') {
      const src = String(e.source ?? itemOf(e));
      const by = type === 'blocked' ? (typeof e.attacker === 'number' ? e.attacker : byOf({ ...e, by: undefined })) : byOf(e);
      const blocked = type === 'blocked' || !!e.blocked;
      if (live(q)) addHit(q, src, by, blocked, rec.items.hits, true);
      else if (!hazards.has(src)) rec.items.hits.push({ source: src, item: attribute(src, by), victim: kart, by, blocked });
      return;
    }
    if (!live(q)) return;
    const p = posOf(e);
    switch (type) {
      case 'stuck': if (fresh(q, type)) { incident('stuck', p ? spot(q, p.x, p.z) : spot(q)); trouble(q); } break;
      case 'fall': if (fresh(q, type)) { incident('fall', p ? spot(q, p.x, p.z) : t - q.gT < 8 ? spot(q, q.gx, q.gz, q.gs) : spot(q)); trouble(q); } break;
      case 'respawn':
        if (fresh(q, type)) { incident('respawn', q.recSpot ?? spot(q, q.x, q.z, q.s)); trouble(q); }
        q.recSpot = null; disrupt(q); q.jumped = true; break;
      case 'wallHit': if (fresh(q, type)) { incident('wallHit', spot(q, p?.x, p?.z, q.k.s, Number(e.impact ?? e.value ?? 0) || 0)); trouble(q); } break;
      case 'bump': if (fresh(q, type)) incident('bump', spot(q)); break;
      case 'hazard': if (fresh(q, type)) { incident('hazard', spot(q)); trouble(q); } break;
      case 'overtake': rec.overtakes.push([r1(t), r1(q.k.pos.x), r1(q.k.pos.z), r1(q.k.s), kart, Number(e.place ?? placeOf(q))]); break;
      case 'itemGet': { const item = itemOf(e); if (item !== 'unknown') rec.items.gets.push({ item, place: placeOf(q) }); break; }
      case 'itemUse': addUse(q, itemOf(e), e.backward === true || e.value === -1 || e.aim === -1, rec.items.uses); break;
      case 'shortcut': {
        const id = String(e.shortcut ?? e.route ?? e.id ?? q.k.route);
        q.evRoute = id; q.sinceEv = t;
        if (!knownSc.has(id)) unknownSc.set(id, (unknownSc.get(id) ?? 0) + 1);
        break;
      }
      case 'shortcutExit': q.evRoute = null; break;
    }
  };

  const handleSide = (e: any) => {
    const q = kz[e?.racer];
    const kind = SIDE_KIND[e?.type];
    if (!q || !kind) return;
    const item = itemOf(e);
    if (kind === 'hit') {
      const by = typeof e.target === 'number' && e.target >= 0 ? e.target : null;
      sideHits.push({ source: item, item: attribute(item, by), victim: q.k.id, by, blocked: e.type === 'blocked' });
      if (e.type === 'hit' && live(q)) sideSpots.push(spot(q));
    } else if (live(q)) {
      if (kind === 'itemUse') addUse(q, item, e.value === -1, sideUses);
      else if (item !== 'unknown') (e.type === 'granted' ? sideGets : e.type === 'rollStart' ? sideRolls : sidePicks).push({ item, place: placeOf(q) });
    }
  };

  const drain = () => {
    if (queue.length) { const qs = queue; queue = []; for (const x of qs) handle(x); }
    if (detail.length) { mirrored = true; for (const e of detail) handleSide(e); detail.length = 0; }
    else if (!mirrored && side && side.events.length && side.events[0] !== lastSide) { lastSide = side.events[0]; for (const e of side.events) handleSide(e); }
  };

  let det = overtakeDetector([], o.overtakeMargin);
  const begin = () => {
    started = true;
    side ??= findItemSystem(sim.services ?? {});
    for (const q of kz) { q.g = q.maxG = q.peak = q.anchorG = initG(q.k.s); q.lastS = q.s = q.k.s; q.x = q.k.pos.x; q.z = q.k.pos.z; }
    // Grid order comes from start distance, so it does not depend on when the hook first ranks.
    const ds = kz.map(distOf);
    useDist = new Set(ds).size > 1;
    const order = [...kz].sort((a, b) => prog(b) - prog(a) || placeOf(a) - placeOf(b) || a.k.id - b.k.id);
    order.forEach((q, i) => (q.start = i + 1));
    if (!loop) {
      const c = priv?.course;
      origin = typeof c?.startP === 'number' ? c.startP : Math.max(0, order[0].g);
      const fin = typeof c?.finishP === 'number' ? c.finishP : L;
      step = Math.max(1, fin - origin) / SPREAD_STEPS;
    } else if (typeof priv?.course?.startP === 'number' && priv.course.startP !== 0) {
      origin = priv.course.startP;
      for (const q of kz) { q.g = q.maxG = q.peak = q.anchorG = origin + dS(origin, q.k.s); }
    }
    det = overtakeDetector(order.map((q) => q.k.id), o.overtakeMargin);
  };

  const onPass = (b: number, a: number) => {
    const q = kz[b];
    if (t < 1 || !live(q) || !live(kz[a])) return;
    rec.overtakesDerived.push([r1(t), r1(q.k.pos.x), r1(q.k.pos.z), r1(q.k.s), b, rank[b]]);
  };

  let idleSince = 0, samples = 0;
  const sample = () => {
    samples++;
    const span = t - prevT || DT;
    if (!useDist && samples === 40 && new Set(kz.map(distOf)).size > 1) useDist = true;
    for (const q of kz) {
      const k = q.k;
      if (!Number.isFinite(k.pos.x + k.pos.y + k.pos.z + k.s)) throw new Error(`kart ${k.id} has a non-finite position at t=${t.toFixed(1)}s (last x=${q.x.toFixed(1)}, z=${q.z.toFixed(1)}, s=${q.s.toFixed(1)})`);
      if (live(q)) {
        const g0 = q.g;
        const d = dS(q.lastS, k.s);
        const jump = Math.abs(d) > Math.max(80, L * 0.25);
        // Projection can snap where routes merge; such steps are not real movement.
        const moved = Math.hypot(k.pos.x - q.x, k.pos.z - q.z);
        if (isBranch(k.route)) sawRoute = true;
        const route = priv ? privRoute(k.id)
          : isBranch(k.route) ? k.route : !sawRoute && t - q.sinceEv < 30 && isBranch(q.evRoute) ? q.evRoute : null;
        const snap = !jump && (Math.abs(d) > 6 + moved * 4 || (route !== q.route && Math.abs(d) - moved > 2));
        const reset = jump || snap || q.jumped;
        q.route = route;
        if (snap) { q.losing = false; q.peak = -Infinity; }
        q.jumped = false;
        if (jump) { for (let i = 0; i < q.win.length; i++) q.win[i] = null; disrupt(q); }
        q.g = g0 + d;
        const before = q.maxG;
        if (q.g > q.maxG) {
          q.maxG = q.g;
          for (let i = Math.max(1, Math.floor((before - origin) / step) + 1); i <= SPREAD_STEPS && origin + i * step <= q.maxG; i++) {
            const m = origin + i * step;
            if (m > g0 && !jump) q.passes[i - 1] = prevT + (span * (m - g0)) / d;
          }
        }
        // Shortcuts.
        for (let i = 0; i < info.shortcuts.length; i++) {
          const c = info.shortcuts[i];
          let w = q.win[i];
          if (jump) break;
          if (!w && d > 0) {
            const at = loop ? c.s0 + Math.floor((q.g - c.s0) / L) * L : c.s0;
            if (at > g0 && at <= q.g && at > before - 0.01) w = q.win[i] = { end: at + c.span, span: c.span, t0: prevT + (span * (at - g0)) / d, on: 0, trouble: 0, others: new Map() };
            if (!w) continue;
          } else if (!w) continue;
          // Routes overlap at both mouths, so judge commitment over the middle half only.
          const core = Math.max(0, Math.min(q.g, w.end - w.span / 4) - Math.max(g0, w.end - (w.span * 3) / 4));
          if (route === c.id) w.on += core;
          else if (route && core) w.others.set(route, (w.others.get(route) ?? 0) + core);
          if (q.g >= w.end && d > 0) {
            q.win[i] = null;
            const time = prevT + (span * (w.end - g0)) / d - w.t0;
            const share = Math.min(1, (w.on * 2) / w.span);
            const took = share >= 0.3;
            const elsewhere = [...w.others.values()].some((v) => (v * 2) / w!.span >= 0.3);
            // Brushing the middle without committing, or using an overlapping branch, is neither.
            if (took || !elsewhere) rec.shortcuts.push({ id: c.id, kart: k.id, time: r3(time), took, share: r2(share), trouble: w.trouble, ...(took || share < 0.1 ? {} : { partial: true }) });
          } else if (q.g < w.end - w.span - 60 || t - w.t0 > 120) q.win[i] = null;
        }
        // Derived stalls and backslides.
        const inRespawn = k.mode === 'respawn';
        // Animated recoveries emit respawn on arrival; keep where they began.
        if (inRespawn && !q.recSpot) q.recSpot = t - q.gT < 8 ? spot(q, q.gx, q.gz, q.gs) : spot(q, q.x, q.z, q.s);
        else if (!inRespawn) q.recSpot = null;
        if (inRespawn) { if (q.losing) endLoss(q); q.anchorT = t; q.anchorG = NaN; q.peak = -Infinity; }
        else {
          if (Number.isNaN(q.anchorG) || q.g > q.anchorG + 3) { q.anchorG = q.g; q.anchorT = t; q.stalled = false; }
          else if (!q.stalled && t - Math.max(q.anchorT, 1) > o.stuckSeconds) { q.stalled = true; rec.stuckDerived.push(spot(q)); }
          if (!q.losing) {
            if (q.g >= q.peak) q.peak = q.g;
            else if (q.peak - q.g > 6) { q.losing = true; q.peakSpot = spot(q); q.low = q.g; }
          } else if (q.g < q.low) q.low = q.g;
          else if (q.g > q.low + 4) endLoss(q);
        }
        // Profiles.
        const speed = (Math.abs(k.speed) || Math.hypot(k.vel?.x ?? 0, k.vel?.z ?? 0) || 0);
        if (t > WARMUP && !reset && !inRespawn) {
          const sm = loop ? ((k.s % L) + L) % L : k.s;
          const b = Math.min(info.bins - 1, Math.max(0, Math.floor((sm / L) * info.bins))) * BIN_STRIDE;
          bins[b] += DT; bins[b + 1] += d; bins[b + 2] += speed * DT;
          if (d < -0.25 * DT) bins[b + 3] += DT;
        }
        const cx = Math.floor((k.pos.x - bx) / info.cell), cz = Math.floor((k.pos.z - bz) / info.cell);
        if (cx >= 0 && cz >= 0 && cx < info.gw && cz < info.gh) { const c = cz * info.gw + cx; gridN[c]++; gridV[c] += speed; }
        if (q.line && samples % 4 === k.id % 4 && q.line.length < 4000) q.line.push(r1(k.pos.x), r1(k.pos.z));
        if ((!k.airborne || k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall') && k.mode !== 'air' && !inRespawn) { q.gx = k.pos.x; q.gz = k.pos.z; q.gs = k.s; q.gT = t; }
      }
      q.lastS = q.s = k.s; q.x = k.pos.x; q.z = k.pos.z;
      if (live(q)) { if (k.progress.finished) finishKart(q); else if (priv?.racers[k.id]?.out === true) q.out = true; }
    }
    if (n > 1) {
      readRanks();
      if (samples % 60 === 0) rankedByDist = distAgrees(kz, rank, prog);
      // When distance is missing or disagrees with the ranking, rely on how long the swap has held.
      det.update(DT, rank, (b, a) => (!live(kz[a]) || !live(kz[b]) ? Infinity : rankedByDist ? prog(kz[b]) - prog(kz[a]) : NaN), onPass);
    }
    if (uses.length && t - uses[0].u.t >= o.itemWindow) {
      uses = uses.filter((p) => {
        if (t - p.u.t < o.itemWindow) return true;
        closeUse(p);
        return false;
      });
    }
    if (winnerT >= 0 && (idleSince === 0 || kz.some((q) => live(q) && Math.abs(q.k.speed) > 1))) idleSince = t;
    prevT = t;
  };

  try {
    if (!n) throw new Error('race has no karts');
    while (!end) {
      sim.step();
      const ph = String(sim.status.phase);
      if (!started) {
        if (ph === 'countdown' || ph === 'intro') {
          queue = []; detail.length = 0;
          if (sim.tick > 60 * SIM_HZ) throw new Error(`race never left phase '${ph}'`);
          continue;
        }
        begin();
      }
      raceTicks++;
      const own = raceTicks / SIM_HZ, c = sim.status.clock;
      t = Math.max(prevT, Math.abs(c - own) < 2 ? c : own);
      if (queue.length || detail.length || side) drain();
      if (raceTicks % SAMPLE) continue;
      sim.drainEvents();
      sample();
      if (!kz.some(live)) end = kz.every((q) => q.finT !== null) ? 'complete' : 'ended';
      else if (closed) end = 'ended';
      else if (winnerT >= 0 && t - winnerT >= (o.cutoff >= 0 ? o.cutoff : autoCutoff(winnerT))) end = 'cutoff';
      // The hook declared the race over and froze everyone left.
      else if (winnerT >= 0 && ph !== 'racing' && t - Math.max(idleSince, winnerT) > 8) end = 'ended';
      else if (own >= limit) end = 'timeout';
    }
  } finally { off(); }

  for (const p of uses) if (kz[p.u.kart].finT !== null || t - p.u.t >= o.itemWindow / 2) closeUse(p);
  for (const q of kz) {
    if (q.losing) endLoss(q);
    if (q.line && q.line.length > 2) lines.push(q.line);
  }
  // A private item stream fills only the categories the contract stream never carried.
  if (!rec.items.gets.length) rec.items.gets = sideGets.length ? sideGets : sideRolls.length ? sideRolls : sidePicks;
  if (!rec.items.uses.length) rec.items.uses = sideUses;
  // The detailed stream also holds hits that have no controller knock, so prefer it whenever it exists.
  if (sideHits.length) {
    const owned = new Set(sideHits.map((h) => h.source));
    rec.items.hits = [...rec.items.hits.filter((h) => h.by === null && !owned.has(h.source) && !/^items?$/i.test(h.source)), ...sideHits];
    if (!rec.incidents.hit?.length) for (const sp of sideSpots) incident('hit', sp);
  }
  for (const [id, count] of unknownSc) for (let i = 0; i < count; i++) rec.shortcuts.push({ id, kart: -1, time: 0, took: true, share: 1, trouble: 0 });

  readRanks();
  const fin = [...kz].sort((a, b) => (a.finT !== null || b.finT !== null ? (a.finT ?? Infinity) - (b.finT ?? Infinity) : 0) || rank[a.k.id] - rank[b.k.id]);
  rec.karts = fin.map((q, i) => {
    const lt = (q.k.progress.lapTimes ?? []).filter((v) => Number.isFinite(v) && v > 0);
    return {
      id: q.k.id, name: q.k.name, racer: q.k.racerId, kart: q.k.kartId, start: q.start, place: i + 1, finished: q.finT !== null,
      time: q.finT === null ? null : r3(q.finT), laps: (lt.length ? lt : q.lapMarks).map(r3), distance: r1(q.g),
    };
  });
  for (let i = 0; i < SPREAD_STEPS; i++) {
    const ts = kz.map((q) => q.passes[i]).filter((v): v is number => v !== undefined).sort((a, b) => a - b);
    if (ts.length < 2) { rec.spread.push(null); continue; }
    const first = ts[0];
    rec.spread.push([r2(first), r2(ts.slice(1).reduce((a, v) => a + v - first, 0) / (ts.length - 1)), r2(ts[ts.length - 1] - first)]);
  }
  rec.end = end;
  rec.duration = r3(t);
  rec.simSeconds = r2(sim.time);
  const grid: number[] = [];
  for (let i = 0; i < gridN.length; i++) if (gridN[i]) grid.push(i, gridN[i], Math.round(gridV[i]));
  return { record: rec, acc: { bins: Array.from(bins, r3), grid, lines } };
}

function distAgrees(kz: K[], rank: Int32Array, prog: (q: K) => number) {
  const s = [...kz].sort((a, b) => rank[a.k.id] - rank[b.k.id]);
  let ok = 0;
  for (let i = 1; i < s.length; i++) if (prog(s[i - 1]) > prog(s[i]) - 0.5) ok++;
  return ok >= (s.length - 1) * 0.8 && new Set(kz.map(prog)).size > 1;
}
