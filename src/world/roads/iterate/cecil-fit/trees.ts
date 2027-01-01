// One-off street trees for Cecil Street. Each crown is grown from its own seed as separate leaf masses
// on limbs, so neighbours differ in outline, fullness, lean and tone as the real rows do.
import { Rng, UP, add, clamp, cross, mad, mix, mul, norm, sub, type Mesh, type V } from './mesh';

export type Form = 'cone' | 'spire' | 'full' | 'oval' | 'vase' | 'lopsided' | 'sparse' | 'forked' | 'broad';

export interface TreeSpec { form: Form; h: number; w: number; clear: number; tint: string; cells: number[]; fill: number; lean: number }

/** Crown radius, 0..1, up the crown. */
const SHAPE: Record<Form, (t: number) => number> = {
  cone: (t) => (t < 0.18 ? 0.7 + 0.3 * (t / 0.18) : Math.max(0.08, (1 - (t - 0.18) / 0.82) ** 0.8)),
  spire: (t) => (t < 0.3 ? 0.65 + 0.35 * (t / 0.3) : Math.max(0.1, (1 - ((t - 0.3) / 0.7) ** 1.5) ** 0.7)),
  full: (t) => (t < 0.25 ? 0.8 + 0.2 * (t / 0.25) : Math.max(0.12, (1 - ((t - 0.25) / 0.75) ** 1.2) ** 0.75)),
  oval: (t) => Math.max(0.15, Math.sin(Math.PI * (0.1 + 0.85 * t)) ** 0.7),
  vase: (t) => (t < 0.65 ? 0.35 + 0.65 * (t / 0.65) ** 0.8 : Math.max(0.2, Math.sqrt(Math.max(0, 1 - ((t - 0.65) / 0.37) ** 2)))),
  lopsided: (t) => Math.max(0.15, Math.sin(Math.PI * (0.15 + 0.8 * t)) ** 0.6),
  sparse: (t) => Math.max(0.2, Math.sin(Math.PI * (0.1 + 0.8 * t)) ** 0.8),
  forked: (t) => Math.max(0.25, Math.sin(Math.PI * (0.12 + 0.75 * t)) ** 0.6),
  broad: (t) => Math.max(0.2, Math.sin(Math.PI * (0.2 + 0.75 * t)) ** 0.55),
};

const basis = (n: V, roll: number): [V, V] => {
  n = norm(n);
  let r = cross(UP, n);
  r = Math.hypot(r[0], r[2]) > 1e-3 ? norm(r) : [1, 0, 0];
  const u = cross(n, r), c = Math.cos(roll), s = Math.sin(roll);
  return [add(mul(r, c), mul(u, s)), add(mul(u, c), mul(r, -s))];
};

interface Clump { c: V; r: number; sq: number; tone: number; root: V }

export function growTree(m: Mesh, T: TreeSpec, seed: number) {
  const R = new Rng(seed), far = m.far, shape = SHAPE[T.form];
  const span = T.h - T.clear, rad = (t: number) => (T.w / 2) * shape(clamp(t));
  const la = R.r(0, 6.283), lean: V = [Math.cos(la) * T.lean, 0, Math.sin(la) * T.lean];
  const bend: V = [R.r(-0.12, 0.12), 0, R.r(-0.12, 0.12)];
  const axis = (y: number): V => { const t = clamp(y / T.h, 0, 1.2); return add(add([0, y, 0], mul(lean, t * t)), mul(bend, Math.sin(Math.PI * Math.min(1, t)))); };
  const conical = T.form === 'cone' || T.form === 'spire' || T.form === 'full';

  // ---- leaf masses
  const clumps: Clump[] = [];
  const side = R.r(0, 6.283), asym = T.form === 'lopsided' ? 0.4 : conical ? R.r(0.05, 0.15) : R.r(0.1, 0.22);
  const gap = R.r(0, 6.283), gapT = R.r(0.2, 0.6), gapW = conical ? R.r(0, 0.4) : R.r(0.3, 0.8);
  const tiers = conical ? Math.round(span / 0.6) : Math.round(span / (T.form === 'sparse' ? 0.75 : 0.55));
  let a = R.r(0, 6.283);
  for (let i = 0; i < tiers; i++) {
    const t = (i + R.r(0.2, 0.8)) / tiers, rr = rad(t);
    const n = Math.max(2, Math.round((rr * 6.28) / (conical ? 1.2 : 1.3)));
    for (let j = 0; j < n; j++) {
      a += 6.283 / n + R.r(-0.4, 0.4);
      const dg = Math.abs(((a - gap + Math.PI * 3) % 6.283) - Math.PI);
      if (dg < gapW && Math.abs(t - gapT) < 0.16 && rr > 0.6) continue;
      if (!conical && R.f() < (T.form === 'sparse' ? 0.3 : 0.1)) continue;
      const k = (1 + asym * Math.cos(a - side)) * (conical ? R.r(0.85, 1.08) : R.r(0.8, 1.1));
      const cr = clamp(rr * R.r(0.4, 0.55), 0.35, 0.8);
      const y = T.clear + 0.2 + t * (span - 0.5) + R.r(-0.2, 0.2);
      const out: V = [Math.cos(a), 0, Math.sin(a)];
      let c = mad(axis(y), out, Math.max(0, rr * k - cr * 0.8));
      let root = axis(y - (conical ? -0.1 : 0.5 + rr * 0.5));
      if (T.form === 'forked') {
        const f = Math.cos(a - side) > 0 ? 1 : -1, d: V = [Math.cos(side) * f, 0, Math.sin(side) * f];
        const fork = axis(T.clear - 0.3), lift = f > 0 ? 0.25 : -0.35;
        c = add(mad(c, d, 0.2 + 0.3 * t), [0, lift * t, 0]);
        root = mad(mix(fork, axis(y), 0.7), d, 0.3);
      }
      clumps.push({ c, r: cr, sq: conical ? R.r(0.6, 0.85) : R.r(0.8, 1.15), tone: R.r(0.9, 1.1), root });
    }
  }
  // Leader.
  if (T.form !== 'forked' && T.form !== 'vase') clumps.push({ c: axis(T.h - 0.45), r: conical ? 0.42 : 0.6, sq: conical ? 1.5 : 1.1, tone: 1.1, root: axis(T.h - 1.4) });

  // ---- wood
  const girth = 0.07 + T.h * 0.008;
  m.occ((p) => 0.6 + 0.4 * clamp(p[1]));
  m.use(conical ? 'bark' : 'bark2');
  const top = T.form === 'forked' ? T.clear - 0.3 : T.h - 1.2;
  const segs = far ? 2 : 4;
  for (let i = 0; i < segs; i++) {
    const y0 = i === 0 ? -0.3 : (top * i) / segs, y1 = (top * (i + 1)) / segs;
    const end = T.form === 'forked' ? 0.75 : 0.25;
    m.tube(axis(y0), axis(y1), girth * (1 - ((1 - end) * i) / segs), girth * (1 - ((1 - end) * (i + 1)) / segs), i < 2 ? 7 : 5);
  }
  if (!far) m.tube(axis(-0.2), axis(0.35), girth * 1.5, girth * 1.02, 7);
  if (T.form === 'forked') for (const f of [1, -1]) {
    const d: V = [Math.cos(side) * f, 0, Math.sin(side) * f];
    m.tube(axis(top - 0.1), mad(axis(T.h - 1.3 - (f > 0 ? 0 : 0.6)), d, 0.5), girth * 0.65, 0.03, 5);
  }
  if (!far) clumps.forEach((q, i) => {
    if (conical && i % 3) return;
    if (Math.hypot(q.c[0] - q.root[0], q.c[2] - q.root[2]) < 0.3) return;
    const mid = add(mix(q.root, q.c, 0.55), [0, conical ? 0.12 : -0.05, 0]);
    const r0 = conical ? 0.035 : 0.045;
    if (conical) m.tube(q.root, q.c, r0, 0.012, 4);
    else { m.tube(q.root, mid, r0, 0.03, 4); m.tube(mid, q.c, 0.03, 0.012, 3); }
  });

  // ---- foliage
  const centre = axis(T.clear + span * 0.45);
  const shell = (p: V) => { const d = sub(p, axis(p[1])); return clamp(Math.hypot(d[0], d[2]) / Math.max(0.4, rad((p[1] - T.clear) / span)), 0, 1.2); };
  const budget = (conical ? 180 : 125) * T.fill * clamp((T.w * span) / (conical ? 24 : 14), 0.7, 1.5);
  const area = clumps.reduce((s, q) => s + q.r * q.r, 0);
  const droop = conical ? 0.45 : 0.1;
  for (const q of clumps) {
    const nrm = (p: V): V => {
      const l = norm(sub(p, q.c)), g = sub(p, centre);
      return add(add(mul(l, 0.55), mul(norm([g[0], g[1] * 0.5, g[2]]), 1)), [0, 0.4, 0]);
    };
    const ao = (p: V) => {
      const t = clamp((p[1] - T.clear) / span), l = norm(sub(p, q.c))[1];
      return clamp(0.12 + 0.55 * shell(p) + 0.28 * t + 0.14 * l);
    };
    const n = Math.max(far ? 2 : 3, Math.round(((budget * q.r * q.r) / area) * (far ? 0.34 : 1)));
    for (let i = 0; i < n; i++) {
      let d = R.dir();
      // Keep most cards on the outer half of each mass.
      const o = norm([q.c[0] - centre[0], 0, q.c[2] - centre[2]]);
      if (d[0] * o[0] + d[2] * o[2] < -0.3) d = [-d[0], d[1], -d[2]];
      const c = add(q.c, [d[0] * q.r * 0.75, d[1] * q.r * q.sq * 0.75, d[2] * q.r * 0.75]);
      const size = clamp(q.r * 1.6, 0.75, 1.25) * R.r(0.85, 1.15) * (far ? 1.45 : 1);
      const face = add(add(d, mul(R.dir(), 0.7)), [0, 0.25, 0]);
      const [rt, up] = basis(face, R.r(-0.7, 0.7));
      const cell = R.pick(T.cells);
      m.use(R.f() < 0.15 ? 'card' : T.tint, q.tone * R.r(0.9, 1.08));
      m.card(cell, c, rt, up, size, size * (conical ? 1.15 : 1), nrm, ao, false, R.f() < 0.5);
    }
    // A spray reaching out past the mass breaks the outline.
    if (!far && R.f() < 0.4) {
      const o = norm([q.c[0] - centre[0] + R.r(-0.2, 0.2), R.r(-0.1, 0.4) - droop, q.c[2] - centre[2] + R.r(-0.2, 0.2)]);
      const rt = norm(add(cross(o, UP), mul(UP, R.r(-0.8, 0.8))));
      m.use(T.tint, q.tone).card(R.pick([0, 1, 2]), mad(q.c, o, q.r * 0.3), rt, o, 0.8, 0.85, nrm, ao, true, R.f() < 0.5);
    }
  }
  // Shaded core.
  const core = T.form === 'sparse' ? 4 : far ? 7 : 12;
  for (let i = 0; i < core; i++) {
    const t = ((i + 0.5) / core) * 0.85, b = i * 2.4, size = Math.max(0.8, rad(t) * 1.6);
    m.use(T.tint, 0.7).card(4, axis(T.clear + 0.5 + t * (span - 1)), [Math.cos(b), 0, Math.sin(b)], UP, size, size,
      (p) => { const d = sub(p, axis(p[1])); return [d[0], 0.5, d[2]]; }, () => 0.15);
  }
}
