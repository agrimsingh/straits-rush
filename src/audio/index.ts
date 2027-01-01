/**
 * Entry point for standalone scenes:
 *   const audio = createAudio({ track: 'greybox' });
 *   audio.update({ pos, speed, heading, throttle }, dt);
 *   audio.event({ type: 'hop', kart: 0 });
 */
import { AMBIENCE } from './ambience/map';
import type { AudioApi, VecLike } from './api';
import { loadBanks } from './banks';
import type { AFrame, AScene } from './drive/frame';
import type { Timeline } from './drive/timeline';
import { Runtime, type AudioOptions, type KartLike } from './live/runtime';

export type { AudioApi, AudioState, EmitterOpts, MusicOpts, PlayOpts, VecLike } from './api';
export type { AudioOptions, KartLike } from './live/runtime';

export interface StandaloneAudio extends AudioApi {
  /** Feed kart state each frame. The first kart (or `focus`) is the local player. */
  update(karts: KartLike | KartLike[] | null, dt: number, o?: { throttle?: number; phase?: string; focus?: number; entities?: unknown[] }): void;
  /** Sim event, handling KartEvent, gameplay ItemEvent/RaceEvent, or a raw driver event. */
  event(e: unknown): void;
  /** Override the chase listener. */
  setListener(pos: VecLike, forward?: VecLike, vel?: VecLike): void;
  /** Restart scene state (music, final lap). */
  begin(scene: AScene): void;
  /** Lower-level normalised frame input. */
  frame(f: AFrame): void;
  timeline(): Timeline | null;
  saveTimeline(name?: string): boolean;
  dispose(): void;
}

export function createRuntime(o: AudioOptions = {}): Runtime { return new Runtime(loadBanks(), AMBIENCE, o); }
export function createAudio(o: AudioOptions = {}): StandaloneAudio { return createRuntime(o); }
