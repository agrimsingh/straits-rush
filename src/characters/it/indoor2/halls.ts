/** Counters of the hawker halls, read from their layouts, and places for a few more customers. Node-safe. */
import { serving } from '../../../world/interiors/venues/chinatown-complex/crowd';
import * as CC from '../../../world/interiors/venues/chinatown-complex/layout';
import * as CS from '../../../world/interiors/venues/chinatown-complex/site';
import * as MX from '../../../world/interiors/venues/maxwell/layout';
import { trading } from '../../../world/interiors/venues/maxwell/menus';
import { frontOf } from '../../../world/landmarks/lau-pa-sat/fronts';
import { KIOSK, KIOSK_X, ORIGIN, ROT, STALLS, inRect, toPlan } from '../../../world/landmarks/lau-pa-sat/plan';
import { floorOf } from '../dinegroup/bustle';
import { TUNES } from '../dinegroup/groups';
import { rnd } from '../pedfit/scenes';
import type { Hall } from './ids';

/** A stall's counter in world space: its middle, the way it faces out, its width and what it sells. */
export interface Counter { x: number; z: number; fx: number; fz: number; w: number; kind: string; open: (h: number) => boolean }

const rot = (a: number, x: number, z: number): [number, number] => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
const KINDS = ['rice', 'noodle', 'soup', 'chicken', 'spice', 'noodle', 'drink', 'snack'];

function build(h: Hall): Counter[] {
  if (h === 'maxwell') {
    const { x: ox, z: oz, heading } = MX.SITE;
    return MX.stalls.filter((s) => s.open).map((s) => {
      const [a, b] = rot(heading, s.x, s.z), [fx, fz] = rot(heading, s.face, 0);
      return { x: ox + a, z: oz + b, fx, fz, w: s.w, kind: s.kind, open: (t: number) => trading(s, t) };
    });
  }
  if (h === 'complex') return CC.stalls.filter((s) => s.open).map((s) => {
    const [fx, fz] = rot(CS.SITE.heading, s.fx, s.fz);
    return { x: CS.wx(s.x, s.z), z: CS.wz(s.x, s.z), fx, fz, w: s.w, kind: s.kind, open: (t: number) => serving(s, t) };
  });
  const W = (x: number, z: number): [number, number] => { const [a, b] = rot(ROT, x, z); return [ORIGIN[0] + a, ORIGIN[2] + b]; };
  const out: Counter[] = STALLS.map((s) => {
    const f = frontOf(s.id, s.out), [x, z] = W(...inRect(s, 0, s.d / 2 + Math.max(f.pushA, f.pushB))), [fx, fz] = rot(ROT + s.rot, 0, 1);
    return { x, z, fx, fz, w: s.w, kind: KINDS[s.id % KINDS.length]!, open: () => true };
  });
  for (let k = 0; k < 8; k++) {
    const [a, b] = toPlan(k, 0, KIOSK + 0.5), [x, z] = W(a + KIOSK_X, b), [fx, fz] = rot(ROT, ...toPlan(k, 0, 1));
    out.push({ x, z, fx, fz, w: 3.4, kind: 'drink', open: () => true });
  }
  return out;
}
const made = new Map<Hall, Counter[]>();
export const counters = (h: Hall) => { let c = made.get(h); if (!c) made.set(h, (c = build(h))); return c; };

/** The counter nearest a point, how far in front of it (negative behind) and along it the point lies. */
export function counterAt(h: Hall, x: number, z: number, front = true): { c: Counter; out: number; along: number } | null {
  let best: { c: Counter; out: number; along: number } | null = null, top = Infinity;
  for (const c of counters(h)) {
    const dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const out = dx * c.fx + dz * c.fz, along = dx * c.fz - dz * c.fx, side = Math.max(0, Math.abs(along) - c.w / 2);
    if (front ? out < -0.2 || out > 3.2 || side > 2.2 : out > 0.6 || out < -4 || side > 1) continue;
    const s = Math.abs(out) + side * 1.5;
    if (s < top) { top = s; best = { c, out, along }; }
  }
  return best;
}

/** Someone more on the floor of a hall. `at` fixes where each of a party stands. */
export interface More { x: number; z: number; yaw: number; n: number; rank: number; job: 'queue' | 'order' | 'seek' | 'wait' | 'chat' | 'clear' | 'help'; open?: (h: number) => boolean; at?: [number, number, number][] }

/** Places the table groups laid out and leave empty at the busiest hour. */
function spare(id: string): More[] {
  const F = floorOf(id);
  if (!F) return [];
  const from = TUNES.a!.bustle * F.dense;
  return F.knots.filter((k) => k.rank >= from).map((k) => ({
    x: k.x, z: k.z, yaw: k.guests[0]!.h, n: k.guests.length, rank: (k.rank - from) / (1 - from), open: k.open,
    job: k.kind === 'lone' ? 'wait' : k.kind, at: k.guests.map((g): [number, number, number] => [g.x, g.z, g.h]),
  }));
}

/** Chinatown Complex has little foot traffic of its own. The other halls fill places their table groups leave empty. */
export function more(h: Hall): More[] {
  if (h !== 'complex') return spare(h === 'lps' ? 'lau-pa-sat' : 'maxwell');
  const out: More[] = [];
  const add = (x: number, z: number, dx: number, dz: number, job: More['job'], rank: number, n = 1, open?: More['open']) =>
    out.push({ x: CS.wx(x, z), z: CS.wz(x, z), yaw: CS.heading(dx, dz), n, rank, job, open });
  for (const s of CC.stalls) {
    if (!s.open) continue;
    const u = (k: number) => rnd(s.i * 13 + 5, k), open = (t: number) => serving(s, t);
    const at = (a: number, o: number): [number, number] => [s.x + a * Math.abs(s.fz) + o * s.fx, s.z + a * s.fx + o * s.fz];
    const dir = u(1) < 0.5 ? 1 : -1, n = 1 + Math.floor(u(2) * 3), r = u(3) * 0.7;
    for (let j = 0; j < n; j++) {
      const [x, z] = at(dir * (-0.9 + j * 0.75), 0.75 + (j ? 0.15 : 0));
      if (j === 0) add(x, z, -s.fx, -s.fz, 'order', r, 1, open);
      else add(x, z, -s.fx * 0.8 - dir * Math.abs(s.fz) * 0.6, -s.fz * 0.8 - dir * s.fx * 0.6, 'queue', r + j * 0.08, 1, open);
    }
    if (u(4) < 0.35) { const [x, z] = at(-dir * 0.9, -1.6); add(x, z, s.fx, s.fz, 'help', 0.3 + u(5) * 0.6, 1, open); }
  }
  // Between the rows of tables.
  const spots: [number, number, number, number, More['job'], number][] = [
    [-8.4, 8.6, -1, 0, 'seek', 1], [-8.2, 14.6, 1, 0.2, 'chat', 2], [-8.5, 20.6, -1, -0.2, 'seek', 1], [-4.5, 12, -1, 0, 'seek', 1], [-4.6, 7, -1, 0.3, 'clear', 1],
    [-1.2, 18.6, 0, 1, 'chat', 2], [3.2, 18.4, -1, 0.5, 'seek', 1], [-1.1, 23.2, 1, 0, 'clear', 1], [3.3, 23.5, -1, 0, 'seek', 1], [5.2, 17.6, 1, 0, 'chat', 2],
    [5.4, 11.5, 1, 0.4, 'seek', 1], [10.1, 19.6, 1, 0, 'seek', 1], [16.5, 7.2, -1, 0, 'clear', 1], [14.6, 32.4, -1, 0, 'chat', 2], [-10.5, 29.6, 0, 1, 'seek', 1],
    [23.2, 13.4, 1, 0, 'clear', 1], [-1, 29.8, 0, 1, 'seek', 1], [23, 19.6, -1, 0, 'chat', 2],
  ];
  spots.forEach(([x, z, dx, dz, job, n], i) => add(x, z, dx, dz, job, (i * 0.618) % 1, n));
  return out;
}
