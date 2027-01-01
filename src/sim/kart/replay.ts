import { neutralInput, type KartInput, type KartState, type Pose } from './types';

export interface ReplaySegment {
  ticks: number;
  input: Partial<KartInput>;
}

/** Scripted or recorded inputs for one or more karts. */
export interface Replay {
  name: string;
  /** World id: 'flat', 'greybox' or a test fixture name. */
  world: string;
  spawns: Pose[];
  countdown?: number;
  startSpeed?: number[];
  freeBoost?: boolean;
  karts: ReplaySegment[][];
}

const q = (v: number) => Math.round(v * 256) / 256;
export function quantise(i: KartInput): KartInput {
  return { throttle: q(i.throttle), brake: q(i.brake), steer: q(i.steer), pitch: q(i.pitch), drift: i.drift, useItem: i.useItem, recover: i.recover, ...(i.itemAim !== undefined ? { itemAim: i.itemAim } : {}) };
}

export function expandReplay(segments: readonly ReplaySegment[]): KartInput[] {
  const out: KartInput[] = [];
  for (const s of segments) {
    const i = { ...neutralInput(), ...s.input };
    for (let n = 0; n < s.ticks; n++) out.push(i);
  }
  return out;
}

export class InputRecorder {
  readonly segments: ReplaySegment[] = [];
  private last = '';
  /** Quantise and append one tick. Feed the returned input to the sim. */
  record(input: KartInput): KartInput {
    const i = quantise(input);
    const key = JSON.stringify(i);
    if (key === this.last) this.segments[this.segments.length - 1].ticks++;
    else {
      this.segments.push({ ticks: 1, input: i });
      this.last = key;
    }
    return i;
  }
}

/** FNV-1a hash of the kart states, for determinism checks. */
export function hashKarts(karts: readonly KartState[]): string {
  const s = JSON.stringify(karts);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
