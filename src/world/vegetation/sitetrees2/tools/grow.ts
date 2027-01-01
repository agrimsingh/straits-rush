// Skeletons of the trees beside Shenton Way. Each form lays out its own scaffold and leafy clumps;
// fine branches then fill the clumps by space colonisation, as in species/hero-b/tools/grow.ts.
import { Rng, add, clamp01, cross, len, madd, mix, norm, sub, type V3 } from '../../core/build';
import type { Chain, Clump, Habit, Node, Skeleton } from '../../species/hero-b/tools/grow';

const UP: V3 = [0, 1, 0];

export interface Shape {
  form: 'spire' | 'gum' | 'umbrella' | 'broad';
  H: number; R: number; base: number; fork: number; tr: number; cr: number; step: number; attractors: number;
  lean: [number, number];
  /** Height of the widest point, as a share of the crown. */
  waist: number;
  /** Higher values keep the crown full further up. */
  taper: number;
  /** Whorls or tiers, and limbs in each. */
  n: number; per: number;
  /** Unevenness of limb lengths and how often one is missing. */
  irreg: number; gap: number;
  /** Clump height over width. */
  flat: number;
  /** Rise of the limbs. */
  rise: number;
  /** Above this share of the crown the whorls thin out. */
  open?: number;
  /** Weight of inner tufts on a spire; number of low boughs under an umbrella. */
  core?: number;
  /** How much heavier one side of an umbrella is. */
  lop?: number;
  /** Number of flat layers an umbrella's limbs are stacked in. */
  layers?: number;
}

/** A clump whose sprays grow along `d`, carrying `w` times its share. */
export interface Tuft extends Clump { d?: V3; w?: number }

export function grow(S: Shape, seed: string): Skeleton {
  const r = new Rng(seed), nodes: Node[] = [], clumps: Tuft[] = [];
  const put = (p: V3, parent: number, fixed = false, clump = -1) => {
    const i = nodes.length;
    nodes.push({ p, parent, kids: [], r: 0, fixed, clump });
    if (parent >= 0) nodes[parent].kids.push(i);
    return i;
  };
  const D = S.H - S.base, ph = [r.range(0, 6), r.range(0, 6)];
  const shift = (y: number): V3 => { const f = clamp01(y / S.H) ** 1.3; return [S.lean[0] * f, 0, S.lean[1] * f]; };
  const at = (y: number, a: number, e: number): V3 => add(shift(y), [Math.cos(a) * e, y, Math.sin(a) * e]);
  const leader = S.form === 'umbrella' ? (S.layers ? 0.75 : 0.4) : S.form === 'broad' ? 0.75 : 0.93;
  const trunkTop = S.fork + (S.H - S.fork) * leader;
  const wob = S.form === 'spire' ? 0.02 : S.form === 'umbrella' ? 0.12 : 0.08;
  let cur = put([0, -0.4, 0], -1, true);
  const trunk: number[] = [cur];
  for (let y = 0; y <= trunkTop; y += y < 1.2 ? 0.3 : S.step) {
    const w = clamp01(y / 3) * wob;
    cur = put(add(shift(y), [Math.sin(y * 0.9 + ph[0]) * w, y, Math.cos(y * 0.7 + ph[1]) * w]), cur, true); trunk.push(cur);
  }
  const onTrunk = (y: number) => trunk.reduce((b, i) => (Math.abs(nodes[i].p[1] - y) < Math.abs(nodes[b].p[1] - y) ? i : b), trunk[0]);
  /** A curved limb. `bend` > 0 arches it upward, < 0 lets it sag. */
  const limb = (from: number, to: V3, bend = 0.1, side = 0.05) => {
    const o = nodes[from].p, L = len(sub(to, o)), out = norm([to[0] - o[0], 0, to[2] - o[2]]), lat = cross(out, UP), sg = r.gauss() * side;
    const c1 = madd(madd(mix(o, to, 0.33), UP, L * bend), lat, L * sg), c2 = madd(madd(mix(o, to, 0.7), UP, L * bend * 0.7), lat, L * sg * 0.6);
    const n = Math.max(3, Math.round(L / S.step)), path = [from];
    let k = from, w: V3 = [0, 0, 0], vel: V3 = [0, 0, 0];
    for (let i = 1; i <= n; i++) {
      const t = i / n, A = mix(o, c1, t), B = mix(c1, c2, t), C = mix(c2, to, t);
      if (i % 4 === 1) vel = r.dir();
      w = madd(w, vel, S.step * 0.12);
      k = put(madd(mix(mix(A, B, t), mix(B, C, t), t), w, Math.sin(t * 3.14)), k, true); path.push(k);
    }
    return path;
  };
  const pick = (p: number[], t: number) => p[Math.max(0, Math.min(p.length - 1, Math.round(t * (p.length - 1))))];
  /** Grow a limb into a new clump. */
  const feed = (from: number, c: V3, rx: number, ry = rx * S.flat, bend = 0.1, tone = r.gauss()) => {
    const s = shift(c[1]), i = clumps.length;
    clumps.push({ c, rx, ry, tone });
    const p = limb(from, [c[0] + (s[0] - c[0]) * 0.12, c[1] - ry * 0.5, c[2] + (s[2] - c[2]) * 0.12], bend);
    nodes[p[p.length - 1]].clump = i;
    return p;
  };
  const prof = (t: number) => {
    if (t < S.waist) return 0.8 + 0.2 * Math.sin((Math.max(0, t) / S.waist) * Math.PI / 2);
    const u = clamp01((t - S.waist) / (1 - S.waist));
    return Math.max(0.12, (1 - u ** S.taper) ** (S.taper > 2 ? 0.6 : 0.8));
  };
  const a0 = r.range(0, 6.28);
  /** A leafy tuft at the end of a branch, its sprays growing along `d`. */
  const tuft = (from: number, c: V3, rx: number, ry: number, d: V3, w = 1, bend = 0.05, tone = r.gauss()) => {
    const i = clumps.length;
    clumps.push({ c, rx, ry, tone, d: norm(d), w });
    const p = limb(from, c, bend);
    nodes[p[p.length - 1]].clump = i;
    return p;
  };
  const hz = (a: number, y = 0): V3 => [Math.cos(a), y, Math.sin(a)];

  if (S.form === 'spire') {
    // Agathis robusta: many short, nearly level limbs in loose whorls around one straight leader.
    const open = S.open ?? 1, notch = Array.from({ length: Math.round(S.gap * 30) }, () => [r.range(0.35, 0.9), r.range(0, 6.28)]);
    let b0 = a0;
    for (let k = 0; k < S.n; k++) {
      const f = k / (S.n - 1), y = S.base + 0.25 + (D - 1.1) * f + r.gauss() * 0.08, loose = clamp01((f - open) / 0.3);
      const n = Math.max(3, Math.round(S.per * (1 - f * 0.3))), wk = 1 + r.gauss() * S.irreg * 0.35, tone = r.gauss();
      b0 += r.range(0.5, 1.3);
      for (let j = 0; j < n; j++) {
        const a = b0 + (j / n) * 6.283 + r.gauss() * 0.25, y0 = y + r.gauss() * 0.1, from = onTrunk(y0);
        const cut = notch.some(([t, b]) => Math.abs(f - t) < 0.035 && Math.cos(a - b) > 0.6);
        const rx = Math.min(S.cr, 0.22 + S.R * prof(f) * 0.3) * r.range(0.85, 1.15), ry = rx * S.flat;
        const up = S.rise + 0.5 * f * f + r.gauss() * 0.15;
        if (cut || (j > 0 && r.chance(S.gap + loose * 0.25))) {
          if (S.core) tuft(from, at(y0 + 0.1, a, S.R * prof(f) * (0.55 - 0.25 * loose)), rx, ry, hz(a, up), 0.8 - 0.4 * loose);
          continue;
        }
        const ext = Math.max(0.1, S.R * prof(f) * wk * Math.max(0.8, Math.min(1.25, 1 + r.gauss() * S.irreg)) * (1 + 0.07 * Math.cos(a)));
        const p = tuft(from, at(y0 + ext * up * 0.6, a, ext), rx, ry, hz(a, up), 1, -0.06, tone * 0.6 + r.gauss() * 0.6);
        if (ext > 0.7) {
          const sg = (j + k) % 2 ? 1 : -1, m = nodes[pick(p, 0.55)].p;
          tuft(pick(p, 0.55), madd(m, norm(hz(a + sg * 1.2, 0.15)), rx * 0.9), rx * 0.85, ry, hz(a + sg * 0.7, up), S.core ?? 0.5, 0, tone);
          if (S.core && ext > 1.0) tuft(pick(p, 0.4), madd(nodes[pick(p, 0.4)].p, norm(hz(a - sg * 1.2, 0.2)), rx * 0.8), rx * 0.8, ry, hz(a - sg * 0.6, up), S.core, 0, tone);
        }
      }
    }
    for (let q = 0; q < 3; q++) tuft(onTrunk(trunkTop - 0.5 - q * 0.4), at(S.H - 0.55 - q * 0.4, a0 + q * 2.1, 0.05 + q * 0.15), S.cr * (0.5 + q * 0.12), S.cr * 0.7, hz(a0 + q * 2.1, 2.5 - q), 0.9);
  } else if (S.form === 'gum') {
    // Tristaniopsis whiteana: an uneven, airy crown of flattened tufts on rising limbs off a slim stem.
    const oval = (t: number) => Math.max(0.25, Math.sin(Math.PI * (0.25 + 0.72 * t)) ** 0.8);
    let a = a0;
    for (let k = 0; k < S.n; k++) {
      a += 2.4 + r.gauss() * 0.3;
      const t = clamp01(0.08 + (0.82 * k) / (S.n - 1) + r.gauss() * 0.04), tone = r.gauss();
      if (k > 1 && r.chance(S.gap)) continue;
      const ext = Math.max(0.2, S.R * oval(t) * Math.min(1.25, 1 + r.gauss() * S.irreg) * (1 + 0.14 * Math.cos(a)));
      const y = S.base + 0.4 + (D - 1.1) * t, y0 = Math.max(S.fork, y - ext * S.rise - 0.4), rx = S.cr * r.range(0.8, 1.2);
      const p = tuft(onTrunk(y0), at(y, a, ext), rx, rx * S.flat, hz(a, 0.5), 1, 0.1, tone);
      for (let j = 0; j < S.per; j++) {
        const sg = j % 2 ? 1 : -1, u = 0.45 + (0.4 * j) / S.per, m = nodes[pick(p, u)].p, b = a + sg * r.range(0.7, 1.3);
        const d = norm(hz(b, r.range(0.1, 0.7)));
        tuft(pick(p, u), madd(m, d, rx * r.range(0.8, 1.3)), rx * 0.85, rx * 0.8 * S.flat, d, 0.8, 0.08, tone * 0.7 + r.gauss() * 0.5);
      }
    }
    tuft(trunk[trunk.length - 1], at(S.H - 0.6, a0, 0.2), S.cr, S.cr * 0.75, hz(a0, 2));
  } else if (S.form === 'umbrella' && S.layers) {
    // Limbs leave the stem at several heights and each ends in a flat, separate pad of tufts.
    const L = S.layers, lop = S.lop ?? 0.2;
    for (let i = 0; i < S.n; i++) {
      const l = i % L, t = clamp01((L > 1 ? l / (L - 1) : 0) * 0.85 + r.range(0, 0.2)), a = a0 + i * 2.4 + r.gauss() * 0.25, tone = r.gauss();
      const ext = S.R * (1 - (L > 2 ? 0.4 : 0.35) * t) * (1 + lop * Math.cos(a)) * (1 + r.gauss() * S.irreg * 0.6);
      const y = S.base + 0.2 + (D - 0.8) * t + r.gauss() * 0.2, y0 = Math.max(S.fork, y - 0.8 - ext * S.rise);
      const hub = limb(onTrunk(y0), at(y - 0.25, a, ext * 0.6), 0.08, 0.1);
      for (let j = 0; j < S.per; j++) {
        if (j > 1 && r.chance(S.gap)) continue;
        const u = (j + r.next()) / S.per, e = ext * (0.5 + 0.55 * u), b = a + r.range(-1, 1) * Math.min(1.0, 0.95 / Math.max(0.8, e));
        const rx = S.cr * r.range(0.8, 1.2), yy = y + 0.4 * (1 - u) + r.gauss() * 0.12;
        tuft(pick(hub, r.range(0.6, 1)), at(yy, b, e), rx, rx * S.flat, hz(b, 0.35 - 0.35 * u), 1, 0.08, tone * 0.7 + r.gauss() * 0.5);
      }
    }
    for (let q = 0; q < 5; q++) {
      const e = q ? S.R * r.range(0.15, 0.35) : 0.05, b = a0 + q * 2.4;
      tuft(trunk[trunk.length - 1], at(S.H - 0.45 - (q ? 0.25 : 0), b, e), S.cr, S.cr * S.flat, hz(b, 0.6), 1);
    }
  } else if (S.form === 'umbrella') {
    // A long bare stem that forks high into spreading limbs under a shallow, uneven dome of small tufts.
    const hubs: { a: number; p: number[]; k: number; lift: number }[] = [];
    const dome = (e: number) => S.base + 0.3 + (D - 0.9) * (1 - clamp01(e / S.R) ** 2.6);
    for (let i = 0; i < S.n; i++) {
      const a = a0 + (i / S.n) * 6.283 + r.gauss() * 0.25, k = (1 + (S.lop ?? 0.16) * Math.cos(a)) * (1 + r.gauss() * S.irreg * 0.6), lift = r.gauss() * 0.22;
      const y0 = S.fork + (i / S.n) * (trunkTop - S.fork) * 0.8;
      hubs.push({ a, k, lift, p: limb(onTrunk(y0), at(S.base + lift, a, S.R * 0.5 * k), 0.06, 0.1) });
    }
    for (const hb of hubs) {
      const tone = r.gauss();
      for (let j = 0; j < S.per; j++) {
        if (j > 1 && r.chance(S.gap)) continue;
        const u = (j + r.next()) / S.per, e = S.R * (0.35 + 0.65 * Math.sqrt(u));
        const b = hb.a + r.range(-0.55, 0.55) * (6.283 / S.n), y = dome(e) + hb.lift + r.gauss() * 0.14, rx = S.cr * r.range(0.8, 1.2);
        const d = hz(b, 0.7 - 0.7 * (e / S.R));
        tuft(pick(hb.p, r.range(0.5, 1)), at(y, b, e * hb.k), rx, rx * S.flat, d, 1, 0.1, tone * 0.6 + r.gauss() * 0.6);
      }
    }
    for (let q = 0; q < 7; q++) {
      const e = q ? S.R * r.range(0.15, 0.4) : 0.05, b = a0 + q * 2.4;
      tuft(trunk[trunk.length - 1], at(dome(e) + r.gauss() * 0.12, b, e), S.cr, S.cr * S.flat, hz(b, 0.9), 1);
    }
    // One or two lower boughs break the underside.
    for (let q = 0; q < (S.core ?? 1); q++) {
      const hb = hubs[(q * 2 + 1) % hubs.length], b = hb.a + 0.4;
      tuft(pick(hb.p, 0.5), at(S.base - 0.25, b, S.R * 0.7 * hb.k), S.cr * 0.9, S.cr * S.flat, hz(b, 0.1), 0.8, 0.05);
    }
  } else {
    // Syzygium grande: rising limbs under a deep oval crown.
    const hubs: { a: number; p: number[] }[] = [];
    for (let i = 0; i < 4; i++) {
      const a = a0 + i * 1.57 + r.gauss() * 0.2;
      hubs.push({ a, p: limb(onTrunk(S.fork + i * 0.4), at(S.base + D * 0.3, a, S.R * 0.45), 0.12) });
    }
    const oval = (t: number) => Math.max(0.2, Math.sin(Math.PI * (0.18 + 0.8 * t)) ** 0.7);
    for (let i = 0; i < S.n; i++) {
      const t = 0.05 + (0.85 * i) / (S.n - 1), a = a0 + i * 2.4 + r.gauss() * 0.2, tone = r.gauss();
      const e = Math.max(0.3, (S.R * oval(t) - S.cr * 0.9) * (1 + r.gauss() * S.irreg)), y = S.base + 0.8 + (D - 1.8) * t;
      const diff = (b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const host = t > 0.5 ? onTrunk(y - 1.8) : pick(hubs.reduce((m, q) => (diff(q.a) < diff(m.a) ? q : m)).p, 0.3 + t * 1.4);
      const hub = limb(host, at(y - S.cr * 0.7, a, e * 0.8), 0.1);
      for (let j = 0; j < S.per; j++) {
        const rx = S.cr * r.range(0.8, 1.2), ang = (j / S.per) * 6.283 + r.gauss() * 0.4, sp = j ? S.cr * 1.0 : 0;
        const inner = j === S.per - 1 ? 0.55 : 1;
        feed(pick(hub, j ? 0.8 : 1), at(y + Math.sin(ang) * sp * 0.7, a + (Math.cos(ang) * sp) / Math.max(1, e), e * inner), rx, rx * S.flat, 0.1, tone * 0.7 + r.gauss() * 0.5);
      }
    }
    for (let q = 0; q < 4; q++) feed(onTrunk(trunkTop - 0.5), at(S.H - 0.9 - (q ? 0.5 : 0), a0 + q * 2.1, q ? S.cr : 0.1), S.cr);
  }

  const h: Habit = { H: S.H, R: S.R, fork: S.fork, base: S.base, tr: S.tr, limbs: S.per, lift: S.rise, waist: S.waist, lump: S.irreg, lean: S.lean, step: S.step, attractors: S.attractors, leader: S.form === 'umbrella' ? 0.3 : 0.9, clumps: clumps.length, cr: S.cr };
  const mid = S.base + D * S.waist;
  const root = new Map<number, number>();
  nodes.forEach((nd, i) => { if (nd.clump >= 0) root.set(nd.clump, i); });
  // Space colonisation inside each clump.
  const total = clumps.reduce((s, c) => s + c.rx * c.rx * c.ry, 0);
  clumps.forEach((c, ci) => {
    const n = Math.max(6, Math.round((h.attractors * c.rx * c.rx * c.ry) / total));
    let live: { p: V3; near: number; d: number }[] = [];
    while (live.length < n) {
      const d = r.dir(), q = (0.35 + 0.65 * Math.sqrt(r.next())) * (1 + 0.35 * Math.sin(d[0] * 4 + ci) * Math.cos(d[2] * 4 + d[1] * 3));
      if (d[1] < -0.4 && r.chance(0.7)) continue;
      live.push({ p: [c.c[0] + d[0] * c.rx * q, c.c[1] + d[1] * c.ry * q, c.c[2] + d[2] * c.rx * q], near: -1, d: Infinity });
    }
    let fresh = [root.get(ci)!];
    // Tufts start their fine branches inside themselves.
    if (c.d) { const st = h.step * 0.7; for (let q = 0; q < 3; q++) fresh.push(put(madd(c.c, norm(madd(madd(c.d, r.dir(), 0.9), UP, 0.2)), st * 1.5), fresh[0], false, ci)); }
    for (let it = 0; it < 40 && live.length && fresh.length; it++) {
      for (const a of live) for (const i of fresh) { const d = len(sub(a.p, nodes[i].p)); if (d < a.d) { a.d = d; a.near = i; } }
      const st = c.d ? Math.min(h.step, c.rx * 0.4) : h.step;
      live = live.filter((a) => a.d > st * 1.5);
      const pull = new Map<number, V3>();
      for (const a of live) pull.set(a.near, add(pull.get(a.near) ?? [0, 0, 0], norm(sub(a.p, nodes[a.near].p))));
      fresh = [];
      for (const [i, s] of pull) {
        const nd = nodes[i], prev = norm(sub(nd.p, nodes[nd.parent].p));
        const p = madd(nd.p, norm(madd(madd(madd(norm(s), prev, 0.4), UP, 0.1), r.dir(), 0.2)), st);
        if (nd.kids.some((k) => len(sub(nodes[k].p, p)) < st * 0.5)) continue;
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
  return { nodes, chains, clumps, centre: add(shift(mid), [0, S.form === 'umbrella' ? S.base - 0.6 : mid, 0]), habit: h };
}
