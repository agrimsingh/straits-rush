// Purpose-built test courses for handling playtests.
import { headingOf, wrapAngle, type KartWorld, type Pose, type SurfaceKind, type TrackProbe } from '../../../src/sim/kart/types';

/** wall: barrier on the edge. verge: 3.5 m of grass then a barrier. drop: open edge. open: endless grass. */
export type Edge = 'wall' | 'verge' | 'drop' | 'open';
export interface Seg {
  /** Straight length in metres, used when `deg` is absent. */
  len?: number;
  /** Turn in degrees, + = left. */
  deg?: number;
  r?: number;
  edge?: Edge;
  edgeL?: Edge;
  edgeR?: Edge;
  /** Total road width. */
  width?: number;
  /** Height change over the segment. */
  rise?: number;
  /** Ramp at the start of a straight: ramp followed by an optional gap and a drop in level. */
  ramp?: { len: number; height: number; launch: number; gap?: number; dropTo?: number };
}
interface Node {
  x: number; y: number; z: number; h: number; hw: number;
  eL: Edge; eR: Edge; solid: boolean; ramp: boolean; launch: number; slope: number;
}
export interface Course {
  name: string;
  world: KartWorld;
  length: number;
  closed: boolean;
  finish: number;
  start: Pose;
  corners: number;
}

const VERGE = 3.5;

export function buildCourse(name: string, segs: Seg[], o: { width?: number; edge?: Edge; closed?: boolean; y?: number } = {}): Course {
  const nodes: Node[] = [];
  let x = 0, z = 0, y = o.y ?? 0, h = 0;
  const add = (seg: Seg, extra: Partial<Node> = {}) => {
    const e = seg.edge ?? o.edge ?? 'verge';
    nodes.push({ x, y, z, h, hw: (seg.width ?? o.width ?? 18) / 2, eL: seg.edgeL ?? e, eR: seg.edgeR ?? e, solid: true, ramp: false, launch: 0, slope: 0, ...extra });
  };
  const step = (d: number, dh = 0) => {
    const m = h + dh / 2;
    x -= Math.sin(m) * d;
    z -= Math.cos(m) * d;
    h += dh;
  };
  for (const s of segs) {
    if (s.ramp) {
      const r = s.ramp;
      const y0 = y;
      for (let i = 0; i < r.len; i++) {
        y = y0 + (r.height * i) / r.len;
        add(s, { ramp: true, launch: r.launch, slope: r.height / r.len, y: y0 + (r.height * i) / r.len });
        step(1);
      }
      y = y0 - (r.dropTo ?? 0);
      const gap = r.gap ?? 0;
      const rest = Math.round(s.len ?? 100);
      for (let i = 0; i < rest; i++) {
        add(s, { solid: i >= gap });
        step(1);
      }
      continue;
    }
    const turn = ((s.deg ?? 0) * Math.PI) / 180;
    const len = s.deg ? Math.abs(turn) * (s.r ?? 30) : (s.len ?? 0);
    const n = Math.max(1, Math.round(len));
    const d = len / n;
    for (let i = 0; i < n; i++) {
      add(s, { slope: (s.rise ?? 0) / len });
      step(d, turn / n);
      y += (s.rise ?? 0) / n;
    }
  }
  const closed = !!o.closed;
  if (!closed) add(segs[segs.length - 1]);
  const N = nodes.length;
  const S = [0];
  const segLen: number[] = [];
  const count = closed ? N : N - 1;
  // Spread any closing error along the loop.
  if (closed) {
    let L0 = 0;
    for (let i = 1; i < N; i++) L0 += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z);
    let acc = 0;
    const orig = nodes.map((n) => ({ x: n.x, z: n.z, y: n.y }));
    for (let i = 0; i < N; i++) {
      if (i) acc += Math.hypot(orig[i].x - orig[i - 1].x, orig[i].z - orig[i - 1].z);
      const f = acc / L0;
      nodes[i].x -= x * f;
      nodes[i].z -= z * f;
      nodes[i].y -= (y - (o.y ?? 0)) * f;
    }
  }
  for (let i = 0; i < count; i++) {
    const a = nodes[i], b = nodes[(i + 1) % N];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    segLen.push(d);
    S.push(S[i] + d);
    a.h = headingOf(b.x - a.x, b.z - a.z);
  }
  if (!closed) nodes[N - 1].h = nodes[N - 2].h;
  const length = S[count];
  const dx = segLen.map((d, i) => { const b = nodes[(i + 1) % N]; return (b.x - nodes[i].x) / d; });
  const dz = segLen.map((d, i) => { const b = nodes[(i + 1) % N]; return (b.z - nodes[i].z) / d; });

  // Segment lookup, using a short local search first.
  let hint = 0;
  let near = 0, along = 0, lat = 0;
  const dist2 = (i: number, px: number, pz: number) => {
    const a = nodes[i];
    const rx = px - a.x, rz = pz - a.z;
    const t = Math.max(0, Math.min(segLen[i], rx * dx[i] + rz * dz[i]));
    const ex = rx - dx[i] * t, ez = rz - dz[i] * t;
    return ex * ex + ez * ez;
  };
  const idx = (i: number) => (closed ? ((i % count) + count) % count : Math.max(0, Math.min(count - 1, i)));
  const locate = (px: number, pz: number) => {
    let best = hint, bd = dist2(hint, px, pz);
    const tryI = (j: number) => { const i = idx(j); const d = dist2(i, px, pz); if (d < bd) { bd = d; best = i; } };
    // Walk downhill along the ribbon, in coarse then fine strides.
    const walk = () => {
      for (let guard = 0; guard < 200; guard++) {
        const b = best;
        tryI(b + 1); tryI(b - 1);
        if (best === b) { tryI(b + 6); tryI(b - 6); }
        if (best === b) return;
      }
    };
    walk();
    if (bd > 14 * 14) {
      for (let i = 0; i < count; i += 5) tryI(i);
      walk();
    }
    hint = near = best;
    const a = nodes[near];
    const rx = px - a.x, rz = pz - a.z;
    along = rx * dx[near] + rz * dz[near];
    // Left of travel (dx, dz) is (dz, -dx).
    lat = rx * dz[near] - rz * dx[near];
  };
  const find = (s: number) => {
    let lo = 0, hi = count - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (S[m] <= s) lo = m; else hi = m - 1;
    }
    return lo;
  };
  // Reported length on an open course is padded so that `(s + d) % length` never wraps early.
  const reported = closed ? length : length + 1000;
  const poseAt = (s: number, off: number): Pose => {
    if (closed) s = ((s % length) + length) % length;
    else s = Math.max(0, Math.min(length, s));
    const i = find(s);
    const a = nodes[i], b = nodes[(i + 1) % N];
    const f = Math.min(1, (s - S[i]) / segLen[i]);
    const d = f * segLen[i];
    return {
      x: a.x + dx[i] * d + dz[i] * off,
      y: b.y < a.y - 0.3 ? a.y : a.y + (b.y - a.y) * f,
      z: a.z + dz[i] * d - dx[i] * off,
      heading: wrapAngle(a.h + wrapAngle(b.h - a.h) * (f - 0.5)),
    };
  };
  const heightAt = () => {
    const a = nodes[near], b = nodes[(near + 1) % N];
    const f = Math.max(0, Math.min(1, along / segLen[near]));
    return b.y < a.y - 0.3 ? a.y + a.slope * f * segLen[near] : a.y + (b.y - a.y) * f;
  };
  const world: KartWorld = {
    killY: (o.y ?? 0) - 30,
    ground(px, py, pz, maxUp, out) {
      locate(px, pz);
      const a = nodes[near];
      if (!a.solid) return null;
      const gy = heightAt();
      if (gy > py + maxUp) return null;
      const e = lat >= 0 ? a.eL : a.eR;
      const out2 = Math.abs(lat) - a.hw;
      let surface: SurfaceKind = 'road';
      if (out2 > 0) {
        if (e === 'drop') return null;
        if (e !== 'wall') surface = 'grass';
        if (e === 'verge' && out2 > VERGE + 20) return null;
      }
      const sl = a.slope;
      const inv = 1 / Math.hypot(1, sl);
      out.y = gy;
      out.normal.x = -dx[near] * sl * inv;
      out.normal.y = inv;
      out.normal.z = -dz[near] * sl * inv;
      out.surface = surface;
      out.ramp = a.ramp;
      out.launch = a.launch;
      return out;
    },
    walls(px, _py, pz, r, out) {
      locate(px, pz);
      const a = nodes[near];
      const side = lat >= 0 ? 1 : -1;
      const e = side > 0 ? a.eL : a.eR;
      if (e !== 'wall' && e !== 'verge') return 0;
      const depth = Math.abs(lat) + r - (a.hw + (e === 'verge' ? VERGE : 0));
      if (depth <= 0) return 0;
      out[0].nx = -dz[near] * side;
      out[0].nz = dx[near] * side;
      out[0].depth = depth;
      out[0].rideable = false;
      return 1;
    },
    respawn(px, _py, pz) {
      locate(px, pz);
      let i = near;
      while (!nodes[i].solid || nodes[i].ramp) i = idx(i - 1);
      return poseAt(Math.max(5, S[i]), 0);
    },
    probe(px, _py, pz): TrackProbe {
      locate(px, pz);
      const a = nodes[near];
      const t = Math.max(0, Math.min(segLen[near], along));
      const p = poseAt(S[near] + t, 0);
      return { s: S[near] + t, length: reported, offset: lat, halfWidth: a.hw, heading: p.heading, centre: { x: p.x, y: p.y, z: p.z } };
    },
    poseAt,
  };
  return { name, world, length, closed, finish: closed ? length : length - 10, start: poseAt(closed ? 0 : 5, 0), corners: segs.filter((s) => s.deg).length };
}

const A = 90, Z = 70;
export const SCENARIOS: Record<string, (edge?: Edge) => Course> = {
  // Tight 90° street corner: 22 m centre line, 19 m road.
  corner: (edge = 'wall') => buildCourse('corner', [{ len: A }, { deg: 90, r: 22 }, { len: Z }], { width: 19, edge }),
  // Looser variant: 27 m on the centre line.
  'corner-wide': (edge = 'wall') => buildCourse('corner-wide', [{ len: A }, { deg: 90, r: 27 }, { len: Z }], { width: 19, edge }),
  's-bend': (edge = 'verge') => buildCourse('s-bend', [{ len: A }, { deg: 80, r: 32 }, { len: 15 }, { deg: -80, r: 32 }, { len: Z }], { width: 18, edge }),
  sweeper: (edge = 'verge') => buildCourse('sweeper', [{ len: A }, { deg: 115, r: 40 }, { len: Z }], { width: 18, edge }),
  jump: (edge = 'verge') => buildCourse('jump', [{ len: A }, { len: 110, ramp: { len: 10, height: 2.5, launch: 9, gap: 12 } }], { width: 20, edge }),
  'jump-ballistic': (edge = 'verge') => buildCourse('jump-ballistic', [{ len: A }, { len: 110, ramp: { len: 12, height: 3.5, launch: 0, gap: 10 } }], { width: 20, edge }),
  'jump-drop': (edge = 'verge') => buildCourse('jump-drop', [{ len: A }, { len: 110, ramp: { len: 10, height: 2, launch: 8, gap: 16, dropTo: 6 } }], { width: 20, edge, y: 10 }),
};

/** Lengthen two straights so the loop closes. */
function closeLoop(list: Seg[]): Seg[] {
  let x = 0, z = 0, h = 0;
  const dirs: { s: Seg; fx: number; fz: number }[] = [];
  for (const s of list) {
    const turn = ((s.deg ?? 0) * Math.PI) / 180;
    if (s.deg) {
      const r = (s.r ?? 30) * Math.sign(turn);
      // Chord of the arc.
      x -= r * (Math.cos(h) - Math.cos(h + turn));
      z += r * (Math.sin(h) - Math.sin(h + turn));
      h += turn;
    } else {
      const len = (s.len ?? 0) + (s.ramp?.len ?? 0);
      x -= Math.sin(h) * len;
      z -= Math.cos(h) * len;
      if (!s.ramp && !s.edge) dirs.push({ s, fx: -Math.sin(h), fz: -Math.cos(h) });
    }
  }
  let best: [Seg, number, Seg, number] | null = null;
  let cost = Infinity;
  for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
    const a = dirs[i], b = dirs[j];
    const det = a.fx * b.fz - a.fz * b.fx;
    if (Math.abs(det) < 0.5) continue;
    const u = (-x * b.fz + z * b.fx) / det;
    const v = (-a.fx * z + a.fz * x) / det;
    if ((a.s.len ?? 0) + u < 20 || (b.s.len ?? 0) + v < 20) continue;
    if (Math.abs(u) + Math.abs(v) < cost) { cost = Math.abs(u) + Math.abs(v); best = [a.s, u, b.s, v]; }
  }
  if (best) { best[0].len! += best[1]; best[2].len! += best[3]; }
  return list;
}

export type Mix = 'balanced' | 'fast' | 'technical' | 'carousel';

/** Closed loops for lap timing. Total turn is +360 degrees. */
export function buildLoop(mix: Mix = 'balanced', o: { drops?: boolean } = {}): Course {
  const dr: Edge = o.drops === false ? 'verge' : 'drop';
  const segs: Record<Mix, Seg[]> = {
    balanced: [
      { len: 100 }, { deg: 120, r: 38 }, { len: 60 }, { deg: -80, r: 30 }, { len: 20 }, { deg: 90, r: 30 },
      { len: 50 }, { deg: 90, r: 27, edge: 'wall', width: 19 }, { len: 70 },
      { deg: -80, r: 34, edge: dr }, { len: 30, edge: dr }, { deg: 90, r: 34, edge: dr }, { len: 100 },
      { len: 80, ramp: { len: 10, height: 2, launch: 8, gap: 10 }, width: 22 },
      { deg: 200, r: 32 }, { len: 60 }, { deg: -170, r: 34 }, { len: 50 }, { deg: 100, r: 32 }, { len: 70 },
    ],
    // Built so tier 3 is reachable: four very long corners on an open course.
    carousel: [
      { len: 60 }, { deg: 200, r: 46 }, { len: 70 }, { deg: -200, r: 46, edge: dr }, { len: 70 }, { deg: 200, r: 46, edge: 'wall' }, { len: 70 }, { deg: -200, r: 46 }, { len: 90 },
    ],
    fast: [
      { len: 220 }, { deg: 90, r: 55 }, { len: 150 }, { deg: 40, r: 80 }, { len: 60 }, { deg: -40, r: 80 }, { len: 80 },
      { deg: 120, r: 48 }, { len: 220 }, { deg: 100, r: 50 }, { len: 120 }, { deg: 50, r: 70 }, { len: 100 },
    ],
    technical: [
      { len: 70 }, { deg: 90, r: 28 }, { len: 35 }, { deg: -80, r: 30 }, { len: 25 }, { deg: 100, r: 30 }, { len: 45 },
      { deg: -70, r: 30 }, { len: 25 }, { deg: 140, r: 30 }, { len: 45 }, { deg: 70, r: 32 }, { len: 30 },
      { deg: -150, r: 30 }, { len: 40 }, { deg: 170, r: 30 }, { len: 50 }, { deg: 90, r: 28 }, { len: 40 },
    ],
  };
  if (mix === 'carousel') return buildCourse(mix, segs[mix], { width: 18 });
  const list = closeLoop(segs[mix].map((s) => ({ ...s })));
  return buildCourse(mix, list, { closed: true, width: 18 });
}
