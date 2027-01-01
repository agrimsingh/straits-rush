// Night occupancy of Singapore Land Tower, read from 2023–2026 night photos: about a third of the glazing lit
// in neutral white, in short and medium runs gathered on a few storeys.
import { r2, rngOf } from '../../skyface/kit';
import type { Run } from '../../skyface/kit';

/** Chance that a storey keeps one more stretch lit. */
const MORE = 0.45;
const KELVIN = [4800, 5200, 5600, 6000, 6400];

/** Keeps the runs the layout lights, cools them and adds a stretch on some storeys. Layout and blinds stay. */
export function nightRuns(fi: number, down: number, R: Run[], n: number): Run[] {
  const r = rngOf('sln', fi, down), k = rngOf('slk', fi, down >> 1).pick(KELVIN);
  const out = R.map((q) => (q.lit ? { ...q, k } : q));
  if (down < 2 || !r.chance(MORE)) return out;
  const dark = out.filter((q) => !q.lit && q.b - q.a <= n / 2);
  if (!dark.length) return out;
  const pick = r.pick(dark), lit = r.range(0.5, 0.95);
  return out.map((q) => (q === pick ? { ...q, lit: r2(lit * (1 + q.blind)), k } : q));
}
