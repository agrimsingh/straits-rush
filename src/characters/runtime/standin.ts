/** Dresses a crowd figure like the baked character that replaces it, so the hand-over keeps its colours. Node-safe. */
import { HAIR, type Look } from '../../world/crowds/people/looks';
import { P } from '../../world/crowds/people/parts';
import { MAT, type CharacterDef, type CharMesh, type TintName } from '../shared/format';
import { parseHex, wearsScarf } from './match';

/** Garment coverage read from the mesh, in the crowd wardrobe's units. */
export interface Cut { sleeve: number; legs: number; hair: number }

const BINS = 20;
export function measureCut(meshes: CharMesh[]): Cut {
  const arm = new Int16Array(BINS), leg = new Int16Array(BINS);
  const hairY: number[] = [];
  for (const m of meshes) for (let i = 0; i < m.count; i++) {
    const mat = m.info[i * 4]!, y = m.position[i * 3 + 1]!, x = Math.abs(m.position[i * 3]!), j = m.joints[i * 4]!;
    if (mat === MAT.hair) { hairY.push(y); continue; }
    const v = mat === MAT.skin ? -1 : mat === MAT.cloth ? 1 : 0;
    if (!v) continue;
    if ((j === 5 || j === 6 || j === 8 || j === 9 || j === 24 || j === 25) && x > 0.12) {
      const k = Math.floor(((1.385 - y) / 0.535) * BINS); if (k >= 0 && k < BINS) arm[k] += v;
    } else if (j === 11 || j === 12 || j === 15 || j === 16) {
      const k = Math.floor(((0.9 - y) / 0.82) * BINS); if (k >= 0 && k < BINS) leg[k] += v;
    }
  }
  const end = (a: Int16Array) => { let e = 0; for (let k = 0; k < BINS; k++) if (a[k]! > 0) e = (k + 1) / BINS; return e; };
  hairY.sort((a, b) => a - b);
  return { sleeve: end(arm), legs: end(leg), hair: hairY.length ? hairY[Math.floor(hairY.length * 0.03)]! : 1.7 };
}

const bit = (p: number) => 1 << p;

/** A copy of `L` wearing the character's colours and cut. Null when the character states no colours. */
export function standInLook(c: CharacterDef, L: Look, cut: Cut | null, worn?: Partial<Record<TintName, number>>): Look | null {
  const col = c.colors;
  if (!worn && (!col || (parseHex(col.top) === null && parseHex(col.bottom) === null))) return null;
  const o: Look = { ...L };
  const pick = (v: string | undefined, d: number, k: TintName) => worn?.[k] ?? parseHex(v) ?? d;
  o.top = pick(col?.top, L.top, 'top'); o.bottom = pick(col?.bottom, L.bottom, 'bottom'); o.skin = pick(col?.skin, L.skin, 'skin');
  o.hair = pick(col?.hair, L.hair, 'hair'); o.shoe = pick(col?.shoe, L.shoe, 'shoe');
  o.accent = pick(col?.accent, o.top, 'accent');
  o.pattern = c.tags?.includes('stripes') ? 1 : 0;
  o.layers &= ~(4 | 64);
  const has = (t: string) => !!c.tags?.includes(t);
  o.mask &= ~(bit(P.crown) | bit(P.visor) | bit(P.brim) | bit(P.pack) | bit(P.tote));
  if (has('backpack')) { o.mask |= bit(P.pack); o.bag = pick(col?.bag, L.bag, 'bag'); }
  if (has('cap')) { o.mask |= bit(P.crown) | bit(P.visor); o.hat = o.accent; }
  if (o.hairVol < 0) o.hairVol = 0.9;
  if (o.face >= 1.5) o.face -= 1.5;
  if (c.build !== undefined) { o.girth = c.build; o.belly = Math.max(0, c.build) * 0.7; }
  const scarf = wearsScarf(c);
  if (scarf) o.scarf = pick(col?.accent, L.scarf, 'accent');
  if (cut) {
    o.sleeve = cut.sleeve > 0.85 ? 1 : cut.sleeve > 0.55 ? 0.7 : cut.sleeve < 0.15 ? 0.1 : 0.315;
    o.legs = cut.legs > 0.85 ? 1 : cut.legs > 0.58 ? 0.7 : cut.legs > 0.37 ? 0.45 : 0.3;
    const skirted = c.outfits?.[0] === 'skirt' || c.outfits?.[0] === 'dress' || has('skirt');
    if (skirted) {
      o.mask |= bit(P.skirt); o.skirtLen = Math.max(0.4, cut.legs); o.flare = 0.08; o.skirtTrim = c.outfits?.[0] === 'dress' ? 1 : 0;
      o.legs = 0.3;
    } else if (o.skirtLen > 0 && (o.legs === 1 || worn)) {
      // Keep a tunic over trousers; drop skirts the character doesn't wear.
      if (scarf && o.skirtLen < 0.8) o.skirtTrim = 1;
      else { o.skirtLen = 0; o.mask &= ~bit(P.skirt); }
    }
    if (!scarf) {
      o.mask = (o.mask | bit(P.hair)) & ~bit(P.hair2); o.hair2 = 0; o.hairLen = 0;
      if (cut.hair < 1.36) { o.hairStyle = HAIR.long; o.hairLen = Math.min(1, 0.6 + (1.4 - cut.hair) * 3); }
      else if (cut.hair < 1.47) { o.hairStyle = HAIR.bob; o.hairLen = 0.42; }
      else if (o.hairStyle === HAIR.thin || o.hairStyle > HAIR.shag) o.hairStyle = HAIR.part;
    }
  }
  return o;
}
