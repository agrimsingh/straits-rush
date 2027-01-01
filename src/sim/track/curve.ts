import type { SmoothDef } from './def';
import { clamp, mod, segDist2, smoothstep } from './math';

export interface CtrlPt {
  x: number;
  z: number;
  radius?: number;
  pin?: boolean;
}

export interface Curve {
  n: number;
  x: Float64Array;
  z: Float64Array;
  length: number;
  spacing: number;
  closed: boolean;
  /** s of each input control point. */
  ctrlS: number[];
}

interface Dense {
  x: number[];
  z: number[];
  at: number[];
}

function fillet(pts: CtrlPt[], closed: boolean, radius: number, maxDev: number): Dense {
  const n = pts.length;
  const P = pts.map((p) => ({ x: p.x, z: p.z }));
  const has = (i: number) => closed || (i > 0 && i < n - 1);
  const turn = (i: number) => {
    const a = P[mod(i - 1, n)], b = P[i], c = P[mod(i + 1, n)];
    const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z;
    const lu = Math.hypot(ux, uz) || 1, lv = Math.hypot(vx, vz) || 1;
    const th = Math.acos(clamp((ux * vx + uz * vz) / (lu * lv), -1, 1));
    return { ux: ux / lu, uz: uz / lu, vx: vx / lv, vz: vz / lv, lu, lv, th: Math.min(th, 3.0) };
  };
  // Pull each fillet back towards its vertex by up to maxDev, so gentle bends pass through
  // their authored points and sharp corners keep more of their position.
  const shifted = P.map((p, i) => {
    if (!has(i)) return p;
    const t = turn(i);
    if (t.th < 0.05) return p;
    const R = pts[i].radius ?? radius;
    const k = 1 / Math.cos(t.th / 2) - 1;
    const dev = Math.min(R * k, (Math.min(t.lu, t.lv) / 2 / Math.tan(t.th / 2)) * k);
    const sh = pts[i].pin ? dev : Math.min(dev, maxDev);
    let bx = t.ux - t.vx, bz = t.uz - t.vz;
    const bl = Math.hypot(bx, bz) || 1;
    bx /= bl;
    bz /= bl;
    return { x: p.x + bx * sh, z: p.z + bz * sh };
  });
  for (let i = 0; i < n; i++) P[i] = shifted[i];

  const T = new Float64Array(n);
  const info = P.map((_, i) => (has(i) ? turn(i) : null));
  for (let i = 0; i < n; i++) {
    const t = info[i];
    if (t && t.th > 1e-3) T[i] = (pts[i].radius ?? radius) * Math.tan(t.th / 2);
  }
  const edges = closed ? n : n - 1;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < edges; i++) {
      const j = (i + 1) % n;
      const L = Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z);
      const sum = T[i] + T[j];
      if (sum > L) {
        // Share fairly: the smaller demand keeps up to half.
        const half = L / 2;
        let a = T[i], b = T[j];
        if (a <= half) b = L - a;
        else if (b <= half) a = L - b;
        else a = b = half;
        T[i] = a;
        T[j] = b;
      }
    }
  const d: Dense = { x: [], z: [], at: [] };
  for (let i = 0; i < n; i++) {
    const t = info[i];
    const p = P[i];
    if (!t || T[i] < 0.05) {
      d.at.push(d.x.length);
      d.x.push(p.x);
      d.z.push(p.z);
      continue;
    }
    const R = T[i] / Math.tan(t.th / 2);
    const cross = t.ux * t.vz - t.uz * t.vx;
    const sg = cross > 0 ? 1 : -1;
    const sx = p.x - t.ux * T[i], sz = p.z - t.uz * T[i];
    const cx = sx - t.uz * sg * R, cz = sz + t.ux * sg * R;
    const a0 = Math.atan2(sz - cz, sx - cx);
    const m = Math.max(2, Math.ceil((R * t.th) / 1.5 / 2) * 2);
    d.at.push(d.x.length + m / 2);
    for (let k = 0; k <= m; k++) {
      const a = a0 + (sg * t.th * k) / m;
      d.x.push(cx + R * Math.cos(a));
      d.z.push(cz + R * Math.sin(a));
    }
  }
  return d;
}

function spline(pts: CtrlPt[], closed: boolean, startDir?: [number, number], endDir?: [number, number]): Dense {
  const n = pts.length;
  const get = (i: number) => {
    if (closed) return pts[mod(i, n)];
    if (i < 0) {
      const l = Math.hypot(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
      const dx = startDir ? startDir[0] * l : pts[1].x - pts[0].x;
      const dz = startDir ? startDir[1] * l : pts[1].z - pts[0].z;
      return { x: pts[0].x - dx, z: pts[0].z - dz };
    }
    if (i >= n) {
      const e = pts[n - 1], f = pts[n - 2];
      const l = Math.hypot(e.x - f.x, e.z - f.z);
      const dx = endDir ? endDir[0] * l : e.x - f.x;
      const dz = endDir ? endDir[1] * l : e.z - f.z;
      return { x: e.x + dx, z: e.z + dz };
    }
    return pts[i];
  };
  const d: Dense = { x: [], z: [], at: [] };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    d.at.push(d.x.length);
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const dl = (a: CtrlPt, b: CtrlPt) => Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
    const t1 = dl(p0, p1), t2 = t1 + dl(p1, p2), t3 = t2 + dl(p2, p3);
    const m = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 1.5));
    for (let k = 0; k < m; k++) {
      const t = t1 + ((t2 - t1) * k) / m;
      const mix = (a: number, b: number, ta: number, tb: number) => (a * (tb - t) + b * (t - ta)) / (tb - ta);
      const ev = (a: number, b: number, c: number, e: number) => {
        const a1 = mix(a, b, 0, t1), a2 = mix(b, c, t1, t2), a3 = mix(c, e, t2, t3);
        return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
      };
      d.x.push(ev(p0.x, p1.x, p2.x, p3.x));
      d.z.push(ev(p0.z, p1.z, p2.z, p3.z));
    }
  }
  if (!closed) {
    d.at.push(d.x.length);
    d.x.push(pts[n - 1].x);
    d.z.push(pts[n - 1].z);
  }
  return d;
}

function cumulative(x: ArrayLike<number>, z: ArrayLike<number>, closed: boolean): Float64Array {
  const n = x.length;
  const c = new Float64Array(closed ? n + 1 : n);
  for (let i = 1; i < c.length; i++) c[i] = c[i - 1] + Math.hypot(x[i % n] - x[i - 1], z[i % n] - z[i - 1]);
  return c;
}

function resample(x: ArrayLike<number>, z: ArrayLike<number>, closed: boolean, spacing: number, shift = 0) {
  const c = cumulative(x, z, closed);
  const length = c[c.length - 1];
  const segs = Math.max(closed ? 8 : 3, Math.round(length / spacing));
  const n = closed ? segs : segs + 1;
  const sp = length / segs;
  const ox = new Float64Array(n), oz = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    let s = i * sp + shift;
    if (closed) {
      s = mod(s, length);
      if (s < c[j]) j = 0;
    }
    while (j < c.length - 2 && c[j + 1] < s) j++;
    const l = c[j + 1] - c[j] || 1;
    const t = clamp((s - c[j]) / l, 0, 1);
    const k = (j + 1) % x.length;
    ox[i] = x[j] + (x[k] - x[j]) * t;
    oz[i] = z[j] + (z[k] - z[j]) * t;
  }
  return { n, x: ox, z: oz, length, spacing: sp, c };
}

export interface CurveOpts {
  closed: boolean;
  spacing: number;
  smooth: SmoothDef;
  startDir?: [number, number];
  endDir?: [number, number];
}

export function buildCurve(pts: CtrlPt[], o: CurveOpts): Curve {
  const { closed } = o;
  const radius = o.smooth.radius ?? 35;
  const minR = o.smooth.minRadius ?? 25;
  const maxDev = o.smooth.maxDeviation ?? 3;
  let mode = o.smooth.mode;
  if (!mode) {
    let tot = 0;
    for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    mode = pts.length > 20 && tot / (pts.length - 1) < 15 ? 'follow' : 'fillet';
  }
  if (mode === 'follow') return followCurve(pts, o, minR, maxDev);
  const dense =
    mode === 'fillet'
      ? fillet(pts, closed, radius, maxDev)
      : spline(pts, closed, o.startDir, o.endDir);

  const work = resample(dense.x, dense.z, closed, 2.5);
  relax(work.x, work.z, closed, work.spacing, {
    minR,
    maxDev: mode === 'fillet' ? Math.min(maxDev, 1.5) : maxDev,
    ease: 0,
  });
  const fin = resample(work.x, work.z, closed, o.spacing);

  // Map control points through the dense parameterisation, refined locally.
  const shift = closed ? (work.c[dense.at[0]] / work.length) * fin.length : 0;
  if (shift > 1e-6) {
    const r = resample(work.x, work.z, true, o.spacing, shift);
    fin.x = r.x;
    fin.z = r.z;
  }
  const ctrlS = dense.at.map((di, i) => {
    const raw = (work.c[di] / work.length) * fin.length - shift;
    const guess = closed ? mod(raw, fin.length) : raw;
    return projectNear(fin.x, fin.z, closed, fin.spacing, fin.length, pts[i].x, pts[i].z, guess, 20 + minR);
  });
  if (closed) ctrlS[0] = 0;
  else {
    ctrlS[0] = 0;
    ctrlS[ctrlS.length - 1] = fin.length;
  }
  for (let i = 1; i < ctrlS.length; i++) ctrlS[i] = Math.max(ctrlS[i], ctrlS[i - 1]);
  return { n: fin.n, x: fin.x, z: fin.z, length: fin.length, spacing: fin.spacing, closed, ctrlS };
}

export function projectNear(x: Float64Array, z: Float64Array, closed: boolean, sp: number, L: number, px: number, pz: number, guess?: number, win = 0): number {
  const n = x.length;
  const segs = closed ? n : n - 1;
  let i0 = 0, i1 = segs - 1;
  if (guess !== undefined) {
    i0 = Math.floor((guess - win) / sp);
    i1 = Math.ceil((guess + win) / sp);
    i0 = Math.max(0, i0);
    i1 = Math.min(segs - 1, i1);
  }
  let best = Infinity, bs = 0;
  for (let i = i0; i <= i1; i++) {
    const j = (i + 1) % n;
    const d = segDist2(px, pz, x[i], z[i], x[j], z[j]);
    if (d < best) {
      best = d;
      const dx = x[j] - x[i], dz = z[j] - z[i];
      const t = clamp(((px - x[i]) * dx + (pz - z[i]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      bs = (i + t) * sp;
    }
  }
  return Math.min(bs, L);
}

/** Re-phase a closed curve so that `s` becomes 0. */
export function rotateCurve(c: Curve, s: number): void {
  if (!c.closed || Math.abs(s) < 1e-6) return;
  const r = resample(c.x, c.z, true, c.spacing, mod(s, c.length));
  c.x = r.x;
  c.z = r.z;
  c.ctrlS = c.ctrlS.map((v) => mod(v - s, c.length));
}

/**
 * Curvature relaxation. Points move towards the chord of their neighbours, constrained to maxDev
 * from the input curve, except where the radius is tighter than minR (then up to a larger allowance).
 */
function relax(x: Float64Array, z: Float64Array, closed: boolean, sp: number, o: { minR: number; maxDev: number; ease: number }) {
  const n = x.length;
  if (n < 8) return;
  const ox = x.slice(), oz = z.slice();
  const idx = (i: number) => (closed ? mod(i, n) : clamp(i, 0, n - 1));
  const allow = new Float64Array(n).fill(o.maxDev);
  const kmax = 1 / Math.max(1, o.minR);
  const K = 3;
  const curv = (ax: Float64Array, az: Float64Array, i: number, k: number) => {
    const a = idx(i - k), b = idx(i + k);
    if (a === i || b === i) return 0;
    const t1 = Math.atan2(az[i] - az[a], ax[i] - ax[a]);
    const t2 = Math.atan2(az[b] - az[i], ax[b] - ax[i]);
    let d = t2 - t1;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return Math.abs(d) / (k * sp);
  };
  // Initial allowance around over-tight spots.
  const W = Math.ceil((o.minR * 1.2) / sp);
  if (o.ease > 0) {
    for (let i = 0; i < n; i++) {
      if (curv(ox, oz, i, K) > kmax) for (let j = -W; j <= W; j++) {
        const q = idx(i + j);
        allow[q] = Math.max(allow[q], o.maxDev + o.ease * (1 - Math.abs(j) / (W + 1)));
      }
    }
  }
  const tx = new Float64Array(n), tz = new Float64Array(n);
  const weight = new Float64Array(n).fill(1);
  if (!closed) for (let i = 0; i < n; i++) weight[i] = smoothstep(Math.min(i, n - 1 - i) / 2);
  const step = (k: number, alpha: number, onlyTight: boolean) => {
    for (let i = 0; i < n; i++) {
      const a = idx(i - k), b = idx(i + k);
      let w = weight[i] * alpha;
      if (!closed && (i - k < 0 || i + k >= n)) w = 0;
      if (onlyTight && w > 0) w *= smoothstep((curv(x, z, i, K) - kmax * 0.7) / (kmax * 0.5));
      let nx = x[i] + ((x[a] + x[b]) / 2 - x[i]) * w;
      let nz = z[i] + ((z[a] + z[b]) / 2 - z[i]) * w;
      const dx = nx - ox[i], dz = nz - oz[i];
      const d = Math.hypot(dx, dz);
      if (d > allow[i]) {
        const f = allow[i] / d;
        nx = ox[i] + dx * f;
        nz = oz[i] + dz * f;
      }
      tx[i] = nx;
      tz[i] = nz;
    }
    x.set(tx);
    z.set(tz);
  };
  for (const k of [8, 5, 3]) for (let it = 0; it < 12; it++) step(k, 0.5, true);
  for (let it = 0; it < (o.ease > 0 ? 20 : 6); it++) step(2, 0.5, o.ease <= 0);
  for (let it = 0; it < 6; it++) step(1, 0.5, false);
}

/** Dense polylines: drop noise and kinks, then fillet the remaining vertices to at least minR. */
function followCurve(pts: CtrlPt[], o: CurveOpts, minR: number, maxDev: number): Curve {
  const { closed } = o;
  const src = closed ? [...pts, pts[0]] : pts;
  const keep = new Uint8Array(src.length);
  keep[0] = keep[src.length - 1] = 1;
  const tol = Math.max(0.5, maxDev * 0.6);
  const stack: [number, number][] = [];
  let prev = 0;
  src.forEach((p, i) => { if (i > 0 && i < src.length - 1 && (p.pin || p.radius !== undefined)) { keep[i] = 1; stack.push([prev, i]); prev = i; } });
  stack.push([prev, src.length - 1]);
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let bi = -1, bd = tol * tol;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(src[i].x, src[i].z, src[a].x, src[a].z, src[b].x, src[b].z);
      if (d > bd) { bd = d; bi = i; }
    }
    if (bi > 0) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  const v: CtrlPt[] = [];
  pts.forEach((p, i) => { if (keep[i]) v.push({ x: p.x, z: p.z, pin: p.pin, radius: p.radius ?? minR }); });
  const R = minR;
  const chordNeed = (i: number) => {
    const n = v.length;
    if (n < 3 || (!closed && (i <= 0 || i >= n - 1))) return { t: 0, th: 0 };
    const a = v[(i - 1 + n) % n], b = v[i], c = v[(i + 1) % n];
    const ux = b.x - a.x, uz = b.z - a.z, wx = c.x - b.x, wz = c.z - b.z;
    const th = Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz);
    return { t: (b.radius ?? R) * Math.tan(Math.min(Math.abs(th), 2.8) / 2), th };
  };
  // Merge crowded vertices until every fillet fits.
  for (let guard = 0; guard < 400 && v.length > 4; guard++) {
    const n = v.length;
    let worst = -1, wr = 1.05;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      const L = Math.hypot(v[j].x - v[i].x, v[j].z - v[i].z);
      const r = (chordNeed(i).t + chordNeed(j).t) / Math.max(L, 0.1);
      if (r > wr) { wr = r; worst = i; }
    }
    if (worst < 0) break;
    const j = (worst + 1) % n;
    const fixed = (k: number) => k === 0 || (!closed && k === n - 1) || v[k].pin;
    const A = chordNeed(worst), B = chordNeed(j);
    if (!fixed(worst) && !fixed(j) && A.th * B.th > 0 && Math.abs(A.th) > 0.35 && Math.abs(B.th) > 0.35 && Math.abs(A.th + B.th) < 2.4) {
      // Two same-way bends become one corner at the intersection of the outer legs.
      const p = v[(worst - 1 + n) % n], q = v[(j + 1) % n];
      const d1x = v[worst].x - p.x, d1z = v[worst].z - p.z, d2x = v[j].x - q.x, d2z = v[j].z - q.z;
      const den = d1x * d2z - d1z * d2x;
      const t = ((q.x - p.x) * d2z - (q.z - p.z) * d2x) / den;
      v[worst] = { x: p.x + d1x * t, z: p.z + d1z * t, radius: R };
      v.splice(j, 1);
      continue;
    }
    const drop = fixed(worst) ? j : fixed(j) ? worst : Math.abs(A.th) < Math.abs(B.th) ? worst : j;
    if (fixed(drop)) break;
    v.splice(drop, 1);
  }
  const c = buildCurve(v, { ...o, smooth: { ...o.smooth, mode: 'fillet', radius: R } });
  // Anchors: walk forward through the original points.
  let guess = 0, walked = 0;
  const ctrlS = pts.map((p, i) => {
    if (i === 0) return 0;
    walked += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    const s = projectNear(c.x, c.z, closed, c.spacing, c.length, p.x, p.z, guess + 15, 15 + R + (walked - guess > 80 ? 40 : 0));
    guess = Math.max(guess, s);
    return guess;
  });
  if (!closed) ctrlS[ctrlS.length - 1] = c.length;
  c.ctrlS = ctrlS;
  return c;
}
