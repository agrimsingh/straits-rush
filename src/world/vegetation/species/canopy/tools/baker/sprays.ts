// Botanical spray recipes baked into the foliage atlases.
import { Rng, add, cross, len, madd, mix, norm, sub, type V3 } from '../../../../core/build';
import { Mesh3, along, flower, frame, jitter, leaf, path, spin, tilt, twig, type LeafShape } from './leaves';

const Z: V3 = [0, 0, 1];

interface Ctx { m: Mesh3; r: Rng; px: number; minR: number; scale: number; tone?: V3 }

interface Recipe {
  col: V3;
  young: V3;
  old: V3;
  oldP: number;
  bark: V3;
  /** Length of one leafy unit (compound leaf or shoot). */
  unit: number;
  spread: number; // angle of units off the twig
  /** How strongly units lie in the card plane. */
  flat: number;
  gravity: number;
  leafFn: (c: Ctx, at: V3, dir: V3, face: V3, L: number, fresh: number, rc: Recipe) => void;
}

function colour(c: Ctx, rc: Recipe, fresh: number): V3 {
  const r = c.r;
  if (r.chance(rc.oldP)) return jitter(mix(rc.old, rc.col, r.range(0, 0.5)), r, 0.15, 0.08);
  const f = Math.max(0, Math.min(1, fresh + r.gauss() * 0.15));
  const q = jitter(mix(rc.col, rc.young, f), r, 0.2, 0.1), t = c.tone;
  return t ? [q[0] * t[0], q[1] * t[1], q[2] * t[2]] : q;
}

const side = (d: V3, face: V3, ang: number): V3 => spin(d, face, ang);

/** Pinnate compound leaf. */
function pinnate(sh: LeafShape, pairs: number, opts: { opp?: boolean; terminal?: boolean; grow?: number; ang?: number; rachis?: V3; start?: number; droop?: number }) {
  return (c: Ctx, at: V3, dir: V3, face: V3, L: number, fresh: number, rc: Recipe) => {
    const { m, r, px } = c;
    const pts = path(at, dir, L, [0, -(opts.droop ?? 0.1), -0.15], r, 5, 0.05);
    twig(m, pts, L * 0.008, L * 0.004, opts.rachis ?? [0.06, 0.08, 0.03], c.minR * 0.7);
    const count = pairs * 2;
    const base = colour(c, rc, fresh);
    for (let i = 0; i < count; i++) {
      const k = opts.opp ? Math.floor(i / 2) / Math.max(1, pairs - 1) : i / (count - 1);
      const t = (opts.start ?? 0.2) + k * ((opts.terminal ? 0.88 : 0.97) - (opts.start ?? 0.2));
      const [p, d] = along(pts, t);
      const sgn = i % 2 ? 1 : -1;
      const ld = tilt(side(d, face, sgn * (opts.ang ?? 1.0) * (1 - 0.35 * k)), r, 0.22);
      const ll = sh.len * c.scale * (1 - (opts.grow ?? 0) * 0.5 + (opts.grow ?? 0) * k) * r.range(0.88, 1.12);
      leaf(m, p, ld, tilt(face, r, 0.35), ll, sh, jitter(base, r, 0.08, 0.04), r, px);
    }
    if (opts.terminal) {
      const [p, d] = along(pts, 0.99);
      leaf(m, p, tilt(d, r, 0.15), tilt(face, r, 0.3), sh.len * c.scale * (1 + (opts.grow ?? 0) * 0.5), sh, base, r, px);
    }
  };
}

function bipinnate(inner: ReturnType<typeof pinnate>, pairs: number, pinnaLen: number) {
  return (c: Ctx, at: V3, dir: V3, face: V3, L: number, fresh: number, rc: Recipe) => {
    const { m, r } = c;
    const pts = path(at, dir, L, [0, -0.05, -0.12], r, 5, 0.04);
    twig(m, pts, L * 0.01, L * 0.005, [0.07, 0.08, 0.03], c.minR * 0.8);
    const f = fresh + r.gauss() * 0.15;
    for (let i = 0; i < pairs; i++) {
      const k = i / (pairs - 1);
      const [p, d] = along(pts, 0.3 + 0.7 * k);
      for (const s of [-1, 1]) inner(c, p, tilt(side(d, face, s * (1.05 - 0.45 * k)), r, 0.15), tilt(face, r, 0.2), pinnaLen * c.scale * (0.6 + 0.5 * k), f, rc);
    }
  };
}

/** Shoot of simple leaves. */
function shoot(sh: LeafShape, n: number, opts: { opp?: boolean; rosette?: boolean; petiole?: number; ang?: number }) {
  return (c: Ctx, at: V3, dir: V3, face: V3, L: number, fresh: number, rc: Recipe) => {
    const { m, r, px } = c;
    const pts = path(at, dir, L, [0, -0.1, 0], r, 5, 0.08);
    twig(m, pts, 0.005, 0.0025, rc.bark, c.minR);
    const off = r.range(0, 6.28);
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      if (opts.rosette) {
        const [p, d] = along(pts, 0.85 + 0.15 * k);
        let ld = side(d, face, off + i * 2.4 * 1.0 + r.gauss() * 0.2);
        ld = norm(madd(ld, face, r.range(-0.1, 0.5) + k * 0.4));
        leaf(m, p, ld, tilt(madd(face, ld, 0.2), r, 0.3), sh.len * c.scale * (1.1 - 0.35 * k) * r.range(0.85, 1.15), sh, colour(c, rc, fresh + k * 0.3 - 0.15), r, px);
      } else {
        const cnt = opts.opp ? 2 : 1;
        const kk = opts.opp ? Math.round(k * n) / n : k;
        const [p, d] = along(pts, 0.15 + 0.83 * kk);
        for (let j = 0; j < cnt; j++) {
          const sgn = (opts.opp ? j : i) % 2 ? 1 : -1;
          let ld = side(d, face, sgn * (opts.ang ?? 0.9) * (1 - 0.4 * k) * r.range(0.8, 1.2));
          ld = norm(madd(tilt(ld, r, 0.3), face, (i % 3 === 0 ? 0.5 : 0) - 0.1));
          let q = p;
          if (opts.petiole) { q = madd(p, ld, opts.petiole); twig(m, [p, q], 0.0015, 0.0012, [0.07, 0.09, 0.03], c.minR * 0.6); }
          leaf(m, q, ld, tilt(face, r, 0.4), sh.len * c.scale * r.range(0.85, 1.15) * (1.05 - 0.2 * k), sh, colour(c, rc, fresh + (k - 0.5) * 0.4), r, px);
        }
      }
    }
  };
}

const S = (len: number, wid: number, peak = 0.42, tip = 1.1, base = 0.7, o: Partial<LeafShape> = {}): LeafShape => ({ len, wid, peak, tip, base, veins: 8, ...o });

export const RECIPES: Record<string, Recipe> = {
  'rain-tree': {
    col: [0.042, 0.085, 0.03], young: [0.062, 0.115, 0.032], old: [0.14, 0.12, 0.035], oldP: 0.003,
    bark: [0.07, 0.062, 0.052], unit: 0.24, spread: 0.95, flat: 0.7, gravity: 0.1,
    leafFn: bipinnate(pinnate(S(0.025, 0.55, 0.58, 0.9, 0.8, { asym: 0.25, veins: 4, cup: 0.12, bend: 0.2, trans: 0.8 }), 6, { opp: true, grow: 0.4, ang: 1.0, start: 0.12 }), 4, 0.11),
  },
  angsana: {
    col: [0.046, 0.088, 0.027], young: [0.09, 0.14, 0.032], old: [0.16, 0.14, 0.035], oldP: 0.01,
    bark: [0.09, 0.078, 0.066], unit: 0.27, spread: 0.75, flat: 0.45, gravity: -0.9,
    leafFn: pinnate(S(0.085, 0.52, 0.45, 1.2, 0.75, { cup: 0.25, bend: 0.3, veins: 7 }), 4, { terminal: true, grow: 0.3, ang: 0.85, droop: -0.1 }),
  },
  tembusu: {
    col: [0.056, 0.1, 0.03], young: [0.1, 0.16, 0.035], old: [0.17, 0.15, 0.035], oldP: 0.012,
    bark: [0.07, 0.058, 0.048], unit: 0.2, spread: 0.85, flat: 0.35, gravity: 0.0,
    leafFn: shoot(S(0.09, 0.32, 0.55, 1.3, 1.0, { cup: 0.35, bend: 0.4, veins: 7 }), 5, { opp: true, petiole: 0.012, ang: 0.85 }),
  },
  'yellow-flame': {
    col: [0.042, 0.082, 0.027], young: [0.08, 0.13, 0.03], old: [0.16, 0.11, 0.03], oldP: 0.008,
    bark: [0.09, 0.06, 0.04], unit: 0.3, spread: 0.95, flat: 0.6, gravity: 0.1,
    leafFn: bipinnate(pinnate(S(0.019, 0.42, 0.5, 0.7, 0.6, { veins: 2, cup: 0.1, bend: 0.15, trans: 0.85 }), 9, { opp: true, grow: -0.1, ang: 1.1, start: 0.1, rachis: [0.09, 0.06, 0.03] }), 7, 0.1),
  },
  'sea-almond': {
    col: [0.044, 0.086, 0.026], young: [0.09, 0.14, 0.032], old: [0.26, 0.05, 0.022], oldP: 0.045,
    bark: [0.09, 0.075, 0.06], unit: 0.16, spread: 0.9, flat: 0.55, gravity: 0.1,
    leafFn: shoot(S(0.2, 0.5, 0.66, 0.7, 1.2, { cup: 0.2, bend: 0.3, veins: 9, wave: 0.12, trans: 0.6 }), 7, { rosette: true }),
  },
  mahogany: {
    col: [0.04, 0.076, 0.03], young: [0.075, 0.12, 0.035], old: [0.16, 0.13, 0.04], oldP: 0.012,
    bark: [0.1, 0.09, 0.08], unit: 0.22, spread: 1.0, flat: 0.4, gravity: 0.0,
    leafFn: pinnate(S(0.085, 0.45, 0.48, 1.0, 0.7, { cup: 0.3, bend: 0.35, veins: 9, wave: 0.1, trans: 0.6 }), 4, { opp: true, ang: 0.9 }),
  },
};

function flowersFor(kind: string, amount: number) {
  return (c: Ctx, tip: V3, dir: V3) => {
    const { m, r, px } = c;
    if (!r.chance(amount)) return;
    if (kind === 'yellow-flame') {
      const pts = path(tip, norm(mix(dir, [0, 0, 1], 0.3)), 0.28 * c.scale, [0, 0, 0], r, 4);
      twig(m, pts, 0.004, 0.002, [0.13, 0.07, 0.03], c.minR);
      for (let i = 0; i < 26; i++) {
        const [p] = along(pts, r.range(0.15, 1));
        const o = tilt(Z, r, 0.9);
        flower(m, madd(p, tilt(dir, r, 1.5), r.range(0.01, 0.06)), o, 0.017 * c.scale, [0.55, 0.36, 0.025], r, px, 5);
      }
    }
  };
}

export interface SprayOpts { size: [number, number]; lod?: boolean; fill?: number; flowers?: number; seed: string; hang?: boolean; px: number }

/** Estimate leaf area of one unit by building a sample. */
const areaCache = new Map<string, [number, number]>();
function unitMetrics(name: string, rc: Recipe, k: number): [number, number] {
  const key = name + k;
  let v = areaCache.get(key);
  if (!v) {
    const m = new Mesh3();
    const c: Ctx = { m, r: new Rng(1), px: 200, minR: 0.001, scale: k };
    rc.leafFn(c, [0, 0, 0], [0, 1, 0], Z, rc.unit * k, 0.2, rc);
    let area = 0, ext = 0;
    const P = (i: number): V3 => [m.v[i * 16], m.v[i * 16 + 1], m.v[i * 16 + 2]];
    for (let i = 0; i < m.i.length; i += 3) { const a = P(m.i[i]); area += len(cross(sub(P(m.i[i + 1]), a), sub(P(m.i[i + 2]), a))) / 2; }
    for (let i = 0; i < m.n; i++) ext = Math.max(ext, Math.hypot(m.v[i * 16], m.v[i * 16 + 1]));
    areaCache.set(key, (v = [area, ext]));
  }
  return v;
}

/**
 * Grow a branchlet filling the cell. The pivot sits at bottom centre and growth goes toward +Y.
 * Sub-clumps are sampled in a lumpy envelope and connected back to the pivot by twigs.
 */
export function spray(name: string, o: SprayOpts): Mesh3 {
  const rc = RECIPES[name];
  const r = new Rng(o.seed), m = new Mesh3();
  const [W, H] = o.size;
  const k = o.lod ? Math.min(1.6, 0.9 + H * 0.2) : 1.0;
  const ctx: Ctx = { m, r, px: o.px, minR: (o.lod ? 0.3 : 0.4) / o.px, scale: k };
  const [area, ext0] = unitMetrics(name, rc, k);
  const ext = ext0 * 0.85;
  const extra = o.flowers ? flowersFor(name, o.flowers) : null;
  const y0 = o.lod ? ext * 0.7 : ext * 0.8, y1 = H - ext * 0.8;
  const rx = W / 2 - ext * 0.8, ry = (y1 - y0) / 2, cy = (y0 + y1) / 2;
  const ph = [r.range(0, 6), r.range(0, 6), r.range(0, 6)];
  const env = (x: number, y: number) => {
    const u = x / rx, v = (y - cy) / ry;
    // Hanging sprays taper toward the tip; others narrow toward the stalk.
    const taper = o.lod ? 1 : o.hang ? 1 - Math.max(0, v) * 0.55 : 1 - Math.max(0, -v) * 0.3;
    const a = Math.atan2(v, u);
    const lumpK = o.lod ? 1.5 : 1.25;
    const l = 0.8 + lumpK * (0.12 * Math.sin(3 * a + ph[0]) + 0.1 * Math.sin(5 * a + ph[1]) + 0.07 * Math.sin(9 * a + ph[2]));
    return Math.hypot(u / taper, v) / Math.min(1.08, l);
  };
  if (name !== 'rain-tree' && name !== 'yellow-flame') {
    const density = (o.lod ? 5.5 : 4.2) * (o.fill ?? 1);
    const units = Math.round((Math.PI * (rx + ext * 0.5) * (ry + ext * 0.5) * density) / area);
    const perShoot = Math.max(3, Math.min(14, Math.round(units / 45)));
    const shoots = Math.max(4, Math.round(units / perShoot));
    const shootLen = Math.max(0.12, Math.min(0.5, H * 0.22));
    // Main limbs.
    const nMain = o.lod ? 6 : 3;
    const mains: V3[][] = [];
    const root: V3 = [0, o.lod ? y0 + ry * 0.5 : y0 * 0.8, -0.08];
    for (let i = 0; i < nMain; i++) {
      const a = o.lod ? (i / nMain) * Math.PI * 2 + r.range(-0.3, 0.3) : Math.PI / 2 + [0, -1, 1][i] * r.range(0.9, 1.5) + r.gauss() * 0.15;
      const end: V3 = [Math.cos(a) * rx * 0.8, cy + Math.sin(a) * ry * 0.8, r.gauss() * 0.06 * W];
      const st: V3 = o.lod || i === 0 ? root : mains[0][i];
      const bow = r.gauss() * 0.08 * W;
      const pts: V3[] = [];
      for (let j = 0; j <= 6; j++) {
        const t = j / 6, q = mix(st, end, t);
        pts.push([q[0] + bow * Math.sin(t * 3.14) + (j % 6 ? r.gauss() * 0.01 * W : 0), q[1] + (j % 6 ? r.gauss() * 0.01 * W : 0), q[2]]);
      }
      mains.push(pts);
      twig(m, pts, Math.min(0.01, 0.005 * H) * (i && !o.lod ? 0.65 : 1), 0.0025, mix(rc.bark, rc.col, 0.25), ctx.minR);
    }
    const curve = (a: V3, b: V3, d0: V3): V3[] => {
      const L = len(sub(b, a)), c1 = madd(a, d0, L * 0.4);
      return [0, 0.33, 0.66, 1].map((t) => mix(mix(a, c1, t), mix(c1, b, t), t));
    };
    // A few holes keep the mass porous.
    const holes: V3[] = Array.from({ length: Math.round(6 + H * 3) }, () => [r.range(-1, 1) * rx, cy + r.range(-1, 1) * ry, r.range(0.14, 0.24) * Math.min(rx, 1.4)]);
    const pts: V3[] = [];
    for (let tries = 0; pts.length < shoots && tries < shoots * 30; tries++) {
      const x = r.range(-1.15, 1.15) * rx, y = cy + r.range(-1.15, 1.15) * ry;
      const e = env(x, y);
      if (e > 1.12 || (e > 0.85 && r.chance(0.5))) continue;
      if (holes.some((h) => Math.hypot(h[0] - x, h[1] - y) < h[2])) continue;
      pts.push([x, y, (r.range(-1, 1) * 0.5 + 0.5 * (1 - e)) * 0.14 * W]);
    }
    const gdir = o.hang ? 1 : -1;
    for (const tip of pts) {
      let best: V3 = root, bd = Infinity;
      for (const mn of mains) for (let j = 1; j < 7; j++) {
        const q = mn[j], d0 = len(sub(q, tip)), d = d0 + Math.max(0, len(sub(q, root)) - len(sub(tip, root)) + 0.1) * 2;
        if (d < bd && d0 > 0.02) { bd = d; best = q; }
      }
      const out = norm([tip[0] - best[0] + tip[0] * 0.3, tip[1] - best[1] + (tip[1] - root[1]) * 0.3, (tip[2] - best[2]) * 0.5]);
      const stalk = curve(best, tip, norm(mix(out, [tip[0], 0.5, 0], 0.3)));
      twig(m, stalk, 0.004 * Math.sqrt(H), 0.002, mix(rc.bark, rc.col, 0.35), ctx.minR);
      const e = env(tip[0], tip[1]);
      const fresh = 0.02 + e * 0.22 + (tip[2] / (0.14 * W)) * 0.15 + r.gauss() * 0.1;
      const n = Math.max(1, Math.round(perShoot * r.range(0.6, 1.4) * (e > 0.7 ? 1.1 - (e - 0.7) * 2.4 : 1.25)));
      for (let i = 0; i < n; i++) {
        const [p0, d] = along(stalk, r.range(0.45, 1));
        const p: V3 = [p0[0] + r.gauss() * shootLen * 0.25, p0[1] + r.gauss() * shootLen * 0.25, p0[2] + r.gauss() * 0.04];
        let dir = side(d, Z, (i % 2 ? 1 : -1) * rc.spread * 1.4 * r.range(0.2, 1.3));
        dir = norm([dir[0] + r.gauss() * 0.3, dir[1] + Math.abs(rc.gravity) * gdir * 0.9 + (rc.gravity > 0 ? 0.1 : 0), r.gauss() * (1 - rc.flat) * 0.8]);
        const back = env(p[0] + dir[0] * ext * 0.6, p[1] + dir[1] * ext * 0.6);
        if (back > 1.3) dir = norm([dir[0] - (tip[0] / rx), dir[1] - (tip[1] - cy) / ry, dir[2]]);
        const face = norm([r.gauss() * (1.0 - rc.flat), r.gauss() * (1.0 - rc.flat) + 0.1, 1]);
        rc.leafFn(ctx, p, dir, face, rc.unit * k * r.range(0.85, 1.12), fresh, rc);
      }
      if (extra && e > 0.45) extra(ctx, [tip[0], tip[1], tip[2] + 0.08], out);
    }
    return m;
  }
  // Foliage sits in separate tufts with air between them, so cards never read as solid plates.
  const tuftR = Math.min(rx * 0.8, Math.sqrt(rx * ry) * (o.lod ? 0.28 : 0.34));
  const tufts: V3[] = [[r.gauss() * rx * 0.15, cy + r.gauss() * ry * 0.15, 0.1 * W]];
  const nT = Math.round(((name === 'rain-tree' ? 1.9 : 2.4) * rx * ry) / (tuftR * tuftR));
  for (let t = 0; t < 3000 && tufts.length < nT; t++) {
    const x = r.range(-1.05, 1.05) * rx, y = cy + r.range(-1.05, 1.05) * ry, e = env(x, y);
    if (e > 0.98) continue;
    if (tufts.some((q) => Math.hypot(q[0] - x, q[1] - y) < tuftR * (name === 'rain-tree' ? 1.75 : 1.55) * (t > 1500 ? 0.9 : 1))) continue;
    tufts.push([x, y, (r.range(-1, 1) * 0.6 + 0.4 * (1 - e)) * 0.1 * W]);
  }
  const density = (o.lod ? 6 : 5) * (o.fill ?? 1);
  const gdir = o.hang ? 1 : -1;
  for (const tf of tufts) {
    const out = norm([tf[0], tf[1] - (o.lod ? cy : cy - ry * 0.7) + 0.01, 0]);
    const tr = tuftR * r.range(0.85, 1.2);
    const e = env(tf[0], tf[1]);
    const fresh = 0.05 + e * 0.2 + r.gauss() * 0.12;
    ctx.tone = jitter([1, 1, 1], r, 0.18, 0.07);
    const n = Math.max(2, Math.round((Math.PI * tr * tr * density) / area * r.range(0.8, 1.2)));
    const lean = Math.abs(rc.gravity) * gdir;
    for (let i = 0; i < n; i++) {
      // Radiate from the tuft base over a shallow dome; a few strays fray the edge.
      const stray = r.chance(0.14);
      const a = r.range(0, 6.283), d = stray ? r.range(1.0, 1.4) : Math.sqrt(r.next()) * 0.9;
      const ux = Math.cos(a) * d, uy = Math.sin(a) * d;
      const dome = Math.sqrt(Math.max(0, 1 - Math.min(1, d * d)));
      if (stray && env(tf[0] + ux * tr, tf[1] + uy * tr) > 1.2) continue;
      const dir = norm([ux + out[0] * (stray ? 1.2 : 0.6) + r.gauss() * 0.3, uy + out[1] * (stray ? 1.2 : 0.6) + lean * 1.1 + r.gauss() * 0.3, 0.25 * dome - 0.35 * d + r.gauss() * (1 - rc.flat) * 0.5]);
      const c: V3 = [tf[0] + ux * tr, tf[1] + uy * tr, tf[2] + (dome - 0.5) * tr * 0.6 + r.gauss() * tr * 0.15];
      const face = norm([ux * 0.9 + (tf[0] / rx) * 0.35 + r.gauss() * (1.0 - rc.flat), uy * 0.9 + ((tf[1] - cy) / ry) * 0.35 + r.gauss() * (1.0 - rc.flat), 1]);
      rc.leafFn(ctx, madd(c, dir, -ext * 0.55), dir, face, rc.unit * k * r.range(0.85, 1.12), fresh + dome * 0.12, rc);
    }
    ctx.tone = undefined;
    if (extra && e > 0.35) for (let i = 0; i < Math.max(1, Math.round(n / 10)); i++) extra(ctx, [tf[0] + r.gauss() * tr * 0.4, tf[1] + r.gauss() * tr * 0.4, tf[2] + tr * 0.3], out);
  }
  return m;
}

// ---------------------------------------------------------------- epiphytes

const FERN: V3 = [0.075, 0.14, 0.03];

export function nestFrond(o: SprayOpts): Mesh3 {
  const m = new Mesh3();
  const L = o.size[1] * 0.97;
  const sh = S(L, 0.2, 0.6, 1.2, 0.9, { veins: 60, wave: 0.25, cup: 0.3, bend: 0, trans: 0.9 });
  // A single blade drawn as a grid so its length and placement are exact.
  const segs = 40, cols = 6;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs;
    const w = (t < 0.62 ? Math.pow(Math.sin((t / 0.62) * 1.5708), 0.9) : Math.pow(Math.max(0, Math.cos(((t - 0.62) / 0.38) * 1.5708)), 1.25));
    const W = o.size[0] * 0.44 * Math.max(0.02, w) * (1 + 0.04 * Math.sin(t * 50));
    for (let k = 0; k <= cols; k++) {
      const s = (k / cols) * 2 - 1;
      const n = norm([-s * 0.3, Math.sin(t * 50) * 0.35 * Math.abs(s), 1]);
      m.push([s * W, 0.01 + t * L, Math.abs(s) * 0.02], n, s, t, mix([0.05, 0.09, 0.025], FERN, Math.min(1, t * 2)), [sh.trans!, 1, 70, 0.4, 0.2]);
    }
    if (j > 0) for (let k = 0; k < cols; k++) { const a = (j - 1) * (cols + 1) + k; m.quad(a, a + 1, a + cols + 2, a + cols + 1); }
  }
  twig(m, [[0, 0.005, 0.01], [0, L * 0.5, 0.01], [0, L, 0.01]], 0.007, 0.001, [0.05, 0.035, 0.025]);
  return m;
}

/** Whole bird's nest fern seen from the side. */
export function nestRosette(o: SprayOpts): Mesh3 {
  const r = new Rng(o.seed), m = new Mesh3();
  const [W, H] = o.size;
  const sh = S(1, 0.2, 0.6, 1.2, 0.9, { veins: 50, wave: 0.06, cup: 0.25, bend: 0.5, trans: 0.9 });
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, e = r.range(0.35, 1.45);
    const d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e) * 0.5];
    const L = (1.05 - (1.45 - e) * 0.3) * H * 0.95 * r.range(0.85, 1.05);
    const up: V3 = [-Math.cos(a) * Math.sin(e), Math.cos(e), 0.6];
    leaf(m, [r.gauss() * 0.03, H * 0.08, r.gauss() * 0.03], norm(d), norm(up), Math.min(L, W * 0.62 + e * 0.3), sh, jitter(FERN, r, 0.15, 0.06), r, o.px);
  }
  // root ball
  for (let i = 0; i < Math.round(14 + 30 * W); i++) leaf(m, [r.gauss() * 0.05, H * 0.08, 0], norm([r.gauss(), r.gauss() - 0.2, 0.3]), Z, r.range(0.08, 0.16), S(0.1, 0.7, 0.5, 0.8, 0.8, { veins: 3, trans: 0.05 }), jitter([0.05, 0.035, 0.022], r), r, o.px);
  return m;
}

function forked(m: Mesh3, r: Rng, at: V3, dir: V3, L: number, w: number, depth: number, col: V3, pull: V3, px: number, flatness = 0.3) {
  const pts = path(at, dir, L, pull, r, 5, 0.2);
  const b0 = m.n, twist = r.range(0, 3);
  for (let j = 0; j < pts.length; j++) {
    const d = norm(sub(pts[Math.min(j + 1, 5)], pts[Math.max(j - 1, 0)]));
    const [sd0] = frame(d, norm([Math.sin(twist + j * 0.4) * (1 - flatness), 0, 1]));
    const nn = norm(cross(sd0, d));
    const ww = w * (j === 5 && depth === 0 ? 0.2 : 1 - j * 0.04);
    for (const s of [-1, 0, 1]) m.push(madd(pts[j], sd0, s * ww * 0.5), norm(madd(nn, sd0, s * 0.25)), s, j / 5, col, [0.5, 1, 14, 0.3, 0.12]);
    if (j > 0) for (let k = 0; k < 2; k++) { const a = b0 + (j - 1) * 3 + k; m.quad(a, a + 1, a + 4, a + 3); }
  }
  if (depth > 0) {
    const d = along(pts, 0.99)[1];
    const sp = r.range(0.2, 0.5);
    for (const s of [-1, 1]) forked(m, r, pts[5], tilt(side(d, Z, s * sp), r, 0.2), L * r.range(0.9, 1.3), w * 0.85, depth - 1, jitter(col, r, 0.06, 0.03), pull, px, flatness);
  }
}

/** Staghorn clump, hanging toward +Y from the pivot (built mirrored below). */
export function staghorn(o: SprayOpts): Mesh3 {
  const r = new Rng(o.seed), m = new Mesh3();
  const [W, H] = o.size;
  const col: V3 = [0.075, 0.135, 0.035];
  // Hanging antler fronds: grow +Y (later hung downward).
  for (let i = 0; i < Math.max(3, Math.round(6 * W)); i++) {
    const x = r.range(-0.35, 0.35) * W;
    forked(m, r, [x * 0.5, H * 0.12, r.range(0, 0.2)], norm([x * 1.6, 0.7, r.gauss() * 0.3]), H * 0.17, 0.08 * Math.min(1, W), 3, jitter(col, r, 0.15, 0.06), [-x * 0.8, 0.6, 0], o.px, 0.2);
  }
  // Shield fronds around the attachment.
  for (let i = 0; i < 16; i++) {
    const a = r.range(-1.5, 1.5);
    leaf(m, [r.gauss() * 0.06, H * 0.1, -0.1 + i * 0.01], norm([Math.sin(a), Math.cos(a) * 0.6 - 0.1, 0.3]), tilt(Z, r, 0.5), r.range(0.2, 0.3) * Math.min(1, W),
      S(0.3, 0.75, 0.5, 0.7, 0.7, { veins: 12, trans: i % 2 ? 0.1 : 0.5, cup: 0.4 }), jitter(i % 2 ? [0.16, 0.1, 0.05] : [0.1, 0.14, 0.06], r), r, o.px);
  }
  return m;
}

/** Low creeping mat of dragon's scale and pyrrosia along a limb (limb runs along X at the bottom). */
export function fernMat(o: SprayOpts): Mesh3 {
  const r = new Rng(o.seed), m = new Mesh3();
  const [W, H] = o.size;
  const coin = S(0.025, 0.8, 0.5, 0.6, 0.6, { veins: 2, trans: 0.4 });
  const strap = S(0.14, 0.13, 0.45, 1.0, 0.8, { veins: 6, trans: 0.5, bend: 0.4 });
  const ph = r.range(0, 6);
  for (let i = 0; i < 1100 * W; i++) {
    const u = r.range(-0.47, 0.47), env = Math.pow(Math.cos(u * 3.1), 0.8) * (0.6 + 0.4 * Math.sin(u * 11 + ph));
    const y = H * 0.3 + r.gauss() * H * 0.07 * env;
    const p: V3 = [u * W, Math.max(0.03, y), r.range(-0.1, 0.1)];
    if (r.chance(0.6)) leaf(m, p, tilt(norm([r.gauss(), 0.6, 0.2]), r, 0.3), tilt(Z, r, 0.7), 0.026 * r.range(0.8, 1.5), coin, jitter([0.07, 0.13, 0.035], r, 0.2), r, o.px);
    else if (r.chance(0.5)) leaf(m, p, norm([r.gauss() * 0.5, 1, r.gauss() * 0.2]), tilt(Z, r, 0.6), r.range(0.06, 0.16) * env + 0.03, strap, jitter([0.07, 0.12, 0.04], r, 0.2), r, o.px);
    else if (r.chance(0.5)) twig(m, path(p, norm([1, r.gauss() * 0.4, 0]), 0.12, [0, 0, 0], r), 0.002, 0.002, [0.06, 0.05, 0.03]);
  }
  return m;
}

/** Pigeon-orchid clump with pendulous canes (built hanging toward +Y). */
export function orchid(o: SprayOpts): Mesh3 {
  const r = new Rng(o.seed), m = new Mesh3();
  const [W, H] = o.size;
  const sh = S(0.08, 0.28, 0.45, 0.8, 0.7, { veins: 5, trans: 0.5 });
  for (let i = 0; i < Math.round(14 + 30 * W); i++) {
    const a = r.range(-1.0, 1.0), L = H * r.range(0.4, 0.95);
    const pts = path([r.gauss() * 0.04, 0.03, r.gauss() * 0.08], norm([Math.sin(a) * Math.min(1.3, (W / H) * 1.1), Math.cos(a), r.gauss() * 0.2]), L, [-a * 0.5, 0.6, 0], r, 8);
    const dead = r.chance(0.15);
    twig(m, pts, 0.006, 0.002, dead ? [0.14, 0.11, 0.06] : [0.1, 0.12, 0.04]);
    if (dead) continue;
    const n = Math.floor(L * 22);
    for (let j = 0; j < n; j++) {
      const [p, d] = along(pts, 0.12 + 0.8 * (j / n));
      leaf(m, p, tilt(side(d, Z, (j % 2 ? 1 : -1) * 0.8), r, 0.4), tilt(Z, r, 0.6), 0.085, sh, jitter([0.08, 0.14, 0.04], r), r, o.px);
    }
    if (r.chance(0.06)) for (let j = 0; j < 4; j++) {
      const [p] = along(pts, 0.7 + j * 0.05);
      flower(m, add(p, [r.gauss() * 0.02, 0, 0.03]), tilt(Z, r, 0.5), 0.022, [0.65, 0.63, 0.58], r, o.px);
    }
  }
  for (let i = 0; i < 18; i++) leaf(m, [0, 0.12, 0], norm([r.gauss(), r.gauss() * 0.5, 0.4]), Z, 0.1, S(0.1, 0.3, 0.4, 1.2, 0.6, { veins: 3, trans: 0.2 }), jitter([0.09, 0.1, 0.045], r), r, o.px);
  return m;
}
