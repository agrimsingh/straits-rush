import type { Release, ShowAnchor } from '../shared';

export type ShowId = 'bay' | 'supertrees';
export type ShowState = 'auto' | 'on' | 'off';

/** Holds show requests until the show controllers land. */
export class Shows {
  readonly state: Record<ShowId, ShowState> = { bay: 'auto', supertrees: 'auto' };
  readonly anchors: Record<ShowId, Set<ShowAnchor>> = { bay: new Set(), supertrees: new Set() };

  set(show: ShowId, s: ShowState): void {
    if (show in this.state) this.state[show] = s;
  }

  add(show: ShowId, a: ShowAnchor): Release {
    const set = this.anchors[show];
    if (!set) return () => {};
    set.add(a);
    return () => { set.delete(a); };
  }
}
