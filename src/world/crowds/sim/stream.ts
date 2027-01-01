/** Keeps the tiles around the focus prepared, spreading work across frames. */
import type { City, CityTile } from './city';
import { boxDist } from './geom';
import { tileKey } from './network';
import type { TileSrc } from './sources';

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

/** The part of the engine's shared `streamBudget` lease used here. */
export interface StreamLease { remainingMs(): number; take(ms: number): boolean; leave?(): void }

export class CityStream {
  lease: StreamLease | null = null;
  /** Share of the radius to stream; 0 pauses loading. */
  reach = 1;
  /** Tiles prepared before a race; while set, nothing else is loaded or dropped. */
  held: Set<number> | null = null;
  async hold(keys: [number, number][]) {
    this.held = new Set(keys.map(([a, b]) => tileKey(a, b)));
    const pre = keys.map(([a, b]) => this.request(a, b, true));
    for (const j of this.jobs.splice(0)) this.run(j);
    await Promise.all(pre);
    for (const j of this.jobs.splice(0)) this.run(j);
  }
  release() {
    this.held = null; this.lastKey = 1e12;
    for (const [key, t] of this.city.tiles) if (t.lean && !this.pending.has(key)) { this.onDrop(t); this.city.drop(key); }
  }
  private pending = new Map<number, Promise<void>>();
  private jobs: { key: number; it: Generator<void, CityTile>; done: () => void; urgent: boolean }[] = [];
  private lastKey = 1e12;
  onTile: (t: CityTile) => void = () => {};
  onDrop: (t: CityTile) => void = () => {};
  maxSlice = 0;
  disposed = false;
  constructor(readonly city: City, public radius = 170) {}

  keys(x: number, z: number, r = this.radius): [number, number][] {
    const o: [number, number, number][] = [];
    for (let tx = Math.floor((x - r) / 256); tx <= Math.floor((x + r) / 256); tx++) for (let tz = Math.floor((z - r) / 256); tz <= Math.floor((z + r) / 256); tz++) {
      const d = boxDist({ minX: tx * 256, maxX: tx * 256 + 256, minZ: tz * 256, maxZ: tz * 256 + 256 }, x, z);
      if (d <= r) o.push([tx, tz, d]);
    }
    return o.sort((a, b) => a[2] - b[2]).map((q) => [q[0], q[1]]);
  }
  busy(key: number) { return this.pending.has(key); }
  ready(x: number, z: number, r = this.radius) { if (this.held) return !this.pending.size; return this.keys(x, z, r).every(([a, b]) => this.city.tiles.has(tileKey(a, b)) && !this.pending.has(tileKey(a, b))); }

  private request(tx: number, tz: number, urgent: boolean): Promise<void> {
    const key = tileKey(tx, tz);
    const p = this.pending.get(key);
    if (p) { if (urgent) for (const j of this.jobs) if (j.key === key) j.urgent = true; return p; }
    if (this.city.tiles.has(key)) return Promise.resolve();
    const job = this.city.src.loadTile(tx, tz).then((d: TileSrc) => new Promise<void>((done) => {
      if (this.disposed) return done();
      const j = { key, it: this.city.build(tx, tz, d), done: () => { this.pending.delete(key); done(); }, urgent };
      if (urgent) { this.run(j); return; }
      this.jobs.push(j);
    })).catch((err) => { this.pending.delete(key); console.warn('[crowds] tile failed', err); });
    this.pending.set(key, job);
    return job;
  }
  private run(j: { it: Generator<void, CityTile>; done: () => void }) {
    for (;;) {
      let r: IteratorResult<void, CityTile>;
      try { r = j.it.next(); } catch (err) { console.warn('[crowds] build failed', err); break; }
      if (r.done) { this.onTile(r.value); break; }
    }
    j.done();
  }
  /** Load and prepare everything around a point without throttling. */
  async ensure(x: number, z: number, r = this.radius) {
    const ks = this.keys(x, z, r).filter(([a, b]) => !this.held || this.held.has(tileKey(a, b)));
    const pre = ks.map(([a, b]) => this.request(a, b, true));
    for (const j of this.jobs.splice(0)) this.run(j);
    await Promise.all(pre);
    for (const j of this.jobs.splice(0)) this.run(j);
  }
  update(x: number, z: number, budget = 1.2) {
    if (this.held && !this.jobs.length) return;
    const k = tileKey(Math.floor(x / 64), Math.floor(z / 64)) + (this.reach < 1 ? 0.5 : 0) + (this.reach <= 0 ? 0.25 : 0);
    if (k !== this.lastKey && !this.held) {
      this.lastKey = k;
      if (this.reach > 0) for (const [a, b] of this.keys(x, z, (this.radius + 60) * this.reach)) void this.request(a, b, false);
      for (const [key, t] of this.city.tiles) if (!this.pending.has(key) && boxDist({ minX: t.r.x0, minZ: t.r.z0, maxX: t.r.x0 + 256, maxZ: t.r.z0 + 256 }, x, z) > this.radius + 400) { this.onDrop(t); this.city.drop(key); }
    }
    for (let q = 0; q < this.jobs.length; q++) if (this.jobs[q].urgent) this.run(this.jobs.splice(q--, 1)[0]);
    if (!this.jobs.length || this.reach <= 0) return;
    // With the shared budget spent, one step still runs so tiles keep arriving.
    if (this.lease) budget = Math.min(budget, this.lease.remainingMs());
    const t0 = now();
    while (this.jobs.length) {
      const j = this.jobs[0], t1 = now();
      let r: IteratorResult<void, CityTile>;
      try { r = j.it.next(); } catch (err) { console.warn('[crowds] build failed', err); this.jobs.shift(); j.done(); continue; }
      if (r.done) { this.jobs.shift(); this.onTile(r.value); j.done(); }
      const t2 = now();
      if (t2 - t1 > this.maxSlice) this.maxSlice = t2 - t1;
      if (t2 - t0 >= budget) break;
    }
    this.lease?.take(now() - t0);
  }
  dispose() { this.disposed = true; this.lease?.leave?.(); this.lease = null; for (const j of this.jobs.splice(0)) j.done(); }
}
