// Grows one garden tree in local metres: a flared trunk forks into a few stout limbs, and each limb carries
// its own lobe of the crown, built from separate masses of foliage on its branches.
import { add, cross, dot, len, mix, mul, norm, sub, type V } from '../../../../tracks/supertree-loop/mesh';

export type Form = 'rain' | 'angsana' | 'banyan' | 'tembusu' | 'clump' | 'mahogany' | 'almond';
export type Family = 'fine' | 'oval' | 'broad' | 'small';
export interface AtlasInfo { ang: number[]; rows: Record<Family, number>; cover: Record<Family, number> }

interface Habit {
  fam: Family; bark: number; stems: number;
  /** Fork height and height of the lowest leaves, as shares of height. */
  fork: number; clear: number;
  /** Trunk radius per metre of height. */
  girth: number;
  limbs: [number, number];
  /** How far out along the crown the limbs carry their lobes, and how high those lobes sit. */
  spread: number; rise: number;
  /** How much limbs arch over. */
  arch: number;
  /** Irregularity of the envelope. */
  lump: number;
  /** Size of each lobe and how deep it is. */
  lobe: number; flat: number;
  fill: number;
  /** Open space kept above the fork, as a share of crown depth. */
  hollow: number;
  tiers?: boolean;
  roots?: boolean;
  tint: V;
}

export const HABITS: Record<Form, Habit> = {
  rain: { fam: 'fine', bark: 0, stems: 1, fork: 0.2, clear: 0.4, girth: 0.036, limbs: [4, 5], spread: 0.66, rise: 0.42, arch: 1, lump: 0.22, lobe: 1.05, flat: 0.6, fill: 1, hollow: 0.3, tint: [1.0, 1.0, 0.95] },
  angsana: { fam: 'oval', bark: 0, stems: 1, fork: 0.22, clear: 0.3, girth: 0.03, limbs: [3, 4], spread: 0.6, rise: 0.4, arch: 0.8, lump: 0.3, lobe: 1.05, flat: 0.85, fill: 1, hollow: 0.3, tint: [1.05, 1.02, 0.92] },
  banyan: { fam: 'small', bark: 1, stems: 3, fork: 0.2, clear: 0.34, girth: 0.026, limbs: [5, 6], spread: 0.64, rise: 0.4, arch: 0.9, lump: 0.26, lobe: 1, flat: 0.7, fill: 1.05, hollow: 0.28, roots: true, tint: [0.95, 1.0, 1.0] },
  tembusu: { fam: 'broad', bark: 0, stems: 1, fork: 0.24, clear: 0.32, girth: 0.028, limbs: [3, 4], spread: 0.6, rise: 0.42, arch: 0.5, lump: 0.34, lobe: 1, flat: 0.9, fill: 0.95, hollow: 0.28, tint: [1.02, 1.0, 0.95] },
  clump: { fam: 'oval', bark: 1, stems: 3, fork: 0.26, clear: 0.36, girth: 0.018, limbs: [5, 6], spread: 0.62, rise: 0.45, arch: 0.5, lump: 0.34, lobe: 0.9, flat: 0.85, fill: 0.85, hollow: 0.3, tint: [1.06, 1.02, 0.9] },
  mahogany: { fam: 'small', bark: 0, stems: 1, fork: 0.24, clear: 0.32, girth: 0.03, limbs: [3, 4], spread: 0.58, rise: 0.42, arch: 0.45, lump: 0.28, lobe: 1.05, flat: 0.9, fill: 1.05, hollow: 0.28, tint: [0.96, 1.0, 1.0] },
  almond: { fam: 'broad', bark: 1, stems: 1, fork: 0.28, clear: 0.32, girth: 0.027, limbs: [7, 8], spread: 0.7, rise: 0.3, arch: 0.3, lump: 0.25, lobe: 0.85, flat: 0.42, fill: 0.95, hollow: 0.15, tiers: true, tint: [1.08, 1.0, 0.95] },
};

export interface Spec {
  form: Form; h: number; r: number; seed: number;
  /** Horizontal direction toward the path. */
  toward: V;
  /** Lowest height leaves may hang at (x, z), relative to the foot. */
  floor(x: number, z: number): number;
  atlas: AtlasInfo;
  fill?: number;
  scale?: number;
  /** Extra openness: smaller lobes and more sky gaps. */
  open?: number;
  /** Share of the crown held back on the side facing the path. */
  trim?: number;
  /** 0 to 1: a lopsided crown whose lobes differ in size and height and stand apart. */
  uneven?: number;
}

export interface Limb { pts: V[]; r0: number; r1: number; order: number; flare?: number }
export interface Card { o: V; dir: V; side: V; face: V; n: V; size: number; cell: number; flip: boolean; tone: V; group: number; lobe: number }
export interface Grown { limbs: Limb[]; cards: Card[]; habit: Habit; mid: V; ext: V; tips: V[]; lobes: V[]; girth: number; clear: number; h: number }

export function random(seed: number) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const UP: V = [0, 1, 0];
const along = (p: V[], t: number): V => { const f = Math.min(p.length - 1.0001, Math.max(0, t * (p.length - 1))), i = Math.floor(f); return mix(p[i], p[i + 1], f - i); };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function grow(S: Spec): Grown {
  const H = HABITS[S.form], R = random(S.seed), u = (a: number, b: number) => a + (b - a) * R();
  const gauss = () => (R() + R() + R() - 1.5) * 2;
  const gv = (k = 1): V => [gauss() * k, gauss() * k, gauss() * k];
  const limbs: Limb[] = [], cards: Card[] = [], tips: V[] = [];
  const { h, r } = S, W = r * 2, z = h / 12, open = S.open ?? 0, un = S.uneven ?? 0;
  const clear = Math.max(2.8, h * H.clear), fork = h * H.fork * u(0.9, 1.1), girth = h * H.girth * u(0.92, 1.1);
  const ch = h - clear, cy = clear + ch * 0.42;
  const ph = [0, 1, 2, 3].map(() => u(0, 6.3));
  const la = u(0, 6.3), ld = norm(add([Math.cos(la), 0, Math.sin(la)], S.toward, 0.8)), sd: V = [-ld[2], 0, ld[0]];
  const lean = mul(ld, (u(0.2, 0.6) + 0.7 * un) * z);
  // The crown sits a little back from the path, which keeps the view down it open.
  const mid: V = [lean[0] * 1.3 - S.toward[0] * r * 0.1 + sd[0] * r * 0.15 * un, cy, lean[2] * 1.3 - S.toward[2] * r * 0.1 + sd[2] * r * 0.15 * un];
  const ext: V = [W, ch * 1.15, W];

  const env = (d: V) => {
    const ry = d[1] > 0 ? (h - cy) * 0.97 : (cy - clear) * 1.15, rx = r * 0.97;
    const e = 1 / Math.sqrt((d[0] ** 2 + d[2] ** 2) / rx ** 2 + d[1] ** 2 / ry ** 2);
    const az = Math.atan2(d[2], d[0]), el = d[1];
    const l = Math.sin(2 * az + ph[0] + el * 2) * 0.5 + Math.sin(3 * az + ph[1] - el * 3) * 0.35 + Math.sin(5 * az + ph[2] + el * 5) * 0.25 + Math.sin(az + ph[3]) * 0.4;
    const toward = Math.max(0, (d[0] * S.toward[0] + d[2] * S.toward[2]));
    return e * (1 + H.lump * (1 + 0.6 * un) * l) * (1 - (S.trim ?? 0) * toward);
  };
  const curve = (a: V, b: V, bend: V, n: number, wob = 0.06): V[] => {
    const L = len(sub(b, a));
    const c1 = add(add(mix(a, b, 0.33), bend, L), gv(wob), L), c2 = add(add(mix(a, b, 0.7), bend, L * 0.6), gv(wob * 1.1), L);
    const out: V[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), s = 1 - t;
      out.push(add(add(add(mul(a, s * s * s), c1, 3 * s * s * t), c2, 3 * s * t * t), b, t * t * t));
    }
    return out;
  };
  const lift = (p: V, m = 0): V => { const f = S.floor(p[0], p[2]) + m; return p[1] < f ? [p[0], f, p[2]] : p; };

  // ---- trunks
  const stems: { pts: V[]; r: number; out: V }[] = [];
  const a0 = u(0, 6.3);
  const cap = H.tiers ? ch * 0.6 : 0.9 * Math.min(z, 1.3);
  for (let i = 0; i < H.stems; i++) {
    const a = a0 + (i / H.stems) * 6.283 + u(-0.35, 0.35), out: V = [Math.cos(a), 0, Math.sin(a)];
    const multi = H.stems > 1, spread = multi ? girth * (H.roots ? 0.7 : 1.2) : 0;
    const go = multi ? (H.roots ? 0.5 : r * u(0.14, 0.24)) : 0;
    const fy = fork * (multi ? u(0.85, 1.2) : 1), top = fy + cap;
    const bow = mul(add(mul(sd, 0.8), ld, 0.6), u(-0.1, 0.18) * z);
    const pts: V[] = [];
    const n = H.tiers ? 16 : 12;
    for (let k = 0; k <= n; k++) {
      const y = k === 0 ? -0.6 : ((k - 1) / (n - 1)) * top, t = Math.max(0, y) / fy;
      pts.push(add(add(add([0, y, 0], lean, Math.pow(t, 1.3) * (H.tiers ? 0.6 : 1)), bow, Math.sin(Math.PI * Math.min(t, 1.4) * 0.7)), out, spread + go * Math.pow(t, 1.2)));
    }
    const g = girth * (multi ? u(0.8, 1.1) : 1);
    limbs.push({ pts, r0: g, r1: g * (H.tiers ? 0.25 : 0.6), order: 0, flare: multi ? 0.3 : 0.5 });
    stems.push({ pts, r: g, out });
  }
  const onStem = (st: (typeof stems)[number], y: number): V => {
    const p = st.pts;
    for (let i = 1; i < p.length; i++) if (p[i][1] >= y) return mix(p[i - 1], p[i], clamp((y - p[i - 1][1]) / (p[i][1] - p[i - 1][1]), 0, 1));
    return p[p.length - 1];
  };

  // ---- limbs and the masses they carry
  interface Mass { c: V; k: number; lobe: number; root: V; tv: number; th: number }
  const masses: Mass[] = [], centres: V[] = [];
  const nL = H.limbs[0] + Math.floor(R() * (H.limbs[1] - H.limbs[0] + 1));
  const nB = Math.max(3, Math.round(28 / nL)), heavy = Math.floor(R() * nL);
  let az = u(0, 6.3);
  for (let i = 0; i < nL; i++) {
    az += ((2 * Math.PI) / nL) * u(0.7, 1.3) + (H.tiers ? 1.6 : 0);
    const out: V = [Math.cos(az), 0, Math.sin(az)];
    let st = stems[0];
    for (const s of stems) if (dot(s.out, out) > dot(st.out, out)) st = s;
    const stTop = st.pts[st.pts.length - 1][1] - cap;
    const lead = !H.tiers && i === nL - 1 && H.stems === 1;
    const big = i === heavy ? 1.2 + 0.25 * un : u(0.8, 1.05) - un * 0.25 * ((i * 0.618) % 1);
    let y: number, lc: V;
    if (H.tiers) {
      const t = i / (nL - 1);
      y = fork + t * ch * 0.55;
      lc = add([mid[0], clear + ch * (0.15 + 0.75 * t) + u(-0.3, 0.3), mid[2]], out, r * (0.68 - 0.35 * t) * big);
    } else {
      y = Math.max(stTop + 0.3 - u(0.5, 1.0) * z * (1 - i / Math.max(1, nL - 1)), stTop * 0.65);
      const q = lead ? u(0.1, 0.25) + 0.15 * un : H.spread * u(0.9, 1.1) * (0.85 + 0.15 * big) * (1 + 0.15 * un);
      const e = env(norm([out[0], 0.1, out[2]]));
      lc = add([mid[0], clear + ch * (lead ? 0.72 + 0.1 * un : H.rise + u(-0.12, 0.15) * (1 + 1.2 * un) - (i === heavy ? 0.12 * un : 0)), mid[2]], out, e * q);
    }
    lc = lift(lc, 1.2);
    const a = onStem(st, y);
    const lr = 0.24 * big * H.lobe * (4 / nL) ** 0.3 * (1 - 0.25 * open);
    const rr = st.r * (H.stems > 1 ? u(0.62, 0.78) : u(0.52, 0.68)) * (4 / nL) ** 0.4 * (H.tiers ? 0.8 : 1);
    const pts = curve(a, mix(a, lc, 0.88), add([0, u(0.06, 0.14) + 0.14 * H.arch, 0], gv(0.05)), 11);
    limbs.push({ pts, r0: rr, r1: rr * 0.28, order: 1 });
    tips.push(along(pts, 0.75));
    centres.push(lc);
    const tv = gauss() * 0.8, th = gauss() * 0.8;
    masses.push({ c: lc, k: lr * 0.8, lobe: i, root: pts[9], tv, th });
    const d = norm(sub(lc, a));
    for (let j = 0; j < nB; j++) {
      const s0 = along(pts, u(0.5, 0.95));
      const g = gv();
      const ed = norm(add([g[0], g[1] * 0.7 * H.flat + 0.25, g[2]], d, 0.7));
      const reach = lr * u(0.6, 1.05) * (1 + 0.3 * open);
      let e: V = [lc[0] + ed[0] * reach * ext[0], lc[1] + ed[1] * reach * ext[1] * (H.tiers ? 0.5 : 1), lc[2] + ed[2] * reach * ext[2]];
      e[1] = Math.max(e[1], clear + 0.9 * z);
      e = lift(e, 0.8);
      const q = curve(s0, e, [0, 0.12, 0], 6);
      limbs.push({ pts: q, r0: rr * 0.42, r1: 0.03 * z, order: 2 });
      masses.push({ c: e, k: u(0.1, 0.16) * big * (1 - 0.2 * open), lobe: i, root: q[4], tv: tv + gauss() * 0.6, th: th + gauss() * 0.6 });
    }
    if (H.roots) {
      // Aerial roots hang from the limbs; the oldest have thickened into props.
      for (let q = 0; q < 5; q++) {
        const p = along(pts, u(0.4, 0.85)), prop = q === 0 && i % 2 === 0 && S.floor(p[0], p[2]) < 0;
        const drop = prop ? p[1] + 0.3 : Math.min(u(1.2, 3.2), p[1] - Math.max(2.8, S.floor(p[0], p[2])));
        if (drop < 0.8) continue;
        const end: V = [p[0] + u(-0.2, 0.2), p[1] - drop, p[2] + u(-0.2, 0.2)];
        limbs.push({ pts: curve(p, end, [0, 0, 0], 5, 0.03), r0: prop ? 0.13 : 0.03, r1: prop ? 0.16 : 0.012, order: prop ? 2 : 3 });
      }
    }
  }

  // ---- foliage
  const size = clamp(Math.max(W, ch) * 0.2, 1.8, 3.2) * (S.scale ?? 1);
  const area = (W * W + 2 * W * ch) / 3;
  const cover = 0.38 / S.atlas.cover[H.fam];
  const n = Math.round(clamp(((190 * (area / 110)) / (size / 3.6) ** 2) * H.fill * cover * (S.fill ?? 1), 80, 1100));
  const wts: number[] = [];
  let tot = 0;
  for (const m of masses) wts.push((tot += m.k * m.k));
  const holes: V[] = [];
  for (let i = 0; i < 5 + Math.round(open * 4); i++) { const t = u(0, 6.28), hd = norm([Math.cos(t), u(-0.3, 0.5), Math.sin(t)]); holes.push(add(mid, hd, env(hd) * 0.8)); }
  const hs = 0.17 + 0.05 * open + 0.04 * un;
  const angs = S.atlas.ang.map((a) => (a * Math.PI) / 180);

  for (let i = 0; i < n; i++) {
    const pick = R() * tot;
    let mi = 0;
    while (mi < wts.length - 1 && wts[mi] < pick) mi++;
    const m = masses[mi], d = norm(gv()), k = m.k * Math.pow(u(0.3, 1), 0.6);
    let p: V = [m.c[0] + d[0] * k * ext[0], m.c[1] + d[1] * k * ext[1] * H.flat, m.c[2] + d[2] * k * ext[2]];
    const rel = sub(p, mid), dist = len(rel), lim = env(norm(rel)) * (1.08 + 0.15 * un) - size * 0.25;
    if (dist > lim) p = add(mid, rel, lim / dist);
    // Foliage near the fork sits higher, which leaves the limbs in view.
    const inner = clamp(1.4 - Math.hypot(p[0] - mid[0], p[2] - mid[2]) / (W * (0.3 + 0.1 * open)), 0, 1);
    p[1] = Math.max(p[1], clear + size * 0.3 + inner * ch * (H.hollow + 0.12 * open) + u(0, 1.2) * z);
    for (const hc of holes) {
      const q: V = [(p[0] - hc[0]) / (ext[0] * hs), (p[1] - hc[1]) / (ext[1] * hs), (p[2] - hc[2]) / (ext[2] * hs)], l = len(q) + 1e-6;
      if (l < 1) p = [hc[0] + (q[0] / l) * ext[0] * hs, hc[1] + (q[1] / l) * ext[1] * hs, hc[2] + (q[2] / l) * ext[2] * hs];
    }
    const f = S.floor(p[0], p[2]);
    if (f > 0 && p[1] < f + size * 0.4) { if (f + size * 0.4 - p[1] > 2.5) continue; p[1] = f + size * 0.4; }
    if (i % 5 === 0 && len(sub(p, m.root)) > 0.4) limbs.push({ pts: [m.root, add(mix(m.root, p, 0.5), UP, 0.1), p], r0: 0.035 * z, r1: 0.012 * z, order: 3 });

    const out = norm([rel[0] / ext[0], rel[1] / ext[1], rel[2] / ext[2]]);
    const nrm = norm(add(add(add(mul(out, 0.55), norm(sub(p, centres[m.lobe])), 0.35), norm(sub(p, m.c)), 0.2), gv(0.08)));
    // Mostly upright sections in varied headings, so some always face the viewer.
    const hd = Math.atan2(out[2], out[0]) + u(-1.4, 1.4), tilt = u(-0.25, 0.65);
    const face: V = [Math.cos(hd) * Math.cos(tilt), Math.sin(tilt), Math.sin(hd) * Math.cos(tilt)];
    const side = norm(cross(UP, face)), dir = cross(face, side);
    const ox = dot(nrm, side), oy = dot(nrm, dir) + 0.15, want = Math.atan2(oy, Math.abs(ox));
    let cell = 0;
    angs.forEach((a, j) => { if (Math.abs(a - want) < Math.abs(angs[cell] - want)) cell = j; });
    if (R() < 0.5) cell = clamp(cell + Math.floor(R() * 3) - 1, 0, angs.length - 1);
    const tv = m.tv * 0.6 + gauss() * 0.6, th = m.th * 0.6 + gauss() * 0.6, v = 1 + 0.13 * tv;
    cards.push({ o: p, dir, side, face, n: nrm, size: size * u(0.8, 1.2), cell, flip: ox < 0, tone: [H.tint[0] * v * (1 + 0.07 * th), H.tint[1] * v, H.tint[2] * v * (1 - 0.08 * th)], group: mi, lobe: m.lobe });
  }
  return { limbs, cards, habit: H, mid, ext, tips, lobes: centres, girth, clear, h };
}
