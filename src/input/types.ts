import type { KartInput, KartState } from '../sim/kart/types';

export type MetaAction = 'pause' | 'confirm' | 'back' | 'restart' | 'toggleAssist' | 'toggleAutoAccel' | 'toggleDebug' | 'toggleTuner';
export type InputDevice = 'gamepad' | 'keyboard';

export interface ControlHint {
  action: string;
  gamepad: string;
  keyboard: string;
}

export type KartContext = Pick<KartState, 'mode' | 'timeToGo'> & Partial<Pick<KartState, 'driftDir'>>;

export interface InputSettings {
  /** 0.5..1.5, 1 = unchanged. */
  steerSensitivity?: number;
  /** Radial stick deadzone. */
  deadzone?: number;
  rumble?: boolean;
  invertPitch?: boolean;
}

/** On-screen controls layered over keys and pad. Exists only in the phone version. */
export interface TouchPort {
  /** Merges touch intent into each sample taken while driving input is enabled. */
  feed: ((out: KartInput, dt: number) => void) | null;
  /** Driving input was switched off or lost focus. */
  onRelease: (() => void) | null;
  readonly focused: boolean;
  readonly sensitivity: number;
  readonly invertPitch: boolean;
  readonly rumble: boolean;
  /** Queue a meta action as if its key had been pressed. */
  action(a: MetaAction): void;
}

export interface InputSource {
  /** Sample once per sim tick. Returns a fresh snapshot. Short taps between samples are latched. */
  sample(dt: number): KartInput;
  /** Consume edge-triggered meta actions since the last call. */
  pollActions(): MetaAction[];
  readonly lookBack: boolean;
  readonly device: InputDevice;
  /**
   * The input layer flips this itself when the player presses the auto-accelerate binding,
   * then also reports 'toggleAutoAccel' so the UI can react. Consumers should read it, not flip it again.
   */
  autoAccel: boolean;
  /** Gamepad rumble, 0..1 strengths. No-op without a pad. */
  rumble(strong: number, weak: number, ms: number): void;
  readonly hints: readonly ControlHint[];
  /**
   * When off, sample() returns neutral input and rumble stops. Meta actions keep flowing so
   * pause menus work. Call pollActions() every frame even while sample() is not being called.
   */
  setEnabled(on: boolean): void;
  /**
   * Optional per-tick context from the kart being driven. With it, auto-accelerate waits for GO
   * (no launch stall), keyboard accelerate/brake keys act as pitch only while gliding, and
   * keyboard steering eases and damps inside an established drift.
   */
  syncKart?(kart: Readonly<KartContext>): void;
  /** Player preferences; missing fields keep the tuned defaults. Safe to call every frame. */
  applySettings?(settings: InputSettings): void;
  /** In free roam, leave the pad buttons claimed by the map and exploration alone. */
  setFreeRoam?(on: boolean): void;
  readonly touch?: TouchPort;
  dispose(): void;
}
