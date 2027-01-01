import type { ChaseCamera } from '../../../camera/types';
import type { InputSource } from '../../../input/types';
import type { KartEvent, KartInput, KartSession, KartState, Pose, Replay } from '../../../sim/kart';
import type { GreyboxTrack } from '../layout/types';

export interface GreyboxStageOptions {
  /** Let a bot drive the player kart. */
  autodrive?: boolean;
  rivals?: number;
  /** Skip countdown and title card. */
  skipIntro?: boolean;
  replay?: Replay;
  /** Do not run a rAF loop; the caller advances with `advance`. */
  manual?: boolean;
  /** Render pixel size override for capture. */
  width?: number;
  height?: number;
  muted?: boolean;
  /** Start at the approach of this track feature. */
  feature?: string;
  /** Show the HUD (default true). */
  hud?: boolean;
  /** Whether to open on the title card. Defaults to on for plain live play. */
  showTitle?: boolean;
  /** Read options from the page URL (default true). Explicit options win. */
  readUrl?: boolean;
  /** relaxed | casual | standard | expert */
  speedClass?: string;
  assist?: boolean;
  /** Show the results screen after the final lap. Defaults to on for live human play. */
  finishScreen?: boolean;
  /** Racer and kart ids for the player's stats. */
  racer?: string;
  kart?: string;
  /** Called on the tuner key. */
  onTuner?(): void;
}

export interface GreyboxStage {
  readonly session: KartSession;
  readonly track: GreyboxTrack;
  readonly camera: ChaseCamera;
  readonly input: InputSource | null;
  readonly canvas: HTMLCanvasElement;
  /** Interpolated player state used for rendering. */
  readonly view: KartState;
  /** Override player input (null returns control). */
  setDriver(fn: ((k: KartState, s: KartSession) => KartInput) | null): void;
  /** Step `seconds` of sim in fixed ticks and render one frame (render=false skips drawing). */
  advance(seconds: number, render?: boolean): void;
  teleport(pose: Pose, speed?: number): void;
  restart(opts?: Partial<GreyboxStageOptions>): void;
  onEvent(fn: (e: KartEvent) => void): () => void;
  setPaused(p: boolean): void;
  /** Index of the player kart in session.karts. */
  readonly playerIndex?: number;
  /** Leave the title card and begin the countdown. */
  start?(): void;
  dispose(): void;
}

/**
 * Implemented by ./index.ts: export function mountGreybox(host: HTMLElement, opts?: GreyboxStageOptions): GreyboxStage
 * The stage also reads URL params: ?autodrive=1&rivals=N&skipintro=1&manual=1&mute=1&feature=<id>
 * and exposes itself as window.__greybox.
 */
export type MountGreybox = (host: HTMLElement, opts?: GreyboxStageOptions) => GreyboxStage;
