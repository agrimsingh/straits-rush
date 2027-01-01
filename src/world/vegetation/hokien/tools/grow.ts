// Skeleton of a street-grown sea gutta (Planchonella obovata): one slim stem that splits into a few steep
// leaders, each carrying rising limbs that end in loose tufts of rosettes. +X faces the road.
import { Rng, add, clamp01, cross, len, madd, mix, norm, sub, type V3 } from '../../core/build';
import type { Chain, Clump, Habit, Node, Skeleton } from '../../species/hero-b/tools/grow';

const UP: V3 = [0, 1, 0];

export interface Shape {
  H: number;
  /** Crown radius toward the road, toward the wall behind and along the street. */
  R: number; back: number; along: number;
  /** Lowest foliage, height of the fork and trunk radius. */
  base: number; fork: number; tr: number;
  /** Leaders rising from the fork. */
  leaders: number;
  /** Height of the widest point as a share of the crown, and how full the top stays. */
  waist: number; taper: number;
  /** Width left at the foot of the crown. */
  foot: number;
  /** Limbs and the tufts each carries. */
  n: number; per: number;
  /** Tuft radius and its height over width. */
  cr: number; flat: number;
  /** How far the tufts of one limb spread, in tuft radii. */
  span: number;
  /** Rise of the limbs per metre of reach. */
  rise: number;
  /** Unevenness of limb lengths, share of limbs left out and metres the crown leans toward the road. */
  irreg: number; gap: number; lean: number;
  /** Share of the crown's weight that shifts toward the road. */
  lop: number;
  /** Low boughs that hang below the rest. */
  low: number;
  /** Weight of the tufts inside the shell. */
  core: number;
  /** How far the limbs of one leader gather into a lobe of their own. */
  lobe: number;
}

/** A tuft whose sprays grow along `d`, carrying `w` times its share. */
export interface Tuft extends Clump { d: V3; w: number; lobe: V3 }

export function grow(S: Shape, seed: string): Skeleton {
  const r = new Rng(seed), nodes: Node[] = [], clumps: Tuft[] = [], step = 0.25;
  const put = (p: V3, parent: number, fixed = true, clump = -1) => {
    const i = nodes.length;
    nodes.push({ p, parent, kids: [], r: 0, fixed, clump });
    if (parent >= 0) nodes[parent].kids.push(i);
    return i;
  };
  const D = S.H - S.base, ph = [r.range(0, 6), r.range(0, 6)], side = r.gauss() * 0.2;
  const shift = (y: number): V3 => { const f = clamp01(y / S.H) ** 1.4; return [S.lean * f, 0, side * f]; };
  const hz = (a: number, y = 0): V3 => [Math.cos(a), y, Math.sin(a)];
  /** Point at angle `a` and share `e` of the crown's reach. */
  const at = (y: number, a: number, e: number): V3 => {
    const c = Math.cos(a), s = Math.sin(a);
    return add(shift(y), [c * e * (c > 0 ? S.R : S.back), y, s * e * S.along]);
  };
  const prof = (t: number) => {
    t = clamp01(t);
    if (t < S.waist) return S.foot + (1 - S.foot) * Math.sin((t / S.waist) * Math.PI / 2) ** 0.8;
    const u = (t - S.waist) / (1 - S.waist);
    return Math.max(0.08, (1 - u ** S.taper) ** 0.62);
  };

  let cur = put([0, -0.4, 0], -1);
  const trunk: number[] = [cur], top = S.fork + D * 0.72;
  for (let y = 0; y <= top; y += y < 1.2 ? 0.3 : step) {
    const w = clamp01(y / 3) * 0.07;
    cur = put(add(shift(y), [Math.sin(y * 0.8 + ph[0]) * w, y, Math.cos(y * 0.65 + ph[1]) * w]), cur); trunk.push(cur);
  }
  const onTrunk = (y: number) => trunk.reduce((b, i) => (Math.abs(nodes[i].p[1] - y) < Math.abs(nodes[b].p[1] - y) ? i : b), trunk[0]);
  /** A limb that leaves outward and turns up toward its end. */
  const limb = (from: number, to: V3, bend = 0.12) => {
    const o = nodes[from].p, L = len(sub(to, o)), out = norm([to[0] - o[0], 0, to[2] - o[2]]), lat = cross(out, UP), sg = r.gauss() * 0.06;
    const c1 = madd(madd(madd(mix(o, to, 0.35), out, L * bend), UP, -L * bend * 0.3), lat, L * sg), c2 = madd(madd(mix(o, to, 0.72), UP, -L * bend * 0.2), lat, L * sg * 0.6);
    const n = Math.max(3, Math.round(L / step)), path = [from];
    let k = from, w: V3 = [0, 0, 0], vel: V3 = [0, 0, 0];
    for (let i = 1; i <= n; i++) {
      const t = i / n, A = mix(o, c1, t), B = mix(c1, c2, t), C = mix(c2, to, t);
      if (i % 3 === 1) vel = r.dir();
      w = madd(w, vel, step * 0.1);
      k = put(madd(mix(mix(A, B, t), mix(B, C, t), t), w, Math.sin(t * 3.14)), k); path.push(k);
    }
    return path;
  };
  const pick = (p: number[], t: number) => p[Math.max(0, Math.min(p.length - 1, Math.round(t * (p.length - 1))))];
  const tuft = (from: number, c: V3, rx: number, d: V3, lobe: V3, w: number, tone: number) => {
    const i = clumps.length;
    clumps.push({ c, rx, ry: rx * S.flat, tone, d: norm(d), w, lobe });
    const p = limb(from, c, 0.06);
    nodes[p[p.length - 1]].clump = i;
  };

  // Leaders: the trunk itself and a few steep companions.
  const a0 = r.gauss() * 0.5;
  const leaders: { a: number; p: number[]; k: number; lift: number }[] = [];
  for (let i = 0; i < S.leaders; i++) {
    const a = a0 + (i / S.leaders) * 6.283 + r.gauss() * 0.3, y0 = S.fork + i * r.range(0.25, 0.5);
    const k = 1 + r.gauss() * S.irreg * 0.5, lift = r.gauss() * 0.35;
    leaders.push({ a, k, lift, p: limb(onTrunk(y0), at(S.base + D * r.range(0.5, 0.68), a, r.range(0.3, 0.4)), 0.1) });
  }
  const diff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const host = (a: number, y: number) => {
    const L = leaders.reduce((m, q) => (diff(a, q.a) < diff(a, m.a) ? q : m));
    if (y > nodes[L.p[L.p.length - 1]].p[1] + 0.3 || diff(a, L.a) > 1.3) return { L, i: onTrunk(y) };
    return { L, i: L.p.slice(1).reduce((b, i) => (Math.abs(nodes[i].p[1] - y) < Math.abs(nodes[b].p[1] - y) ? i : b), L.p[1]) };
  };

  // A slow swell around the crown keeps its outline uneven without breaking it into lumps.
  const swell = (t: number, a: number) => 1 + S.irreg * (Math.sin(2 * a + ph[0] + t * 3) * 0.6 + Math.sin(3 * a + ph[1] - t * 5) * 0.4);
  const holes = Array.from({ length: Math.round(S.gap * 10) }, () => [r.range(0.15, 0.8), r.range(0, 6.28)]);
  const reachAt = (a: number) => Math.hypot(Math.cos(a) * (Math.cos(a) > 0 ? S.R : S.back), Math.sin(a) * S.along);
  const bough = (t: number, a: number, reach: number, drop: number, weight: number) => {
    const y = S.base + 0.45 + (D - 1.1) * t - drop, e = prof(t) * swell(t, a) * reach * (1 + S.lop * Math.cos(a));
    const m = Math.max(0.6, e * reachAt(a)), { L, i } = host(a, Math.max(S.fork + 0.2, y - 0.3 - m * S.rise * 0.7));
    const ee = e * L.k, yy = y + L.lift * S.lobe;
    const aa = a + Math.atan2(Math.sin(L.a - a), Math.cos(L.a - a)) * S.lobe * 0.25;
    const tone = r.gauss() * 0.8, hub = limb(i, at(yy - 0.15, aa, ee * 0.65), 0.1);
    const lobe = at(yy - 0.2, aa, ee * 0.35), up = 0.3 + 0.8 * t;
    // The tufts of one bough spread across the crown's surface.
    const b0 = r.range(0, 6.28);
    for (let j = 0; j < S.per; j++) {
      const q = b0 + (j / (S.per - 1)) * 6.283 + r.gauss() * 0.3, sp = j ? S.cr * S.span * r.range(0.8, 1.2) : 0;
      const cy = yy + Math.sin(q) * sp * 0.8, ct = clamp01((cy + drop - S.base - 0.45) / (D - 1.1));
      const b = aa + (Math.cos(q) * sp) / Math.max(1, m), ce = (prof(ct) * swell(ct, b) * reach * (1 + S.lop * Math.cos(b)) * L.k) * (j ? r.range(0.9, 1.02) : 1.03);
      tuft(pick(hub, j ? 0.8 : 1), at(cy, b, ce), S.cr * r.range(0.85, 1.15), hz(b, up + r.gauss() * 0.2), lobe, weight, tone * 0.7 + r.gauss() * 0.5);
    }
    if (S.core > 0 && m > 1.2) tuft(pick(hub, 0.6), at(yy + 0.1, aa + r.gauss() * 0.3, ee * 0.6), S.cr * 1.2, hz(aa, 0.5), lobe, S.core, tone - 0.5);
    if (S.core > 0 && m > 1.6) tuft(pick(hub, 0.4), at(yy + 0.4, aa + 1.2, ee * 0.4), S.cr * 1.3, hz(aa + 1.2, 0.5), lobe, S.core * 0.8, tone - 0.6);
  };
  let a = r.range(0, 6.28);
  for (let k = 0; k < S.n; k++) {
    a += 2.4 + r.gauss() * 0.25;
    const t = clamp01(0.04 + (0.88 * (k + r.next() * 0.8)) / S.n);
    if (holes.some(([ht, ha]) => Math.abs(t - ht) < 0.1 && diff(a, ha) < 0.55)) { bough(t, a, 0.7, 0, 0.6); continue; }
    bough(t, a, 1 + r.gauss() * S.irreg * 0.4, 0, 1);
  }
  // Foliage under the crown hides where the limbs leave the fork.
  for (let q = 0; q < 8; q++) {
    const b = a0 + q * 2.4 + 1, y = S.base + r.range(0.35, 0.9);
    tuft(onTrunk(Math.max(S.fork, y - 0.5)), at(y, b, S.foot * r.range(0.45, 0.8)), S.cr * 1.1, hz(b, -0.3), at(y + 1, b, 0.1), 0.8, r.gauss() * 0.5 - 0.4);
  }
  for (let q = 0; q < S.low; q++) bough(0.1, a0 + q * 2.3 + r.gauss() * 0.4, 0.95, r.range(0.2, 0.4), 0.8);
  // The top closes over the leaders.
  for (let q = 0; q < 7; q++) {
    const b = a0 + q * 2.4, e = q ? r.range(0.18, 0.32) : 0.03, y = S.H - 0.5 - (q ? r.range(0.35, 0.7) : 0);
    tuft(onTrunk(top - (q % 3) * 0.5), at(y, b, e), S.cr, hz(b, q ? 1.3 : 4), at(y - 1.2, b, 0), 1, r.gauss() * 0.6);
  }

  const h: Habit = { H: S.H, R: S.R, fork: S.fork, base: S.base, tr: S.tr, limbs: S.per, lift: S.rise, waist: S.waist, lump: S.irreg, lean: [S.lean, side], step, attractors: 0, leader: 0.9, clumps: clumps.length, cr: S.cr };
  for (let it = 0; it < 3; it++) for (const n of nodes) {
    if (n.parent < 0 || n.kids.length !== 1 || n.p[1] < 1.5) continue;
    n.p = mix(n.p, mix(nodes[n.parent].p, nodes[n.kids[0]].p, 0.5), 0.5);
  }
  // Pipe model, rescaled so the bole has the wanted radius.
  const E = 2.4;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    n.r = n.kids.length ? Math.pow(n.kids.reduce((s, k) => s + Math.pow(nodes[k].r, E), 0), 1 / E) + step * 0.001 : 0.012;
  }
  const k = h.tr / nodes[0].r;
  for (const n of nodes) n.r = Math.max(0.008, n.r * k);

  const chains: Chain[] = [], trunkSet = new Set(trunk);
  const walk = (start: number, from: number, level: number, parent: number, limbId: number) => {
    const id = chains.length, c: Chain = { nodes: from >= 0 ? [from, start] : [start], level, parent, phase: r.next(), limb: limbId };
    chains.push(c);
    let i = start;
    const kids: number[][] = [];
    while (nodes[i].kids.length) {
      const ks = [...nodes[i].kids].sort((a, b) => nodes[b].r - nodes[a].r);
      if (level === 0 && trunkSet.has(nodes[i].kids[0]) && nodes[i].kids[0] !== ks[0]) ks.sort((a, b) => +trunkSet.has(b) - +trunkSet.has(a));
      for (const s of ks.slice(1)) kids.push([s, i]);
      i = ks[0]; c.nodes.push(i);
    }
    for (const [s, f] of kids) walk(s, f, level + 1, id, level === 0 ? chains.length : limbId);
  };
  walk(0, -1, 0, -1, 0);
  const mid = S.base + D * S.waist;
  return { nodes, chains, clumps, centre: add(shift(mid), [(S.R - S.back) * 0.4, mid, 0]), habit: h };
}
