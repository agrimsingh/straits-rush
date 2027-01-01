// Frangipani: a candelabra of stout limbs, each tip carrying a rosette of modelled leaves and, on some, a flower cluster.
import { Rng, cross, len, madd, mix, mul, norm, rotate, sub, type V3 } from '../../../../core/build';
import type { PlantLod } from '../../../../core/model';
import { GOLD, Kit, UP, along, horiz, lerp, perp, vary, type Man } from './kit';

interface Limb { P: V3[]; r0: number; r1: number; depth: number; ph: number }
interface Tip { p: V3; d: V3; ph: number; s: number; seed: number; tint: V3; bloom: boolean; h: number }

const CFG = [
  { trunk: 1.0, top: 4.9, low: 2.5, C: 2.95, bloom: 0.54, limbs: 4, tone: [1, 1, 1] as V3 },
  { trunk: 1.2, top: 4.85, low: 2.6, C: 2.95, bloom: 0.58, limbs: 3, tone: [1.08, 1.04, 0.94] as V3 },
  { trunk: 0.9, top: 5.0, low: 2.45, C: 2.9, bloom: 0.51, limbs: 4, tone: [0.92, 0.95, 1.04] as V3 },
];
export const FRANGI = { gain: [1, 0.58, 0.56, 0.6], cover: [1, 1.15, 0.98, 0.9], tint: [1.06, 1.02, 1.38] as V3 };

export function growFrangipani(v: number) {
  const r = new Rng(`hero-frangi${v}`), c = CFG[v], limbs: Limb[] = [], tips: Tip[] = [], plant: V3 = [FRANGI.tint[0] * c.tone[0], FRANGI.tint[1] * c.tone[1], FRANGI.tint[2] * c.tone[2]];
  const lean = horiz(r.range(0, 6.28)), top = madd([0, c.trunk, 0], lean, 0.1);
  limbs.push({ P: [[0, -0.3, 0], [0, 0, 0], [0, 0.12, 0], [0, 0.3, 0], mix([0, 0, 0], top, 0.65), top], r0: 0.2, r1: 0.18, depth: 0, ph: 0 });
  const ph = [r.range(0, 6), r.range(0, 6), r.range(0, 6)], N = 260, all: Tip[] = [];
  for (let i = 0; i < N; i++) {
    // Shoots cover a deep dome that tucks under at the rim.
    const y = 1 - (i + r.next()) / N, az = ph[0] + i * GOLD + r.gauss() * 0.12, el = lerp(-0.15, 1.5, y);
    const wob = 1 + 0.17 * (Math.sin(az * 3 + ph[0]) * 0.6 + Math.sin(az * 5 + ph[1]) * 0.4 + Math.sin(az * 8 + y * 7) * 0.5);
    const rr = Math.cos(el) * c.C * wob * (i % 5 === 0 ? r.range(0.74, 0.82) : r.range(0.88, 1.04)), rim = c.low + 0.4;
    const p: V3 = [top[0] + Math.cos(az) * rr, rim + (c.top - rim) * Math.sin(el) * (i % 5 === 0 ? 0.88 : 1) + r.gauss() * 0.1 + 0.22 * Math.sin(az * 4 + y * 5 + ph[1]), top[2] + Math.sin(az) * rr];
    const d = norm([Math.cos(az) * (1 - y * 0.8) + r.gauss() * 0.15, lerp(0.9, 1.3, y), Math.sin(az) * (1 - y * 0.8) + r.gauss() * 0.15]);
    // Flowers favour some limbs over others.
    const bloom = r.chance(c.bloom * (1 + 0.6 * Math.sin(az * 3 + ph[1])));
    all.push({ p, d, ph: 0, s: r.range(0.9, 1.1), seed: r.int(1e6), tint: vary(r, mul(plant, lerp(0.82, 1.1, y)), 0.1), bloom, h: y });
  }
  const mid = (g: Tip[]) => g.reduce<V3>((a, t) => madd(a, t.p, 1 / g.length), [0, 0, 0]);
  /** Split a group of shoots into k neighbouring bundles. */
  const split = (g: Tip[], k: number): Tip[][] => {
    let C = [g[r.int(g.length)].p];
    while (C.length < k) C.push(g.reduce((a, t) => { const d = Math.min(...C.map((q) => len(sub(q, t.p)))); return d > a[0] ? [d, t.p] as [number, V3] : a; }, [-1, g[0].p] as [number, V3])[1]);
    let out: Tip[][] = [];
    for (let it = 0; it < 6; it++) {
      out = C.map(() => []);
      for (const t of g) { let b = 0; C.forEach((q, i) => { if (len(sub(q, t.p)) < len(sub(C[b], t.p))) b = i; }); out[b].push(t); }
      C = out.map((o, i) => (o.length ? mid(o) : C[i]));
    }
    return out.filter((o) => o.length);
  };
  const route = (o: V3, g: Tip[], depth: number, w: number) => {
    const tip = g.length === 1 ? g[0] : undefined, m = mid(g), D = len(sub(m, o));
    const low = Math.min(...g.map((t) => t.p[1]));
    let q = m;
    if (!tip) {
      // Every fork sits below the shoots it carries.
      const f = depth === 1 ? r.range(0.45, 0.55) : g.length < 9 ? r.range(0.65, 0.8) : r.range(0.5, 0.65), ceil = Math.max(o[1] + 0.1, low - (g.length < 9 ? 0.12 : 0.25) - 0.08 * Math.sqrt(g.length));
      q = [lerp(o[0], m[0], f), lerp(o[1], Math.min(ceil, m[1]), depth === 1 ? 0.9 : 0.8), lerp(o[2], m[2], f)];
      if (D < 0.3) q = mix(o, m, 0.5);
    }
    const L = len(sub(q, o)), rad = Math.min(0.17, 0.021 * g.length ** 0.5 + 0.008), out = norm(sub(q, o));
    const end = norm(madd(out, tip?.d ?? UP, 0.6));
    const c1 = madd(o, norm([out[0] * 1.2, Math.max(0.3, out[1]) + (depth === 1 ? 0.6 : 0.15), out[2] * 1.2]), L * 0.35), c2 = madd(q, end, -L * 0.3);
    const n = L > 1 ? 4 : 2, P = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = mix(o, c1, t), b = mix(c1, c2, t), e = mix(c2, q, t); return mix(mix(a, b, t), mix(b, e, t), t); });
    limbs.push({ P, r0: rad, r1: tip ? 0.024 : rad * 0.9, depth: tip ? 3 : Math.min(2, depth), ph: w });
    if (tip) { tip.ph = w; tips.push(tip); return; }
    for (const k of split(g, Math.min(g.length, g.length < 9 ? 3 : r.chance(0.6) ? 3 : 2))) route(madd(q, out, -rad * 0.8), k, depth + 1, w);
  };
  for (const g of split(all, c.limbs)) route(madd(top, UP, -r.range(0.05, 0.2)), g, 1, r.next());
  return { limbs, tips, C: [0, c.low - 0.2, 0] as V3 };
}

export function frangiLod(G: ReturnType<typeof growFrangipani>, lod: number, leaves: Man, bark: Man, area0: number): { lod: PlantLod; area: number } {
  const k = new Kit(lod, leaves, bark);
  k.H = 5.5; k.C = G.C; k.up = 0.5; k.gain = FRANGI.gain[lod];
  const bt: V3 = [1.05, 1.02, 0.97];
  for (const l of G.limbs) {
    if ((lod === 1 && (l.depth === 3 || l.r0 < 0.06)) || (lod === 2 && l.r0 < 0.08) || (lod === 3 && l.r0 < 0.11)) continue;
    const sides = [[10, 7, l.r0 > 0.08 ? 5 : 4, 4], [6, 4, 3, 3], [5, 3, 3, 3], [4, 3, 3, 3]][lod][l.depth];
    const end = l.P[l.P.length - 1];
    let P = !l.depth || (!lod && l.depth < 3) ? l.P : lod > 1 || (lod && l.depth > 1) || (l.depth === 3 && len(sub(end, l.P[0])) < 0.6) ? [l.P[0], end] : [l.P[0], along(l.P, 0.5), end];
    let R = P.map((p, i) => (l.depth ? lerp(l.r0, l.r1, i / (P.length - 1)) * (i ? 1 : 1.1) * (lod > 1 ? 1.25 : 1) : l.r0 * (1 + 0.4 * Math.exp(-Math.max(0, p[1]) * 3))));
    if (!lod && l.depth < 3 && l.r0 > 0.06) {
      // A slight knob where the limb forks.
      const t = norm(sub(end, P[P.length - 2]));
      P = [...P.slice(0, -1), madd(end, t, -l.r1 * 2.2), madd(end, t, -l.r1 * 0.4)];
      R = [...R.slice(0, -1), l.r1, l.r1 * 1.12];
    }
    k.tube('grey', P, R, { sides, off: l.ph, stretch: l.depth ? 2.5 : 1, cap: !l.depth || (!lod && l.depth < 3 && l.r0 > 0.06),
      tint: (f) => (!l.depth ? mix([0.6, 0.66, 0.52], bt, Math.min(1, Math.max(0, P[Math.round(f * (P.length - 1))][1]) / 0.6)) : l.depth === 3 ? mix(bt, [1.0, 1.12, 0.9], f) : mul(bt, lerp(0.85, 1, Math.min(1, f * 3)))),
      ao: (f) => (l.depth ? lerp(0.55, 0.9, f * 0.5 + l.depth * 0.15) : lerp(0.4, 0.95, Math.min(1, Math.max(0, P[Math.round(f * (P.length - 1))][1]) / 0.5))), wind: (f) => ({ phase: l.ph, osc: l.depth ? (l.depth - 1 + f) * 0.22 : 0 }) });
  }
  const sf = (t: Tip, c: V3, fl = 0.5) => (p: V3, e: number) => k.surf(p, c, lerp(0.42, 0.85, 0.3 * t.h + 0.7 * e), { phase: t.ph, osc: 0.66 + e * 0.2, flutter: e * fl });

  const emit = (g: number) => {
    if (lod === 0) for (const t of G.tips) {
      const r = new Rng(t.seed), out = k.radial(t.p), ax = norm(madd(madd(t.d, out, 0.7), r.dir(), 0.15)), a0 = r.range(0, 6.28);
      // A domed heart fills each rosette; sprays of seven leaves, each about 20-26 cm, give it volume
      // (NParks gives 15-25 cm for Plumeria obtusa).
      const rt = perp(ax, a0);
      k.card('ros0', madd(t.p, ax, 0.0), rt, cross(ax, rt), 0.95 * t.s, 0.4, sf(t, mul(t.tint, 0.72), 0.3), 0.6, 5);
      const n = 6;
      for (let j = 0; j < n; j++) {
        const single = j >= 4, f = single ? 0.8 + (j - 4) * 0.2 : j / 4, rd = perp(ax, a0 + j * (single ? 2.6 : 1.5708) + r.gauss() * 0.2);
        const L = (single ? r.range(0.24, 0.28) : r.range(0.28, 0.31)) * t.s, W = single ? L * 0.3 : L * 2;
        const e0 = lerp(0.2, 0.85, f) + (j % 2) * 0.2 + r.gauss() * 0.1, drop = lerp(0.8, 0.4, f) * r.range(0.7, 1.3), o = madd(t.p, ax, lerp(-0.1, 0.06, f));
        const dirAt = (e: number) => madd(mul(rd, Math.cos(e)), ax, Math.sin(e));
        const P = [o, madd(o, dirAt(e0), L / 2)]; P.push(madd(P[1], dirAt(e0 - drop), L / 2));
        const sd = rotate(cross(ax, rd), rd, r.gauss() * 0.25);
        let c = vary(r, mul(t.tint, lerp(0.8, 1.15, f)), 0.12);
        if (j === 5 && r.chance(0.5)) c = [c[0] * 1.5, c[1] * 1.45, c[2] * 0.8];
        else if (r.chance(0.02)) c = [c[0] * 1.3, c[1] * 1.1, c[2] * 0.8];
        const s = sf(t, c, 0.8);
        // Normals follow the arc so the bend in the blade shades smoothly.
        k.grid(single ? `leaf${r.int(4)}` : `fan${r.int(3)}`, 1, 2, (i, q) => { const p = madd(P[q], sd, (i - 0.5) * W); return [p, i, q / 2, k.shade(p, cross(sd, dirAt(e0 + 0.15 - (drop + 0.3) * q / 2)), 0.45), s(p, q / 2)]; });
      }
      if (t.bloom) {
        // A branched cyme held on a stalk above the rosette, its flowers facing up and out.
        const fa = norm(madd(madd(ax, out, 0.4), UP, 0.5)), H = r.range(0.33, 0.39) * t.s, head = madd(t.p, fa, H * 0.74), cx = perp(fa, a0);
        for (const x of [cx, cross(fa, cx)]) k.card('cyme', t.p, x, fa, H / 0.26, 0, sf(t, [1, 1, 1], 0.1), 0.6);
        const m = 8 - r.int(3), s = sf(t, [1, 1, 1], 0.2);
        for (let j = 0; j < m; j++) {
          const f = (j + 0.5) / m, rd = perp(fa, j * GOLD + a0), d = norm(madd(madd(madd(fa, rd, 0.5 + f * 1.1), out, 0.45), r.dir(), 0.25));
          const p = madd(madd(head, rd, 0.02 + f * 0.09), fa, 0.04 - f * 0.08 + r.gauss() * 0.01), x = perp(d, r.range(0, 6));
          const fc = mul([1, 0.99, 0.96], r.range(0.85, 1.05));
          k.card(`fl${r.int(4)}`, p, x, cross(d, x), r.range(1.0, 1.15), 0, (q) => ({ ...s(q, 1), tint: fc, ao: 0.95 }), 0.5);
        }
      }
    }
    else if (lod === 1) G.tips.forEach((t, i) => {
      const r = new Rng(t.seed), out = k.radial(t.p), ax = norm(madd(madd(t.d, out, 0.5), r.dir(), 0.2)), rt = perp(ax, r.range(0, 6)), sc = t.s * g;
      k.card(t.bloom ? 'ros1' : 'ros0', madd(t.p, ax, 0.08), rt, cross(ax, rt), sc * 1.15, 0.35, sf(t, t.tint), 0.6, 5);
      const hz = norm([out[0], 0, out[2] + 1e-3]), x = norm(madd(cross(UP, hz), hz, i % 2 ? 0.5 : -0.5));
      k.card(t.bloom ? 'side1' : 'side0', t.p, x, norm(cross(cross(x, UP), x)), sc * 1.1, 0, sf(t, t.tint));
    });
    else {
      const groups: Tip[][] = [], R = lod === 2 ? 0.6 : 0.95;
      for (const t of G.tips) { const q = groups.find((m) => len(sub(m[0].p, t.p)) < R); if (q) q.push(t); else groups.push([t]); }
      for (const [i, m] of groups.entries()) {
        const t = m[0], c = m.reduce<V3>((a, q) => madd(a, q.p, 1 / m.length), [0, 0, 0]), out = k.radial(c), hz = norm([out[0], 0, out[2] + 1e-3]);
        const x = norm(cross(UP, hz)), name = `clump${i % 2}`, a1 = norm(madd(UP, hz, 0.4)), x2 = rotate(x, UP, i % 2 ? 0.5 : -0.5);
        k.card(name, madd(c, UP, 0.1), x, cross(a1, x), g, 0.3, sf(t, t.tint), 0.65, lod === 2 ? 6 : 0);
        k.card(name, madd(c, UP, 0.05), x2, norm(madd(UP, cross(x2, UP), 0.4)), g * 0.95, 0, sf(t, t.tint), 0.65);
      }
    }
  };
  emit(1);
  if (lod && area0) { const g = Math.max(0.4, Math.min(2.4, Math.sqrt((area0 * FRANGI.cover[lod]) / k.area))); k.clearLeaf(); emit(g); }
  return { lod: k.finish(), area: k.area };
}
