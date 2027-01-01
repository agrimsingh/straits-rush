/** Decoder and casting for the seated bodies baked by tools/characters/it/dinefit/bake.py. Node-safe. */
import { CLIP, STYLES, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { ServedTable } from '../../../world/crowds/shared/served';

export type V3 = [number, number, number];
export type Act = 'bite' | 'scoop' | 'sip' | 'chat' | 'phone' | 'chin' | 'reach' | 'rest' | 'fold' | 'bowl';
export const ACTS: Act[] = ['bite', 'scoop', 'sip', 'chat', 'phone', 'chin', 'reach', 'rest', 'fold', 'bowl'];
export const eats = (a: Act) => a === 'bite' || a === 'scoop' || a === 'reach' || a === 'bowl';

interface Packed { v: [number, number]; lods: [number, number][] }
/** `arms` and `len` (upper arm, forearm, wrist to utensil tip) are set when the shader moves the arms. */
export interface Body extends Packed { id: string; sex: 'm' | 'f'; senior: boolean; act: Act; h: number; neck: V3; hip: V3; el: [V3, V3]; reach: number; mouth?: V3; shirt?: V3; arms?: [V3, V3]; len?: V3; rare?: number; near?: number }
export type Menu = 'hawker' | 'satay' | 'dine' | 'share' | 'side' | 'feast' | 'drink' | 'extra' | 'street' | 'cafe';
/** Something on a table. `h` is the height of the food. */
export interface Prop extends Packed { kind: Menu; h: number }
/** Seats of one outdoor terrace, STRIDE numbers each: x, y, z, heading, seat height, gap to the table, table height, table id, reach to the plate, table x, z and room in its middle. */
export interface Terrace { id: string; x: number; z: number; r: number; seats: number[] }
export const STRIDE = 12;
export interface Manifest { v: 3; size: [number, number]; seat: number; bodies: Body[]; props?: Prop[]; terraces?: Terrace[]; halls?: Hall[] }
/** Meals of one hawker hall, 8 numbers each: seat x, z, meal x, z, height, table x, z, table id. */
export interface Hall { id: string; menu: Menu; x: number; z: number; r: number; places: number[] }
/** `fit` scales the meal to a small table. */
export interface Place { x: number; z: number; top: number; cx: number; cz: number; id: number; menu: Menu; room: number; fit?: number }

/** Floats per vertex: x y z u | nx ny nz ao | head, lead forearm, other forearm, trunk | v bone cloth material (1 skin, -1 hair, 0 cloth). */
export const VF = 16;
export interface Decoded { verts: Float32Array; index: Uint32Array }

function unplane(b: Uint8Array, at: number, n: number, cols: number, put: (i: number, c: number, v: number) => void) {
  const len = n * cols;
  for (let c = 0; c < cols; c++) {
    let v = 0;
    for (let i = 0, q = at + c * n; i < n; i++, q++) { v += ((b[q]! | (b[q + len]! << 8)) << 16) >> 16; put(i, c, v); }
  }
  return at + len * 2;
}

export function decode(M: Manifest, b: Uint8Array): Decoded {
  const all: Packed[] = [...M.bodies, ...(M.props ?? [])];
  let nv = 0, ni = 0;
  for (const B of all) { nv += B.v[1]; for (const l of B.lods) ni += l[1]; }
  if (b.length !== nv * 22 + ni * 2) throw new Error('dinefit bodies do not match their manifest');
  const verts = new Float32Array(nv * VF), index = new Uint32Array(ni), s8 = new Int8Array(b.buffer, b.byteOffset, b.length);
  let at = 0;
  for (const B of all) {
    const [o, n] = B.v;
    at = unplane(b, at, n, 3, (i, c, v) => { verts[(o + i) * VF + c] = v / 1000; });
    at = unplane(b, at, n, 2, (i, c, v) => { verts[(o + i) * VF + (c ? 12 : 3)] = v / 8 / M.size[c]!; });
    for (let c = 0; c < 8; c++, at += n) for (let i = 0; i < n; i++) verts[(o + i) * VF + 4 + c] = s8[at + i]! / 127;
    for (let i = 0; i < n; i++) { verts[(o + i) * VF + 13] = s8[at + i]!; verts[(o + i) * VF + 14] = s8[at + n + i]! / 127; verts[(o + i) * VF + 15] = s8[at + 2 * n + i]! / 127; }
    at += 4 * n;
    const first = B.lods[0]![0], count = B.lods.reduce((s, l) => s + l[1], 0);
    at = unplane(b, at, count, 1, (i, _, v) => { index[first + i] = o + v; });
  }
  return { verts, index };
}

export async function inflate(buf: ArrayBuffer) {
  return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}

export function rnd(n: number, k: number) {
  let h = Math.imul((n ^ Math.imul(k, 0x9e3779b1)) | 0, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Hawker halls, where everyone seated is at a table: x, z, radius, table height. */
const HALLS: [number, number, number, number][] = [[-930, 285, 55, 0.76], [-288.5, 266, 45, 0.78], [-1085, 160, 50, 0.75]];
const hall = (x: number, z: number) => HALLS.find(([hx, hz, r]) => (x - hx) ** 2 + (z - hz) ** 2 < r * r);
/** Height of the table in front of a diner. */
export const tableAt = (x: number, z: number, seat: number) => hall(x, z)?.[3] ?? Math.max(0.75, seat + 0.28);
const FAN = STYLES.indexOf('spectator'), WORSHIP = STYLES.indexOf('worship'), HAWKER = STYLES.indexOf('hawker');

export const seatedClip = (c: number) => c === CLIP.eat || c === CLIP.drink || c === CLIP.sit || c === CLIP.sitphone;

/** Whether someone sits on an ordinary seat and is neither a spectator nor at worship. */
export const seatedAt = (b: CrowdBuffer, i: number) => seatedClip(b.clip[i]!) && b.style[i] !== FAN && b.style[i] !== WORSHIP && b.seat[i]! >= 0.3 && b.seat[i]! <= 0.8;

/** Whether a seated person is dining. `nearEater` says someone beside them is eating. */
export function dining(b: CrowdBuffer, i: number, nearEater: (x: number, z: number) => boolean) {
  if (!seatedAt(b, i)) return false;
  const c = b.clip[i]!, st = b.style[i]!;
  if (c === CLIP.eat || c === CLIP.drink) return true;
  const x = b.x[i]!, z = b.z[i]!;
  if (st === HAWKER) return true;
  if (hall(x, z)) return true;
  return nearEater(x, z);
}

/** How well each act suits a crowd clip. */
const SUITS: Record<number, Partial<Record<Act, number>>> = {
  [CLIP.eat]: { bite: 1, scoop: 1.3, bowl: 1.3, reach: 1, chat: 0.25, fold: 0.2, sip: 0.2, chin: 0.15, rest: 0.1, phone: 0.1 },
  [CLIP.drink]: { sip: 2, chat: 1, fold: 0.6, chin: 0.5, rest: 0.3, scoop: 0.3 },
  [CLIP.sitphone]: { phone: 4, scoop: 0.3, chat: 0.3 },
  [CLIP.sit]: { chat: 2.5, fold: 1.5, chin: 1, rest: 1, phone: 0.5, sip: 0.6, scoop: 0.3 },
};

/** Pick a body for one diner, keeping repeats apart. `apart[k]` is the distance to the nearest wearer of body k. */
export function choose(bodies: Body[], uid: number, clip: number, senior: boolean, apart: ArrayLike<number>) {
  const suit = SUITS[clip] ?? SUITS[CLIP.eat]!;
  let best = 0, top = -Infinity;
  for (let k = 0; k < bodies.length; k++) {
    const B = bodies[k]!, w = (suit[B.act] ?? 0.05) * (B.rare ?? 1) * (B.senior === senior ? 1 : senior ? 0.2 : 0.3);
    const s = Math.log(w) - Math.log(-Math.log(Math.max(1e-6, rnd(uid, 100 + k)))) - Math.max(0, 12 - apart[k]!) * 0.9;
    if (s > top) { top = s; best = k; }
  }
  return best;
}

/** Everyday shirt colours, sRGB. */
const SHIRTS: V3[] = [[0.76, 0.75, 0.72], [0.2, 0.2, 0.22], [0.24, 0.29, 0.4], [0.56, 0.63, 0.7], [0.48, 0.24, 0.24], [0.42, 0.44, 0.38], [0.68, 0.62, 0.52], [0.46, 0.47, 0.49], [0.66, 0.5, 0.48], [0.34, 0.42, 0.46]];
const lin = (c: number) => c ** 2.2;
/** Multiplier that turns a shirt of colour `from` toward another everyday colour of similar lightness. */
export function retint(from: V3, uid: number): V3 {
  const l = (c: V3) => (c[0] + c[1] + c[2]) / 3, near = SHIRTS.filter((c) => Math.abs(l(c) - l(from)) < 0.3 && Math.abs(l(c) - l(from)) + Math.abs(c[0] - c[2] - from[0] + from[2]) > 0.08);
  if (!near.length) return [1, 1, 1];
  const to = near[Math.floor(rnd(uid, 31) * near.length)]!;
  return [0, 1, 2].map((i) => Math.min(2.5, Math.max(0.3, lin(to[i]!) / Math.max(0.02, lin(from[i]!))))) as V3;
}

/** Share of terrace seats taken by hour. */
export function occupancy(h: number) {
  const K = [[0, 0.25], [2, 0.03], [7, 0.05], [9, 0.25], [11, 0.35], [12.5, 0.75], [14, 0.5], [16, 0.4], [18, 0.7], [19.5, 0.9], [22, 0.75], [24, 0.25]];
  for (let i = 1; i < K.length; i++) if (h <= K[i]![0]!) { const [a, va] = K[i - 1]!, [c, vc] = K[i]!; return va! + ((vc! - va!) * (h - a!)) / (c! - a!); }
  return 0.25;
}

/** Finds the meal laid for a diner by where they sit. */
export class Places {
  private cells = new Map<number, { x: number; z: number; p: Place }[]>();
  constructor(private halls: Hall[]) {
    halls.forEach((h, n) => {
      const a = h.places;
      for (let i = 0; i + 7 < a.length; i += 8) {
        const x = a[i]!, z = a[i + 1]!, k = Places.key(x, z);
        const p: Place = { x: a[i + 2]!, z: a[i + 3]!, top: a[i + 4]!, cx: a[i + 5]!, cz: a[i + 6]!, id: n * 10000 + a[i + 7]!, menu: h.menu, room: Math.hypot(a[i + 2]! - a[i + 5]!, a[i + 3]! - a[i + 6]!) };
        const c = this.cells.get(k);
        if (c) c.push({ x, z, p }); else this.cells.set(k, [{ x, z, p }]);
      }
    });
  }
  private static key(x: number, z: number) { return (Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096; }
  find(x: number, z: number): Place | null {
    if (!this.halls.some((h) => Math.abs(h.x - x) < h.r && Math.abs(h.z - z) < h.r)) return null;
    let best: Place | null = null, bd = 0.3;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of this.cells.get(Places.key(x + i, z + j)) ?? []) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bd) { bd = d; best = c.p; }
    }
    return best;
  }
}

/** The meal for a diner seated at (x, y, z) beside one of the tables that builders offered. */
export function placeAt(tables: Iterable<ServedTable>, x: number, y: number, z: number, seat: number): Place | null {
  let best: ServedTable | null = null, bd = 1.05;
  for (const t of tables) {
    if (Math.abs(t.x - x) > bd || Math.abs(t.z - z) > bd) continue;
    const top = t.y - y, d = Math.hypot(t.x - x, t.z - z);
    if (d < bd && d > 0.3 && top > seat + 0.15 && top < seat + 0.5) { bd = d; best = t; }
  }
  if (!best) return null;
  const fit = Math.min(1.05, best.r / 0.36), off = Math.min(best.r - 0.2 * fit, 0.16 * fit + 0.04);
  return { x: best.x + ((x - best.x) / bd) * off, z: best.z + ((z - best.z) / bd) * off, top: best.y - y + 0.003, cx: best.x, cz: best.z, id: 50000 + best.id, menu: best.menu, room: 0, fit };
}
