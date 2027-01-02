import type { WorkerLike } from '../../../world/engine/stream/pool';
import { memSave } from '../flags';
import { Lanes } from './lanes';

/** Sizing and idle rules for the tile worker pool. */
export interface TilePoolPlan {
  /** Workers while a scene loads. */
  load: number;
  /** Workers kept once loading is over and while racing. */
  play: number;
  /** Jobs queued on each worker while loading. */
  depth: number;
  /** Quiet time before extra workers stop. */
  idleMs: number;
  /** Quiet time before the last worker stops when no race is running. */
  parkMs: number;
  /** Pending tiles during play that bring the extra workers back. */
  backlog: number;
  /** Extra workers that may join during play when tiles near the player fall behind. */
  helpers?: number;
  /** Jobs queued on each worker during play, so urgent tiles don't wait behind a long line. */
  playDepth?: number;
  /** How long tiles must stay overdue before a helper starts. */
  lateMs?: number;
  /** Quiet time before helpers stop. */
  helpMs?: number;
}

export interface TileHost {
  /** Tiles waiting or being built. */
  pending(): number;
  /** Whether the streamer is loading a scene behind a wait. */
  loading(): boolean;
  /** Whether a race is running. */
  racing(): boolean;
  /** Tiles near the focus still waiting for finer detail, and how many of those are overdue. */
  behind?(): { count: number; late: number };
}

export const workersOn = () => memSave('workers');

/**
 * The plan for the tile pool, or null when the saving is off.
 * One worker with a deep queue builds a scene about as fast as three fed one job at a time:
 * each extra worker repeats seconds of setup and holds its own copy of the city.
 */
export function tilePoolPlan(size = 1): TilePoolPlan | null {
  if (!workersOn()) return null;
  return { load: 1, play: 1, depth: 24, idleMs: 4000, parkMs: 30000, backlog: 40, helpers: size > 1 ? 1 : 0, playDepth: 3, lateMs: 300, helpMs: 30000 };
}

/** Runs the full set of tile workers while a scene loads and a smaller one afterwards. */
export class TilePoolGovernor {
  readonly lanes: Lanes;
  private bulk = true;
  private worked = false;
  private quiet: number;
  private stop: (() => void) | null = null;
  private done = false;
  private since = 0;
  private settled = 0;
  private helped = 0;
  private helping = false;
  /** Limits the jobs the pool keeps in flight. */
  limit: ((n: number) => void) | null = null;

  constructor(create: () => WorkerLike, private host: TileHost, readonly plan: TilePoolPlan,
    private later: (ms: number, fn: () => void) => () => void, private now: () => number = () => performance.now()) {
    this.quiet = now();
    this.lanes = new Lanes(() => { const w = create(); w.postMessage({ type: 'lean' }); return w; }, plan.load);
    this.lanes.onPost = (type) => { if (type === 'warm') this.wake(); else this.update(); };
    this.lanes.onReady = () => this.pace();
  }

  private pace() {
    if (!this.limit) return;
    this.limit(this.bulk || !this.plan.playDepth ? this.slots : this.plan.playDepth * Math.max(1, this.lanes.ready));
  }

  /** Bring in a helper once tiles near the player have been late for a while. */
  private watchNear(t: number) {
    const P = this.plan;
    if (!P.helpers || !this.host.behind || this.host.loading()) return;
    const b = this.host.behind();
    if (this.helping) { if (b.count) this.helped = t; return; }
    if (!b.late) { this.since = 0; return; }
    this.since ||= t;
    if (t - this.since >= (P.lateMs ?? 700) && this.lanes.alive < P.play + P.helpers && this.lanes.help()) {
      this.helping = true; this.helped = t;
    }
  }

  /** Slots the pool should offer. */
  get slots() { return this.plan.load * this.plan.depth; }
  readonly create = () => this.lanes.lane();

  /** A scene is about to load. */
  wake() {
    if (!this.bulk) this.worked = false;
    this.bulk = true; this.lanes.max = this.plan.load; this.quiet = this.now();
    this.pace();
    this.watch();
  }

  /** Called when tiles are requested. */
  update() {
    if (!this.bulk) {
      const pending = this.host.pending();
      const more = this.plan.load > this.plan.play;
      if ((more && pending >= this.plan.backlog) || (this.host.loading() && pending >= this.plan.backlog / 2)) this.wake();
    }
    if (this.bulk) this.worked = true; else this.watchNear(this.now());
    this.watch();
  }

  private watch() {
    if (this.stop || this.done) return;
    this.stop = this.later(this.since && !this.helping ? 250 : 1000, () => { this.stop = null; this.tick(); });
  }

  tick() {
    const L = this.lanes, t = this.now();
    const busy = L.busy > 0 || this.host.pending() > 0 || this.host.loading();
    if (!this.bulk || this.host.loading()) this.settled = 0; else this.settled ||= t;
    if (busy) { this.quiet = t; this.worked = true; }
    // Workers warmed ahead of a load wait longer for their first job.
    else if (this.bulk && t - this.quiet >= (this.worked ? this.plan.idleMs : this.plan.idleMs * 5)) { this.bulk = false; this.pace(); }
    // Play that keeps tiles coming from the start never goes quiet.
    if (this.bulk && this.worked && this.plan.playDepth && this.settled && t - this.settled >= this.plan.idleMs * 4 && this.host.pending() < this.plan.backlog) { this.bulk = false; this.pace(); }
    if (!this.bulk) {
      this.watchNear(t);
      if (this.helping && (t - this.helped >= (this.plan.helpMs ?? 30000) || L.alive <= this.plan.play)) this.helping = false;
      const before = L.alive;
      L.shrink(this.plan.play + (this.helping ? this.plan.helpers ?? 0 : 0));
      if (L.alive !== before) this.pace();
      if (L.alive && !busy && !this.host.racing() && t - this.quiet >= this.plan.parkMs) L.shrink(0);
    }
    if (L.alive || busy || this.bulk) this.watch();
  }

  dispose() { this.done = true; this.stop?.(); this.stop = null; }
}
