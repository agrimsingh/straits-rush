/** Short coaching shown beside the control it is about. A lesson repeats a few times until the player does it. */
import type { DriveView } from './model';
import type { HintAt } from './view';

export type Lesson = 'steer' | 'drift' | 'item' | 'aim' | 'glide' | 'shift' | 'trick';
const TEXT: Record<Lesson, [HintAt, string, string]> = {
  steer: ['steer', 'Steer', 'Drag sideways. Speed is automatic'],
  drift: ['drift', 'Drift', 'Hold into the bend. Let go to boost'],
  item: ['item', 'Item', 'Tap to use it'],
  aim: ['item', 'Aim', 'Swipe down to throw back'],
  glide: ['steer', 'Glide', 'Up: dive for speed. Down: climb to refill'],
  shift: ['drift', 'Shift', 'Steer and tap to dodge sideways'],
  trick: ['drift', 'Trick', 'Tap in the air'],
};
const LIFE: Record<Lesson, number> = { steer: 5, drift: 4.5, item: 4, aim: 4, glide: 4.5, shift: 3.5, trick: 2.5 };
const ALL = Object.keys(TEXT) as Lesson[];
/** Times a lesson is shown before it is dropped, and seconds before it may return. */
export const SHOWS = 3, AGAIN = 20;
/** Turn ahead, in radians, worth teaching a drift for. */
export const BEND = 0.7;

export interface LessonState { done?: boolean; shows?: number }
export interface LessonStore { get(l: Lesson): LessonState; put(l: Lesson, s: LessonState): void }

export class Coach {
  now: Lesson | null = null;
  private age = 0;
  private gap = 0.6;
  private clock = 0;
  private last: Partial<Record<Lesson, number>> = {};
  private steered = 0;
  private pitched = 0;
  constructor(private store: LessonStore, private show: (at: HintAt | null, tag?: string, text?: string) => void) {}

  /** Whether any lesson is still to come. */
  get busy() { return this.now !== null || ALL.some((l) => this.left(l)); }
  wants(l: Lesson) { return this.left(l); }
  private left(l: Lesson) { const s = this.store.get(l); return !s.done && (s.shows ?? 0) < SHOWS; }
  private open(l: Lesson) { return this.left(l) && this.clock - (this.last[l] ?? -1e9) >= AGAIN; }
  private start(l: Lesson, alt?: string) {
    this.now = l; this.age = 0; this.last[l] = this.clock;
    this.store.put(l, { shows: (this.store.get(l).shows ?? 0) + 1 });
    const [at, tag, text] = TEXT[l];
    this.show(at, tag, alt ?? text);
  }
  /** The player did what the lesson teaches. */
  finish(l: Lesson) {
    const s = this.store.get(l);
    if (!s.done) this.store.put(l, { ...s, done: true });
    if (this.now === l) this.end();
  }
  private end() { this.now = null; this.gap = 1.2; this.show(null); }
  reset() { this.now = null; this.age = 0; this.gap = 0.6; this.steered = this.pitched = 0; this.last = {}; }

  step(dt: number, v: DriveView, hasItem: boolean, auto: boolean, steer: number, pitch = 0, invert = false) {
    if (v.phase !== 'racing') return;
    this.clock += dt;
    const glide = v.mode === 'glide';
    if (Math.abs(steer) > 0.3 && Math.abs(v.speed) > 3 && (this.steered += dt) > 0.5) this.finish('steer');
    // Only a charged drift shows the lesson landed.
    if (v.charged) this.finish('drift');
    if (glide && Math.abs(pitch) > 0.5 && (this.pitched += dt) > 1.2) this.finish('glide');
    if (this.now) {
      this.age += dt;
      const n = this.now, air = n === 'glide' || n === 'shift';
      const stale = ((n === 'item' || n === 'aim') && !hasItem) || air !== glide;
      if ((this.age > LIFE[n] && !(n === 'drift' && v.driftDir && this.age < 9)) || stale) this.end();
      return;
    }
    if (glide) {
      if (this.open('glide')) this.start('glide', invert ? 'Down: dive for speed. Up: climb to refill' : undefined);
      else if ((this.gap -= dt) <= 0 && this.open('shift')) this.start('shift');
      return;
    }
    if ((this.gap -= dt) > 0) return;
    if (this.open('steer')) this.start('steer', auto ? undefined : 'Drag sideways. Hold Go to drive');
    else if (v.canTrick && !v.assist && this.open('trick')) this.start('trick');
    else if (v.speed > v.driftSpeed && v.mode === 'ground' && !v.driftDir && Math.abs(v.bend) > BEND && this.open('drift')) this.start('drift');
    else if (hasItem && this.open('item')) this.start('item');
    else if (hasItem && v.aimable && this.open('aim')) this.start('aim', v.aimable < 0 ? 'Swipe up to throw ahead' : undefined);
  }
}
