/**
 * Normalised read model of a race for HUD and results.
 * Reads engine fields first-class and picks up richer gameplay state when an adapter exposes it
 * (`sim.services.race`, `sim.services.items`, `sim.services.hud`).
 */
import type { RaceSim } from '../../sim/sim';
import type { KartState } from '../../sim/types';
import { engineMode, type Catalog } from './catalog';

export interface SlotView { id: string; count: number; rolling: boolean; /** 0..1 progress of the roulette. */ roll: number }
export interface ThreatView { key: string; item: string; kind: string; eta: number; /** 0 ahead, + left, ±PI behind. */ bearing: number; distance: number; rank: number }
export interface EffectView { kind: string; item?: string; time: number; total: number }
export interface KartView { index: number; name: string; racerId: string; kartId: string; color: string; place: number; isPlayer: boolean; ghost: boolean; out: boolean; finished: boolean; time: number | null; estimated: boolean; lapTimes: number[]; state: KartState }
export interface KnockoutView {
  cutoff: number; leg: number; legs: number; seatsLeft?: number; timeToGate?: number;
  status?: 'safe' | 'edge' | 'risk' | 'out'; /** Seconds of cushion over the cut. */ margin?: number;
  alive?: number; final?: boolean; closing?: boolean; through?: number[];
  gate?: { index: number; pos: { x: number; z: number }; heading: number } | null;
}
export interface RaceView {
  mode: string; phase: 'intro' | 'countdown' | 'racing' | 'finished';
  clock: number; countdown: number; sprint: boolean;
  /** 1-based lap or section. */ lap: number; laps: number; finalLap: boolean;
  place: number; total: number; coins: number; coinCap: number; speed: number; topSpeed: number;
  slots: [SlotView | null, SlotView | null]; itemsOn: boolean;
  effects: EffectView[]; threats: ThreatView[];
  wrongWay: boolean; wrongWayTurn: -1 | 0 | 1;
  finished: boolean; progress: number; driftLevel: number; drifting: boolean; boosting: boolean; assist: boolean;
  /** Seconds ahead of (-) or behind (+) the echo, when known. */ delta: number | null;
  knockout: KnockoutView | null;
  resultsReady: boolean;
  me: KartView; kart: KartState;
  /** All karts by index (includes ghosts). */ karts: KartView[];
  /** Competing karts in place order. */ order: KartView[];
}

const THREAT_RANK: Record<string, number> = { leader_attack: 0, hunter: 0, homing_projectile: 1, seeker: 1, invincibility: 2, kart: 2, straight_projectile: 3, shot: 3, area_blast: 3, blast: 3 };

export function gameplayOf(sim: RaceSim): any {
  const s = sim.services ?? {};
  for (const k of ['race', 'gameplay', 'gameplayRace']) { const r = s[k]?.race ?? s[k]; if (r && Array.isArray(r.racers)) return r; }
  for (const r of Object.values(s)) if (r && Array.isArray(r.racers) && 'phase' in r) return r;
  return null;
}
function itemsOf(sim: RaceSim, gp: any): any {
  const i = gp?.items ?? sim.services?.items;
  return i && Array.isArray(i.racers) ? i : null;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Stateful reader: keeps timers for effects and fallback wrong-way detection. */
export class RaceReader {
  private totals = new Map<string, number>();
  private wrong = 0;
  private lastT = -1;
  readonly view: RaceView;
  constructor(readonly sim: RaceSim, public focus: number, readonly cat: Catalog) {
    const players = sim.karts.findIndex((k) => k.kind === 'player' || k.ext?.autoplay);
    const karts: KartView[] = sim.karts.map((k, i) => {
      const r = cat.racer(k.racerId);
      const generic = !k.name || /^Racer \d+$/.test(k.name);
      return { index: i, name: generic && cat.hasRacer(k.racerId) ? r.name : k.name, racerId: k.racerId, kartId: k.kartId, color: r.color, place: i + 1, isPlayer: i === players, ghost: k.kind === 'ghost', out: false, finished: false, time: null, estimated: false, lapTimes: [], state: k };
    });
    const mode = engineMode(sim.config.mode);
    this.view = { mode, phase: 'countdown', clock: 0, countdown: 0, sprint: sim.track.def.layout === 'sprint', lap: 1, laps: 1, finalLap: false, place: 1, total: 1, coins: 0, coinCap: this.cap(), speed: 0, topSpeed: 28, slots: [null, null], itemsOn: mode === 'timetrial' || sim.config.items, effects: [], threats: [], wrongWay: false, wrongWayTurn: 0, finished: false, progress: 0, driftLevel: 0, drifting: false, boosting: false, assist: false, delta: null, knockout: null, resultsReady: false, me: karts[focus] ?? karts[0], kart: sim.karts[focus] ?? sim.karts[0], karts, order: [] };
    this.update();
  }
  private cap() { const s = this.sim.services?.hud?.coinCap ?? this.sim.services?.coinCap; return typeof s === 'number' ? s : this.cat.coinCap; }
  private total(key: string, t: number) { const m = this.totals.get(key) ?? 0; const n = t > m + 0.05 || m === 0 ? t : m; this.totals.set(key, n); return n || 1; }

  update(): RaceView {
    const { sim, view: v, cat } = this;
    const gp = gameplayOf(sim), items = itemsOf(sim, gp), hud = sim.services?.hud ?? {};
    const i = Math.max(0, Math.min(sim.karts.length - 1, this.focus));
    const k = sim.karts[i], g = gp?.racers[i], st = sim.status;
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(0.5, sim.time - this.lastT)); this.lastT = sim.time;

    v.phase = st.phase; v.clock = Math.max(0, st.clock); v.countdown = Math.max(0, st.countdown);
    v.kart = k; v.me = v.karts[i];

    for (const kv of v.karts) {
      const s = (kv.state = sim.karts[kv.index]), r = gp?.racers[kv.index];
      kv.place = r?.place ?? s.progress.place; kv.finished = r?.finished ?? s.progress.finished; kv.out = !!(r?.out ?? s.ext?.race?.out);
      kv.time = kv.finished ? (r?.finishTime ?? s.progress.finishTime) : null; kv.lapTimes = r?.lapTimes ?? s.progress.lapTimes; kv.ghost = s.kind === 'ghost';
    }
    for (const row of gp?.result?.rows ?? []) { const kv = v.karts[row.racer]; if (kv) { kv.place = row.place; kv.time = row.time; kv.estimated = !!row.estimated; } }
    v.order = v.karts.filter((x) => !x.ghost).sort((a, b) => a.place - b.place);
    v.total = v.order.length; v.place = v.me.place; v.finished = v.me.finished;

    const dist = g?.dist ?? k.progress.distance, L = Math.max(1, sim.track.length);
    const sectors = sim.track.def.sectors;
    if (g && gp.segments) { v.laps = gp.segments; v.lap = g.lap; }
    else if (v.sprint && sectors?.length && st.laps <= 1) { v.laps = sectors.length + 1; v.lap = 1 + sectors.filter((s) => k.s >= s).length; }
    else { v.laps = Math.max(1, st.laps); v.lap = k.progress.lap + 1; }
    v.lap = Math.max(1, Math.min(v.laps, v.lap)); v.finalLap = v.laps > 1 && v.lap === v.laps;
    v.progress = clamp01(dist / (gp?.totalDist || L * Math.max(1, st.laps)));

    v.coins = k.coins; if (k.coins > v.coinCap) v.coinCap = k.coins;
    v.speed = k.speed;
    v.topSpeed = gp?.topSpeed ?? sim.controller.topSpeed?.(k, sim) ?? 28 * cat.speedClass(sim.config.speedClass).scale;
    v.driftLevel = k.drift.level; v.drifting = k.drift.active; v.boosting = k.boost.time > 0; v.assist = k.assist;

    const ri = items?.racers[i] ?? k.ext?.gpItems;
    for (let n = 0; n < 2; n++) {
      let id: string | null = null, count = 0, roll = 0, tot = 0;
      if (ri?.slots) { const s = ri.slots[n]; if (s?.id || s?.roll > 0) { id = s.id ?? 'rolling'; count = s.charges ?? 1; roll = s.roll ?? 0; tot = s.rollTotal ?? 0; } }
      else { const s = k.items[n]; if (s) { id = s.id; count = s.count; roll = s.rolling; } }
      const key = `roll${n}`;
      if (!id) { v.slots[n] = null; this.totals.delete(key); continue; }
      if (roll <= 0) this.totals.delete(key);
      v.slots[n] = { id, count, rolling: roll > 0, roll: roll > 0 ? clamp01(1 - roll / (tot || this.total(key, roll))) : 1 };
    }
    v.itemsOn = v.mode === 'timetrial' || !!sim.config.items || !!(v.slots[0] || v.slots[1]);

    v.effects.length = 0;
    if (ri?.effects) for (const e of ri.effects) { if (e.time > 0 && e.kind !== 'protected') v.effects.push({ kind: e.kind, item: e.item, time: e.time, total: e.total || this.total('e' + e.kind, e.time) }); }
    else for (const e of k.effects) if (e.time > 0 && Number.isFinite(e.time)) v.effects.push({ kind: e.kind, item: e.source, time: e.time, total: this.total('e' + e.kind, e.time) });

    v.threats.length = 0;
    if (!v.finished) {
      const list = (typeof hud.threats === 'function' ? hud.threats(i) : undefined) ?? ri?.threats;
      if (list) for (const t of list) v.threats.push({ key: `${t.entity}:${t.from}`, item: t.item ?? '', kind: t.kind ?? '', eta: t.eta ?? 2, bearing: t.bearing ?? Math.PI, distance: t.distance ?? 0, rank: THREAT_RANK[cat.item(t.item ?? '').role] ?? THREAT_RANK[t.kind] ?? 4 });
      else if (!ri) for (const e of sim.entities) {
        if (!e.alive || e.owner === i || (e.data?.target ?? -1) !== i || !(THREAT_RANK[cat.item(e.type).role] !== undefined)) continue;
        const dx = e.pos.x - k.pos.x, dz = e.pos.z - k.pos.z, d = Math.hypot(dx, dz);
        const closing = Math.max(4, Math.hypot(e.vel.x - k.vel.x, e.vel.z - k.vel.z));
        let b = Math.atan2(-dx, -dz) - k.heading; b = Math.atan2(Math.sin(b), Math.cos(b));
        v.threats.push({ key: String(e.id), item: e.type, kind: cat.item(e.type).role, eta: d / closing, bearing: b, distance: d, rank: THREAT_RANK[cat.item(e.type).role] });
      }
      v.threats = v.threats.filter((t) => t.eta <= 3 || t.rank <= 1).sort((a, b) => a.rank - b.rank || a.eta - b.eta).slice(0, 2);
    }

    if (g && g.wrongWay !== undefined) { v.wrongWay = !!g.wrongWay; v.wrongWayTurn = g.wrongWayTurn ?? 1; }
    else if (v.mode !== 'freeroam' && !v.finished && st.phase === 'racing') {
      let diff = sim.track.sampleAt(k.s, k.route !== 'main' ? k.route : undefined).heading - k.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > 2.1 && k.speed > 2) this.wrong += dt; else if (Math.abs(diff) < 1.6) this.wrong = 0;
      v.wrongWay = k.progress.wrongWay || this.wrong > 1.5; v.wrongWayTurn = diff >= 0 ? 1 : -1;
    } else v.wrongWay = false;

    const delta = typeof hud.delta === 'function' ? hud.delta(i) : hud.delta;
    v.delta = typeof delta === 'number' && Number.isFinite(delta) ? delta : null;
    v.knockout = hud.knockout ?? gp?.knockout ?? null;
    v.resultsReady = st.phase === 'finished' || gp?.result != null || (!gp && v.finished && !sim.karts.some((o) => o.kind === 'player' && !o.progress.finished));
    return v;
  }
}

export interface ResultRow { index: number; place: number; name: string; racerId: string; kartId: string; color: string; isPlayer: boolean; time: number; estimated: boolean; gap: number; lapTimes: number[]; bestLap: number; points: number; out: boolean }
export interface RaceResult { trackId: string; mode: string; speedClass: string; laps: number; rows: ResultRow[]; player: ResultRow | null }

export const POINTS = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

/** Snapshot results; unfinished rivals get estimated times. `since` is sim seconds before a non-gameplay finish. */
export function buildResult(r: RaceReader): RaceResult {
  const v = r.update(), sim = r.sim, gp = gameplayOf(sim), total = gp?.totalDist || sim.track.length * Math.max(1, sim.status.laps);
  let prev = 0;
  const rows: ResultRow[] = v.order.map((kv, n) => {
    let time = kv.time, estimated = kv.estimated;
    if (time === null) {
      const d = Math.max(1, gp?.racers[kv.index]?.dist ?? kv.state.progress.distance), clock = Math.max(1, v.clock);
      time = Math.max(prev + 0.1, clock + Math.max(0, total - d) / Math.max(8, d / clock)); estimated = true;
    }
    prev = time;
    const given = gp?.result?.rows?.find((x: any) => x.racer === kv.index)?.points;
    return { index: kv.index, place: n + 1, name: kv.name, racerId: kv.racerId, kartId: kv.kartId, color: kv.color, isPlayer: kv.isPlayer, time, estimated, gap: 0, lapTimes: [...kv.lapTimes], bestLap: kv.lapTimes.length ? Math.min(...kv.lapTimes) : 0, points: given ?? POINTS[n] ?? 0, out: kv.out };
  });
  for (const row of rows) row.gap = row.time - rows[0].time;
  return { trackId: sim.track.def.id, mode: v.mode, speedClass: sim.config.speedClass, laps: sim.status.laps, rows, player: rows.find((x) => x.isPlayer) ?? null };
}
