/** Lane-level driving network built from a Source. */
import type { Veh } from './sim';
import { at, curvePath, makePath, project, reversePath, sample, slicePath, turnAngle, type Path, type Sample } from './path';
import { T_LEFT, T_RIGHT, T_SLIGHT_L, T_SLIGHT_R, T_THRU, T_UTURN, type Source, type SrcEdge } from './source';

export interface Hold { s: number; sig: number; group: number }
export interface Zone { s: number; id: number; w: number }
export interface Conflict { o: Link; /** stretch of this link that overlaps */ s0: number; s1: number; /** where o's stretch ends */ o1: number; merge: boolean }

/** Anything drivable: a road lane or a connector through a junction. */
export interface Link {
  id: number;
  path: Path;
  len: number;
  /** Desired speed m/s. */
  vmax: number;
  next: Link[];
  prev: Link[];
  /** Vehicles in descending s (leader first). */
  cars: Veh[];
  seg: Seg | null;
  mv: Move | null;
  idx: number;
  bus: number;
  /** Where queued vehicles hold. */
  stop: number;
  holds: Hold[];
  zones: Zone[];
  closed: boolean;
  /** Connectors only. */
  res: Veh[];
  conf: Conflict[] | null;
  group: number;
  /** Mates leaving the same lane. */
  sibs: Link[]; reach: number; diverge: number;
  /** Vehicle still leaving this lane sideways. */
  leaving: Veh | null;
  zips: Zip[] | null;
  /** Permanently out of use. */
  retired?: boolean;
}
export interface Move { from: Seg; to: Seg; turn: number; angle: number; j: Junction; links: Link[]; w: number; prio: number }
/** One direction of a carriageway between two nodes. */
export interface Seg {
  id: number; edge: number; dir: 1 | -1; src: SrcEdge; path: Path; len: number; lanes: Link[];
  from: number; to: number; j: Junction | null; out: Move[]; inc: Move[];
  s0: number; s1: number; turns: number[];
  /** Relative attractiveness for route choice. */
  w: number; closed: boolean;
  /** Outside the main connected network. */
  fringe: boolean;
  a: Sample; b: Sample; twin: Seg | null;
}
export interface Junction { id: number; x: number; y: number; z: number; sig: number; box: boolean; moves: Move[]; links: Link[]; minor: boolean; built: boolean }

export interface Net {
  src: Source; segs: Seg[]; links: Link[]; junctions: Junction[];
  byEdge: Map<number, Seg[]>;
  segsNear(x: number, z: number, r: number): Seg[];
}

export function buildNet(src: Source): Net {
  return finish(run(buildNetSteps(src)));
}
export interface Parts { src: Source; segs: Seg[]; links: Link[]; junctions: Junction[]; byEdge: Map<number, Seg[]> }
export function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }
export const buildNetAsync = (src: Source) => buildAsync(buildNetSteps(src));
export async function buildAsync(g: Generator<void, Parts>): Promise<Net> {
  let t0 = performance.now();
  for (;;) {
    const r = g.next();
    if (r.done) return finish(r.value);
    if (performance.now() - t0 > 8) { await new Promise((res) => setTimeout(res, 0)); t0 = performance.now(); }
  }
}

export const newLink = (links: Link[], path: Path, vmax: number): Link => {
  const l: Link = { id: links.length, path, len: path.len, vmax, next: [], prev: [], cars: [], seg: null, mv: null, idx: 0, bus: 0, stop: path.len, holds: [], zones: [], closed: false, res: [], conf: null, group: -1, sibs: [], reach: 0, diverge: 10, leaving: null, zips: null };
  links.push(l); return l;
};

function* buildNetSteps(src: Source): Generator<void, Parts> {
  const segs: Seg[] = [], links: Link[] = [], byEdge = new Map<number, Seg[]>();
  const junctions: Junction[] = src.junctions.map((j, id) => ({ id, x: j.x, y: j.y, z: j.z, sig: j.sig, box: j.box, moves: [], links: [], minor: false, built: false }));
  const nOut: Seg[][] = src.nodes.map(() => []), nIn: Seg[][] = src.nodes.map(() => []);
  const nEdges: number[][] = src.nodes.map(() => []), jNodes: number[][] = junctions.map(() => []);
  src.nodes.forEach((n, i) => { if (n.j >= 0) jNodes[n.j].push(i); });
  src.edges.forEach((e, i) => { nEdges[e.a].push(i); nEdges[e.b].push(i); });
  const stopsBy = new Map<number, typeof src.stops>();
  for (const s of src.stops) (stopsBy.get(s.edge) ?? stopsBy.set(s.edge, []).get(s.edge)!).push(s);

  const dirAt = (e: SrcEdge, atA: boolean, P: Path) => (atA ? at(P, 0, sample()) : at(P, P.len, sample()));
  // Inferred trims for sources that carry none.
  const paths = src.edges.map((e) => makePath(e.pts));
  const inferTrim = (i: number, atA: boolean) => {
    const e = src.edges[i], n = atA ? e.a : e.b, j = src.nodes[n].j;
    if (j < 0) return nEdges[n].length === 2 ? Math.min(6, paths[i].len * 0.25) : 0;
    const me = dirAt(e, atA, paths[i]); if (!atA) { me.dx = -me.dx; me.dz = -me.dz; }
    let t = 2;
    for (const o of nEdges[n]) {
      if (o === i) continue;
      const E = src.edges[o], d = dirAt(E, E.a === n, paths[o]); if (E.a !== n) { d.dx = -d.dx; d.dz = -d.dz; }
      const sn = Math.abs(me.dx * d.dz - me.dz * d.dx), cs = me.dx * d.dx + me.dz * d.dz;
      if (cs < -0.9) continue;
      const k = cs > 0.8 ? 12 : (E.width / 2) / Math.max(0.45, sn) + 3;
      t = Math.max(t, Math.min(k, 22));
    }
    return t;
  };

  for (let i = 0; i < src.edges.length; i++) {
    const e = src.edges[i];
    if (i % 200 === 199) yield;
    if (e.inner) continue;
    const P = paths[i], L = P.len;
    let ta = e.trimA >= 0 ? e.trimA : inferTrim(i, true), tb = e.trimB >= 0 ? e.trimB : inferTrim(i, false);
    // Keep a usable stretch; plain joints get a short blend so lane counts can change smoothly.
    const minB = (n: number) => (nEdges[n].length >= 2 ? 2.5 : 0);
    ta = Math.max(ta, minB(e.a)); tb = Math.max(tb, minB(e.b));
    const room = L - Math.min(L, Math.max(2, L * 0.3));
    if (ta + tb > room) { const k = room / (ta + tb); ta *= k; tb *= k; }
    const mk = (dir: 1 | -1) => {
      const spec = dir === 1 ? e.fwd : e.bwd;
      if (!spec.length) return null;
      const path = dir === 1 ? P : reversePath(P);
      const s0 = dir === 1 ? ta : tb, s1 = L - (dir === 1 ? tb : ta);
      const to = dir === 1 ? e.b : e.a, from = dir === 1 ? e.a : e.b;
      const jn = src.nodes[to].j;
      const vmax = linkSpeed(e.speed, e);
      const seg: Seg = { id: segs.length, edge: i, dir, src: e, path, len: s1 - s0, lanes: [], from, to, j: jn >= 0 ? junctions[jn] : null, out: [], inc: [], s0, s1,
        turns: spec.map((l) => l.turns), w: 0, closed: false, fringe: false, a: at(path, s0, sample()), b: at(path, s1, sample()), twin: null };
      seg.w = e.flow * spec.length;
      segs.push(seg); nOut[from].push(seg); nIn[to].push(seg);
      (byEdge.get(i) ?? byEdge.set(i, []).get(i)!).push(seg);
      const st = dir === 1 ? e.stopB : e.stopA < 0 ? -1 : L - e.stopA;
      let back = jn >= 0 ? 1 : 0;
      if (jn >= 0 && junctions[jn].sig >= 0) back = st >= 0 ? s1 - st : 5;
      back = Math.max(0, Math.min(back, seg.len - 2, 35));
      spec.forEach((l, k) => {
        const link = newLink(links, slicePath(path, s0, s1, l.lat * dir), vmax);
        link.seg = seg; link.idx = k; link.bus = l.bus; link.stop = Math.max(0, link.len - back);
        for (const s of stopsBy.get(i) ?? []) if (s.dir === dir) {
          const q = ((dir === 1 ? s.s : L - s.s) - s0) * (link.len / Math.max(0.1, seg.len));
          if (q > 0 && q < link.len) link.holds.push({ s: q, sig: s.sig, group: s.group });
        }
        seg.lanes.push(link);
      });
      return seg;
    };
    const f = mk(1), b = mk(-1);
    if (f && b) { f.twin = b; b.twin = f; }
  }
  yield;

  // Pseudo junctions for plain joints.
  const joint = new Map<number, Junction>();
  const target = (s: Seg): [Junction | null, Seg[]] => {
    if (s.j) {
      // Walk the directed micro-graph inside the cluster.
      const out: Seg[] = [], seen = new Set([s.to]), stack = [s.to];
      while (stack.length) {
        const n = stack.pop()!;
        out.push(...nOut[n]);
        for (const ei of nEdges[n]) {
          const E = src.edges[ei];
          if (!E.inner) continue;
          const m = E.a === n ? (E.fwd.length ? E.b : -1) : E.bwd.length ? E.a : -1;
          if (m >= 0 && !seen.has(m)) { seen.add(m); stack.push(m); }
        }
      }
      return [s.j, out];
    }
    const out = nOut[s.to];
    if (!out.length) return [null, out];
    let J = joint.get(s.to);
    if (!J) { const n = src.nodes[s.to]; J = { id: junctions.length, x: n.x, y: n.y, z: n.z, sig: -1, box: false, moves: [], links: [], minor: nEdges[s.to].length === 2, built: false }; junctions.push(J); joint.set(s.to, J); }
    return [J, out];
  };

  for (const s of segs) {
    if (s.id % 300 === 299) yield;
    const [J, outs] = target(s);
    if (!J) continue;
    s.j = J;
    let cands = outs.filter((o) => o !== s.twin && o !== s).map((o) => ({ o, ang: turnAngle(s.b, o.a) }));
    const strict = cands.filter(({ o, ang }) => {
      if (s.src.roundabout && o.src.roundabout) return true;
      if (Math.abs(ang) > 2.5) return s.turns.some((t) => t & T_UTURN) ;
        // Exits lying behind the entry are not drivable.
      const rx = o.a.x - s.b.x, rz = o.a.z - s.b.z;
      const ahead = rx * s.b.dx + rz * s.b.dz, into = rx * o.a.dx + rz * o.a.dz;
      if (Math.abs(ang) < 0.6 && ahead < -6) return false;
      if (Math.abs(ang) < 2.5 && (ahead < -8 || into < -8)) return false;
      return J.id >= src.junctions.length || !src.banned(s.edge, o.edge, J.id);
    });
    if (strict.length) cands = strict; else cands = cands.filter(({ ang }) => Math.abs(ang) < 2.5);
    const straightest = cands.reduce((m, c) => Math.min(m, Math.abs(c.ang)), 9);
    for (const { o, ang } of cands) {
      const A = Math.abs(ang);
      let turn: number;
      if (cands.length === 1 && A < 0.7) turn = T_THRU;
      else if (A < 0.4 || (A === straightest && A < 0.75 && cands.filter((c) => Math.abs(c.ang) < 0.75).length === 1)) turn = T_THRU;
      else if (A < 0.75) turn = ang > 0 ? T_SLIGHT_L : T_SLIGHT_R;
      else if (A > 2.5) turn = T_UTURN;
      else turn = ang > 0 ? T_LEFT : T_RIGHT;
      addMove(s, o, turn, ang, J);
    }
    s.out.sort((p, q) => q.angle - p.angle);
    connect(s, J, links, src);
  }
  yield;

  markFringe(segs);
  return { src, segs, links, junctions, byEdge };
}

export function markFringe(segs: Seg[], leaves?: (s: Seg) => boolean, enters?: (s: Seg) => boolean) {
  // Strongly connected core: the largest component.
  const comp = components(segs);
  const cnt = new Map<number, number>();
  for (const c of comp) cnt.set(c, (cnt.get(c) ?? 0) + 1);
  let main = 0, mc = 0; for (const [c, k] of cnt) if (k > mc) { mc = k; main = c; }
  for (const s of segs) s.fringe = comp[s.id] !== main;
  if (leaves && enters) {
    // Roads that carry traffic in from or out to the edge of the map are through roads too.
    const up = new Uint8Array(segs.length), down = new Uint8Array(segs.length);
    const flood = (mark: Uint8Array, seed: (s: Seg) => boolean, step: (s: Seg) => Seg[]) => {
      const st = segs.filter(seed);
      for (const s of st) mark[s.id] = 1;
      while (st.length) for (const o of step(st.pop()!)) if (!mark[o.id]) { mark[o.id] = 1; st.push(o); }
    };
    flood(up, (s) => !s.fringe || enters(s), (s) => s.out.map((m) => m.to));
    flood(down, (s) => !s.fringe || leaves(s), (s) => s.inc.map((m) => m.from));
    for (const s of segs) if (up[s.id] && down[s.id]) s.fringe = false;
  }
  for (const s of segs) for (const m of s.out) if (m.to.fringe && !s.fringe) m.w *= 0.02;
}

export function addMove(s: Seg, o: Seg, turn: number, angle: number, j: Junction): Move {
  const tf = turn === T_THRU ? (o.src.name && o.src.name === s.src.name ? 3 : 2.2) : turn >= T_SLIGHT_L && turn !== T_UTURN ? 1 : turn === T_UTURN ? 0.02 : 0.6;
  const mv: Move = {
    from: s, to: o, turn, angle, j, links: [],
    w: tf * Math.max(20, o.w) * (o.src.rank + 1 < s.src.rank ? 0.4 : 1),
    prio: (s.src.roundabout ? 100 : 0) + s.src.rank * 10 + (s.src.link ? -8 : 0) + (turn === T_THRU ? 6 : turn === T_LEFT || turn === T_SLIGHT_L ? 3 : 0),
  };
  s.out.push(mv); o.inc.push(mv); j.moves.push(mv);
  return mv;
}
export const linkSpeed = (kmh: number, e: SrcEdge) => Math.max(5, (kmh / 3.6) * e.speedK * (e.rank < 2 ? 0.75 : 0.95));
export function turnSpeed(v: number, len: number, ang: number, minor: boolean) {
  if (ang > 0.15 && !minor) return Math.min(v, Math.max(4.5, Math.sqrt(3.2 * Math.max(5, len / ang))));
  if (minor && ang > 0.3) return Math.min(v, Math.max(5, Math.sqrt(3 * Math.max(8, len / ang))));
  return v;
}
export function addConn(links: Link[], m: Move, A: Link, B: Link, path: Path): Link {
  const l = newLink(links, path, turnSpeed(Math.min(A.vmax, B.vmax), path.len, Math.abs(m.angle), m.j.minor));
  l.mv = m; l.idx = B.idx; l.prev.push(A); l.next.push(B); A.next.push(l); B.prev.push(l);
  m.links.push(l); m.j.links.push(l);
  return l;
}

function components(segs: Seg[]): Int32Array {
  const n = segs.length, idx = new Int32Array(n).fill(-1), low = new Int32Array(n), comp = new Int32Array(n).fill(-1), on = new Uint8Array(n);
  const st: number[] = []; let t = 0, c = 0;
  for (let r = 0; r < n; r++) {
    if (idx[r] >= 0) continue;
    const work: [number, number][] = [[r, 0]];
    idx[r] = low[r] = t++; st.push(r); on[r] = 1;
    while (work.length) {
      const top = work[work.length - 1], v = top[0], out = segs[v].out;
      if (top[1] < out.length) {
        const w = out[top[1]++].to.id;
        if (idx[w] < 0) { idx[w] = low[w] = t++; st.push(w); on[w] = 1; work.push([w, 0]); }
        else if (on[w]) low[v] = Math.min(low[v], idx[w]);
      } else {
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low[p] = Math.min(low[p], low[v]); }
        if (low[v] === idx[v]) { let w; do { w = st.pop()!; on[w] = 0; comp[w] = c; } while (w !== v); c++; }
      }
    }
  }
  return comp;
}

const side = (t: number) => (t === T_LEFT || t === T_SLIGHT_L ? 1 : t === T_THRU ? 0 : -1);

function connect(s: Seg, J: Junction, links: Link[], src: Source) {
  const n = s.lanes.length, M = s.out;
  if (!M.length) return;
  let sets: number[][] = M.map(() => []);
  const all = Array.from({ length: n }, (_, i) => i);
  if (M.length === 1) sets[0] = all;
  else {
    if (s.turns.every((t) => t)) {
      sets = M.map((m) => all.filter((i) => {
        const t = s.turns[i];
        return (t & m.turn) || (m.turn === T_SLIGHT_L && (t & T_LEFT)) || (m.turn === T_SLIGHT_R && (t & T_RIGHT)) || (m.turn === T_UTURN && (t & T_RIGHT));
      }));
    }
    if (sets.some((q) => !q.length) || all.some((i) => !sets.some((q) => q.includes(i)))) sets = infer(M, n);
  }
  // Two exits in the same nominal direction share lanes: split them left/right.
  for (let a = 0; a + 1 < M.length; a++) {
    const A = sets[a], B = sets[a + 1];
    if (A.length > 1 && A[0] === B[0] && A.length === B.length && side(M[a].turn) === side(M[a + 1].turn)) {
      const ma = Math.min(A.length, M[a].to.lanes.length), mb = Math.min(A.length, M[a + 1].to.lanes.length);
      if (ma < A.length) sets[a] = A.slice(0, ma);
      if (mb < B.length) sets[a + 1] = B.slice(B.length - mb);
    }
  }
  M.forEach((m, k) => {
    const src0 = sets[k], dst = m.to.lanes.length;
    let from = src0;
    const sd = side(m.turn);
    const forkRight = M.length > 1 && k > 0 && M[0].turn !== T_LEFT && sd >= 0 && Math.abs(M[k - 1].angle - m.angle) < 0.8;
    if (from.length > dst) {
      // Let the excess lanes merge in, except on busy arterials where we keep it tidy.
      from = forkRight || sd < 0 ? from.slice(from.length - dst) : from.slice(0, dst);
      const orphan = src0.filter((i) => !from.includes(i) && !sets.some((q, o) => o !== k && q.includes(i)));
      from = [...from, ...orphan].sort((p, q) => p - q);
    }
    const used = from.length;
    const off = used < dst && (sd < 0 || forkRight) ? dst - used : 0;
    from.forEach((i, q) => {
      let d = off + q;
      if (used > dst) d = forkRight || sd < 0 ? Math.max(0, dst - (used - q)) : Math.min(dst - 1, q);
      d = Math.max(0, Math.min(dst - 1, d));
      const A = s.lanes[i], B = m.to.lanes[d];
      const pa = at(A.path, A.len, sample()), pb = at(B.path, 0, sample());
      const path = curvePath(pa, pb);
      const l = addConn(links, m, A, B, path);
      if (J.sig >= 0) l.group = src.signals[J.sig]?.group(s.edge, m.turn === T_UTURN ? T_RIGHT : m.turn) ?? -1;
      m.links.push(l); J.links.push(l);
    });
  });
  for (const l of s.lanes) for (const c of l.next) c.sibs = l.next;
}

function infer(M: Move[], n: number): number[][] {
  const all = Array.from({ length: n }, (_, i) => i);
  if (n === 1) return M.map(() => [0]);
  const thru = M.map((m, i) => (m.turn === T_THRU ? i : -1)).filter((i) => i >= 0);
  if (!thru.length) {
    // Split lanes proportionally across exits.
    return M.map((_, i) => {
      if (M.length === 2) { const a = Math.ceil(n / 2); return i === 0 ? all.slice(0, a) : all.slice(n - a); }
      const lo = Math.floor((i * n) / M.length), hi = Math.max(lo + 1, Math.floor(((i + 1) * n) / M.length));
      return all.slice(lo, hi);
    });
  }
  const hasL = thru[0] > 0, hasR = thru[thru.length - 1] < M.length - 1;
  const first = thru[0], mainM = M[thru.reduce((b, i) => (M[i].w > M[b].w ? i : b), first)];
  const wide = n - mainM.to.lanes.length;
  return M.map((m, i) => {
    if (m.turn === T_THRU) {
      if (n >= 4 || wide >= 1) { const lo = hasL && wide >= 1 && n > 3 ? 1 : 0; const hi = hasR && n - lo > 2 ? n - 1 : n; return all.slice(lo, hi); }
      return all;
    }
    const cnt = n >= 5 && !m.to.src.link ? 2 : m.to.lanes.length >= 3 && n >= 4 ? 2 : 1;
    return i < first ? all.slice(0, cnt) : all.slice(n - cnt);
  });
}

export function finish({ src, segs, links, junctions, byEdge }: Parts): Net {
  const C = 128, grid = new Map<number, Seg[]>(), K = (i: number, j: number) => (i + 1024) * 4096 + j + 1024;
  const q = sample();
  for (const s of segs) {
    let last = -1;
    const steps = Math.ceil(s.path.len / 60);
    for (let i = 0; i <= steps; i++) {
      at(s.path, (s.path.len * i) / steps, q);
      const k = K(Math.floor(q.x / C), Math.floor(q.z / C));
      if (k === last) continue; last = k;
      const c = grid.get(k); if (c) { if (c[c.length - 1] !== s && !c.includes(s)) c.push(s); } else grid.set(k, [s]);
    }
  }
  const mark = new Int32Array(segs.length); let gen = 0;
  return {
    src, segs, links, junctions, byEdge,
    segsNear(x, z, r) {
      gen++; const out: Seg[] = [];
      const i0 = Math.floor((x - r) / C), i1 = Math.floor((x + r) / C), j0 = Math.floor((z - r) / C), j1 = Math.floor((z + r) / C);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = Math.max(0, Math.abs(x - (i + 0.5) * C) - C / 2), dz = Math.max(0, Math.abs(z - (j + 0.5) * C) - C / 2);
        if (dx * dx + dz * dz > r * r) continue;
        for (const s of grid.get(K(i, j)) ?? []) if (mark[s.id] !== gen) { mark[s.id] = gen; out.push(s); }
      }
      return out;
    },
  };
}

const EXT = 8;
/** Compute connector conflicts for a junction on first use. */
export function conflictsOf(c: Link): Conflict[] {
  if (!c.conf) buildConflicts(c.mv!.j);
  return c.conf!;
}
function buildConflicts(J: Junction) {
  const e = sample(), f = sample();
  const L = J.links;
  const S = L.map((l) => {
    l.conf = [];
    const P0 = l.prev[0].path, P2 = l.next[0].path;
    const pre = J.minor ? Math.min(12, P0.len) : 0, ext = Math.min(J.minor ? 12 : EXT, P2.len);
    const n = Math.max(3, Math.ceil((l.len + ext + pre) / 1.5)), a = new Float64Array((n + 1) * 3), q0 = sample(), q = sample(), q2 = sample();
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i <= n; i++) {
      const s = -pre + ((pre + l.len + ext) * i) / n, m = s < 0 ? at(P0, P0.len + s, q0) : s <= l.len ? at(l.path, s, q) : at(P2, s - l.len, q2);
      a[i * 3] = m.x; a[i * 3 + 1] = m.z; a[i * 3 + 2] = s;
      x0 = Math.min(x0, m.x); x1 = Math.max(x1, m.x); z0 = Math.min(z0, m.z); z1 = Math.max(z1, m.z);
    }
    return { a, x0, x1, z0, z1 };
  });
  for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
    const A = L[i], B = L[k], P = S[i], Q = S[k];
    const merge = A.next[0] === B.next[0];
    if (A.prev[0] === B.prev[0]) {
      // Diverging siblings stay coupled for as long as their lanes overlap.
      for (let d = 0; d < 20; d += 2) {
        if (d <= A.len) at(A.path, d, e); else at(A.next[0].path, d - A.len, e);
        if (d <= B.len) at(B.path, d, f); else at(B.next[0].path, d - B.len, f);
        if (Math.hypot(e.x - f.x, e.z - f.z) > 2.7) break;
        A.diverge = Math.max(A.diverge, d); B.diverge = Math.max(B.diverge, d);
      }
      continue;
    }
    if ((merge || A.next[0].seg === B.next[0].seg) && Math.abs(P.a[0] - Q.a[0]) < 60 && Math.abs(P.a[1] - Q.a[1]) < 60) findZip(A, B);
    if (P.x0 > Q.x1 + 2.5 || Q.x0 > P.x1 + 2.5 || P.z0 > Q.z1 + 2.5 || Q.z0 > P.z1 + 2.5) continue;
    // Neighbours from one approach only clash when paths really converge or cross.
    const startGap = Math.hypot(P.a[0] - Q.a[0], P.a[1] - Q.a[1]), R = Math.min(2.4, Math.max(1.2, startGap * 0.72)), R2 = R * R;
    let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
    const pa = P.a, pb = Q.a;
    const endGap = Math.hypot(pa[pa.length - 3] - pb[pb.length - 3], pa[pa.length - 2] - pb[pb.length - 2]);
    const T2 = !merge && A.next[0].seg === B.next[0].seg ? Math.min(R2, (endGap * 0.72) ** 2) : R2;
    for (let u = 0; u < pa.length; u += 3) for (let v = 0; v < pb.length; v += 3) {
      const dx = pa[u] - pb[v], dz = pa[u + 1] - pb[v + 1];
      if (dx * dx + dz * dz < T2) {
        if (!merge && pa[u + 2] > A.len && pb[v + 2] > B.len) continue;
        if (!merge && (pa[u + 2] < 0 || pb[v + 2] < 0)) continue;
        if (pa[u + 2] < a0) a0 = pa[u + 2]; if (pa[u + 2] > a1) a1 = pa[u + 2];
        if (pb[v + 2] < b0) b0 = pb[v + 2]; if (pb[v + 2] > b1) b1 = pb[v + 2];
      }
    }
    if (a1 < 0) { if (!merge) continue; a0 = a1 = A.len; b0 = b1 = B.len; }
    if (!merge) { A.reach = Math.max(A.reach, a1 - A.len + 1); B.reach = Math.max(B.reach, b1 - B.len + 1); }
    A.conf!.push({ o: B, s0: a0, s1: a1, o1: b1, merge });
    B.conf!.push({ o: A, s0: b0, s1: b1, o1: a1, merge });
  }
  // Hold queues back where another movement sweeps across the mouth of a lane.
  for (let i = 0; i < L.length; i++) {
    const A = L[i], lane = A.prev[0];
    if (J.minor || lane.len < 12) continue;
    for (let k = 0; k < L.length; k++) {
      const B = L[k], Q = S[k];
      if (B.prev[0] === lane) continue;
      at(lane.path, Math.max(0, lane.stop - 2), e);
      if (e.x < Q.x0 - 2 || e.x > Q.x1 + 2 || e.z < Q.z0 - 2 || e.z > Q.z1 + 2) continue;
      for (let back = 0; back <= 14; back += 2) {
        let hit = false;
        for (let d = 0.5; d < 5 && !hit; d += 2) {
          at(lane.path, Math.max(0, lane.stop - back - d), e);
          for (let u = 0; u < Q.a.length && !hit; u += 3) if (Q.a[u + 2] <= B.len && (Q.a[u] - e.x) ** 2 + (Q.a[u + 2] - e.z) ** 2 < 4.4) hit = true;
        }
        if (!hit) { lane.stop = Math.max(4, lane.stop - back); break; }
      }
    }
  }
  J.built = true;
}

/** A stretch where two approach lanes from different roads overlap before they merge. */
export interface Zip { o: Link; /** offset: s on o = s on this + k */ k: number; /** where the overlap starts on this lane */ s0: number }

/** Find overlapping approaches into connector c's junction (computed with its conflicts). */
export function zipsOf(l: Link): Zip[] | null {
  if (!l.zips) {
    const c = l.next[0];
    if (c) conflictsOf(c);
    l.zips ??= [];
  }
  return l.zips.length ? l.zips : null;
}
function findZip(A: Link, B: Link) {
  const la = A.prev[0], lb = B.prev[0];
  if ((la.seg === lb.seg && A.next[0] !== B.next[0]) || la.zips?.some((z) => z.o === lb)) return;
  const e = sample(), f = sample();
  at(la.path, la.len, e); at(lb.path, lb.len, f);
  if (e.dx * f.dx + e.dz * f.dz < 0.8 || Math.abs(e.y - f.y) > 3) return;
  // Align the two lanes by projecting the end of the one that finishes first.
  let k = project(lb.path, e.x, e.z).s - la.len;
  if (k + la.len > lb.len - 0.5) k = lb.len - project(la.path, f.x, f.z).s;
  let s0 = Infinity;
  const top = Math.min(la.len, lb.len - k), bot = Math.max(0, -k, top - 120);
  for (let s = top; s >= bot; s -= 3) {
    at(la.path, s, e); at(lb.path, s + k, f);
    if ((e.x - f.x) ** 2 + (e.z - f.z) ** 2 > 2.8 * 2.8) break;
    s0 = s;
  }
  if (s0 === Infinity || top - s0 < 3) return;
  if (la.seg === lb.seg && s0 - bot < 4) return; // narrow lanes side by side
  (la.zips ??= []).push({ o: lb, k, s0 });
  (lb.zips ??= []).push({ o: la, k: -k, s0: s0 + k });
}

/** Take a lane out of use where opposing carriageways overlap in the source data. */
export function* retireClashes(segs: Seg[], near: Net['segsNear']): Generator<void, number> {
  const q = sample(), gone = new Set<Link>();
  const live = (s: Seg) => s.lanes.filter((l) => !gone.has(l)).length;
  let n = 0;
  for (const s of segs) {
    if (++n % 200 === 0) yield;
    if (s.len < 20) continue;
    const l = s.lanes[s.lanes.length - 1];
    if (gone.has(l)) continue;
    const mid = at(s.path, (s.s0 + s.s1) / 2, sample());
    for (const o of near(mid.x, mid.z, s.len / 2 + 10)) {
      if (o === s || o === s.twin || o.len < 20 || Math.abs(o.a.y - s.a.y) > 15) continue;
      if (o.a.dx * s.a.dx + o.a.dz * s.a.dz > -0.5 && o.b.dx * s.b.dx + o.b.dz * s.b.dz > -0.5) continue;
      const m = o.lanes[o.lanes.length - 1];
      if (gone.has(m)) continue;
      let run = 0;
      for (let d = 5; d < l.len - 5 && run < 3; d += 6) {
        at(l.path, d, q);
        const p = project(m.path, q.x, q.z);
        run = p.d < 1.9 && p.s > 2 && p.s < m.len - 2 && Math.abs(p.y - q.y) < 2.5 ? run + 1 : 0;
      }
      if (run < 3) continue;
      const a = live(s), b = live(o);
      if (Math.max(a, b) < 2) continue;
      const drop = a >= b ? l : m;
      gone.add(drop);
      if (drop === l) break;
    }
  }
  for (const l of gone) retireLane(l);
  return gone.size;
}

export function retireLane(l: Link) {
  const cut = (c: Link) => {
    const from = c.prev[0], to = c.next[0], mv = c.mv!;
    from.next = from.next.filter((x) => x !== c); to.prev = to.prev.filter((x) => x !== c);
    for (const x of from.next) x.sibs = from.next;
    mv.links = mv.links.filter((x) => x !== c); mv.j.links = mv.j.links.filter((x) => x !== c);
    if (!mv.links.length) { mv.from.out = mv.from.out.filter((x) => x !== mv); mv.to.inc = mv.to.inc.filter((x) => x !== mv); mv.j.moves = mv.j.moves.filter((x) => x !== mv); }
    c.closed = true;
  };
  [...l.next].forEach(cut); [...l.prev].forEach(cut);
  l.retired = true; l.closed = true;
}
