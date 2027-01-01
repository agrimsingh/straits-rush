// Tile supply for the light field: in workers during play, in place for captures and as a fallback.
import type { ResolvedLight } from '../../city/presets';
import type { FieldFixture, FieldRoute } from './api';
import type { FromBaker, ToBaker } from './bake.worker';
import { LOOK, RouteField, TEXEL, TILE, TILE_M } from './bake';
import { packTile } from './pack';

interface Cell { px: Uint16Array | null; sig: number; gen: number }
interface Lane { w: Worker; busy: number }
const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;

export class FieldBaker {
  /** Locator on the main thread; also the baker when no worker runs. */
  readonly field: RouteField;
  readonly stats = { workers: 0, baked: 0, reused: 0, bakeMs: 0 };
  gen = 0;
  /** Bumped whenever a tile arrives. */
  arrived = 0;
  private cells = new Map<number, Cell>();
  private grounds = new Map<number, Float32Array>();
  private lanes: Lane[] = [];
  private queue: [number, number][] = [];
  private queued = new Set<number>();
  private flying = new Set<number>();
  private lights: [ResolvedLight[], FieldFixture[]] = [[], []];

  constructor(private route: FieldRoute, threaded: boolean) {
    const known = Object.entries(route).every(([k, v]) => typeof v !== 'function' || k === 'groundAt');
    if (threaded && known && typeof Worker !== 'undefined') {
      const plain: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(route)) if (typeof v !== 'function') plain[k] = v;
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1));
      try {
        for (let i = 0; i < n; i++) {
          const lane: Lane = { w: new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
          this.lanes.push(lane);
          lane.w.onmessage = (e: MessageEvent<FromBaker>) => this.land(lane, e.data);
          lane.w.onerror = (e) => { console.warn('[night-field] bake worker failed, baking in place', e.message); this.fallback(); };
          this.send(lane, { t: 'route', route: plain as unknown as FieldRoute, ground: !!route.groundAt });
        }
      } catch (e) { console.warn('[night-field] no bake worker', e); this.stop(); }
    }
    this.stats.workers = this.lanes.length;
    // Only ownership is asked here, which needs the route alone.
    this.field = new RouteField(this.lanes.length ? { ...route, meshes: [], barriers: [], blocks: [], posts: [] } : route);
  }

  get threaded() { return this.lanes.length > 0; }
  private send(l: Lane, m: ToBaker) { l.w.postMessage(m); }

  setLights(live: ResolvedLight[], extra: FieldFixture[]) {
    this.gen++; this.lights = [live, extra];
    if (!this.lanes.length) { this.cells.clear(); this.field.setLights(live, extra); return; }
    this.queue = []; this.queued.clear(); this.flying.clear();
    try { for (const l of this.lanes) this.send(l, { t: 'lights', gen: this.gen, live, extra, look: { ...LOOK } }); }
    catch (e) { console.warn('[night-field] lights not sent, baking in place', e); this.fallback(); }
  }

  /** True when the tile matches the current lights. */
  fresh(i: number, j: number) {
    const c = this.cells.get(key(i, j));
    if (c) return c.gen === this.gen;
    if (!this.field.touches(i, j)) { this.cells.set(key(i, j), { px: null, sig: 0, gen: Infinity }); return true; }
    return false;
  }
  /** The latest tile held, possibly from earlier lights. */
  get(i: number, j: number): Uint16Array | null | undefined { const c = this.cells.get(key(i, j)); return c ? c.px : undefined; }

  bakeNow(i: number, j: number) {
    const t0 = performance.now(), t = this.field.tile(i, j);
    this.cells.set(key(i, j), { px: t && packTile(t), sig: 0, gen: this.gen });
    this.field.tiles.clear();
    this.stats.baked++; this.stats.bakeMs += performance.now() - t0; this.arrived++;
  }

  /** Replace the pending work, most urgent first. */
  want(list: [number, number][]) {
    this.queue = []; this.queued.clear();
    for (const c of list) { const k = key(c[0], c[1]); if (!this.flying.has(k) && !this.queued.has(k)) { this.queued.add(k); this.queue.push(c); } }
    this.pump();
  }


  /** Resolves once the given tiles are in, or after `ms`. */
  after(list: [number, number][], ms: number): Promise<void> {
    if (!this.lanes.length || list.every(([i, j]) => this.fresh(i, j))) return Promise.resolve();
    return new Promise((r) => {
      const done = () => { clearTimeout(t); this.checks.delete(check); r(); };
      const check = () => { if (!this.lanes.length || list.every(([i, j]) => this.get(i, j) !== undefined)) done(); };
      const t = setTimeout(done, ms);
      this.checks.add(check);
    });
  }
  private checks = new Set<() => void>();

  /** Sample faster while nothing is on screen yet. */
  hurry = true;
  private asks: { i: number; j: number; need: Uint16Array; at: number; a: Float32Array }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sliceAt = 0; private sliceUsed = 0;

  /** Sample ground heights in short slices so a burst of tiles never holds up a frame. */
  private sample() {
    this.timer = null;
    const g = this.route.groundAt;
    if (!g || !this.lanes.length) return;
    const t0 = performance.now();
    if (t0 - this.sliceAt > (this.hurry ? 4 : 12)) { this.sliceAt = t0; this.sliceUsed = 0; }
    const end = t0 + (this.hurry ? 4 : 1) - this.sliceUsed;
    while (this.asks.length && performance.now() < end) {
      const q = this.asks[0]!, x0 = q.i * TILE_M, z0 = q.j * TILE_M;
      do {
        const stop = Math.min(q.need.length, q.at + 32);
        for (; q.at < stop; q.at++) { const o = q.need[q.at]!; q.a[o] = g(x0 + ((o % TILE) + 0.5) * TEXEL, z0 + (((o / TILE) | 0) + 0.5) * TEXEL); }
      } while (q.at < q.need.length && performance.now() < end);
      if (q.at < q.need.length) break;
      this.asks.shift();
      const k = key(q.i, q.j);
      this.grounds.set(k, q.a);
      if (this.flying.delete(k) && !this.fresh(q.i, q.j)) { this.queued.add(k); this.queue.unshift([q.i, q.j]); }
    }
    this.sliceUsed += performance.now() - t0;
    if (this.asks.length) this.timer = setTimeout(() => this.sample(), this.hurry ? 0 : 8);
    this.pump();
  }

  private pump() {
    for (const l of this.lanes) while (l.busy < 3 && this.queue.length) {
      const [i, j] = this.queue.shift()!, k = key(i, j);
      this.queued.delete(k); this.flying.add(k); l.busy++;
      const c = this.cells.get(k);
      this.send(l, { t: 'tile', gen: this.gen, i, j, ground: this.grounds.get(k), sig: c?.sig });
    }
  }

  private land(l: Lane, m: FromBaker) {
    l.busy--;
    if (m.need) {
      const k = key(m.i, m.j);
      if (m.gen === this.gen && !this.grounds.has(k) && !this.asks.some((q) => q.i === m.i && q.j === m.j)) this.asks.push({ i: m.i, j: m.j, need: m.need, at: 0, a: new Float32Array(TILE * TILE).fill(NaN) });
      else if (m.gen === this.gen && this.grounds.has(k)) { this.flying.delete(k); this.queued.add(k); this.queue.unshift([m.i, m.j]); }
      if (!this.timer) this.sample(); else this.pump();
      return;
    }
    if (m.gen === this.gen) {
      const k = key(m.i, m.j), c = this.cells.get(k);
      this.flying.delete(k);
      if (m.same && c) { c.gen = m.gen; this.stats.reused++; }
      else { this.cells.set(k, { px: m.px, sig: m.sig, gen: m.gen }); this.stats.baked++; this.stats.bakeMs += m.ms; }
      this.arrived++;
      for (const c of this.checks) c();
    }
    this.pump();
  }

  private stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; this.asks = []; for (const l of this.lanes) l.w.terminate(); this.lanes = []; this.queue = []; this.queued.clear(); this.flying.clear(); for (const c of this.checks) c(); }
  private fallback() {
    if (!this.lanes.length) return;
    this.stop(); this.stats.workers = 0; this.cells.clear();
    (this as { field: RouteField }).field = new RouteField(this.route);
    this.field.setLights(...this.lights);
    this.arrived++;
  }
  dispose() { this.stop(); this.cells.clear(); this.grounds.clear(); }
}
