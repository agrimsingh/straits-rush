/** The only dense foliage code loaded before play. The host itself is fetched on demand. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import { bootTrace } from '../../../core/bootTrace';
import type { VegDriver } from '../runtime/driver';
import type { DenseRunner } from './index';

const found = import.meta.glob(['./trees/index.ts', './hedges/index.ts', './palms/index.ts']);
export const hasKit = () => Object.keys(found).length > 0;
/** Tracks whose layout the kit draws. Other tracks keep stock planting and never load the host. */
export const DENSE_TRACKS: readonly string[] = ['supertree-loop'];
export const denseOnTrack = (track: string) => DENSE_TRACKS.includes(track);
/** Tracks that draw only authored palm rows. `?palmstands=0` keeps their stock planting. */
export const rowsOnTrack = (track: string, raw: URLSearchParams) => track === 'marina-night' && !['0', 'off', 'false'].includes(raw.get('palmstands') ?? '');
export const denseWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegdense') ?? '');

let driver: VegDriver | null = null;
const waiting = new Set<(d: VegDriver) => void>();
export const runnerOf = new WeakMap<VegDriver, DenseRunner>();

function publish(d: VegDriver | null) {
  driver = d;
  if (d) { for (const w of waiting) w(d); waiting.clear(); }
}

/** The running vegetation, or null when none appears within `ms`. */
export function liveDriver(ms: number): Promise<VegDriver | null> {
  if (driver) return Promise.resolve(driver);
  return new Promise((ok) => {
    const w = (d: VegDriver) => { clearTimeout(t); ok(d); };
    const t = setTimeout(() => { waiting.delete(w); ok(null); }, ms);
    waiting.add(w);
  });
}

/** Whether loading holds up the caller: captures and benchmarks need the kit in place. */
export const denseHolds = (p: { manual: boolean; raw: URLSearchParams }) => p.manual || p.raw.get('perf') === 'bench' || p.raw.get('vegdense') === 'wait';

type Gate = { start(r: RaceSession): Promise<void> | undefined; update(dt: number): void };
const gates = new WeakMap<object, Gate>();
const early = new WeakMap<object, RaceSession>();

export function denseStart(ctx: WorldContext, r: RaceSession) {
  const g = gates.get(ctx);
  if (g) return g.start(r);
  early.set(ctx, r);
}
export const denseUpdate = (ctx: WorldContext, dt: number) => gates.get(ctx)?.update(dt);

export function denseGate(offs: (() => void)[]) {
  let veg: VegDriver | null = null, runner: DenseRunner | null = null, making: Promise<DenseRunner | null> | null = null;
  let race: RaceSession | null = null, pending = false, dead = false;

  const make = () => (making ??= import('./index').then((m) => {
    if (dead || !veg) return null;
    return (runner = m.runnerFor(veg));
  }).catch((e) => { console.warn('[vegdense] unavailable', e); making = null; return null; }));

  const begin = (): Promise<void> => {
    pending = false;
    const r = race;
    if (!r || !veg) return Promise.resolve();
    if (!denseOnTrack(r.track.def.id) && !rowsOnTrack(r.track.def.id, veg.ctx.params.raw)) { runner?.stop(); return Promise.resolve(); }
    const job = make().then((x) => (x && race === r ? x.start(r.track.def.id, undefined, r.track) : undefined));
    return denseHolds(veg.ctx.params) ? veg.ctx.track(job) : (void job, Promise.resolve());
  };

  offs.push(() => { dead = true; if (veg) gates.delete(veg.ctx); runner?.dispose(); runner = null; if (driver === veg) publish(null); veg = null; });

  const gate = {
    attach(d: VegDriver) {
      publish(d);
      const ctx = d.ctx;
      if (!d.view || !denseWanted(ctx.params.raw) || !(hasKit() || ctx.params.raw.has('vegdebug'))) return;
      veg = d;
      if (ctx.params.raw.has('vegdebug')) void ctx.track(make());
      offs.push(ctx.events.on('race:unloaded', () => { race = null; pending = false; runner?.stop(); }));
      gates.set(ctx, gate);
      const r = early.get(ctx);
      early.delete(ctx);
      if (r && ctx.race === r) { race = r; void begin(); }
    },
    start(r: RaceSession): Promise<void> | undefined {
      race = r;
      if (!veg) return;
      const p = veg.ctx.params;
      if (denseHolds(p)) return begin();
      // The kit is larger than the allowance before play, so live play fetches it once boot is over.
      pending = true;
    },
    update(dt: number) {
      if (pending && !bootTrace.on) void begin();
      runner?.update(dt);
    },
  };
  return gate;
}
