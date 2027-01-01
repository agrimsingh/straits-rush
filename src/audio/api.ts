import type { Vec3 } from '../core/math';
import type { AmbienceZone } from './ambience/types';
import type { StingerId } from './bank';
import type { Bus, V3 } from './mix/commands';

export type VecLike = Vec3 | V3;

export interface PlayOpts {
  /** World position; omitted plays non-positionally. */
  pos?: VecLike;
  vel?: VecLike;
  /** Linear 0..1 (above 1 allowed). */
  volume?: number;
  /** Semitones. */
  pitch?: number;
  /** -1 left .. 1 right. */
  pan?: number;
  /** Seconds. */
  delay?: number;
  /** Metres at which it falls silent. */
  range?: number;
  /** Priority override 0..100. */
  priority?: number;
}

export interface EmitterOpts {
  pos: VecLike;
  vel?: VecLike;
  volume?: number;
  /** Playback rate multiplier. */
  rate?: number;
  range?: number;
  /** Full-level radius; `range` is then the fade distance beyond it. */
  radius?: number;
}

export interface MusicOpts { seg?: 'main' | 'final'; fade?: number; offset?: number; volume?: number }
export interface EnvInput { hour?: number; rain?: number; indoor?: number; zone?: AmbienceZone | null }

export interface AudioState {
  unlocked: boolean;
  muted: boolean;
  /** 'live', or 'inert' when audio is disabled for this page. */
  mode: 'live' | 'inert';
  volumes: Record<Bus, number>;
  music: string | null;
}

/** Service 'audio'. Every method is safe to call in any mode. */
export interface AudioApi {
  /** Call from a user gesture. Resolves true once output runs. */
  unlock(): Promise<boolean>;
  readonly unlocked: boolean;
  setVolume(bus: Bus, v: number): void;
  getVolume(bus: Bus): number;
  setMuted(m: boolean): void;
  toggle(): boolean;
  isMuted(): boolean;
  /** Returns false when the cue is unknown. */
  play(cue: string, opts?: PlayOpts): boolean;
  /** ui('select') plays 'ui.select'. */
  ui(name: string): boolean;
  has(cue: string): boolean;
  /** Start a looping world sound. Returns a handle for updateEmitter/removeEmitter. */
  attachEmitter(cue: string, opts: EmitterOpts): number;
  updateEmitter(handle: number, opts: Partial<EmitterOpts>): void;
  removeEmitter(handle: number, fade?: number): void;
  stinger(id: StingerId): void;
  /** Override the music director. null silences music. */
  setMusic(id: string | null, opts?: MusicOpts): void;
  onChange(fn: (s: AudioState) => void): () => void;
  state(): AudioState;
  /** Show or hide the built-in on-screen toggle. */
  setToggleVisible(v: boolean): void;
  /** Rebind the mute key (KeyboardEvent.code); null disables it. */
  setMuteKey(code: string | null): void;
  setPaused(p: boolean): void;
  setEnv(e: EnvInput): void;
}
