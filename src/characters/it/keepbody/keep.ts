/** Settings and pacing for pedestrians who keep their fitted body beyond the reach of the detailed ones. */
import type { Piece } from '../pedfit/batch';
import type { Geometry, Manifest } from '../pedfit/format';
import { coarseReady, coarser } from './coarse';

/** How far bodies are kept, as a multiple of the detailed reach, and how many at once. */
export const REACH = 2.5, CAP = 256, TRIS = 60000;
/** Triangles of the two distant levels. */
const LEVELS = [200, 120];

export const keep = {
  on: true,
  /** Multiple of the detailed reach. */
  reach: REACH,
  /** Poses worked out again per frame, and newcomers cast per frame. */
  poses: 5, casts: 6,
};

/** Reads `?keepbody=0`. */
export function initKeep(q: URLSearchParams | undefined, stats: () => Record<string, unknown>) {
  const v = q?.get('keepbody');
  keep.on = v !== '0' && v !== 'off';
  (globalThis as { __keepbody?: unknown }).__keepbody = {
    set: (on: boolean, over?: Partial<typeof keep>) => { Object.assign(keep, over, { on }); },
    stats: () => ({ ...keep, ...stats() }),
  };
}

export async function distantLevels(man: Manifest, geo: Geometry): Promise<Piece[][]> {
  await coarseReady();
  return man.people.map((p) => {
    const [o, n] = p.v, [f, c] = p.lods[p.lods.length - 1]!;
    const pos = geo.pos.subarray(o * 3, (o + n) * 3), uv = geo.uv.subarray(o * 2, (o + n) * 2);
    let src: Uint32Array = Uint32Array.from(geo.index.subarray(f, f + c));
    return LEVELS.map((t) => ({ index: (src = coarser(src, pos, uv, t)).map((i) => i + o) }));
  });
}

/** Frames a pose lasts. */
export const lasts = (d: number, near: number, moving: boolean) => (moving ? (d < near * 1.5 ? 5 : 10) : d < near * 1.5 ? 40 : 90);
