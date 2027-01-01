/** Chooses a baked character for a crowd Look and derives recolouring. Node-safe. */
import { hash32, type Look } from '../../world/crowds/people/looks';
import { P } from '../../world/crowds/people/parts';
import { TINT, type CharacterDef, type CharacterPart, type TintName } from '../shared/format';

export type RGB = [number, number, number];
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const rgbOf = (c: number): RGB => [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)];
export function parseHex(h: string | undefined): number | null {
  if (typeof h !== 'string') return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  return m ? parseInt(m[1]!, 16) : null;
}
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Outfits close enough to stand in for each other when no exact one exists. */
const NEAR: Record<string, string[]> = {
  tee: ['smart', 'fan', 'night'], smart: ['tee', 'office', 'cardi'], office: ['smart', 'cardi'], cardi: ['smart', 'office'],
  dress: ['skirt'], skirt: ['dress'], modest: ['modestOffice', 'kurung'], modestOffice: ['modest'], kurung: ['modest'],
  fan: ['tee'], night: ['tee', 'smart'], senior: ['tee', 'smart'], worker: [], kit: [], staff: [],
};
const EVERYDAY = new Set(['tee', 'smart', 'office', 'cardi', 'fan', 'night', 'senior']);

const tagged = (c: CharacterDef, ...t: string[]) => !!c.tags?.some((x) => t.includes(x));
export function wearsScarf(c: CharacterDef) {
  if (tagged(c, 'scarf', 'tudung', 'hijab', 'headscarf')) return true;
  if (tagged(c, 'noscarf')) return false;
  return c.sex === 'f' && (c.outfits ?? []).some((o) => o === 'modest' || o === 'modestOffice' || (o === 'kurung' && c.group === 'my'));
}
export const lookAge = (L: Look): CharacterDef['age'] => (L.outfit === 'child' ? 'child' : L.gait === 2 ? 'senior' : 'adult');
export const inCrowd = (c: CharacterDef) => !tagged(c, 'avatar', 'head-only');

function outfitScore(c: CharacterDef, L: Look): number {
  const o = c.outfits ?? [];
  if (o.includes(L.outfit)) return 3;
  if (NEAR[L.outfit]?.some((x) => o.includes(x))) return 1.5;
  if (o.includes('*') && (EVERYDAY.has(L.outfit) || L.outfit === 'child')) return 1;
  return -1;
}
function colorDist(a: number, b: number) {
  const d = (s: number) => (((a >> s) & 255) - ((b >> s) & 255)) / 255;
  return Math.sqrt(d(16) ** 2 + d(8) ** 2 + d(0) ** 2);
}

/** Index of the best character for this Look, or -1. `loose` accepts any character of the same sex. */
export function matchLook(chars: readonly CharacterDef[], L: Look, loose = false, skip?: (i: number) => boolean, wide = false): number {
  const age = lookAge(L), scarf = (L.mask & (1 << P.scarf)) !== 0;
  const jitter = hash32(Math.floor(L.shape * 1e6) ^ Math.floor(L.phase * 7919));
  let best = -1, top = -Infinity;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    if (!inCrowd(c) || (c.sex === 'f') !== L.female || skip?.(i)) continue;
    let s: number;
    if (loose) s = (c.age === age ? 2 : 0) + (c.group === L.group ? 1 : 0) + Math.max(0, outfitScore(c, L));
    else {
      if (c.age !== age || wearsScarf(c) !== scarf) continue;
      s = outfitScore(c, L);
      if (s < 0 && wide && EVERYDAY.has(L.outfit) && (c.outfits ?? []).some((o) => EVERYDAY.has(o))) s = 0.5;
      if (s < 0) continue;
      if (c.group !== L.group && c.group !== '*') {
        // Skin that can be recoloured, or a close baked tone, lets a character cross groups.
        const sk = parseHex(c.colors?.skin);
        if (c.recolor) s -= 1.5;
        else if (sk !== null && colorDist(sk, L.skin) < 0.12) s -= 1.5;
        // A figure that is dressed to match can take a character of another group.
        else if (wide && sk !== null && !scarf) s -= L.group === 'visit' ? 3.5 : 2.5;
        else continue;
      }
    }
    s -= Math.abs((c.build ?? 0) - L.girth) * 0.6;
    if (!c.recolor) for (const k of ['top', 'bottom'] as const) { const h = parseHex(c.colors?.[k]); if (h !== null) s -= colorDist(h, L[k]) * (wide ? 2 : 0.8); }
    s += ((hash32(jitter + i * 131) & 1023) / 1023) * 0.8;
    if (s > top) { top = s; best = i; }
  }
  return best;
}

export type Tints = Partial<Record<TintName, number | string>>;

export function baseTints(parts: readonly CharacterPart[]): Partial<Record<TintName, number>> {
  const out: Partial<Record<TintName, number>> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.tintBase ?? {})) { const h = parseHex(v); if (h !== null) out[k as TintName] ??= h; }
  return out;
}

/** Tints a character wears by default. Avatar variants carry theirs in `colors`. */
export const ownTints = (c: CharacterDef): Tints => c.tints ?? (c.tags?.includes('avatar') ? c.colors : undefined) ?? {};

/** Multipliers target / base. `limit` bounds how far each slot may move. */
export function tintInto(out: Float32Array, base: Partial<Record<TintName, number>>, want: Tints, limit = false) {
  out.fill(1);
  for (const k of Object.keys(base) as TintName[]) {
    const w = want[k], t = typeof w === 'number' ? w : parseHex(w);
    if (t === null || t === undefined || t === base[k]) continue;
    const B = rgbOf(base[k]!), T = rgbOf(t), o = TINT[k] * 3;
    const body = k === 'skin' || k === 'hair';
    const lo = limit ? (k === 'skin' ? 0.6 : body ? 0.5 : 0.08) : 0.02, hi = limit ? (k === 'skin' ? 1.5 : body ? 2.5 : 8) : 16;
    if (!body) { const l = lum(T); if (l > 0.7) for (let i = 0; i < 3; i++) T[i] *= 0.7 / l; }
    for (let i = 0; i < 3; i++) out[o + i] = Math.min(hi, Math.max(lo, T[i]! / Math.max(B[i]!, 0.01)));
  }
}

export function lookTints(c: CharacterDef, L: Look): Tints {
  const scarf = wearsScarf(c);
  // Uniforms and hi-vis keep their authored colours.
  const o = c.outfits?.[0];
  if (o === 'worker' || o === 'staff') return { skin: L.skin, hair: L.hair };
  const t: Tints = { skin: L.skin, hair: L.hair, top: L.top, bottom: L.bottom, accent: scarf ? L.scarf : L.accent, shoe: L.shoe, bag: L.bag };
  if (c.recolorOnly) for (const k of Object.keys(t) as TintName[]) if (!c.recolorOnly.includes(k)) delete t[k];
  return t;
}

const hex = (c: RGB) => {
  let o = 0;
  for (let i = 0; i < 3; i++) { const v = Math.max(0, Math.min(1, c[i]!)); o = (o << 8) | Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
  return o;
};

/** Share of people eligible for a character that can't be recoloured. */
const RARE = 0.12;
const BORROW = 0.3;
/** Share of casually dressed people who may take a formally dressed character. */
const DRESS_UP = 0.2;

/**
 * The character a person maps to in a streamed set. Depends only on the Look and the list.
 * Same-group characters win whenever one fits; another group is used only when none does.
 */
export function assignLook(chars: readonly CharacterDef[], L: Look, loose = false): number {
  if (L.fan) return -1;
  if (loose) return matchLook(chars, L, true);
  const age = lookAge(L), scarf = (L.mask & (1 << P.scarf)) !== 0;
  const seed = hash32(Math.floor(L.shape * 1e6) ^ Math.floor(L.phase * 7919));
  let best = -1, top = -Infinity;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    if (!inCrowd(c) || (c.sex === 'f') !== L.female || c.age !== age || wearsScarf(c) !== scarf) continue;
    // A character that can't be recoloured is given to few people, so its clothes stay rare.
    if (!c.recolor && (hash32(seed ^ 0x5bd1e995) & 1023) / 1023 > (age === 'adult' ? RARE : RARE * 3)) continue;
    let s = outfitScore(c, L);
    const o = c.outfits ?? [];
    if (s < 0 && EVERYDAY.has(L.outfit) && o.some((x) => EVERYDAY.has(x))) s = 0.5;
    if (s < 0) continue;
    // Keep crowds in character: few people in tees turn up in an office shirt.
    if (o[0] === 'office' && (L.outfit === 'tee' || L.outfit === 'fan') && (hash32(seed ^ 0x1b873593) & 1023) / 1023 > DRESS_UP) continue;
    // Calm worshippers stay covered.
    if (L.calm && c.cut && (c.cut.legs < 0.8 || c.cut.sleeve < 0.25)) continue;
    if (!c.recolor) s += 3;
    if (c.group === L.group) s += 20;
    else if (c.group === '*') s += 10;
    else {
      const sk = parseHex(c.colors?.skin), near = sk !== null && colorDist(sk, L.skin) < 0.12;
      if (scarf || !((c.recolor && (!c.recolorOnly || c.recolorOnly.includes('skin'))) || near)) continue;
      // Keep the crowd's mix: only some people without a same-group character borrow one.
      if ((hash32(seed ^ 0x27d4eb2f) & 1023) / 1023 > BORROW) continue;
      if (near) s += 1;
    }
    if (o[0] === L.outfit) s += 0.5;
    s -= Math.abs((c.build ?? 0) - L.girth) * 0.8;
    if (c.cut) s -= Math.abs(c.cut.sleeve - L.sleeve) + Math.abs(c.cut.legs - (L.skirtLen > 0 ? L.skirtLen : L.legs));
    if (!c.recolor) for (const k of ['top', 'bottom'] as const) { const h = parseHex(c.colors?.[k]); if (h !== null) s -= colorDist(h, L[k]); }
    s += ((hash32(seed + i * 131) & 1023) / 1023) * 1.5;
    if (s > top) { top = s; best = i; }
  }
  return best;
}

/** Colours a person actually shows on character `c`, after the recolouring limits. */
export function wornColors(c: CharacterDef, base: Partial<Record<TintName, number>>, L: Look): Partial<Record<TintName, number>> {
  const out: Partial<Record<TintName, number>> = {};
  for (const k of Object.keys(c.colors ?? {}) as TintName[]) { const h = parseHex(c.colors![k]); if (h !== null) out[k] = h; }
  const want: Tints = { ...ownTints(c), ...(c.recolor ? lookTints(c, L) : null) }, m = new Float32Array(24);
  tintInto(m, base, want, !!c.recolor);
  for (const k of Object.keys(base) as TintName[]) {
    const B = rgbOf(base[k]!), o = TINT[k] * 3;
    out[k] = hex([B[0] * m[o]!, B[1] * m[o + 1]!, B[2] * m[o + 2]!]);
  }
  return out;
}
