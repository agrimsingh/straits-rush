// Streams texture levels by distance under a memory budget. Holds no GPU code, so it runs in tests.
import { spotDistance, type PackedTex } from './format';
import { plan, type Item } from './plan';

export interface Loaded<D> { data: D; bytes: number }

export interface StreamHost<T, D> {
  /** Fetch and decode one level. */
  load(slot: Slot<T>, level: number): Promise<Loaded<D>>;
  /** Put a level in place of the one shown. */
  apply(slot: Slot<T>, level: number, l: Loaded<D>): void;
  /** Whether there is time this frame to apply `bytes`. */
  room?(bytes: number): boolean;
}

export interface Slot<T> extends Item {
  key: string;
  tex: PackedTex;
  want: number;
  /** Level being loaded, or -1. */
  loading: number;
  bytes: number;
  dead: boolean;
  fails: number;
  user: T;
}

export interface StreamOpts { budget: number; reach?: number; parallel?: number; /** Metres of travel looked ahead, as seconds. */ ahead?: number; hold?: boolean }

export class TexStream<T, D = unknown> {
  readonly slots = new Set<Slot<T>>();
  budget: number; reach: number;
  used = 0; peak = 0; loads = 0; failed = 0;
  private ready: { s: Slot<T>; level: number; l: Loaded<D> }[] = [];
  private busy = 0;
  private last: [number, number, number] | null = null;
  private vel: [number, number] = [0, 0];
  private since = Infinity;
  private dirty = true;
  private waiters: (() => void)[] = [];
  /** Apply results as they arrive, without waiting for a frame. */
  immediate = false;

  constructor(private host: StreamHost<T, D>, private o: StreamOpts) { this.budget = o.budget; this.reach = o.reach ?? 1; }

  add(key: string, tex: PackedTex, cost: number[], user: T): Slot<T> {
    const s: Slot<T> = { key, tex, cost, user, layer: tex.layer, density: tex.density, minor: tex.kind !== 'color', dist: 0, held: -1, want: cost.length - 1, loading: -1, bytes: 0, dead: false, fails: 0 };
    this.slots.add(s); this.dirty = true;
    return s;
  }

  remove(s: Slot<T>) {
    if (s.dead) return;
    s.dead = true; this.slots.delete(s); this.used -= s.bytes; s.bytes = 0; this.dirty = true;
    this.ready = this.ready.filter((r) => r.s !== s);
    this.check();
  }

  /** Load a new slot at the level the plan gives it. */
  async first(s: Slot<T>) {
    this.replan();
    const level = s.want;
    s.loading = level;
    try {
      const l = await this.host.load(s, level);
      s.loading = -1;
      if (s.dead) throw new Error('stream closed');
      this.put(s, level, l);
    } catch (e) { s.loading = -1; this.remove(s); throw e; }
  }

  /** Move the viewer. `dt` in seconds since the last call. */
  update(x: number, y: number, z: number, dt: number) {
    if (this.last && dt > 0) {
      const dx = x - this.last[0], dz = z - this.last[2], jump = Math.hypot(dx, dz) > 60;
      const k = jump ? 1 : Math.min(1, dt * 3);
      this.vel[0] += ((jump ? 0 : dx / dt) - this.vel[0]) * k; this.vel[1] += ((jump ? 0 : dz / dt) - this.vel[1]) * k;
      if (jump) this.dirty = true;
    }
    this.last = [x, y, z];
    this.since += dt;
    if (this.dirty || this.since > 0.25) this.replan();
    this.pump();
  }

  setBudget(bytes: number, reach = this.reach) { if (bytes !== this.budget || reach !== this.reach) { this.budget = bytes; this.reach = reach; this.dirty = true; } }

  private replan() {
    this.since = 0; this.dirty = false;
    const list = [...this.slots];
    if (this.last) {
      const [x, y, z] = this.last, t = this.o.ahead ?? 1.5, ax = x + this.vel[0] * t, az = z + this.vel[1] * t;
      for (const s of list) s.dist = Math.min(spotDistance(s.tex.spots, x, y, z), spotDistance(s.tex.spots, ax, y, az));
    }
    const lv = plan(list, this.budget, this.reach, this.o.hold ?? true);
    list.forEach((s, i) => { s.want = lv[i]!; });
  }

  private put(s: Slot<T>, level: number, l: Loaded<D>) {
    this.host.apply(s, level, l);
    this.used += l.bytes - s.bytes; s.bytes = l.bytes; s.held = level; this.loads++;
    this.peak = Math.max(this.peak, this.used);
  }

  private pump() {
    // Downgrades first, to make room.
    this.ready.sort((a, b) => (a.l.bytes - a.s.bytes) - (b.l.bytes - b.s.bytes));
    let n = 0;
    while (this.ready.length) {
      const r = this.ready[0]!;
      if (n > 0 && !this.immediate && this.host.room && !this.host.room(r.l.bytes)) break;
      this.ready.shift(); n++;
      r.s.loading = -1;
      this.put(r.s, r.level, r.l);
    }
    const max = this.o.parallel ?? 4;
    if (this.busy < max) {
      const todo = [...this.slots].filter((s) => s.held >= 0 && s.loading < 0 && s.want !== s.held && s.fails < 3)
        .sort((a, b) => Number(b.want > b.held) - Number(a.want > a.held) || a.dist - b.dist);
      for (const s of todo.slice(0, max - this.busy)) this.start(s);
    }
    this.check();
  }

  private start(s: Slot<T>) {
    const level = (s.loading = s.want);
    this.busy++;
    this.host.load(s, level).then((l) => {
      this.busy--;
      if (s.dead) { this.pump(); return; }
      s.fails = 0;
      this.ready.push({ s, level, l });
      this.pump();
    }, () => { this.busy--; s.loading = -1; s.fails++; this.failed++; this.pump(); });
  }

  get pending() { let n = 0; for (const s of this.slots) if (s.held >= 0 && s.fails < 3 && (s.loading >= 0 || s.want !== s.held)) n++; return n; }

  private check() { if (this.waiters.length && !this.pending) for (const w of this.waiters.splice(0)) w(); }

  /** Resolves once every slot holds the level planned for it. */
  settle(): Promise<void> {
    this.replan();
    this.immediate = true;
    this.pump();
    if (!this.pending) { this.immediate = false; return Promise.resolve(); }
    return new Promise<void>((ok) => this.waiters.push(ok)).then(() => { this.immediate = false; });
  }

  clear() { for (const s of [...this.slots]) this.remove(s); this.last = null; this.vel = [0, 0]; }
}
