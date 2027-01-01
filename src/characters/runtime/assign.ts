/**
 * Which character of a streamed set each crowd Look maps to. Needs only the set's manifest (set.json),
 * so tools can ask the same question offline. Node-safe.
 *
 *   const a = assigner(setJson);
 *   const who = a.assign(makeLook(seed, style, body)); // { index, id, colors } or null
 */
import type { Look } from '../../world/crowds/people/looks';
import type { CharacterDef, CharacterSet, TintName } from '../shared/format';
import type { Assignment } from '../shared/seam';
import { assignLook, baseTints, wornColors } from './match';
import { standInLook } from './standin';

export interface Assigner {
  /** The mapping for this Look (or the copy `dress` made of it), or null when the person keeps the crowd renderer's own figure. */
  assign(look: Look): Assignment | null;
  /** The Look the crowd renderer draws for this person at a distance, or null. */
  dress(look: Look): Look | null;
}

export function assigner(set: Pick<CharacterSet, 'characters' | 'parts'>, loose = false): Assigner {
  const parts = new Map(set.parts.map((p) => [p.id, p]));
  const chars: CharacterDef[] = set.characters;
  const base = chars.map((c) => baseTints((c.parts ?? []).map((i) => parts.get(i)).filter((p): p is NonNullable<typeof p> => !!p && !p.prop)));
  const memo = new WeakMap<Look, { a: Assignment; worn: Look | null } | null>();
  const get = (L: Look) => {
    let e = memo.get(L);
    if (e === undefined) {
      const i = assignLook(chars, L, loose);
      if (i < 0) e = null;
      else {
        const c = chars[i]!, colors: Partial<Record<TintName, number>> = wornColors(c, base[i]!, L);
        e = { a: { index: i, id: c.id, colors }, worn: standInLook(c, L, c.cut ?? null, colors) };
      }
      memo.set(L, e);
      // The dressed copy answers the same, for code that only sees that one.
      if (e?.worn) memo.set(e.worn, e);
    }
    return e;
  };
  return { assign: (L) => get(L)?.a ?? null, dress: (L) => get(L)?.worn ?? null };
}
