/** What the authored palm stands and the garden light share. Light enough for either to import. */
type V3 = readonly [number, number, number];
export interface StandLamp { kind: number; p: V3; at: V3; r: number; dapple: number }
export interface StandUplight { pos: V3; from?: V3; strength?: number }

export const stands = {
  /** Lamps the garden light placed, once it has. */
  lamps: null as readonly StandLamp[] | null,
  /** Uplights the garden light gave to plants the stands replaced. */
  uplights: [] as readonly StandUplight[],
  /** Called when those lamps are known. */
  onLamps: null as (() => void) | null,
  /** Whether the stands take over the uplight of the plant at a point. */
  owns: null as ((p: V3) => boolean) | null,
  /** Whether an authored broadleaf tree, which carries its own uplight, replaced the plant at a point. */
  shades: null as ((p: V3) => boolean) | null,
};

/** Picks stand plants by foot position, height and crown width. */
export type StandHide = (x: number, y: number, z: number, h: number, w: number, tall: boolean) => boolean;
export const standHides = new Set<StandHide>(), standRedraws = new Set<() => void>();
/** Stop drawing the stand plants `test` picks while another layer draws its own there. Returns the undo. */
export function hideStands(test: StandHide): () => void {
  standHides.add(test); standRedraws.forEach((f) => f());
  return () => { if (standHides.delete(test)) standRedraws.forEach((f) => f()); };
}

/** The same for the broadleaf trees of the stands. */
export type StandTreeHide = (x: number, y: number, z: number) => boolean;
export const standTreeHides = new Set<StandTreeHide>(), standTreeRedraws = new Set<() => void>();
export function hideStandTrees(test: StandTreeHide): () => void {
  standTreeHides.add(test); standTreeRedraws.forEach((f) => f());
  return () => { if (standTreeHides.delete(test)) standTreeRedraws.forEach((f) => f()); };
}

/** `?vegstands=0` turns the authored stands off. */
export const standsOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegstands') ?? '');

/** `?vegstands2=0` turns off only the stands on the east path, the grove approach and the south carousel. */
export const moreOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegstands2') ?? '');

/** `?vegstands3=0` turns off only the trees and palms added on the remaining stretches of the lap. */
export const gapsOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegstands3') ?? '');

/** `?vegstands4=0` draws the trees and palms of the stands the earlier, costlier way. */
export const trimOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegstands4') ?? '');

/** A broadleaf tree another layer adds to the stands. Its crown may reach over the path. */
export interface GuestTree {
  model: string; pos: V3; h: number; w: number; s: number;
  /** Height of the lowest leaves above the foot. */
  clear: number;
  /** Strength of its uplight. */
  up: number;
  /** Metres the crown reaches toward the path. */
  lean?: number;
  /** Turn from facing approaching drivers, in radians. */
  turn?: number;
}
/** A palm another layer adds to the stands. */
export interface GuestPlant {
  kind: string; pos: [number, number, number]; h: number; w: number; yaw: number; lean: [number, number]; up: number;
  /** Direction toward the path and metres outside its edge. */
  road: number; out: number;
  fill?: number;
}
export interface Guests { trees: readonly GuestTree[]; plants: readonly GuestPlant[] }
/** One batch of the stands that can draw guests. */
export interface GuestHost<T> { set(list: readonly T[]): void }

const guests = new Set<Guests>();
export const guestHosts = { trees: null as GuestHost<GuestTree> | null, plants: null as GuestHost<GuestPlant> | null };
function regrow() {
  const all = [...guests];
  guestHosts.trees?.set(all.flatMap((g) => g.trees));
  guestHosts.plants?.set(all.flatMap((g) => g.plants));
}
/** Draw more plants in the stands' own batches, with the models they hold. Returns the undo. */
export function addGuests(g: Guests): () => void {
  guests.add(g); regrow();
  return () => { if (guests.delete(g)) regrow(); };
}
export function hostGuests<K extends keyof typeof guestHosts>(k: K, h: NonNullable<(typeof guestHosts)[K]>): () => void {
  (guestHosts as Record<string, unknown>)[k] = h;
  if (guests.size) regrow();
  return () => { if (guestHosts[k] === h) guestHosts[k] = null; };
}
