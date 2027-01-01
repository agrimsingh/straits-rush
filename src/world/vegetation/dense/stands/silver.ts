/**
 * Closes the Silver Garden (s 1446–1630) into a dense grove of Bismarck palms with broad, interlocking crowns.
 * `silver.json` reshapes palms where they stand and fills the gaps between them. Palms in line with the
 * Singapore Flyer stay low, crowns clear the chevron boards, and the side facing the Flower Dome is left open.
 */
import type { Kind } from './grow';
import plan from './silver.json';

/** Fixed proportions of one palm: crown scale and trunk stretch. `back` palms drop to coarser detail sooner. */
export interface SilverForm { crown: number; trunk: number; back: boolean; lit: boolean }

interface Palm { kind: Kind; pos: readonly [number, number, number]; h: number; w: number; yaw: number; lean: [number, number]; up: number; road: number; out: number; seed: number; v: number; form?: SilverForm }

/** `?mm.silver-palms=0` restores the looser stand; `dev` exposes a live switch. */
export const silverOn = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('mm.silver-palms') ?? '');

const kinds = plan.kinds as Kind[];
/** Nominal height and crown width, for layers that ask about a plant's size. */
const SIZE: Partial<Record<Kind, [number, number, number]>> = { grove: [6.6, 2.7, 7.2], groveyoung: [2.6, 2.1, 6], bismarck: [6.2, 2.2, 6.1] };

function shape(f: number[], up: number) {
  const [k, v, crown, trunk, lamp, back] = f, kind = kinds[k], [top, over, w] = SIZE[kind]!;
  return { kind, v, h: top * trunk + over * crown, w: w * crown, up: lamp || up, form: { crown, trunk, back: !!back, lit: lamp > 0 } };
}

/** The planting with the grove in place. Plants the plan does not name pass through unchanged. */
export function silverGrove<T extends Palm>(list: readonly T[], hash: (s: number) => number, seat: (x: number, y: number, z: number) => [number, number, number]): T[] {
  const edits = new Map(plan.edit.map((e) => [`${Math.round(e[0])},${Math.round(e[1])}`, e]));
  const find = (x: number, z: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const e = edits.get(`${Math.round(x) + i},${Math.round(z) + j}`);
      if (e && Math.hypot(e[0] - x, e[1] - z) < 0.3) return e;
    }
  };
  const out = list.map((q) => {
    const e = q.kind === 'bismarck' || q.kind === 'young' ? find(q.pos[0], q.pos[2]) : undefined;
    return e ? { ...q, ...shape(e.slice(2), q.up) } : q;
  });
  for (const [x, y, z, yaw, lx, lz, road, o, ...f] of plan.add) {
    out.push({ pos: seat(x, y, z), yaw, lean: [lx, lz], road, out: o, seed: hash(Math.round(x * 10) * 7919 + Math.round(z * 10)), ...shape(f, 0) } as unknown as T);
  }
  return out;
}
