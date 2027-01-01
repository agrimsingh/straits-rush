/** Holds back crowd layers until a session that can show them starts. */
import { wrap } from '../../../core/wrap';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { CrowdRenderer } from '../../../world/crowds/shared/contract';
import { clearsFor } from '../../../world/crowds/sim/clearance';
import { crowdRenderers } from '../../../world/crowds/sim/host';
import { crowdRelease } from './free';

/** Whether layers may wait for their session. Capture and debug routes keep the original order. */
export const deferring = (ctx: WorldContext) => crowdRelease() && !!ctx.game && !ctx.params?.manual && !ctx.sandbox && ctx.params?.mode !== 'spectate';

/** Whether the crowds treat this session as a race, as `CrowdHost.raceStart` decides. */
export const racing = (r: RaceSession) => clearsFor(r.config.mode ?? r.sim.config.mode, { layout: r.track.def.layout, inCity: true });

/** A place kept in the chain of layers around a crowd renderer, so a layer that comes later sits where it would have. */
export class Slot {
  readonly inner: CrowdRenderer;
  private off: () => void;
  constructor(real: CrowdRenderer) {
    const u = wrap(real, 'update'), s = wrap(real, 'stats');
    const inner = (this.inner = Object.create(real) as CrowdRenderer);
    inner.update = (b, f) => u.below(b, f);
    inner.stats = () => s.below();
    u.set((b, f) => inner.update(b, f));
    s.set(() => inner.stats());
    this.off = () => { u.off(); s.off(); };
  }
  dispose() { this.off(); }
}

/** State of each waiting layer, for inspection. */
export const waiting: Record<string, string> = {};

export interface When {
  /** Whether this session needs the layer before it starts. */
  start(r: RaceSession, ctx: WorldContext): boolean;
  /** Whether the layer is needed now. */
  now?(ctx: WorldContext): boolean;
}

/** Free roam in the city: the only sessions in which the strolling crowds draw. */
export const ROAM: When = {
  start: (r) => !!r.track.def.inCity && !racing(r),
  now: (ctx) => !!ctx.race && ctx.inCity && !racing(ctx.race),
};

/** Loads a layer once, when it is first wanted. */
export class Later {
  private slot: Slot | null = null;
  private loading: Promise<void> | null = null;
  private dead = false;
  constructor(private ctx: WorldContext, private id: string, private when: When, private load: () => Promise<void>) {
    waiting[id] = 'waiting';
    (globalThis as { __crowdWait?: unknown }).__crowdWait = waiting;
    this.keep();
  }
  private keep() {
    const r = !this.slot && !this.dead ? crowdRenderers.get(this.ctx) : undefined;
    if (r) this.slot = new Slot(r);
  }
  private ask() {
    if (!this.loading && !this.dead) {
      waiting[this.id] = 'loading';
      this.loading = this.ctx.track(this.load().finally(() => { waiting[this.id] = 'loaded'; }));
    }
    return this.loading ?? undefined;
  }
  /** The renderer the layer should attach to. */
  renderer(): CrowdRenderer | undefined { this.keep(); return this.slot?.inner; }
  start(r: RaceSession) { this.keep(); return this.when.start(r, this.ctx) ? this.ask() : undefined; }
  update() {
    if (this.loading) return;
    this.keep();
    if (this.when.now?.(this.ctx)) this.ask();
  }
  dispose() { this.dead = true; this.slot?.dispose(); this.slot = null; }
}
