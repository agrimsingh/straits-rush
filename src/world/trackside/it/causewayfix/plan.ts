// Which of the causeway compounds and stands give way so the bay, the expo roof, the Flyer and the
// viaduct beside Bayfront Bridge stay in view. `?it.causewayfix=0` restores the earlier layout.
import { TREATMENTS, opening, type Treatment } from '../marinaopen/plan';

/** `drop` and `lower` add that treatment of the further stands in `marinaopen`. */
export type Fix = 'open' | Treatment;

export function fixOf(q: string | null | undefined): Fix | null {
  return q === '0' || q === 'off' ? null : TREATMENTS.find((t) => t === q) ?? 'open';
}

/** What becomes of a compound or stand: kept as built, removed, or lowered to an open terrace. */
export type Fate = 'keep' | 'drop' | 'lower';

/** [s0, s1, side, fate] */
const SPANS: [number, number, number, Fate][] = [
  // The causeway looks across the bay to the expo roof under Marina Bay Sands.
  // The stretch's own grandstand stands at s 1406, and the Sky Ledge runs beside s 1457–1588.
  [1328, 1400, -1, 'lower'],
  [1400, 1420, -1, 'drop'],
  [1420, 1445, -1, 'lower'],
  [1445, 1540, -1, 'drop'],
  [1560, 1610, 1, 'drop'],
  // The hotel frontage on Bayfront Avenue.
  [3010, 3060, 1, 'lower'],
  // Bayfront Bridge and its approach, open to the Flyer and the viaduct across the water.
  [3185, 3530, -1, 'lower'],
];

export function fate(fix: Fix | null | undefined, s: number, side: number): Fate {
  if (!fix) return 'keep';
  for (const [a, b, sd, f] of SPANS) if (sd === side && s >= a && s < b) return f;
  return fix === 'open' ? 'keep' : opening(fix, s, side);
}

/** Whether `marinaopen` decides the fate of the stand at `s`. */
export const opened = (fix: Fix | null | undefined, s: number, side: number) => !!fix && fix !== 'open' && !SPANS.some(([a, b, sd]) => sd === side && s >= a && s < b) && opening(fix, s, side) !== 'keep';

/** Wall rides whose head carries only spectators and an open rail, here in front of the Helix Bridge. */
export const bareWall = (fix: Fix | null | undefined, id: string) => !!fix && id === 'bay-wall';

/** Runs of the causeway's right footway where spectators watch beside the lowered compounds. */
export const FOOTWAY: [number, number][] = [[1318, 1330], [1376, 1431]];

/** The Sky Ledge, whose outer collision wall carries a barrier along its whole length and terraces up to `s1`. */
export const LEDGE = { path: 'sky-ledge', s0: 0, s1: 98, terraces: [[4, 30], [33, 59], [62, 88]] as [number, number][] };
