// Input recording and playback with periodic state hashes. For debugging and regression tests.
import { hashString } from '../../../core/rng';
import type { RaceConfig, RaceSim } from '../../sim';
import { SIM_HZ, emptyInput, type InputFrame } from '../../types';

const STEPS = 256;
const q = (v = 0) => Math.round(Math.max(-1, Math.min(1, v)) * STEPS);

/** Anything that can be driven tick by tick. */
export interface ReplayTarget {
  apply(kart: number, input: InputFrame): void;
  step(): void;
  hash(): string;
}

/** [repeat, throttle, brake, steer, pitch, flags]; axes are integers in 1/256. */
export type Run = [number, number, number, number, number, number];

export interface Recording<M = unknown> {
  v: 1;
  meta: M;
  ticks: number;
  hashEvery: number;
  tracks: { kart: number; runs: Run[] }[];
  hashes: [number, string][];
}

export function encodeInput(i: Partial<InputFrame>): Run {
  const flags = (i.drift ? 1 : 0) | (i.item ? 2 : 0) | (i.lookBack ? 4 : 0) | (i.respawn ? 8 : 0) | (((i.itemAim ?? 0) + 1) << 4);
  return [1, Math.max(0, q(i.throttle)), Math.max(0, q(i.brake)), q(i.steer), q(i.pitch), flags];
}

export function decodeInput(r: Run, o: InputFrame = emptyInput()): InputFrame {
  o.throttle = r[1] / STEPS; o.brake = r[2] / STEPS; o.steer = r[3] / STEPS; o.pitch = r[4] / STEPS;
  o.drift = !!(r[5] & 1); o.item = !!(r[5] & 2); o.lookBack = !!(r[5] & 4); o.respawn = !!(r[5] & 8);
  o.itemAim = ((r[5] >> 4) - 1) as -1 | 0 | 1;
  return o;
}

/** Drive the target through `step` so it receives exactly the quantised input that is stored. */
export class Recorder<M = unknown> {
  readonly rec: Recording<M>;
  private frames: InputFrame[];
  constructor(private target: ReplayTarget, meta: M, karts: number[], hashEvery = SIM_HZ) {
    this.rec = { v: 1, meta, ticks: 0, hashEvery, tracks: karts.map((kart) => ({ kart, runs: [] })), hashes: [] };
    this.frames = karts.map(() => emptyInput());
  }
  step(inputs: Record<number, Partial<InputFrame> | undefined>): void {
    const rec = this.rec;
    rec.tracks.forEach((t, i) => {
      const r = encodeInput(inputs[t.kart] ?? {});
      const last = t.runs[t.runs.length - 1];
      if (last && last[1] === r[1] && last[2] === r[2] && last[3] === r[3] && last[4] === r[4] && last[5] === r[5]) last[0]++;
      else t.runs.push(r);
      this.target.apply(t.kart, decodeInput(r, this.frames[i]));
    });
    this.target.step();
    if (++rec.ticks % rec.hashEvery === 0) rec.hashes.push([rec.ticks, this.target.hash()]);
  }
  finish(): Recording<M> {
    const { ticks, hashes } = this.rec;
    if (ticks % this.rec.hashEvery !== 0 && hashes[hashes.length - 1]?.[0] !== ticks) hashes.push([ticks, this.target.hash()]);
    return this.rec;
  }
}

export interface PlaybackReport { ok: boolean; ticks: number; checked: number; divergedAt: number | null; expected?: string; actual?: string }

export class Player {
  tick = 0;
  checked = 0;
  divergence: { tick: number; expected: string; actual: string } | null = null;
  private cur: { i: number; left: number; f: InputFrame }[];
  private h = 0;
  constructor(private target: ReplayTarget, readonly rec: Recording, public stopOnDivergence = true) {
    this.cur = rec.tracks.map((t) => ({ i: 0, left: t.runs[0]?.[0] ?? 0, f: emptyInput() }));
  }
  get done() { return this.tick >= this.rec.ticks || (!!this.divergence && this.stopOnDivergence); }
  step(): boolean {
    if (this.done) return false;
    this.rec.tracks.forEach((t, k) => {
      const c = this.cur[k];
      while (c.left === 0 && c.i < t.runs.length - 1) c.left = t.runs[++c.i][0];
      if (c.left > 0) { this.target.apply(t.kart, decodeInput(t.runs[c.i], c.f)); c.left--; }
    });
    this.target.step();
    this.tick++;
    const h = this.rec.hashes[this.h];
    if (h && h[0] === this.tick) {
      this.h++; this.checked++;
      const actual = this.target.hash();
      if (actual !== h[1] && !this.divergence) this.divergence = { tick: this.tick, expected: h[1], actual };
    }
    return true;
  }
  run(onTick?: () => void): PlaybackReport {
    while (this.step()) onTick?.();
    const d = this.divergence;
    return { ok: !d, ticks: this.tick, checked: this.checked, divergedAt: d?.tick ?? null, expected: d?.expected, actual: d?.actual };
  }
}

/** Hash of physics-relevant state. Race progress and items are included; scratch bags and mods are not. */
export function hashSim(sim: RaceSim): string {
  const parts: unknown[] = [sim.tick, sim.status.phase, sim.status.order];
  for (const k of sim.karts)
    parts.push([k.pos.x, k.pos.y, k.pos.z, k.heading, k.speed, k.mode, k.coins, k.boost.time, k.drift.level, k.items[0]?.id, k.items[1]?.id, k.progress.distance, k.progress.lap]);
  for (const e of sim.entities) if (e.active) parts.push([e.type, e.pos.x, e.pos.z]);
  const s = JSON.stringify(parts);
  return hashString(s).toString(16).padStart(8, '0') + hashString(s.length + ':' + s.slice(s.length >> 1)).toString(16).padStart(8, '0');
}

export const simTarget = (sim: RaceSim): ReplayTarget => ({
  apply: (k, i) => { sim.forced.set(k, { ...i }); },
  step: () => { sim.step(); sim.drainEvents(); },
  hash: () => hashSim(sim),
});

export interface SimMeta { track: string; version: string; config: RaceConfig }

export function recordSim(sim: RaceSim, karts = sim.karts.filter((k) => k.kind === 'player').map((k) => k.id), hashEvery = SIM_HZ) {
  const meta: SimMeta = { track: sim.track.def.id, version: sim.track.def.version ?? '', config: JSON.parse(JSON.stringify(sim.config)) };
  return new Recorder(simTarget(sim), meta, karts, hashEvery);
}

export function replaySim(rec: Recording<SimMeta>, create: (track: string, config: RaceConfig) => RaceSim): { sim: RaceSim; player: Player } {
  const sim = create(rec.meta.track, JSON.parse(JSON.stringify(rec.meta.config)));
  if ((sim.track.def.version ?? '') !== rec.meta.version) throw new Error(`Recording is for track version "${rec.meta.version}"`);
  return { sim, player: new Player(simTarget(sim), rec) };
}
