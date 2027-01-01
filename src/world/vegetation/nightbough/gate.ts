/** The only night-bough code loaded before play. The trees themselves are fetched when a race starts on their track. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { VegDriver } from '../runtime/driver';

export interface NightTrees { update(): void; dispose(): void }

/** Tracks whose broadleaf trees take the floodlit models. */
export const NIGHTBOUGH_TRACKS: readonly string[] = ['marina-night'];
export const nightboughOn = (track: string, raw: URLSearchParams, level: number) =>
  level > 0 && NIGHTBOUGH_TRACKS.includes(track) && !['0', 'off', 'false'].includes(raw.get('nightbough') ?? '');

/**
 * Hand-placed trees with a light level of their own, 0 in shade to 1 lit. They stay out of the alternation along
 * the route, so adding them leaves the light on every other tree as it was.
 */
export const heldBeats = new Map<string, number>();
export const beatKey = (x: number, z: number) => `${Math.fround(x)},${Math.fround(z)}`;

/** A tree set by hand and drawn with the bough models alone, outside the vegetation field. */
export interface HandTree {
  /** `form:variant` of the model. */ model: string;
  x: number; y: number; z: number;
  /** Top of the crown and its underside above `y`, and the crown's width. */ height: number; clear: number; crown: number;
  /** Floodlight, where 1 is a fully lit crown. */ light: number;
  /** Direction the lit side faces, in radians from +x toward +z. */ face: number;
  mirror?: boolean;
}
/** How the crowns of a hand-set group take the light. */
export interface HandShade {
  /** Saturation of the greens, and the exponent on the baked floodlight. */ sat: number; falloff: number;
  /** Radius of each crown's pool of light, in crown radii. */ pool: number;
  /** Spread of brightness and hue between trees. */ vary: number;
  /** How far each crown's outline strays from its model, and how deep its inner shade is. */ stray: number; core: number;
}
export interface HandSet {
  trees: readonly HandTree[];
  shade?: HandShade;
  /** Whether this set alone hides tree `i`. Such trees keep their turn in the alternation of light. */
  took(i: number): boolean;
}
export const handSets: { list: Set<HandSet>; version: number } = { list: new Set(), version: 0 };
export function addHandSet(h: HandSet) {
  handSets.list.add(h); handSets.version++;
  return () => { if (handSets.list.delete(h)) handSets.version++; };
}

export class NightboughGate {
  private driver: VegDriver | null = null;
  private race: RaceSession | null = null;
  private live: NightTrees | null = null;
  private gen = 0;

  attach(d: VegDriver) { this.driver = d; if (this.race) void this.begin(); }

  start(ctx: WorldContext, r: RaceSession): Promise<void> | undefined {
    this.stop();
    if (!ctx.inCity || !nightboughOn(r.track.def.id, ctx.params.raw, ctx.quality.level)) return;
    this.race = r;
    return this.driver ? this.begin() : undefined;
  }

  private begin(): Promise<void> | undefined {
    const d = this.driver!, r = this.race!, gen = ++this.gen, ctx = d.ctx;
    if (!d.view) return;
    const job = import('./index').then((m) => m.buildNightTrees(d, r.track)).then((t) => {
      if (gen !== this.gen) t.dispose(); else this.live = t;
    }).catch((e) => { console.warn('[nightbough] unavailable', e); });
    // Captures and benchmarks wait for the trees; live play lets them join when ready.
    if (ctx.params.manual || ctx.params.raw.get('perf') === 'bench') return ctx.track(job);
  }

  update() { this.live?.update(); }
  stop() { this.gen++; this.race = null; this.live?.dispose(); this.live = null; }
  dispose() { this.stop(); this.driver = null; }
}
