// Second layer of built race features: floating boost pads, shortcut gates and start gantries, with chevrons
// dimmed in shade. `?it.stunts-d2=0` restores the earlier look and `?it.stunts-d2=dev` keeps the build switchable.

export const VARIANTS = ['truss'] as const;
export type Variant = (typeof VARIANTS)[number];

const TRACKS = new Set(['marina-night', 'river-run', 'skyline-glide', 'chinatown-sprint']);

/** The variant in use on a track, 'dev', or null when off. */
export function moreMode(track: string): Variant | 'dev' | null {
  if (typeof location === 'undefined' || !TRACKS.has(track)) return null;
  const q = new URLSearchParams(location.search), v = q.get('it.stunts-d2') ?? VARIANTS[0];
  if (v === '0' || v === 'off' || q.get('it.stunts-d') === '0') return null;
  return v === 'dev' ? 'dev' : (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : VARIANTS[0];
}

/** Share of the shade response applied to lit chevrons. */
export const dimming = { value: 0 };

/** Geometry a track drew itself for an object this layer replaces. */
export interface Borrowed { name: string; count: number; keys: Set<string> }
export const borrowed: Borrowed[] = [];
export const vkey = (x: number, y: number, z: number) => `${Math.fround(x)},${Math.fround(y)},${Math.fround(z)}`;

interface Soup { pos: ArrayLike<number>; idx: ArrayLike<number> }
const pending = new Map<Soup, Set<string>>();

/** Runs a track's own builder and notes what it added to `g`. */
export function borrow(track: string, g: Soup, draw: () => void) {
  const from = g.idx.length;
  draw();
  if (!moreMode(track) || g.idx.length === from) return;
  let keys = pending.get(g);
  if (!keys) pending.set(g, (keys = new Set()));
  for (let i = from; i < g.idx.length; i += 3) { const v = g.idx[i]! * 3; keys.add(vkey(g.pos[v]!, g.pos[v + 1]!, g.pos[v + 2]!)); }
}

/** Ties noted geometry to the mesh built from `g`. */
export function lend(g: Soup, name: string) {
  const keys = pending.get(g);
  if (!keys) return;
  pending.delete(g);
  borrowed.push({ name, count: g.pos.length / 3, keys });
}
