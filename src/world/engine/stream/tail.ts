import type * as THREE from 'three';

/** Pacing that carries on in ordinary frames after loading, for draws the ramps did not reach. */
export interface TailOptions {
  /** Carry on only when more than this many programs were left waiting. -1 always carries on. */
  over: number;
  /** New programs one frame admits at first, and at most. */
  group: number;
  maxGroup: number;
  /** Frame time the group size aims for. */
  targetMs: number;
  /** Ends once nothing has been held back for this long. */
  quietMs: number;
  /** Hard cap. Over its last tenth the group grows so the end is no burst. */
  maxMs: number;
  /** Gap between frames that may run a capture. */
  captureGapMs: number;
  /** Extra time behind the loading screen while draws still wait. */
  extraMs: number;
}

export const TAIL: TailOptions = { over: 6, group: 2, maxGroup: 8, targetMs: 120, quietMs: 1000, maxMs: 12000, captureGapMs: 150, extraMs: 0 };
/** Serial compiles block the page, and content keeps arriving after release. */
export const SERIAL_TAIL: TailOptions = { over: -1, group: 1, maxGroup: 3, targetMs: 300, quietMs: 8000, maxMs: 60000, captureGapMs: 200, extraMs: 30000 };

export interface TailStats { left: number; owed: boolean; frames: number; drawn: number; ms: number; end: string }

export interface ProbePace { readonly loading: boolean; readonly room: boolean; capturesFrom(cam: THREE.Camera): boolean; capture(cam: THREE.Camera, draw: () => void): boolean }

export class Tail {
  readonly stats: TailStats;
  group: number;
  /** Programs the last frame held back. */
  waiting: number;
  owes: boolean;
  private quietAt: number;
  private captureAt = 0;
  private stuck = 0;
  private faces = 0;
  private idle = 0;
  private sideAt = 0;
  errors = 0;

  constructor(readonly o: TailOptions, left: number, owed: boolean, private t0: number) {
    this.stats = { left, owed, frames: 0, drawn: 0, ms: 0, end: '' };
    this.group = o.group; this.waiting = left; this.owes = owed; this.quietAt = t0;
  }

  /** New programs the next frame may draw. Never zero, so every frame makes progress. */
  budget(now: number): number {
    const late = (now - this.t0) / this.o.maxMs;
    return Math.max(1, late > 0.9 ? Math.ceil(this.group * (1 + (late - 0.9) * 30)) : this.group);
  }

  /** Whether this frame may run a capture: the main view goes first. */
  mayCapture(now: number) { return this.waiting === 0 && now >= this.captureAt; }

  /** Captures that can't be cut short wait for the main view, and rest after one that built programs. */
  maySide(now: number) { return this.waiting === 0 && now >= this.sideAt; }
  side(now: number) { this.sideAt = now + this.o.captureGapMs; }

  /** Takes the owner's word on owed captures, unless captures have stopped answering. */
  owe(on: boolean) { if (!on) this.idle = 0; this.owes = on && this.idle < 3; }

  /** One face per frame. */
  open() { this.faces = 0; }
  get face() { return this.faces === 0 || (this.faces < 3 && this.cheap); }
  /** Whether captures in this frame have built nothing new. */
  cheap = false;
  took() { this.faces++; }

  /** Records a frame. Returns false once pacing should end. */
  after(used: number, waiting: number, ms: number, now: number, capturing: boolean): boolean {
    const st = this.stats;
    st.frames++; st.drawn += used; st.ms = Math.round(now - this.t0);
    this.waiting = waiting;
    if (used > 0) {
      this.quietAt = now;
      const want = Math.round((used * this.o.targetMs) / Math.max(1, ms));
      this.group = Math.max(1, Math.min(this.o.maxGroup, this.group + 1, want));
    }
    if (capturing) {
      if (used > 0) this.captureAt = now + this.o.captureGapMs;
      this.idle = this.faces ? 0 : this.idle + 1;
      if (this.idle >= 3) this.owes = false;
    }
    this.stuck = waiting > 0 && used === 0 ? this.stuck + 1 : 0;
    if (now - this.t0 >= this.o.maxMs) st.end = 'cap';
    else if (this.stuck > 30) st.end = 'stuck';
    else if (!waiting && !this.owes && now - this.quietAt >= this.o.quietMs) st.end = 'done';
    return !st.end;
  }
}
