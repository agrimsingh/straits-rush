import type { RacerInfo } from '../core/catalog';
import type { Animator, RacerInstance } from '../core/types';
import { RacerAnimator } from './animator';

export { EMOTES, motionSignals, RacerAnimator, type MotionSignals, type RigStyle } from './animator';
export { GESTURES, GESTURES_BY_EMOTE, ROSTER_GESTURES, resolveGesture } from './gestures';
export { configureBone, type BoneOptions } from './secondary';

/** Entry point for the shared procedural racer animation. */
export function createAnimator(racer: RacerInstance, info: RacerInfo): Animator { return new RacerAnimator(racer, info); }
