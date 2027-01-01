import { uvOf, type CellId } from './cells';
import { Geo } from './geo';
import { add, clamp, cross, dirAE, hash2, len, lerp3, lin, madd, mix, mul, norm, perp, Rand, rot, sstep, sub, TAU, type V3 } from './util';
import { ball, bed, blooms, bush, creeper, crownLobe, cups, fib, fountain, leafOut, lobe, orchid, spikes, tint, type BedO } from './volume';

export enum K { Card, Bark, Smooth, Palm, Cactus, Flesh, Rock, Plain, Fibre, Bottle }
const UP: V3 = [0, 1, 0];

export interface Species {
  id: string; lods: Geo[];
  /** Switch distances for LOD0 and LOD1, and the cull distance. */
  d: [number, number, number];
  h: number; r: number;
  /** Casts into the sun shadow map. */
  cast?: boolean;
}

const sway = (g: Geo, k: number) => { g.ext[1] = clamp(k) * 255; };
const solid = (g: Geo, k: K, hex: number, s = 1) => g.set(lin(hex, s), k);
const leaf = (g: Geo, r: Rand, c: V3 = [1, 1, 1], v = 0.12) => { const k = 1 + r.g() * v, h = r.g() * 0.08; g.set([c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)], K.Card); };

/** Card facing roughly along `face`, growing along `dir`. */
function tuft(g: Geo, r: Rand, id: CellId, o: V3, dir: V3, face: V3, s: number, shade: (p: V3) => V3, ao0: number, ao1: number, fold = 0, aspect = 1, anchor = 0.1) {
  let right = cross(dir, face); right = len(right) < 0.05 ? perp(dir) : norm(right);
  right = rot(right, dir, r.g() * 0.5);
  g.card(id, o, dir, right, s * aspect, s, shade, ao0, ao1, fold, anchor);
}
function crossed(g: Geo, id: CellId, o: V3, w: number, h: number, n: number, a0: number, shade: (p: V3) => V3, ao0 = 0.5, ao1 = 1, lean = 0) {
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI, rt: V3 = [Math.cos(a), 0, Math.sin(a)];
    g.card(id, o, norm([-rt[2] * lean, 1, rt[0] * lean]), rt, w, h, shade, ao0, ao1);
  }
}
const domeShade = (c: V3, k = 0.8) => (p: V3): V3 => norm(add(norm(sub(p, c)), [0, k, 0]));

// ---------- branching trees ----------
interface TreeO {
  h: number; trunk: number; r0: number; r1: number; limbs: number; spread: number; limbLen: number; levels: number;
  cards: CellId[]; far: CellId; size: number; per: number; bark: number; kind: K; gnarl: number; flute: number;
  lean?: number; tint?: V3; profile?: (t: number) => number; kids?: number; up?: number; seed: number; twist?: number; stems?: number; bare?: number; gaps?: number; thick?: number; fork?: number;
}
interface Tip { p: V3; d: V3 }

function tree(o: TreeO, lod: number): Geo {
  const g = new Geo(), r = new Rand(o.seed), tips: Tip[] = [];
  const seg = [o.profile ? 16 : o.flute > 0.1 ? 16 : 10, o.profile ? 10 : 7, 5][lod], maxL = [o.levels, o.levels, o.bare ? 2 : 1][lod];
  solid(g, o.kind, o.bark);
  const fl = r.r(0, 9);
  const warp = lod < 2 && o.flute ? (a: number, t: number) => 1 + o.flute * (Math.sin(a * 3 + t * (o.twist ?? 3) + fl) * 0.6 + Math.sin(a * 5 - t * 5 + fl * 2) * 0.4) * (1.2 - t * 0.6) : undefined;
  const grow = (p: V3, d: V3, L: number, ra: number, rb: number, lvl: number, n: number) => {
    const pts: V3[] = [p];
    const steps = lod === 0 ? n : lvl > 1 ? 1 : Math.max(2, Math.ceil(n / (lod + 1)));
    // Same random draws at every LOD keep the skeleton identical.
    const full: V3[] = [p]; let q = p, dd = d;
    for (let i = 0; i < n; i++) { dd = lvl ? norm(add(r.jit(dd, o.gnarl), [0, o.up ?? 0.08, 0])) : norm(lerp3(r.jit(dd, o.profile ? 0.04 : o.gnarl * 0.5), d, o.profile ? 0.5 : 0.2)); q = madd(q, dd, L / n); full.push(q); }
    for (let i = 1; i <= steps; i++) pts.push(full[Math.round((i / steps) * n)]);
    if (lvl <= maxL) {
      sway(g, lvl * 0.12);
      g.tube(pts, (t) => (lvl === 0 && o.profile ? o.profile(t) * ra : mix(ra, rb, t) * (lvl === 0 ? 1 + 0.6 * Math.pow(1 - sstep(0, 0.25, t), 2) : 1)), Math.max(3, seg - lvl * 4), { warp: lvl < 2 ? warp : undefined, ao: (t) => (lvl === 0 ? 0.6 + 0.4 * sstep(0, 0.3, t) : 0.9 - lvl * 0.08), uvs: o.kind === K.Bottle ? 0.45 : 0.8 });
    }
    return full;
  };
  const branch = (p: V3, d: V3, L: number, ra: number, lvl: number) => {
    const rb = ra * (o.fork ?? 0.5), pts = grow(p, d, L, ra, rb, lvl, lvl < 2 ? 6 : 3);
    const end = pts[pts.length - 1], ed = norm(sub(end, pts[pts.length - 2]));
    if (lvl >= o.levels) { tips.push({ p: end, d: ed }, { p: pts[2], d: norm(add(ed, r.dir())) }); return; }
    const k = o.kids ?? 3;
    for (let i = 0; i < k; i++) {
      const at = pts[Math.max(1, pts.length - 1 - i)], out = norm(add(ed, mul(rot(perp(ed), ed, (i / k) * TAU + r.r(0, 1)), 0.9)));
      branch(at, norm(add(out, [0, 0.35, 0])), L * r.r(0.6, 0.8), rb * 0.85, lvl + 1);
    }
  };
  const stems = o.stems ?? 1;
  for (let s = 0; s < stems; s++) {
    const a0 = r.r(0, TAU), d0 = dirAE(a0, Math.PI / 2 - (o.lean ?? 0.05) - (stems > 1 ? 0.25 : 0));
    const base: V3 = stems > 1 ? [Math.cos(a0) * o.r0 * 0.5, -0.4, Math.sin(a0) * o.r0 * 0.5] : [0, -0.4, 0];
    const pts = grow(base, d0, o.trunk + 0.4, o.r0, o.r1, 0, 12);
    const top = pts[pts.length - 1];
    if (o.profile) g.tube([madd(top, UP, -0.3), madd(top, UP, o.r1 * 0.5), madd(top, UP, o.r1 * 0.8)], (t) => o.r1 * (1 - t * 0.8), seg, { ao: () => 0.8 });
    for (let i = 0; i < o.limbs; i++) {
      const a = a0 + (i / o.limbs) * TAU + r.r(-0.3, 0.3), el = Math.PI / 2 - o.spread * r.r(0.6, 1.2);
      const st = pts[pts.length - 1 - (i % 3)];
      branch(madd(st, dirAE(a, 0), o.r1 * 0.4), dirAE(a, el), o.limbLen * r.r(0.8, 1.2), o.r1 * (o.thick ?? 0.7), 1);
    }
  }
  let c: V3 = [0, 0, 0]; for (const t of tips) c = add(c, t.p); c = mul(c, 1 / tips.length);
  let R = 0.1; for (const t of tips) R = Math.max(R, len(sub(t.p, c)));
  const shade = (p: V3): V3 => norm(add(norm(sub(p, madd(c, UP, -R * 0.3))), [0, 0.35, 0]));
  const aoAt = (p: V3) => clamp(0.55 + 0.45 * sstep(0.3, 1.0, len(sub(p, c)) / R) + ((p[1] - c[1]) / R) * 0.3, 0.35, 1);
  const cr = new Rand(o.seed + 7);
  // Whole limbs carry fewer leaves, opening gaps that show the branches.
  const kept = (i: number) => !(o.bare && hash2(i, o.seed) < o.bare) && hash2(i >> 3, o.seed + 1) >= (o.gaps ?? 0.18);
  if (lod < 2) {
    // Each fork carries one rounded lobe of foliage.
    const per = lod ? 4 : 2;
    for (let i = 0; i < tips.length; i += per) {
      const grp = tips.slice(i, i + per).filter((_, k) => kept(i + k));
      if (!grp.length) continue;
      let m: V3 = [0, 0, 0]; for (const t of grp) m = add(m, t.p); m = mul(m, 1 / grp.length);
      let e = 0; for (const t of grp) e += len(sub(t.p, m));
      const fill = grp.length / per, R0 = Math.min(e / grp.length, o.size * 0.6) * 0.5 + o.size * 0.5;
      const n = Math.round((lod ? 6 : 4 + 2 * o.per) * (0.5 + 0.5 * fill));
      crownLobe(g, cr, o.cards, o.far, m, R0, Math.max(3, n), shade, aoAt(m), lod, o.tint, !!o.bare);
    }
    return g;
  }
  tips.forEach((t, i) => {
    if (!kept(i) || i % 3) return;
    const s = o.size * 1.8;
    leaf(g, cr, o.tint, 0.18); sway(g, 1);
    const out = norm(sub(t.p, c)), d = norm(add(add(cr.jit(t.d, 0.7), mul(out, 0.6)), [0, 0.2, 0]));
    const p = madd(madd(t.p, cr.dir(), o.size * 0.35), out, o.size * 0.15), ao = aoAt(p);
    tuft(g, cr, o.far, madd(p, d, -s * 0.45), d, norm(add(out, [0, 0.2, 0])), s * cr.r(0.7, 1.3), shade, ao * 0.7, ao, 0, 1, 0.05);
  });
  return g;
}

// ---------- palms ----------
function frond(g: Geo, o: V3, az: number, el: number, L: number, W: number, droop: number, n: number, shade: (p: V3) => V3, half = true, id: CellId = 'frond', vee = 0.35) {
  const [u0, v0, u1, v1] = uvOf(id), rt: V3 = [-Math.sin(az), 0, Math.cos(az)];
  let p = o, e = el; const b = g.count;
  for (let i = 0; i <= n; i++) {
    const t = i / n, d = dirAE(az, e), nn = norm(cross(rt, d)), up = nn[1] < 0 ? mul(nn, -1) : nn;
    const ao = 0.55 + 0.45 * t; sway(g, 0.3 + t * 0.7);
    if (half) {
      for (const s of [-1, 0, 1]) { const q = s ? madd(madd(p, rt, s * W), up, vee * W) : p; g.V(q, norm(lerp3(shade(q), up, 0.3)), s ? u1 : u0, mix(v0, v1, t), ao); }
      if (i) { const k = b + i * 3; g.quad(k - 3, k - 2, k + 1, k); g.quad(k - 2, k - 1, k + 2, k + 1); }
    } else {
      for (const s of [-1, 1]) { const q = madd(p, rt, s * W); g.V(q, shade(q), s < 0 ? u0 : u1, mix(v0, v1, t), ao); }
      if (i) { const k = b + i * 2; g.quad(k - 2, k - 1, k + 1, k); }
    }
    p = madd(p, d, L / n); e -= droop / n;
  }
}
function palm(seed: number, H: number, R: number, L: number, count: number, lod: number, o: { bulge?: number; tint?: V3; skirt?: boolean; bark?: number } = {}): Geo {
  const g = new Geo(), r = new Rand(seed), n = [14, 6, 3][lod], lean = r.r(0, TAU), pts: V3[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([Math.cos(lean) * t * t * H * 0.04, -0.3 + t * (H + 0.3), Math.sin(lean) * t * t * H * 0.04]); }
  solid(g, K.Palm, o.bark ?? 0x706a62);
  g.tube(pts, (t) => R * (1.25 - 0.4 * t + (o.bulge ?? 0) * Math.sin(Math.PI * clamp(t * 1.1)) + 0.3 * (1 - sstep(0, 0.08, t))), [12, 7, 5][lod], { ao: (t) => 0.65 + 0.35 * sstep(0, 0.2, t) - 0.3 * sstep(0.85, 1, t) });
  const top = pts[n];
  if (lod < 2) { solid(g, K.Fibre, 0x6a5a44); g.tube([madd(top, UP, -R * 2.5), top, madd(top, UP, R * 1.6)], (t) => R * (0.85 + 0.5 * Math.sin(t * 2.6)), [10, 6][lod], { warp: (a, t) => 1 + 0.12 * Math.sin(a * 7 + t * 9), ao: () => 0.6, cap: true }); }
  const shade = domeShade(madd(top, UP, -L * 0.4), 0.5);
  const m = [count, Math.ceil(count * 0.55), 9][lod];
  for (let i = 0; i < m; i++) {
    const t = i / m, az = i * 2.4 + r.r(0, 0.3), el = mix(1.35, -0.15, t) + r.g() * 0.1;
    leaf(g, r, t > 0.85 ? [1.25, 1.0, 0.7] : o.tint ?? [1, 1, 1]);
    frond(g, madd(top, dirAE(az, 0.5), R * 0.6), az, el, L * r.r(0.85, 1.1) * (0.75 + 0.3 * t), L * (lod === 2 ? 0.3 : 0.24), 1.3 + t * 0.3, [7, 4, 3][lod], shade, true, 'frond', 0.3);
  }
  return g;
}
function cycad(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), H = 1.3;
  solid(g, K.Fibre, 0x5e4c38);
  g.tube([[0, -0.2, 0], [0, H * 0.5, 0], [0.05, H, 0]], (t) => 0.32 - t * 0.06, [10, 6, 4][lod], { cap: true, ao: () => 0.7 });
  const top: V3 = [0.05, H, 0], shade = domeShade([0, H - 0.6, 0], 0.6), m = [26, 14, 7][lod];
  for (let i = 0; i < m; i++) { const t = i / m; leaf(g, r); frond(g, top, i * 2.4, mix(1.2, 0.25, t), 1.7 * r.r(0.85, 1.1), lod === 2 ? 0.35 : 0.24, 0.7, [4, 3, 2][lod], shade, false, 'cycad'); }
  return g;
}

// ---------- conifers ----------
function conifer(seed: number, H: number, R: number, lod: number, slim: boolean): Geo {
  const g = new Geo(), r = new Rand(seed);
  const prof = (t: number) => (slim ? Math.sin(Math.PI * Math.pow(clamp(t * 0.95 + 0.05), 0.65)) : (1 - t) * sstep(-0.1, 0.12, t)) * R;
  const shade = (p: V3): V3 => norm([p[0], R * 0.5, p[2]]);
  if (lod === 2) { leaf(g, r); crossed(g, slim ? 'farCypress' : 'farConifer', [0, 0, 0], R * 2.6, H, 2, r.r(0, 3), shade, 0.6, 1); return g; }
  solid(g, K.Bark, 0x5a4a3a); g.tube([[0, -0.2, 0], [0, H * 0.8, 0]], (t) => 0.14 * (1 - t * 0.8), 5);
  const id: CellId = slim ? 'cypress' : 'conifer', tiers = lod ? 8 : 14;
  for (let k = 0; k < tiers; k++) {
    const t = (k + 0.3) / tiers, y = 0.5 + t * (H - 1), rr = Math.max(0.2, prof(t) * 0.85), a = k * 2.4, c: V3 = [Math.cos(a) * rr * 0.12, y, Math.sin(a) * rr * 0.12];
    lobe(g, r, [id], c, [rr, (H / tiers) * 1.1, rr], lod ? 7 : 14, shade, 0.85 + 0.2 * t, { seg: lod ? 4 : 5, y0: -0.7, core: 0.6, crop: 0.5, sw: t * 0.5 });
  }
  if (!lod) for (let i = 0; i < 70; i++) {
    const t = (i + r.f()) / 70, a = i * 2.4, rr = prof(t) * 0.8, p: V3 = [Math.cos(a) * rr, 0.5 + t * (H - 1), Math.sin(a) * rr], out = dirAE(a, 0), s = 0.7 * (1 - t * 0.5);
    leaf(g, r); sway(g, t * 0.6);
    const d = norm(add(slim ? [out[0] * 0.5, 1, out[2] * 0.5] : [out[0], 0.3, out[2]], mul(r.dir(), 0.3)));
    tuft(g, r, id, madd(p, d, -s * 0.4), d, norm(add(out, UP)), s, shade, 0.5, 1, 0.25, 0.8);
  }
  return g;
}

// ---------- succulents ----------
function blade(g: Geo, o: V3, az: number, el: number, L: number, W: number, curl: number, n: number, c0: V3, c1: V3, thick = 0.35) {
  const rt: V3 = [-Math.sin(az), 0, Math.cos(az)]; let p = o, e = el; const b = g.count;
  for (let i = 0; i <= n; i++) {
    const t = i / n, d = dirAE(az, e); let up = norm(cross(rt, d)); if (dot3(up, dirAE(az, e + 1.5)) < 0) up = mul(up, -1);
    const w = W * (0.75 + 0.35 * Math.sin(Math.PI * t)) * Math.pow(1 - t, 0.75);
    g.col = lerp3(c0, c1, t); const ao = 0.3 + 0.7 * sstep(0, 0.7, t);
    g.V(madd(p, rt, -w), norm(madd(up, rt, -0.6)), 0, t, ao); g.V(madd(p, up, -w * thick), up, 0.5, t, ao); g.V(madd(p, rt, w), norm(madd(up, rt, 0.6)), 1, t, ao);
    if (i) { const k = b + i * 3; g.quad(k - 3, k - 2, k + 1, k); g.quad(k - 2, k - 1, k + 2, k + 1); }
    p = madd(p, d, L / n); e += curl / n;
  }
}
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function agave(seed: number, lod: number, o: { n: number; L: number; W: number; c0: number; c1: number; curl: number; trunk?: number }): Geo {
  const g = new Geo(), r = new Rand(seed); let top: V3 = [0, 0.05, 0];
  if (o.trunk) {
    solid(g, K.Fibre, 0x6e5c48); top = [0.15, o.trunk, 0];
    g.tube([[0, -0.2, 0], [0.05, o.trunk * 0.5, 0], top], (t) => 0.2 - 0.06 * t + 0.1 * (1 - sstep(0, 0.2, t)), [8, 5, 4][lod]);
    // dead skirt
    g.set(lin(0x8a7458), K.Flesh);
    for (let i = 0; i < [16, 8, 0][lod]; i++) blade(g, madd(top, UP, -0.1), i * 2.4, -1.2, o.L * 0.8, o.W, 0.2, 2, lin(0x6a5844), lin(0x9a8466));
  }
  g.set([1, 1, 1], K.Flesh);
  const m = [o.n, Math.ceil(o.n * 0.55), 7][lod], c0 = lin(o.c0), c1 = lin(o.c1);
  for (let i = 0; i < m; i++) {
    const t = i / m, k = r.r(0.9, 1.1);
    blade(g, top, i * 2.4, mix(1.4, 0.2, Math.pow(t, 0.8)), o.L * (0.6 + 0.5 * t) * r.r(0.9, 1.1), o.W * (lod === 2 ? 1.6 : 1), o.curl, [5, 3, 1][lod], mul(c0, k), mul(c1, k));
  }
  return g;
}
function column(g: Geo, pts: V3[], R: number, ribs: number, lod: number) {
  const seg = lod === 0 ? ribs * 2 : lod === 1 ? 8 : 5, end = pts[pts.length - 1], d = norm(sub(end, pts[pts.length - 2]));
  const all = [...pts, madd(end, d, R * 0.6), madd(end, d, R * 0.95)], n = all.length;
  g.tube(all, (t) => { const i = Math.round(t * (n - 1)); return i === n - 1 ? R * 0.15 : i === n - 2 ? R * 0.75 : R * (0.9 + 0.1 * Math.sin(t * 3)); }, seg, { warp: lod === 0 ? (a) => 1 + 0.13 * Math.cos(a * ribs) : undefined, ao: (t) => 0.6 + 0.4 * sstep(0, 0.4, t), ribs, uvs: 12 });
}
function cactus(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed); g.set(lin(0x4a5a44), K.Cactus);
  const H = 4.2, line = (a: V3, b: V3, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp3(a, b, i / n));
  column(g, line([0, -0.2, 0], [0, H, 0], lod ? 2 : 6), 0.26, 10, lod);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + r.r(0, 0.6), y = r.r(1.3, 2.4), out = r.r(0.6, 0.9), up = r.r(0.8, 1.6), o = dirAE(a, 0);
    const P = (s: number, h: number): V3 => [o[0] * s, y + h, o[2] * s];
    column(g, lod ? [P(0, 0), P(out, 0.3), P(out, 0.4 + up)] : [P(0, 0), P(out * 0.6, 0.05), P(out * 0.92, 0.25), P(out, 0.6), P(out, 0.4 + up * 0.6), P(out, 0.4 + up)], 0.19, 8, lod);
  }
  return g;
}
/** Golden barrel cacti with deep ribs. */
function barrels(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.3 + r.r(0, 0.5), d = i ? 0.62 : 0, R = i ? r.r(0.18, 0.26) : 0.4, x = Math.cos(a) * d, z = Math.sin(a) * d, n = [7, 4, 2][lod];
    g.set(lin(0x6c6c3c, r.r(0.85, 1.1)), K.Cactus);
    const pts: V3[] = Array.from({ length: n + 1 }, (_, j) => [x, R * 0.6 + Math.sin(-0.5 + (j / n) * 2.05) * R * 1.15, z]);
    g.tube(pts, (t) => Math.max(0.01, Math.cos(-0.5 + t * 2.05) * R), lod === 0 ? 28 : lod === 1 ? 10 : 6, { warp: (q) => (lod ? 1 : 1 + 0.1 * Math.cos(q * 14)), ao: (t) => 0.55 + 0.45 * sstep(0, 0.5, t), ribs: 14, uvs: 16 });
  }
  return g;
}
function opuntia(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed);
  const pad = (o: V3, d: V3, lvl: number) => {
    const L = 0.42, e = madd(o, d, L);
    g.set(lin(0x5e6e50, r.r(0.85, 1.1)), K.Plain);
    const n = [5, 3, 2][lod];
    g.tube(Array.from({ length: n + 1 }, (_, i) => lerp3(o, e, i / n)), (t) => 0.02 + 0.17 * Math.sqrt(Math.sin(Math.PI * clamp(t, 0.02, 0.98))), lod ? 4 : 8, { flat: 0.18, ao: () => 0.6 + lvl * 0.13 });
    if (lvl < (lod ? 2 : 3)) for (let i = 0; i < (lvl ? 2 : 3); i++) pad(madd(o, d, L * 0.85), norm(add(r.jit(d, 0.8), [0, 0.5, 0])), lvl + 1);
  };
  pad([0, 0, 0], UP, 0); pad([0.2, 0, 0.1], norm([0.4, 1, 0]), 1);
  return g;
}
/** Ball of narrow arching leaves. */
function rosette(g: Geo, r: Rand, c: V3, L: number, n: number, shade: (p: V3) => V3, lod: number, y0 = -0.7) {
  for (let i = 0; i < n; i++) { const d = fib(i, n, y0); tint(g, r, [0.9, 1, 1.05], 0.2, 0.5); leafOut(g, r, 'lStrap', c, Math.atan2(d[2], d[0]), Math.asin(d[1]), L * r.r(0.8, 1.15), L * (lod ? 0.12 : 0.06), 0.5, shade, 0.3, 1, lod ? 2 : 3, 0); }
}
function grassTree(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), H = 1.4;
  solid(g, K.Fibre, 0x3e342c); g.tube([[0, -0.2, 0], [0, H, 0]], (t) => 0.24 - 0.04 * t, [8, 5, 4][lod], { cap: true });
  const top: V3 = [0, H, 0], shade = domeShade(top, 0.5);
  if (lod === 2) { for (let i = 0; i < 3; i++) { leaf(g, r, [0.9, 1, 1.05]); tuft(g, r, 'needles', top, UP, dirAE(i * 1.05, 0), 2.2, shade, 0.4, 1, 0, 1.2, 0.35); } return g; }
  rosette(g, r, top, 1.3, lod ? 40 : 130, shade, lod);
  return g;
}
function dragon(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed);
  const heads: V3[] = [];
  const br = (p: V3, d: V3, L: number, R: number, l: number) => {
    const e = madd(p, d, L), m = madd(lerp3(p, e, 0.5), UP, -L * 0.08);
    solid(g, K.Smooth, 0x8c8478); g.tube([p, m, e], (t) => R * (1 - 0.25 * t) * (l === 0 ? 1 + 0.5 * (1 - sstep(0, 0.3, t)) : 1), [8, 5, 4][lod], { ao: () => 0.8 - l * 0.1 });
    if (l === 2) { heads.push(e); return; }
    const k = l ? 2 : 5; for (let i = 0; i < k; i++) br(e, norm(add(dirAE(i * (TAU / k) + r.r(0, 1) + l, 0.75), mul(d, 0.5))), L * 0.6, R * 0.62, l + 1);
  };
  br([0, -0.3, 0], UP, 2.6, 0.4, 0);
  for (const h of heads) {
    const shade = domeShade(h, 0.6);
    if (lod < 2) { rosette(g, r, h, 0.9, lod ? 12 : 32, shade, lod, -0.3); continue; }
    for (let i = 0; i < 1; i++) { leaf(g, r, [0.85, 1, 0.95]); sway(g, 0.4); tuft(g, r, 'needles', h, dirAE(i * 1.6, 0.9 + (i % 2) * 0.5), dirAE(i * 1.6, 0.3), lod === 2 ? 1.8 : 1.3, shade, 0.5, 1, 0, 1.2, 0.15); }
  }
  return g;
}

// ---------- shrubs and beds ----------
/** Distant stand-ins: crossed photographs. */
function far(seed: number, id: CellId, W: number, H: number, cap?: CellId, col?: V3): Geo {
  const g = new Geo(), r = new Rand(seed), shade = domeShade([0, -H * 0.3, 0], 0.8);
  leaf(g, r, col); crossed(g, id, [0, -0.04, 0], W, H, 2, 0.3, shade, 0.6, 1);
  if (cap) {
    const [u0, v0, u1, v1] = uvOf(cap), b = g.v(0, H * 0.75, 0, 0, 1, 0, (u0 + u1) / 2, (v0 + v1) / 2, 1), R = W * 0.48;
    for (let i = 0; i < 4; i++) { const c = Math.cos(i * 1.5708), s = Math.sin(i * 1.5708), p: V3 = [c * R, H * 0.45, s * R]; g.V(p, shade(p), mix(u0, u1, 0.5 + c * 0.5), mix(v0, v1, 0.5 + s * 0.5), 0.8); g.tri(b, b + 1 + i, b + 1 + ((i + 1) % 4)); }
  }
  return g;
}
function fern(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), sh = domeShade([0, -0.3, 0], 0.5), n = lod ? 8 : 18;
  for (let i = 0; i < n; i++) { leaf(g, r, [1.1, 1.15, 0.95], 0.15); frond(g, [0, 0, 0], i * 2.4, mix(1.45, 0.95, i / n), 0.9 * r.r(0.8, 1.1), lod ? 0.2 : 0.14, 1.4, lod ? 3 : 5, sh, false, 'cycad'); }
  return g;
}
function rock(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), n = [10, 5, 3][lod], seg = [14, 8, 5][lod];
  g.set(lin(seed === 31 ? 0x9a8a74 : 0x8a847c), K.Rock);
  // A block clipped by random fracture planes.
  const cuts: [V3, number][] = Array.from({ length: 9 }, () => [norm([r.g(), r.r(-0.1, 1), r.g()]), r.r(0.55, 0.8)]);
  const b = g.count;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= seg; i++) {
    const e = mix(-0.4, 1.5, j / n), d = dirAE((i / seg) * TAU, e);
    let q = 1; for (const [c, o] of cuts) { const t = dot3(d, c); if (t > 0.05) q = Math.min(q, o / t); }
    q *= 1 + 0.05 * Math.sin(d[0] * 9 + seed) * Math.sin(d[1] * 11 + d[2] * 7);
    g.v(d[0] * q * 1.2, d[1] * q * 0.95 + 0.1, d[2] * q * 0.9, d[0], d[1], d[2], (i / seg) * 4, j / n * 1.5, 0.5 + 0.5 * sstep(-0.2, 0.6, e));
    if (j && i) { const k = b + j * (seg + 1) + i; g.quad(k - seg - 2, k - 1, k, k - seg - 1); }
  }
  g.renorm(b, n + 1, seg, -1);
  return g;
}
function vine(lod: number): Geo {
  const g = new Geo(), r = new Rand(5), sh = (p: V3): V3 => norm([p[0] * 0.5, 0.4, 1]);
  const n = lod ? 3 : 7;
  for (let i = 0; i < n; i++) {
    leaf(g, r, [1, 1, 1], 0.15); sway(g, 0.3); const h = r.r(1.1, 2.6), x = (i - (n - 1) / 2) * (1.3 / n);
    if (lod) { g.card('vine', [x, -h, 0.05 + (i % 3) * 0.05], UP, rot([1, 0, 0], UP, r.g() * 0.5), 0.8, h, sh, 1, 0.85); continue; }
    // Strands bow away from the wall and carry single leaves.
    frond(g, [x, 0, 0.02], 1.5708, -0.9, h, 0.22, 0.75, 4, sh, false, 'vine');
    for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6; tint(g, r); leafOut(g, r, 'lIvy', [x + r.g() * 0.1, -h * t * 0.9, 0.08 + h * 0.3 * Math.min(1, t * 1.5)], 1.57 + r.g(), -0.5, 0.16 * (1 - t * 0.4), 0.16 * (1 - t * 0.4), 0.5, sh, 0.6, 1, 1, 0.2); }
  }
  return g;
}
function ivyFar(id: CellId): Geo {
  const g = new Geo(), r = new Rand(9); leaf(g, r);
  g.card(id, [0, 0, 0.12], norm([0, 1, 0.15]), [1, 0, 0], 3.1, 2.6, () => norm([0, 0.5, 1]), 0.8, 1, 0, 0.5);
  return g;
}

/** Silver fan palm. */
function fanPalm(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), H = 3.2, top: V3 = [0, H, 0], shade = domeShade([0, H - 1, 0], 0.6);
  solid(g, K.Palm, 0x7a7068); g.tube([[0, -0.3, 0], [0, H * 0.5, 0], top], (t) => 0.34 - t * 0.06, [12, 7, 5][lod], { cap: true, ao: (t) => 0.6 + 0.3 * t });
  const m = [26, 16, 9][lod];
  for (let i = 0; i < m; i++) {
    const t = i / m, a = i * 2.4, e = mix(1.4, -0.3, t), d = dirAE(a, e);
    leaf(g, r, [0.62, 0.7, 0.68], 0.12); sway(g, 0.5);
    const rt = rot(dirAE(a + 1.57, 0), d, r.g() * 0.5);
    g.card('fan', madd(top, d, 0.3), d, rt, lod === 2 ? 2.8 : 2.3, 2.4 * r.r(0.85, 1.1), shade, 0.5, 1, lod ? 0 : 0.25);
  }
  return g;
}
/** Cloud-pruned tree: stacked pads on a twisting trunk. */
function cloudTree(seed: number, lod: number): Geo {
  const g = new Geo(), r = new Rand(seed), pts: V3[] = Array.from({ length: 7 }, (_, i) => [Math.sin(i * 0.9) * 0.4, i * 0.8 - 0.3, Math.cos(i * 0.7) * 0.3]);
  solid(g, K.Bark, 0x6a5a4a); g.tube(pts, (t) => 0.3 - t * 0.2, [8, 5, 4][lod]);
  for (let i = 0; i < 7; i++) {
    const o = pts[2 + (i % 5)], c = i === 6 ? madd(pts[6], UP, 0.3) : madd(o, dirAE(i * 2.4, 0.35), 1.5 - i * 0.1), R = 0.9 - i * 0.04;
    solid(g, K.Bark, 0x6a5a4a); if (i < 6 && lod < 2) g.tube([o, madd(lerp3(o, c, 0.5), UP, -0.2), c], (t) => 0.1 - t * 0.05, 4);
    const sh = domeShade(madd(c, UP, -0.4), 0.5);
    if (lod === 2) { leaf(g, r); crossed(g, 'cloud', madd(c, UP, -R * 0.45), R * 2.2, R * 1.1, 2, 0, sh); }
    else lobe(g, r, ['topG'], c, [R * 0.95, R * 0.5, R * 0.95], lod ? 10 : 26, sh, 1, { seg: lod ? 4 : 5, y0: -0.6, core: 0.85, crop: 0.4 });
  }
  return g;
}
/** Swollen bottle trunks: a belly low down and a narrow neck. */
const bottle = (belly: number, neck: number, at: number) => (t: number) => 0.78 + 0.3 * Math.sin(Math.PI * clamp(t / (at * 2))) * belly + 0.12 * (1 - sstep(0, 0.1, t)) - (0.78 - neck) * sstep(at, 1, t);

type Def = [string, (lod: number) => Geo, [number, number, number], boolean?];
/** Near and middle levels are volumes; `dist` is the crossed stand-in beyond. */
const vol = (id: string, near: (l: number) => Geo, dist: () => Geo, reach: number, d0 = 5.5): Def => [id, (l) => (l < 2 ? near(l) : dist()), [d0, 22, reach]];
const B = (id: string, seed: number, cell: CellId, R: number, H: number, reach: number, o: Partial<Parameters<typeof bush>[1]> = {}) => vol(id, (l) => bush(seed, { R, H, ids: [cell], ...o }, l), () => far(seed, cell, R * 2.2, H * 1.05, undefined, o.col), reach);
const F = (id: string, seed: number, o: BedO, reach: number) => vol(id, (l) => bed(seed, o, l), () => far(seed, 'massA', 1.7, o.H * 1.3, o.fine ? 'topB' : 'topA'), reach);
const C = (id: string, seed: number, cell: CellId, W: number, H: number, reach: number, near: (l: number) => Geo) => vol(id, near, () => far(seed, cell, W, H), reach);
const DEFS: Def[] = [
  ['baobab', (l) => tree({ seed: 3, h: 14, trunk: 7.5, r0: 1.45, r1: 0.55, profile: bottle(1.3, 0.36, 0.3), thick: 0.62, fork: 0.55, limbs: 7, spread: 1.05, limbLen: 2.6, levels: 3, kids: 3, cards: ['baobab'], far: 'baobab', size: 2.1, per: 1, bark: 0x8c847a, kind: K.Bottle, gnarl: 0.5, flute: 0.07, up: 0.12, bare: 0.5 }, l), [30, 70, 400], true],
  ['baobab2', (l) => tree({ seed: 8, h: 14.5, trunk: 8, r0: 1.15, r1: 0.45, profile: bottle(0.9, 0.4, 0.4), thick: 0.65, fork: 0.55, limbs: 6, spread: 0.9, limbLen: 2.5, levels: 3, kids: 3, cards: ['baobab'], far: 'baobab', size: 2.1, per: 1, bark: 0x948c82, kind: K.Bottle, gnarl: 0.45, flute: 0.06, up: 0.12, bare: 0.55 }, l), [30, 70, 400], true],
  ['canopy', (l) => tree({ seed: 27, h: 8, trunk: 3.6, r0: 0.3, r1: 0.24, limbs: 5, spread: 1.15, limbLen: 3.0, levels: 3, kids: 3, cards: ['broad0', 'broad1', 'broad1'], far: 'farBroad', size: 1.8, per: 2, bark: 0x6e6254, kind: K.Bark, gnarl: 0.3, flute: 0.08, up: -0.02, gaps: 0.15 }, l), [22, 55, 400], true],
  ['olive', (l) => tree({ seed: 5, h: 7, trunk: 2.6, r0: 0.55, r1: 0.42, limbs: 4, spread: 0.9, limbLen: 2.2, levels: 3, kids: 3, cards: ['olive0', 'olive1'], far: 'farOlive', size: 1.5, per: 2, bark: 0x8a847a, kind: K.Bark, gnarl: 0.55, flute: 0.3, twist: 7, lean: 0.15 }, l), [22, 55, 400], true],
  ['olive2', (l) => tree({ seed: 12, h: 6.5, trunk: 2.8, r0: 0.32, r1: 0.26, stems: 2, limbs: 2, spread: 0.75, limbLen: 2.0, levels: 3, kids: 3, cards: ['olive1', 'olive0'], far: 'farOlive', size: 1.5, per: 2, bark: 0x8e887e, kind: K.Bark, gnarl: 0.5, flute: 0.28, twist: 8 }, l), [22, 55, 400], true],
  ['broad', (l) => tree({ seed: 21, h: 12, trunk: 4.2, r0: 0.36, r1: 0.26, limbs: 5, spread: 0.8, limbLen: 3.0, levels: 3, kids: 3, cards: ['broad0', 'broad1'], far: 'farBroad', size: 2.0, per: 2, bark: 0x6e6254, kind: K.Bark, gnarl: 0.3, flute: 0.1 }, l), [22, 55, 400], true],
  ['gum', (l) => tree({ seed: 31, h: 14, trunk: 3.6, r0: 0.28, r1: 0.2, limbs: 4, spread: 0.4, limbLen: 2.2, levels: 3, kids: 3, cards: ['gum'], far: 'gum', size: 1.7, per: 2, bark: 0x9a9284, kind: K.Smooth, gnarl: 0.3, flute: 0.06, lean: 0.06, bare: 0.1 }, l), [22, 55, 400], true],
  ['blossom', (l) => tree({ seed: 41, h: 5, trunk: 2.0, r0: 0.18, r1: 0.14, limbs: 5, spread: 0.75, limbLen: 1.6, levels: 3, kids: 3, cards: ['blossom'], far: 'farBlossom', size: 1.3, up: 0.14, per: 2, bark: 0x4e4038, kind: K.Bark, gnarl: 0.35, flute: 0.06 }, l), [20, 50, 400], true],
  ['palm', (l) => palm(2, 13, 0.5, 4.4, 36, l, { bulge: 0.3, tint: [0.9, 1, 1.0], bark: 0x7c766e }), [28, 65, 400], true],
  ['palm2', (l) => palm(4, 6.5, 0.5, 3.8, 40, l, { tint: [1, 1.05, 0.9], bark: 0x7a6a58 }), [22, 55, 400], true],
  ['fanpalm', (l) => fanPalm(13, l), [18, 45, 400], true],
  ['cloud', (l) => cloudTree(14, l), [18, 45, 400], true],
  ['cycad', (l) => cycad(6, l), [14, 35, 120]],
  ['cypress', (l) => conifer(1, 10, 0.8, l, true), [20, 50, 400], true],
  ['conifer', (l) => conifer(2, 6, 1.4, l, false), [20, 50, 400], true],
  ['dragon', (l) => dragon(3, l), [20, 50, 400], true],
  ['cactus', (l) => cactus(4, l), [16, 40, 200], true],
  ['barrel', (l) => barrels(5, l), [8, 20, 50]],
  ['opuntia', (l) => opuntia(6, l), [8, 20, 50]],
  ['agave', (l) => agave(7, l, { n: 30, L: 1.0, W: 0.15, c0: 0x4e6262, c1: 0x7a8c88, curl: -0.35 }), [12, 30, 100]],
  ['agave2', (l) => agave(8, l, { n: 34, L: 0.6, W: 0.1, c0: 0x46564a, c1: 0x7c8a78, curl: 0.35 }), [10, 25, 80]],
  ['aloe', (l) => agave(9, l, { n: 26, L: 0.9, W: 0.09, c0: 0x5a7048, c1: 0x8a6a50, curl: -0.6, trunk: 1.8 }), [12, 30, 100]],
  ['grasstree', (l) => grassTree(10, l), [14, 35, 120]],
  B('shrub', 11, 'shrub', 1.0, 1.4, 120, { ids: ['kSmall', 'kSmall', 'kBroad'], whole: true, leaf: 'lOval', leaves: 24, ll: 0.12, lobes: 4 }),
  B('silver', 12, 'silver', 0.55, 0.75, 70, { leaf: 'lSage', leaves: 40, ll: 0.14 }),
  B('purple', 13, 'purple', 0.6, 0.9, 70, { leaf: 'lPurp', leaves: 60, ll: 0.2, lw: 0.75 }),
  B('protea', 14, 'protea', 0.9, 1.5, 100, { ids: ['farOlive'], leaf: 'lSage', leaves: 70, ll: 0.3, lw: 0.4, extra: cups('protea', [0.56, 0.7, 0.74, 0.9], 6, 0.6, 1.4, 0.13) }),
  B('fynbos', 15, 'fynbos', 0.65, 0.95, 80),
  B('chap', 42, 'chap', 0.9, 1.2, 100, { ids: ['chap', 'olive0'], core: 0.4, lobes: 4 }),
  B('native', 43, 'native', 0.65, 1.0, 80, { leaf: 'lStrap', leaves: 30, ll: 0.2, lw: 0.3 }),
  B('bougain', 16, 'bougain', 1.0, 1.6, 120, { leaf: 'lOval', leaves: 40, ll: 0.18, lobes: 4, extra: blooms('hGer', 40, 0.95, 1.6, 0.08) }),
  B('hedge', 17, 'hedge', 0.55, 0.9, 90, { lobes: 1, core: 0.85, crop: 0.4, leaf: 'lGloss', leaves: 50, ll: 0.09 }),
  vol('cover', (l) => bush(40, { R: 0.7, H: 0.6, ids: ['kLeaf', 'kBroad'], whole: true, leaf: 'lOval', leaves: 24, ll: 0.1 }, l), () => far(40, 'massG', 1.7, 0.65, 'topG'), 100),
  B('succ', 44, 'succ', 0.55, 0.8, 90, { leaf: 'lStrap', leaves: 16, ll: 0.28, lw: 0.25 }),
  B('mixshrub', 46, 'shrub', 0.7, 1.0, 80, { ids: ['kSmall', 'kLeaf'], whole: true, leaf: 'lGloss', leaves: 24, ll: 0.11 }),
  C('strap', 41, 'strap', 1.3, 1.0, 80, (l) => fountain(41, 'lStrap', 36, 1.0, 0.1, l, { droop: 1.6, el: [1.5, 0.9] })),
  vol('climber', (l) => creeper('climber', l), () => ivyFar('climber'), 120, 8),
  C('bigleaf', 18, 'leafBig', 1.3, 1.1, 70, (l) => fountain(18, 'lHeart', 30, 0.85, 0.5, l, { droop: 1.1, el: [1.5, 1.0], spread: 0.25, seg: 4, fill: 'topG' })),
  C('grass', 19, 'grass', 1.2, 1.0, 80, (l) => fountain(19, 'lStrap', 110, 0.95, 0.03, l, { droop: 1.5, col: [1.1, 1.0, 0.75], spread: 0.12, el: [1.5, 0.9] })),
  C('lavender', 20, 'lavender', 0.9, 0.75, 70, (l) => fountain(20, 'lSage', 30, 0.4, 0.06, l, { droop: 0.6, spread: 0.15, fill: 'silver', col: [0.8, 0.9, 0.85], extra: spikes('lavender', [0.27, 0.72, 0.33, 0.86], 26, 0.4, 0.6, 0.14, 0.018) })),
  C('fern', 21, 'fern', 1.1, 0.75, 60, (l) => fern(21, l)),
  F('bedA', 22, { H: 0.65, head: 'hBeg', size: 0.039, n: 40, cup: 0.4, leaf: 'lTooth', fill: 'kBeg' }, 120),
  F('bedB', 23, { H: 0.52, head: 'hPet', size: 0.035, n: 40, cup: -0.3, leaf: 'lOval', fill: 'kPet' }, 120),
  F('begonia', 45, { H: 1.05, head: 'hChr', size: 0.044, n: 40, cup: 0.45, leaf: 'lTooth', fill: 'kChr' }, 120),
  F('daisy', 24, { H: 0.68, head: 'hDai', size: 0.044, n: 40, cup: -0.15, leaf: 'lStrap', fill: 'kDai' }, 100),
  F('spike', 25, { H: 0.7, head: 'hChr', size: 0.035, n: 24, cup: 0.4, leaf: 'lStrap', fill: 'kLeaf', kind: 'spike' }, 100),
  F('tulip', 26, { H: 0.62, head: 'hTul', size: 0.04, n: 26, cup: 0.4, leaf: 'lStrap', fill: 'kLeaf', kind: 'cup' }, 100),
  F('hydrangea', 27, { H: 0.9, head: 'hHyd', size: 0.12, n: 20, cup: 0.6, leaf: 'lTooth', fill: 'kBroad', fine: true }, 110),
  F('geranium', 28, { H: 0.62, head: 'hGer', size: 0.050, n: 32, cup: 0.45, leaf: 'lHeart', fill: 'kGer' }, 100),
  F('rose', 29, { H: 0.88, head: 'hRose', size: 0.046, n: 36, cup: 0.4, leaf: 'lGloss', fill: 'kRose' }, 110),
  C('orchid', 30, 'orchid', 0.8, 0.8, 60, (l) => fountain(30, 'lGloss', 8, 0.4, 0.16, l, { el: [0.9, 0.4], extra: orchid })),
  vol('topiary', ball, () => { const g = new Geo(), r = new Rand(3), c: V3 = [0, 0.5, 0]; for (let i = 0; i < 3; i++) { const d = dirAE(i * 2.4, mix(-0.8, 1.3, (i + 0.5) / 3)); leaf(g, r); tuft(g, r, 'topA', madd(c, d, 0.05), perp(d), d, 1.2, (p) => norm(add(sub(p, c), [0, 0.2, 0])), 0.7, 1, 0, 1, 0.5); } return g; }, 140, 5),
  ['rock', (l) => rock(31, l), [10, 28, 90]],
  ['rock2', (l) => rock(37, l), [10, 28, 90]],
  ['vine', (l) => vine(l), [8, 30, 100]],
  vol('ivy', (l) => creeper('ivy', l), () => ivyFar('ivy'), 120, 8),
];

export function* makeSpecies(): Generator<void, Species[]> {
  const out: Species[] = [];
  for (const [id, f, d, cast] of DEFS) {
    const lods = [f(0)]; yield; lods.push(f(1), f(2));
    let h = 0, r = 0; const a = lods[0].p.a;
    for (let i = 0; i < lods[0].p.n; i += 3) { h = Math.max(h, a[i + 1]); r = Math.max(r, Math.hypot(a[i], a[i + 2])); }
    out.push({ id, lods, d, h, r, cast });
    yield;
  }
  return out;
}
