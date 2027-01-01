// Which of the remaining marina-night stands give way to the frontage and trees behind them.
// `?it.marinaopen=0` restores the earlier layout; `=drop` and `=lower` pick a treatment.

export const TREATMENTS = ['lower', 'drop'] as const;
export type Treatment = (typeof TREATMENTS)[number];
const DEFAULT: Treatment = 'lower';

export function treatmentOf(q: string | null | undefined): Treatment | null {
  if (q === '0' || q === 'off') return null;
  return TREATMENTS.find((t) => t === q) ?? DEFAULT;
}

const L = 1, R = -1;
/** [s0, s1, side] holding the centres of the stands that give way. Stands on the open event ground,
 * before the construction site and in front of bare ground stay. */
const SPANS: [number, number, number][] = [
  // The glazed frontage of One Fullerton.
  [1030, 1110, L],
  // The trees at the end of Fullerton Road and Clifford Pier beyond the corner.
  [1245, 1328, R],
  // The convention centre of Marina Bay Sands and the trees before it.
  [2595, 2770, L],
  // The covered linkway behind palms and hedges.
  [2835, 2900, R],
  // The long frontage before Bayfront Bridge.
  [3095, 3185, R],
  // The hotel podium and its trees at the end of Temasek Avenue.
  [3720, 3820, L],
  // The dense tree row beside the home straight.
  [4395, 4540, R],
];

/** What becomes of the stand centred at `s`. */
export function opening(t: Treatment | null | undefined, s: number, side: number): Treatment | 'keep' {
  if (!t) return 'keep';
  return SPANS.some(([a, b, sd]) => sd === side && s >= a && s < b) ? t : 'keep';
}

/** Trunks of the street trees that stand where the lowered stands did, by side. */
const TRUNKS: [side: number, s: number[]][] = [
  [R, [1251, 1255, 1258, 1262, 1281]],
  [L, [2603, 2609, 2645, 2716, 2728, 2739, 2752, 2764]],
  [R, [2866]],
  [R, [4476, 4489]],
];
const GAP = 2;

/** The runs of a lowered stand from s0 to s1 that fit between the trunks, and how high they stand. */
export function runs(s0: number, s1: number, side: number): { at: [number, number][]; lift: number } {
  const at: [number, number][] = [];
  // Past the crest of the sky deck the road falls away, so the terraces stand higher and fill each gap between trunks.
  const crest = side === L && s0 >= 2690 && s0 < 2770, least = crest ? 6 : 8;
  if (crest) [s0, s1] = s0 < 2734 ? [2700, 2739] : [2739, 2764];
  let a = s0;
  for (const [sd, list] of TRUNKS) if (sd === side) for (const s of list) {
    if (s + GAP <= a || s - GAP >= s1) continue;
    if (s - GAP - a >= least) at.push([a, s - GAP]);
    a = s + GAP;
  }
  if (s1 - a >= least) at.push([a, s1]);
  // Higher behind the tall chevron boards of the Clifford corner.
  return { at, lift: crest ? 1.5 : s0 > 1240 && s0 < 1330 ? 1.3 : 0.8 };
}
