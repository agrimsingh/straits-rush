/**
 * Dense foliage: tree rows and hedges drawn by the kit parts in `dense/trees` and `dense/hedges`.
 * The vegetation system loads each track's layout by itself. Other layers place the kit with
 * `placeDense`.
 */
import { wrap } from '../../../core/wrap';
import type { Camera } from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { levelOf, type VegDriver } from '../runtime/driver';
import { denseHolds, denseOnTrack, denseWanted, hasKit, liveDriver, rowsOnTrack, runnerOf } from './gate';
import { DenseHost, denseTris, madeGroundOf, PARTS, loadLayout, type DenseReport } from './host';
import { readLayout, type LayoutInput } from './layout';
import { routeOf, type Route } from './route';
import { startStands, type Stands } from './stands';
import type { DenseLayout, DensePartName } from './types';
import { denseRearrangeVersion, denseZoneOn, onDenseZones, setDenseZone, zonesOf } from './zones';

export * from './types';
export { setDenseZone } from './zones';
export type { BedInput, LayoutInput, TreeInput } from './layout';
export type { DenseReport } from './host';

export interface PlaceOptions extends LayoutInput {
  /** Name passed to the kit. Defaults to the current track. */
  track?: string;
  /** Leave the stock plants under this placement. */
  keepStock?: boolean;
}

export interface DensePlacement {
  /** False when nothing was built (low tier, no kit, or failure); draw your own planting then. */
  ok: boolean;
  /** Which parts are live. */
  parts: DensePartName[];
  stats(): DenseReport | null;
  dispose(): void;
}

/**
 * Place dense trees and hedges from your own code, in world metres. Without `clear`, stock plants
 * under the given trees and beds are hidden. The host updates the placement every frame.
 *
 *   const p = await placeDense(ctx, { trees: [{ pos: [x, y, z], form: 'spreading-crown', height: 15, crown: 12 }] });
 */
export async function placeDense(ctx: WorldContext, o: PlaceOptions): Promise<DensePlacement> {
  const none: DensePlacement = { ok: false, parts: [], stats: () => null, dispose() {} };
  if (!hasKit() || !denseOn(ctx)) return none;
  try {
    const veg = await liveDriver(ctx.params.manual ? 60000 : 15000);
    if (!veg?.view) return none;
    const track = o.track ?? ctx.race?.track.def.id ?? 'custom';
    if (!denseOnTrack(ctx.race?.track.def.id ?? track)) return none;
    const runner = runnerFor(veg);
    const host = new DenseHost(ctx, veg, { ...readLayout(o, track), track }, { keepStock: o.keepStock, autoClear: o.clear === undefined, clearAll: o.clear !== undefined, parts: onlyParts(ctx) });
    runner.adopt(host);
    await ctx.track(host.load());
    const parts = Object.keys(host.stats().parts) as DensePartName[];
    if (!parts.length) { runner.release(host); return none; }
    return { ok: true, parts, stats: () => host.stats(), dispose: () => runner.release(host) };
  } catch (e) {
    console.warn('[vegdense] placement failed', e);
    return none;
  }
}

/** `?vegdense=0` turns the kit off. The low tier keeps stock planting. */
export const denseOn = (ctx: WorldContext) => denseWanted(ctx.params.raw) && levelOf(ctx.quality) > 0;
const onlyParts = (ctx: WorldContext) => ctx.params.raw.get('vegdenseparts')?.split(',') as DensePartName[] | undefined;

export function runnerFor(veg: VegDriver) {
  let r = runnerOf.get(veg);
  if (!r) runnerOf.set(veg, (r = new DenseRunner(veg.ctx, veg)));
  return r;
}

/** Runs the track layout and placements for one vegetation driver. */
export class DenseRunner {
  private host: DenseHost | null = null;
  private next: DenseHost | null = null;
  private placed = new Set<DenseHost>();
  private stands: Stands | null = null;
  private gen = 0;
  private track: string | null = null;
  private layout: DenseLayout | null = null;
  private route: Route | null = null;
  private level: number;
  private ready: Promise<void> = Promise.resolve();
  private error = '';
  private on = true;
  private held = 0;
  private set = 0;
  private driven = false;
  private clock = 0;
  private unhook: () => void = () => {};
  private zones = '';
  private offZones = onDenseZones(() => { this.rezone(); });

  constructor(private ctx: WorldContext, private veg: VegDriver) {
    this.level = levelOf(ctx.quality);
    const view = veg.view;
    if (view) {
      const wF = wrap(view, 'onFrame'), prev = wF.below;
      const hook = (cam: Camera) => {
        prev?.(cam);
        // Without the gate's frame updates, drive from here.
        if (!this.driven && cam === view.camera) { const now = performance.now(); this.each((h) => h.update(Math.min(0.1, (now - this.clock) / 1000))); this.clock = now; }
        this.each((h) => h.beforeDraw(cam)); this.reserve();
      };
      wF.set(hook);
      this.unhook = () => { wF.off(); };
    }
    if (ctx.params.raw.has('vegdebug')) (window as any).__vegDense = {
      ready: async () => { await this.ready; this.update(0); await this.ready; for (const h of this.all()) await h.settle(); },
      setActive: (on: boolean) => { this.on = on; this.each((h) => h.setActive(on)); this.reserve(); },
      stats: () => this.stats(),
      setZone: setDenseZone,
      load: (l: DenseLayout) => this.start(l.track, l, this.ctx.race?.track),
    };
  }

  private all() { return this.host ? [this.host, ...this.placed] : [...this.placed]; }
  private each(f: (h: DenseHost) => void) { if (this.host) f(this.host); for (const h of this.placed) f(h); }

  loaded() { return this.ready; }
  adopt(h: DenseHost) { h.setActive(this.on); this.placed.add(h); }
  release(h: DenseHost) { this.placed.delete(h); h.dispose(); this.reserve(); }

  /** Leave room in the stock budget for what the kits draw. */
  private reserve() {
    const v = this.veg.view, n = denseTris();
    if (!v || (!n && !this.held)) return;
    // Keep a floor for the stock plants around the kit.
    const want = Math.min(n, v.limit * 0.7);
    const moved = !want || !this.held || Math.abs(want - this.held) > v.limit * 0.04;
    if (!moved && v.reserved === this.set) return;
    if (moved) this.held = want;
    v.reserved = this.set = Math.min(this.veg.grass?.stats().triangles ?? 0, v.limit * 0.25) + this.held;
    if (moved) v.invalidate();
  }

  start(track: string, given?: LayoutInput, on?: TrackRuntime) {
    this.stop();
    this.track = track;
    const my = this.gen;
    this.ready = (async () => {
      try {
        if (!given && !hasKit()) { this.error = 'no kit parts'; return; }
        if (!given && !denseOnTrack(track)) {
          if (!rowsOnTrack(track, this.ctx.params.raw) || this.level < 1 || !denseOn(this.ctx)) return;
          const { startPalmStands } = await import('./palmstands');
          if (my !== this.gen) return;
          const st = await startPalmStands(this.ctx, this.veg, track, (h) => this.adopt(h), (h) => this.release(h), () => my === this.gen).catch((e) => { console.warn('[vegdense] palm rows', e); return null; });
          if (my === this.gen) this.stands = st; else st?.dispose();
          return;
        }
        this.route = on && this.ctx.params.raw.get('vegdenseroute') !== '0' ? routeOf(on) : null;
        const layout = given ? readLayout(given, track) : await loadLayout(track);
        if (my !== this.gen) return;
        if (!layout) { this.error = `no layout for ${track}`; return; }
        this.layout = layout;
        await this.build(my);
        if (!given && my === this.gen && this.host?.count) {
          const st = await startStands(this.ctx, this.veg, track, () => this.host, (h) => this.adopt(h), (h) => this.release(h), () => my === this.gen).catch((e) => { console.warn('[vegdense] stands', e); return null; });
          if (my === this.gen) this.stands = st; else st?.dispose();
        }
      } catch (e) {
        if (my !== this.gen) return;
        this.error = String((e as Error)?.message ?? e);
        console.warn('[vegdense]', e);
        this.ctx.events.emit('error', { source: 'vegdense', message: this.error });
      }
    })();
    return this.ready;
  }

  private zoneOn = (zone: string, part: DensePartName) => denseZoneOn(zone, part, this.ctx.params.raw, this.layout?.zones);
  private zoneKey() { return this.layout ? zonesOf(this.layout).map((z) => PARTS.map((p) => +this.zoneOn(z, p)).join('')).join() + (denseRearrangeVersion() ? `|${denseRearrangeVersion()}` : '') : ''; }
  private rezone() {
    if (!this.layout || this.zoneKey() === this.zones) return;
    const p = (this.ready = this.build(this.gen));
    if (denseHolds(this.ctx.params)) void this.ctx.track(p);
  }

  /** Build for the current tier. An earlier build stays up until the new one is ready. */
  private async build(my: number) {
    this.level = levelOf(this.ctx.quality);
    this.zones = this.zoneKey();
    this.next?.dispose(); this.next = null;
    if (!this.layout) return;
    if (this.level < 1) { this.host?.dispose(); this.host = null; this.reserve(); return; }
    const swap = !!this.host;
    const h = new DenseHost(this.ctx, this.veg, this.layout, { parts: onlyParts(this.ctx), route: this.route, zoneOn: this.zoneOn, hidden: swap || !this.on });
    if (swap) this.next = h; else this.host = h;
    await h.load();
    if (my !== this.gen || !swap || this.next !== h) return;
    this.host?.dispose();
    this.host = h; this.next = null;
    this.stands?.sync();
    h.setActive(this.on);
    this.reserve();
  }

  stop() {
    this.gen++;
    this.stands?.dispose(); this.stands = null;
    this.host?.dispose(); this.next?.dispose();
    this.host = this.next = null; this.track = null; this.layout = null; this.route = null; this.error = ''; this.ready = Promise.resolve();
    this.reserve();
  }

  update(dt: number) {
    this.driven = true;
    const level = levelOf(this.ctx.quality);
    // Embankments can arrive after the kit started building.
    const made = this.route && (this.next ?? this.host) ? madeGroundOf(this.ctx) : undefined;
    if ((level !== this.level || (made && made !== (this.next ?? this.host)!.made)) && this.layout) {
      const p = this.build(this.gen);
      this.ready = p;
      if (denseHolds(this.ctx.params)) void this.ctx.track(p);
    }
    this.each((h) => h.update(dt));
  }

  stats() {
    const s: DenseReport = this.host?.stats() ?? { track: this.track ?? '', tris: 0, draws: 0, texMB: 0, hidden: 0, loadMs: 0, parts: {}, skipped: this.layout && this.level < 1 ? { all: 'low tier' } : {}, errors: [] };
    return { ...s, errors: this.error ? [...s.errors, this.error] : s.errors, placed: [...this.placed].map((h) => h.stats()), zones: this.layout ? Object.fromEntries(zonesOf(this.layout).map((z) => [z, denseZoneOn(z, undefined, this.ctx.params.raw, this.layout!.zones)])) : {} };
  }

  dispose() {
    this.offZones();
    this.stop();
    for (const h of this.placed) h.dispose();
    this.placed.clear(); this.reserve(); this.unhook();
    runnerOf.delete(this.veg);
    if (typeof window !== 'undefined') delete (window as any).__vegDense;
  }
}
