/** Chooses who visits each venue. Node-safe. */
import type { Look } from '../../../world/crowds/people/looks';
import { P } from '../../../world/crowds/people/parts';
import { chooseHall, dims, suits, type Job } from '../indoor2/cast';
import type { Hall } from '../indoor2/ids';
import { standIn, type Casting } from '../pedfit/cast';
import type { Person } from '../pedfit/format';
import { rnd } from '../pedfit/scenes';
import type { Venue } from './ids';

export interface Want {
  venue: Venue; key: number; female: boolean; senior: boolean; group: string; scarf: boolean;
  staff?: boolean; seated?: boolean;
  /** In the practice clothes of regular worshippers. */
  devotee?: boolean;
  /** In a hawker hall, and what for. */
  hall?: Hall; job?: Job; office?: boolean;
  /** After dark. */
  late?: boolean;
  /** Close to the camera. */
  close?: boolean;
}

export const isDevotee = (p: Person) => p.extras.includes('devotee');

/** Bodies with a broad grin, which looks posed close to the camera. */
const GRINS = new Set(['busy11', 'prom18', 'prom12', 'in-dome04']);
export const grins = (p: Person) => GRINS.has(p.id);

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const apart = (a: number, b: number) => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!); };
/** Whether two people wear much the same colours. */
export function alike(a: Person, b: Person) {
  const d = apart(a.top, b.top);
  return d < 45 || (a.sex === b.sex && d < 70 && apart(a.bottom, b.bottom) < 90);
}

/** The best body for someone, or -1. `used` penalises bodies already seen nearby. */
export function choose(people: readonly Person[], w: Want, used: (i: number) => number = () => 0): number {
  if (w.hall) return chooseHall(people, w, used);
  let best = -1, top = Infinity;
  for (let i = 0; i < people.length; i++) {
    const p = people[i]!, ex = p.extras, staff = p.kind === 'staff';
    if (staff !== !!w.staff) continue;
    if (!ex.includes(w.venue)) continue;
    const dev = isDevotee(p);
    if (dev && !w.devotee) continue;
    let s = rnd(w.key, 500 + i) * 2.2 + used(i);
    // A temple's small cast mixes more freely, so neighbours differ.
    const mix = w.venue === 'temple' ? 0.4 : 1;
    if ((p.sex === 'f') !== w.female) s += 5 * mix;
    if ((p.kind === 'senior') !== w.senior) s += 1.6 * mix;
    if (ex.includes('scarf') !== w.scarf) s += 3;
    if (p.group !== w.group) s += 0.7;
    if (w.devotee && !dev) s += 4;
    if (w.seated) s += p.hem > 0 ? 8 : ex.includes('pack') ? 1.5 : 0;
    // People made for this venue come first.
    if (!p.id.startsWith('in-')) s += 0.6;
    if (w.late !== undefined) s += suits(p, w);
    if (s < top) { top = s; best = i; }
  }
  return best;
}

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const DYES: Record<Venue, number[]> = {
  mall: [0x8a4a50, 0x4a6a90, 0xb08a58, 0x5a8a70, 0x7a8aa0, 0x6a5a88],
  museum: [0x5a7088, 0x8a6a50, 0x6a7a68, 0x8a5058, 0xa89060],
  temple: [0x8a5a50, 0x6a7a90, 0xa08a68, 0x7a6a80, 0xb0a090],
  dome: [0x4f7a9a, 0xb05a48, 0xc09a48, 0x5a8a78, 0x9a6a90, 0x6a90b8],
};

const HALL_DYES = [0x7a4a48, 0x4a5e78, 0x8a7a5a, 0x5a6e60, 0x6a5a70, 0x55585e];

/** Dresses someone in body `i`. A body already worn nearby takes another colour. */
export function dress(people: readonly Person[], i: number, L: Look, w: Want, again: boolean): Casting {
  const p = people[i]!, u = rnd(w.key, 61);
  let dye: [number, number, number, number] = [0, 0, 0, 0];
  const dim = p.plain >= 0.9 && dims(p, w);
  if (p.plain >= 0.9 && p.kind !== 'staff' && !isDevotee(p) && (again || dim || u < 0.2)) {
    const pal = w.hall || dim ? HALL_DYES : DYES[w.venue], c = pal[Math.floor(rnd(w.key, 62) * pal.length)]!;
    const want = [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)], lw = Math.max(lum(want), 0.01), lb = Math.max(lum(p.topLin), 0.01);
    const k = Math.min(lb * (lb < 0.08 ? 3 : 1.5), Math.max(lb * (dim ? 0.2 : 0.35), lw)) / lw, mute = (q: number) => (lw + (q - lw) * 0.75) * k;
    dye = [mute(want[0]!), mute(want[1]!), mute(want[2]!), 0.9];
  }
  const worn = standIn(p, L, dye);
  worn.carry = false; worn.mask &= ~(1 << P.bag);
  return { i, dye, gain: 0.95 + 0.1 * rnd(w.key, 63), worn };
}
