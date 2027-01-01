/**
 * Crowns grown for single spots on Cecil Street, in the manner and format of the streetscape's own trees.
 * Leaf masses keep their size as the tree grows, conical crowns taper to a point, and `airy` grows a mature
 * upright tree whose leaf masses sit on separate limbs.
 */
import { Rng, UP, add, clamp, cross, mad, mix, mul, norm, sub, type Mesh, type V } from '../../roads/iterate/cecil-fit/mesh';

export type Crown = 'cone' | 'spire' | 'oval' | 'vase' | 'airy';

export interface CrownSpec {
  form: Crown; h: number; w: number; clear: number; tint: string; fill: number;
  /** Metres the top leans toward +x. */
  lean: number;
}

/** Crown radius, 0..1, up the crown. */
const SHAPE: Record<Exclude<Crown, 'airy'>, (t: number) => number> = {
  cone: (t) => (t < 0.2 ? 0.75 + 0.25 * Math.sin((t / 0.2) * 1.5708) : Math.max(0.14, (1 - ((t - 0.2) / 0.84) ** 1.25) ** 0.85)),
  spire: (t) => (t < 0.28 ? 0.7 + 0.3 * Math.sin((t / 0.28) * 1.5708) : Math.max(0.12, (1 - ((t - 0.28) / 0.74) ** 1.6) ** 0.75)),
  oval: (t) => Math.max(0.2, Math.sin(Math.PI * (0.08 + 0.88 * t)) ** 0.65),
  vase: (t) => (t < 0.62 ? 0.4 + 0.6 * (t / 0.62) ** 0.8 : Math.max(0.25, Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.42) ** 2)))),
};

const basis = (n: V, roll: number): [V, V] => {
  n = norm(n);
  let r = cross(UP, n);
  r = Math.hypot(r[0], r[2]) > 1e-3 ? norm(r) : [1, 0, 0];
  const u = cross(n, r), c = Math.cos(roll), s = Math.sin(roll);
  return [add(mul(r, c), mul(u, s)), add(mul(u, c), mul(r, -s))];
};

interface Clump { c: V; r: number; sq: number; tone: number; root: V; t: number }

export function growCrown(m: Mesh, T: CrownSpec, seed: number) {
  if (T.form === 'airy') { growTall(m, T, seed); return; }
  const R = new Rng(seed), far = m.far, shape = SHAPE[T.form];
  const span = T.h - T.clear, rad = (t: number) => (T.w / 2) * shape(clamp(t));
  const bend: V = [R.r(-0.1, 0.1), 0, R.r(-0.12, 0.12)];
  const axis = (y: number): V => { const t = clamp(y / T.h, 0, 1.2); return add([T.lean * t * t, y, 0], mul(bend, Math.sin(Math.PI * Math.min(1, t)))); };
  const conical = T.form === 'cone' || T.form === 'spire';
  const big = clamp(T.w / 4, 0.85, 1.5);

  // ---- leaf masses
  const clumps: Clump[] = [];
  const side = R.r(0, 6.283), asym = conical ? R.r(0.05, 0.12) : R.r(0.1, 0.2);
  const gap = R.r(0, 6.283), gapT = R.r(0.25, 0.6), gapW = conical ? R.r(0, 0.3) : R.r(0.35, 0.7);
  const step = (conical ? 0.55 : 0.6) * (conical ? 1 : big);
  const tiers = Math.max(4, Math.round(span / step));
  let a = R.r(0, 6.283);
  for (let i = 0; i < tiers; i++) {
    const t = (i + R.r(0.25, 0.75)) / tiers, rr = rad(t);
    const n = rr < 0.5 ? 1 : Math.max(2, Math.round((rr * 6.28) / (conical ? 1.1 : 1.25 * big)));
    for (let j = 0; j < n; j++) {
      a += 6.283 / n + R.r(-0.35, 0.35) + (n === 1 ? 2.4 : 0);
      const dg = Math.abs(((a - gap + Math.PI * 3) % 6.283) - Math.PI);
      if (dg < gapW && Math.abs(t - gapT) < 0.15 && rr > 0.6) continue;
      if (!conical && R.f() < 0.08) continue;
      const k = (1 + asym * Math.cos(a - side)) * (conical ? R.r(0.88, 1.08) : R.r(0.82, 1.1));
      const cr = conical ? clamp(rr * R.r(0.42, 0.55), 0.32, 0.75) : clamp(rr * R.r(0.38, 0.52), 0.4, 0.85 * big);
      const y = T.clear + 0.25 + t * (span - (conical ? 0.9 : 0.7)) + R.r(-0.15, 0.15);
      const out: V = [Math.cos(a), 0, Math.sin(a)];
      const c = mad(axis(y), out, n === 1 ? 0 : Math.max(0, rr * k - cr * 0.85));
      const root = axis(Math.max(T.clear - 0.4, y - (conical ? -0.1 : 0.5 + rr * 0.55)));
      clumps.push({ c, r: cr, sq: conical ? R.r(0.65, 0.9) : R.r(0.8, 1.1), tone: R.r(0.9, 1.1), root, t });
    }
  }

  // ---- wood
  const girth = 0.06 + T.h * 0.009;
  m.occ((p) => 0.6 + 0.4 * clamp(p[1]));
  m.use(conical ? 'bark' : 'bark2');
  const top = T.h - (conical ? 1 : span * 0.3), segs = far ? 2 : 4;
  for (let i = 0; i < segs; i++) {
    const y0 = i === 0 ? -0.3 : (top * i) / segs, y1 = (top * (i + 1)) / segs;
    m.tube(axis(y0), axis(y1), girth * (1 - (0.75 * i) / segs), girth * (1 - (0.75 * (i + 1)) / segs), i < 2 ? 7 : 5);
  }
  if (!far) m.tube(axis(-0.2), axis(0.35), girth * 1.5, girth * 1.02, 7);
  if (!far) clumps.forEach((q, i) => {
    if (conical ? i % 3 : big > 1.2 && i % 2) return;
    if (Math.hypot(q.c[0] - q.root[0], q.c[2] - q.root[2]) < 0.3) return;
    const r0 = conical ? 0.035 : 0.045 * big;
    if (conical) { m.tube(q.root, q.c, r0, 0.012, 4); return; }
    const mid = add(mix(q.root, q.c, 0.55), [0, -0.05, 0]);
    m.tube(q.root, mid, r0, r0 * 0.65, 4); m.tube(mid, q.c, r0 * 0.65, 0.012, 3);
  });

  // ---- foliage
  const centre = axis(T.clear + span * 0.45);
  const shell = (p: V) => { const d = sub(p, axis(p[1])); return clamp(Math.hypot(d[0], d[2]) / Math.max(0.4, rad((p[1] - T.clear) / span)), 0, 1.2); };

  const perArea = (conical ? 8 : 8.5) * T.fill / (big * big);
  const cells = conical ? [0, 1, 2, 3, 4, 3, 5] : [1, 2, 3, 4, 5, 3];
  for (const q of clumps) {
    const nrm = (p: V): V => {
      const l = norm(sub(p, q.c)), g = sub(p, centre);
      return add(add(mul(l, 0.55), mul(norm([g[0], g[1] * 0.5, g[2]]), 1)), [0, 0.4, 0]);
    };
    const ao = (p: V) => {
      const t = clamp((p[1] - T.clear) / span), l = norm(sub(p, q.c))[1];
      return clamp(0.16 + 0.55 * shell(p) + 0.24 * t + 0.14 * l);
    };
    const n = Math.max(far ? 2 : 3, Math.round(perArea * q.r * q.r * (far ? 0.36 : 1)));
    const o = norm([q.c[0] - centre[0], 0, q.c[2] - centre[2]]);
    for (let i = 0; i < n; i++) {
      let d = R.dir();
      if (d[0] * o[0] + d[2] * o[2] < -0.3) d = [-d[0], d[1], -d[2]];
      const c = add(q.c, [d[0] * q.r * 0.75, d[1] * q.r * q.sq * 0.75, d[2] * q.r * 0.75]);
      const size = clamp(q.r * 1.6, conical ? 0.7 : 0.75, 1.25 * big) * R.r(0.85, 1.15) * (far ? 1.45 : 1);
      const face = add(add(d, mul(R.dir(), 0.7)), [0, 0.25, 0]);
      const [rt, up] = basis(face, R.r(-0.7, 0.7));
      m.use(R.f() < 0.15 ? 'card' : T.tint, q.tone * R.r(0.9, 1.08));
      m.card(R.pick(cells), c, rt, up, size, size * (conical ? 1.15 : 1), nrm, ao, false, R.f() < 0.5);
    }
    for (let j = 0; j < (conical ? 2 : 1); j++) if (!far && q.t < 0.85 && R.f() < 0.5) {
      const w = norm([q.c[0] - centre[0] + R.r(-0.4, 0.4), R.r(-0.1, 0.4) - (conical ? 0.4 : 0.1), q.c[2] - centre[2] + R.r(-0.4, 0.4)]);
      const rt = norm(add(cross(w, UP), mul(UP, R.r(-0.8, 0.8))));
      m.use(T.tint, q.tone).card(R.pick([0, 1, 2]), mad(q.c, w, q.r * 0.3), rt, w, 0.8 * big, 0.85 * big, nrm, ao, true, R.f() < 0.5);
    }
  }
  if (conical) for (let i = 0; i < (far ? 3 : 6); i++) {
    const b = i * 2.4 + R.r(0, 0.6), w = norm([Math.cos(b) * 0.55, 1, Math.sin(b) * 0.55]);
    const rt = norm(cross(w, [Math.cos(b), 0, Math.sin(b)]));
    m.use(T.tint, 1.05).card(R.pick([0, 1, 3]), axis(T.h - 1.35 + (i % 3) * 0.15), rt, w, 0.8, 1.0,
      (p) => { const d = sub(p, axis(p[1])); return [d[0], 0.6, d[2]]; }, () => 0.85, true, R.f() < 0.5);
  }
  const core = far ? 7 : 12;
  for (let i = 0; i < core; i++) {
    const t = ((i + 0.5) / core) * 0.8, b = i * 2.4, size = clamp(rad(t) * 1.5, 0.6, 3);
    m.use(T.tint, 0.7).card(4, axis(T.clear + 0.6 + t * (span - 1.2)), [Math.cos(b), 0, Math.sin(b)], UP, size, size,
      (p) => { const d = sub(p, axis(p[1])); return [d[0], 0.5, d[2]]; }, () => 0.15);
  }
}

/** A mature upright tree: one leader carrying rising limbs, each ending in a few separate leaf masses. */
function growTall(m: Mesh, T: CrownSpec, seed: number) {
  const R = new Rng(seed), far = m.far;
  const span = T.h - T.clear, W = T.w / 2;
  const shape = (t: number) => (t < 0.42 ? 0.6 + 0.4 * Math.sin((t / 0.42) * 1.5708) : Math.max(0.22, Math.sqrt(Math.max(0, 1 - ((t - 0.42) / 0.62) ** 2)) ** 1.05));
  const rad = (t: number) => W * shape(clamp(t));
  const bend: V = [R.r(-0.15, 0.15), 0, R.r(-0.2, 0.2)];
  const axis = (y: number): V => { const t = clamp(y / T.h, 0, 1.2); return add([T.lean * t * t, y, 0], mul(bend, Math.sin(Math.PI * Math.min(1, t)))); };
  const side = R.r(0, 6.283), asym = R.r(0.08, 0.18);
  const clumps: Clump[] = [];
  const limbs: { pts: V[]; r: number }[] = [];
  const n = Math.round(clamp(span * 2, 11, 22));
  let a = R.r(0, 6.283);
  for (let i = 0; i < n; i++) {
    const t = 0.06 + 0.86 * ((i + R.r(0.1, 0.9)) / n);
    a += 2.4 + R.r(-0.4, 0.4);
    const k = (1 + asym * Math.cos(a - side)) * R.r(0.86, 1.04);
    const reach = rad(t) * k, y = T.clear + t * span;
    const rise = Math.min(reach * R.r(0.8, 1.3) + 0.4, Math.max(0.6, (y - T.clear) * 0.75 + 0.5));
    const root = axis(y - rise);
    const dir: V = [Math.cos(a), 0, Math.sin(a)], tan: V = [-dir[2], 0, dir[0]];
    const tip = mad(axis(y), dir, Math.max(0.2, reach - W * 0.3));
    const mid = add(mix(root, tip, 0.5), [dir[0] * 0.15, -0.1, dir[2] * 0.15]);
    limbs.push({ pts: [root, mid, tip], r: (0.05 + reach * 0.016) * (1 - 0.4 * t) });
    const cr = clamp(W * R.r(0.27, 0.34), 0.7, 1.2);
    const tone = R.r(0.9, 1.1);
    clumps.push({ c: add(tip, [dir[0] * cr * 0.2, cr * 0.2, dir[2] * cr * 0.2]), r: cr, sq: R.r(0.8, 1.05), tone, root: tip, t });
    const subs = t < 0.15 ? 2 : 3;
    for (let j = 0; j < subs; j++) {
      const sgn = j % 2 ? 1 : -1, from = mix(mid, tip, R.r(0.1, 0.7));
      const c = add(mad(mad(tip, tan, sgn * cr * R.r(0.7, 1.1)), dir, -cr * R.r(0, 0.6)), [0, cr * (j === 2 ? 0.9 : R.r(-0.4, 0.6)), 0]);
      if (!far && j === 0) limbs.push({ pts: [from, c], r: 0.03 });
      clumps.push({ c, r: cr * R.r(0.75, 0.95), sq: R.r(0.8, 1.1), tone: tone * R.r(0.95, 1.05), root: from, t });
    }
  }
  for (let i = 0; i < 5; i++) {
    const b = i * 1.26 + R.r(0, 0.5), c = mad(axis(T.h - 1.1 - (i % 2) * 0.5), [Math.cos(b), 0, Math.sin(b)], i ? W * 0.28 : 0);
    clumps.push({ c, r: clamp(W * 0.27, 0.7, 1.1), sq: 0.9, tone: 1.08, root: c, t: 0.95 });
  }

  const girth = 0.04 + T.h * 0.0095;
  m.occ((p) => 0.6 + 0.4 * clamp(p[1] / 1.5) - 0.3 * clamp((p[1] - T.clear) / 3));
  m.use('bark3');
  const top = T.h - 1.8, segs = far ? 3 : 6;
  for (let i = 0; i < segs; i++) {
    const y0 = i === 0 ? -0.3 : (top * i) / segs, y1 = (top * (i + 1)) / segs;
    const g = (y: number) => girth * (y < T.clear ? 1 - 0.2 * (y / T.clear) : 0.8 - 0.68 * ((y - T.clear) / (top - T.clear)));
    m.tube(axis(y0), axis(y1), g(Math.max(0, y0)), g(y1), i < 3 ? 9 : 6);
  }
  if (!far) m.tube(axis(-0.2), axis(0.5), girth * 1.45, girth * 1.0, 9);
  for (const l of limbs) {
    if (far && l.r < 0.055) continue;
    const q = l.pts.length - 1;
    for (let i = 0; i < q; i++) m.tube(l.pts[i], l.pts[i + 1], l.r * (1 - (0.7 * i) / q), l.r * (1 - (0.7 * (i + 1)) / q), l.r > 0.045 ? 5 : 3);
  }

  const centre = axis(T.clear + span * 0.5);
  const shell = (p: V) => { const d = sub(p, axis(p[1])); return clamp(Math.hypot(d[0], d[2]) / Math.max(0.8, rad((p[1] - T.clear) / span)), 0, 1.2); };
  const per = (far ? 3.4 : 9) * T.fill;
  for (const q of clumps) {
    const nrm = (p: V): V => {
      const l = norm(sub(p, q.c)), g = sub(p, centre);
      return add(add(mul(l, 0.7), mul(norm([g[0], g[1] * 0.6, g[2]]), 1)), [0, 0.4, 0]);
    };
    const ao = (p: V) => {
      const t = clamp((p[1] - T.clear) / span), l = norm(sub(p, q.c))[1];
      return clamp(0.2 + 0.5 * shell(p) + 0.22 * t + 0.18 * l);
    };
    const cnt = Math.max(2, Math.round(per * q.r * q.r));
    const o = norm([q.c[0] - centre[0], 0, q.c[2] - centre[2]]);
    for (let i = 0; i < cnt; i++) {
      let d = R.dir();
      if (d[0] * o[0] + d[2] * o[2] < -0.3) d = [-d[0], d[1], -d[2]];
      const c = add(q.c, [d[0] * q.r * 0.7, d[1] * q.r * q.sq * 0.7, d[2] * q.r * 0.7]);
      const size = clamp(q.r * 1.3, 1.0, 1.4) * R.r(0.85, 1.15) * (far ? 1.5 : 1);
      const face = add(add(d, mul(R.dir(), 0.7)), [0, 0.25, 0]);
      const [rt, up] = basis(face, R.r(-0.9, 0.9));
      m.use(R.f() < 0.2 ? 'card' : T.tint, q.tone * R.r(0.9, 1.08));
      m.card(R.pick(far ? [3, 4, 1] : [0, 1, 2, 3, 3, 4, 4, 1]), c, rt, up, size, size, nrm, ao, false, R.f() < 0.5);
    }
    if (!far) for (let i = 0; i < 2; i++) {
      const w = norm([o[0] + R.r(-0.6, 0.6), R.r(-0.3, 0.7), o[2] + R.r(-0.6, 0.6)]);
      const rt = norm(add(cross(w, UP), mul(UP, R.r(-0.8, 0.8))));
      m.use(T.tint, q.tone).card(R.pick([0, 1, 2]), mad(q.c, w, q.r * 0.35), rt, w, 1.2, 1.25, nrm, ao, true, R.f() < 0.5);
    }
  }
}
