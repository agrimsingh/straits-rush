// Skeletons of the hero trees: authored trunk and limbs, then space colonisation.
import { Rng, clamp01, cross, dot, len, madd, mix, norm, rotate, sub, type V3 } from '../../../core/build';

export const TAU = Math.PI * 2;
export const dirAE = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];

export interface Node {
  p: V3; parent: number; kids: number[]; dir: V3;
  /** Fixed radius for authored nodes, 0 when derived. */
  fixed: number; r: number; load: number; dist: number; order: number;
  /** Limb system this node belongs to. */
  sys: number; grow: boolean;
  bend: number; osc: number; phase: number;
  /** Short side twig added under the outer sprays. */
  twig?: boolean;
}
export interface Mass { c: V3; rx: number; ry: number; sys: number; tone: number }

export interface Habit {
  H: number; W: number; fork: number; tr: number; lean: number; limbs: number; base: number; open: number; reach: number; clear: number;
  /** City variants: balanced around the trunk and scaled to their size. */
  seed?: string; k?: number; umbrella?: boolean; bloom?: number; flat?: number;
  /** Skeleton form for the second wave of city trees (see forms.ts). */
  form?: 'bucida' | 'trumpet' | 'banyan' | 'casuarina';
}
// Variant 2 leans and reaches toward -Z, like the tree beside the road in the reference.
export const HABITS: Habit[] = [
  { H: 20, W: 20.5, fork: 4.0, tr: 0.46, lean: 1.1, limbs: 5, base: 6.5, open: 1, reach: 0.12, clear: 5 },
  { H: 18.5, W: 19, fork: 3.6, tr: 0.42, lean: 1.3, limbs: 4, base: 6.2, open: 1.05, reach: 0.15, clear: 5 },
  { H: 20.5, W: 20.5, fork: 4.4, tr: 0.48, lean: 1.7, limbs: 5, base: 7.0, open: 1.1, reach: 0.25, clear: 5.5 },
];

export class Tree {
  n: Node[] = [];
  masses: Mass[] = [];
  centre: V3 = [0, 0, 0];
  constructor(readonly r: Rng, readonly h: Habit) {}

  add(p: V3, parent: number, o: Partial<Node> = {}): number {
    const P = parent >= 0 ? this.n[parent] : null, d = P ? sub(p, P.p) : ([0, 1, 0] as V3), L = len(d);
    this.n.push({ p, parent, kids: [], dir: norm(d), fixed: 0, r: 0, load: 0, dist: P ? P.dist + L : 0, order: P ? P.order : 0, sys: P ? P.sys : -1, grow: false, bend: 0, osc: 0, phase: 0, ...o });
    P?.kids.push(this.n.length - 1);
    return this.n.length - 1;
  }

  /** Sinuous limb that steers toward `end`. Returns the node indices. */
  limb(from: number, d0: V3, end: V3, r0: number, r1: number, o: Partial<Node>, wiggle = 0.1, step = 0.5): number[] {
    const out: number[] = [], L = len(sub(end, this.n[from].p)), steps = Math.max(3, Math.round(L / step));
    let d = d0, k = from, drift = this.r.dir();
    for (let i = 1; i <= steps; i++) {
      const p = this.n[k].p, to = sub(end, p), rem = len(to), t = i / steps;
      if (i % 4 === 0) drift = this.r.dir();
      d = norm(madd(mix(d, norm(to), 0.2 + 0.8 * t * t), drift, wiggle * (1 - t)));
      k = this.add(madd(p, d, rem / (steps - i + 1)), k, { ...o, fixed: r0 + (r1 - r0) * Math.pow(t, 0.9), grow: !!o.grow && t > 0.5 });
      out.push(k);
    }
    return out;
  }

  /** Limb along a cubic arc: leaves along `d0` and arrives along `d1`. */
  arc(from: number, d0: V3, end: V3, d1: V3, r0: number, r1: number, o: Partial<Node>, bend = 0.4, growFrom = 0.5, step = 0.6): number[] {
    const a = this.n[from].p, L = len(sub(end, a)), steps = Math.max(3, Math.round(L / step)), out: number[] = [];
    const b = madd(a, d0, L * bend), c = madd(end, d1, -L * bend), wob = this.r.dir(), f = this.r.range(4, 8);
    let k = from;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      let p: V3 = [0, 1, 2].map((j) => u * u * u * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t * t * t * end[j]) as V3;
      p = madd(p, wob, Math.sin(t * f) * Math.sin(t * Math.PI) * L * 0.025);
      k = this.add(p, k, { ...o, fixed: r0 + (r1 - r0) * Math.pow(t, 0.9), grow: t > growFrom });
      out.push(k);
    }
    return out;
  }
}

export function growTree(v: number, h: Habit = HABITS[v]): Tree {
  const r = new Rng(h.seed ?? `hero-a:${v}`), T = new Tree(r, h), K = h.k ?? 1;
  const la = v === 2 && !h.seed ? -Math.PI / 2 : r.range(0, TAU), ld = dirAE(la, 0), sd = dirAE(la + 1.57, 0);
  // Trunk with a lean and a gentle S.
  let k = T.add([0, -0.4, 0], -1, { fixed: h.tr });
  const trunk = [k], ph = r.range(0, TAU);
  for (let y = 0; y <= h.fork + 0.01; y += 0.4) {
    const t = y / h.fork;
    let p = madd([0, y, 0], ld, h.lean * Math.pow(t, 1.5));
    p = madd(p, sd, Math.sin(t * 3.4 + ph) * 0.12 * t);
    k = T.add(p, k, { fixed: h.tr * (1 - 0.18 * t) }); trunk.push(k);
  }
  if (h.umbrella) { umbrella(T, trunk, la); colonise(T, 0.4, 4.5, 0.7, 20); soften(T); finish(T); return T; }
  if (h.seed) { openCrown(T, trunk, la, ph); colonise(T, 0.35, 4.5, 0.5, 12); soften(T); finish(T); return T; }
  const top = T.n[k].p, R = h.W / 2 - 1.2 * K - (h.seed ? 1.0 : 0), D = h.H - 1.0 - h.base;
  const C: V3 = h.seed ? [top[0] * 0.3, h.base + D * 0.45, top[2] * 0.3] : madd([top[0], h.base + D * 0.45, top[2]], ld, h.reach * R * 0.6 + 0.3);
  T.centre = C;
  const env = (a: number, u: number, rho: number): V3 => {
    // Broad dome, widest a little below the middle.
    const w = u < 0.35 ? 0.85 + 0.15 * (u / 0.35) : Math.sqrt(Math.max(0, 1 - ((u - 0.35) / (h.seed ? 0.8 : 0.72)) ** 2.4));
    // Uneven lobes break up the dome of city trees.
    const lobe = h.seed ? Math.sin(3 * a + ph) * 0.7 + Math.sin(2 * a - ph) * 0.5 : 0;
    const q = R * w * rho * (1 + h.reach * Math.cos(a - la) * 0.6 - h.reach * 0.15) * (1 + 0.06 * lobe);
    return [C[0] + Math.cos(a) * q, h.base + u * D + lobe * 0.5 * K * u, C[2] + Math.sin(a) * q];
  };

  // Main limbs leave the trunk at staggered heights and arch outward. The last continues as a leader.
  for (let i = 0; i < h.limbs; i++) {
    const leader = i === h.limbs - 1;
    const a = la + (i / (h.limbs - 1)) * TAU + r.gauss() * 0.3;
    const from = leader ? trunk[trunk.length - 1] : trunk[Math.max(2, trunk.length - 1 - [1, 3, 2, 4][i % 4])];
    const u = leader ? 0.66 : [0.42, 0.62, 0.3, 0.52][i] + r.gauss() * 0.05, rho = leader ? (h.seed ? 0.55 : 0.4) : r.range(0.75, 0.88);
    const end = env(a, u, rho), r0 = h.tr * (leader ? 0.68 : r.range(0.52, 0.64));
    // Two legs with a kink between them give the crooked habit of old angsanas.
    const p0 = T.n[from].p, knee = madd(madd(madd(mix(p0, end, 0.45), [0, 1, 0], (leader ? 0.3 : r.range(0.3, 1.1)) * K), dirAE(a, 0), (leader ? (h.seed ? -0.8 : 0) : r.range(0.8, 1.6)) * K), dirAE(a + 1.57, 0), (leader && h.seed ? (r.chance(0.5) ? 1.3 : -1.3) : r.gauss() * 1.1) * K);
    const rm = r0 * 0.7, leg = T.limb(from, dirAE(a, leader ? (h.seed ? 1.45 : 1.3) : r.range(0.7, 1.0)), knee, r0, rm, { order: 1, sys: i }, 0.1);
    const kn = leg[leg.length - 1];
    const path = [...leg, ...T.limb(kn, norm(mix(T.n[kn].dir, norm(sub(end, knee)), 0.6)), end, rm, 0.12, { order: 1, sys: i, grow: true }, 0.12)];
    const tone = r.gauss();
    T.masses.push({ c: madd(end, [0, 1, 0], 0.4), rx: 3.2 * K, ry: 1.7 * K * (h.flat ?? 1), sys: i, tone });
    const subs = 6;
    for (let j = 0; j < subs; j++) {
      const f = 0.3 + (0.6 * (j + r.range(0, 0.7))) / subs, at = path[Math.floor(f * (path.length - 1))], P = T.n[at];
      const sg = j % 2 ? 1 : -1, a2 = leader ? a + j * 1.3 + r.gauss() * 0.3 : a + sg * r.range(0.35, 0.9);
      const u2 = clamp01(leader ? r.range(0.62, 0.9) : [0.1, 0.7, 0.25, 0.8, 0.35, 0.55][j] + r.gauss() * 0.08);
      const e2 = env(a2, Math.max(0.06, u2), leader ? r.range(0.7, 0.95) : r.range(0.7, 1.02));
      e2[1] = Math.max(e2[1], P.p[1] + 0.2 * len(sub(e2, P.p)));
      const d0 = norm(madd(mix(P.dir, norm(sub(e2, P.p)), 0.7), [0, 1, 0], 0.15));
      const sp = T.limb(at, d0, e2, Math.min(P.fixed * 0.75, 0.22), 0.06, { order: 2, sys: i, grow: true }, 0.16);
      const tn = tone * 0.6 + r.gauss() * 0.6;
      T.masses.push({ c: madd(e2, [0, 1, 0], 0.3), rx: (r.range(2.8, 3.5) / h.open) * K, ry: r.range(1.3, 1.7) * K * (h.flat ?? 1), sys: i, tone: tn });
      // A smaller mass partway along keeps foliage strung out on the limb.
      if (r.chance(0.7)) T.masses.push({ c: madd(T.n[sp[Math.floor(sp.length * 0.65)]].p, [0, 1, 0], 0.7), rx: 2.2 * K, ry: 1.2 * K * (h.flat ?? 1), sys: i, tone: tn });
    }
  }
  colonise(T);
  soften(T);
  finish(T);
  return T;
}

/** Thin branch from `k` to `e`, curving out of its parent. */
function branch(T: Tree, k: number, e: V3, order: number, share: number, max: number, arrive = 0.3) {
  const P = T.n[k], d = norm(sub(e, P.p)), az = Math.atan2(d[2], d[0]);
  return T.arc(k, norm(madd(mix(P.dir, d, 0.65), [0, 1, 0], 0.2)), e, dirAE(az, arrive), Math.min(P.fixed * share, max), 0.035, { order, sys: P.sys }, 0.35, 0.6, 0.5);
}

/** Rain tree: a few long limbs that rise, curve outward and each split into three, under a thin, open cap. */
function umbrella(T: Tree, trunk: number[], la: number) {
  const { r, h } = T, R = h.W / 2 - 1.2, top = h.H - 0.7, rim = h.base;
  const ph = r.range(0, TAU), ph2 = r.range(0, TAU);
  const at = (rho: number, a: number, dy = 0): V3 => {
    const q = rho * R * (1 + 0.05 * Math.sin(h.limbs * a - h.limbs * la) + 0.05 * Math.sin(2 * a + ph2) + 0.03 * Math.sin(7 * a + ph));
    // A shallow cap with a few broad swells.
    const y = rim + (top - rim) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(rho, 1), 1.8)), 0.9) + (0.45 * Math.sin(3 * a + ph2) + 0.3 * Math.sin(2 * a + ph + rho * 4)) * Math.min(1, rho * 2.5);
    return [Math.cos(a) * q, y + dy, Math.sin(a) * q];
  };
  T.centre = [0, rim + (top - rim) * 0.3, 0];
  const limbs: number[] = [], fan = Math.PI / h.limbs;
  for (let i = 0; i < h.limbs; i++) {
    const a = la + (i / h.limbs) * TAU + r.gauss() * 0.2, from = trunk[trunk.length - 1 - [0, 2, 1, 3, 1][i % 5]];
    const r0 = h.tr * r.range(0.7, 0.78), tone = r.gauss(), sg = i % 2 ? -1 : 1;
    // The main limb climbs steeply, then sweeps outward and a little sideways.
    const main = T.arc(from, dirAE(a - 0.25 * sg, r.range(0.65, 0.78)), at(r.range(0.8, 0.94), a + 0.1 * sg, -1.0 + r.gauss() * 0.2), dirAE(a + 0.3 * sg, 0.05), r0, 0.12, { order: 1, sys: i }, 0.42, 0.75);
    limbs.push(...main.slice(Math.floor(main.length * 0.55)));
    // Three thinner branches leave above the clear lower span.
    const subs: [number, number, number][] = [[0.32, 0.4, 0.9], [0.42, 0.85, -0.85], [0.52, 0.88, 0.8]];
    for (const [f, rho, da] of subs) {
      const k = main[Math.floor((f + r.range(-0.06, 0.06)) * main.length)], P = T.n[k];
      const e = at(rho + r.gauss() * 0.06, a + da * sg * fan + r.gauss() * 0.1, -0.8);
      e[1] = Math.max(e[1], P.p[1] + 0.4);
      const sp = branch(T, k, e, 2, 0.68, 0.28, rho < 0.6 ? 0.5 : 0.1);
      limbs.push(...sp.slice(Math.floor(sp.length * 0.45)));
      T.masses.push({ c: madd(e, [0, 1, 0], 0.9), rx: 2.3, ry: 0.6, sys: i, tone: tone * 0.6 + r.gauss() * 0.5 });
    }
  }
  // Fill the cap with thin masses carried by fine branches. Small openings pierce the outer half.
  const sites: V3[] = T.masses.map((m) => m.c);
  const holes = Array.from({ length: 7 }, (_, i) => at(r.range(0.6, 0.92), la + (i / 7) * TAU + r.gauss() * 0.2));
  for (let t = 0; t < 3000 && sites.length < 90; t++) {
    const rho = Math.sqrt(r.next()) * 0.98, a = r.range(0, TAU);
    const p = at(rho, a, r.gauss() * 0.12);
    if (holes.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 1.5)) continue;
    if (sites.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 2.3)) continue;
    sites.push(p);
    const e = madd(p, [0, 1, 0], -0.3);
    let best = limbs[0], bc = 1e9;
    for (const k of limbs) { const d = sub(e, T.n[k].p), c = len(d) + Math.max(0, -d[1]) * 3; if (c < bc) { bc = c; best = k; } }
    const P = T.n[best], d = sub(e, P.p);
    if (len(d) > 2.2) {
      const sp = T.arc(best, norm(mix(P.dir, norm(d), 0.6)), e, norm(d), Math.min(0.07, P.fixed * 0.7), 0.03, { order: 3, sys: P.sys }, 0.3, 0.6);
      limbs.push(...sp.slice(1));
    }
    T.masses.push({ c: p, rx: r.range(2.3, 2.8), ry: r.range(0.6, 0.75), sys: P.sys, tone: r.gauss() * 0.6 });
  }
}

/** City angsana and yellow flame: four curved limbs, each forking into two or three branches that carry separate lobes. */
function openCrown(T: Tree, trunk: number[], la: number, ph: number) {
  const { r, h } = T, K = h.k ?? 1, top = T.n[trunk[trunk.length - 1]].p, R = h.W / 2 - 2.2 * K, D = h.H - 1.6 - h.base;
  const C: V3 = [top[0] * 0.3, h.base + D * 0.45, top[2] * 0.3];
  T.centre = C;
  const env = (a: number, u: number, rho: number): V3 => {
    const w = u < 0.35 ? 0.85 + 0.15 * (u / 0.35) : Math.sqrt(Math.max(0.05, 1 - ((u - 0.35) / 0.8) ** 2.4));
    const lobe = Math.sin(3 * a + ph) * 0.7 + Math.sin(2 * a - ph) * 0.5, q = R * w * rho * (1 + 0.09 * lobe);
    return [C[0] + Math.cos(a) * q, h.base + u * D + lobe * 0.55 * K * u, C[2] + Math.sin(a) * q];
  };
  const fl = h.flat ?? 1;
  const mass = (c: V3, s: number, sys: number, tone: number) => T.masses.push({ c: madd(c, [0, 1, 0], 0.3), rx: r.range(2.5, 3.0) * K * s / h.open, ry: r.range(1.35, 1.65) * K * s * fl, sys, tone });
  for (let i = 0; i < h.limbs; i++) {
    const leader = i === h.limbs - 1, sg = i % 2 ? -1 : 1;
    const a = la + (i / (h.limbs - 1)) * TAU + r.gauss() * 0.3 + (leader ? 1.0 : 0);
    const from = leader ? trunk[trunk.length - 1] : trunk[Math.max(2, trunk.length - 1 - [1, 3, 2, 4][i % 4])];
    const end = env(a, leader ? 0.72 : [0.45, 0.6, 0.35, 0.5][i] + r.gauss() * 0.05, leader ? 0.5 : r.range(0.75, 0.88));
    const r0 = h.tr * (leader ? 0.7 : r.range(0.6, 0.7)), tone = r.gauss();
    // Every limb, the leader included, bows sideways on its way up.
    const path = T.arc(from, dirAE(a - 0.7 * sg, leader ? 1.1 : r.range(0.7, 0.9)), end, dirAE(a + 0.6 * sg, leader ? 0.9 : 0.35), r0, 0.08, { order: 1, sys: i }, 0.45, 0.7, 0.45);
    mass(end, 1.1, i, tone);
    const subs = 3;
    for (let j = 0; j < subs; j++) {
      const k = path[Math.floor((0.4 + (0.4 * (j + r.range(0, 0.6))) / subs) * path.length)], P = T.n[k];
      const a2 = leader ? a + 1.6 + j * 1.6 + r.gauss() * 0.2 : a + (j % 2 ? 1 : -1) * sg * r.range(0.5, 0.9);
      const u2 = leader ? r.range(0.7, 0.95) : clamp01([0.15, 0.75, 0.35][j] + r.gauss() * 0.07);
      const e2 = env(a2, Math.max(0.08, u2), leader ? r.range(0.8, 1.0) : r.range(0.8, 1.0));
      e2[1] = Math.max(e2[1], P.p[1] + 0.25 * len(sub(e2, P.p)));
      const sp = branch(T, k, e2, 2, 0.7, 0.2, 0.4), tn = tone * 0.6 + r.gauss() * 0.5;
      mass(e2, 1.05, i, tn);
      // Finer forks from each branch spreads the lobe without crowding the trunk.
      for (const side of h.flat ? [-1, 1] : [j % 2 ? -1 : 1]) {
        const k3 = sp[Math.floor(sp.length * (side < 0 ? 0.55 : 0.7))], e3 = env(a2 + side * r.range(0.35, 0.55), clamp01(u2 + r.range(-0.15, 0.2)), r.range(0.8, 1.0));
        e3[1] = Math.max(e3[1], T.n[k3].p[1] + 0.3);
        branch(T, k3, e3, 3, 0.7, 0.09, 0.4);
        mass(e3, 0.9, i, tn);
      }
    }
  }
}

export function colonise(T: Tree, STEP = 0.4, INFL = 4.5, KILL = T.h.umbrella ? 0.8 : 0.6, dens = T.h.umbrella ? 9 : 7, floor = T.h.clear + 1.2) {
  const r = T.r;
  type A = { p: V3; best: number; d: number; alive: boolean };
  const att: A[] = [];
  for (const m of T.masses) {
    const n = Math.round(m.rx * m.rx * m.ry * dens);
    for (let i = 0; i < n; i++) {
      const d = r.dir(), q = 0.3 + 0.7 * Math.sqrt(r.next());
      const p: V3 = [m.c[0] + d[0] * m.rx * q, m.c[1] + d[1] * m.ry * q * (d[1] < 0 ? 0.7 : 1), m.c[2] + d[2] * m.rx * q];
      if (p[1] > floor) att.push({ p, best: -1, d: INFL, alive: true });
    }
  }
  // Bucket attractors for fast updates.
  const G = 3, grid = new Map<string, A[]>(), key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (const a of att) { const k = key(Math.floor(a.p[0] / G), Math.floor(a.p[1] / G), Math.floor(a.p[2] / G)); (grid.get(k) ?? grid.set(k, []).get(k)!).push(a); }
  const touch = (k: number) => {
    const p = T.n[k].p, [x, y, z] = p.map((c) => Math.floor(c / G));
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let l = -2; l <= 2; l++) for (const a of grid.get(key(x + i, y + j, z + l)) ?? []) {
      if (!a.alive) continue;
      const d = len(sub(a.p, p));
      if (d < KILL) a.alive = false; else if (d < a.d) { a.d = d; a.best = k; }
    }
  };
  T.n.forEach((n, k) => { if (n.grow) touch(k); });
  for (let it = 0; it < 40; it++) {
    const pull = new Map<number, V3>();
    for (const a of att) if (a.alive && a.best >= 0) pull.set(a.best, madd(pull.get(a.best) ?? [0, 0, 0], norm(sub(a.p, T.n[a.best].p)), 1));
    if (!pull.size) break;
    const made: number[] = [];
    for (const [k, s] of pull) {
      const N = T.n[k];
      if (N.kids.length > 2) continue;
      const d = norm(madd(madd(norm(s), N.dir, 0.6), r.dir(), 0.15));
      if (N.kids.some((c) => dot(T.n[c].dir, d) > 0.9)) continue;
      made.push(T.add(madd(N.p, d, STEP), k, { grow: true, order: N.order + 1 }));
    }
    made.forEach(touch);
  }
}

/** Bow each authored limb into a gentle curve, round off kinks and taper it toward the tip. */
export function soften(T: Tree) {
  const N = T.n, r = new Rng(`soften:${T.h.seed ?? T.h.H}`), K = T.h.umbrella ? 1.3 : T.h.k ?? 1;
  const tot: V3[] = N.map(() => [0, 0, 0]), done = new Uint8Array(N.length);
  const limb = (k: number) => N[k].fixed > 0 && N[k].sys >= 0;
  const next = (k: number) => N[k].kids.find(limb) ?? -1;
  for (let k = 1; k < N.length; k++) {
    const p = N[k].parent;
    if (!done[k] && limb(k)) {
      const ch = [p, k];
      for (let c = next(k); c > 0; c = next(c)) ch.push(c);
      const n = ch.length - 1, a = N[p].p, b = N[ch[n]].p, L = len(sub(b, a)), d = norm(sub(b, a));
      // One broad bow with a weaker counter-curve.
      const side = rotate(perp(d), d, r.range(0, TAU)), up = norm(madd([0, 1, 0], d, -d[1]));
      const amp = Math.min(L * (T.h.umbrella ? 0.07 : T.h.seed ? 0.1 : 0.09), (T.h.seed ? 1.1 : 1.0) * K), ph = r.range(0, TAU);
      let P = ch.map((c) => N[c].p);
      for (let it = 0; it < 6; it++) P = P.map((q, i) => (i && i < n ? mix(q, mix(P[i - 1], P[i + 1], 0.5), 0.6) : q));
      const r0 = N[k].fixed;
      for (let i = 1; i <= n; i++) {
        // The bow peaks below the middle, where the limb shows under the foliage.
        const t = i / n, w = Math.sin(Math.PI * Math.pow(t, 0.75)), c = ch[i];
        const q = madd(madd(P[i], side, amp * (w + 0.35 * Math.sin(TAU * t + ph) * w)), up, (T.h.umbrella ? 0.3 : 0.5) * amp * w);
        tot[c] = madd(sub(q, N[c].p), tot[p], 1); done[c] = 1;
        // Keep the base stout and taper steadily to a fine tip.
        N[c].fixed = Math.max(0.02, Math.min(N[c].fixed * 1.08, r0 * 1.08 * (1 - 0.9 * Math.pow(t, T.h.seed ? 1.6 : 1.25))));
      }
    } else if (!done[k]) tot[k] = tot[p];
  }
  for (let k = 1; k < N.length; k++) { N[k].p = madd(N[k].p, tot[k], 1); N[k].dir = norm(sub(N[k].p, N[N[k].parent].p)); }
}

function finish(T: Tree) {
  const N = T.n;
  for (let k = N.length - 1; k > 0; k--) {
    const n = N[k];
    if (!n.kids.length) n.load = 1;
    // Pipe model.
    const pipe = 0.013 * Math.pow(n.load, 0.42);
    n.r = n.fixed ? Math.max(n.fixed, pipe * 0.9) : pipe;
    N[n.parent].load += n.load;
  }
  N[0].r = N[0].fixed;
  for (let k = 1; k < N.length; k++) if (!N[k].fixed) N[k].r = Math.min(N[k].r, N[N[k].parent].r * 0.9);
  // A side limb never starts thicker than the limb carrying it.
  for (let k = 1; k < N.length; k++) if (N[k].fixed && N[N[k].parent].sys >= 0) N[k].r = Math.min(N[k].r, N[N[k].parent].r * (N[N[k].parent].kids[0] === k ? 1 : 0.85));
  // Heaviest child continues its parent's chain.
  for (const n of N) n.kids.sort((a, b) => N[b].r - N[a].r);
  const maxD = Math.max(...N.map((n) => n.dist));
  const walk = (k: number, order: number) => {
    const n = N[k];
    n.order = order;
    n.kids.forEach((c, i) => walk(c, i ? order + 1 : order));
  };
  walk(0, 0);
  for (let k = 1; k < N.length; k++) {
    const n = N[k], P = N[n.parent];
    n.bend = 0.1 * (n.dist / maxD) + 0.9 * clamp01((n.dist - 4) / (maxD - 4));
    n.osc = P.osc > 0 || n.r < 0.12 ? clamp01(P.osc + ((n.dist - P.dist) / 8) * (1.2 - n.r * 5)) : 0;
    n.phase = P.osc > 0 ? P.phase : T.r.next();
  }
  // Smoothing of the colonised twigs.
  for (let it = 0; it < 4; it++) for (let k = 1; k < N.length; k++) {
    const n = N[k];
    if (!n.fixed && n.kids.length) n.p = mix(n.p, mix(N[n.parent].p, N[n.kids[0]].p, 0.5), 0.5);
  }
  for (let k = 1; k < N.length; k++) N[k].dir = norm(sub(N[k].p, N[N[k].parent].p));
  sprout(T);
}

/** Short secondary twigs along the outer branches, under the sprays. */
function sprout(T: Tree) {
  const N = T.n, r = new Rng(`sprout:${T.h.seed ?? T.h.H}`), count = N.length, K = T.h.k ?? 1;
  const sites: number[] = [];
  for (let k = 1; k < count; k++) if (N[k].kids.length && N[k].r < 0.07 && N[k].r > 0.02 && N[k].p[1] > T.h.clear + 1.2) sites.push(k);
  const want = Math.min(sites.length, 320);
  for (let i = 0; i < want; i++) {
    const k = sites[Math.floor(((i + r.next()) * sites.length) / want)], P = N[k];
    const d = norm(madd(madd(P.dir, rotate(perp(P.dir), P.dir, r.range(0, TAU)), 1.1), [0, 1, 0], T.h.umbrella ? 0.3 : -0.1));
    const L = r.range(0.5, 0.85) * K, sag: V3 = [0, T.h.umbrella || T.h.flat ? 0.05 : -0.2, 0];
    const o = { r: 0.01, load: 1, order: P.order + 1, bend: P.bend, osc: Math.min(1, P.osc + 0.1), phase: P.phase, twig: true };
    const m = T.add(madd(P.p, d, L * 0.55), k, { ...o, r: 0.02 });
    T.add(madd(madd(N[m].p, d, L * 0.45), sag, L), m, o);
  }
}

/** Chains of nodes; each starts at its attachment node. */
export function chains(T: Tree): number[][] {
  const out: number[][] = [];
  const run = (start: number, first: number) => {
    const ch = start >= 0 ? [start, first] : [first];
    out.push(ch);
    let k = first;
    for (;;) {
      const kids = T.n[k].kids;
      for (const c of kids.slice(1)) run(k, c);
      if (!kids.length) break;
      k = kids[0]; ch.push(k);
    }
  };
  run(-1, 0);
  return out;
}

export const perp = (d: V3) => norm(cross(d, Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]));
