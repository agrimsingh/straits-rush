// Branch frames of the city angsana and yellow flame. Foliage sites fill the outer shell of an
// uneven crown, and limbs fork again and again from the trunk out to them.
import { Rng, clamp01, len, madd, mix, norm, sub, type V3 } from '../../../core/build';
import { TAU, Tree, dirAE, type Habit } from './grow';
import { noise3 } from './skin';

export interface Form extends Habit {
  sp: 'angsana' | 'flame';
  /** Height fraction where the crown is widest. */
  waist: number;
  /** Depth of the leafy shell as a share of the crown radius. */
  shell: number;
  /** Strength of the openings between foliage masses. */
  gaps: number;
  /** How unevenly the crown outline swells. */
  lump: number;
  /** Length of hanging strands in metres, and number of fern clumps. */
  drape: number; ferns: number;
  /** Stems that leave the trunk together at the fork. */
  stems: number;
}

/** A group of sites carried by one branch of the second or third order. */
export interface Clump { c: V3; R: number; tone: number; hue: number; sys: number; w: number }
export interface Site { p: V3; k: number; clump: Clump }
export interface Frame { T: Tree; sites: Site[]; clumps: Clump[]; limbs: number[][] }

const mean = (P: V3[]): V3 => { const c: V3 = [0, 0, 0]; for (const p of P) for (let i = 0; i < 3; i++) c[i] += p[i] / P.length; return c; };
const UP: V3 = [0, 1, 0];
const d2 = (a: V3, b: V3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Splits points into `n` groups. */
function split(P: V3[], n: number, r: Rng, seeds?: V3[]): V3[][] {
  const C = seeds ? seeds.slice() : [r.pick(P)];
  while (C.length < n) {
    let best = P[0], bd = -1;
    for (const p of P) { const d = Math.min(...C.map((c) => d2(c, p))) * r.range(0.7, 1.3); if (d > bd) { bd = d; best = p; } }
    C.push(best);
  }
  let G: V3[][] = [];
  for (let it = 0; it < 6; it++) {
    G = C.map(() => []);
    for (const p of P) { let b = 0; for (let i = 1; i < C.length; i++) if (d2(C[i], p) < d2(C[b], p)) b = i; G[b].push(p); }
    G.forEach((g, i) => { if (g.length) C[i] = mean(g); });
  }
  return G.filter((g) => g.length);
}

export function growFrame(h: Form): Frame {
  const r = new Rng(h.seed!), T = new Tree(r, h), flame = h.sp === 'flame';
  const la = r.range(0, TAU), ph = r.range(0, 50);
  // Trunk.
  let k = T.add([0, -0.4, 0], -1, { fixed: h.tr });
  const trunk = [k], ld = dirAE(la, 0), sd = dirAE(la + 1.57, 0);
  for (let y = 0; y <= h.fork + 0.01; y += 0.4) {
    const t = y / h.fork;
    k = T.add(madd(madd([0, y, 0], ld, h.lean * t * t), sd, Math.sin(t * 3.2 + ph) * 0.08 * t), k, { fixed: h.tr * (1 - 0.15 * t) });
    trunk.push(k);
  }

  // Crown envelope.
  const R = h.W / 2 - 0.6, D = h.H - 0.5 - h.base;
  T.centre = [0, h.base + D * 0.4, 0];
  const prof = (u: number) => (u < h.waist ? Math.sqrt(Math.max(0.2, 1 - ((h.waist - u) / (h.waist * (flame ? 1.8 : 1.5))) ** 2)) : Math.pow(Math.max(0, 1 - ((u - h.waist) / (1 - h.waist)) ** (flame ? 2.6 : 2.8)), 0.55));
  const env = (a: number, u: number, rho: number): V3 => { const q = R * prof(u) * rho; return [Math.cos(a) * q, h.base + u * D, Math.sin(a) * q]; };

  const sites: Site[] = [], clumps: Clump[] = [], limbs: number[][] = [];
  /** A curved, slightly kinked branch. */
  const run = (from: number, end: V3, d0: V3, arrive: number, order: number, sys: number, step: number) => {
    const a = T.n[from].p, d = sub(end, a), az = Math.atan2(d[2], d[0]) + r.gauss() * 0.4;
    const path = T.arc(from, d0, end, dirAE(az, arrive), 1, 1, { order, sys }, r.range(0.35, 0.5), 2, step);
    // A sideways bow, sometimes an S, and small kinks.
    const L = len(d), side = dirAE(az + 1.57, r.gauss() * 0.4), amp = L * r.range(0.06, 0.13) * (r.chance(0.5) ? 1 : -1), S = order > 1 && r.chance(0.3);
    path.forEach((c, i) => { const t = (i + 1) / path.length; T.n[c].p = madd(madd(T.n[c].p, side, amp * (S ? 1.2 * Math.sin(TAU * t) : Math.sin(Math.PI * t))), r.dir(), 0.012 * Math.min(L, 3) * Math.sin(Math.PI * t)); });
    return path;
  };
  const addClump = (P: V3[], sys: number, tone: number, hue: number) => {
    const c = mean(P), cl: Clump = { c, R: Math.max(1, Math.sqrt(Math.max(...P.map((p) => d2(p, c))))), tone: 1 + tone * 0.03 + r.gauss() * 0.04, hue: hue + r.gauss() * 0.02, sys, w: r.range(0.75, 1.3) };
    clumps.push(cl);
    return cl;
  };
  const fork = (from: number, P: V3[], order: number, sys: number, tone: number, hue: number, clump?: Clump): number[] => {
    const a = T.n[from].p, pd = T.n[from].dir, c = mean(P), d = sub(c, a), to = norm(d);
    if (P.length <= 3 || order >= 5) {
      const cl = clump ?? addClump(P, sys, tone, hue);
      let path: number[] = [];
      P.slice().sort((p, q) => d2(q, a) - d2(p, a)).forEach((p, i) => {
        const at = i && path.length > 1 ? path[Math.floor(path.length * r.range(0.2, 0.6))] : from;
        const dd = norm(sub(p, T.n[at].p));
        const tw = run(at, p, norm(mix(T.n[at].dir, dd, 0.6)), flame ? 0.2 : -0.3 + 0.5 * dd[1], order, sys, 0.6);
        sites.push({ p, k: tw[tw.length - 1], clump: cl });
        if (!i) path = tw;
      });
      return path;
    }
    const el = Math.asin(to[1]);
    const end = mix(a, c, order === 1 ? r.range(0.5, 0.62) : r.range(0.45, 0.62));
    // Main limbs leave the trunk at a wide angle and curve up into their mass.
    const d0 = order === 1 ? dirAE(Math.atan2(d[2], d[0]) + r.gauss() * 0.3, Math.max(0.6, el + r.range(-0.15, 0.15))) : norm(madd(mix(pd, to, 0.65), UP, 0.15));
    const path = run(from, end, d0, order === 1 ? el + 0.15 : el * 0.8, order, sys, order < 3 ? 0.45 : 0.6);
    const cl = clump ?? (order >= 3 || P.length < 14 ? addClump(P, sys, tone, hue) : undefined);
    const groups = split(P, P.length > 24 ? 3 : r.chance(0.4) ? 3 : 2, r).sort((p, q) => q.length - p.length);
    groups.forEach((g, i) => {
      const at = i === 0 ? path[path.length - 1] : path[Math.max(0, Math.floor(path.length * (i === 1 ? r.range(0.8, 1) : r.range(0.6, 0.85))) - 1)];
      fork(at, g, order + 1, sys, tone, hue, cl);
    });
    return path;
  };

  // Each main limb carries its own mass of foliage; the last carries the middle of the crown.
  const spacing = 0.8, taken = new Map<string, V3[]>();
  const key = (p: V3, i = 0, j = 0, l = 0) => `${Math.floor(p[0]) + i},${Math.floor(p[1]) + j},${Math.floor(p[2]) + l}`;
  const free = (p: V3) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) for (const q of taken.get(key(p, i, j, l)) ?? []) if (d2(p, q) < spacing * spacing) return false; return true; };
  const plan: { u: number; P: V3[] }[] = [];
  const heights = [0.3, 0.52, 0.36, 0.56, 0.32, 0.45];
  for (let i = 0; i < h.limbs; i++) {
    const lead = i === h.limbs - 1, a = la + (i / (h.limbs - 1)) * TAU + r.gauss() * 0.2 + (lead ? 1 : 0);
    const u = lead ? 0.68 : heights[i % 6] + r.gauss() * 0.05;
    const rx = R * (lead ? 0.66 : r.range(0.5, 0.6)), ry = D * (flame ? 0.32 : 0.33) * r.range(0.85, 1.2);
    const c = env(a, u, lead ? 0.2 : r.range(0.48, 0.56)), P: V3[] = [], out = dirAE(a, 0);
    for (let t = 0; t < 1500; t++) {
      const d = r.dir(), q = 1 - Math.pow(r.next(), 1.5) * h.shell;
      // Keep the underside and the side facing the trunk open.
      if (d[1] < (flame ? -0.5 : -0.75) || (!lead && d[0] * out[0] + d[2] * out[2] < -0.8)) continue;
      const w = 1 + h.lump * 1.6 * noise3(d[0] * 1.8 + i * 7 + ph, d[1] * 1.8, d[2] * 1.8);
      const p: V3 = [c[0] + d[0] * rx * q * w, Math.max(h.base - 0.5, c[1] + d[1] * ry * q * w), c[2] + d[2] * rx * q * w];
      if (noise3(p[0] * 0.8 + ph, p[1] * (flame ? 1.3 : 0.7), p[2] * 0.8) < -0.75 + h.gaps || !free(p)) continue;
      P.push(p); (taken.get(key(p)) ?? taken.set(key(p), []).get(key(p))!).push(p);
    }
    plan.push({ u, P });
  }
  plan.sort((p, q) => p.u - q.u);
  const lower = plan.length - h.stems;
  plan.forEach(({ P }, i) => {
    const back = i >= lower ? 0 : Math.round(((lower - i) / lower) * (flame ? 3 : 3.5));
    limbs.push(fork(trunk[Math.max(3, trunk.length - 1 - back)], P, 1, i, r.gauss(), r.gauss() * 0.02));
  });

  // Radii from the pipe model, scaled to the trunk.
  const N = T.n;
  for (let i = N.length - 1; i > 0; i--) { if (!N[i].kids.length) N[i].load = 1; N[N[i].parent].load += N[i].load; }
  const total = N[0].load;
  for (let i = 0; i < N.length; i++) {
    const n = N[i];
    n.r = n.sys < 0 ? Math.max(n.fixed * 0.8, Math.min(n.fixed, h.tr * 1.05 * Math.pow(n.load / total, 0.4))) : Math.max(0.008, h.tr * Math.pow(n.load / total, (flame ? 0.42 : 0.38) + 0.12 * clamp01(1 - n.load / 8)));
    if (i) n.dir = norm(sub(n.p, N[n.parent].p));
  }
  N[0].r = h.tr;
  for (const n of N) n.kids.sort((p, q) => N[q].load - N[p].load);
  const maxD = Math.max(...N.map((n) => n.dist));
  for (let i = 1; i < N.length; i++) {
    const n = N[i], P = N[n.parent];
    n.r = Math.min(n.r, P.r);
    n.bend = 0.1 * (n.dist / maxD) + 0.9 * clamp01((n.dist - 4) / (maxD - 4));
    n.osc = P.osc > 0 || n.r < 0.1 ? clamp01(P.osc + ((n.dist - P.dist) / 8) * (1.2 - n.r * 5)) : 0;
    n.phase = P.osc > 0 ? P.phase : r.next();
  }
  return { T, sites, clumps, limbs };
}
