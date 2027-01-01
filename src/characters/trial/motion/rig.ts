/** The moving parts of one photographed view of a relief figure, packed for the shader. Node-safe. */

export interface RigView { yaw: number; h: number; arms: number[][] }
export interface RigFigure { kind: string; senior: boolean; calm: string; hot: string; n: number; v: number }

export const STYLE = { cheer: 0, pump: 1, wave: 2, clap: 3, film: 4, gesture: 5, still: 6 } as const;
export type Style = (typeof STYLE)[keyof typeof STYLE];
const OF: Record<string, Style> = { cheer: 0, fist: 1, wave: 2, leanCheer: 2, clap: 3, film: 4, leanFilm: 4, talk: 5, drink: 5 };
export const styleOf = (pose: string): Style => OF[pose] ?? STYLE.still;
export const armsUp = (s: number) => s <= STYLE.wave;

export interface ViewRig {
  /** Bits of the raised arms that may swing. */
  flags: number;
  /** front (0..15) + 16 profile + 32 hot image + 64 style + 512 crown correction in cm. */
  code: number;
}

/** `calm` is the same angle in the calm pose, whose crown no raised hand can hide. */
export function viewRig(pose: string, v: RigView, hot: boolean, calm: RigView): ViewRig {
  const style = styleOf(pose), front = Math.abs(Math.cos((v.yaw * Math.PI) / 180)), side = front <= 0.4;
  let flags = 0, fix = 0;
  if (armsUp(style)) {
    // In profile both arms overlap, and the baker often misses them, so they move as one.
    flags = side ? 2 : (v.arms[0]![2] ? 1 : 0) + (v.arms[1]![2] ? 2 : 0);
    if (!flags) flags = 3;
    if (side && hot) fix = Math.round(Math.max(0, Math.min(0.3, v.h - calm.h - 0.08)) * 100);
  }
  return { flags, code: Math.round(front * 15) + (side ? 16 : 0) + (hot ? 32 : 0) + 64 * style + 512 * fix };
}

export function buildRigs(people: RigFigure[], views: RigView[]): ViewRig[] {
  const out: ViewRig[] = [];
  for (const f of people) for (let k = 0; k < f.n; k++) {
    const c = views[f.v + k]!;
    out[f.v + k] = viewRig(f.calm, c, false, c);
    out[f.v + f.n + k] = viewRig(f.hot, views[f.v + f.n + k]!, true, c);
  }
  return out;
}
