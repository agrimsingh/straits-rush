import { asphaltAt } from '../kit/footway';
import type { City } from '../kit/city';
import { stretchSide } from '../kit/fullerton-sections';
import { clamp, wrapAngle, type Frame } from '../kit/geom';
import type { Junction, JunctionArm, Rect, RoadEdge } from '../kit/types';
import type { P, Painter } from './painter';
import { inDir, isMerge, lanesOf, outDir, projectOn, wholeBox, type Dir, type EdgePlan, type Plan } from './plan';
import { DIVIDED_FORK } from './sites';
import { STYLE as S } from './styles';

interface Arm { a: JunctionArm; g: EdgePlan; e: RoadEdge; f: Frame; ox: number; oz: number; lim: P }

function armsOf(pl: Plan, j: Junction): Arm[] {
  const out: Arm[] = [];
  j.arms.forEach((a) => {
    const g = pl.edge(a.edge);
    if (!g) return;
    const e = g.e, sg = a.atA ? 1 : -1;
    let lim = a.atA ? g.limA : g.limB;
    const app = g.app.find((q) => q.dir === inDir(a));
    if (app?.stop != null) lim = a.atA ? Math.min(lim, app.stop) : Math.max(lim, app.stop);
    const f = g.t.at(a.atA ? e.trimA : e.length - e.trimB);
    out.push({ a, g, e, f, ox: f.dx * sg, oz: f.dz * sg, lim: g.t.pt(lim, 0) });
  });
  return out;
}

const boxes = new WeakMap<Plan, Map<number, P[] | null>>();

/** Computes and reserves the yellow box of every junction around r before any lane paint is laid. */
export function reserveBoxes(pl: Plan, r: Rect) {
  for (const j of pl.city.junctionsIn(r, 100).sort((a, b) => a.id - b.id)) {
    for (const a of j.arms) pl.edge(a.edge);
    boxOf(pl, j);
  }
}

/** Corners of the yellow box painted in a junction. */
export function boxOf(pl: Plan, j: Junction): P[] | null {
  let m = boxes.get(pl);
  if (!m) boxes.set(pl, (m = new Map()));
  let q = m.get(j.id);
  if (q === undefined) {
    q = isMerge(j) || j.kind === 'roundabout' ? null : findBox(pl, j);
    if (q) pl.reserve(q, -1, true);
    m.set(j.id, q);
  }
  return q;
}

export function paintJunction(pl: Plan, pt: Painter, j: Junction) {
  const arms = armsOf(pl, j);
  if (arms.length < 2) return;
  pt.wear = 0.95;
  const Y = (_x: number, _z: number, fy: number) => fy;
  if (isMerge(j)) {
    const main = arms.find((m) => m.e.geo[0] === DIVIDED_FORK.main), slip = arms.find((m) => m.e.geo[0] === DIVIDED_FORK.slip);
    if (main && slip) divider(pt, main.g, slip.g); else paintFork(pt, arms, true);
    return;
  }
  if (j.kind === 'roundabout') return;

  const box = boxOf(pl, j);
  if (box) drawBox(pt, box);
  else if (pt.lod === 0 && j.signal >= 0) guarded(pl, pt, () => paintGuides(pl.city, pt, arms, pl.info(j).extent, Y));
  }

/** Guide and hatch strokes keep out of crossings and boxes and are only drawn whole. */
function guarded(pl: Plan, pt: Painter, f: () => void) {
  const prev = pt.reject;
  pt.reject = (x, y, z) => prev(x, y, z) || pl.reserved(-2, x, y, z);
  pt.whole = true;
  f();
  pt.whole = false; pt.reject = prev;
}

function findBox(pl: Plan, j: Junction): P[] | null {
  const hint = pl.jBox.get(j.id);
  const want = pl.hasRealBoxes || pl.surveyed(j.x, j.z) ? !!hint : j.yellowBox;
  if (!want) return null;
  const arms = armsOf(pl, j);
  if (arms.length < 3) return null;
  if (hint?.ring && hint.ring.length >= 8) {
    // keep the surveyed outline when it fits, held back from inbound stop lines
    const q = ringCorners(hint.ring);
    const clearAt = (x: number, z: number) => [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([a, b]) => asphaltAt(pl.city, x + a, z + b, j.y) !== null && !pl.reserved(-2, x + a, j.y, z + b));
    if (wholeBox(hint, j)) return slideBox(pl, j, arms, q, hint.x, hint.z, clearAt);
    for (const k of [1, 0.92, 0.84]) {
      const R = [0, 2, 4, 6].map((i) => {
        let x = hint.x + (q[i] - hint.x) * k, z = hint.z + (q[i + 1] - hint.z) * k;
        for (const m of arms) {
          if (m.g.app.find((a) => a.dir === inDir(m.a))?.stop == null) continue;
          const ax = x - m.lim.x, az = z - m.lim.z, along = ax * m.ox + az * m.oz;
          if (along > -1 && along < 8 && Math.abs(ax * m.oz - az * m.ox) < m.e.width / 2 + 2) { x -= m.ox * (along + 1); z -= m.oz * (along + 1); }
        }
        // ease a corner that touches a kerb inward
        for (let n = 0; n < 8 && !clearAt(x, z); n++) { const L = Math.hypot(hint.x - x, hint.z - z) || 1; x += ((hint.x - x) / L) * 0.5; z += ((hint.z - z) / L) * 0.5; }
        return { x, y: j.y, z };
      });
      if (pl.fits(R, 0.2, -2)) return R;
    }
  }
  const cands: [number, number][][] = [];
  const fitted = fitBox(j, arms, hint ? [hint.len, hint.wid, hint.ang, hint.x, hint.z] : null);
  if (fitted) cands.push(fitted);
  if (hint) {
    const ux = (Math.cos(hint.ang) * hint.len) / 2, uz = (Math.sin(hint.ang) * hint.len) / 2, vx = (-Math.sin(hint.ang) * hint.wid) / 2, vz = (Math.cos(hint.ang) * hint.wid) / 2;
    cands.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, m]) => [hint.x + ux * i + vx * m, hint.z + uz * i + vz * m] as [number, number]));
  }
  const open = (x: number, z: number) => arms.every((m) => {
    const ax = x - m.lim.x, az = z - m.lim.z, along = ax * m.ox + az * m.oz, lat = Math.abs(ax * m.oz - az * m.ox);
    return along < -0.5 || lat > m.e.width / 2 + 1;
  });
  // shrink the best candidate before trying the next
  for (const q of cands) {
    const cx = q.reduce((s, v) => s + v[0], 0) / 4, cz = q.reduce((s, v) => s + v[1], 0) / 4;
    for (const k of [1, 0.88, 0.76, 0.64]) {
      const R = q.map(([x, z]) => ({ x: cx + (x - cx) * k, y: j.y, z: cz + (z - cz) * k }));
      if (Math.min(Math.hypot(R[1].x - R[0].x, R[1].z - R[0].z), Math.hypot(R[2].x - R[1].x, R[2].z - R[1].z)) < 3.5) break;
      if (R.every((p) => open(p.x, p.z)) && pl.fits(R, -0.3, -2)) return R;
    }
  }
  return null;
}

/** Placements of a small box, least changed first: [scale, dx, dz]. */
const SLIDES: [number, number, number][] = (() => {
  const out: { v: [number, number, number]; cost: number }[] = [];
  for (const k of [1, 0.9, 0.8, 0.7]) for (let i = -6; i <= 6; i++) for (let m = -6; m <= 6; m++) {
    const d = Math.hypot(i, m) / 2;
    if (d <= 3) out.push({ v: [k, i / 2, m / 2], cost: d + (1 - k) * 8 });
  }
  return out.sort((a, b) => a.cost - b.cost).map((o) => o.v);
})();

/**
 * Moves and scales a small surveyed outline as one piece until it sits on asphalt clear of stop lines.
 * Easing its corners one by one would fold it into a wedge.
 */
function slideBox(pl: Plan, j: Junction, arms: Arm[], q: number[], cx: number, cz: number, clearAt: (x: number, z: number) => boolean): P[] | null {
  const held = arms.flatMap((m) => { const stop = m.g.app.find((a) => a.dir === inDir(m.a))?.stop; return stop == null ? [] : [{ m, at: m.g.t.pt(stop, 0) }]; });
  const free = (x: number, z: number) => held.every(({ m, at }) => {
    const ax = x - at.x, az = z - at.z, along = ax * m.ox + az * m.oz;
    return !(along > -0.99 && along < 8 && Math.abs(ax * m.oz - az * m.ox) < m.e.width / 2 + 2);
  });
  for (const [k, dx, dz] of SLIDES) {
    const R = [0, 2, 4, 6].map((i) => ({ x: cx + (q[i] - cx) * k + dx, y: j.y, z: cz + (q[i + 1] - cz) * k + dz }));
    if (R.every((p) => free(p.x, p.z) && clearAt(p.x, p.z)) && pl.fits(R, 0.2, -2)) return R;
  }
  return null;
}

/** Four corners of a yellow box fitted to the crossing corridors of the junction. */
export function fitBox(j: Junction, arms: Arm[], hint: number[] | null): [number, number][] | null {
  const top = [...arms].sort((m, n) => n.g.prior - m.g.prior)[0];
  let ax = top.ox, az = top.oz;
  const cross = [...arms].filter((m) => Math.abs(m.ox * ax + m.oz * az) < 0.8).sort((m, n) => n.g.prior - m.g.prior)[0];
  if (!cross) return null;
  // average opposing arms for steadier axes
  const avg = (r: Arm): [number, number] => {
    let x = 0, z = 0;
    for (const m of arms) {
      const c = m.ox * r.ox + m.oz * r.oz;
      if (Math.abs(c) > 0.9) { const s = Math.sign(c) * m.e.width; x += m.ox * s; z += m.oz * s; }
    }
    const l = Math.hypot(x, z); return [x / l, z / l];
  };
  [ax, az] = avg(top);
  const [bx, bz] = avg(cross);
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 0.5) return null;
  const ox = j.x, oz = j.z;
  // oblique coordinates: x = ox + p*a + q*b
  const toP = (x: number, z: number) => ((x - ox) * bz - (z - oz) * bx) / det;
  const toQ = (x: number, z: number) => (ax * (z - oz) - az * (x - ox)) / det;

  const ext = (sel: (m: Arm) => boolean, T: (x: number, z: number) => number, sgn: (m: Arm) => number, loose: boolean) => {
    // union over each side's corridor, then intersect the two sides so the box stays inside both
    const sides = [[FAR, -FAR], [FAR, -FAR]];
    for (const m of arms) {
      if (!sel(m)) continue;
      const S0 = sides[sgn(m) > 0 ? 0 : 1];
      for (const l of [m.e.split + m.e.fwd.length * m.e.laneWidth, m.e.split - m.e.bwd.length * m.e.laneWidth]) {
        const v = T(m.f.x + m.f.dz * l, m.f.z - m.f.dx * l);
        S0[0] = Math.min(S0[0], v); S0[1] = Math.max(S0[1], v);
      }
    }
    const [A, B] = sides;
    if (A[0] > A[1]) return B;
    if (B[0] > B[1]) return A;
    const lo = Math.max(A[0], B[0]), hi = Math.min(A[1], B[1]);
    if (loose) return [Math.min(A[0], B[0]), Math.max(A[1], B[1])];
    return hi - lo > 5 ? [lo, hi] : [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  };
  const onA = (m: Arm) => Math.abs(m.ox * ax + m.oz * az) > 0.9, onB = (m: Arm) => Math.abs(m.ox * bx + m.oz * bz) > 0.9;
  const sa = (m: Arm) => m.ox * ax + m.oz * az, sb = (m: Arm) => m.ox * bx + m.oz * bz;
  let [p0, p1] = ext(onB, toP, sb, false), [q0, q1] = ext(onA, toQ, sa, false);
  const P0 = ext(onB, toP, sb, true), Q0 = ext(onA, toQ, sa, true);
  if (hint && hint[0] * hint[1] < 0.3 * (P0[1] - P0[0]) * (Q0[1] - Q0[0])) {
    [p0, p1] = P0; [q0, q1] = Q0;
    // small surveyed box: keep its size and position inside the corridors
    const par = Math.abs(Math.cos(hint[2]) * ax + Math.sin(hint[2]) * az) > 0.707;
    const hp = (par ? hint[0] : hint[1]) / 2, hq = (par ? hint[1] : hint[0]) / 2;
    const cp = clamp(toP(hint[3], hint[4]), Math.min(p0 + hp, (p0 + p1) / 2), Math.max(p1 - hp, (p0 + p1) / 2));
    const cq = clamp(toQ(hint[3], hint[4]), Math.min(q0 + hq, (q0 + q1) / 2), Math.max(q1 - hq, (q0 + q1) / 2));
    [p0, p1, q0, q1] = [Math.max(p0, cp - hp), Math.min(p1, cp + hp), Math.max(q0, cq - hq), Math.min(q1, cq + hq)];
  }
  // 1 m clear of crossings and stop lines
  for (const m of arms) {
    if (onA(m)) { const v = toP(m.lim.x, m.lim.z); if (sa(m) > 0) p1 = Math.min(p1, v - 1); else p0 = Math.max(p0, v + 1); }
    else if (onB(m)) { const v = toQ(m.lim.x, m.lim.z); if (sb(m) > 0) q1 = Math.min(q1, v - 1); else q0 = Math.max(q0, v + 1); }
  }
  if (p1 - p0 < 4 || q1 - q0 < 4 || p1 - p0 > 60 || q1 - q0 > 60) return null;
  const W = (p: number, q: number): [number, number] => [ox + p * ax + q * bx, oz + p * az + q * bz];
  return [W(p0, q0), W(p1, q0), W(p1, q1), W(p0, q1)];
}
const FAR = 1e9;

export function drawBox(pt: Painter, c: P[]) {
  let per = 0;
  for (let i = 0; i < 4; i++) per += Math.hypot(c[i].x - c[(i + 1) % 4].x, c[i].z - c[(i + 1) % 4].z);
  const small = per < 36, side = small ? S.boxSmall : S.boxSide, step = 8;
  const L = (st: number, a: P, b: P, ext: number) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = ((b.x - a.x) / d) * ext, uz = ((b.z - a.z) / d) * ext;
    pt.line(st, { x: a.x - ux, y: a.y, z: a.z - uz }, { x: b.x + ux, y: b.y, z: b.z + uz }, undefined, step);
  };
  for (let i = 0; i < 4; i++) L(side, c[i], c[(i + 1) % 4], small ? 0.1 : 0.2);
  if (pt.lod < 2) { L(S.boxDiag, c[0], c[2], -0.2); L(S.boxDiag, c[1], c[3], -0.2); }
}

function ringCorners(r: number[]): number[] {
  let n = r.length / 2;
  if (n > 4 && Math.hypot(r[0] - r[n * 2 - 2], r[1] - r[n * 2 - 1]) < 0.05) n--;
  const V = (i: number) => [r[i * 2], r[i * 2 + 1]];
  if (n === 4) return r.slice(0, 8);
  let bi = 0, bj = 1, bd = -1;
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) { const d = (r[i * 2] - r[k * 2]) ** 2 + (r[i * 2 + 1] - r[k * 2 + 1]) ** 2; if (d > bd) { bd = d; bi = i; bj = k; } }
  const [x0, z0] = V(bi), [x1, z1] = V(bj);
  const far = (a: number, b: number) => {
    let best = (a + 1) % n, m = -1;
    for (let i = (a + 1) % n; i !== b; i = (i + 1) % n) { const c = Math.abs((x1 - x0) * (r[i * 2 + 1] - z0) - (z1 - z0) * (r[i * 2] - x0)); if (c > m) { m = c; best = i; } }
    return best;
  };
  return [...V(bi), ...V(far(bi, bj)), ...V(bj), ...V(far(bj, bi))];
}

function curve(a: P, ax: number, az: number, ka: number, b: P, bx: number, bz: number, kb: number, Y: (x: number, z: number, y: number) => number): P[] {
  const o: P[] = [], dist = Math.hypot(b.x - a.x, b.z - a.z), n = clamp(Math.ceil(dist / 3), 4, 14);
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    const x = w0 * a.x + w1 * (a.x + ax * ka) + w2 * (b.x - bx * kb) + w3 * b.x, z = w0 * a.z + w1 * (a.z + az * ka) + w2 * (b.z - bz * kb) + w3 * b.z;
    o.push({ x, y: Y(x, z, a.y + (b.y - a.y) * t), z });
  }
  return o;
}

/** s just inside the junction from an arm's crossing or stop line. */
function innerS(m: Arm, extra: number) {
  const s = m.a.atA ? m.g.limA : m.g.limB, stop = m.g.app.find((q) => q.dir === inDir(m.a))?.stop;
  const sg = m.a.atA ? 1 : -1;
  const l = stop == null ? s : sg === 1 ? Math.min(s, stop) : Math.max(s, stop);
  return clamp(l - sg * extra, 0, m.e.length);
}
const rightEdge = (m: Arm, d: Dir, lanes: number) => m.e.split + d * lanes * m.e.laneWidth;

function paintGuides(c: City, pt: Painter, arms: Arm[], extent: number, Y: (x: number, z: number, y: number) => number) {
  if (extent < 12 || arms.length > 8 ) return;
  let turns = 0, straight = 0;
  for (const A of [...arms].sort((m, n) => n.g.prior - m.g.prior)) {
    const di = inDir(A.a), ins = lanesOf(A.e, di);
    if (ins.length < 2 || A.a.group < 0 || A.g.rank < 2) continue;
    for (const B of arms) {
      const dout = outDir(B.a), outs = lanesOf(B.e, dout);
      if (B === A || B.e.link || A.e.link || outs.length < 2 || B.g.rank < 2 || c.data.banned.some(([f, t]) => f === A.e.id && t === B.e.id)) continue;
      const turn = wrapAngle(B.a.heading - (A.a.heading + Math.PI));
      const sA = innerS(A, 4), sB = innerS(B, 3);
      if (turns < 2 && turn < -0.9 && turn > -2.3 && ins.some((l) => l.turns.includes('right'))) {
        const k = ins.filter((l) => l.turns.length === 1 && l.turns[0] === 'right').length;
        if (!k && ins.length < 3) continue;
        if (Math.hypot(B.f.x - A.f.x, B.f.z - A.f.z) < 24) continue;
        const used = clamp(k, 1, Math.min(2, outs.length - 1));
        const pa = A.g.t.pt(sA, rightEdge(A, di, used)), pb = B.g.t.pt(sB, rightEdge(B, dout, used));
        const dist = Math.hypot(pb.x - pa.x, pb.z - pa.z);
        // legs to the intersection of the two lane lines
        const den = -A.ox * B.oz + A.oz * B.ox, dx = pb.x - pa.x, dz = pb.z - pa.z;
        if (dist < 10 || Math.abs(den) < 0.4) continue;
        const ta = (dx * B.oz - dz * B.ox) / den, tb = (-A.ox * dz + A.oz * dx) / den;
        if (ta < 4 || tb < 4 || ta > 4 * tb || tb > 4 * ta) continue;
        pt.stroke(S.a, curve(pa, -A.ox, -A.oz, ta * 0.55, pb, B.ox, B.oz, tb * 0.55, Y));
        turns++;
      } else if (!straight && Math.abs(turn) < 0.45 && ins.length >= 3 && outs.length >= 3) {
        const k = Math.min(ins.length, outs.length) - 1;
        const pa = A.g.t.pt(sA, rightEdge(A, di, k)), pb = B.g.t.pt(sB, rightEdge(B, dout, k));
        const dist = Math.hypot(pb.x - pa.x, pb.z - pa.z), skew = Math.abs((pb.x - pa.x) * A.oz - (pb.z - pa.z) * A.ox);
        if (dist < 20 || Math.abs(turn) > 0.25 || skew > dist * 0.2 || (skew < 2.5 && dist < 32)) continue;
        pt.stroke(S.a5, curve(pa, -A.ox, -A.oz, dist / 3, pb, B.ox, B.oz, dist / 3, Y));
        straight++;
      }
    }
  }
}

const fromNode = (m: Arm, k: number) => (m.a.atA ? k : m.e.length - k);

/**
 * Chevrons in the gore between two one-way arms that leave the same node side by side.
 * The wedge is kept inside the combined asphalt of both carriageways.
 */
function paintFork(pt: Painter, all: Arm[], merge: boolean) {
  const arms = all.filter((m) => m.e.oneway && (merge || m.e.twin < 0));
  for (const A of arms) for (const B of arms) {
    if (A.g.prior < B.g.prior || (A.g.prior === B.g.prior && A.e.id >= B.e.id)) continue;
    // both outbound (diverge) or both inbound (converge)
    if ((!merge && (!B.e.link || (B.e.fwd.length > 1 && A.g.rank < 3))) || A.a.atA !== B.a.atA || Math.abs(wrapAngle(A.a.heading - B.a.heading)) > 0.9) continue;
    if ((A.a.atA ? A.e.a : A.e.b) !== (B.a.atA ? B.e.a : B.e.b)) continue;
    gore(pt, A, B);
    return;
  }
}

/** Narrow hatched divider along the right of a two-lane road where a slip lane peels away beside it. */
export function dividerSides(main: EdgePlan, slip: EdgePlan) {
  const edge = main.e.split - 0.1, L: P[] = [], R: P[] = [], W: number[] = [];
  for (let s = 0; s <= 40; s += 2) {
    const f = main.t.at(s), h = projectOn(slip.t, f.x, f.z), sep = Math.abs(h.lat);
    // the far side follows the slip lane's left edge once the two part
    const far = Math.min(edge - 0.45, -sep + slip.e.width / 2 - 0.6), w = Math.min(edge - far, 0.45 + Math.max(0, s - 16) * 0.12);
    L.push(main.t.pt(s, edge)); R.push(main.t.pt(s, edge - w)); W.push(w);
  }
  return { L, R, W };
}

function divider(pt: Painter, main: EdgePlan, slip: EdgePlan) {
  const { L, R, W } = dividerSides(main, slip);
  pt.stroke(S.m, L); pt.stroke(S.m, R);
  if (pt.lod === 0) for (let i = 0; i + 1 < L.length; i++) pt.line(W[i] > 1 ? S.chev : S.hatch, L[i + 1], R[i]);
}

function gore(pt: Painter, A: Arm, B: Arm) {
  // on city streets forks have no room for chevrons beside the lanes
  if (!A.g.fast) return;
  const fast = A.g.fast, ha = A.e.width / 2, hb = B.e.width / 2;
  const maxK = Math.min(fast ? 160 : 70, A.e.length - (A.a.atA ? A.e.trimB : A.e.trimA), B.e.length + 40);
  // separation of the centrelines at distance k out along A
  const sep = (k: number) => {
    const f = A.g.t.at(fromNode(A, k)), h = projectOn(B.g.t, f.x, f.z);
    if (h.s <= 0.01 || h.s >= B.e.length - 0.01 || Math.abs(h.y - f.y) > 1.5) return null;
    return { f, h, lat: (h.x - f.x) * f.dz - (h.z - f.z) * f.dx };
  };
  const pitch = fast ? 6 : 3, len = fast ? 42 : 18;
  // end of the wedge: where the two carriageways come apart
  let end = -1;
  for (let k = 6; k < maxK; k += 2) {
    const q = sep(k);
    if (!q) break;
    if (Math.abs(q.lat) >= ha + hb - 0.6) { end = k; break; }
  }
  if (end < 0) return;
  const wMax = fast ? 5 : 2.4, q0 = sep(end)!, side = Math.sign(q0.lat);
  // outer boundary on the main road sits 0.8 m inside its edge at the nose
  const ia = ha - 0.5, ib = hb - 0.5;
  const samples: { a: P; b: P; m: P; w: number }[] = [];
  const near = (q: NonNullable<ReturnType<typeof sep>>, fr: number) => {
    // grow the wedge from nothing to wMax, centred on the seam between both roads
    const d = Math.abs(q.lat), seam = clamp((d + ia - ib) / 2, 0.5, d), w = wMax * fr;
    const l0 = Math.max(1.2, seam - w / 2), l1 = Math.min(d - 1.0, seam + w / 2);
    const at = (l: number): P => ({ x: q.f.x + q.f.dz * l * side, y: q.f.y + ((q.h.y - q.f.y) * l) / d + 0.02, z: q.f.z - q.f.dx * l * side });
    return { a: at(l0), b: at(l1), m: at((l0 + l1) / 2), w: l1 - l0 };
  };
  const start = Math.max(4, end - len), N = Math.round((end - start) / pitch);
  if (N < 3) return;
  let dx = 0, dz = 0;
  for (let i = 0; i <= N; i++) {
    const q = sep(start + ((end - start) * i) / N);
    if (!q) return;
    samples.push(near(q, i / N));
    dx = q.f.dx; dz = q.f.dz;
  }
  if (!pt.clear(samples.map((s) => s.a), 0.3) || !pt.clear(samples.map((s) => s.b), 0.3)) return;
  const edge = fast ? S.j : S.f;
  pt.stroke(edge, samples.map((s) => s.a));
  pt.stroke(edge, samples.map((s) => s.b));
  // chevron apex points against traffic: +dx points outward from the node when atA
  for (let i = 2; i <= N; i++) {
    const s = samples[i];
    if (s.w < 0.8) continue;
    const back = Math.min(s.w / 2, pitch * 0.6);
    // apex upstream of the arms => arms downstream of the apex
    const apex = { x: s.m.x - dx * back * 0.5, y: s.m.y, z: s.m.z - dz * back * 0.5 };
    const sh = (p: P): P => ({ x: p.x + dx * back * 0.5, y: p.y, z: p.z + dz * back * 0.5 });
    pt.stroke(fast ? S.chevX : S.chev, [sh(s.a), apex, sh(s.b)]);
  }
}

/**
 * Hatching in the free crescent of asphalt between the lane edges and a generous kerb return,
 * kept clear of crossings and yellow boxes.
 */
export function paintCorners(pl: Plan, pt: Painter) {
  if (pt.lod > 0 || pt.ctx.quality === 'low') return;
  const done: { x: number; z: number }[] = [];
  const prev = pt.reject;
  for (const k of pl.road.corners(pt.ctx.rect)) {
    if (!pt.ctx.owns(k.cx, k.cz) || done.some((d) => Math.hypot(d.x - k.cx, d.z - k.cz) < 5)) continue;
    const A = pl.edge(k.edgeA), B = pl.edge(k.edgeB);
    if (!k.signal && (!A || !B || Math.min(A.rank, B.rank) === 1)) { roundCorner(pl, pt, k, A, B); continue; }
    if (!A || !B || A.fast || B.fast || A.rank < 3 || B.rank < 3) continue;
    // open corners of signalised junctions
    const near = (g: EdgePlan) => g.ends.some((en) => en.j && en.j.signal >= 0 && Math.hypot(en.j.x - k.cx, en.j.z - k.cz) < 50);
    if (!k.signal && !near(A) && !near(B)) continue;
    const c = k.curve, n = c.length / 2, y = k.y;
    // most corners carry only double yellow; hatch where the survey shows hatching
    const mid = (n >> 1) * 2;
    if (!pl.hatched((c[mid] + k.cx) / 2, (c[mid + 1] + k.cz) / 2, 10)) continue;
    const cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[2 * i] - c[2 * i - 2], c[2 * i + 1] - c[2 * i - 1]));
    const L = cum[n - 1];
    if (L < 7 || L > 45) continue;
    const behind = (x: number, z: number) => [A, B].some((g) => g.app.some((a) => {
      if (a.stop === null) return false;
      const f = g.t.at(a.stop), ox = x - f.x, oz = z - f.z, back = -(ox * f.dx + oz * f.dz) * a.dir;
      return back > -1 && Math.abs(ox * f.dz - oz * f.dx) < g.e.width / 2 - 2.2;
    }));
    const free = (x: number, z: number) => !prev(x, y, z) && !behind(x, z) && !pl.onStop(x, z) && !pl.reserved(-2, x, y, z) && !pl.road.inLanes(x, z, y, 1.6) && asphaltAt(pl.city, x, z, y) !== null;
    // Sample along the kerb and measure the free depth inward, up to the two straight kerb lines.
    const N = Math.ceil(L / 0.8), ds = L / N;
    const S0: { x: number; z: number; nx: number; nz: number; w: number }[] = [];
    const [ax, az] = k.da, [bx, bz] = k.db;
    const toRay = (x: number, z: number, nx: number, nz: number, rx: number, rz: number) => {
      const den = nx * rz - nz * rx;
      if (Math.abs(den) < 0.08) return Infinity;
      const t = ((k.cx - x) * rz - (k.cz - z) * rx) / den;
      return t > 0 ? t : Infinity;
    };
    for (let i = 0, j = 0; i <= N; i++) {
      const s = i * ds;
      while (j < n - 2 && cum[j + 1] < s) j++;
      const l = cum[j + 1] - cum[j] || 1, t = clamp((s - cum[j]) / l, 0, 1);
      const ex = (c[2 * j + 2] - c[2 * j]) / l, ez = (c[2 * j + 3] - c[2 * j + 1]) / l;
      const x = c[2 * j] + ex * l * t, z = c[2 * j + 1] + ez * l * t;
      let nx = -ez, nz = ex;
      if (nx * (k.cx - x) + nz * (k.cz - z) < 0) { nx = -nx; nz = -nz; }
      const cap = Math.min(2.0, Math.max(1.4, Math.min(toRay(x, z, nx, nz, ax, az), toRay(x, z, nx, nz, bx, bz)) + 0.6), (Math.min(s, L - s) + 1) * 0.5);
      const ox = x + nx * 0.3, oz = z + nz * 0.3;
      let w = -1;
      if (free(ox, oz)) { w = 0; while (w + 0.2 <= cap - 0.35 && free(ox + nx * (w + 0.2), oz + nz * (w + 0.2))) w += 0.2; }
      S0.push({ x: ox, z: oz, nx, nz, w });
    }
    // longest usable stretch
    let best = [0, -1];
    for (let i = 0; i <= N; ) {
      if (S0[i].w < 0.5) { i++; continue; }
      let j = i; while (j < N && S0[j + 1].w >= 0.5) j++;
      if (j - i > best[1] - best[0]) best = [i, j];
      i = j + 1;
    }
    const [i0, i1] = best;
    if ((i1 - i0) * ds < 4.5) continue;
    const run = S0.slice(i0, i1 + 1), m = run.length;
    if (Math.max(...run.map((q) => q.w)) < 0.95) continue;
    // taper both ends and smooth without growing into blocked ground
    const w = run.map((q, i) => Math.min(q.w, Math.min(i, m - 1 - i) * ds * 0.45));
    for (let i = 1; i < m; i++) w[i] = Math.min(w[i], w[i - 1] + ds * 0.6);
    for (let i = m - 2; i >= 0; i--) w[i] = Math.min(w[i], w[i + 1] + ds * 0.6);
    const sm = w.map((v, i) => (i === 0 || i === m - 1 ? 0 : (w[i - 1] + 2 * v + w[i + 1]) / 4));
    const outer: P[] = run.map((q) => ({ x: q.x, y, z: q.z }));
    const inner: P[] = run.map((q, i) => ({ x: q.x + q.nx * sm[i], y, z: q.z + q.nz * sm[i] }));
    pt.wear = 1;
    pt.stroke(S.f, inner);
    for (let i = 1; i < m - 2; i += 3) if (sm[i + 1] > 0.5) pt.stroke(S.hatch, [{ x: outer[i].x - run[i].nx * 0.15, y, z: outer[i].z - run[i].nz * 0.15 }, inner[i + 1]]);
    done.push({ x: k.cx, z: k.cz });
  }
}

/** Double yellow carried round the kerb return where a side street leaves a main road. */
function roundCorner(pl: Plan, pt: Painter, k: ReturnType<Plan['road']['corners']>[number], A: EdgePlan | null, B: EdgePlan | null) {
  const main = !A ? B : !B ? A : A.prior > B.prior ? A : B;
  if (!main || main.fast || main.rank < 3 || stretchSide(main.e) || main.e.grade !== 'ground') return;
  const c = k.curve, n = c.length / 2, off = 0.25 + 0.155, pts: P[] = [];
  let L = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2, x = c[i * 2], z = c[i * 2 + 1];
    const l = Math.hypot(c[b] - c[a], c[b + 1] - c[a + 1]) || 1;
    let nx = -(c[b + 1] - c[a + 1]) / l, nz = (c[b] - c[a]) / l;
    if (nx * (k.cx - x) + nz * (k.cz - z) < 0) { nx = -nx; nz = -nz; }
    if (i) L += Math.hypot(x - c[i * 2 - 2], z - c[i * 2 - 1]);
    pts.push({ x: x + nx * off, y: k.y, z: z + nz * off });
  }
  if (L < 3 || L > 20) return;
  // continue a few metres into an unpainted side street
  const tail = (g: EdgePlan | null, atEnd: boolean) => {
    if (g) return;
    const i = atEnd ? n - 1 : 0, [dx, dz] = atEnd ? k.db : k.da, q = pts[i];
    const end = { x: q.x + dx * 6, y: k.y, z: q.z + dz * 6 };
    if (atEnd) pts.push(end); else pts.unshift(end);
  };
  tail(A, false); tail(B, true);
  if (pts.some((q) => asphaltAt(pl.city, q.x, q.z, k.y) === null)) return;
  pt.wear = 0.9;
  pt.stroke(S.i, pts);
}
