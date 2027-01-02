/** The reduced phone sound set, baked by tools/phone/load/bake-audio.mjs. */
import type { SampleRef } from '../../audio/bank';
import type { FullBank } from '../../audio/mix/commands';
import raw from './bank.json';

export const AUDIO_BASE = 'phone/load/audio/';
/** Rate effects are decoded at. */
export const SFX_RATE = 22050;

/** A clip inside a sprite file. */
export interface Clip extends SampleRef { at: number }
/** Music cut into pieces: [byte offset, bytes, start s, length s]. */
export interface Pieces extends SampleRef { pad: number; cuts: [number, number, number, number][] }

export const BANK = raw as unknown as FullBank & { mark: number };

/** Seconds a decoder shifted a sprite, read from the click at its head. */
export function spriteShift(d: Float32Array, sr: number, mark: number): number {
  const end = Math.min(d.length, Math.round(sr * (mark + 0.12)));
  let peak = 0;
  for (let i = 0; i < end; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
  if (peak < 0.1) return 0;
  for (let i = 0; i < end; i++) if (Math.abs(d[i]) > peak * 0.4) return i / sr - mark;
  return 0;
}

export const dbToLin = (db: number) => Math.pow(10, db / 20);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const semis = (s: number) => Math.pow(2, clamp(s, -24, 24) / 12);

/** Same rule as the desktop mixer: nearest transposition within four semitones. */
export function transpose(root: number | undefined, key: number | undefined): number {
  if (root === undefined || key === undefined) return 0;
  for (const off of [0, 7, 5, 2]) { const d = ((((key + off - root) % 12) + 18) % 12) - 6; if (Math.abs(d) <= 4) return d; }
  return 0;
}

/** Firing frequency at `rpm`, interpolated geometrically between layers. */
export function hzAt(c: { rpm: number; hz: number }[], r: number): number {
  if (c.length === 1) return c[0].hz * Math.pow(2, (r - c[0].rpm) * 1.2);
  let i = 0;
  while (i < c.length - 2 && r > c[i + 1].rpm) i++;
  const a = c[i], b = c[i + 1], span = b.rpm - a.rpm;
  return span <= 1e-4 ? a.hz : a.hz * Math.pow(b.hz / a.hz, clamp((r - a.rpm) / span, -1, 2));
}

/** Distance gain, as in the desktop mixer. */
export function falloff(d: number, range: number): number {
  if (d >= range) return 0;
  const edge = clamp((1 - d / range) / 0.35, 0, 1);
  return (d <= 6 ? 1 : Math.pow(6 / d, 0.9)) * edge * edge;
}
