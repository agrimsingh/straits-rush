// Growth habits of each species.
import { clamp01, len, madd, mix, norm, type V3 } from '../../core/build';
import { TAU, dirAE, limbPath, tangent, type Branch, type Grower } from './skeleton';

/** Trunk from below ground to `h`, with extra rings in the flare. */
function trunk(g: Grower, h: number, r: number, rTop: number, lean: V3, wobble = 0.05, seg = 1.2): Branch {
  const ys = [-0.35, 0.05, 0.3, 0.65, 1.1, 1.7];
  for (let y = 1.7 + seg; y < h - seg * 0.4; y += seg) ys.push(y);
  ys.push(h);
  const ph = g.r.range(0, TAU);
  const pts = ys.filter((y) => y <= h).map((y): V3 => {
    const t = Math.max(0, y) / h, w = wobble * Math.min(1, t * 4);
    return [lean[0] * t * t + Math.sin(y * 0.8 + ph) * w, y, lean[2] * t * t + Math.cos(y * 0.6 + ph) * w];
  });
  const b = g.add(pts, r, rTop, null, 0, { major: true });
  b.r = pts.map((p) => r + (rTop - r) * clamp01((p[1] - 1.2) / (h - 1.2)));
  b.r[b.r.length - 1] = Math.min(rTop, 0.12);
  return b;
}
const atY = (b: Branch, y: number) => { let k = 0; while (k < b.pts.length - 1 && b.pts[k][1] < y) k++; return Math.max(1, k); };

/** Radial noise making crown outlines lopsided. */
function lump(g: Grower, amp: number, lean = 0.06) {
  const r = g.r, p = [r.range(0, TAU), r.range(0, TAU), r.range(0, TAU)];
  return (a: number) => 1 + lean * Math.cos(a - p[0]) + amp * Math.sin(2 * a + p[1]) * 0.7 + amp * Math.sin(3 * a + p[2]) * 0.6 + amp * 0.4 * Math.sin(5 * a + p[0] * 2);
}

interface Site { p: V3; rx: number; ry: number; outer: number }

/** Connect clump sites to the scaffold, chaining outward so neighbouring clumps share branches. */
function connect(g: Grower, scaffold: Branch[], sites: Site[], o: { kink: number; rise: number; r: number; droop?: number; sink?: number; drape?: [number, number, number] }) {
  const anchor = g.trunk.pts[4];
  const host = [...scaffold];
  const far = (s: Site) => Math.hypot(s.p[0] - anchor[0], s.p[1], s.p[2] - anchor[2]);
  const order = [...sites].sort((a, b) => far(a) - far(b));
  const made: [Branch, V3][] = [];
  for (const s of order) {
    const tip: V3 = [s.p[0], s.p[1] - s.ry * (o.sink ?? 0.4), s.p[2]];
    const [b, i] = g.nearest(host, tip, 0.3, 1, 0.4);
    const a = b.pts[i], d = norm(madd(tip, a, -1)), L = len(madd(tip, a, -1));
    let nb = b, ni = i;
    if (L >= 0.5) {
      const d0 = norm(mix(tangent(b, i), d, 0.55));
      const d1 = norm([d[0], d[1] * 0.7 + o.rise - (o.droop ?? 0) * s.outer, d[2]]);
      const r0 = Math.min(Math.max(b.r[i], o.r * 1.6), Math.max(0.05, o.r * (0.6 + L * 0.3)));
      nb = g.add(limbPath(g.r, a, tip, d0, d1, Math.min(6, 2 + Math.ceil(L / 1.4)), o.kink), r0, 0.03, b, i, { taper: 1 });
      ni = nb.pts.length - 1;
      // Long bare connectors read as wires; leave those clumps carried by their neighbours.
      if (L > 2.8) nb.hidden = true;
      else if (L > 1.2 && nb.level < 5) { host.push(nb); made.push([nb, tip]); }
    }
    g.clump(nb, ni, s.p, s.rx, s.ry, s.outer);
    if (o.drape && s.outer > 0.55 && Math.hypot(s.p[0], s.p[2]) > 3.5 && g.r.chance(o.drape[0])) {
      const out: V3 = norm([s.p[0], 0.01, s.p[2]]);
      g.clump(nb, ni, madd([s.p[0], s.p[1] - s.ry * 0.2, s.p[2]], out, s.rx * 0.55), 1.0, 1.2, 1, { strand: g.r.range(o.drape[1], o.drape[2]) });
    }
  }
  // Thicken connectors that carry dependants.
  for (const [b] of made.reverse()) {
    const kids = g.branches.filter((c) => c.parent === b && !c.hidden).length;
    if (!kids) continue;
    for (let i = 0; i < b.r.length - 1; i++) b.r[i] *= 1 + 0.25 * Math.min(3, kids) * (1 - i / b.r.length);
    if (b.parent && b.parent.level > 2) b.parent.r[0] = Math.max(b.parent.r[0], b.r[0]);
  }
}

/** Scatter sites from a sampler with spacing and a few deliberate gaps. */
function scatter(g: Grower, n: number, gap: number, sample: () => Site, holes: [V3, number][] = []): Site[] {
  const out: Site[] = [];
  for (let t = 0; t < n * 40 && out.length < n; t++) {
    const s = sample();
    if (holes.some(([c, r]) => len(madd(c, s.p, -1)) < r)) continue;
    const sp = gap * (t > n * 20 ? 0.8 : 1);
    if (out.some((o) => Math.hypot(o.p[0] - s.p[0], (o.p[1] - s.p[1]) * 1.8, o.p[2] - s.p[2]) < sp)) continue;
    out.push(s);
  }
  return out;
}

/** Main limb springing from inside the trunk a little below the fork for a smooth union. */
function scaffold(g: Grower, t: Branch, y: number, end: V3, lift: number, arrive: number, r0: number, r1: number, n: number, kink: number, major = true, k0 = 0.35, taper = 1.1): Branch {
  const i = atY(t, y), a = t.pts[i];
  const az = Math.atan2(end[2] - a[2], end[0] - a[0]);
  const inset = Math.min(0.45, t.r[i]);
  const s0 = madd([a[0], a[1] - inset * 1.6, a[2]], dirAE(az, 0), t.r[i] * 0.15);
  const b = g.add(limbPath(g.r, s0, end, dirAE(az, lift), dirAE(az + g.r.gauss() * 0.2, arrive), n, kink, k0, 0.45), r0, r1, t, i, { major, taper, level: 1 });
  b.r[0] = Math.min(r0, t.r[i] * 0.8);
  b.r[1] = r0 * 1.05;
  return b;
}

export function rainTree(g: Grower, v: number) {
  const r = g.r;
  const H = [14.9, 14.7, 15.1][v], R = 12.2, rim = [8.3, 8.2, 9.0][v];
  const fork = [2.6, 2.3, 3.0][v];
  const outline = lump(g, 0.04, 0.04);
  const bumps = lump(g, 0.45, 0.3);
  const la = r.range(0, TAU);
  const t = trunk(g, fork + 0.6, 0.7, 0.76, [Math.cos(la) * 0.3, 0, Math.sin(la) * 0.3], 0.04, 0.6);
  // Broad umbrella: rho 0 at apex, 1 at rim.
  const top = (rho: number, a: number) => rim + (H - rim) * Math.pow(Math.max(0, 1 - Math.pow(rho, 2.4)), 0.85) + (bumps(a * 1.3 + rho * 3) - 1) * 0.8 * Math.sin(Math.min(1, rho + 0.15) * 2.7);
  const at = (rho: number, a: number, dy = 0): V3 => { const q = rho * R * outline(a); return [Math.cos(a) * q, top(rho, a) + dy, Math.sin(a) * q]; };

  const limbs: Branch[] = [];
  const nL = v === 2 ? 5 : 4;
  const sub = (from: Branch, i: number, e2: V3, lift: number, arr: number, n: number, major: boolean, k = 0.78) => {
    const p = from.pts[i], az2 = Math.atan2(e2[2] - p[2], e2[0] - p[0]);
    const d0 = norm(mix(tangent(from, i), dirAE(az2, lift), 0.65));
    const sb = g.add(limbPath(r, p, e2, d0, dirAE(az2, arr), n, 0.03, 0.3), from.r[i] * k, 0.07, from, i, { major, level: from.level + 1, taper: 1.25 });
    sb.moss = r.range(0.2, 0.6); limbs.push(sb);
    return sb;
  };
  for (let k = 0; k < nL; k++) {
    const a = la + (k / nL) * TAU + r.gauss() * 0.18;
    const end = at(r.range(0.82, 0.9), a, -1.9);
    // Limbs leave the fork steeply, then arch out toward the horizontal.
    const main = scaffold(g, t, fork - r.range(0, 0.9), end, r.range(0.9, 1.1), r.range(0, 0.12), (nL === 4 ? 0.56 : 0.5) * r.range(0.9, 1.1), 0.12, 15, 0.022, true, r.range(0.45, 0.65), 1.35);
    main.moss = r.range(0.3, 0.7); limbs.push(main);
    const fan = 2.6 / nL;
    for (let j = 0; j < 5; j++) {
      const i = 3 + j * 2 + r.int(2), p = main.pts[i], sg = (j + k) % 2 ? 1 : -1;
      if (j === 0) { const sb = sub(main, i, at(r.range(0.2, 0.36), a + sg * (k === 0 ? 1.2 : 0.5), -1.6), 1.3, 0.9, 8, true, 0.72); sub(sb, 4, at(0.45, a + sg * 0.1, -1.5), 0.9, 0.6, 5, false, 0.7); continue; }
      const inner = j < 3;
      const e2 = at(inner ? r.range(0.52, 0.7) : r.range(0.8, 0.93), a + sg * r.range(0.5, 0.85) * fan, -1.5);
      e2[1] = Math.max(e2[1], p[1] + 0.5);
      const sb = sub(main, i, e2, inner ? 1.0 : 0.55, inner ? 0.55 : 0.12, inner ? 8 : 6, j < 4, 0.75);
      if (j === 2) sub(sb, 4, at(0.72, a + sg * 0.1 * fan, -1.4), 0.9, 0.6, 5, false, 0.65);
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + r.gauss() * 0.3, L = r.range(1.6, 2.4), d = dirAE(a, 0), d2 = dirAE(a + r.gauss() * 0.2, 0);
    g.add([madd([0, 0.7, 0], d, 0.3), madd([0, 0.24, 0], d, 0.8), madd([0, 0.05, 0], d2, L * 0.65), madd([0, -0.14, 0], d2, L)], 0.3, 0.06, t, 1, { root: true, level: 3 });
  }
  const holes: [V3, number][] = Array.from({ length: 4 }, () => [at(r.range(0.35, 0.85), r.range(0, TAU)), r.range(1.5, 2.1)]);
  const sites = scatter(g, 130, 2.0, () => {
    const a = r.range(0, TAU), low = r.chance(0.32), rho = low ? r.range(0.7, 0.98) : Math.sqrt(r.next());
    const p = at(rho, a, low ? -r.range(1.3, 3.0) : r.gauss() * 0.2 - 0.3);
    p[1] = Math.max(p[1], 5.9);
    return { p, rx: r.range(1.5, 2.0), ry: r.range(0.8, 1.1), outer: rho };
  }, holes);
  connect(g, limbs, sites, { kink: 0.04, rise: 0.15, r: 0.08, sink: 0.1 });
  // Less foliage over the sheltered middle trims overdraw.
  for (const c of g.clumps) c.weight = 0.7 + 0.5 * c.outer;
}

interface Dome {
  H: number; R: number; fork: number; base: number; trunkR: number; limbs: number; lift: number;
  /** 0 = broadest at 40% height; positive raises the shoulders. */
  shape: number; sites: number; gap: number; rx: number; ry: number; fill: number; droop: number; kink?: number; lumpAmp?: number; sub?: number; alt?: number; drape?: [number, number, number]; holes?: number; epi?: boolean;
}

/** Generic decurrent broadleaf crown (angsana, yellow flame, mahogany). */
function dome(g: Grower, o: Dome) {
  const r = g.r, out = lump(g, o.lumpAmp ?? 0.1, 0.07), la = r.range(0, TAU), bumps = lump(g, 1, 0.5);
  const t = trunk(g, o.fork + 0.5, o.trunkR, o.trunkR * 0.88, [Math.cos(la) * 0.35, 0, Math.sin(la) * 0.35], 0.05, 1);
  const D = o.H - o.base;
  // Profile radius fraction at height fraction h.
  const prof = (h: number) => {
    const m = 0.38 + o.shape;
    return h < m ? Math.sqrt(Math.max(0.25, 1 - ((m - h) / (m * 1.5)) ** 2)) : Math.pow(Math.max(0, 1 - ((h - m) / (1 - m)) ** 2.4), 0.5);
  };
  const at = (rho: number, a: number, h: number): V3 => {
    const q = rho * o.R * prof(h) * out(a);
    return [Math.cos(a) * q, o.base + h * D + (bumps(a + h * 2) - 1) * 0.5, Math.sin(a) * q];
  };
  const limbs: Branch[] = [];
  for (let k = 0; k < o.limbs; k++) {
    const a = la + (k / o.limbs) * TAU + r.gauss() * 0.25;
    const end = k === 0 ? at(0.5, a, 0.78) : at(0.75, a, r.range(0.4, 0.65));
    const main = scaffold(g, t, o.fork - (k % 2) * 0.4, end, k === 0 ? 1.35 : o.lift, 0.6, o.trunkR * (1.35 / Math.sqrt(o.limbs)), 0.07, 10, o.kink ?? 0.025);
    if (o.epi) main.moss = r.range(0.3, 0.7);
    limbs.push(main);
    for (let j = 0; j < (o.sub ?? 3); j++) {
      const i = 3 + j * 2, p = main.pts[i], a2 = a + (j % 2 ? 1 : -1) * r.range(0.4, 0.9);
      const e2 = at(0.85, a2, [0.2, 0.5, 0.8, 0.35][j]);
      const az2 = Math.atan2(e2[2] - p[2], e2[0] - p[0]);
      limbs.push(g.add(limbPath(r, p, e2, norm(mix(tangent(main, i), dirAE(az2, 0.6), 0.6)), dirAE(az2, 0.5 - o.droop), 7, 0.035), main.r[i] * 0.7, 0.04, main, i, { major: j < 2 }));
    }
  }
  const holes: [V3, number][] = Array.from({ length: o.holes ?? 3 }, () => [at(1, r.range(0, TAU), r.range(0.2, 0.8)), o.R * 0.25]);
  const sites = scatter(g, o.sites, o.gap, () => {
    const h = r.range(0, 1), rho = 1 - o.fill * r.next() ** 1.5;
    return { p: at(rho, r.range(0, TAU), h), rx: o.rx * r.range(0.8, 1.2), ry: o.ry * r.range(0.8, 1.25), outer: clamp01((rho - 0.5) * 2) };
  }, holes);
  connect(g, limbs, sites, { kink: o.kink ?? 0.04, rise: 0.4, r: 0.065, droop: o.droop, drape: o.drape });
  for (const c of g.clumps) c.alt = !!o.alt && !c.strand && c.outer > 0.5 && r.chance(o.alt);
}

export const angsana = (g: Grower, v: number) => dome(g, {
  H: 15.6 + v * 0.3, R: 6.5, fork: [3.4, 4.0, 3.0][v], base: 6.6, trunkR: 0.37, limbs: [3, 4, 3][v], lift: 1.0,
  shape: 0.05, sites: 85, gap: 1.6, rx: 1.55, ry: 1.2, fill: 0.35, droop: 0.9, epi: v !== 1, drape: [0.8, 0.6, 1.5], sub: 4, lumpAmp: 0.08,
});
export const yellowFlame = (g: Grower, v: number) => dome(g, {
  H: 12.8 + v * 0.4, R: 5.4, fork: [3.3, 4][v], base: 5.2, trunkR: 0.28, limbs: 3 + v, lift: 0.95,
  shape: 0.1, sites: 70, gap: 1.5, rx: 1.35, ry: 0.75, fill: 0.35, droop: 0.1, alt: v ? 0.35 : 0.8,
});
export const mahogany = (g: Grower, v: number) => dome(g, {
  H: 16.8, R: 5.3 + v * 0.3, fork: [5.2, 6][v], base: 7, trunkR: 0.36, limbs: 3, lift: 1.1,
  shape: 0.05, sites: 90, gap: 1.45, rx: 1.5, ry: 1.1, fill: 0.3, droop: 0.25, lumpAmp: 0.07, holes: 2,
});

/** Layered pagoda crowns: whorls of near-horizontal limbs off a persistent leader. */
function tiers(g: Grower, o: { H: number; R: number; base: number; trunkR: number; n: number; per: number; irreg: number; rise: number; rx: number; ry: number; drop: number; taperTop: number }) {
  const r = g.r, la = r.range(0, TAU), out = lump(g, 0.12 + o.irreg * 0.2, 0.1);
  const lean: V3 = [Math.cos(la) * o.irreg * 1.2, 0, Math.sin(la) * o.irreg * 1.2];
  const t = trunk(g, o.H - 1, o.trunkR, 0.05, lean, 0.04 + o.irreg * 0.2, 1.1);
  for (let k = 0; k < o.n; k++) {
    const h = k / (o.n - 1) * 0.92 + 0.02;
    const y = o.base + (o.H - 1.5 - o.base) * h;
    const ext = o.R * (h < 0.2 ? 0.85 + 0.75 * h : 1 - Math.pow((h - 0.2) / 0.8, o.taperTop) * 0.6);
    const n = Math.max(2, Math.round(o.per * r.range(0.75, 1.2) * (1 - h * 0.2)));
    const a0 = r.range(0, TAU);
    for (let j = 0; j < n; j++) {
      if (j > 1 && r.chance(o.irreg * 0.3)) continue;
      const a = a0 + (j / n) * TAU + r.gauss() * (0.2 + o.irreg);
      const i = atY(t, y + r.gauss() * o.irreg * 1.2), p = t.pts[i];
      const L = ext * out(a) * r.range(1 - 0.12 - o.irreg * 0.3, 1.12);
      const rise = o.rise * (0.6 + h) + r.gauss() * o.irreg * 0.3;
      const end = madd(madd(p, dirAE(a, 0), L), [0, 1, 0], L * rise);
      const b = g.add(limbPath(r, p, end, dirAE(a, 0.45 + o.rise), dirAE(a + r.gauss() * 0.2, 0.1 + o.rise - o.drop * 0.5), 8, 0.03 + o.irreg * 0.06), Math.min(t.r[i] * 0.7, t.r[i] * 0.35 + L * 0.022), 0.025, t, i, { major: j < 3 && k % 2 === 0 });
      const sc = (s: number): [number, number] => [o.rx * s * r.range(0.85, 1.15), o.ry * s * r.range(0.85, 1.2)];
      g.clump(b, 8, [end[0], end[1] + o.ry * 0.3, end[2]], ...sc(1), 1);
      // Side branchlets make a flat plate.
      const m = L > 3.2 ? 3 : L > 1.8 ? 2 : 1;
      for (let q = 0; q < m; q++) {
        const bi = 6 - 2 * q + (q === 2 ? 1 : 0);
        const sg = (q + j) % 2 ? 1 : -1, a2 = a + sg * r.range(0.6, 1.0), l2 = L * r.range(0.3, 0.45);
        const s0 = b.pts[bi], e2 = madd(madd(s0, dirAE(a2, 0), l2), [0, 1, 0], l2 * (rise + 0.15) + r.gauss() * o.irreg * 0.6);
        const sb = g.add(limbPath(r, s0, e2, dirAE(a2, 0.3), dirAE(a2, 0.3 - o.drop * 0.4), 4, 0.05), Math.max(0.03, b.r[bi] * 0.7), 0.018, b, bi);
        g.clump(sb, 4, [e2[0], e2[1] + o.ry * 0.3, e2[2]], ...sc(0.85), 0.8);
      }
    }
  }
  const top = t.pts[t.pts.length - 1];
  for (let q = 0; q < 4; q++) g.clump(t, t.pts.length - 1 - q, madd(top, dirAE(q * 2.1, 0), 0.5 + q * 0.2), o.rx * 0.9, Math.max(o.ry, o.rx * 0.6), 0.7);
}
export const tembusu = (g: Grower, v: number) => tiers(g, { H: 14.8, R: 5.0, base: 5.0 + v * 0.6, trunkR: 0.31, n: 8, per: 5, irreg: 0.5, rise: 0.28, rx: 1.5, ry: 0.75, drop: 0, taperTop: 2 });
export const seaAlmond = (g: Grower, v: number) => tiers(g, { H: 12.3, R: 4.8, base: 4.4 + v * 0.6, trunkR: 0.26, n: 6 + v, per: 6, irreg: 0.18, rise: 0.08, rx: 1.6, ry: 0.5, drop: 0.3, taperTop: 3 });
