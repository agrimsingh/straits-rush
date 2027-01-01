import { Rng, add, cross, len, madd, mix, mul, norm, sub, type V3 } from '../../core/build';
import type { AtlasLookup, PlantLod } from '../../core/model';
import { GOLD, Kit, UP, elev, horiz, lerp, tintVar } from './mesh';

interface Limb { P: V3[]; r0: number; r1: number; depth: number; ph: number; o0: number; o1: number }
interface Tip { p: V3; d: V3; ph: number; s: number; seed: number; tint: V3; bloom: boolean; bare: boolean; o: number }
export interface Skel { limbs: Limb[]; tips: Tip[]; C: V3; kind: 'f' | 'b'; area?: number }

const limb = (sk: Skel, P: V3[], r0: number, r1: number, depth: number, ph: number, o0: number, o1: number) => { sk.limbs.push({ P, r0, r1, depth, ph, o0, o1 }); return P[P.length - 1]; };
const along = (P: V3[], t: number): V3 => { const x = Math.max(0, Math.min(1, t)) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)); return mix(P[i], P[i + 1], x - i); };

type Node = { p: V3; kids: Node[]; tip?: Tip };
const dist = (a: V3, b: V3) => len(sub(a, b));

/** Plumeria: sympodial candelabra routed from the trunk out to rosettes spread over an irregular dome. */
export function growFrangipani(v: number): Skel {
  const r = new Rng('frangi' + v);
  const cfg = [
    { trunk: 0.9, top: 5.0, low: 2.8, C: 2.6, n: 90, bare: 0.03, bloom: 0.38, lob: 0.15 },
    { trunk: 1.15, top: 4.9, low: 3.0, C: 2.7, n: 88, bare: 0.06, bloom: 0.45, lob: 0.17 },
    { trunk: 0.8, top: 5.2, low: 2.8, C: 2.45, n: 88, bare: 0.1, bloom: 0.35, lob: 0.18 },
  ][v % 3];
  const sk: Skel = { limbs: [], tips: [], C: [0, cfg.low - 0.3, 0], kind: 'f' };
  const lean = horiz(r.range(0, 6.28));
  const trunk: V3[] = [[0, -0.3, 0], [0, 0, 0], [0, 0.3, 0], add(madd([0, 0, 0], lean, 0.05), [0, cfg.trunk * 0.7, 0]), add(madd([0, 0, 0], lean, 0.08), [0, cfg.trunk, 0])];
  const top = limb(sk, trunk, 0.17, 0.16, 0, 0, 0, 0);
  const lobes = [r.range(0, 6), r.range(0, 6), r.range(0, 6)];
  const tips: Tip[] = [];
  const lowN = 6;
  for (let i = 0; i < cfg.n + lowN; i++) {
    // Even spiral over the dome's surface, with a few shoots hanging below its rim.
    const low = i >= cfg.n;
    const y = low ? 0 : 1 - (i + r.next()) / cfg.n, az = (low ? lobes[0] + Math.floor((i - cfg.n) / 2) * 2.1 + ((i - cfg.n) % 2) * 0.3 : lobes[0] + i * GOLD) + r.gauss() * 0.08;
    const wob = 1 + cfg.lob * (Math.sin(az * 3 + lobes[0]) * 0.6 + Math.sin(az * 5 + lobes[1]) * 0.4 + Math.sin(az * 9 + y * 8) * 0.5);
    const yy = y, rr = Math.sqrt(1 - yy * yy * 0.98) * cfg.C * wob * (low ? 0.85 : r.range(0.9, 1.04));
    const h = low ? cfg.low - r.range(0.45, 0.75) : cfg.low + (cfg.top - cfg.low) * Math.pow(yy, 0.8) * (1 + 0.05 * Math.sin(az * 2 + lobes[2])) + r.gauss() * 0.1 + 0.25 * Math.sin(az * 5 + y * 5 + lobes[1]);
    // Two notches between main limbs let sky through and break up the outline.
    const notch = Math.max(Math.cos(az - lobes[2]), Math.cos(az - lobes[2] - 2.4));
    if (!low && notch > 0.965 - 0.02 * (1 - y) && y < 0.75) continue;
    const p: V3 = [top[0] + Math.cos(az) * rr, h, top[2] + Math.sin(az) * rr];
    const d = norm([Math.cos(az) * 0.55 * (1 - yy * 0.7) + r.gauss() * 0.12, 1, Math.sin(az) * 0.55 * (1 - yy * 0.7) + r.gauss() * 0.12]);
    const shade = 0.88 + 0.2 * yy;
    tips.push({ p, d, ph: r.next(), s: r.range(1.05, 1.25), seed: r.int(1e6), tint: tintVar(r, [shade, shade, shade * 1.12], 0.08), bloom: r.chance(cfg.bloom), bare: !low && r.chance(cfg.bare), o: 0.7 });
  }
  // Agglomerative clustering into 2–3 way forks.
  type Cl = { n: Node; c: V3; size: number };
  let cl: Cl[] = tips.map((t) => ({ n: { p: t.p, kids: [], tip: t }, c: t.p, size: 1 }));
  while (cl.length > (v === 1 ? 3 : 4)) {
    let bi = 0, bj = 1, bd = Infinity;
    for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const d = dist(cl[i].c, cl[j].c) * (1 + 0.04 * (cl[i].size + cl[j].size)); if (d < bd) { bd = d; bi = i; bj = j; } }
    let grp = [cl[bi], cl[bj]], c = mix(cl[bi].c, cl[bj].c, 0.5);
    let rest = cl.filter((_, i) => i !== bi && i !== bj);
    if (r.chance(0.2) && rest.length > 2) {
      let bk = -1, kd = bd * 1.3;
      rest.forEach((q, i) => { const d = dist(q.c, c); if (d < kd) { kd = d; bk = i; } });
      if (bk >= 0) { grp.push(rest[bk]); rest.splice(bk, 1); }
    }
    const size = grp.reduce((a, q) => a + q.size, 0);
    c = grp.reduce<V3>((a, q) => madd(a, q.c, q.size / size), [0, 0, 0]);
    const lowY = Math.min(...grp.map((q) => q.n.p[1]));
    const drop = Math.max(0.45, Math.min(1.2, bd * 0.75 + 0.2)) * r.range(0.85, 1.15);
    const gapT = Math.max(0.5, dist(c, top)), f = Math.min(0.6, drop / gapT);
    const p: V3 = [lerp(c[0], top[0], f * 0.9), Math.max(top[1] + 0.4, Math.min(lowY - 0.25, lerp(c[1], top[1], f * 1.1))), lerp(c[2], top[2], f * 0.9)];
    rest.push({ n: { p, kids: grp.map((q) => q.n) }, c, size });
    cl = rest;
  }
  const count = (n: Node): number => (n.tip ? 1 : n.kids.reduce((a, q) => a + count(q), 0));
  const route = (o: V3, n: Node, depth: number, ph: number, o0: number) => {
    const end = n.tip ? n.p : n.p, L = dist(o, end), nn = count(n);
    const rad = Math.min(0.13, 0.028 * Math.pow(nn, 0.45) + 0.024);
    const dEnd: V3 = n.tip ? n.tip.d : norm([end[0] * 0.5, 1, end[2] * 0.5]);
    const dOut = norm(sub(end, o));
    // Swing outward first, then rise: the candelabra habit.
    const c1 = madd(o, norm([dOut[0] * 1.2, Math.max(0.3, dOut[1]) + (depth === 1 ? 0.5 : 0), dOut[2] * 1.2]), L * 0.4);
    const c2 = madd(end, dEnd, -L * 0.35);
    const m = L > 1.2 ? 4 : 2, P: V3[] = [];
    for (let i = 0; i <= m; i++) { const t = i / m, a = mix(o, c1, t), b = mix(c1, c2, t), c = mix(c2, end, t); P.push(mix(mix(a, b, t), mix(b, c, t), t)); }
    const o1 = n.tip ? 0.7 : Math.min(0.6, o0 + 0.15);
    limb(sk, P, rad, n.tip ? 0.04 : rad * 0.9, n.tip ? 3 : Math.min(2, depth), ph, o0, o1);
    if (n.tip) { n.tip.ph = (ph + r.range(0, 0.08)) % 1; sk.tips.push(n.tip); }
    for (const q of n.kids) route(end, q, depth + 1, ph, o1);
  };
  for (const q of cl) route(sub(top, [0, r.range(0.05, 0.15), 0]), q.n, 1, r.next(), 0.05);
  return sk;
}

/** Terminalia-style pagoda tiers with drooping sprays. */
export function growBucida(v: number): Skel {
  const r = new Rng('bucida' + v);
  const sk: Skel = { limbs: [], tips: [], C: [0, 3.8, 0], kind: 'b' };
  const H = v ? 6.9 : 6.6;
  const trunk: V3[] = [[0, -0.3, 0]];
  let p: V3 = [0, 0, 0]; trunk.push(p);
  for (let i = 1; i <= 8; i++) { p = [p[0] + r.gauss() * 0.07, (i / 8) * H, p[2] + r.gauss() * 0.07]; trunk.push(p); }
  limb(sk, trunk, 0.115, 0.015, 0, 0, 0, 0.2);
  const tip = (q: V3, d: V3, ph: number, o: number, s = 1) => sk.tips.push({ p: q, d, ph, s: s * r.range(0.85, 1.15), seed: r.int(1e6), tint: tintVar(r, [1, 1, 1], 0.08), bloom: false, bare: false, o });
  const tiers = v ? 5 : 5;
  let y = v ? 2.0 : 2.3, az = r.range(0, 6);
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), n = f > 0.8 ? 3 : 4 + r.int(2);
    az += r.range(0.5, 2);
    for (let i = 0; i < n; i++) {
      if (r.chance(0.15) && i > 1) continue;
      const a = az + (i / n) * 6.28 + r.gauss() * 0.3, o = along(trunk.slice(1), Math.min(0.97, (y + r.range(-0.3, 0.3)) / H));
      const L = lerp(2.6, 1.2, Math.pow(f, 1.3)) * r.range(0.7, 1.08), ph = r.next();
      const P: V3[] = [o];
      let e = r.range(0.2, 0.6) + f * 0.05, ca = a;
      for (let q = 0; q < 5; q++) { P.push(madd(P[q], elev(ca, e), L / 5)); e += (q > 1 ? -0.16 : -0.04) + r.gauss() * 0.08; ca += r.gauss() * 0.15; }
      const o1 = 0.25 + L * 0.25;
      limb(sk, P, 0.02 + L * 0.016, 0.01, 1, ph, 0.05, o1);
      tip(P[5], norm(sub(P[5], P[4])), ph, o1);
      for (let q = 0.35; q < 0.95; q += 0.3 / Math.max(1, L)) {
        for (const s of [-1, 1]) {
          if (r.chance(0.55)) continue;
          const b = along(P, q), SL = L * (1 - q) * r.range(0.35, 0.6) + 0.2, sa = a + s * r.range(0.6, 1.1);
          const mid = madd(b, elev(sa, r.range(0, 0.3)), SL / 2), end = madd(mid, elev(sa - s * 0.3, r.range(-0.2, 0.2)), SL / 2);
          const oo = lerp(0.05, o1, q);
          limb(sk, [b, mid, end], 0.014, 0.006, 2, ph, oo, oo + 0.2);
          tip(end, norm(sub(end, mid)), ph, oo + 0.2); tip(mid, norm(sub(mid, b)), ph, oo + 0.1, 0.9);
        }
        if (q > 0.5) tip(along(P, q + 0.1), norm(elev(a, 0.1)), ph, lerp(0.05, o1, q));
      }
    }
    y += ((H - 0.5 - y) / Math.max(1, tiers - t - 1)) * (t < tiers - 1 ? r.range(0.85, 1.1) : 0);
  }
  for (let i = 0; i < 5; i++) tip(madd(along(trunk.slice(1), 0.95), horiz(i * GOLD), 0.3), elev(i * GOLD, 0.3), i / 6, 0.4, 0.9);
  return sk;
}

/** Greedy grouping of tips into clumps, in tier-friendly order. */
function groups(tips: Tip[], R: number) {
  const out: { c: V3; m: Tip[] }[] = [];
  const sorted = tips.filter((t) => !t.bare).sort((a, b) => b.s - a.s);
  for (const t of sorted) {
    let best = null, bd = R;
    for (const g of out) { const d = len(sub(g.m[0].p, t.p)); if (d < bd) { bd = d; best = g; } }
    if (best) best.m.push(t); else out.push({ c: t.p, m: [t] });
  }
  for (const g of out) g.c = g.m.reduce<V3>((a, t) => madd(a, t.p, 1 / g.m.length), [0, 0, 0]);
  return out;
}
function groupsN(tips: Tip[], n: number) {
  let R = 0.6, g = groups(tips, R);
  for (let i = 0; i < 12 && g.length > n; i++) { R *= 1.15; g = groups(tips, R); }
  return g;
}

const perpTo = (d: V3, a: number): V3 => { const s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)); const u = cross(s, d); return norm([s[0] * Math.cos(a) + u[0] * Math.sin(a), s[1] * Math.cos(a) + u[1] * Math.sin(a), s[2] * Math.cos(a) + u[2] * Math.sin(a)]); };

export function treeLod(sk: Skel, lod: number, atlas: AtlasLookup): PlantLod {
  const k = new Kit(lod, atlas), F = sk.kind === 'f';
  k.H = F ? 5.5 : 7; k.C = sk.C; k.upBias = 0.3;
  const bt: V3 = F ? [1.35, 1.3, 1.25] : [0.85, 0.78, 0.72];
  for (const l of sk.limbs) {
    if (lod === 2 && l.depth > 1 && l.r0 < (F ? 0.09 : 0.07)) continue;
    if (lod === 1 && (F ? l.depth === 3 : l.depth > 1)) continue;
    const sides = F ? [[10, 7, 5, 4], [6, 4, 3, 3], [5, 3, 3, 3]][lod][l.depth] : [[8, 5, 3], [6, 3, 3], [4, 3, 3]][lod][l.depth];
    let P = l.P;
    if (l.depth > 0 && (lod > 0 || (!F && l.P.length > 4))) P = lod === 2 || (lod === 1 && l.depth === 3) ? [l.P[0], l.P[l.P.length - 1]] : lod === 0 && !F ? [l.P[0], along(l.P, 0.35), along(l.P, 0.7), l.P[l.P.length - 1]] : [l.P[0], along(l.P, 0.5), l.P[l.P.length - 1]];
    if (l.depth === 0 && !F && lod) P = [l.P[0], along(l.P, 0.04), along(l.P, 0.4), l.P[l.P.length - 1]];
    const R = P.map((p, i) => {
      const f = i / (P.length - 1), q = lerp(l.r0, l.r1, f);
      if (l.depth === 0) return q * (1 + 0.4 * Math.exp(-Math.max(0, p[1]) * 3));
      return i === 0 ? q * 1.12 : q * (lod === 2 ? 1.3 : 1);
    });
    const tipT: V3 = F && l.depth === 3 ? [1.15, 1.25, 1.0] : bt;
    k.tube('grey', P, R, { sides, tint: (f) => mix(bt, tipT, f), vOff: l.ph, wob: l.depth === 0 ? 0.06 : 0.03, stretchV: l.depth ? 3 : 1, cap: F && l.depth === 0, capEnd: l.r1 * 0.6,
      ao: (f) => (l.depth === 0 ? 0.9 : lerp(0.7, 1, f * 0.5 + l.depth * 0.15)), wind: (f) => ({ phase: l.ph, osc: lerp(l.o0, l.o1, f), bend: k.bend(along(P, f)) + lerp(l.o0, l.o1, f) * 0.2 }) });
  }
  const sf = (t: Tip, fl = 0.6, tint = t.tint) => (p: V3, q: number) => k.surf(p, tint, lerp(0.8, 1, q), t.ph, q * fl, Math.min(1, t.o + q * 0.25), t.o);

  const foliage = (gain: number) => {
    if (F && lod === 0) {
      sk.tips.forEach((t, i) => {
        const r = new Rng(t.seed), at = madd(t.p, t.d, -0.04), outw = k.radial(t.p);
        if (!t.bare) {
          const ax = norm(madd(madd(t.d, outw, 0.3), r.dir(), 0.2)), rt = perpTo(ax, r.range(0, 6)), up = cross(ax, rt);
          const inner = mul(t.tint, 0.85);
          k.card(i % 2 ? 'ros1' : 'ros0', madd(at, ax, 0.06), rt, up, t.s * 1.05, (x, y) => 0.12 - 1.4 * (x * x + y * y), sf(t, 0.4, inner), 0.65, false, i % 4 < 2);
          const ax2 = norm(madd(ax, perpTo(ax, r.range(0, 6)), 0.75)), rt2 = perpTo(ax2, r.range(0, 6));
          k.card(i % 2 ? 'ros0' : 'ros1', madd(at, ax, 0.16), rt2, cross(ax2, rt2), t.s * 0.9, (x, y) => 0.08 + 0.3 * Math.hypot(x, y) - 1.6 * (x * x + y * y), sf(t, 0.5), 0.65);
          const nl = 3, a0 = r.range(0, 6);
          for (let j = 0; j < nl; j++) {
            const f = (j + 0.5) / nl, rd = perpTo(ax, a0 + j * GOLD);
            const side = cross(ax, rd), L = r.range(0.36, 0.44) * t.s, W = L * 0.32;
            const e0 = lerp(0.5, 1.1, f) + r.gauss() * 0.15, e1 = e0 - lerp(1.1, 0.6, f);
            const c = k.cell(j % 2 ? 'leaf0' : 'leaf1'), o = madd(at, ax, 0.06 + f * 0.1);
            const d0 = norm(madd(rd, ax, Math.tan(Math.min(1.3, e0)))), d1 = norm(madd(mul(rd, Math.cos(e1)), ax, Math.sin(e1)));
            const mid = madd(o, d0, L * 0.5), end = madd(mid, d1, L * 0.5), sd = norm(madd(side, ax, r.gauss() * 0.3));
            const P = [o, mid, end], tint: V3 = [t.tint[0] * 1.15, t.tint[1] * 1.12, t.tint[2]];
            k.patch(c, 1, 2, (u, v) => madd(P[Math.round(v * 2)], sd, (u - 0.5) * W), (u, v) => [u, v],
              (p) => k.shadeN(p, cross(sd, d1), 0.6), (p, _u, v) => k.surf(p, tint, lerp(0.75, 1, v), t.ph, v * 0.9, Math.min(1, t.o + v * 0.25), t.o));
          }
        }
        if (t.bloom) {
          const ax = norm(madd(UP, outw, 1.0)), c = madd(madd(t.p, ax, 0.3), UP, 0.12), sc = r.range(1.05, 1.3), rt = perpTo(ax, 0.3);
          k.card('bloom0', c, rt, cross(ax, rt), sc, (x, y) => -2.5 * (x * x + y * y), sf(t, 0.3, [1, 1, 1]), 0.7);
          k.card('bloom1', madd(c, UP, -0.2), norm(cross(UP, outw)), norm(madd(UP, outw, 0.3)), sc, (x) => -2 * x * x, sf(t, 0.3, [1, 1, 1]), 0.7, true);
        }
      });
    } else if (F && lod === 1) {
      sk.tips.forEach((t, i) => {
        if (t.bare) return;
        const r = new Rng(t.seed), outw = k.radial(t.p), sc = t.s * gain;
        const ax = norm(madd(madd(UP, outw, 0.5), r.dir(), 0.2)), rt = perpTo(ax, r.range(0, 6));
        k.card('ros0', madd(t.p, ax, 0.12), rt, cross(ax, rt), sc * 1.1, (x, y) => 0.15 - 1.2 * (x * x + y * y), sf(t), 0.65);
        const hz = norm([outw[0], 0, outw[2] + 1e-3]), rt2 = norm(madd(cross(UP, hz), hz, (i % 2 ? 0.4 : -0.4))), up2 = norm(madd(UP, hz, 0.5));
        k.card('side0', madd(t.p, UP, -0.08), rt2, up2, sc * 1.0, (x, y) => -1.2 * x * x - 0.4 * y * y, sf(t, 0.6, mul(t.tint, 0.9)), 0.65, false, i % 2 === 0);
        if (t.bloom) {
          const a3 = norm(madd(UP, hz, 1.8));
          k.card('bloom0', madd(madd(t.p, outw, 0.5), UP, 0.15), rt2, norm(cross(a3, rt2)), 1.6, () => 0, sf(t, 0.3, [1.1, 1.1, 1.1]), 0.7, true);
        }
      });
    } else if (!F && lod < 2) {
      sk.tips.forEach((t, i) => {
        const r = new Rng(t.seed);
        if (lod === 1 && i % 5 < 2) return;
        const sc = t.s * (lod ? 1.12 : 0.82) * gain;
        const ax = norm(madd(UP, r.dir(), 0.3)), rt = perpTo(ax, r.range(0, 6));
        k.card('buc0', t.p, rt, cross(ax, rt), sc, (x, y) => 0.08 - 0.8 * (x * x + y * y) / sc, sf(t));
        const d = norm([t.d[0], 0.05, t.d[2]]), s = norm(cross(d, UP));
        if (lod === 0 && i % 3 === 0) {
          const o3 = k.radial(t.p), hz = norm([o3[0], 0, o3[2] + 1e-3]);
          k.card('buc1', madd(t.p, UP, -0.3 * sc), norm(cross(UP, hz)), norm(madd(UP, hz, 0.45)), sc * 1.05, (x, y) => -1.2 * x * x / sc - 0.8 * y * y / sc, sf(t), 0.65, false, i % 2 === 0);
        } else if (lod === 0) {
          const ax2 = norm(madd(madd(UP, s, (i % 2 ? 1 : -1) * r.range(0.6, 1.1)), d, r.range(0.1, 0.7)));
          k.card('buc0', madd(madd(t.p, UP, -0.08), d, 0.12), d, norm(cross(ax2, d)), sc * 0.85, (x, y) => 0.08 - 1.5 * (x * x + y * y), sf(t), 0.6, false, true);
        } else {
          const rt2 = norm(madd(d, s, (i % 2 ? 0.8 : -0.8)));
          k.card('buc0', t.p, rt2, norm(madd(UP, cross(rt2, UP), 0.7)), sc * 0.85, (x, y) => -1 * (x * x + y * y) / sc, sf(t), 0.6, false, true);
        }
      });
    } else {
      const g = groupsN(sk.tips, 36);
      g.forEach((grp, gi) => {
        const t = grp.m[0], r = new Rng(t.seed);
        const ext = Math.max(0.3, ...grp.m.map((m) => len(sub(m.p, grp.c))));
        const sc = ((ext * 0.6 + 0.6) / 0.8) * gain;
        const outw = k.radial(grp.c), hz = norm([outw[0], 0, outw[2] + 1e-3]);
        const rt = norm(cross(UP, hz)), name = F ? 'lod-cluster0' : 'lod-cluster1';
        const a1 = norm(madd(UP, hz, 0.3));
        k.card(name, madd(grp.c, UP, F ? 0.15 : 0.05), rt, cross(a1, rt), sc, (x, y) => (0.2 - 0.6 * (x * x + y * y) / (sc * sc)) * sc, sf(t, 0.4), 0.7);
        const rt2 = norm(madd(rt, hz, r.range(-0.5, 0.5)));
        k.card(name, madd(grp.c, UP, F ? -0.05 : 0.1), rt2, norm(madd(UP, hz, F ? 0.35 : 0.8)), sc * (F ? 0.9 : 0.75), (x, y) => -0.5 * (x * x) / sc - 0.3 * y * y / sc, sf(t, 0.4), 0.7, false, true);
        if (F && gi % 3 === 0) {
          const a3 = norm(madd(UP, hz, 1.8));
          k.card('bloom0', madd(madd(grp.c, outw, 0.45), UP, 0.2), rt, cross(a3, rt), 2.1, () => 0, sf(t, 0.2, [1.1, 1.1, 1.1]), 0.7, true);
        }
      });
    }
  };
  if (lod === 0 || !sk.area) { foliage(1); if (lod === 0) sk.area = k.area; }
  else {
    // Trial pass to size this LOD's cards so leaf area matches LOD0.
    foliage(1);
    const gain = Math.max(0.5, Math.min(1.6, Math.sqrt(sk.area / k.area)));
    const L = k.leaf; for (const a of [L.pos, L.nrm, L.uvs, L.tint, L.wind, L.idx]) a.length = 0; k.area = 0;
    foliage(gain);
  }
  return k.finish(F ? 0.9 : 0.8, 0.35);
}
