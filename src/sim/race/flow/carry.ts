// Reads scripted carries run by the track runtime's zone hook. Duck-typed, like the handling service.
import type { SimApi } from '../../sim';
import type { Locator } from './locator';

export interface Carry { route: number; end: number }

interface TrackService {
  track?: { toMain?(path: number, s: number): number };
  data?: { transfers?: { path: number; s1: number }[]; paths?: { id: string }[] };
}

export class Carries {
  private cache: (Carry | undefined)[] = [];
  /** Fallback span for controllers that carry without describing where. */
  private open: Carry[] = [];
  constructor(private sim: SimApi, private loc: Locator) {}

  /** The carry a kart is on, if any. */
  of(id: number, s: number): Carry | null {
    const b = this.sim.karts[id], z = b.ext.track;
    if (z && z.tr >= 0) {
      let c = this.cache[z.tr];
      if (!c) {
        const svc: TrackService | undefined = this.sim.services.track, tr = svc?.data?.transfers?.[z.tr];
        if (tr && svc?.track?.toMain) {
          const route = this.loc.routeIndex(svc.data!.paths?.[tr.path]?.id ?? '');
          c = this.cache[z.tr] = { route, end: svc.track.toMain(tr.path, tr.s1) };
        }
      }
      if (c) return c;
    } else if (b.mods.gravity !== 0) return null;
    const o = (this.open[id] ??= { route: 0, end: 0 });
    o.end = this.loc.wrap(s + 60);
    return o;
  }
}
