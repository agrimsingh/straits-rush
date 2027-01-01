import { PAD } from './bindings';
import { clamp01, type InputTuning } from './shaping';

interface ActuatorLike {
  playEffect?(type: 'dual-rumble', params: { startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number }): unknown;
  pulse?(value: number, duration: number): unknown;
  reset?(): unknown;
}

/** Structural subset of the DOM Gamepad so tests can pass fakes. */
export interface PadLike {
  readonly index: number;
  readonly id?: string;
  readonly connected?: boolean;
  readonly mapping?: string;
  readonly axes: readonly number[];
  readonly buttons: readonly ({ pressed: boolean; value: number } | number)[];
  readonly vibrationActuator?: ActuatorLike | null;
  readonly hapticActuators?: readonly ActuatorLike[];
}

export function browserPads(): readonly (PadLike | null)[] {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') return navigator.getGamepads() ?? [];
  } catch {
    // Blocked by permissions policy.
  }
  return [];
}

export function buttonDown(pad: PadLike, i: number, triggerThreshold: number): boolean {
  const b = pad.buttons[i];
  if (b === undefined || b === null) return false;
  if (typeof b === 'number') return b >= triggerThreshold;
  // Browsers disagree on when a trigger counts as pressed, so use our own threshold.
  if (i === PAD.LT || i === PAD.RT) return b.value > 0 ? b.value >= triggerThreshold : !!b.pressed;
  return !!b.pressed || b.value >= 0.5;
}

/**
 * Assigns connected pads to player slots. Assignments stick while a pad stays
 * connected, and a replugged pad returns to its old slot when that is free.
 */
export class PadSlots {
  private readonly slots: { index: number; id: string | undefined; live: boolean }[] = [];

  constructor(private readonly list: () => readonly (PadLike | null)[]) {}

  get(slot: number): PadLike | null {
    const live = this.list().filter((p): p is PadLike => !!p && p.connected !== false && p.mapping === 'standard');
    for (const s of this.slots) s.live = s.live && live.some((p) => p.index === s.index);
    const fresh = live.filter((p) => !this.slots.some((s) => s.live && s.index === p.index)).sort((a, b) => a.index - b.index);
    const claim = (slotIdx: number, p: PadLike) => {
      this.slots[slotIdx] = { index: p.index, id: p.id, live: true };
    };
    const rest = fresh.filter((p) => {
      const old = this.slots.findIndex((s) => !s.live && s.index === p.index && s.id === p.id);
      if (old < 0) return true;
      claim(old, p);
      return false;
    });
    for (const p of rest) {
      const free = this.slots.findIndex((s) => !s.live);
      claim(free < 0 ? this.slots.length : free, p);
    }
    const s = this.slots[slot];
    return s?.live ? (live.find((p) => p.index === s.index) ?? null) : null;
  }
}

/** Calls a haptics method; unsupported haptics may throw or reject. */
function attempt(fn: () => unknown, onReject?: () => void): boolean {
  try {
    const r = fn() as Promise<unknown> | undefined;
    if (r && typeof r.catch === 'function') r.catch(() => onReject?.());
    return true;
  } catch {
    return false;
  }
}

function pulseFallback(pad: PadLike, value: number, ms: number): void {
  for (const a of [pad.vibrationActuator, ...(pad.hapticActuators ?? [])]) {
    if (a && typeof a.pulse === 'function' && attempt(() => a.pulse?.(value, ms))) return;
  }
}

/** Rate-limited rumble for one player's pad. */
export class Rumble {
  private lastAt = -Infinity;
  private until = -Infinity;
  private level = 0;

  play(pad: PadLike, strong: number, weak: number, ms: number, now: number, t: InputTuning): void {
    if (!t.rumbleEnabled || !(ms > 0)) return;
    const s = clamp01(strong * t.rumbleScale);
    const w = clamp01(weak * t.rumbleScale);
    const level = Math.max(s, w);
    if (level <= 0 || now - this.lastAt < t.rumbleMinIntervalMs) return;
    // A light buzz must not cut short a heavy hit that is still playing.
    if (now < this.until && level < this.level * 0.75) return;
    const duration = Math.min(ms, t.rumbleMaxMs);
    this.lastAt = now;
    this.until = now + duration;
    this.level = level;
    const params = { startDelay: 0, duration, strongMagnitude: s, weakMagnitude: w };
    const a = pad.vibrationActuator;
    const played = !!a && typeof a.playEffect === 'function' && attempt(() => a.playEffect?.('dual-rumble', params), () => pulseFallback(pad, level, duration));
    if (!played) pulseFallback(pad, level, duration);
  }

  stop(pad: PadLike | null): void {
    if (this.until === -Infinity) return;
    this.lastAt = this.until = -Infinity;
    this.level = 0;
    const a = pad?.vibrationActuator;
    if (a && typeof a.reset === 'function') attempt(() => a.reset?.());
  }
}
