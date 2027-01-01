// Skeleton growth: a hand-shaped scaffold of trunk and main limbs, then space colonisation into an irregular crown.
import { Rng, add, clamp01, cross, dot, len, madd, mix, norm, sub, type V3 } from '../../../core/build';

export interface Habit {
  H: number; R: number; fork: number; base: number; tr: number;
  limbs: number; lift: number; waist: number; lump: number;
  lean: [number, number];
  step: number; attractors: number; leader: number;
  /** Foliage clumps and their mean radius. */
  clumps: number; cr: number;
  /** Open crown: foliage gathered into separate lobes on the main limbs, with sky between them. */
  open?: { lobes: number; gap: number; flat: number; spread?: number; dome?: number; groups?: number; vary?: number; inner?: number };
  /** Amplitude of the long bends in main limbs. */
  curve?: number;
  /** Limbs run out level and then turn upward, as on a tembusu. */
  elbow?: number;
  /** Extra thickness of the scaffold limbs. */
  heavy?: number;
  /** Tiered crown: whorls of near-horizontal limbs off a persistent leader. `k` scales offsets for small trees. */
  tiers?: { n: number; per: number; rise: number; irreg: number; flat: number; taper: number; k?: number; vary?: number; inner?: number };
}
export interface Node { p: V3; parent: number; kids: number[]; r: number; fixed: boolean; clump: number }
export interface Chain { nodes: number[]; level: number; parent: number; phase: number; limb: number }
export interface Clump { c: V3; rx: number; ry: number; tone: number }
export interface Skeleton { nodes: Node[]; chains: Chain[]; clumps: Clump[]; centre: V3; habit: Habit }

const UP: V3 = [0, 1, 0];

export function grow(h: Habit, seed: string): Skeleton {
  const r = new Rng(seed), nodes: Node[] = [];
  const put = (p: V3, parent: number, fixed = false, clump = -1) => {
    const i = nodes.length;
    nodes.push({ p, parent, kids: [], r: 0, fixed, clump });
    if (parent >= 0) nodes[parent].kids.push(i);
    return i;
  };
  const shift = (y: number): V3 => { const f = clamp01(y / (h.H * 0.8)) ** 1.3; return [h.lean[0] * f, 0, h.lean[1] * f]; };
  const ph = [r.range(0, 6), r.range(0, 6), r.range(0, 6)];
  const mid = h.base + (h.H - h.base) * h.waist;
  const env = (y: number, a: number) => {
    const t = Math.min(1, y > mid ? (y - mid) / (h.H - mid) : (mid - y) / (mid - h.base));
    const prof = y > mid ? Math.sqrt(1 - Math.pow(t, 2)) : Math.sqrt(1 - Math.pow(t, 2.4) * 0.45);
    return h.R * prof * (1 + h.lump * (Math.sin(a * 2 + ph[0] + y * 0.3) * 0.6 + Math.sin(a * 3 + ph[1] - y * 0.4) * 0.4));
  };

  let cur = put([0, -0.4, 0], -1, true);
  const trunkTop = h.fork + (h.H - h.fork) * h.leader;
  const trunk: number[] = [cur];
  for (let y = 0; y <= trunkTop; y += y < 1.2 ? 0.3 : h.step) {
    const w = clamp01(y / 3) * h.tr * 0.4;
    cur = put(add(shift(y), [Math.sin(y * 0.6 + ph[0]) * w, y, Math.cos(y * 0.55 + ph[1]) * w]), cur, true); trunk.push(cur);
  }
  const onTrunk = (y: number) => trunk.reduce((b, i) => (Math.abs(nodes[i].p[1] - y) < Math.abs(nodes[b].p[1] - y) ? i : b), trunk[0]);
  const limb = (from: number, to: V3, lift: number) => {
    const o = nodes[from].p, L = len(sub(to, o)), out = norm([to[0] - o[0], 0, to[2] - o[2]]);
    const K = h.curve ?? 0, lat = cross(out, UP), sg = K ? (r.chance(0.5) ? 1 : -1) * K * r.range(0.6, 1.2) : 0;
    // Curved limbs bow sideways and arch out toward their mass.
    let c1 = madd(madd(madd(o, out, L * (0.22 + K * 0.06)), UP, L * (0.3 + K * 0.12) * lift), lat, L * 0.1 * sg);
    let c2 = madd(madd(madd(to, out, -L * (0.25 + K * 0.1)), UP, -L * (0.25 - K * 0.18)), lat, L * 0.06 * sg);
    if (h.elbow) {
      const hz = Math.hypot(to[0] - o[0], to[2] - o[2]);
      c1 = mix(c1, madd(madd(madd(o, out, hz * 0.6), UP, L * 0.05), lat, L * 0.12 * sg), h.elbow);
      c2 = mix(c2, madd(madd(to, out, -hz * 0.05), UP, -Math.max(0, to[1] - o[1]) * 0.8), h.elbow);
    }
    const n = Math.max(3, Math.round(L / h.step)), path = [from];
    let k = from, wob: V3 = [0, 0, 0], vel: V3 = [0, 0, 0];
    for (let i = 1; i <= n; i++) {
      const t = i / n, A = mix(o, c1, t), B = mix(c1, c2, t), C = mix(c2, to, t);
      // Limbs wander in long bends rather than running dead straight.
      if (i % 4 === 1) vel = r.dir();
      wob = madd(wob, vel, h.step * 0.16);
      k = put(madd(mix(mix(A, B, t), mix(B, C, t), t), wob, Math.sin(t * 3.14)), k, true); path.push(k);
    }
    return path;
  };

  // Scatter many tufts through the crown's shell, then grow a branching scaffold out to them.
  const a0 = r.range(0, 6.28), clumps: Clump[] = [];
  const mainAz: number[] = [], reach: number[] = [], top: number[] = [];
  for (let i = 0; i < h.limbs; i++) { mainAz.push(a0 + (i / h.limbs) * 6.283 + r.gauss() * 0.25); reach.push(r.range(0.88, 1.1)); top.push(r.range(0.85, 1)); }
  const owner: number[] = [];
  const foot = (c: Clump): V3 => { const s = shift(c.c[1]); return [c.c[0] + (s[0] - c.c[0]) * 0.15, c.c[1] - c.ry * 0.6, c.c[2] + (s[2] - c.c[2]) * 0.15]; };
  const at = (y: number, a: number, e: number): V3 => add(shift(y), [Math.cos(a) * e, y, Math.sin(a) * e]);
  const grow2 = (from: number, to: V3, lift: number, i: number) => { const p = limb(from, to, lift); nodes[p[p.length - 1]].clump = i; return p; };
  if (h.tiers) {
    const T = h.tiers, K = T.k ?? 1;
    for (let k = 0; k < T.n; k++) {
      const f = k / (T.n - 1), y = h.base + (h.H - h.base - 2.2 * K) * f + r.gauss() * T.irreg * 0.5 * K;
      const ext = (h.R - h.cr * 0.8) * (f < 0.25 ? 0.9 + f * 0.4 : 1 - Math.pow((f - 0.25) / 0.75, T.taper) * 0.55);
      const n = Math.max(3, Math.round(T.per * (1 - f * 0.3))), b0 = r.range(0, 6.28);
      for (let j = 0; j < n; j++) {
        if (j > 2 && r.chance(T.irreg * 0.35)) continue;
        const a = b0 + (j / n) * 6.283 + r.gauss() * (0.15 + T.irreg * 0.5);
        const L = ext * r.range(1 - 0.1 - T.irreg * 0.35, 1.08) * (1 + h.lump * Math.sin(a * 2 + ph[0] + k));
        const rise = L * (T.rise * (0.6 + f) + r.gauss() * T.irreg * 0.25);
        const y0 = y + r.gauss() * T.irreg * 0.8 * K - rise * 0.5;
        const V = T.vary ?? 0.15, rx = h.cr * r.range(1 - V, 1 + V) * (1 - f * 0.2), ry = rx * T.flat * r.range(0.85, 1.2);
        clumps.push({ c: at(y0 + rise + ry * 0.5, a, L), rx, ry, tone: r.gauss() });
        const path = grow2(onTrunk(y0), foot(clumps[clumps.length - 1]), h.lift, clumps.length - 1);
        const m = L > 3 * K ? 2 : L > 1.6 * K ? 1 : 0;
        for (let q = 0; q < m; q++) {
          const from = path[Math.floor(path.length * (0.62 - q * 0.22))], sg = (q + j) % 2 ? 1 : -1;
          const s2 = rx * r.range(0.75, 0.95);
          clumps.push({ c: at(y0 + rise * 0.8 + ry * 0.5 + r.gauss() * (0.1 + T.irreg * 0.6) * K, a + (sg * r.range(1.2, 1.9) * K) / Math.max(1.5 * K, L), L * ((T.inner ?? 0.78) - q * 0.2)), rx: s2, ry: s2 * T.flat, tone: r.gauss() });
          grow2(from, foot(clumps[clumps.length - 1]), h.lift, clumps.length - 1);
        }
      }
    }
    for (let q = 0; q < 3; q++) {
      const rx = h.cr * 0.85, ry = rx * Math.max(T.flat, 0.55);
      clumps.push({ c: at(h.H - ry - (0.3 + q * 0.35) * K, a0 + q * 2.1, (0.5 + q * 0.4) * K), rx, ry, tone: r.gauss() });
      grow2(trunk[trunk.length - 1 - q], foot(clumps[clumps.length - 1]), 1.2, clumps.length - 1);
    }
  } else if (h.open) {
    const O = h.open, per = Math.ceil(h.clumps / O.lobes), dome = O.dome ?? 0, G = O.groups ?? 0;
    // Lobes climb a spiral around the bole so every side carries some and gaps stay open between them.
    const lobes: { a: number; f: number; e: number }[] = [];
    for (let i = 0; i < O.lobes; i++) {
      const f = i === O.lobes - 1 ? 1.05 : 0.06 + (0.84 * (i + r.range(0.3, 0.7))) / (O.lobes - 1);
      let a = a0 + i * 2.4 + r.gauss() * 0.15, ff = f, e = r.range(0.92, 1.06);
      if (G && f < 1) {
        // Gather lobes into a few uneven masses.
        const g = i % G, ga = a0 + (g / G) * 6.283 + g * 0.3;
        a = ga + Math.atan2(Math.sin(a - ga), Math.cos(a - ga)) * 0.45; e = 1.12 - g * 0.12; ff = clamp01(f * 0.8 + (g % 2) * 0.18);
      }
      lobes.push({ a, f: ff, e });
    }
    const D = h.H - h.base;
    const trunks: { a: number; path: number[] }[] = [];
    for (let o = 0; o < h.limbs; o++) {
      const a = a0 + (o / h.limbs) * 6.283 + r.gauss() * 0.2, y = h.base + D * r.range(0.3, 0.42) - (O.spread ? D * 0.06 : 0);
      trunks.push({ a, path: limb(onTrunk(h.fork + (o / h.limbs) * (trunkTop - h.fork)), at(y, a, h.R * (O.spread ?? 0.42)), h.lift) });
    }
    lobes.forEach((lb) => {
      const y = h.base + 1.0 + (D - 2.6) * (lb.f > 1 ? lb.f - dome * 0.3 : lb.f);
      // A domed top pulls the upper lobes in along a rounder arc.
      const arc = dome && lb.f > 0.5 ? 1 - dome * ((lb.f - 0.5) / 0.5) ** 2 : 1;
      const e = lb.f > 1 ? 0.4 : Math.max(0.3, (env(y, lb.a) - h.cr * 1.3) * arc) * lb.e;
      const C = at(y, lb.a, e), tone = r.gauss();
      const diff = (t: { a: number }) => Math.abs(Math.atan2(Math.sin(t.a - lb.a), Math.cos(t.a - lb.a)));
      const host = trunks.reduce((b, t) => (diff(t) < diff(b) ? t : b)).path;
      let from = lb.f > 1 ? trunk[trunk.length - 1] : host[Math.min(host.length - 1, Math.floor(host.length * (0.25 + lb.f * 0.9)))];
      // Upper lobes of a long-leadered crown branch straight off the leader.
      if (h.leader > 0.45 && lb.f > 0.5) from = onTrunk(y - h.cr * 2.2);
      const hub = limb(from, [C[0] * 0.85, C[1] - h.cr * 0.7, C[2] * 0.85], h.lift * 0.8);
      for (let k = 0; k < per; k++) {
        const V = O.vary ?? 0.2, rx = h.cr * r.range(1 - V, 1 + V), ry = rx * O.flat * r.range(0.85, 1.15);
        const ang = (k / per) * 6.283 + r.gauss() * 0.4, sp = k === 0 ? 0 : h.cr * O.gap * r.range(0.8, 1.2);
        // Spread the tufts of a lobe across the crown surface.
        const c: V3 = [C[0] - Math.sin(lb.a) * Math.cos(ang) * sp + Math.cos(lb.a) * r.gauss() * 0.3, C[1] + Math.sin(ang) * sp * (lb.f > 1 ? 0.3 : 0.6) - (lb.f > 1 && k ? h.cr * 0.7 * dome * 2 : 0), C[2] + Math.cos(lb.a) * Math.cos(ang) * sp + Math.sin(lb.a) * r.gauss() * 0.3];
        if (dome && lb.f > 1 && k) {
          // Ring the crown's top so it reads as a dome.
          const q = h.cr * 1.3; c[0] = C[0] + Math.cos(ang) * q; c[1] = C[1] - h.cr * 0.55; c[2] = C[2] + Math.sin(ang) * q;
        }
        if (O.inner && k === per - 1 && lb.f < 1) { c[0] = C[0] * (1 - O.inner); c[2] = C[2] * (1 - O.inner); c[1] = C[1] + h.cr * 0.4; }
        clumps.push({ c, rx, ry, tone: tone * 0.7 + r.gauss() * 0.5 });
        grow2(hub[k === 0 ? hub.length - 1 : Math.max(1, hub.length - 2 - (k % 2))], foot(clumps[clumps.length - 1]), h.lift * 0.7, clumps.length - 1);
      }
    });
  } else {
    for (let i = 0; i < h.clumps; i++) {
      const o = i % h.limbs, k = Math.floor(i / h.limbs), per = Math.ceil(h.clumps / h.limbs);
      const f = clamp01(((k + r.range(0.1, 0.9)) / per) * top[o] + (o % 2) * 0.06);
      const rx = h.cr * r.range(0.75, 1.25), ry = rx * r.range(0.6, 0.85);
      const y = h.base + ry * 0.8 + (h.H - h.base - ry * 2.2) * f;
      const a = mainAz[o] + (r.next() * 2 - 1) * (3.4 / h.limbs);
      const e = Math.max(0.2, env(y, a) - rx * 0.9) * reach[o] * (f < 0.25 ? r.range(0.85, 1.05) : r.range(0.6, 1.05));
      clumps.push({ c: add(shift(y), [Math.cos(a) * e, y, Math.sin(a) * e]), rx, ry, tone: r.gauss() });
      owner.push(o);
    }
    clumps.push({ c: add(shift(h.H), [r.gauss() * 0.4, h.H - h.cr * 0.9, r.gauss() * 0.4]), rx: h.cr * 1.2, ry: h.cr * 0.85, tone: r.gauss() });
    owner.push(-1);
    const feed = (pool: number[], i: number) => {
      const to = foot(clumps[i]);
      const sc = (j: number) => { const d = sub(to, nodes[j].p), hz = Math.hypot(d[0], d[2]); return Math.abs(d[1] - hz * 1.3 - 0.3) + len(d) * 0.4 + (d[1] < hz * 0.7 ? 3 : 0); };
      const from = pool.reduce((b, k) => (sc(k) < sc(b) ? k : b), pool[0]);
      pool.push(...limb(from, to, h.lift * 0.8).slice(1, -1));
      nodes[nodes.length - 1].clump = i;
    };
    limb(trunk[trunk.length - 1], foot(clumps[clumps.length - 1]), 1.5);
    nodes[nodes.length - 1].clump = clumps.length - 1;
    for (let o = 0; o < h.limbs; o++) {
      const mine = clumps.map((_, i) => i).filter((i) => owner[i] === o).sort((p, q) => clumps[q].c[1] - clumps[p].c[1]);
      const y0 = h.fork + (o / h.limbs) * (trunkTop - h.fork);
      const pool = limb(onTrunk(Math.min(y0, clumps[mine[0]].c[1] - 1)), foot(clumps[mine[0]]), h.lift).slice(0, -1);
      nodes[nodes.length - 1].clump = mine[0];
      // Nearest first, so tufts chain off one another.
      const rest = mine.slice(1);
      while (rest.length) {
        const near = (i: number) => Math.min(...pool.map((k) => len(sub(foot(clumps[i]), nodes[k].p))));
        rest.sort((p, q) => near(p) - near(q));
        feed(pool, rest.shift()!);
      }
    }
  }

  // Space colonisation inside each clump.
  const total = clumps.reduce((s, c) => s + c.rx * c.rx * c.ry, 0);
  clumps.forEach((c, ci) => {
    const n = Math.round((h.attractors * c.rx * c.rx * c.ry) / total);
    let live: { p: V3; near: number; d: number }[] = [];
    while (live.length < n) {
      const d = r.dir(), q = (0.35 + 0.65 * Math.sqrt(r.next())) * (1 + 0.35 * Math.sin(d[0] * 4 + ci) * Math.cos(d[2] * 4 + d[1] * 3));
      if (d[1] < -0.4 && r.chance(0.7)) continue;
      live.push({ p: [c.c[0] + d[0] * c.rx * q, c.c[1] + d[1] * c.ry * q, c.c[2] + d[2] * c.rx * q], near: -1, d: Infinity });
    }
    let fresh = [nodes.findIndex((nd) => nd.clump === ci)];
    for (let it = 0; it < 40 && live.length && fresh.length; it++) {
      for (const a of live) for (const i of fresh) { const d = len(sub(a.p, nodes[i].p)); if (d < a.d) { a.d = d; a.near = i; } }
      live = live.filter((a) => a.d > h.step * 1.6);
      const pull = new Map<number, V3>();
      for (const a of live) pull.set(a.near, add(pull.get(a.near) ?? [0, 0, 0], norm(sub(a.p, nodes[a.near].p))));
      fresh = [];
      for (const [i, s] of pull) {
        const nd = nodes[i], prev = norm(sub(nd.p, nodes[nd.parent].p));
        const p = madd(nd.p, norm(madd(madd(madd(norm(s), prev, 0.4), UP, 0.1), r.dir(), 0.2)), h.step);
        if (nd.kids.some((k) => len(sub(nodes[k].p, p)) < h.step * 0.5)) continue;
        fresh.push(put(p, i, false, ci));
      }
    }
  });

  // Relax kinks.
  for (let it = 0; it < 3; it++) for (const n of nodes) {
    if (n.parent < 0 || n.kids.length !== 1 || n.p[1] < 1.5) continue;
    n.p = mix(n.p, mix(nodes[n.parent].p, nodes[n.kids[0]].p, 0.5), 0.5);
  }
  // Pipe model, rescaled so the bole has the wanted radius.
  const tipR = 0.01, E = 2.5;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    n.r = n.kids.length ? Math.pow(n.kids.reduce((s, k) => s + Math.pow(nodes[k].r, E), 0), 1 / E) + h.step * 0.0015 : tipR;
  }
  const k = h.tr / nodes[0].r;
  for (const n of nodes) {
    n.r = Math.max(0.008, n.r * k);
    if (h.heavy && n.fixed && n.p[1] > h.fork) n.r = Math.min(h.tr, n.r * (1 + h.heavy * clamp01((n.p[1] - h.fork) / 2.5)));
  }

  // Chains follow the thickest child.
  const chains: Chain[] = [], trunkSet = new Set(trunk);
  const walk = (start: number, from: number, level: number, parent: number, limbId: number) => {
    const id = chains.length, c: Chain = { nodes: from >= 0 ? [from, start] : [start], level, parent, phase: r.next(), limb: limbId };
    chains.push(c);
    let i = start;
    const side: number[][] = [];
    while (nodes[i].kids.length) {
      const ks = [...nodes[i].kids].sort((a, b) => nodes[b].r - nodes[a].r);
      // Keep the leader as the trunk of a tiered crown.
      if ((h.tiers || h.leader > 0.45) && level === 0 && trunkSet.has(nodes[i].kids[0]) && nodes[i].kids[0] !== ks[0]) ks.sort((a, b) => +trunkSet.has(b) - +trunkSet.has(a));
      for (const s of ks.slice(1)) side.push([s, i]);
      i = ks[0]; c.nodes.push(i);
    }
    for (const [s, f] of side) walk(s, f, level + 1, id, level === 0 ? chains.length : limbId);
  };
  walk(0, -1, 0, -1, 0);
  return { nodes, chains, clumps, centre: add(shift(mid), [0, mid, 0]), habit: h };
}

export const flat = (d: V3): V3 => { const c = cross(d, UP); return dot(c, c) < 1e-4 ? [1, 0, 0] : norm(c); };
