/** Who each spectator is and what they are doing. Node-safe. */
import { ACT, BODY, CLIP, CLIPS, FLAG, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { kidBias } from '../../kit/kids';
import type { FigureInfo } from './hooks';

export const hash = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };
export const rnd = (n: number, k: number) => hash(n + Math.imul(k, 0x9e3779b1)) / 4294967296;

/** Which roster a session loads: an explicit index, else a stable pick from the track name. */
export function rosterFor(count: number, track: string | undefined, asked?: string | null): number {
  if (count <= 1) return 0;
  if (asked != null && asked !== '' && Number.isFinite(+asked)) return Math.abs(Math.floor(+asked)) % count;
  let h = 7;
  for (const ch of track ?? '') h = hash(h + ch.charCodeAt(0));
  return h % count;
}

/** `risen`: someone who has got up from a seat. */
export type Role = 'rail' | 'film' | 'fan' | 'risen';
export const WANT = { calm: 0, hot: 1, film: 2 } as const;

// Clips appended by later motion work; absent ones map to -1.
const named = (n: string) => (CLIP as Record<string, number>)[n] ?? -1;
/** Membership by byte, cheaper than a Set in the per-frame loop. */
const table = (ids: Iterable<number>) => { const t = new Uint8Array(256); for (const i of ids) if (i >= 0) t[i] = 1; return { has: (i: number) => t[i] === 1 }; };
const set = (...n: string[]) => table(n.map(named));
const SEATED = set('sit', 'eat', 'drink', 'sitphone', 'sitCheer', 'sitCheerOverhead', 'sitFlagWave', 'sitStep', 'sitStepCheer');
const HOT = set('cheer', 'clap', 'sitCheer', 'railCheer', 'cheerOverhead', 'sitCheerOverhead', 'flagWave', 'sitFlagWave', 'sitStepCheer');
const FILM = set('photo', 'selfie', 'fanFilm', 'sitphone');
const RAIL = set('railLean', 'railCheer');
/** Postures this cast has no figures for. */
export const UNSUPPORTED = set('kneel', 'pray', 'work', 'hold', 'ride', 'sidestep', 'eat', 'crouch', 'crouchCheer', 'sitGround', 'sitGroundCheer');
const HOT_ACTS = table([ACT.cheer, ACT.cheerBig, ACT.clap, ACT.wave, ACT.fistPump, ACT.flag, ACT.point]);
const CALM_ACTS = table([ACT.watch, ACT.armsFolded, ACT.handsHips, ACT.talk, ACT.drink]);
export const ACTS: readonly number[] = [ACT.watch, ACT.cheer, ACT.cheerBig, ACT.clap, ACT.film, ACT.wave, ACT.fistPump, ACT.leanRail, ACT.leanRailFilm, ACT.armsFolded, ACT.handsHips, ACT.talk, ACT.drink];

const actOf = (b: CrowdBuffer, i: number) => b.act?.[i] ?? 0;
export const supported = (b: CrowdBuffer, i: number) => {
  const c = b.clip[i]!, a = actOf(b, i);
  return c < CLIPS.length && !UNSUPPORTED.has(c) && a !== ACT.crouch && a !== ACT.sitGround;
};
export const seatedClip = (c: number) => SEATED.has(c);
export const seated = (b: CrowdBuffer, i: number) => SEATED.has(b.clip[i]!);

export function want(b: CrowdBuffer, i: number): number {
  const a = actOf(b, i), c = b.clip[i]!;
  if (HOT_ACTS.has(a)) return WANT.hot;
  if (a === ACT.film || a === ACT.selfie) return WANT.film;
  if (CALM_ACTS.has(a)) return WANT.calm;
  return HOT.has(c) ? WANT.hot : FILM.has(c) ? WANT.film : WANT.calm;
}

/** The caller placed this person at a rail. */
export const askedRail = (b: CrowdBuffer, i: number) => { const a = actOf(b, i); return a === ACT.leanRail || a === ACT.leanRailFilm || RAIL.has(b.clip[i]!); };

/** `variant` 4 with a standing cheer is how the simulation marks rail leaners. `atRail`: a barrier is within reach. */
export function roleOf(b: CrowdBuffer, i: number, variant: number, atRail: boolean): Role {
  const a = actOf(b, i), c = b.clip[i]!;
  if (askedRail(b, i)) return 'rail';
  if (a === ACT.film || FILM.has(c) || c === CLIP.phone) return 'film';
  if (seated(b, i) || !atRail) return 'fan';
  if (c === CLIP.cheer && variant === 4) return 'rail';
  // Some of the front row rests on the barrier even when nobody asked.
  return rnd(b.uid[i]!, 11) < ((b.flags[i]! & FLAG.frontRow) !== 0 ? 0.35 : 0.25) ? 'rail' : 'fan';
}

export const isRail = (f: FigureInfo) => f.calm.startsWith('lean');
export const isFilm = (f: FigureInfo) => f.calm === 'film' || f.hot === 'film';

/** Target weight of the hot image. `keen` 0..1 is this person's temperament. */
export function target(f: FigureInfo, w: number, keen: number, explicit: boolean): number {
  if (f.hot === 'film') return w === WANT.film || (w === WANT.hot && keen > 0.4) ? 1 : 0;
  if (w !== WANT.hot) return 0;
  // The simulation calls for more cheering than a real crowd gives.
  return explicit || keen > 0.2 ? 1 : 0;
}
export const explicit = (b: CrowdBuffer, i: number) => actOf(b, i) !== 0 || (b.energy?.[i] ?? 0) > 0 || (b.party?.[i] ?? 0) !== 0 || b.clip[i]! > CLIP.watch;

/** Shirt colours in linear light, mostly muted. */
const PALETTE = [[0.05, 0.07, 0.16], [0.3, 0.06, 0.05], [0.55, 0.55, 0.52], [0.04, 0.04, 0.045], [0.22, 0.23, 0.24], [0.2, 0.3, 0.45], [0.45, 0.3, 0.08], [0.1, 0.2, 0.16], [0.4, 0.2, 0.25], [0.16, 0.05, 0.08], [0.42, 0.36, 0.27], [0.08, 0.14, 0.32], [0.5, 0.2, 0.08], [0.2, 0.14, 0.28]];
const lum = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

const R = 10;
const ROLES: Record<Role, number> = { rail: 0, film: 1, fan: 2, risen: 3 };
interface Placed { x: number; z: number; fig: number; col: number; party: number; uid: number }
export interface Choice { fig: number; col: number; gain: [number, number, number] }

/** Hands out figures so that the same person, and the same shirt colour, stay apart. */
export class Casting {
  private cells = new Map<number, Placed[]>();
  private used: Int32Array;
  private near: Float32Array;
  /** Index of the same individual in the other posture, or -1. */
  readonly pair: Int32Array;
  private general: boolean;
  readonly hasPairs: boolean;
  /** Standing height of each figure, used to fill child slots. */
  heights: number[] = [];
  constructor(readonly figs: FigureInfo[]) {
    this.used = new Int32Array(figs.length); this.near = new Float32Array(figs.length);
    this.pair = new Int32Array(figs.length).fill(-1);
    const by = new Map<string, number>();
    figs.forEach((f, i) => {
      if (!f.person) return;
      const j = by.get(f.person);
      if (j === undefined) by.set(f.person, i);
      else if (figs[j]!.kind !== f.kind) { this.pair[i] = j; this.pair[j] = i; }
    });
    this.general = figs.some((f) => f.kind === 'stand' && !f.stands);
    this.hasPairs = figs.some((f, i) => f.kind === 'stand' && this.pair[i]! >= 0);
  }
  /** The same individual, in the same shirt, in the other posture. */
  swap(c: Choice): Choice | null { const j = this.pair[c.fig]!; return j < 0 ? null : { ...c, fig: j }; }
  private key(x: number, z: number) { return (Math.floor(x / R) + 4096) * 8192 + Math.floor(z / R) + 4096; }

  private cols = new Float32Array(PALETTE.length);
  private lists: ({ ids: Int32Array; bias: Float64Array } | undefined)[] = [];
  private shade: (Float64Array | undefined)[] = [];

  /** Candidates for one kind of request and the part of their score that never changes. */
  private list(sit: boolean, role: Role, senior: boolean) {
    const key = ROLES[role] * 4 + (sit ? 2 : 0) + (senior ? 1 : 0);
    let L = this.lists[key];
    if (L) return L;
    const ids: number[] = [], bias: number[] = [];
    this.figs.forEach((f, i) => {
      if ((f.kind === 'sit') !== sit) return;
      if (!sit && (role === 'risen' ? this.hasPairs && this.pair[i]! < 0 : this.general && f.stands)) return;
      let s = 0;
      const rail = isRail(f), film = isFilm(f);
      if (role === 'rail') s += rail ? 5 : 0;
      else if (rail) s -= 100;
      if (role === 'film') s += film ? 4 : 0;
      else if (f.calm === 'film') s -= 2;
      if (f.senior !== senior) s -= f.senior ? 6 : 2.5;
      if (f.n > 3 && !sit) s += 1;
      if (sit && this.pair[i]! >= 0) s += 1;
      ids.push(i); bias.push(s);
    });
    this.lists[key] = L = { ids: Int32Array.from(ids), bias: Float64Array.from(bias) };
    return L;
  }

  choose(uid: number, body: number, sit: boolean, role: Role, x: number, z: number, party: number): Choice {
    const F = this.figs, near = this.near, cols = this.cols;
    near.fill(R); cols.fill(R);
    const home = this.key(x, z), pair = this.pair, used = this.used;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = this.cells.get(home + a * 8192 + b);
      if (!l) continue;
      for (let j = 0; j < l.length; j++) {
        const p = l[j]!;
        if (p.uid === uid) continue;
        const dx = p.x - x, dz = p.z - z, kin = party !== 0 && p.party === party;
        let d = dx * dx + dz * dz;
        if (d >= R * R && !kin) continue;
        d = Math.sqrt(d);
        if (kin) d *= 0.3;
        if (d < near[p.fig]!) near[p.fig] = d;
        const twin = pair[p.fig]!;
        if (twin >= 0 && d < near[twin]!) near[twin] = d;
        if (p.col >= 0 && d < cols[p.col]!) cols[p.col] = d;
      }
    }
    let best = -1, bs = -1e9;
    const { ids, bias } = this.list(sit, role, body === BODY.senior);
    for (let j = 0; j < ids.length; j++) {
      const i = ids[j]!, d = near[i]!;
      let s = d * 1.5 + rnd(uid, 100 + i) * 1.5 - Math.min(1, used[i]! * 0.05) + bias[j]!;
      if (d < 3) s -= 30;
      // A fixed outfit gives a copy away sooner.
      if (d < R && !F[i]!.top) s -= 2.5;
      if (body === BODY.child) s += kidBias(F[i]!, this.heights[i] ?? 1.65);
      if (s > bs) { bs = s; best = i; }
    }
    if (best < 0) best = 0;
    const f = F[best]!;
    let col = -1;
    const gain: [number, number, number] = [0, 0, 0];
    // Copies seen nearby always change shirt; others sometimes do.
    if (f.top && (near[best]! < R * 0.8 || rnd(uid, 7) < 0.3)) {
      const base = Math.max(0.01, lum(f.top));
      const off = (this.shade[best] ??= Float64Array.from(PALETTE, (c) => Math.abs(Math.log(lum(c) / base)) * 2));
      let cs = -1e9;
      for (let k = 0; k < PALETTE.length; k++) {
        const s = Math.min(5, cols[k]!) + rnd(uid, 300 + k) * 3 - off[k]!;
        if (s > cs) { cs = s; col = k; }
      }
      const c = PALETTE[col]!;
      // Keep the change in brightness moderate so shading survives.
      const k = Math.min(1.8, Math.max(0.55, lum(c) / base)) / lum(c);
      for (let j = 0; j < 3; j++) gain[j] = Math.max(0.002, c[j]! * k);
    }
    this.used[best]!++;
    const l = this.cells.get(home), p = { x, z, fig: best, col, party, uid };
    if (l) l.push(p); else this.cells.set(home, [p]);
    return { fig: best, col, gain };
  }

  release(uid: number, fig: number, x: number, z: number) {
    const key = this.key(x, z), l = this.cells.get(key);
    if (!l) return;
    const k = l.findIndex((p) => p.uid === uid && (p.fig === fig || p.fig === this.pair[fig]));
    if (k < 0) return;
    this.used[l[k]!.fig]!--; l.splice(k, 1);
    if (!l.length) this.cells.delete(key);
  }
}
