// Massing helpers: blocks assembled face by face in plan coordinates.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { F, Kit, W, edges, ring } from './kit';
import { BAND, BRICK, LOUVRE, POD, TRIM, WALL, bowBalcony, crown, fl, hedge, lantern, oct, podiumFace, run, skirt, turretRoof } from './parts';
import type { BayKind } from './parts';
import { interior } from './rooms';
import type { RoomKind } from './rooms';

export type Pt = [number, number];
/** Frame on the edge a-b of a polygon, facing away from its centre. */
export function face(a: Pt, b: Pt, c: Pt): HeroFrame {
  const f = F(a[0], a[1], b[0], b[1]), C = W(c[0], c[1]);
  return (C[0] - f.o[0]) * f.n[0] + (C[1] - f.o[1]) * f.n[1] > 0 ? F(b[0], b[1], a[0], a[1]) : f;
}
export const mid = (p: Pt[]): Pt => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
export const faces = (p: Pt[]): HeroFrame[] => { const c = mid(p); return p.map((a, i) => face(a, p[(i + 1) % p.length], c)); };
export const box4 = (u0: number, v0: number, u1: number, v1: number): Pt[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
export const chamfer = (u0: number, v0: number, u1: number, v1: number, c: number): Pt[] => [[u0 + c, v0], [u1 - c, v0], [u1, v0 + c], [u1, v1 - c], [u1 - c, v1], [u0 + c, v1], [u0, v1 - c], [u0, v0 + c]];

let zone = 1;
const nextZone = () => zone++;
export const resetZones = () => { zone = 1; };

interface Up { kind?: BayKind | ((i: number, j: number) => BayKind); n?: number; pitch?: number; m?: number; cheap?: boolean; d?: number; s0?: number; s1?: number }
/** Guest floors on a face with plain margins. */
export function upper(k: Kit, f: HeroFrame, i0: number, i1: number, o: Up = {}) {
  const m = o.m ?? 0.5, a = o.s0 ?? 0, b = o.s1 ?? f.len, d = o.d ?? 0, L = b - a - 2 * m;
  const n = o.n ?? Math.max(1, Math.round(L / (o.pitch ?? 4.2)));
  k.use(WALL); if (m > 0) { k.rect(f, a, fl(i0) - (k.near ? 0 : 0.5), a + m, fl(i1), d); k.rect(f, b - m, fl(i0) - (k.near ? 0 : 0.5), b, fl(i1), d); }
  run(k, f, a + m, b - m, i0, i1, n, o.kind ?? 'win', nextZone(), d, o.cheap);
  skirt(k, f, a + m, b - m, i0, i1, d);
}
export function plain(k: Kit, f: HeroFrame, h0: number, h1: number, d = 0, surf: HeroSurface = WALL) { k.use(surf); k.rect(f, 0, h0, f.len, h1, d); }

export interface Low { n?: number; w?: number; h0?: number; h1?: number; room?: HeroRoom; inside?: RoomKind; depth?: number; lit?: number; clear?: (i: number) => boolean; hedge?: boolean; surf?: HeroSurface; lamps?: boolean }
export function lower(k: Kit, f: HeroFrame, o: Low = {}) {
  const n = o.n ?? (f.len < 4 ? 0 : Math.max(1, Math.floor(f.len / 6.5))), seed = nextZone();
  const w = o.w ?? Math.min(5, (f.len / Math.max(1, n)) * 0.68);
  podiumFace(k, f, 0, f.len, n, { w, h0: o.h0, h1: o.h1, room: o.room ?? (o.inside === 'cafe' ? 'restaurant' : 'lobby'), clear: o.inside ? (o.clear ?? true) : false, seed, lit: o.lit, surf: o.surf });
  if (o.lamps) for (let i = 1; i < n; i++) lantern(k, f, (i * f.len) / n, 3.4);
  if (o.inside && n) interior(k, f, 0.3, f.len - 0.3, 0.6, 7.2, -0.4, o.depth ?? 6, o.inside, seed);
  if (k.near) { k.use(TRIM); k.mould(f, 0, f.len, [[0, 7.0], [0.07, 7.05], [0.07, 7.25], [0, 7.3]]); }
  if (o.hedge) hedge(k, f, 0.6, f.len - 0.6);
}

/** Brick band around a ring. */
export function bandRing(k: Kit, r: Vec2[], h = BAND, ht = 1.25) {
  k.use(BRICK);
  if (k.far) { k.mouldRing(r, [[0.15, h], [0.15, h + ht]]); return; }
  k.mouldRing(r, [[0, h], [0.14, h], [0.14, h + ht], [0, h + ht]]);
  if (k.near) { k.use(TRIM); k.mouldRing(r, [[0, h - 0.15], [0.22, h - 0.15], [0.22, h], [0.14, h]]); k.mouldRing(r, [[0.14, h + ht], [0.22, h + ht], [0.22, h + ht + 0.15], [0, h + ht + 0.15]]); }
}

/** Octagonal guest turret at the end of a wing. `rot` is the world angle of a windowed face. */
export function turret(k: Kit, c: Vec2, apo: number, rot: number, hidden: (n: Vec2) => boolean, inside: RoomKind | null, base = apo + 0.7, plant = 1.0) {
  const r = oct(c, apo, rot), E = edges(r), z = nextZone();
  // podium drum
  const R = oct(c, base, rot);
  edges(R).forEach((f, i) => {
    if (hidden(f.n)) { plain(k, f, -0.6, POD); return; }
    const clear = inside && i % 2 === 0;
    podiumFace(k, f, 0, f.len, 1, { w: Math.min(3.4, f.len - 1.5), h0: 1.5, h1: 6.3, room: 'restaurant', clear: !!clear, seed: z * 8 + i, lit: 0.55 });
    if (clear) lantern(k, f, 0.4, 3.6);
    if (clear) interior(k, f, 0.7, f.len - 0.7, 0.8, 6.8, -0.4, 3.2, inside!, z * 8 + i, 0.5);
    if (plant > 0) hedge(k, f, 0.1, f.len - 0.1, 0, plant, 1.25);
  });
  crown(k, R, POD, 0.9);
  E.forEach((f, i) => {
    const bal = i % 2 === 1;
    if (hidden(f.n)) { plain(k, f, POD, fl(4)); return; }
    run(k, f, 0, f.len, 0, 4, 1, (j) => (bal ? (j === 0 ? 'juliet' : 'door') : 'win'), z * 8 + i);
    skirt(k, f, 0, f.len, 0, 4);
    if (bal && k.near) for (let j = 1; j < 4; j++) k.place(bowBalcony(k, 3.6), f, f.len / 2, fl(j) + 0.05);
    if (bal && k.lod === 1) { k.use(TRIM); for (let j = 1; j < 4; j++) k.box(f, f.len / 2 - 1.7, fl(j) - 0.4, 0, f.len / 2 + 1.7, fl(j) + 0.15, 1.4, 61); }
  });
  // louvred attic
  const a0 = fl(4), a1 = a0 + 2.1;
  if (k.near) { k.use(TRIM); k.mouldRing(r, [[0, a0], [0.08, a0 + 0.05], [0.08, a0 + 0.2], [0, a0 + 0.25]]); }
  for (const f of E) {
    const o: [number, number, number, number] = [0.8, a0 + 0.75, f.len - 0.8, a0 + 1.5];
    k.use(WALL);
    if (k.near) { k.wall(f, 0, a0, f.len, a1, 0, [o]); k.reveal(f, ...o, -0.25, 0); k.use(LOUVRE); k.rect(f, ...o, -0.25); }
    else { k.rect(f, 0, a0, f.len, a1); if (!k.far) { k.use(LOUVRE); k.rect(f, ...o, 0.05); } }
  }
  turretRoof(k, c, apo, rot, a1);
}

/** Corner tower of the main block: a chamfered box. kinds per edge of `chamfer`. */
export function tower(k: Kit, p: Pt[], i0: number, kinds: (BayKind | 'x' | 'b')[], cheap = false) {
  const E = faces(p), r = ring(p);
  E.forEach((f, i) => {
    const kd = kinds[i];
    if (kd === 'x') return;
    if (kd === 'b') { plain(k, f, fl(i0), fl(10) + 0.6); return; }
    upper(k, f, i0, 10, { kind: kd, m: f.len < 6 ? 0.15 : 0.6, cheap, pitch: 4.4 });
    plain(k, f, fl(10), fl(10) + 0.6);
  });
  bandRing(k, r);
  return r;
}
