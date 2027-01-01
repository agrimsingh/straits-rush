/** Chooses a fitted body for each pedestrian and dresses the distant stand-in to match. Node-safe. */
import { HAIR, hash32, type Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import type { Kind, Person } from './format';

const bit = (p: number) => 1 << p;
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const srgb = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const rgb = (c: number): [number, number, number] => [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)];
const hex = (c: readonly number[]) => (srgb(c[0]!) << 16) | (srgb(c[1]!) << 8) | srgb(c[2]!);
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

export interface Casting {
  /** Index into the manifest's people. */
  i: number;
  /** Linear colour the top is dyed toward, and how strongly. */
  dye: [number, number, number, number];
  /** Overall brightness variation. */
  gain: number;
  worn: Look;
}
/** Race spectators keep to the layers made for them. */
export const eligible = (L: Look) => L.outfit !== 'child' && !L.fan;

export function kindOf(L: Look): Kind {
  if (L.outfit === 'staff' || (L.outfit === 'worker' && L.phase < 0.6)) return 'staff';
  if (L.gait === 2 || L.outfit === 'senior') return 'senior';
  if (L.outfit === 'kit') return 'kit';
  if (L.outfit === 'office' || L.outfit === 'modestOffice' || (L.outfit === 'smart' && L.phase < 0.4)) return 'office';
  return 'casual';
}

/** People whose own behaviour is left as it is. */
export const busy = (L: Look) => L.calm || L.outfit === 'staff' || L.outfit === 'worship' || L.outfit === 'kit';

/** Bodies whose build or fit holds up less well close to the camera. */
const DISTANT = new Set(['prom03', 'prom04', 'prom05', 'prom07', 'ped18', 'ped22', 'ped30', 'ped31', 'ped43', 'ped20']);
/** How much a body is held back from the foreground. */
export const shy = (p: Person) => (DISTANT.has(p.id) ? 3 : p.shoulder > 0 ? 0.8 : 0) + (lum(rgb(p.shoe)) > 0.5 ? 0.5 : 0);

/** Candidates for a look, best first, with a stable shuffle inside each tier of fit. */
export function candidates(people: readonly Person[], L: Look, crowd?: (i: number) => number, seated = false): number[] {
  if (!eligible(L)) return [];
  const kind = kindOf(L), scarf = (L.mask & bit(P.scarf)) !== 0, skirt = !seated && (L.outfit === 'dress' || L.outfit === 'skirt');
  const modest = L.calm || L.outfit === 'worship' || L.outfit === 'kurung' || L.outfit === 'kurta';
  const pack = (L.mask & bit(P.pack)) !== 0;
  const seed = hash32(Math.floor(L.phase * 16777216) ^ L.top ^ (L.idle << 24));
  const out: [number, number][] = [];
  people.forEach((p, i) => {
    if ((p.sex === 'f') !== L.female) return;
    const ex = p.extras;
    if (ex.includes('scarf') !== scarf) return;
    let s = 0;
    if (seated && (p.hem > 0 || p.extras.includes('pack'))) s += p.hem > 0 ? 4 : 1;
    if (modest && (p.legs < 0.85 || p.sleeve < 0.3)) s += 2;
    if (p.kind !== kind) {
      if (p.kind === 'staff') return;
      if (kind === 'staff') { if (p.kind === 'senior' || p.kind === 'kit' || p.hem > 0) return; s += 2 + (p.legs < 0.85 ? 2 : 0); }
      else if (p.kind === 'senior' || kind === 'senior') { if (!scarf) return; s += 3; }
      else if (p.kind === 'kit') s += 2.5;
      else s += kind === 'kit' ? 2 : 1.2;
    }
    if (p.group !== L.group) s += L.group === 'other' || L.group === 'visit' || p.group === 'visit' ? 0.6 : 0.8;
    if (ex.includes('skirt') !== skirt) s += skirt ? 0.7 : 0.8;
    if (ex.includes('pack') !== pack) s += 0.25;
    s += (hash32(seed + i * 7919) / 4294967296) * 1.6 + (crowd ? crowd(i) : 0);
    out.push([s, i]);
  });
  return out.sort((a, b) => a[0] - b[0]).map((q) => q[1]);
}

/** How colourful a colour is, 0 for grey. */
const chroma = (c: number) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return (Math.max(r, g, b) - Math.min(r, g, b)) / 255; };
/** Tops in black, grey or white. */
export const neutral = (c: number) => chroma(c) < 0.1;

// Everyday cloth colours seen on Singapore streets.
const DYES = {
  m: [0x3f6688, 0x9c3b38, 0x4f7a5e, 0xc08a3a, 0x6f93b8, 0x3f7f80, 0x7a3a44, 0x5a6fa8, 0xc06a48, 0x7d8a48],
  f: [0xc9606e, 0xd0a040, 0x4f8a8c, 0x8a5a90, 0x5c8f6a, 0xd07a58, 0x4a6aa8, 0xa83c48, 0x7aa0c8, 0xb07a90],
  office: [0x8fa8c8, 0xc8a0a8, 0x9fb8a8, 0xa8a8d0, 0x6f88a8],
};

/** Dye for a plain top: the pedestrian's own colour, or another everyday one, kept within reach of the photographed cloth. */
function dyeFor(p: Person, L: Look, force: boolean): [number, number, number, number] {
  const none: [number, number, number, number] = [0, 0, 0, 0];
  if (p.plain < 0.9) return none;
  const r = (L.phase * 7.31 + L.idle * 0.173) % 1;
  if (L.outfit === 'staff') {
    // Uniforms keep their own colour.
    const lb = Math.max(lum(p.topLin), 0.01), want = rgb(L.top), lw = Math.max(lum(want), 0.01), k = Math.min(lb * 3, Math.max(lb * 0.25, lw)) / lw;
    return [want[0] * k, want[1] * k, want[2] * k, 0.92];
  }
  if (p.kind === 'staff' && !force) return none;
  const grey = neutral(p.top), office = p.kind === 'office';
  const share = grey ? (office ? 0.35 : p.kind === 'senior' ? 0.4 : 0.5) : 0.2;
  if (!force && r > share) return none;
  const base = p.topLin, lb = Math.max(lum(base), 0.01);
  const pal = office ? DYES.office : DYES[p.sex];
  const own = chroma(L.top) > 0.15 && !office;
  const want = rgb(own ? L.top : pal[Math.floor(((L.phase * 91.7 + L.idle * 0.37) % 1) * pal.length)]!), lw = Math.max(lum(want), 0.01);
  // Brightening dark cloth shows its noise; darkening pale cloth is safer.
  const target = Math.min(lb * (lb < 0.08 ? 3 : 1.6), Math.max(lb * 0.3, lw));
  const k = target / lw, mute = (c: number) => (lw + (c - lw) * 0.65) * k;
  return [mute(want[0]), mute(want[1]), mute(want[2]), 0.92];
}

export function standIn(p: Person, L: Look, dye: readonly number[]): Look {
  const o: Look = { ...L };
  const ex = p.extras;
  let top = p.top;
  if (dye[3]! > 0) { const b = rgb(p.top), w = dye[3]!; top = hex(b.map((c, i) => c + (dye[i]! - c) * w)); }
  o.top = top; o.bottom = p.hem > 0 && Math.abs(lum(rgb(p.top)) - lum(rgb(p.bottom))) < 0.08 ? top : p.bottom;
  o.skin = p.skin; o.shoe = p.shoe; o.accent = top;
  o.pattern = 0; o.layers = p.kind === 'office' && p.sex === 'm' ? 1 : 0;
  o.mask &= ~(bit(P.crown) | bit(P.visor) | bit(P.brim) | bit(P.pack) | bit(P.tote) | bit(P.skirt) | bit(P.hair2) | bit(P.collar) | bit(P.glasses));
  if (o.layers) o.mask |= bit(P.collar);
  if (ex.includes('pack')) { o.mask |= bit(P.pack); o.bag = p.bag; }
  if (o.face >= 1.5) o.face -= 1.5;
  o.hairVol = 0.9; o.hair2 = 0; o.hairLen = 0; o.skirtLen = 0; o.girth = 0; o.belly = 0.1; o.hem = 0.862;
  o.sleeve = p.sleeve > 0.85 ? 1 : p.sleeve > 0.6 ? 0.7 : p.sleeve < 0.15 ? 0.1 : 0.315;
  o.legs = p.legs > 0.85 ? 1 : p.legs > 0.6 ? 0.7 : p.legs > 0.36 ? 0.45 : 0.3;
  if (p.hem > 0) { o.mask |= bit(P.skirt); o.skirtLen = Math.max(0.4, p.legs); o.flare = 0.08; o.skirtTrim = 1; o.legs = 0.3; }
  if (ex.includes('scarf')) o.scarf = p.hair;
  else {
    o.hair = p.hair; o.mask |= bit(P.hair);
    if (ex.includes('long')) { o.hairStyle = HAIR.long; o.hairLen = 0.9; }
    else if (p.sex === 'f') { o.hairStyle = HAIR.bob; o.hairLen = 0.42; }
    else if (o.hairStyle === HAIR.thin || o.hairStyle > HAIR.shag) o.hairStyle = HAIR.part;
  }
  return o;
}

/** Whether this pedestrian may take a dye to break up a group in grey. */
export const willing = (L: Look) => (L.phase * 5.17 + L.idle * 0.29) % 1 < 0.6;

export const castable = (p: Person) => p.plain >= 0.9;

export function cast(people: readonly Person[], i: number, L: Look, force = false): Casting {
  const p = people[i]!, dye = dyeFor(p, L, force);
  return { i, dye, gain: 0.94 + 0.12 * ((L.phase * 13.7) % 1), worn: standIn(p, L, dye) };
}
