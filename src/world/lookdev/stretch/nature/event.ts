// Temporary race hardware in the garden: chevron boards on the outside of bends, railed spectator pens with
// event banners and flags, and reflective marker posts along the edge.
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import type { Site } from './heritage';
import { GLOW, Rng, SOLID, scale3, v3, type C3, type Mesh, type V } from './mesh';
import { COURTS, FRAMES, type Frame } from './plan';
import { facing } from './props';

const paint = (m: Mesh, c: C3, code = SOLID) => { m.code = code; m.tint = c; m.ao = 1; };
const local = (o: V, rot: number) => (x: number, y: number, z: number) => v3(o.x + x * Math.cos(rot) + z * Math.sin(rot), o.y + y, o.z - x * Math.sin(rot) + z * Math.cos(rot));
const LAMP: C3 = [1.0, 0.93, 0.84];
const STEEL: C3 = [0.42, 0.43, 0.44], RED: C3 = [0.5, 0.04, 0.03], WHITE: C3 = [0.7, 0.7, 0.68];
const FLAGS: C3[] = [[0.55, 0.05, 0.03], [0.03, 0.2, 0.1], [0.7, 0.45, 0.05], [0.7, 0.7, 0.68]];
const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap'];

export interface Taken { clearOf(x: number, z: number, r: number): boolean; reserve(x: number, z: number, r: number): void }

/** [frame, from, to, half width] of the views into the Chinese Garden courts, which stay free of pens. */
const OPEN: [Frame, number, number, number][] = [[FRAMES.chinese, -4, 22, 6], [COURTS.gate, -10, 4, 3], [COURTS.north, -12, 4, 5], [COURTS.west, -12, 4, 5]];
function inCourt(x: number, z: number) {
  return OPEN.some(([F, f0, f1, w]) => {
    const a = (F.b * Math.PI) / 180, dx = x - F.x, dz = z - F.z, f = dx * Math.sin(a) - dz * Math.cos(a);
    return f > f0 && f < f1 && Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < w;
  });
}

/** Where one piece of race hardware lies: its route span and the vertex ranges it took in the solid and sign meshes. */
export interface Hardware { kind: 'barrier' | 'flag' | 'marker'; s: number; len: number; side: number; pen: number; solid: [number, number]; signs: [number, number] }

/** Returns the places where spectators stand. `record` collects the pieces other layers may replace. */
export function raceEvent(S: Site, t: Track, { clearOf, reserve }: Taken, record?: Hardware[]): CrowdSpot[] {
  const m = S.solid, R = new Rng(77), spots: CrowdSpot[] = [];
  const G = (s: number, side: number, out: number) => { const p = S.beside(s, side, out); return v3(p.x, S.y(p.x, p.z), p.z); };
  const ok = (s: number, side: number, out: number, r: number) => { const p = S.beside(s, side, out); return p.walled && S.free(p.x, p.z, Math.min(out, 0.8) * 0.8, 0.3) && clearOf(p.x, p.z, r); };
  const corners = t.data.corners.filter((c) => c.path === 0 && c.turnDeg >= 25 && c.s0 < S.s1 && c.s0 + c.length > S.s0);
  const outside = (s: number, side: number) => corners.some((c) => -c.dir === side && s > c.s0 - 6 && s < c.s0 + c.length);

  // Pens grow along each side wherever the ground is free, longest on the outside of bends.
  const pens: { s: number; len: number; side: number }[] = [];
  const fits = (s: number, side: number) => { const p = S.beside(s, side, 1.5); return !inCourt(p.x, p.z) && ok(s, side, 1.0, 0.1) && ok(s, side, 2.4, -0.3); };
  for (const side of [-1, 1]) for (let s = S.s0 + (side > 0 ? 12 : 6); s < S.s1 - 8;) {
    const hot = outside(s + 6, side), want = hot ? 30 : 10;
    let len = 0;
    while (len < want && s + len + 2 < S.s1 - 3 && fits(s + len, side) && fits(s + len + 2, side)) len += 2;
    if (len < (hot ? 4 : 6)) { s += 2; continue; }
    pens.push({ s, len, side });
    s += len + (hot ? 3 : 14 + R.r(0, 8));
  }
  const piece = (kind: Hardware['kind'], s: number, len: number, side: number, pen: number) => {
    const a = m.count, b = S.signs.pos.length / 3;
    return () => { record?.push({ kind, s, len, side, pen, solid: [a, m.count], signs: [b, S.signs.pos.length / 3] }); };
  };
  const inPen = (s: number, side: number) => pens.some((p) => p.side === side && s > p.s - 2 && s < p.s + p.len + 2);

  for (const c of corners) {
    const n = Math.max(2, Math.min(6, Math.round(c.length / 16))), side = -c.dir;
    for (let j = 0; j < n; j++) {
      const at = c.s0 + c.length * (0.15 + (0.7 * j) / (n - 1));
      const s = [0, 3, -3, 6, -6].map((d) => at + d).find((v) => v > S.s0 + 4 && v < S.s1 - 4 && ok(v, side, 1.6, -0.6));
      if (s === undefined) continue;
      // Boards stand above the heads of the crowd.
      const y0 = inPen(s, side) ? 2.35 : 1.3, out = inPen(s, side) ? 3.0 : 1.6;
      const o = G(s, side, out), to = S.beside(s - 30, side, -7), rot = facing(to.x - o.x, to.z - o.z), L = local(o, rot);
      paint(m, STEEL); for (const x of [-1.1, 1.1]) m.tube([L(x, -0.5, -0.06), L(x, y0 + 1.05, -0.06)], [0.045, 0.045], 6);
      paint(m, [0.04, 0.04, 0.04]); m.box(L(0, y0, 0), 3.1, 1.15, 0.06, rot);
      S.signs.face(c.dir > 0 ? 'chevL' : 'chevR', L(-1.52, y0 + 0.03, 0.04), L(1.52, y0 + 0.03, 0.04), L(1.52, y0 + 1.12, 0.04), L(-1.52, y0 + 1.12, 0.04), 2.2);
      paint(m, [6, 3, 0.3], GLOW); for (const x of [-1.4, 1.4]) m.box(L(x, y0 + 1.15, 0), 0.12, 0.12, 0.12, rot);
      reserve(o.x, o.z, 1.8);
    }
  }

  pens.forEach(({ s, len, side: sd }, i) => {
    const barrier = piece('barrier', s, len, sd, i);
    for (let d = 0; d < len; d += 2) {
      const a = G(s + d, sd, 0.7), b = G(s + d + 2, sd, 0.7), mid = a.clone().lerp(b, 0.5), inn = G(s + d + 1, sd, 0);
      const w = Math.min(1.3, a.distanceTo(b) / 2 - 0.02), rot = facing(inn.x - mid.x, inn.z - mid.z), L = local(mid, rot);
      paint(m, STEEL);
      for (const x of [-w, w]) m.tube([L(x, -0.4, 0), L(x, 1.05, 0)], [0.025, 0.025], 5);
      m.tube([L(-w, 1.05, 0), L(w, 1.05, 0)], [0.025, 0.025], 5);
      const ban = (i + (d >> 2)) % 2 ? 'ban1' : 'ban0', e = w - 0.03;
      S.signs.face(ban, L(-e, 0.15, 0.03), L(e, 0.15, 0.03), L(e, 1.0, 0.03), L(-e, 1.0, 0.03), 1.1);
      S.signs.face(ban, L(e, 0.15, -0.03), L(-e, 0.15, -0.03), L(-e, 1.0, -0.03), L(e, 1.0, -0.03), 0.8);
      reserve(mid.x, mid.z, 1.6); const q = G(s + d + 1, sd, 2.4); reserve(q.x, q.z, 2.0);
    }
    barrier();
    // Spacing follows the rail, which runs longer than the centre line outside a bend.
    const k = Math.max(0.6, Math.min(1.6, G(s, sd, 1.3).distanceTo(G(s + len, sd, 1.3)) / len));
    for (let row = 0; row < (outside(s + 6, sd) ? 3 : 2); row++) for (let d = 0.5 + row * 0.35; d < len - 0.3; d += R.r(0.62, 0.95) / k) {
      if (row && R.next() < 0.15 + row * 0.2) continue;
      const p = G(s + d, sd, 1.3 + row * 0.75 + R.r(-0.1, 0.15)), to = S.beside(s + d - 6, sd, -4);
      spots.push({ pos: { x: p.x, y: p.y, z: p.z }, heading: Math.atan2(p.x - to.x, p.z - to.z) + R.r(-0.3, 0.3), pose: R.pick(POSES) });
    }
    // Feather flags at both ends of the pen, turned toward approaching drivers.
    for (const d of len < 12 ? [len - 0.3] : [0.3, len - 0.3]) {
      const flag = piece('flag', s + d, 0, sd, i);
      const o = G(s + d, sd, 1.0), to = S.beside(s + d - 25, sd, -6), L = local(o, facing(to.x - o.x, to.z - o.z));
      paint(m, STEEL); m.tube([L(0, -0.4, 0), L(0, 3.4, 0), L(0.25, 4.1, 0)], [0.03, 0.025, 0.015], 5);
      paint(m, FLAGS[(i + (d > 1 ? 1 : 0)) % FLAGS.length]);
      const q = [L(0.02, 1.9, 0), L(0.55, 2.4, 0.05), L(0.65, 3.75, 0.05), L(0.02, 3.4, 0)], top = L(0.25, 4.1, 0);
      m.quad(q[0], q[1], q[2], q[3]); m.quad(q[1], q[0], q[3], q[2]);
      m.quad(q[3], q[2], top, top); m.quad(q[2], q[3], top, top);
      flag();
    }
    // A work light on a mast behind each pen.
    const mast = G(s + len / 2, sd, 4.0), head = mast.clone().add(v3(0, 5.5, 0)), aim = G(s + len / 2, sd, 1.0);
    paint(m, STEEL); m.tube([mast.clone().add(v3(0, -0.5, 0)), head], [0.06, 0.05], 6);
    paint(m, scale3(LAMP, 10), GLOW); m.box(head, 0.5, 0.25, 0.3, facing(aim.x - mast.x, aim.z - mast.z));
    S.lamps.push({ x: head.x, y: head.y, z: head.z, c: LAMP, power: 80, range: 13, kind: 3, aim: [aim.x, aim.y, aim.z], cone: 0.6 });
    S.real.push({ position: { x: head.x, y: head.y, z: head.z }, color: 0xfff1e0, intensity: 45, range: 16, preset: 'window' });
  });

  // Reflective marker posts that trace the edge.
  for (const sd of [1, -1]) for (let s = S.s0 + 3; s < S.s1 - 2; s += 9) {
    if (inPen(s, sd) || !ok(s, sd, 0.5, -0.4)) continue;
    const marker = piece('marker', s, 0, sd, -1);
    const o = G(s, sd, 0.5), up = (h: number) => v3(o.x, o.y + h, o.z);
    paint(m, WHITE); m.tube([up(-0.3), up(0.7)], [0.06, 0.06], 6);
    paint(m, scale3(RED, 5), GLOW); m.tube([up(0.7), up(0.9)], [0.062, 0.062], 6);
    paint(m, WHITE); m.tube([up(0.9), up(1.0), up(1.02)], [0.06, 0.06, 0.01], 6);
    marker();
  }
  return spots;
}
