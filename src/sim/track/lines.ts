// Corners and racing lines.
import { clamp, DEG, lerp, mod, REF_SPEED, smoothstep } from './math';
import type { Strip } from './surface';
import { surfaceFactor } from './layout';
import type { Corner, RacingLine } from './types';

export function detectCorners(st: Strip): Corner[] {
  const out: Corner[] = [];
  const n = st.n, th = 1 / 160;
  const sg = (i: number) => (Math.abs(st.kappa[i]) > th ? Math.sign(st.kappa[i]) : 0);
  let start = 0;
  if (st.closed) { while (start < n && sg(start) !== 0) start++; if (start === n) start = 0; }
  let q = 0;
  while (q < n) {
    const d = sg(st.ix(start + q));
    if (!d) { q++; continue; }
    let e = q, gapc = 0, lastQ = q;
    while (e < n) {
      const v = sg(st.ix(start + e));
      if (v === d) { lastQ = e; gapc = 0; }
      else if (v !== 0 || ++gapc * st.sp > 10) break;
      e++;
    }
    let turn = 0, kmax = 0;
    for (let r = q; r <= lastQ; r++) {
      const k = Math.abs(st.kappa[st.ix(start + r)]);
      turn += k * st.sp;
      kmax = Math.max(kmax, k);
    }
    const deg = turn / DEG;
    if (deg >= 15) {
      let a = (start + q) * st.sp;
      if (st.closed && a >= st.length) a -= st.length;
      const b = a + (lastQ - q) * st.sp;
      let ap = a;
      let acc = 0;
      for (let r = q; r <= lastQ; r++) { acc += Math.abs(st.kappa[st.ix(start + r)]) * st.sp; if (acc >= turn / 2) { ap = a + (r - q) * st.sp; break; } }
      const len = b - a, radius = Math.max(1 / kmax, Math.min(len / turn, 1.5 / kmax)) ;
      const dur = len / REF_SPEED + 0.3;
      out.push(makeCorner(st, `${st.id}-c${out.length + 1}`, a, b, ap, d as 1 | -1, deg, radius, dur));
    }
    q = lastQ + 1;
  }
  return out.sort((p, r) => p.s0 - r.s0);
}

export function makeCorner(st: Strip, id: string, s0: number, s1: number, apex: number, dir: 1 | -1, turnDeg: number, radius: number, dur = (s1 - s0) / REF_SPEED + 0.3): Corner {
  const i = st.near(apex);
  const driftAllowed = radius < 90 && turnDeg >= 40 && dur >= 0.85 && st.solid[i] === 1 && surfaceFactor(st.surf[i]) >= 0.7;
  // Handling guide: tier 3 belongs to carousels of about 170 degrees; a typical 90 takes tier 1 or 2.
  const lvl = !driftAllowed ? 0 : dur >= 2.75 && turnDeg >= 165 ? 3 : (dur >= 2.1 && turnDeg >= 80) || (dur >= 1.8 && turnDeg >= 110) ? 2 : 1;
  return { id, name: '', path: st.index, s0, s1, apex, dir, turnDeg: Math.round(turnDeg * 10) / 10, radius: Math.round(radius * 10) / 10, length: s1 - s0, driftAllowed, driftLevel: lvl as 0 | 1 | 2 | 3, noOvertake: radius < 25 || st.hw[i] < 4, trapZone: turnDeg > 60 };
}

export interface LineConstraint {
  lo: Float64Array;
  hi: Float64Array;
  speedScale: Float64Array;
  pins: { s0: number; s1: number; shift?: number; pin?: number; line?: string }[];
}

function minimise(st: Strip, lo: Float64Array, hi: Float64Array, init: Float64Array, short: boolean): Float64Array {
  const n = st.n;
  const d = init.slice();
  const X = (i: number) => st.x[i] + st.fz[i] * d[i];
  const Z = (i: number) => st.z[i] - st.fx[i] * d[i];
  for (const [k, iters] of [[16, 14], [8, 14], [4, 10], [2, 8], [1, 6]] as const) {
    if (k * 6 > n && k > 1) continue;
    for (let it = 0; it < iters; it++) {
      for (let i = st.closed ? 0 : 1; i < (st.closed ? n : n - 1); i++) {
        const kk = st.closed ? k : Math.min(k, i, n - 1 - i);
        const a = st.ix(i - kk), b = st.ix(i + kk);
        let tx = (X(a) + X(b)) / 2, tz = (Z(a) + Z(b)) / 2;
        if (!short && kk >= 1) {
          const k2 = st.closed ? 2 * k : Math.min(2 * k, i, n - 1 - i);
          if (k2 > kk) {
            const c = st.ix(i - k2), e = st.ix(i + k2);
            const r = k2 / kk;
            const w = 1 / (r * r - 1);
            tx += (tx - (X(c) + X(e)) / 2) * w;
            tz += (tz - (Z(c) + Z(e)) / 2) * w;
          }
        }
        const target = (tx - st.x[i]) * st.fz[i] - (tz - st.z[i]) * st.fx[i];
        d[i] = clamp(d[i] + (target - d[i]) * 0.6, lo[i], hi[i]);
      }
    }
  }
  return d;
}

function smoothOff(st: Strip, d: Float64Array, lo: Float64Array, hi: Float64Array, k: number, iters: number) {
  for (let it = 0; it < iters; it++) {
    const c = d.slice();
    for (let i = 0; i < st.n; i++) {
      if (!st.closed && (i === 0 || i === st.n - 1)) continue;
      d[i] = clamp(lerp(c[i], (c[st.ix(i - k)] + c[st.ix(i + k)]) / 2, 0.5), lo[i], hi[i]);
    }
  }
}

/** Speed a standard kart holds on radius r. */
export function cornerSpeed(r: number, factor: number): number {
  // About 60 deg/s usable drift yaw, with grip limits in very tight bends.
  return Math.min(REF_SPEED * factor, r * 1.13 + 3);
}

export function buildLine(st: Strip, c: LineConstraint, style: RacingLine['style'], d: Float64Array): RacingLine {
  const n = st.n;
  const points = Array.from({ length: n }, (_, i) => ({ x: st.x[i] + st.fz[i] * d[i], y: st.y[i] + st.g[i] * d[i], z: st.z[i] - st.fx[i] * d[i] }));
  const curvature: number[] = new Array(n), speed: number[] = new Array(n), ds = new Float64Array(n);
  let length = 0;
  for (let i = 0; i < n; i++) {
    const a = points[st.ix(i - 3)], p = points[i], b = points[st.ix(i + 3)];
    const ux = p.x - a.x, uz = p.z - a.z, vx = b.x - p.x, vz = b.z - p.z;
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    curvature[i] = lu > 0.1 && lv > 0.1 ? -Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / ((lu + lv) / 2) : st.kappa[i];
    const f = surfaceFactor(st.surf[i]);
    speed[i] = cornerSpeed(1 / Math.max(1e-3, Math.abs(curvature[i])), f) * c.speedScale[i];
    if (i < st.segs) { const q = points[(i + 1) % n]; ds[i] = Math.hypot(q.x - p.x, q.z - p.z); length += ds[i]; }
  }
  for (let pass = 0; pass < (st.closed ? 2 : 1); pass++)
    for (let i = st.segs - 1; i >= 0; i--) {
      const v = speed[(i + 1) % n];
      speed[i] = Math.min(speed[i], Math.sqrt(v * v + 2 * 14 * ds[i]));
    }
  let t = 0;
  for (let i = 0; i < st.segs; i++) t += ds[i] / speed[i];
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { id: st.index === 0 ? style : `${st.id}:${style}`, style, path: st.index, offsets: Array.from(d, r2), points, curvature, speed: speed.map(r2), length, estTime: r2(t) };
}

export function buildLines(st: Strip, c: LineConstraint, ends?: [number, number]): RacingLine[] {
  const n = st.n;
  const { lo, hi } = c;
  const init = new Float64Array(n);
  for (let i = 0; i < n; i++) init[i] = clamp(0, lo[i], hi[i]);
  if (ends) { init[0] = ends[0]; init[n - 1] = ends[1]; }
  const fast = minimise(st, lo, hi, init, false);
  smoothOff(st, fast, lo, hi, 2, 6);
  // Smoothed turn signal drives the varied lines.
  const sig = new Float64Array(n);
  const W = Math.round(30 / st.sp);
  for (let i = 0; i < n; i++) {
    let acc = 0, w = 0;
    for (let k = -W; k <= W; k += 2) { const g = 1 - Math.abs(k) / (W + 1); acc += st.kappa[st.closed ? mod(i + k, n) : st.ix(i + k)] * g; w += g; }
    sig[i] = clamp((acc / w) * 60, -1, 1);
  }
  const room = (i: number, base: number, bias: number) => clamp(bias >= 0 ? lerp(base, hi[i], bias) : lerp(base, lo[i], -bias), lo[i], hi[i]);
  const mk = (f: (i: number) => number) => { const d = Float64Array.from({ length: n }, (_, i) => f(i)); smoothOff(st, d, lo, hi, 3, 4); return d; };
  const mid = (i: number) => (lo[i] + hi[i]) / 2;
  const set: [RacingLine['style'], Float64Array][] = [
    ['fast', fast],
    ['safe', mk((i) => lerp(fast[i], mid(i), 0.5))],
  ];
  if (st.index === 0) {
    set.push(['inside', mk((i) => room(i, lerp(fast[i], mid(i), 0.3), 0.25 + 0.4 * sig[i]))]);
    set.push(['outside', mk((i) => room(i, lerp(fast[i], mid(i), 0.3), -0.25 - 0.4 * sig[i]))]);
    const sh = minimise(st, lo, hi, fast, true);
    smoothOff(st, sh, lo, hi, 2, 6);
    set.push(['short', sh]);
    set.push(['centre', mk(mid)]);
  }
  return set.map(([style, d]) => {
    const id = st.index === 0 ? style : `${st.id}:${style}`;
    for (const p of c.pins) {
      if (p.line && p.line !== id && p.line !== style) continue;
      for (let i = 0; i < n; i++) {
        const s = i * st.sp;
        const w = smoothstep(1 - Math.max(p.s0 - s, s - p.s1, 0) / 25);
        if (w <= 0) continue;
        if (p.pin !== undefined) d[i] = lerp(d[i], p.pin, w);
        if (p.shift !== undefined) d[i] = clamp(d[i] + p.shift * w, lo[i], hi[i]);
      }
    }
    return buildLine(st, c, style, d);
  });
}
