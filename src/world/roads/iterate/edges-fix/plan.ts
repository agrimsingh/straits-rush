// Where the landed streetscapes on chinatown-sprint need a solid boundary in place of the kit railing they removed.
// Pure data and arithmetic. Side +1 is left.

export const FLAG = 'roadsit.edges-fix';
/** `bars` is a dark green railing with upright bars; `rails` is a lighter three-rail steel railing. */
export const VARIANTS = ['bars', 'rails'] as const;
export type Variant = (typeof VARIANTS)[number];
/** `?roadsit.edges-fix=0` turns it off. */
export const variantOf = (flag: string | null): Variant | null => (flag === '0' ? null : VARIANTS.includes(flag as Variant) ? (flag as Variant) : VARIANTS[0]);

export type Run = [number, number, 1 | -1];

/**
 * Stretches that always carry a boundary: the ranges the track hands to loose spectators, the places derived
 * onlookers gather (they arrive after the streetscape is built) and the approaches to closed side streets.
 */
export const WATCHED: Run[] = [
  // Cross Street, either side of the start.
  [22, 100, 1], [22, 100, -1],
  // Telok Ayer Street to Amoy Street.
  [126, 180, 1], [144, 392, -1],
  // Telok Ayer Green and the frontage toward South Bridge Road.
  [208, 296, 1], [310, 392, 1],
  // Cecil Street.
  [1500, 1601, 1], [1500, 1625, -1], [1640, 1665, -1], [1676, 1740, -1],
  [1619, 1740, 1],
];

export interface Corner { path: number; s0: number; s1: number; dir: 1 | -1 }
export interface Watcher { s: number; side: number; e: number }

/** Metres of boundary either side of one spectator. */
const PAD = 4;
/** Open gaps shorter than this are closed, so the boundary reads as one line. */
const JOIN = 20;
/** Spectators further out than this stand clear of the edge. */
const REACH = 8;

/** The parts of edge [a, b] on `side` that need a boundary. */
export function guarded(a: number, b: number, side: 1 | -1, corners: readonly Corner[], fans: readonly Watcher[], fixed: readonly Run[] = WATCHED): [number, number][] {
  const n = Math.ceil(b - a), on = new Uint8Array(n);
  const mark = (s0: number, s1: number) => { for (let i = Math.max(0, Math.floor(s0 - a)); i < Math.min(n, Math.ceil(s1 - a)); i++) on[i] = 1; };
  for (const [s0, s1, sd] of fixed) if (sd === side) mark(s0, s1);
  // Both the apex and the outside of a corner.
  for (const c of corners) if (c.path === 0 && c.s1 > a && c.s0 < b) mark(c.s0, c.s1);
  for (const f of fans) if (f.side === side && f.e < REACH) mark(f.s - PAD, f.s + PAD);
  for (let i = 0; i < n;) {
    let j = i; while (j < n && on[j] === on[i]) j++;
    if (!on[i] && j - i < JOIN && (i > 0 || j < n)) on.fill(1, i, j);
    i = j;
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n;) {
    let j = i; while (j < n && on[j] === on[i]) j++;
    if (on[i]) out.push([a + i, Math.min(b, a + j)]);
    i = j;
  }
  return out;
}
