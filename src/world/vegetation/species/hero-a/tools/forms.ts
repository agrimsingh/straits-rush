// Skeletons for the second wave of city trees: tiered bucida, trumpet tree, banyan and casuarina.
import { Rng, clamp01, len, madd, mix, norm, rotate, sub, type V3 } from '../../../core/build';
import { TAU, Tree, colonise, dirAE, perp, soften, type Habit, type Node } from './grow';

const UP: V3 = [0, 1, 0];
const az = (d: V3) => Math.atan2(d[2], d[0]);

/** Trunk from below ground to `top`, tapering to `end` of its base radius. */
function trunk(T: Tree, top: number, end: number, la: number, step: number): number[] {
  const { r, h } = T, ld = dirAE(la, 0), sd = dirAE(la + 1.57, 0), ph = r.range(0, TAU);
  let k = T.add([0, -0.4, 0], -1, { fixed: h.tr });
  const out = [k];
  for (let y = 0; y <= top + 0.01; y += step) {
    const t = y / top, p = madd(madd([0, y, 0], ld, h.lean * Math.pow(t, 1.4)), sd, Math.sin(t * 4 + ph) * 0.25 * h.tr * t + 0.1 * (h.k ?? 1) * Math.sin(t * 5 + ph) * t);
    k = T.add(p, k, { fixed: h.tr * (1 - (1 - end) * Math.pow(t, 1.2)) }); out.push(k);
  }
  return out;
}
const atY = (T: Tree, tr: number[], y: number) => tr.reduce((b, k) => (Math.abs(T.n[k].p[1] - y) < Math.abs(T.n[b].p[1] - y) ? k : b), tr[1]);
const along = (ch: number[], f: number) => ch[Math.max(0, Math.min(ch.length - 1, Math.round(f * (ch.length - 1))))];

/** A side branch leaving node `k`. */
function branch(T: Tree, k: number, a: number, L: number, e0: number, e1: number, share: number, growFrom = 0.4): number[] {
  const P = T.n[k], e = madd(P.p, dirAE(a, (e0 + e1) / 2), L);
  return T.arc(k, norm(mix(P.dir, dirAE(a, e0), 0.8)), e, dirAE(a, e1), Math.max(0.012, P.fixed * share), 0.012, { order: P.order + 1, sys: P.sys }, 0.38, growFrom, 0.6 * (T.h.k ?? 1));
}

/** Bucida: a slim leader carrying whorls of near-level limbs in pagoda tiers. */
function bucida(T: Tree, v: number, la: number) {
  const { r, h } = T, tr = trunk(T, h.H - 0.9, 0.15, la, 0.25), R = h.W / 2 - 0.45;
  const tiers = v ? 5 : 4, span = h.H - 1.2 - h.base;
  T.centre = [0, h.base + span * 0.45, 0];
  let a0 = la, sys = 0;
  for (let t = 0; t < tiers; t++) {
    // Uneven spacing, uneven limbs and a gap in each tier loosen the pagoda.
    const f = t / (tiers - 1), y = h.base + span * f + (t && t < tiers - 1 ? r.range(-0.2, 0.2) * (span / (tiers - 1)) : 0), n = f > 0.9 ? 4 : 5 + r.int(2), skip = r.int(n);
    // Widest around the second tier, narrowing to a rounded top.
    const w = (f < 0.3 ? 0.9 + 0.33 * f : 1 - 0.55 * Math.pow((f - 0.3) / 0.7, 1.3)) * (v ? 0.95 : 1);
    a0 += r.range(0.6, 1.6);
    for (let i = 0; i < n; i++) {
      if (i === skip || (i > 2 && r.chance(0.15))) continue;
      const a = a0 + (i / n) * TAU + r.gauss() * 0.3, k = atY(T, tr, y + r.gauss() * 0.12), P = T.n[k];
      const L = R * w * r.range(0.72, 1.1), rise = L * (0.15 + 0.2 * f) + r.gauss() * 0.1;
      const e = madd(madd(P.p, dirAE(a, 0), L), UP, rise);
      const ch = T.arc(k, dirAE(a, 0.4 + 0.2 * f), e, dirAE(a, 0.2 + 0.2 * f), Math.min(P.fixed * 0.6, 0.025 + L * 0.016), 0.01, { order: 1, sys: sys++ }, 0.4, 0.3, 0.3);
      const tone = r.gauss();
      for (let q = 0.35; q < 0.95; q += 0.45 / Math.max(1, L)) for (const sg of [-1, 1]) {
        if (r.chance(0.3)) continue;
        const c = along(ch, q + r.gauss() * 0.04), SL = (L * (1 - q) * 0.55 + 0.3) * r.range(0.8, 1.2);
        const sp = branch(T, c, a + sg * r.range(0.6, 1.0), SL, 0.12, 0.12, 0.6);
        T.masses.push({ c: madd(T.n[along(sp, 0.8)].p, UP, 0.08), rx: 0.65, ry: 0.16, sys, tone });
      }
      T.masses.push({ c: madd(e, UP, 0.1), rx: 0.8, ry: 0.18, sys, tone });
    }
  }
  const top = T.n[tr[tr.length - 1]].p;
  T.masses.push({ c: madd(top, UP, 0.1), rx: 0.9, ry: 0.3, sys, tone: 0.3 });
}

/** Trumpet tree: a straight bole that forks into steep, repeatedly forking limbs under an oval crown. */
function trumpet(T: Tree, v: number, la: number) {
  const { r, h } = T, tr = trunk(T, h.fork, 0.85, la, 0.4), R = h.W / 2 - 0.9, D = h.H - 0.9 - h.base;
  T.centre = [0, h.base + D * 0.45, 0];
  const env = (a: number, u: number, rho: number): V3 => {
    const w = Math.sqrt(Math.max(0.05, 1 - ((u - 0.42) / (u < 0.42 ? 0.75 : 0.66)) ** 2));
    return [Math.cos(a) * R * w * rho, h.base + u * D, Math.sin(a) * R * w * rho];
  };
  for (let i = 0; i < h.limbs; i++) {
    const lead = i === h.limbs - 1, a = la + (i / (h.limbs - 1)) * TAU + r.gauss() * 0.3;
    const from = tr[tr.length - 1 - (lead ? 0 : [2, 1, 3][i % 3])], u = lead ? 0.75 : [0.45, 0.62, 0.35][i % 3] + r.gauss() * 0.05;
    const e = env(a, u, lead ? 0.3 : 0.7), tone = r.gauss();
    const ch = T.arc(from, dirAE(a, lead ? 1.4 : r.range(1.0, 1.2)), e, dirAE(a + r.gauss() * 0.3, lead ? 1.3 : 0.9), h.tr * (lead ? 0.7 : 0.62), 0.05, { order: 1, sys: i }, 0.4, 0.6);
    T.masses.push({ c: madd(e, UP, 0.4), rx: 1.7, ry: 1.2, sys: i, tone });
    for (let j = 0; j < 6; j++) {
      const k = along(ch, 0.35 + 0.1 * j + r.range(0, 0.05)), P = T.n[k];
      const a2 = lead ? a + j * 1.1 : a + (j % 2 ? 1 : -1) * r.range(0.4, 1.0);
      const e2 = env(a2, clamp01((lead ? 0.6 : u - 0.3) + r.range(0, lead ? 0.38 : 0.6)), r.range(0.75, 1.05));
      e2[1] = Math.max(e2[1], P.p[1] + 0.5 * len(sub(e2, P.p)) * 0.6 + 0.3);
      const sp = T.arc(k, norm(mix(P.dir, norm(sub(e2, P.p)), 0.65)), e2, dirAE(az(sub(e2, P.p)), 1.0), Math.min(P.fixed * 0.7, 0.1), 0.025, { order: 2, sys: i }, 0.4, 0.5);
      T.masses.push({ c: madd(e2, UP, 0.3), rx: (r.range(1.5, 1.9) / h.open) * (v ? 1.05 : 1), ry: r.range(1.0, 1.3), sys: i, tone: tone * 0.5 + r.gauss() * 0.6 });
      T.masses.push({ c: madd(T.n[along(sp, 0.6)].p, UP, 0.5), rx: 1.2, ry: 0.9, sys: i, tone });
    }
  }
}

/** Banyan: a massive short trunk, heavy limbs spreading low and wide, and a deep dense dome. */
function banyan(T: Tree, la: number) {
  const { r, h } = T, tr = trunk(T, h.fork, 0.85, la, 0.4), R = h.W / 2 - 1.6, top = h.H - 1.3, D = top - h.base;
  const ph = r.range(0, TAU);
  const dome = (rho: number, a: number, dy = 0): V3 => {
    const q = rho * R * (1 + 0.06 * Math.sin(3 * a + ph));
    // Broad shoulders and a lumpy top.
    const lump = 0.7 * Math.sin(4 * a + ph + rho * 4) * Math.min(1, rho * 2) + 0.4 * Math.sin(7 * a - ph);
    return [Math.cos(a) * q, h.base + 3.5 + (D - 4.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(rho, 1), 3)), 0.5) + lump + dy, Math.sin(a) * q];
  };
  T.centre = [0, h.base + D * 0.4, 0];
  const limbs: number[] = [];
  for (let i = 0; i < h.limbs; i++) {
    const a = la + (i / h.limbs) * TAU + r.gauss() * 0.15, from = tr[tr.length - 1 - [0, 2, 1, 3, 1][i % 5]];
    const main = T.arc(from, dirAE(a, r.range(0.6, 0.8)), dome(r.range(0.85, 0.95), a, -3.0), dirAE(a, 0.05), h.tr * r.range(0.58, 0.66), 0.1, { order: 1, sys: i }, 0.42, 0.7);
    limbs.push(...main.slice(Math.floor(main.length * 0.4)));
    for (const [f, rho, da, lift] of [[0.2, 0.45, 0.5, 1.1], [0.3, 0.7, -0.6, 0.9], [0.42, 0.8, 0.55, 0.75], [0.58, 0.95, -0.45, 0.45], [0.68, 0.95, 0.4, 0.35]]) {
      const k = along(main, f + r.gauss() * 0.03), P = T.n[k], e = dome(rho, a + da + r.gauss() * 0.1, -2.6);
      e[1] = Math.max(e[1], P.p[1] + 0.8);
      const a2 = az(sub(e, P.p));
      const sp = T.arc(k, norm(mix(P.dir, dirAE(a2, lift), 0.65)), e, dirAE(a2, 0.5), Math.min(P.fixed * 0.65, 0.3), 0.05, { order: 2, sys: i }, 0.38, 0.6);
      limbs.push(...sp.slice(Math.floor(sp.length * 0.4)));
    }
  }
  const sites: V3[] = [];
  for (let t = 0; t < 4000 && sites.length < 130; t++) {
    // Most on the shell, the rest hanging down the flanks in an uneven skirt.
    const low = r.chance(0.4), rho = low ? r.range(0.9, 1.0) : Math.sqrt(r.next()) * 0.95, a = r.range(0, TAU);
    const skirt = 3.0 + 0.6 * Math.sin(3 * a + ph * 2);
    const p = dome(rho, a, low ? -r.range(0.5, skirt) : r.gauss() * 0.35 - 0.3);
    if (sites.some((q) => len(sub(q, p)) < 2.1)) continue;
    sites.push(p);
    const e = madd(p, UP, -0.5);
    let best = limbs[0], bc = 1e9;
    for (const k of limbs) { const d = sub(e, T.n[k].p), c = len(d) + Math.max(0, -d[1]); if (c < bc) { bc = c; best = k; } }
    const P = T.n[best], d = sub(e, P.p);
    if (len(d) > 1.5) limbs.push(...T.arc(best, norm(mix(P.dir, norm(d), 0.6)), e, norm(d), Math.min(0.1, P.fixed * 0.7), 0.03, { order: 3, sys: P.sys }, 0.3, 0.5).slice(1));
    T.masses.push({ c: p, rx: r.range(2.0, 2.5), ry: r.range(1.4, 1.8), sys: P.sys, tone: r.gauss() * 0.8 });
  }
}

/** Casuarina: one tall straight leader with upswept limbs and an open, irregular conical crown. */
function casuarina(T: Tree, la: number) {
  const { r, h } = T, tr = trunk(T, h.H - 1.8, 0.1, la, 0.5), R = h.W / 2 - 0.9, span = h.H - 3 - h.base;
  T.centre = [0, h.base + span * 0.4, 0];
  let sys = 0;
  for (let y = h.base; y < h.base + span; y += r.range(0.4, 0.9)) {
    const f = (y - h.base) / span, a = la + sys * 2.4 + r.gauss() * 0.4, k = atY(T, tr, y), P = T.n[k];
    const w = f < 0.4 ? 0.75 + 0.75 * f : 1.05 - 0.75 * Math.pow((f - 0.4) / 0.6, 1.3);
    const L = Math.max(0.9, R * w * r.range(0.75, 1.1)), e = madd(madd(P.p, dirAE(a, 0), L), UP, L * r.range(0.25, 0.6));
    const ch = T.arc(k, dirAE(a, 0.25), e, dirAE(a, 0.7), Math.min(P.fixed * 0.6, 0.05 + L * 0.03), 0.015, { order: 1, sys: sys++ }, 0.4, 0.55);
    const tone = r.gauss();
    for (let j = 0; j < 5; j++) {
      const sp = branch(T, along(ch, 0.45 + j * 0.1), a + (j % 2 ? 1 : -1) * r.range(0.5, 1.0), L * r.range(0.3, 0.5) + 0.4, 0.3, 0.5, 0.6, 0.2);
      T.masses.push({ c: T.n[along(sp, 0.8)].p, rx: 1.2, ry: 0.7, sys, tone });
    }
    T.masses.push({ c: e, rx: 1.3, ry: 0.9, sys, tone });
  }
  T.masses.push({ c: madd(T.n[tr[tr.length - 1]].p, UP, 0.2), rx: 1.1, ry: 1.0, sys, tone: 0.2 });
}

/** Per-form growth settings: colonisation step, influence, kill radius, attractor density, pipe radius. */
const GROW = {
  bucida: { step: 0.2, infl: 1.2, kill: 0.3, dens: 160, pipe: 0.006, twigs: 160, tw: 0.35 },
  trumpet: { step: 0.35, infl: 3.5, kill: 0.55, dens: 12, pipe: 0.012, twigs: 200, tw: 0.6 },
  banyan: { step: 0.5, infl: 4.5, kill: 0.9, dens: 4, pipe: 0.016, twigs: 200, tw: 0.9 },
  casuarina: { step: 0.4, infl: 3, kill: 0.7, dens: 8, pipe: 0.009, twigs: 300, tw: 0.8 },
};

export function growForm(v: number, h: Habit): Tree {
  const r = new Rng(h.seed!), T = new Tree(r, h), la = r.range(0, TAU), G = GROW[h.form!];
  if (h.form === 'bucida') bucida(T, v, la);
  else if (h.form === 'trumpet') trumpet(T, v, la);
  else if (h.form === 'banyan') banyan(T, la);
  else casuarina(T, la);
  colonise(T, G.step, G.infl, G.kill, G.dens, h.clear + 0.5 * (h.k ?? 1));
  if (h.form === 'trumpet' || h.form === 'banyan') soften(T);
  const N = T.n;
  for (let k = N.length - 1; k > 0; k--) {
    const n = N[k];
    if (!n.kids.length) n.load = 1;
    const pipe = G.pipe * Math.pow(n.load, 0.42);
    n.r = n.fixed ? Math.max(n.fixed, pipe * 0.9) : pipe;
    N[n.parent].load += n.load;
  }
  N[0].r = N[0].fixed;
  for (let k = 1; k < N.length; k++) {
    const n = N[k], P = N[n.parent];
    if (n.sys >= 0) n.r = Math.min(n.r, P.r * (P.kids[0] === k ? 1 : 0.85));
  }
  // Keep the authored continuation first.
  for (const n of N) n.kids.sort((a, b) => (N[b].sys < 0 ? 1 : 0) - (N[a].sys < 0 ? 1 : 0) || N[b].r - N[a].r);
  const walk = (k: number, order: number) => { N[k].order = order; N[k].kids.forEach((c, i) => walk(c, i ? order + 1 : order)); };
  walk(0, 0);
  const maxD = Math.max(...N.map((n) => n.dist)), K = h.k ?? 1;
  for (let k = 1; k < N.length; k++) {
    const n = N[k], P = N[n.parent];
    n.bend = clamp01(n.p[1] / h.H) * 0.6 + 0.4 * (n.dist / maxD);
    n.osc = P.osc > 0 || (n.sys >= 0 && n.r < 0.12 * K) ? clamp01(P.osc + ((n.dist - P.dist) / (7 * K)) * 1.1) : 0;
    n.phase = P.osc > 0 ? P.phase : r.next();
  }
  for (let it = 0; it < 4; it++) for (let k = 1; k < N.length; k++) {
    const n = N[k];
    if (!n.fixed && n.kids.length) n.p = mix(n.p, mix(N[n.parent].p, N[n.kids[0]].p, 0.5), 0.5);
  }
  for (let k = 1; k < N.length; k++) N[k].dir = norm(sub(N[k].p, N[N[k].parent].p));
  // Secondary twigs under the outer sprays.
  const sites: number[] = [];
  N.forEach((n: Node, k) => { if (n.sys >= 0 && n.kids.length && n.load > 2 && n.load < 30 && n.p[1] > h.clear) sites.push(k); });
  const want = Math.min(sites.length, G.twigs), lift = h.form === 'trumpet' ? 0.4 : h.form === 'bucida' ? 0.1 : -0.3;
  for (let i = 0; i < want; i++) {
    const k = sites[Math.floor(((i + r.next()) * sites.length) / want)], P = N[k];
    let d = norm(madd(madd(P.dir, rotate(perp(P.dir), P.dir, r.range(0, TAU)), 1.1), UP, lift));
    if (h.form === 'bucida') d = norm([d[0], d[1] * 0.3, d[2]]);
    const L = G.tw * r.range(0.8, 1.3);
    const o = { r: G.pipe * 0.8, load: 1, order: P.order + 1, bend: P.bend, osc: Math.min(1, P.osc + 0.1), phase: P.phase, twig: true };
    const m = T.add(madd(P.p, d, L * 0.55), k, { ...o, r: Math.min(P.r * 0.8, G.pipe * 1.4) });
    T.add(madd(madd(N[m].p, d, L * 0.45), UP, lift * 0.4 * L), m, o);
  }
  return T;
}
