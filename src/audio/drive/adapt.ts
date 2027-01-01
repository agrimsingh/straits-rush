/**
 * Converters from game state shapes into driver frames. Accepts the shared sim contracts
 * (src/sim) and, loosely typed, the handling/gameplay team's own KartState, KartEvent and Race.
 */
import type { V3 } from '../mix/commands';
import { courseOf, type CourseEnv } from './course';
import { itemFamily, kframe, type AEvent, type AListener, type AScene, type EFrame, type KFrame, type KMode } from './frame';

type Any = any;
const fin = (x: Any) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
export const v3 = (p: Any): V3 => (Array.isArray(p) ? [fin(p[0]), fin(p[1]), fin(p[2])] : p ? [fin(p.x), fin(p.y), fin(p.z)] : [0, 0, 0]);
const r2 = (x: number) => Math.round((x || 0) * 100) / 100;
const r3 = (x: number) => Math.round((x || 0) * 1000) / 1000;
export const q3 = (p: V3): V3 => [r2(p[0]), r2(p[1]), r2(p[2])];

const FX_ITEM: Record<string, string> = { itemBoost: 'kopi_boost', boost: 'kopi_boost', invincible: 'showtime', guard: 'chope_lane', shield: 'chope_lane', pulling: 'tow_line' };
const RAW_SURF = new Set(['kerb', 'grass', 'dirt', 'sand']);
const SPIN = new Set(['spinout', 'tumble', 'stunned']);

export interface AdaptExtra { grid?: boolean; input?: Any; top?: number; kart?: string; items?: Any; racer?: Any; index?: number }

function modeOf(k: Any): KMode {
  const m = k.mode;
  if (m === 'respawn' || m === 'recover') return 'recover';
  if (m === 'glide' || m === 'rail' || m === 'wall' || m === 'water') return m;
  if (m === 'air' || k.airborne || k.grounded === false) return 'air';
  if (k.onWater || k.surface === 'water') return 'water';
  return 'ground';
}

/** Build a KFrame from almost any kart-like object. Only `pos` or `speed` is needed. */
export function adaptKart(k: Any, x: AdaptExtra = {}): KFrame {
  if (Array.isArray(k.p) && k.fx) return k as KFrame;
  const id = typeof k.id === 'number' ? k.id : x.index ?? 0;
  // The handling controller keeps details (wall contact, stall, charge) in ext.handling.
  const hd: Any = k.ext?.handling?.mode ? k.ext.handling : k;
  const items = x.items ?? (k.ext?.gpItems ? { effects: k.ext.gpItems.effects, threats: k.ext.gpItems.threats } : undefined);
  const inp = x.input ?? x.racer?.input ?? k.input ?? k.prevInput;
  const h = k.heading ?? 0, speed = k.speed ?? 0;
  const v: V3 = k.vel ? v3(k.vel) : [-Math.sin(h) * speed, 0, -Math.cos(h) * speed];
  const d = k.drift && typeof k.drift === 'object' ? k.drift : null;
  const drifting = d ? d.active : typeof k.driftDir === 'number' ? k.driftDir !== 0 : !!k.drift;
  const slip = d ? d.angle : k.slipAngle ?? 0;
  const eff: Any[] = items?.effects ?? k.effects ?? [];
  const fx: string[] = [];
  let spin = hd.mode === 'knocked' || hd.knockTime > 0 ? 1 : 0;
  if (items && !spin) for (const e of k.effects ?? []) if (SPIN.has(e.kind)) spin = 1;
  for (const e of eff) {
    if (SPIN.has(e.kind)) { spin = 1; continue; }
    if (e.kind === 'protected' || e.kind === 'hooked') continue;
    const it = itemFamily(e.item) || (e.item === undefined && e.source && FX_ITEM[e.kind] && e.source.includes('_') ? itemFamily(e.source) : '') || FX_ITEM[e.kind] || '';
    if (it && !fx.includes(it)) fx.push(it);
  }
  const prog = x.racer ?? k.progress ?? {};
  const slots: Any[] = items?.slots ?? k.items ?? [];
  const top = x.top || (typeof k.topSpeed === 'number' ? k.topSpeed : 30 * (k.stats?.topSpeed ?? 1));
  const boost = k.boost?.time ?? k.boostTime ?? (k.boost === true ? 1 : typeof k.boost === 'number' ? k.boost : 0);
  const mode = modeOf(k);
  const f = kframe(id, {
    kart: x.kart ?? x.racer?.entrant?.kart ?? (typeof k.kartId === 'string' ? k.kartId : typeof k.kart === 'string' ? k.kart : 'quayside'),
    p: q3(v3(k.pos ?? k.position)), v: q3(v), h: r3(h), s: r2(speed), top: r2(top),
    th: hd.stallTime > 0 ? 0 : inp ? r2(inp.throttle) : k.throttle !== undefined ? r2(k.throttle) : -1,
    br: r2(hd.driftBraking ? 1 : inp?.brake ?? k.brake), st: r2(inp?.steer ?? k.steer),
    m: mode, surf: String(hd !== k && mode === 'ground' && RAW_SURF.has(hd.surface) && !RAW_SURF.has(k.surface) ? hd.surface : k.surface ?? 'asphalt'),
    off: r2(typeof k.offroad === 'number' ? k.offroad : k.onOffroad || k.offroad ? 1 : 0),
    air: r2(k.airTime), dr: drifting ? d?.level ?? k.driftLevel ?? 0 : -1, hop: (d ? d.hopping : k.hopping) ? 1 : 0,
    bo: k.boostSource === 'coin' || k.boost?.source === 'coins' ? 0 : r2(boost), draft: r2(hd.drafting ? Math.max(0.3, hd.draftCharge ?? 0.5) : k.slipstream ?? hd.draftCharge ?? 0),
    grid: (x.grid ?? (k.mods?.canDrive === false || hd.mode === 'countdown')) ? 1 : 0,
    wall: hd.wallTime > 0 && mode !== 'wall' ? 1 : 0, spin, slide: r2(Math.abs(slip ?? 0)),
    coins: k.coins ?? 0, place: prog.place ?? id + 1, wrong: prog.wrongWay ? 1 : 0, fin: prog.finished || prog.out ? 1 : 0,
    roll: slots.some((s) => s && (s.roll > 0 || s.rolling > 0)) ? 1 : 0, fx,
  });
  if (k.kind === 'ai') f.ai = 1;
  if (f.dr > 0 && hd.chargeFrac > 0) f.cf = r2(Math.min(1, hd.chargeFrac));
  const t = items?.threats?.[0];
  if (t) f.thr = [itemFamily(t.item) || 'showtime', r2(t.eta), r2(t.bearing)];
  return f;
}

export function adaptEntity(e: Any): EFrame | null {
  if (!e || e.alive === false) return null;
  const d = e.data ?? {};
  const item = itemFamily(e.item ?? d.item ?? d.family ?? e.type);
  if (!item || /^(coin|pickup|itemBox|itembox|box|guli|tingkat)/.test(item) && item !== 'guli_tin') return null;
  if (d.modes && !d.item) return null;
  return { id: d.entity ?? e.id, item, kind: e.kind ?? d.kind ?? 'shot', ph: e.phase ?? d.phase ?? 'fly', t: r2(e.phaseT ?? d.phaseT), p: q3(v3(e.pos)), v: q3(v3(e.vel)), own: e.owner ?? -1, tgt: e.target ?? d.target ?? -1 };
}

const P = (p: Any) => (p ? q3(v3(p)) : undefined);

/** Items API event -> driver event. */
export function adaptItemEvent(e: Any): AEvent | null {
  const b: AEvent = { e: 'i.' + e.type, k: e.racer ?? e.kart, o: e.target, v: e.value, s: itemFamily(e.item), id: e.entity, p: P(e.pos) };
  if (e.type === 'used' && e.item && e.item !== b.s) b.u = e.item;
  if (e.tier) b.t = e.tier;
  if (e.effect) b.u = e.effect;
  if (e.phase) b.u = e.phase;
  if (e.by) b.u = e.by;
  if (e.reason) b.u = e.reason;
  return b;
}

/** Accepts a sim event, a handling KartEvent, a gameplay RaceEvent or an ItemEvent. */
export function adaptEvent(e: Any): AEvent | null {
  if (!e) return null;
  if (e.e) return e;
  const type: string = e.type ?? '';
  if (type === 'item:event') return adaptItemEvent({ ...e, type: e.kind });
  if (type === 'race:event') return raceEvent(e);
  if (type.startsWith('flow:')) return null;
  if (type.startsWith('errand:') || type.startsWith('roam:') || type.startsWith('clock:')) return modeEvent(type, e);
  if (typeof type !== 'string' || !type) return null;
  if (type.startsWith('item:') || ('racer' in e && 'entity' in e && 'item' in e)) return adaptItemEvent({ ...e, type: type.replace(/^item:/, '') });
  const k = e.kart ?? e.racer;
  const core = !('racer' in e) && !('value' in e);
  if (!core) {
    const b = { k, v: e.value, l: e.level, o: e.target, p: P(e.pos) };
    switch (type) {
      case 'countdown': return { e: 'count', v: e.value };
      case 'go': return { e: 'go' };
      case 'launch': return { e: 'launch', k, v: e.value };
      case 'stall': return { e: 'stall', k };
      case 'hop': return { e: 'hop', k };
      case 'driftStart': return { e: 'drift', k };
      case 'chargeLevel': return { e: 'tier', k, l: e.level };
      case 'driftEnd': return { e: 'driftEnd', k, l: e.level };
      case 'boostStart': return { e: 'boost', k, s: e.source, l: e.level, v: e.value };
      case 'boostEnd': return { e: 'boostEnd', k };
      case 'takeoff': return { e: 'takeoff', k };
      case 'land': return { e: 'land', k, v: e.value };
      case 'trick': return { e: 'trick', k };
      case 'coin': return { e: 'coin', k, v: e.value, l: 1 };
      case 'wall': return { ...b, e: 'wall' };
      case 'bump': return { e: 'bump', k, o: e.level, v: e.value };
      case 'surface': return { e: 'surface', k };
      case 'recoverStart': return { e: 'rescue', k };
      case 'respawn': return { e: 'respawn', k };
      case 'knocked': return { e: 'knock', k, v: e.value };
      case 'draftStart': return { e: 'draft', k, s: 'state' };
      case 'lap': return { e: 'lap', k, v: e.value };
      case 'finalLap': return { e: 'final', k };
      case 'overtake': return { e: 'pass', k, o: e.target, v: e.value };
      case 'wrongWay': return { e: 'wrong', k };
      case 'finished': return { e: 'finish', k, v: e.value };
      case 'eliminated': return { e: 'finish', k, v: 12, s: 'out' };
      case 'resultsReady': return { e: 'results' };
    }
    return common(type, k);
  }
  switch (type) {
    case 'countdown': return e.count > 0 ? { e: 'count', v: e.count } : null;
    case 'raceStart': return { e: 'go' };
    case 'rocketStart': return e.quality === 'burnout' ? { e: 'stall', k } : { e: 'launch', k, v: e.quality === 'perfect' ? 1 : 0.6 };
    case 'hop': return { e: 'hop', k };
    case 'driftStart': return { e: 'drift', k };
    case 'driftLevel': return { e: 'tier', k, l: e.level };
    case 'driftEnd': return { e: 'driftEnd', k, l: e.level };
    case 'boost': return { e: 'boost', k, s: e.source, l: e.level ?? 0, v: e.duration };
    case 'boostEnd': return { e: 'boostEnd', k };
    case 'trick': return { e: 'trick', k };
    case 'takeoff': return { e: 'takeoff', k };
    case 'land': return { e: 'land', k, v: e.impact, t: e.surface, o: e.airTime };
    case 'slipstream': return e.active ? { e: 'draft', k } : { e: 'draftEnd', k };
    case 'surfaceChange': return { e: 'surface', k, s: e.surface, t: e.prev };
    case 'splash': return { e: 'splash', k, v: e.impact <= 1 ? e.impact * 16 : e.impact };
    case 'wallHit': return { e: 'wall', k, v: e.impact };
    case 'bump': return { e: 'bump', k, o: e.other, v: e.impact };
    case 'hit':
      return e.blocked ? { e: 'i.blocked', k, o: e.by, s: itemFamily(e.source), u: 'sim' } : { e: 'i.hit', k, o: e.by, s: itemFamily(e.source), t: e.kind, u: 'sim' };
    case 'fall': case 'stuck': return { e: 'rescue', k };
    case 'respawn': return { e: 'respawn', k };
    case 'coin': return { e: 'coin', k, v: e.total, l: e.delta };
    case 'itemBox': return { e: 'i.pickup', k, id: e.box, v: 1, u: 'sim' };
    case 'itemGet': return { e: 'i.granted', k, s: itemFamily(e.item), v: e.slot, u: 'sim' };
    case 'itemUse': return { e: 'i.used', k, s: itemFamily(e.item), u: e.item, t: 'sim' };
    case 'entityDestroy': return { e: 'i.expired', s: itemFamily(e.entityType), id: e.entity, p: P(e.pos), t: 'sim', u: 'time' };
    case 'lap': return { e: e.final ? 'final' : 'lap', k, v: e.lap };
    case 'overtake': return { e: 'pass', k, v: e.place };
    case 'finish': return { e: 'finish', k, v: e.place };
    case 'raceEnd': return { e: 'results' };
    case 'hazard': return { e: 'knock', k, s: e.hazard };
  }
  return common(type, k);
}
function common(type: string, k: number): AEvent | null {
  switch (type) {
    case 'glideStart': return { e: 'glide.on', k };
    case 'glideEnd': return { e: 'glide.off', k };
    case 'railStart': return { e: 'rail.on', k };
    case 'railEnd': return { e: 'rail.off', k };
    case 'wallRideStart': return { e: 'wallride.on', k };
    case 'wallRideEnd': return { e: 'wallride.off', k };
  }
  return null;
}

export const phaseOf = (p: string | undefined) => (p === 'intro' ? 'countdown' : p === 'done' ? 'finished' : p ?? 'racing');

/** Find a gameplay-team Race or ItemSystem attached by an adapter hook. */
export function findGameplay(sim: Any): { race?: Any; items?: Any } {
  const sv = sim?.services ?? {};
  const looksRace = (o: Any) => o && Array.isArray(o.racers) && o.items;
  const looksItems = (o: Any) => o && Array.isArray(o.racers) && o.entities;
  const race = [sv.race, sv.gameplay, sv.race?.race, sv.gameplay?.race, sim?.race].find(looksRace);
  const items = race?.items ?? [sv.items, sv.items?.system, sv.items?.state, sim?.data?.items].find(looksItems);
  return { race, items };
}

/** `race:event` from the gameplay race hook. */
function raceEvent(e: Any): AEvent | null {
  const k = e.kart;
  switch (e.kind) {
    case 'countdown': return { e: 'count', v: e.value };
    case 'go': return { e: 'go' };
    case 'lap': return { e: 'lap', k, v: e.value };
    case 'finalLap': case 'finalCue': return { e: 'final', k };
    case 'gate': return { e: 'gate', k };
    case 'overtake': return { e: 'pass', k, o: e.target, v: e.value };
    case 'wrongWay': return { e: 'wrong', k };
    case 'missedCheckpoint': return { e: 'wrong', k };
    case 'finished': return { e: 'finish', k, v: e.value, s: 'gp' };
    case 'eliminated': return { e: 'finish', k, v: e.value || 12, s: 'out' };
    case 'resultsReady': return { e: 'results' };
  }
  return null;
}

const cueEv = (s: string, t?: string, v?: number): AEvent => ({ e: 'cue', s, ...(t ? { t } : {}), ...(v ? { v } : {}) });
/** Time-trial and free-roam mode events. */
function modeEvent(type: string, e: Any): AEvent | null {
  switch (type) {
    case 'clock:result': return e.result?.outcome?.personalBest || e.result?.beatPacer ? { e: 'record', k: e.kart } : null;
    case 'errand:discovered': return cueEv('ui.unlock', 'race.lap');
    case 'errand:offer': return e.id ? cueEv('ui.move') : null;
    case 'errand:start': return cueEv('ui.start', 'race.lap');
    case 'errand:count': return e.count > 0 ? { e: 'count', v: e.count } : { e: 'go' };
    case 'errand:progress': return cueEv(e.stunt ? 'ui.points' : 'drift.tier.1', 'guli.get');
    case 'errand:knock': return cueEv('ui.error');
    case 'errand:end':
      if (e.status === 'passed') return { e: 'award', s: e.grade === 'gold' ? 'record|finishWin' : 'finishMid', t: 'race.go' };
      return e.status === 'failed' ? { e: 'award', s: 'finishLow', t: 'race.wrongway' } : null;
    case 'roam:collected': return cueEv('guli.full', 'guli.get');
    case 'roam:waypoint': return e.arrived ? cueEv('ui.unlock', 'race.lap') : null;
  }
  return null;
}

/** Core events that duplicate `race:event`. */
const RACE_DUP = new Set(['countdown', 'raceStart', 'lap', 'overtake', 'finish', 'raceEnd']);

/** Per-race reader over a RaceSim. Construct once per race. */
export class SimReader {
  readonly ev: AEvent[] = [];
  private offs: (() => void)[];
  private seenItems: boolean;
  private race: Any;
  private items: Any;
  private raceFwd = false;
  private looks = 0;
  private readonly handling: boolean;
  private tops: number[] = [];
  private fwd = false;
  constructor(readonly sim: Any) {
    this.seenItems = false;
    this.look();
    const h = sim.services?.handling;
    this.handling = typeof h?.onEvent === 'function';
    // These run inside sim.step, which does not isolate listeners.
    this.offs = [sim.on((e: Any) => { try { this.push(e); } catch { /* skip malformed events */ } })];
    // Manual recoveries and draft pickups have no core event.
    if (this.handling) try {
      this.offs.push(h.onEvent((e: Any) => {
        try {
          if (e?.type === 'recoverStart') this.add({ e: 'rescue', k: e.kart });
          else if (e?.type === 'draftStart') this.add({ e: 'draft', k: e.kart, s: 'state' });
        } catch { /* skip */ }
      }));
    } catch { /* optional */ }
    this.measure();
  }
  private look() {
    this.looks++;
    const g = findGameplay(this.sim);
    this.race = g.race ?? this.race; this.items = g.items ?? this.items;
    if (this.items) this.seenItems = true;
  }
  private measure() { this.sim.karts.forEach((k: Any, i: number) => { let t = 0; try { t = this.sim.controller?.topSpeed?.(k, this.sim); } catch { /* keep default */ } this.tops[i] = t && t > 5 && t < 200 ? t : 30; }); }
  private add(a: AEvent) { if (this.ev.length < 512) this.ev.push(a); }
  private addItem(a: AEvent | null) {
    // Bursts appear already striking, with no phase change to announce them.
    if (a?.e === 'i.spawned' && (a.u === 'strike' || a.u === 'windup')) a = { ...a, e: 'i.phase' };
    if (a && a.e !== 'i.rollStart' && a.e !== 'i.spawned' && a.e !== 'i.effectStart' && a.e !== 'i.coins') this.add(a);
  }
  push(e: Any) {
    const type = e?.type;
    if (typeof type !== 'string') return;
    if (type === 'race:event') this.raceFwd = true;
    else if (this.raceFwd && RACE_DUP.has(type)) return;
    if (type === 'item:event') {
      this.fwd = this.seenItems = true;
      if (!this.items) this.look();
      this.addItem(adaptEvent(e));
      return;
    }
    if (this.seenItems && (e.type === 'itemBox' || e.type === 'itemGet' || e.type === 'itemUse' || e.type === 'entityDestroy')) return;
    const a = adaptEvent(e);
    if (!a) return;
    if (a.e.startsWith('i.')) {
      if (this.seenItems) {
        // Knocks from traffic or an invincible rival may arrive only as core hits.
        if (e.type !== 'hit' || e.blocked) return;
        this.add({ e: 'knock', k: e.kart, s: a.s, t: 'late' });
        return;
      }
      if (!(a.u === 'sim' || a.t === 'sim')) this.seenItems = true;
    }
    this.add(a);
  }
  /** Whether per-tick draining might be needed. */
  get needsTicks() { return !!this.items && !this.fwd; }
  /** Drain item events for bridges that expose the item system without forwarding `item:event`. */
  tick() {
    if (this.fwd || !this.items?.events) return;
    try { for (const e of this.items.events) this.addItem(adaptItemEvent(e)); } catch { this.fwd = true; }
  }
  read() {
    const sim = this.sim, K: KFrame[] = [];
    if (!this.items && this.looks < 4 && sim.tick > this.looks * 60) this.look();
    const ph = phaseOf(sim.status.phase);
    for (const k of sim.karts) {
      const out = !!k.ext?.race?.out;
      if (k.kind === 'ghost' && !out) continue;
      const r = this.race?.racers?.[k.id];
      const input = r?.input && k.kind === 'ai' ? r.input : sim.inputs[k.id];
      const f = adaptKart(k, { input, top: this.tops[k.id], items: this.items?.racers?.[k.id], racer: r, kart: k.kartId, grid: ph === 'countdown' });
      if (r) f.wrong = k.progress.wrongWay ? 1 : 0;
      if (out) { f.fin = 2; f.fx = []; f.roll = 0; delete f.thr; }
      K.push(f);
    }
    this.progress();
    const E: EFrame[] = [];
    for (const e of this.items ? this.items.entities : sim.entities) { const a = adaptEntity(e); if (a) E.push(a); }
    return { ph, K, E, ev: this.ev.splice(0) };
  }
  private warmed = -1;
  /** Tell the loader how close the field is to the final segment. */
  private progress() {
    if (this.warmed >= 2 || !this.sim.karts.length) return;
    const total = this.race?.totalDist ?? (this.sim.track?.length ?? 0) * (this.sim.status?.laps || 1), segs = this.race?.segments ?? this.sim.status?.laps ?? 0;
    if (!(total > 0) || !(segs > 0)) return;
    let lead = 0;
    for (const k of this.sim.karts) lead = Math.max(lead, k.progress?.distance ?? 0);
    const seg = total / segs, start = total - seg, top = this.race?.topSpeed || 30;
    // From the middle of the penultimate segment, and never later than about 25 s out.
    const at = Math.max(0, Math.min(start - seg / 2, start - top * 25));
    const stage = segs < 2 ? (lead > total * 0.5 ? 2 : 0) : lead >= start - top * 8 ? 2 : lead >= at ? 1 : 0;
    if (stage > this.warmed) { this.warmed = stage; this.add({ e: 'warm', v: stage }); }
  }
  dispose() { for (const o of this.offs) try { o?.(); } catch { /* ignore */ } }
}

/** Scene description for a RaceSim. */
export function simScene(sim: Any, env?: CourseEnv): AScene {
  const id: string = sim.track?.def?.id ?? 'greybox';
  let course;
  if (sim.config?.mode !== 'freeroam' && sim.config?.mode !== 'lepak_cruise') try { course = courseOf(sim.track?.def, sim.track?.track, env); } catch { /* odd track data */ }
  const ks: Any[] = [...(sim.karts ?? [])].sort((a, b) => Number(b.kind === 'player' || !!b.ext?.autoplay) - Number(a.kind === 'player' || !!a.ext?.autoplay));
  return { ...(course ? { course } : {}), items: !!sim.config?.items, karts: [...new Set<string>(ks.map((k) => k.kartId))], track: id, mode: sim.config?.mode ?? 'race', seed: sim.config?.seed ?? 1, laps: sim.status?.laps, coinCap: sim.services?.hud?.coinCap ?? sim.services?.handling?.tuning?.coins?.max ?? sim.config?.options?.coinCap ?? (sim.hooks?.some((h: Any) => h.slot === 'items' && h.stub) ? 20 : 10) };
}

/** Listener for a view. With a followed kart the ear sits near the kart; orientation comes from the camera. */
export function viewListener(cam: V3, fwd: V3, k: KFrame | undefined, index = 0, count = 1): AListener {
  const pan = count > 1 ? (index / (count - 1) - 0.5) * 0.6 : undefined;
  const r = (a: V3): V3 => [r3(a[0]), r3(a[1]), r3(a[2])];
  const near = k && Math.hypot(cam[0] - k.p[0], cam[1] - k.p[1], cam[2] - k.p[2]) < 25;
  const l: AListener = near
    ? { k: k!.id, pos: q3([k!.p[0] + (cam[0] - k!.p[0]) * 0.3, k!.p[1] + 1.2, k!.p[2] + (cam[2] - k!.p[2]) * 0.3]), fwd: r(fwd), vel: k!.v }
    : { k: -1, pos: q3(cam), fwd: r(fwd), vel: [0, 0, 0] };
  if (pan !== undefined) l.pan = r2(pan);
  return l;
}

/** Phase reported to the driver for a scene. */
export const scenePhase = (scene: AScene, ph: string) => (scene.mode === 'freeroam' || scene.mode === 'lepak_cruise' ? 'free' : ph);

/** Hour for ambience: the authored default applies when the game supplied none. */
export function sceneHour(def: Any, given: number | undefined, env: number, defaults: Record<string, { hour: number }> | undefined, alias: (s: string) => string) {
  if (given !== undefined || def?.env?.timeOfDay !== undefined) return env;
  return (defaults?.[def?.id] ?? defaults?.[alias(def?.id ?? '')])?.hour ?? env;
}

/** Water and district lookups from the optional roads service. */
export const courseEnv = (roads: Any): CourseEnv => (roads ? { isWater: roads.isWater && ((x, z) => !!roads.isWater(x, z)), district: roads.districtAt && ((x, z) => roads.districtAt(x, z)) } : {});
