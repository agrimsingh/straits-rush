/**
 * Drop-in replacement for the handling greybox's `createStageAudio` (src/tracks/greybox/stage/audio.ts).
 * Duck-typed: this file does not import handling code.
 */
import { adaptKart } from './drive/adapt';
import { createRuntime, type AudioApi, type StandaloneAudio } from './index';

interface LooseKart { id: number; mode: string; pos: { x: number; y: number; z: number }; heading: number; speed: number }
interface LooseEvent { type: string; kart: number; value: number }

export interface StageAudio {
  readonly unlocked: boolean;
  unlock(): void;
  update(k: LooseKart, throttle: number, dt: number): void;
  onEvent(e: LooseEvent): void;
  /** 3, 2, 1 or 0 for GO. */
  countdown(n: number): void;
  chime(): void;
  setPaused(p: boolean): void;
  setMuted(m: boolean): void;
  dispose(): void;
  // Optional extras.
  /** Call instead of chime() for final-lap music and finish stingers. `done` = laps completed, `place` 1-based. */
  lap?(done: number, laps: number, place?: number): void;
  /** Other karts to hear positionally; forward their events to onEvent too. */
  rivals?(karts: readonly LooseKart[]): void;
  readonly api?: AudioApi & Pick<StandaloneAudio, 'begin'>;
}

/**
 * Same behaviour contract as the procedural original. `fallback` (usually that original) is used
 * while no engine samples are in the banks, so adopting early never leaves the stage silent.
 */
export function createStageAudio(muted = false, fallback?: (muted: boolean) => StageAudio): StageAudio {
  const rt = createRuntime({ track: 'greybox', mode: 'race', deferScene: true, autoUnlock: false });
  if (!Object.keys(rt.bank.engines).length && fallback && !rt.flags.record) { rt.dispose(); return fallback(muted); }
  // `muted` from the stage means "disabled for this run"; it must not overwrite the player's saved choice.
  const scene = { track: 'greybox', mode: 'race' };
  rt.begin(scene);
  let off = muted, me = 0, tick = -1;
  let others: readonly LooseKart[] = [];
  const restart = () => rt.begin(scene, true);
  rt.disable(off);

  return {
    api: rt,
    get unlocked() { return rt.unlocked; },
    unlock() { if (!off) void rt.unlock(); },
    update(k: any, throttle, dt) {
      me = k.id;
      if (typeof k.tick === 'number') { if (k.tick < tick) restart(); tick = k.tick; }
      if (!rt.active) return;
      const list = [adaptKart(k, { input: { throttle, brake: 0, steer: k.steer ?? 0 }, top: 28 })];
      for (const o of others) if (o.id !== me) list.push(adaptKart(o, { top: 28 }));
      rt.update(list, dt, { phase: k.mode === 'countdown' ? 'countdown' : 'racing' });
    },
    onEvent(e) {
      if (e.type === 'go') return; // countdown(0) carries GO
      rt.event(e);
    },
    countdown(n) { rt.event(n > 0 ? { e: 'count', v: n } : { e: 'go' }); },
    chime() { rt.event({ e: 'lap', k: me }); },
    lap(done, total, place = 1) {
      rt.event(done >= total ? { e: 'finish', k: me, v: place } : { e: done === total - 1 ? 'final' : 'lap', k: me, v: done });
    },
    rivals(k) { others = k; },
    setPaused(p) { rt.setPaused(p); },
    setMuted(m) { off = m; rt.disable(m); },
    dispose() { rt.dispose(); },
  };
}
