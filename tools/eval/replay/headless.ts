import fs from 'node:fs';
import { clamp, headingFrom, wrapAngle } from '../../../src/core/math';
import { Rng } from '../../../src/core/rng';
import { fromBase64, sniff } from '../../../src/debug/replay/core/codec';
import { deserializeGhost, ghostFromReplay, type Ghost } from '../../../src/debug/replay/core/ghost';
import { decodeReplay, ReplayRecorder, type RecordOptions, type Replay } from '../../../src/debug/replay/core/replay';
import type { RaceFactory } from '../../../src/debug/replay/core/resim';
import { engineId, sandboxRace } from '../../../src/debug/replay/factory';
import { defaultTrackId, tracks } from '../../../src/sim/registry';
import type { RaceConfig, RaceSim } from '../../../src/sim/sim';
import { emptyInput, MAX_KARTS, SIM_HZ, type InputFrame } from '../../../src/sim/types';
import type { InputScript } from '../capture/spec';

export function readAny(file: string): { bytes: Uint8Array; data: Replay | Ghost } {
  if (!file) throw new Error('missing replay file (see --help)');
  if (!fs.existsSync(file)) throw new Error(`file not found: ${file}`);
  let bytes: Uint8Array = new Uint8Array(fs.readFileSync(file));
  try {
    if (!sniff(bytes)) bytes = fromBase64(new TextDecoder().decode(bytes).trim().replace(/^g1\./, ''));
    return { bytes, data: sniff(bytes) === 'ghost' ? deserializeGhost(bytes) : decodeReplay(bytes) };
  } catch (e) { throw new Error(`${file}: ${(e as Error).message}`); }
}
export const isReplay = (d: Replay | Ghost): d is Replay => 'karts' in d;
export function readReplay(file: string): Replay {
  const d = readAny(file).data;
  if (!isReplay(d)) throw new Error(`${file} is a ghost; this command needs a replay`);
  return d;
}
export const focusOf = (r: Replay) => Math.max(0, r.karts.findIndex((k) => k.kind === 'player' || k.autoplay));

/** Accepts 75, 75.5, 1:15 or 1:15.5. */
export function parseSeconds(v: unknown, def: number): number {
  if (v === undefined) return def;
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?|\.\d+)s?$/.exec(String(v));
  if (!m) throw new Error(`'${v}' is not a time (use 75.5 or 1:15.5)`);
  return Number(m[1] ?? 0) * 60 + Number(m[2]);
}
export function pickKart(r: Replay, v: unknown): number {
  if (v === undefined) return focusOf(r);
  if (v === 'leader') {
    const lead = r.changes.filter((c) => c.key === 'place');
    const place = new Map(lead.map((c) => [c.kart, c.value]));
    return [...place].find(([, p]) => p === 1)?.[0] ?? 0;
  }
  const i = Number(v);
  if (!Number.isInteger(i) || !r.karts[i]) throw new Error(`no kart '${v}' (0..${r.karts.length - 1})`);
  return i;
}

/** Stand-in human: steers along the centreline, updates at 20 Hz and drifts through tighter bends. */
export function botDriver(sim: RaceSim, kart: number, seed: number | string) {
  const rng = new Rng(`${seed}:driver`), lane = rng.range(-0.3, 0.3), out = emptyInput();
  let drifting = false;
  return (): InputFrame => {
    if (sim.tick % 6) return out;
    const k = sim.karts[kart], tr = sim.track, ahead = k.s + 8 + Math.max(0, k.speed) * 0.45;
    const m = tr.sampleAt(ahead), to = tr.pointAt(ahead, lane * Math.min(m.halfWidth, 10));
    const err = wrapAngle(headingFrom(to.x - k.pos.x, to.z - k.pos.z) - k.heading);
    const bend = Math.abs(wrapAngle(tr.sampleAt(k.s + 35).heading - tr.sampleAt(k.s).heading));
    drifting = k.speed > 14 && (drifting ? bend > 0.12 : bend > 0.4);
    out.throttle = sim.status.phase === 'countdown' ? 0 : 1;
    out.steer = Math.round(clamp(err * 2.5, -1, 1) * 16) / 16;
    out.brake = Math.abs(err) > 1 && k.speed > 15 ? 1 : 0;
    out.drift = drifting;
    out.item = !!k.items[0] && !out.item;
    return out;
  };
}

export interface HeadlessOpts {
  track?: string; seconds?: number; driver?: 'ai' | 'bot'; inputs?: InputScript;
  config?: RaceConfig; record?: RecordOptions;
  /** Stop this many seconds after the race finishes. */
  tail?: number;
  factory?: RaceFactory;
}

export function recordHeadless(o: HeadlessOpts): Replay {
  const track = o.track ?? defaultTrackId() ?? '';
  if (!o.factory && !tracks.has(track)) throw new Error(`unknown track '${track}' (have: ${[...tracks.keys()].join(', ')})`);
  const base: RaceConfig = { seed: 1, ...o.config };
  const human = o.driver === 'bot' || !!o.inputs;
  const solo = ['timetrial', 'freeroam', 'clock_run', 'lepak_cruise'].includes(base.mode ?? '');
  const n = base.kartCount ?? (solo ? 1 : MAX_KARTS);
  const config: RaceConfig = { ...base, kartCount: n, options: { autoplay: !human, ...base.options } };
  const sim = o.factory ? o.factory(track, config) : sandboxRace({ track, config });
  // Same transformation the app applies for ?autoplay=1.
  if (!human) for (const k of sim.karts) if (k.kind === 'player') { k.kind = 'ai'; k.ext.autoplay = true; }
  const rec = ReplayRecorder.attach(sim, { meta: { source: 'cli', engine: engineId(), driver: o.inputs ? 'script' : o.driver ?? 'ai' }, ...o.record });
  const limit = Math.round((o.seconds ?? 300) * SIM_HZ), tail = o.tail === undefined ? Infinity : Math.round(o.tail * SIM_HZ);
  const bot = o.driver === 'bot' && !o.inputs && sim.karts.length ? botDriver(sim, 0, config.seed!) : null;
  let i = 0, done = -1;
  for (let t = 0; t < limit; t++) {
    if (bot) sim.setInput(0, bot());
    const ev = o.inputs?.events ?? [];
    for (; i < ev.length && ev[i].tick <= t; i++) {
      const e = ev[i]; if (e.input) sim.forced.set(e.kart ?? 0, { ...e.input }); else sim.forced.delete(e.kart ?? 0);
    }
    sim.step(); sim.drainEvents();
    if (done < 0 && sim.status.phase === 'finished') done = t;
    if (done >= 0 && t - done >= tail) break;
  }
  return rec.finish();
}

export const ghostOf = (file: string, kart?: number): Ghost => { const d = readAny(file).data; return isReplay(d) ? ghostFromReplay(d, kart ?? focusOf(d)) : d; };

/** Ticks per pose sample; the rate must divide the sim rate exactly. */
export function poseInterval(hz: number): number {
  const ok = Array.from({ length: 60 }, (_, i) => i + 1).filter((v) => SIM_HZ % v === 0);
  if (!ok.includes(hz)) throw new Error(`--pose-hz must be one of ${ok.join(', ')}`);
  return SIM_HZ / hz;
}
