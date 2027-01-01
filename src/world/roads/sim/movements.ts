// Shared rules for which movements exist through a junction and how lanes map onto them.
import { clamp, wrapAngle } from '../kit/geom';
import type { Junction, LaneSpec, RoadData, RoadEdge, RoadKind, Turn } from '../kit/types';

export const RANK: Record<RoadKind, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, minor: 1, service: 0 };

export interface Movement {
  from: number; // arm index
  to: number;
  /** signed turn angle, +left */
  angle: number;
  turn: Turn;
}

export const armIn = (d: Pick<RoadData, 'edges'>, j: Junction, i: number) => { const a = j.arms[i], e = d.edges[a.edge]; return a.atA ? e.bwd : e.fwd; };
export const armOut = (d: Pick<RoadData, 'edges'>, j: Junction, i: number) => { const a = j.arms[i], e = d.edges[a.edge]; return a.atA ? e.fwd : e.bwd; };

export function classifyTurn(angle: number): Turn {
  const a = Math.abs(angle);
  if (a < 0.5) return 'through';
  if (a > 2.6) return 'uturn';
  if (a < 0.9) return angle > 0 ? 'slightLeft' : 'slightRight';
  return angle > 0 ? 'left' : 'right';
}
/** -1 right, 0 through, 1 left, 2 uturn */
export function turnSide(t: Turn): -1 | 0 | 1 | 2 {
  switch (t) {
    case 'left': case 'slightLeft': return 1;
    case 'right': case 'slightRight': return -1;
    case 'uturn': return 2;
    case 'through': case 'mergeLeft': case 'mergeRight': return 0;
    default: { const never: never = t; return never; }
  }
}

/** Which arm pairs are topologically connected through the inner edges of a cluster. */
export function reachableExits(d: Pick<RoadData, 'edges' | 'nodes'>, j: Junction, from: number): Set<number> | null {
  if (!j.inner.length) return null;
  const inner = j.inner.map((i) => d.edges[i]);
  const a = j.arms[from], e = d.edges[a.edge];
  const start = a.atA ? e.a : e.b, seen = new Set([start]), q = [start];
  while (q.length) {
    const n = q.pop()!;
    for (const ie of inner) {
      const o = ie.a === n ? ie.b : ie.b === n && !ie.oneway ? ie.a : -1;
      if (o >= 0 && !seen.has(o)) { seen.add(o); q.push(o); }
    }
  }
  const out = new Set<number>();
  j.arms.forEach((b, i) => { const f = d.edges[b.edge]; if (seen.has(b.atA ? f.a : f.b)) out.add(i); });
  return out;
}

const isOpposite = (e: RoadEdge, f: RoadEdge) => e.twin === f.id || f.twin === e.id || (e.oneway && f.oneway && !!e.name && e.name === f.name);

/** Legal movements inside a junction. Uses baked `exits` when present. */
export function junctionMovements(d: Pick<RoadData, 'edges' | 'nodes' | 'banned'>, j: Junction, banned = banSet(d), compute = false): Movement[] {
  const out: Movement[] = [];
  for (let i = 0; i < j.arms.length; i++) {
    if (!armIn(d, j, i).length) continue;
    const a = j.arms[i], e = d.edges[a.edge];
    const cand: Movement[] = [];
    for (let k = 0; k < j.arms.length; k++) {
      if (k === i || !armOut(d, j, k).length) continue;
      const b = j.arms[k], f = d.edges[b.edge];
      const angle = wrapAngle(b.heading - (a.heading + Math.PI));
      let turn = classifyTurn(angle);
      if (Math.abs(angle) > 1.9 && isOpposite(e, f)) turn = 'uturn';
      cand.push({ from: i, to: k, angle, turn });
    }
    let keep: Movement[];
    if (a.exits && !compute) keep = cand.filter((m) => a.exits!.includes(m.to));
    else {
      const reach = reachableExits(d, j, i);
      keep = cand.filter((m) => {
        const b = j.arms[m.to], f = d.edges[b.edge];
        if (reach && !reach.has(m.to)) return false;
        if (banned.has(e.id * 1e6 + f.id)) return false;
        if (m.turn === 'uturn' || Math.abs(m.angle) > 2.4) return false;
        // never enter a left-turn slip against its purpose from across the major road
        if (f.slip && Math.abs(m.angle) > 1 && !e.slip) return false;
        if (j.kind === 'merge' && Math.abs(m.angle) > 1.2) return false;
        return true;
      });
      if (!keep.length) {
        const ok = cand.filter((m) => (!reach || reach.has(m.to)) && !banned.has(e.id * 1e6 + j.arms[m.to].edge));
        const pool = ok.length ? ok : cand.filter((m) => !reach || reach.has(m.to));
        pool.sort((p, q) => Math.abs(p.angle) - Math.abs(q.angle));
        if (pool[0] && (Math.abs(pool[0].angle) < 2.7 || e.kind === 'service' || !e.oneway || f0(d, j, pool[0]).oneway)) keep = [pool[0]];
      } else {
        // drop implausible hairpins onto service roads when better options exist
        keep.sort((p, q) => Math.abs(p.angle) - Math.abs(q.angle));
      }
    }
    // normalise turn labels relative to this approach
    let best: Movement | null = null;
    const score = (m: Movement) => { const f = f0(d, j, m); return Math.abs(m.angle) + (f.slip && !e.slip ? 0.6 : 0) + (!e.link && f.link ? 0.35 : 0) + (f.name && f.name === e.name ? -0.15 : 0); };
    for (const m of keep) if (m.turn !== 'uturn' && (!best || score(m) < score(best))) best = m;
    if (best && j.kind !== 'roundabout') {
      const be = d.edges[j.arms[best.to].edge];
      if ((Math.abs(best.angle) < 0.85 || (be.name && be.name === e.name && Math.abs(best.angle) < 1.3 && !keep.some((m) => m.turn === 'through'))) && Math.abs(best.angle) < 1.7) best.turn = 'through';
      let throughs = 0;
      for (const m of keep) if (m !== best && m.turn === 'through') {
        const f = d.edges[j.arms[m.to].edge];
        if (Math.abs(m.angle - best.angle) > 0.12 || f.slip || (j.kind === 'merge' && throughs >= 0 && f.link !== be.link) || j.kind === 'merge') m.turn = m.angle > best.angle ? 'slightLeft' : 'slightRight';
        throughs++;
      }
    }
    if (j.kind === 'merge' && best) {
      const be = d.edges[j.arms[best.to].edge];
      const joining = j.arms.some((_, k) => k !== i && armIn(d, j, k).length);
      if (joining && e.link && !be.link && best.turn !== 'uturn') {
        const other = j.arms.findIndex((_, k) => k !== i && armIn(d, j, k).length);
        // Outward headings rotated CCW lie to the driver's right.
        best.turn = wrapAngle(j.arms[other].heading - a.heading) > 0 ? 'mergeRight' : 'mergeLeft';
      }
    }
    out.push(...keep);
  }
  return out;
}
const f0 = (d: Pick<RoadData, 'edges'>, j: Junction, m: Movement) => d.edges[j.arms[m.to].edge];

export const banSet = (d: Pick<RoadData, 'banned'>) => new Set(d.banned.map(([a, b]) => a * 1e6 + b));

/** Infer lane arrows for one approach. `moves` are that approach's movements. */
export function inferTurns(lanes: number, moves: { side: number; cap: number; major: boolean }[], signalised: boolean): Turn[][] {
  const res: Turn[][] = Array.from({ length: lanes }, () => []);
  const cap = (s: number) => Math.max(0, ...moves.filter((m) => m.side === s).map((m) => m.cap));
  const L = cap(1), R = cap(-1), S = cap(0);
  const majorR = moves.some((m) => m.side === -1 && m.major), majorL = moves.some((m) => m.side === 1 && m.major);
  if (!S) {
    if (L && R) {
      if (lanes === 1) return [['left', 'right']];
      let nl = clamp(Math.round((lanes * L) / (L + R)), 1, lanes - 1);
      nl = Math.min(nl, Math.max(1, L), lanes - 1);
      nl = Math.max(nl, lanes - Math.max(1, R), 1);
      if (nl >= lanes) nl = lanes - 1;
      for (let i = 0; i < lanes; i++) { if (i < nl) res[i].push('left'); else res[i].push('right'); }
      if (lanes >= 3 && L > nl && L >= R) res[nl].unshift('left');
      return res;
    }
    return res.map(() => [L ? 'left' : R ? 'right' : moves.some((m) => m.side === 2) ? 'uturn' : 'through']);
  }
  let nr = 0;
  if (L) res[0].push('left');
  if (R && majorR && lanes >= 3) nr = clamp(lanes >= 6 && R >= 2 && signalised ? 2 : 1, 1, R);
  if (R && !majorR && lanes >= 6 && R >= 2 && signalised) nr = 1;
  for (let i = 0; i < lanes - nr; i++) res[i].push('through');
  if (L && majorL && signalised && lanes >= 5 && L >= 2 && S < lanes - nr) res[1].unshift('left');
  if (R) for (let i = lanes - Math.max(1, nr); i < lanes; i++) res[i].push('right');
  return res;
}

export interface LaneLink { from: number; to: number; move: Movement }

/** Assign lanes of one approach to its movements. Every movement and every lane gets at least one link. */
export function assignLanes(d: Pick<RoadData, 'edges'>, j: Junction, from: number, moves: Movement[]): LaneLink[] {
  const lanes = armIn(d, j, from), n = lanes.length;
  if (!n || !moves.length) return [];
  const out: LaneLink[] = [];
  const minorMove = (m: Movement) => { const f = d.edges[j.arms[m.to].edge]; return f.kind === 'service' || f.restricted; };
  const e = d.edges[j.arms[from].edge];
  // order left -> right
  const sorted = [...moves].sort((p, q) => q.angle - p.angle);
  for (const m of sorted) {
    const side = turnSide(m.turn), dst = armOut(d, j, m.to), k = dst.length;
    const minor = minorMove(m) && e.kind !== 'service' && sorted.length > 1;
    let src: number[] = [];
    lanes.forEach((l, i) => { if (l.turns.includes(m.turn)) src.push(i); });
    const exact = src.length > 0;
    if (!src.length || side === 0) {
      src = [];
      lanes.forEach((l: LaneSpec, i) => { if (l.turns.some((t) => turnSide(t) === side && !(t === 'slightLeft' && side === 1 && sorted.some((o) => o.turn === 'left') && !l.turns.includes('left') && m.turn === 'left'))) src.push(i); });
    }
    if (exact && side !== 0) { const ex: number[] = []; lanes.forEach((l, i) => { if (l.turns.includes(m.turn)) ex.push(i); }); if (sorted.filter((o) => turnSide(o.turn) === side).length > 1) src = ex; }
    if (!src.length) {
      if (side === 1) src = [0];
      else if (side === 0) {
        const all = lanes.map((_, i) => i).filter((i) => !lanes[i].turns.every((t) => t === 'left' || t === 'right' || t === 'uturn'));
        src = all.length ? all : lanes.map((_, i) => i);
      } else src = [n - 1];
    }
    if (minor && side !== 0) src = [side === 1 ? 0 : n - 1];
    if (side === 0 && j.kind === 'merge') src = lanes.map((_, i) => i);
    // bus lanes at the left feed the through movement only once
    let use = src;
    let off = 0;
    if (use.length > k) {
      if (side === 1) use = use.slice(0, k);
      else if (side === 0) {
        // keep right alignment when a lane is dropped on the left only for merges; otherwise keep all
      } else use = use.slice(use.length - k);
    }
    if (moves.length === 1 && j.kind !== 'merge') use = side === 0 ? lanes.map((_, i) => i) : use;
    if ((side === -1 || side === 2) && k > use.length) off = k - use.length;
    if (side === 0 && k > use.length) {
      const rightAlign = sorted.some((o) => o !== m && turnSide(o.turn) !== -1 && o.angle > m.angle) || (j.kind === 'merge' && m.turn === 'through' && fromMergesLeftOnly(d, j, from)) || m.turn === 'mergeLeft';
      if (rightAlign) off = k - use.length;
      else if (m.turn !== 'mergeRight' && moves.length === 1) off = 0;
    }
    if (side === 0 && use.length > k) {
      const left = moves.some((o) => turnSide(o.turn) === 1);
      for (let q = 0; q < use.length; q++) {
        const t = left ? k - 1 - Math.min(k - 1, use.length - 1 - q) : Math.min(k - 1, q);
        out.push({ from: use[q], to: clamp(t, 0, k - 1), move: m });
      }
      continue;
    }
    use.forEach((s, q) => out.push({ from: s, to: clamp(off + q, 0, k - 1), move: m }));
  }
  // lanes left without any exit join the nearest assigned movement
  for (let i = 0; i < n; i++) {
    if (out.some((l) => l.from === i)) continue;
    const near = out.reduce((p, q) => (Math.abs(q.from - i) < Math.abs(p.from - i) ? q : p));
    const k = armOut(d, j, near.move.to).length;
    out.push({ from: i, to: clamp(near.to + (i - near.from), 0, k - 1), move: near.move });
  }
  return out;
}

/** True when another approach merges from the left of this one. */
function fromMergesLeftOnly(d: Pick<RoadData, 'edges'>, j: Junction, from: number) {
  return j.arms.some((o, k) => k !== from && armIn(d, j, k).length && d.edges[o.edge].link && wrapAngle(o.heading - j.arms[from].heading) > 0);
}
