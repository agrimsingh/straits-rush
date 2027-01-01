// Last Train: the back of the field is cut at every gate.
import { ITEM_BY_ID } from '../../items/catalog';
import type { KartController, SimApi } from '../../sim';
import type { ControllerKind, InputFrame } from '../../types';
import { classDef } from '../classes';
import { trophyFor, type Trophy } from '../cup';
import { coreOf, eliminate } from '../race';
import type { Race, RaceConfig, RaceHooks, RaceResult, Racer } from '../types';
import { knockoutAi, type SeatView } from './ai';
import { layoutFor, type KnockoutGate, type KnockoutLayout } from './layout';
import T from './tuning.json';

export type SeatStatus = 'safe' | 'edge' | 'risk' | 'out';

export interface KnockoutOptions {
  /** Laps on loops. Default fits legs of about a minute. */
  laps?: number;
  /** Number of legs including the final. */
  legs?: number;
  /** Keep racing after every human is out. */
  watch?: boolean;
  /** Seconds before a gate in which the leader attack is held. 0 disables. */
  lockLeaderAttack?: number;
  /** False leaves the AI unaware of gates. */
  ai?: boolean;
}

export interface KnockoutRacer {
  id: number;
  /** Gates cleared. */
  passed: number;
  /** Arrival order at each gate cleared. */
  arrivals: number[];
  /** Race seconds at each gate cleared. */
  times: number[];
  status: SeatStatus;
  /** Seconds until the next gate or the finish. */
  eta: number;
  /** Seconds ahead of the first racer outside the seats; negative when outside. */
  margin: number;
  /** Gate index at which this racer went out, -1 otherwise. */
  outAt: number;
  outTime: number;
  /** True once an eliminated kart has left the scene. */
  gone: boolean;
}

export interface KnockoutHud {
  /** Places that survive the next gate; 1 on the final leg. */
  cutoff: number;
  /** 1-based. */
  leg: number;
  legs: number;
  seatsLeft?: number;
  timeToGate?: number;
  status: SeatStatus;
  margin: number;
  alive: number;
  final: boolean;
  /** True in the last 10 s before the gate. */
  closing: boolean;
  /** Racers through the next gate, in order. */
  through: number[];
  gate: KnockoutGate | null;
}

export interface KnockoutAward { racer: number; place: number; trophy: Trophy | null; crests: number; arrivals: number[]; outAt: number }

declare module '../../events' {
  interface SimEventMap {
    'knockout:warn': { kart: number; gate: number; cutoff: number; seatsLeft: number };
    'knockout:pass': { kart: number; gate: number; arrival: number; seatsLeft: number; time: number };
    'knockout:cut': { gate: number; cutoff: number; out: number[]; time: number };
    'knockout:status': { kart: number; status: SeatStatus; previous: SeatStatus };
    'knockout:gone': { kart: number };
    'knockout:result': { awards: KnockoutAward[] };
  }
}

export function knockoutCrests(place: number, arrivals: readonly number[], gates: number): number {
  if (place !== 1) return 0;
  const worst = arrivals.length < gates ? 99 : Math.max(1, ...arrivals);
  return worst <= 3 ? 3 : worst <= 5 ? 2 : 1;
}

export function statusFor(place: number, cutoff: number): SeatStatus {
  const gap = cutoff - place;
  return gap > 1 || (cutoff <= 1 && gap === 0) ? 'safe' : gap >= 0 ? 'edge' : 'risk';
}

const isHuman = (r: Racer) => r.entrant.controller === 'human' || !!r.entrant.proxyHuman;

export class Knockout {
  readonly gates: KnockoutGate[];
  readonly legs: number;
  readonly racers: KnockoutRacer[];
  /** Index of the gate being filled; equals gates.length on the final leg. */
  current = 0;
  /** Racers through each gate, in crossing order. */
  readonly through: number[][];
  alive: number;
  watch: boolean;
  awards: KnockoutAward[] | null = null;
  /** Racer the HUD follows. */
  focus: number;
  readonly hud: KnockoutHud;
  race!: Race;
  private kinds: ControllerKind[];
  private warned: number[];
  private side: number[];
  private views: SeatView[];
  private lock: number;
  private allOutAt = -1;

  constructor(private sim: SimApi, readonly layout: KnockoutLayout, o: KnockoutOptions) {
    this.gates = layout.gates;
    this.legs = this.gates.length + 1;
    this.through = this.gates.map(() => []);
    this.alive = sim.karts.length;
    this.watch = !!o.watch;
    this.lock = o.lockLeaderAttack ?? T.lockLeaderAttack;
    this.kinds = sim.karts.map((k) => k.kind);
    this.focus = Math.max(0, sim.karts.findIndex((k) => k.kind === 'player'));
    this.racers = sim.karts.map((k) => ({ id: k.id, passed: 0, arrivals: [], times: [], status: 'safe', eta: 0, margin: 0, outAt: -1, outTime: 0, gone: false }));
    this.warned = sim.karts.map(() => -1);
    this.side = sim.karts.map(() => 1);
    this.views = sim.karts.map(() => ({ eta: Infinity, margin: Infinity }));
    this.hud = { cutoff: this.gates[0]?.seats ?? 1, leg: 1, legs: this.legs, status: 'safe', margin: 0, alive: this.alive, final: !this.gates.length, closing: false, through: [], gate: this.gates[0] ?? null };
  }

  get finalists() { return this.gates.length ? this.gates[this.gates.length - 1].seats : this.racers.length; }

  /** Seats still open at the gate being filled. */
  seatsLeft(g = this.current): number { return g < this.gates.length ? this.gates[g].seats - this.through[g].length : 0; }

  seat(id: number): SeatView { return this.views[id]; }

  /** Whether the leader attack is held for this racer. */
  locked(id: number): boolean {
    if (this.lock <= 0 || this.current >= this.gates.length) return false;
    const lead = this.race.racers[this.race.order[0]];
    return this.racers[id].passed > this.current || (this.gates[this.current].dist - lead.dist) / this.pace(lead) < this.lock;
  }

  private pace(r: Racer) { return Math.max(this.race.topSpeed * 0.8, r.kart.speed); }

  /** HUD values from any racer's point of view. */
  view(id = this.focus, out: KnockoutHud = { ...this.hud }): KnockoutHud {
    const k = this.racers[id], g = k.outAt >= 0 ? k.outAt : k.passed, gate = this.gates[g] ?? null;
    out.leg = g + 1; out.legs = this.legs; out.final = !gate; out.gate = gate;
    out.cutoff = gate ? gate.seats : 1;
    out.status = k.status; out.margin = k.margin; out.alive = this.alive;
    out.closing = k.outAt < 0 && !this.race.racers[id].finished && k.eta < T.warn;
    out.through = gate ? this.through[g] : [];
    out.timeToGate = k.outAt >= 0 || this.race.racers[id].finished ? undefined : k.eta;
    out.seatsLeft = gate && (out.closing || this.through[g].length > 0) ? this.seatsLeft(g) : undefined;
    return out;
  }

  /** Keep the race going after the humans are out. False once results are in. */
  setWatch(on = true): boolean {
    if (this.race.result) return false;
    this.watch = on;
    return true;
  }

  init(race: Race) {
    this.race = race;
    this.sim.services.knockout = this;
    const hud = (this.sim.services.hud ??= {});
    hud.knockout = this.hud;
    Object.defineProperty(race, 'knockout', { value: this.hud, configurable: true });
    hud.knockoutFor = (id: number) => this.view(id);
    this.maskContacts();
    this.refresh();
  }

  /** Eliminated karts keep their kind, which the HUD relies on, but take no part in contacts. */
  private maskContacts() {
    const ctl = this.sim.controller as KartController & { koWrapped?: boolean };
    const inner = ctl.postStepAll;
    if (!inner || ctl.koWrapped) return;
    ctl.koWrapped = true;
    ctl.postStepAll = (dt, sim) => {
      const ko: Knockout | undefined = sim.services.knockout;
      if (!ko || ko.alive === ko.racers.length) return inner.call(ctl, dt, sim);
      const rs = ko.race.racers;
      for (const r of rs) if (r.out) r.body.kind = 'ghost';
      try { inner.call(ctl, dt, sim); } finally { for (const r of rs) if (r.out) r.body.kind = ko.kinds[r.id]; }
    };
  }

  arrive(r: Racer, g: number, at: number) {
    const gate = this.gates[g], list = this.through[g];
    if (!gate || r.out || g !== this.current || this.racers[r.id].passed !== g) return;
    const k = this.racers[r.id];
    list.push(r.id);
    k.passed = g + 1; k.arrivals.push(list.length); k.times.push(at);
    this.sim.emit('knockout:pass', { kart: r.id, gate: g, arrival: list.length, seatsLeft: gate.seats - list.length, time: at });
    if (list.length >= gate.seats) this.cut(g, at);
  }

  private cut(g: number, at: number) {
    const out = this.race.order.filter((id) => !this.race.racers[id].out && this.racers[id].passed <= g);
    this.current = g + 1;
    for (const id of out) {
      const k = this.racers[id], r = this.race.racers[id];
      k.outAt = g; k.outTime = this.race.time; k.status = 'out'; k.eta = 0;
      this.side[id] = r.loc.offset >= 0 ? 1 : -1;
    }
    if (out.length) eliminate(this.race, ...out);
    this.alive -= out.length;
    for (const id of out) this.race.racers[id].body.kind = this.kinds[id];
    this.sim.emit('knockout:cut', { gate: g, cutoff: this.gates[g].seats, out, time: at });
    if (this.race.racers.some(isHuman) && !this.race.racers.some((r) => isHuman(r) && !r.out) && this.allOutAt < 0) this.allOutAt = this.race.time;
  }

  /** Steer an eliminated kart off to the side. True while it is still moving. */
  drive(r: Racer, f: InputFrame): boolean {
    const k = this.racers[r.id];
    if (k.gone) return false;
    const t = this.race.time - k.outTime;
    f.throttle = t < 0.6 ? 0.6 : 0; f.brake = t > 1 && r.kart.speed > 4 ? 0.6 : 0;
    f.steer = t < 1.2 ? this.side[r.id] * T.peelSteer : 0;
    f.drift = f.item = f.respawn = false; f.pitch = 0;
    return true;
  }

  /** Whether the kart should still be drawn. */
  visible(r: Racer): boolean { return !this.racers[r.id].gone; }

  step() {
    const race = this.race;
    if (race.result) return;
    this.catchUp();
    for (const k of this.racers) {
      if (k.outAt < 0 || k.gone) continue;
      const r = race.racers[k.id];
      if (race.time - k.outTime >= T.peel && this.kinds[k.id] !== 'player') { k.gone = true; r.body.ext.race.out = true; this.sim.emit('knockout:gone', { kart: k.id }); }
    }
    this.refresh();
  }

  /** Credit gates skipped by a deliberate move. */
  private catchUp() {
    if (this.current >= this.gates.length) return;
    const st = coreOf(this.sim)!.flow.st;
    let late = false;
    for (let i = 0; i < st.racers.length; i++) if (!st.racers[i].out && st.racers[i].gates > this.racers[i].passed) late = true;
    if (late) for (const id of [...this.race.order]) {
      const k = this.racers[id];
      if (k.passed === this.current && st.racers[id].gates > k.passed && !this.race.racers[id].out) this.arrive(this.race.racers[id], k.passed, this.race.time);
    }
  }

  private refresh() {
    const race = this.race, order = race.order;
    for (const r of race.racers) {
      const k = this.racers[r.id], v = this.views[r.id];
      if (k.outAt >= 0) { v.eta = Infinity; v.margin = Infinity; continue; }
      const gate = this.gates[k.passed], end = gate ? gate.dist : race.totalDist;
      k.eta = r.finished ? 0 : Math.max(0, end - r.dist) / this.pace(r);
      const seats = gate ? gate.seats : 1, inside = r.place <= seats;
      const rival = race.racers[order[inside ? seats : seats - 1]];
      k.margin = rival && !rival.out ? (r.dist - rival.dist) / race.topSpeed : 99;
      const next = statusFor(r.place, seats);
      if (next !== k.status) {
        if (race.time > 3 && isHuman(r)) this.sim.emit('knockout:status', { kart: r.id, status: next, previous: k.status });
        k.status = next;
      }
      v.eta = gate ? k.eta : Infinity; v.margin = k.margin;
      if (gate && k.eta < T.warn && this.warned[r.id] < k.passed) {
        this.warned[r.id] = k.passed;
        this.sim.emit('knockout:warn', { kart: r.id, gate: k.passed, cutoff: gate.seats, seatsLeft: this.seatsLeft(k.passed) });
      }
      const x = (r.body.ext.knockout ??= { leg: 1, status: 'safe', margin: 0, eta: 0 });
      x.leg = k.passed + 1; x.status = k.status; x.margin = k.margin; x.eta = k.eta;
    }
    this.view(this.focus, this.hud);
  }

  shouldEnd(): boolean | undefined {
    if (this.allOutAt < 0) return undefined;
    const st = coreOf(this.sim)!.flow.st;
    if (st.opts.limit !== null && this.race.time >= st.opts.limit) return true;
    if (this.watch) return this.race.racers.every((r) => r.out || r.finished);
    return this.race.time - this.allOutAt >= T.outGrace;
  }

  finish(res: RaceResult) {
    const fin = this.finalists;
    this.awards = res.rows.map((row) => {
      const k = this.racers[row.racer];
      return { racer: row.racer, place: row.place, trophy: row.place <= fin && !row.out ? trophyFor(row.place) : null, crests: knockoutCrests(row.place, k.arrivals, this.gates.length), arrivals: [...k.arrivals], outAt: k.outAt };
    });
    this.sim.data.knockout = { awards: this.awards };
    this.sim.emit('knockout:result', { awards: this.awards });
  }
}

export const knockoutOf = (sim: SimApi): Knockout | undefined => sim.services.knockout;

/** Mode factory for `registerMode('knockout', ...)`. */
export function knockoutMode(sim: SimApi, config: RaceConfig): RaceHooks | void {
  const raw = sim.config.options.knockout;
  if (raw === false || sim.karts.length < 2 || sim.config.mode === 'battle') return;
  const o: KnockoutOptions = raw && typeof raw === 'object' ? raw : {};
  // Laid out at one speed so a track has the same gates in every class.
  const layout = layoutFor(config.course, classDef('standard').topSpeed, sim.karts.length, o.laps, o.legs);
  const ko = new Knockout(sim, layout, o);
  config.laps = layout.laps;
  config.gates = layout.gates.map((g) => g.dist);
  if (o.ai !== false && !config.ai) config.ai = knockoutAi(ko);
  return {
    init: (race) => ko.init(race),
    onGate: (_, r, g, _n, at) => ko.arrive(r, g, at),
    afterStep: () => ko.step(),
    shouldEnd: () => ko.shouldEnd(),
    onResults: (_, res) => ko.finish(res),
    driveOut: (_, r, f) => ko.drive(r, f),
    showOut: (_, r) => ko.visible(r),
    holdItem: (_, r) => {
      const id = ko.race.items.racers[r.id]?.slots[0].id;
      return !!id && ITEM_BY_ID[id]?.role === 'leader_attack' && ko.locked(r.id);
    },
  };
}
