import {
  createMoveBot,
  expandReplay,
  neutralInput,
  SIM_DT,
  SIM_HZ,
  tuning,
  wrapAngle,
  type Bot,
  type KartInput,
  type KartSession,
  type KartState,
  type KartWorld,
  type Pose,
  type Replay,
} from '../../../sim/kart';

const pick = (a: readonly number[], i: number, d: number) => (a.length ? a[i % a.length] : d);

/** Grid layout with the player in the middle of the pack. Index 0 of the result is the player. */
export function gridFor(spawns: readonly Pose[], rivals: number): { spawns: Pose[]; slots: number[] } {
  if (!spawns.length) spawns = [{ x: 0, y: 0, z: 0, heading: 0 }];
  const count = Math.max(0, Math.min(Math.floor(rivals), spawns.length - 1)) + 1;
  const player = Math.max(0, Math.min(count - 1, Math.floor(count * tuning.stage.gridSlotFrac)));
  const slots = [player];
  for (let i = 0; i < count; i++) if (i !== player) slots.push(i);
  return { spawns: slots.map((s) => ({ ...spawns[s] })), slots };
}

export function makeRival(slot: number, n: number): Bot {
  const t = tuning.stage;
  return createMoveBot({
    rails: n % 2 === 0,
    walls: n % 3 === 1,
    lane: pick(t.rivalLanes, n, 0),
    pace: pick(t.rivalPaces, slot, 1),
    launchLead: pick(t.rivalLaunchLeads, n, 1.6),
  });
}

export function replayInputs(r: Replay): KartInput[][] {
  return r.karts.map((k) => expandReplay(k));
}

export function replayInputAt(inputs: KartInput[][], kart: number, tick: number): KartInput {
  return inputs[kart]?.[tick] ?? neutralInput();
}

export interface RacerProgress {
  s: number;
  /** Unwrapped distance from the start line; negative behind it. */
  dist: number;
  lapsDone: number;
  lapStart: number;
  lastLap: number;
  bestLap: number;
  /** Times of completed laps. */
  lapTimes: number[];
  /** Race time at which the final lap was completed, 0 while racing. */
  finish: number;
  /** 1-based. */
  rank: number;
  /** Grid slot, breaks ties. */
  slot: number;
}

/** Lap timing, ranking and wrong-way detection. Bookkeeping only; never writes to the sim. */
export class RaceTracker {
  racers: RacerProgress[] = [];
  length = 0;
  time = 0;
  wrongWay = false;
  private wrongFor = 0;
  onLap: (kart: number, lapsDone: number, time: number) => void = () => {};

  constructor(
    private session: KartSession,
    slots: readonly number[] = [],
  ) {
    this.racers = session.karts.map((_, i) => ({ slot: slots[i] ?? i, s: 0, dist: 0, lapsDone: 0, lapStart: 0, lastLap: 0, bestLap: 0, rank: 1, lapTimes: [], finish: 0 }));
    session.karts.forEach((k, i) => {
      const p = this.probe(k);
      if (!p) return;
      this.length = p.length;
      const r = this.racers[i];
      r.s = p.s;
      r.dist = p.s > p.length / 2 ? p.s - p.length : p.s;
    });
    this.rank();
  }

  private probe(k: KartState) {
    const w: KartWorld = this.session.world;
    return w.probe?.(k.pos.x, k.pos.y, k.pos.z) ?? null;
  }

  /** For a mid-lap start: keep the pack together relative to racer 0's absolute position. */
  rebase(): void {
    const lead = this.racers[0]?.s ?? 0;
    for (const r of this.racers) r.dist = lead + this.delta(lead, r.s);
    this.rank();
  }

  /** Re-seat one racer after a teleport without awarding a lap. */
  resync(i: number): void {
    const p = this.probe(this.session.karts[i]);
    if (!p) return;
    this.length = p.length;
    const r = this.racers[i];
    r.dist = r.lapsDone * this.length + p.s;
    r.s = p.s;
    if (i === 0) {
      this.wrongFor = 0;
      this.wrongWay = false;
    }
    this.rank();
  }

  private delta(a: number, b: number): number {
    let d = b - a;
    if (d > this.length / 2) d -= this.length;
    else if (d < -this.length / 2) d += this.length;
    return d;
  }

  step(): void {
    const s = this.session;
    if (s.countdownTicks > 0) return;
    this.time += SIM_DT;
    if (this.length <= 0) return;
    // Probing every tick is unnecessary for progress.
    const check = s.tick % 4 === 0;
    for (let i = 0; i < this.racers.length; i++) {
      const k = s.karts[i];
      const r = this.racers[i];
      // Sample every tick near the line for honest lap times.
      if (!check && Math.abs(r.dist - (r.lapsDone + 1) * this.length) > 10) continue;
      if (k.mode === 'recover') continue;
      const p = this.probe(k);
      if (!p) continue;
      r.dist += this.delta(r.s, p.s);
      r.s = p.s;
      if (r.dist >= (r.lapsDone + 1) * this.length) {
        r.lapsDone++;
        r.lastLap = this.time - r.lapStart;
        r.lapStart = this.time;
        r.lapTimes.push(r.lastLap);
        if (r.lapsDone === tuning.stage.laps) r.finish = this.time;
        this.rank();
        if (!r.bestLap || r.lastLap < r.bestLap) r.bestLap = r.lastLap;
        this.onLap(i, r.lapsDone, r.lastLap);
      }
      if (i === 0 && check) {
        const against = Math.abs(wrapAngle(k.heading - p.heading)) > 2.1 &&
          k.speed > 3 && k.mode === 'ground' && Math.abs(p.offset) < p.halfWidth + 6; // ignore side routes
        this.wrongFor = against ? this.wrongFor + 4 / SIM_HZ : Math.max(0, this.wrongFor - 8 / SIM_HZ);
        this.wrongWay = this.wrongFor >= tuning.stage.wrongWaySeconds;
      }
    }
    if (check) this.rank();
  }

  private rank(): void {
    this.racers
      .map((r, i) => ({ r, i }))
      .sort((a, b) => (Math.abs(b.r.dist - a.r.dist) > 0.05 ? b.r.dist - a.r.dist : a.r.slot - b.r.slot))
      .forEach((e, n) => (e.r.rank = n + 1));
  }
}
