/** Optional bridge to gameplay's Last Train mode. */
import type { TrackInfo } from './catalog';
import type { RaceResult } from './raceView';

const mods = import.meta.glob<any>(['../../sim/race/knockout/layout.ts', '../../sim/race/knockout/tuning.json', '../../sim/race/classes/index.ts'], { eager: true });
const layout = mods['../../sim/race/knockout/layout.ts'], tune = mods['../../sim/race/knockout/tuning.json']?.default;
const classes: any[] = mods['../../sim/race/classes/index.ts']?.CLASSES ?? [];

export interface KoAward { racer: number; place: number; trophy: string | null; crests: number; arrivals: number[]; /** 0-based gate, -1 when not cut. */ outAt: number }
export interface KoOutcome { awards: KoAward[]; /** Survivors at each gate. */ cuts: number[] }

/** Gameplay's knockout service, when the race has one that supports watching. */
export function knockoutOf(sim: any): any | null {
  const k = sim?.services?.knockout;
  return k && Array.isArray(k.gates) && Array.isArray(k.racers) ? k : null;
}

function fallbackCuts(n: number, size = 12): number[] {
  if (n >= 3) return [9, 6, 3].map((c) => Math.round((c / 12) * size));
  return Array.from({ length: n }, (_, i) => Math.round(size - ((size * 0.75) * (i + 1)) / n));
}

/** Survivors expected at each gate on a track. Mirrors gameplay's layout rule. */
export function knockoutCuts(t: Pick<TrackInfo, 'layout' | 'length' | 'def'>, size = 12): number[] {
  let n = tune?.cuts?.length ?? 3;
  if (t.layout === 'sprint') {
    const P = t.def?.params ?? {}, len = P.finishS > (P.startS ?? 0) ? P.finishS - (P.startS ?? 0) : t.length;
    const speed = (classes.find((c) => c.id === 'standard')?.topSpeed ?? 28) * (tune?.pace ?? 1.1);
    n = len > 0 ? Math.max(1, Math.min(n, Math.floor(len / speed / (tune?.minLegSeconds ?? 40)) - 1)) : 2;
  }
  try { if (layout?.cutsFor) return layout.cutsFor(size, n); } catch { /* built-in */ }
  return fallbackCuts(n, size);
}

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five'];
export const legWord = (n: number) => WORDS[n] ?? String(n);
export function cutsText(cuts: number[]) {
  const list = cuts.length > 1 ? `${cuts.slice(0, -1).join(', ')} and ${cuts[cuts.length - 1]}` : String(cuts[0]);
  return `The top ${list} pass ${cuts.length > 1 ? 'the gates' : 'the gate'}, and the last ${cuts[cuts.length - 1]} race for the win.`;
}

/** Awards from gameplay, or worked out from the live state when results open early. */
export function knockoutOutcome(sim: any, res: RaceResult): KoOutcome | null {
  const k = knockoutOf(sim), given: KoAward[] | undefined = sim?.data?.knockout?.awards ?? k?.awards;
  const cuts: number[] = k ? k.gates.map((g: any) => g.seats) : [];
  if (Array.isArray(given)) return { awards: given, cuts };
  if (!k) return null;
  const fin = k.finalists ?? 3;
  return { cuts, awards: res.rows.map((r) => {
    const s = k.racers[r.index] ?? {}, arrivals: number[] = [...(s.arrivals ?? [])];
    const worst = arrivals.length < cuts.length ? 99 : Math.max(1, ...arrivals);
    return { racer: r.index, place: r.place, trophy: r.place <= fin && !r.out ? ['gold', 'silver', 'bronze'][r.place - 1] ?? null : null, crests: r.place !== 1 ? 0 : worst <= 3 ? 3 : worst <= 5 ? 2 : 1, arrivals, outAt: s.outAt ?? -1 };
  }) };
}
