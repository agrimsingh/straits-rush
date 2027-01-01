// Transfer structure over the race corridor. Pure data.
// Primary frames cross the corridor straight through the points where columns were removed, landing on posts
// beside the corridor or on standing columns. Secondary beams carry the remaining points between those frames.
import { ARCH_OFF, BAYS, CEIL, COLUMNS, edgeDist, toPlan, type Column, type P2 } from './plan';

/** Underside and top of the transfer members. */
export const BEAR0 = CEIL + 0.1, BEAR1 = CEIL + 0.5;

export interface Member { a: P2; b: P2; kind: 'frame' | 'transfer' }
export interface Bearing { col: Column; at: P2 }

export const FRAME: Member[] = [];
export const BEARINGS: Bearing[] = [];
export const FRAME_POSTS: P2[] = [];

const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const P = (c: Column): P2 => [c.x, c.z];
const dir = (a: P2, b: P2): P2 => { const l = dist(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const off = (o: P2, d: P2, t: number): P2 => [o[0] + d[0] * t, o[1] + d[1] * t];
const standing = COLUMNS.filter((c) => !c.hung);
const orphans = COLUMNS.filter((c) => c.hung && (c.tall || BAYS.slice(0, 3).includes(c.d)));
const col = (k: number, s: number, d: number) => P(COLUMNS.find((c) => c.k === k && Math.sign(c.u) === s && c.d === d)!);
const drum = (k: number) => P(COLUMNS.find((c) => c.tall && c.k === k)!);

/** Where a beam leaving o along d can land: a standing column on the line, or a new post clear of the corridor. */
function land(o: P2, d: P2): P2 {
  let t = 0;
  while (t < 30 && edgeDist(...off(o, d, t)) < ARCH_OFF) t += 0.05;
  const q = off(o, d, t);
  const near = standing.find((c) => dist(P(c), q) < 1.3);
  if (near) return P(near);
  FRAME_POSTS.push(q);
  return q;
}
function frame(a: P2, b: P2) {
  const d = dir(a, b);
  FRAME.push({ a: land(a, [-d[0], -d[1]]), b: land(b, d), kind: 'frame' });
}
const across = (k: number, s: number, d: number) => frame(toPlan(k, s * 3.8, d), toPlan(k, s * 4.8, d));

// The corridor is nearly symmetric about x, so both halves take the same arrangement.
across(0, 1, 27.8); across(0, 1, 17.8);
frame(col(1, -1, 17.8), col(1, -1, 22.8));
// two frames fan out from one shared post
const hub: P2 = [4.4, 0];
FRAME_POSTS.push(hub);
for (const c of [drum(1), drum(2)]) FRAME.push({ a: hub, b: land(c, dir(hub, c)), kind: 'frame' });
frame(col(3, 1, 17.8), col(3, 1, 22.8));
across(4, -1, 17.8); across(4, -1, 27.8);

function hit(o: P2, d: P2, m: Member) {
  const ex = m.b[0] - m.a[0], ez = m.b[1] - m.a[1], den = d[0] * ez - d[1] * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const wx = m.a[0] - o[0], wz = m.a[1] - o[1], t = (wx * ez - wz * ex) / den, s = (wx * d[1] - wz * d[0]) / den;
  return t > 0 && s >= 0 && s <= 1 ? t : Infinity;
}
function gap(o: P2, m: Member) {
  const ex = m.b[0] - m.a[0], ez = m.b[1] - m.a[1];
  const t = Math.max(0, Math.min(1, ((o[0] - m.a[0]) * ex + (o[1] - m.a[1]) * ez) / (ex * ex + ez * ez)));
  return dist(o, [m.a[0] + ex * t, m.a[1] + ez * t]);
}
function reach(o: P2, d: P2) {
  let best = 20;
  for (const m of FRAME) best = Math.min(best, hit(o, d, m));
  for (const c of standing) {
    const wx = c.x - o[0], wz = c.z - o[1], t = wx * d[0] + wz * d[1];
    if (t > 0 && t < best && Math.abs(wx * d[1] - wz * d[0]) < 0.25) best = t;
  }
  return best;
}

for (const c of orphans) {
  const o = P(c);
  if (FRAME.some((m) => gap(o, m) < 0.35)) { BEARINGS.push({ col: c, at: o }); continue; }
  const options: { d: P2; t0: number; t1: number; cost: number }[] = [];
  const consider = (d: P2, bias: number) => {
    const t0 = reach(o, d), t1 = reach(o, [-d[0], -d[1]]);
    if (t0 < 20 && t1 < 20) options.push({ d, t0, t1, cost: (t0 + t1) * bias });
  };
  consider(dir(o, toPlan(c.k, c.u, c.d + 1)), 0.6);
  consider(dir(o, toPlan(c.k, c.u + 1, c.d)), 0.6);
  for (let j = 0; j < 24; j++) consider([Math.cos((j * Math.PI) / 24), Math.sin((j * Math.PI) / 24)], 1);
  const b = options.sort((p, q) => p.cost - q.cost)[0];
  if (!b) continue;
  const m: Member = { a: off(o, b.d, b.t0), b: off(o, b.d, -b.t1), kind: 'transfer' };
  FRAME.push(m);
  BEARINGS.push({ col: c, at: m.a });
}
