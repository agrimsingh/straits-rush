// Wall generation: outer edges of every strip, with connected strips' footprints cut away.
import { fillHit, segT, type Hit, type Strip } from './surface';
import type { Vec3, Wall } from './types';

export function edgePoint(st: Strip, i: number, left: boolean, extra = 0): Vec3 {
  const d = left ? st.hw[i] + st.shL[i] + extra : -(st.hw[i] + st.shR[i] + extra);
  return { x: st.x[i] + st.fz[i] * d, y: st.y[i] + st.g[i] * d, z: st.z[i] - st.fx[i] * d };
}

export interface WallRun {
  wall: Wall;
  /** Open ends that should be welded to a neighbouring run. */
  cutStart: boolean;
  cutEnd: boolean;
  /** The run reaches the very end of its branch. */
  tipStart?: boolean;
  tipEnd?: boolean;
}

export function hasWall(st: Strip, i: number, left: boolean): boolean {
  return (left ? st.edgeL[i] : st.edgeR[i]) === 'wall';
}

export function buildWalls(strips: Strip[], related: number[][]): Wall[] {
  const hit: Hit = { st: strips[0], i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 };
  const boxes = strips.map((st) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, e = 0;
    for (let i = 0; i < st.n; i++) {
      a = Math.min(a, st.x[i]); b = Math.min(b, st.z[i]); c = Math.max(c, st.x[i]); d = Math.max(d, st.z[i]);
      e = Math.max(e, st.hw[i] + Math.max(st.shL[i], st.shR[i]));
    }
    return [a - e, b - e, c + e, d + e];
  });
  // Last found segment per other strip, to keep the search local.
  const cache = new Int32Array(strips.length);

  const inside = (o: Strip, x: number, y: number, z: number): boolean => {
    const bx = boxes[o.index];
    if (x < bx[0] || z < bx[1] || x > bx[2] || z > bx[3]) return false;
    const test = (i: number) => {
      const t = segT(o, i, x, z);
      if (t < 0) return false;
      fillHit(o, i, t, x, z, hit);
      if (hit.out > 0 || Math.abs(hit.y - y) > 3) return false;
      if (!o.solid[i] && o.kind[i] !== 'gap') return false;
      cache[o.index] = i;
      return true;
    };
    const c = cache[o.index];
    for (let q = 0; q < 24; q++) {
      const i = o.ix(c + (q & 1 ? (q + 1) >> 1 : -(q >> 1)));
      if (i < o.segs && test(i)) return true;
    }
    for (let i = 0; i < o.segs; i += 6) {
      const dx = o.x[i] - x, dz = o.z[i] - z;
      const r = o.hw[i] + Math.max(o.shL[i], o.shR[i]) + o.sp * 5;
      if (dx * dx + dz * dz > r * r) continue;
      for (let k = -3; k <= 3; k++) {
        const j = o.ix(i + k);
        if (j < o.segs && test(j)) return true;
      }
    }
    return false;
  };

  const runs: WallRun[] = [];
  for (const st of strips) {
    const rel = related[st.index].map((i) => strips[i]);
    const blocked = (p: Vec3) => rel.some((o) => inside(o, p.x, p.y, p.z));
    for (const left of [true, false]) {
      const bit = left ? 1 : 2;
      const ride = (i: number) => (st.ride[i] & bit) !== 0;
      const on = (i: number) => hasWall(st, i, left);
      const P = (i: number) => edgePoint(st, st.ix(i), left);
      const N = st.segs;
      // Start closed loops at a break if there is one.
      let start = 0;
      if (st.closed) {
        for (let i = 0; i < N; i++) if (on(i) !== on(st.ix(i - 1)) || ride(i) !== ride(st.ix(i - 1))) { start = i; break; }
      }
      let cur: WallRun | null = null;
      const lerpV = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
      const boundary = (free: Vec3, cut: Vec3) => {
        let lo = 0, hi = 1;
        for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (blocked(lerpV(free, cut, m))) hi = m; else lo = m; }
        return lerpV(free, cut, hi);
      };
      const open = (i: number, p: Vec3, cut: boolean) => {
        const j = st.ix(i);
        cur = { wall: { id: `${st.id}-${left ? 'L' : 'R'}-${runs.length}`, path: st.index, side: left ? 1 : -1, s0: j * st.sp, s1: j * st.sp, points: [p], height: ride(j) ? 6 : 1.2, rideable: ride(j), invisible: false }, cutStart: cut, cutEnd: false };
        runs.push(cur);
      };
      let prev: Vec3 | null = null, prevBlocked = false;
      for (let q = 0; q < N; q++) {
        const i = start + q;
        const j = st.ix(i);
        if (!on(j)) { cur = null; prev = null; continue; }
        const a = prev ?? P(i);
        const ab = prev ? prevBlocked : blocked(a);
        const b = P(i + 1);
        const bb = blocked(b);
        cur = cur as WallRun | null;
        if (cur && (cur as WallRun).wall.rideable !== ride(j)) cur = null;
        // A branch wall reaching the branch's own end beside its parent is a seam too.
        if (!ab && !cur) { const tip = q === 0 && !st.closed && rel.length > 0; open(i, a, tip); if (tip) cur!.tipStart = true; }
        if (!ab && bb) {
          addPt(cur!, boundary(a, b), (j + 0.5) * st.sp);
          cur!.cutEnd = true;
          cur = null;
        } else if (ab && !bb) {
          open(i, boundary(b, a), true);
          addPt(cur!, b, (j + 1) * st.sp);
        } else if (!ab && !bb) {
          // Detect a narrow crossing inside one segment.
          const m = lerpV(a, b, 0.5);
          if (rel.length && blocked(m)) {
            addPt(cur!, boundary(a, m), (j + 0.25) * st.sp);
            cur!.cutEnd = true;
            open(i, boundary(b, m), true);
          }
          addPt(cur!, b, (j + 1) * st.sp);
        }
        prev = b;
        prevBlocked = bb;
        if (q === N - 1 && cur && !st.closed && rel.length) { (cur as WallRun).cutEnd = true; (cur as WallRun).tipEnd = true; }
      }
    }
  }

  const kept = runs.filter((r) => r.wall.points.length >= 2);
  // Weld cut ends together so junctions are watertight.
  const ends: { r: WallRun; end: boolean; p: Vec3; used: boolean }[] = [];
  for (const r of kept) {
    if (r.cutStart) ends.push({ r, end: false, p: r.wall.points[0], used: false });
    if (r.cutEnd) ends.push({ r, end: true, p: r.wall.points[r.wall.points.length - 1], used: false });
  }
  for (const e of ends) {
    if (e.used) continue;
    let best: (typeof ends)[number] | null = null, bd = 4, bc = 12;
    for (const o of ends) {
      if (o === e || o.used || o.r === e.r) continue;
      const d = Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z);
      // Handovers on the same side may need a longer bridge across a step in width.
      const same = o.end !== e.end && o.r.wall.side === e.r.wall.side && o.r.wall.path !== e.r.wall.path;
      const tip = [e, o].some((q) => (q.end ? q.r.tipEnd : q.r.tipStart));
      if (tip && !same) continue;
      if (d < (same && tip ? 12 : 4) && d < bc && Math.abs(o.p.y - e.p.y) < 3) { bd = bc = d; best = o; }
    }
    if (!best) continue;
    e.used = best.used = true;
    if (!e.end && !best.end) {
      // A diverging nose: both arms leave one shared tip.
      const tip = { x: (e.p.x + best.p.x) / 2, y: (e.p.y + best.p.y) / 2, z: (e.p.z + best.p.z) / 2 };
      for (const w of [e.r.wall, best.r.wall]) {
        w.points[0] = { ...tip };
        while (w.points.length > 2 && Math.hypot(w.points[1].x - tip.x, w.points[1].z - tip.z) < 1) w.points.splice(1, 1);
      }
    } else if (bd > 1e-3) {
      if (e.end !== best.end && bd < 3) {
        // Meet in one point; a short bridging stub could face the wrong way.
        const mid = { x: (e.p.x + best.p.x) / 2, y: (e.p.y + best.p.y) / 2, z: (e.p.z + best.p.z) / 2 };
        for (const q of [e, best]) {
          const P = q.r.wall.points, at = () => (q.end ? P.length - 1 : 0), nx = () => (q.end ? P.length - 2 : 1);
          P[at()] = { ...mid };
          while (P.length > 2 && Math.hypot(P[nx()].x - mid.x, P[nx()].z - mid.z) < 1.5) P.splice(nx(), 1);
        }
      } else if (e.end !== best.end && [e, best].some((q) => (q.end ? q.r.tipEnd : q.r.tipStart))) {
        // Slant the join by trimming back the branch wall, so it never crosses the road squarely.
        const B = (e.end ? e.r.tipEnd : e.r.tipStart) ? e : best, A = B === e ? best : e;
        const bs = strips[B.r.wall.path], as = strips[A.r.wall.path];
        const covered = (p: Vec3) => inside(bs, p.x, p.y, p.z) || inside(as, p.x, p.y, p.z);
        // The chord must run over ground and leave no open surface beyond its outer side.
        const ok = (q: Vec3) => {
          const l = Math.hypot(q.x - A.p.x, q.z - A.p.z) || 1;
          const sg = (B.r.wall.side < 0 ? 1 : -1) * (B.end ? -1 : 1);
          const nx = ((q.z - A.p.z) / l) * sg, nz = (-(q.x - A.p.x) / l) * sg;
          for (const u of [0.2, 0.4, 0.6, 0.8]) {
            const m = { x: A.p.x + (q.x - A.p.x) * u, y: A.p.y + (q.y - A.p.y) * u, z: A.p.z + (q.z - A.p.z) * u };
            if (!covered({ x: m.x + nx * 1.5, y: m.y, z: m.z + nz * 1.5 })) return false;
          }
          return true;
        };
        if (![3, 2, 1.2].some((f) => taper(B.r.wall, B.end, A.p, bd * f, ok))) {
          if (e.end) e.r.wall.points.push({ ...best.p });
          else e.r.wall.points.unshift({ ...best.p });
        }
      } else if (e.end) e.r.wall.points.push({ ...best.p });
      else e.r.wall.points.unshift({ ...best.p });
    }
  }
  const walls = kept.map((r) => r.wall);

  // End caps (side 0) on a point-to-point main path. For caps the track lies to the right of the polyline.
  const m = strips[0];
  if (!m.closed) for (const i of [0, m.n - 1]) {
    const seg = Math.min(i, m.segs - 1);
    if (!m.solid[seg]) continue;
    walls.push({ id: `cap-${i}`, path: 0, side: 0, s0: i * m.sp, s1: i * m.sp, points: [edgePoint(m, i, i !== 0), edgePoint(m, i, i === 0)], height: 1.2, rideable: false, invisible: false });
  }
  return walls;
}

function addPt(r: WallRun, p: Vec3, s: number) {
  const l = r.wall.points[r.wall.points.length - 1];
  if (Math.hypot(l.x - p.x, l.z - p.z) < 0.05) return;
  r.wall.points.push(p);
  r.wall.s1 = s;
}

/** Replace up to `len` metres at one end of a wall with a straight run to `to`. */
function taper(w: Wall, end: boolean, to: Vec3, len: number, ok: (q: Vec3) => boolean): boolean {
  const P = end ? w.points.slice().reverse() : w.points.slice();
  let total = 0;
  for (let i = 1; i < P.length; i++) total += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
  const cut = Math.min(len, total * 0.4);
  let acc = 0, i = 1;
  for (; i < P.length - 1; i++) {
    acc += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
    if (acc >= cut) break;
  }
  if (!ok(P[i])) return false;
  const out = [{ ...to }, ...P.slice(i)];
  w.points = end ? out.reverse() : out;
  return true;
}
