/**
 * Small hard-surface modelling kit for Kilo. Primitives are built in a local frame with
 * analytic normals and a convex-edge wear mask, then baked into one merged stream.
 */
import * as THREE from 'three';

export type V = [number, number, number];
export type P2 = [number, number];
const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);

export interface Part {
  p: number[];
  n: number[];
  /** Edge exposure 0..1. */
  w: number[];
  /** Optional part-local decal coordinates. */
  d: number[];
  i: number[];
  rows?: number; cols?: number;
}
const part = (): Part => ({ p: [], n: [], w: [], d: [], i: [] });

let LOD = 0, FINE = false;
/** `fine` raises tessellation for the offline bake, which culls hidden faces afterwards. */
export const setKitLod = (l: number, fine = false) => { LOD = l; FINE = fine && l === 0; };
/** Pick a value per LOD. */
export const L = <T>(a: T, b: T, c: T = b): T => (LOD === 0 ? a : LOD === 1 ? b : c);

function push(g: Part, x: number, y: number, z: number, nx: number, ny: number, nz: number, w = 0, du = 0, dv = 0) {
  g.p.push(x, y, z); g.n.push(nx, ny, nz); g.w.push(w); g.d.push(du, dv);
  return g.w.length - 1;
}
/** Grid of rows x cols vertices starting at base; winding chosen to agree with normals. */
function grid(g: Part, base: number, rows: number, cols: number) {
  let agree = 0;
  const P = g.p, N = g.n;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = (base + r * cols + c) * 3, b = a + 3, e = a + cols * 3 + 3, q = a + cols * 3;
    const ux = P[e] - P[a], uy = P[e + 1] - P[a + 1], uz = P[e + 2] - P[a + 2];
    const vx = P[q] - P[b], vy = P[q + 1] - P[b + 1], vz = P[q + 2] - P[b + 2];
    agree += (uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2];
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = base + r * cols + c, b = a + 1, q = a + cols, e = q + 1;
    if (agree >= 0) g.i.push(a, b, e, a, e, q); else g.i.push(a, e, b, a, q, e);
  }
}

export interface BoxOpts {
  /** Edge radius, or per-axis radii for rounded-rectangle prisms. */
  r?: number | V;
  seg?: number;
  /** Spacing of interior samples on flat faces. */
  step?: number;
  /** Scale of the top and bottom faces in x and z. */
  top?: P2; bot?: P2;
  /** Faces to omit, e.g. '-y+z'. */
  skip?: string;
  taperZ?: P2;
}

/**
 * Bevelled block with flat-weighted normals. Deformations are applied to positions and
 * their effect on normals is carried through by finite differences.
 */
export function box(sx: number, sy: number, sz: number, o: BoxOpts = {}): Part {
  const h = [sx / 2, sy / 2, sz / 2];
  const rr = typeof o.r === 'number' ? [o.r, o.r, o.r] : o.r ? [...o.r] : [Math.min(sx, sy, sz) * 0.18, 0, 0];
  if (o.r === undefined) rr[1] = rr[2] = rr[0];
  const R = rr.map((r, k) => Math.min(r, h[k]));
  const minR = Math.min(...R);
  let seg = o.seg ?? (Math.max(...R) > (FINE ? 0.022 : 0.03) ? 2 : 1);
  if (LOD > 0) seg = Math.min(seg, L(9, Math.min(sx, sy, sz) > 0.06 && Math.max(sx, sy, sz) > 0.15 ? 1 : 0, 0));
  const step = Math.max(o.step ?? L(0.13, 1, 1), L(0, 1, 1));
  const inner = [0, 1, 2].map((k) => h[k] - R[k]);
  // Samples along one axis: t across the flat span, a from 0 (flat) to 1 (45 degrees into the bevel).
  const samples = (k: number): { t: number; a: number }[] => {
    const out: { t: number; a: number }[] = [];
    const len = inner[k] * 2;
    const n = Math.max(1, Math.round(len / step));
    const sg = seg;
    if (sg === 0) return [{ t: -1, a: 1 }, { t: 1, a: 1 }];
    for (let s = sg; s > 0; s--) out.push({ t: -1, a: s / sg });
    for (let s = 0; s <= n; s++) {
      if (n >= 1 && s > 0 && len < 1e-5) break;
      out.push({ t: -1 + (2 * s) / n, a: 0 });
    }
    for (let s = 1; s <= sg; s++) out.push({ t: 1, a: s / sg });
    return out;
  };
  const S = [0, 1, 2].map(samples);

  const deform = (p: THREE.Vector3) => {
    if (o.top || o.bot) {
      const t = p.y / sy + 0.5, b = o.bot ?? [1, 1], u = o.top ?? [1, 1];
      p.x *= b[0] + (u[0] - b[0]) * t; p.z *= b[1] + (u[1] - b[1]) * t;
    }
    if (o.taperZ) { const t = 0.5 - p.z / sz; p.x *= 1 + (o.taperZ[0] - 1) * t; p.y *= 1 + (o.taperZ[1] - 1) * t; }
    return p;
  };
  const any = !!(o.top || o.bot || o.taperZ);
  const g = part();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), T1 = new THREE.Vector3(), T2 = new THREE.Vector3();
  const eps = 0.002;
  for (let f = 0; f < 3; f++) for (const s of [-1, 1]) {
    if (o.skip?.includes((s < 0 ? '-' : '+') + 'xyz'[f])) continue;
    const u = (f + 1) % 3, v = (f + 2) % 3;
    const base = g.w.length;
    for (const cv of S[v]) for (const cu of S[u]) {
      const d = [0, 0, 0], q = [0, 0, 0];
      if (seg === 0) {
        q[f] = s * h[f]; q[u] = cu.t * h[u]; q[v] = cv.t * h[v]; d[f] = s;
      } else {
        const au = cu.a * Math.PI / 4, av = cv.a * Math.PI / 4;
        // spherical-ish corner: combine tangent extensions
        d[f] = s; d[u] = Math.sign(cu.t) * Math.tan(au); d[v] = Math.sign(cv.t) * Math.tan(av);
        const l = Math.hypot(d[0], d[1], d[2]);
        for (let k = 0; k < 3; k++) d[k] /= l;
        q[f] = s * inner[f]; q[u] = cu.t * inner[u]; q[v] = cv.t * inner[v];
        for (let k = 0; k < 3; k++) q[k] += d[k] * R[k];
        // ellipsoid normal
        const nl = Math.hypot(d[0] / R[0], d[1] / R[1], d[2] / R[2]);
        for (let k = 0; k < 3; k++) d[k] = d[k] / R[k] / nl;
      }
      const wear = seg === 0 ? 0.15 : Math.min(1, Math.max(cu.a, cv.a) * (minR > 0.03 ? 0.55 : 1) + Math.min(cu.a, cv.a) * 0.5);
      A.set(q[0], q[1], q[2]); N.set(d[0], d[1], d[2]);
      // Decal coordinates read left-to-right for a viewer facing the surface.
      const du = f === 2 ? q[0] * s : f === 0 ? -q[2] * s : -q[0], dv = f === 1 ? (s > 0 ? q[2] : -q[2]) : q[1];
      if (any) {
        T1.set(N.y, N.z, -N.x).cross(N).normalize(); T2.crossVectors(N, T1);
        deform(B.copy(A).addScaledVector(T1, eps)); deform(C.copy(A).addScaledVector(T2, eps)); deform(A);
        B.sub(A); C.sub(A); T1.crossVectors(B, C); if (T1.lengthSq() > 1e-16) N.copy(T1.normalize());
      }
      push(g, A.x, A.y, A.z, N.x, N.y, N.z, wear, du, dv);
    }
    grid(g, base, S[v].length, S[u].length);
  }
  return g;
}

/** Round the corners of a polyline profile [r, y, fillet?]. */
function fillet(pts: number[][], seg: number, closed: boolean): { p: P2; hard: boolean; w: number }[] {
  const out: { p: P2; hard: boolean; w: number }[] = [];
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const c = pts[i];
    if (!closed && (i === 0 || i === n - 1)) { out.push({ p: [c[0], c[1]], hard: true, w: 0 }); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let ax = a[0] - c[0], ay = a[1] - c[1], bx = b[0] - c[0], by = b[1] - c[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    ax /= la; ay /= la; bx /= lb; by /= lb;
    const turn = (-ax * by + ay * bx) * sign; // >0 convex for CCW
    const ang = Math.acos(Math.max(-1, Math.min(1, -(ax * bx + ay * by))));
    const f = c[2] ?? 0;
    const w = turn > 0 ? Math.min(1, ang / 1.2) : 0;
    if (f > 0 && ang > 0.2 && seg > 0) {
      const cut = Math.min(f, la * 0.45, lb * 0.45);
      const p0: P2 = [c[0] + ax * cut, c[1] + ay * cut], p1: P2 = [c[0] + bx * cut, c[1] + by * cut];
      const k = ang > 1.2 ? seg : Math.max(1, seg - 1);
      for (let s = 0; s <= k; s++) {
        const t = s / k, m = 1 - t;
        out.push({ p: [m * m * p0[0] + 2 * m * t * c[0] + t * t * p1[0], m * m * p0[1] + 2 * m * t * c[1] + t * t * p1[1]], hard: false, w: w * (1 - Math.abs(t - 0.5) * 1.6) });
      }
    } else out.push({ p: [c[0], c[1]], hard: c[2] === -1 ? false : c[2] === -2 || ang > 0.75, w });
  }
  return out;
}

/** Walk a profile, yielding strips between hard corners: each entry [x, y, nx, ny, wear]. */
function strips(pts: number[][], seg: number, closed: boolean, outward: 1 | -1, maxStep = 1) {
  const f = fillet(pts, seg, closed);
  if (closed) {
    const k = Math.max(0, f.findIndex((q) => q.hard));
    const rot = [...f.slice(k), ...f.slice(0, k)];
    f.length = 0; f.push(...rot, rot[0]);
  }
  const dense: typeof f = [];
  for (let i = 0; i < f.length; i++) {
    dense.push(f[i]);
    if (i === f.length - 1) break;
    const a = f[i].p, b = f[i + 1].p, n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxStep);
    for (let s = 1; s < n; s++) dense.push({ p: [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n], hard: false, w: 0 });
  }
  const nrm = (i: number): P2 => { const a = dense[i].p, b = dense[i + 1].p, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [(dy / l) * outward, (-dx / l) * outward]; };
  const res: number[][][] = [];
  let cur: number[][] = [];
  const m = dense.length;
  for (let i = 0; i < m; i++) {
    const q = dense[i];
    const prev = i > 0 ? nrm(i - 1) : closed ? nrm(m - 2) : null;
    const next = i < m - 1 ? nrm(i) : closed ? nrm(0) : null;
    const mix = (): P2 => { if (!prev) return next!; if (!next) return prev; const x = prev[0] + next[0], y = prev[1] + next[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    if (q.hard && i > 0 && i < m - 1) {
      cur.push([q.p[0], q.p[1], prev![0], prev![1], q.w * 0.6]); res.push(cur);
      cur = [[q.p[0], q.p[1], next![0], next![1], q.w * 0.6]];
    } else {
      const nn = q.hard && (i === 0 || i === m - 1) ? (i === 0 ? next! : prev!) : mix();
      cur.push([q.p[0], q.p[1], nn[0], nn[1], q.hard ? q.w * 0.5 : q.w]);
    }
  }
  res.push(cur);
  return res;
}

export interface LatheOpts { n?: number; arc?: P2; seg?: number; closed?: boolean; sz?: number }

/** Revolve a [radius, y, fillet] profile around +Y. Travel bottom-outside to top (counter-clockwise in r,y). */
export function lathe(prof: number[][], o: LatheOpts = {}): Part {
  const g = part();
  const maxR = Math.max(...prof.map((q) => q[0]));
  const [a0, a1] = o.arc ?? [0, Math.PI * 2];
  let n = o.n ?? Math.max(8, Math.min(40, Math.round(maxR * 260)));
  n = LOD === 0 ? (n <= 6 ? n : Math.max(6, Math.round(n * (FINE ? 0.9 : 0.8)))) : LOD === 1 ? Math.max(5, Math.round(n * 0.4)) : Math.max(4, Math.round(n * 0.22));
  const segs = Math.max(2, Math.ceil((n * (a1 - a0)) / (Math.PI * 2) - 0.01));
  const sz = o.sz ?? 1;
  const st = strips(prof, L(o.seg ?? (FINE && maxR > 0.09 ? 2 : 1), 0, 0), !!o.closed, 1, L(0.14, 1, 1));
  let len = 0;
  for (const s of st) {
    const base = g.w.length;
    for (let r = 0; r < s.length; r++) {
      if (r) len += Math.hypot(s[r][0] - s[r - 1][0], s[r][1] - s[r - 1][1]);
      const [rad, y, nr, ny, w] = s[r];
      for (let c = 0; c <= segs; c++) {
        const a = a0 + ((a1 - a0) * c) / segs, cs = Math.cos(a), sn = Math.sin(a);
        const nx = nr * cs * sz, nz = nr * sn, l = Math.hypot(nx, ny, nz) || 1;
        push(g, rad * cs, y, rad * sn * sz, nx / l, ny / l, nz / l, w, a * maxR, len);
      }
    }
    grid(g, base, s.length, segs + 1);
  }
  if (o.n !== undefined && o.n <= 6) facet(g);
  return g;
}

/** Give every quad in a lathe its own flat-ish normal. */
function facet(g: Part): Part {
  const out = part();
  for (let t = 0; t < g.i.length; t += 6) {
    const vs = [g.i[t], g.i[t + 1], g.i[t + 2], g.i[t + 5]];
    const A = v3(g.p.slice(vs[0] * 3)), B = v3(g.p.slice(vs[1] * 3)), C = v3(g.p.slice(vs[2] * 3));
    const N = B.sub(A).cross(C.sub(A));
    if (N.lengthSq() < 1e-14) N.set(g.n[vs[0] * 3], g.n[vs[0] * 3 + 1], g.n[vs[0] * 3 + 2]);
    N.normalize();
    const b = out.w.length;
    for (const k of vs) push(out, g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2], N.x, N.y, N.z, g.w[k]);
    out.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  Object.assign(g, out);
  return g;
}

/** Cylinder along Y centred on the origin. */
export function cyl(r: number, h: number, o: LatheOpts & { b?: number; r2?: number; open?: 'bot' | 'both' } = {}): Part {
  const r2 = o.r2 ?? r, b = o.b ?? Math.min(r * 0.2, h * 0.25), y = h / 2;
  const pr: number[][] = [];
  if (o.open !== 'bot' && o.open !== 'both') pr.push([0, -y]);
  if (LOD > 0 || b <= 0) pr.push([r, -y], [r2, y]);
  else if (b < 0.004) pr.push([r - b * 0.6, -y, -1], [r, -y + b, -1], [r2, y - b, -1], [r2 - b * 0.6, y, -1]);
  else pr.push([r, -y, b], [r2, y, b]);
  if (o.open !== 'both') pr.push([0, y]);
  return lathe(pr, o);
}
export function ball(r: number, n = 16): Part {
  const pr: number[][] = [];
  const k = L(Math.max(4, Math.round(n / 2.6)), Math.max(3, Math.round(n / 5.5)), 3);
  for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (i / k) * Math.PI; pr.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r, -1]); }
  return lathe(pr, { n });
}

/** Sweep a circular or custom section along a polyline. */
export function tube(path: V[], r: number, o: { n?: number; smooth?: number; sec?: P2[]; up?: V; caps?: boolean } = {}): Part {
  const g = part();
  let pts = path.map(v3);
  if (path.length > 2) pts = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(o.smooth ?? L(Math.max(6, path.length * 3), Math.max(3, path.length), 3));
  const n = L(o.n ?? 8, Math.max(4, Math.round((o.n ?? 8) / 2)), 3);
  const sec: P2[] = o.sec ?? Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)] as P2);
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const tan = (i: number) => T.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
  tan(0);
  N.copy(o.up ? v3(o.up) : Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
  let len = 0;
  const sn: P2[] = sec.map((_, i) => { const a = sec[(i + sec.length - 1) % sec.length], b = sec[(i + 1) % sec.length]; const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; });
  const cols = sec.length + 1;
  const frames: { N: THREE.Vector3; B: THREE.Vector3; T: THREE.Vector3; s: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    tan(i); B.crossVectors(T, N).normalize(); N.crossVectors(B, T).normalize();
    const s = r;
    frames.push({ N: N.clone(), B: B.clone(), T: T.clone(), s });
    for (let c = 0; c < cols; c++) {
      const k = c % sec.length, q = sec[k], m = sn[k], p = pts[i];
      push(g, p.x + (N.x * q[0] + B.x * q[1]) * s, p.y + (N.y * q[0] + B.y * q[1]) * s, p.z + (N.z * q[0] + B.z * q[1]) * s,
        N.x * m[0] + B.x * m[1], N.y * m[0] + B.y * m[1], N.z * m[0] + B.z * m[1], 0.1, (c / sec.length), len);
    }
  }
  grid(g, 0, pts.length, cols);
  g.rows = pts.length; g.cols = cols;
  if (o.caps) for (const e of [0, pts.length - 1]) {
    const f = frames[e], sg = e ? 1 : -1, p = pts[e], nx = f.T.x * sg, ny = f.T.y * sg, nz = f.T.z * sg;
    const c0 = push(g, p.x, p.y, p.z, nx, ny, nz, 0.2);
    for (let c = 0; c < cols; c++) { const k = (e * cols + c) * 3; push(g, g.p[k], g.p[k + 1], g.p[k + 2], nx, ny, nz, 0.3); }
    for (let c = 0; c < cols - 1; c++) { if (sg > 0) g.i.push(c0, c0 + 1 + c, c0 + 2 + c); else g.i.push(c0, c0 + 2 + c, c0 + 1 + c); }
  }
  return g;
}

/**
 * Extrude a 2D outline (x, y, corner radius) through `depth` along Z, centred, with bevelled rims.
 * `open` drops the -Z face.
 */
export function slab(outline: number[][], depth: number, o: { b?: number; seg?: number; open?: boolean } = {}): Part {
  const b = LOD > 0 ? 0 : o.b ?? Math.min(0.006, depth * 0.3);
  let area = 0;
  for (let i = 0; i < outline.length; i++) { const a = outline[i], c = outline[(i + 1) % outline.length]; area += a[0] * c[1] - c[0] * a[1]; }
  const ol = area < 0 ? [...outline].reverse() : outline;
  const f = fillet(ol.map((q) => [q[0], q[1], LOD === 2 && (q[2] ?? 0) < 0.03 ? 0 : q[2] ?? 0]), L(o.seg ?? 2, 1, 1), true);
  // densify
  const ring2: { p: P2; n: P2 }[] = [];
  const m = f.length;
  for (let i = 0; i < m; i++) {
    const a = f[i].p, c = f[(i + 1) % m].p, pr = f[(i + m - 1) % m].p;
    const d1 = new THREE.Vector2(a[0] - pr[0], a[1] - pr[1]).normalize(), d2 = new THREE.Vector2(c[0] - a[0], c[1] - a[1]).normalize();
    let n = new THREE.Vector2(d1.y + d2.y, -d1.x - d2.x).normalize();
    const k = 1 / Math.max(0.6, n.x * d2.y - n.y * d2.x);
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const steps = LOD === 0 ? Math.max(1, Math.round(len / 0.14)) : 1;
    ring2.push({ p: a, n: [n.x * k, n.y * k] });
    n = new THREE.Vector2(d2.y, -d2.x);
    for (let s = 1; s < steps; s++) ring2.push({ p: [a[0] + ((c[0] - a[0]) * s) / steps, a[1] + ((c[1] - a[1]) * s) / steps], n: [n.x, n.y] });
  }
  const g = part();
  const z = depth / 2, bs = b > 0 ? (b > 0.005 ? 2 : 1) : 0;
  const prof: number[][] = []; // inset, z, nr, nz, wear
  if (bs === 0) prof.push([0, -z, 1, 0, 0.2], [0, z, 1, 0, 0.2]);
  else {
    for (let s = 0; s <= bs; s++) { const a = (s / bs) * Math.PI / 2; prof.push([b * (1 - Math.sin(a)), -z + b * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a), s === bs ? 0.3 : s ? 1 : 0]); }
    for (let s = bs; s >= 0; s--) { const a = (s / bs) * Math.PI / 2; prof.push([b * (1 - Math.sin(a)), z - b * (1 - Math.cos(a)), Math.sin(a), Math.cos(a), s === bs ? 0.3 : s ? 1 : 0]); }
  }
  const cols = ring2.length + 1;
  for (const q of prof) for (let c = 0; c < cols; c++) {
    const e = ring2[c % ring2.length], l = Math.hypot(e.n[0], e.n[1]);
    const x = e.p[0] - e.n[0] * q[0], y = e.p[1] - e.n[1] * q[0];
    push(g, x, y, q[1], (e.n[0] / l) * q[2], (e.n[1] / l) * q[2], q[3], q[4], x, y);
  }
  grid(g, 0, prof.length, cols);
  for (const side of [1, -1]) {
    if (side < 0 && o.open) continue;
    const contour = ring2.map((e) => new THREE.Vector2(e.p[0] - e.n[0] * b, e.p[1] - e.n[1] * b));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const base = g.w.length;
    for (const c of contour) push(g, c.x, c.y, side * z, 0, 0, side, 0, c.x * side, c.y);
    for (const t of tris) {
      const A = contour[t[0]], B = contour[t[1]], C = contour[t[2]];
      const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
      if (ccw === side > 0) g.i.push(base + t[0], base + t[1], base + t[2]); else g.i.push(base + t[0], base + t[2], base + t[1]);
    }
  }
  return g;
}

/** Rounded rectangle outline for slabs. */
export const rrect = (w: number, h: number, r: number): number[][] => [[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]];

export interface Sect { y: number; x: number; z: number; r: number; cz?: number; cx?: number; rz?: number }
/**
 * Loft horizontal rounded-rectangle sections, bottom to top. Each section has half width x,
 * half depth z and corner radius r. Section creases follow the same smoothing rule as lathes.
 */
export function loft(secs: Sect[], o: { c?: number; e?: number; capTop?: boolean | number; capBot?: boolean; crease?: number; warp?: (p: THREE.Vector3) => void } = {}): Part {
  const g = part();
  const c = L((o.c ?? 4) + (FINE && (o.c ?? 4) > 2 ? 1 : 0), Math.max(1, Math.floor((o.c ?? 4) / 2)), 1);
  const e = L(o.e ?? 2, 1, 1);
  // perimeter parameter list: corner index, angle, edge t
  const per: [number, number, number][] = [];
  for (let k = 0; k < 4; k++) { for (let s = 0; s <= c; s++) per.push([k, (k + s / c) * Math.PI / 2, 0]); for (let s = 1; s < e; s++) per.push([k, (k + 1) * Math.PI / 2, s / e]); }
  const at = (S: Sect, i: number, shrink = 1) => {
    const [k, a, t] = per[i % per.length];
    const rx = Math.min(S.r, S.x), rz = Math.min(S.rz ?? S.r, S.z);
    const ctr = (q: number): P2 => [((q & 3) === 0 || (q & 3) === 3 ? 1 : -1) * (S.x - rx), ((q & 3) < 2 ? 1 : -1) * (S.z - rz)];
    let [cx, cz] = ctr(k);
    if (t > 0) { const d = ctr(k + 1); cx += (d[0] - cx) * t; cz += (d[1] - cz) * t; }
    const p = new THREE.Vector3((S.cx ?? 0) + (cx + Math.cos(a) * rx) * shrink, S.y, (S.cz ?? 0) + (cz + Math.sin(a) * rz) * shrink);
    o.warp?.(p);
    return { p, nx: Math.cos(a), nz: Math.sin(a) };
  };
  const n = per.length, R = secs.map((S) => Array.from({ length: n }, (_, i) => at(S, i)));
  // profile normals per column
  const fn = (j: number, i: number) => {
    const a = R[j][i], b = R[j + 1][i];
    const dr = ((b.p.x - a.p.x) * a.nx + (b.p.z - a.p.z) * a.nz), dy = b.p.y - a.p.y, l = Math.hypot(dr, dy) || 1;
    return new THREE.Vector2(dy / l, -dr / l);
  };
  const crease = o.crease ?? 0.72;
  let base = g.w.length, rows = 0;
  const row = (j: number, which: number) => {
    for (let i = 0; i <= n; i++) {
      const q = i % n, { p, nx, nz } = R[j][q];
      const A = j > 0 ? fn(j - 1, q) : null, B = j < secs.length - 1 ? fn(j, q) : null;
      let v: THREE.Vector2, w = 0;
      if (which < 0 && A) { v = A; } else if (which > 0 && B) { v = B; }
      else { v = (A && B ? A.clone().add(B) : (A ?? B)!).clone().normalize(); }
      if (A && B) { const turn = A.x * B.y - A.y * B.x; w = Math.max(0, Math.min(1, turn * 2.2)) * (which ? 0.6 : 1); }
      push(g, p.x, p.y, p.z, nx * v.x, v.y, nz * v.x, w, p.x, p.y);
    }
    rows++;
  };
  for (let j = 0; j < secs.length; j++) {
    const hard = j > 0 && j < secs.length - 1 && fn(j - 1, 0).dot(fn(j, 0)) < crease;
    if (hard) { row(j, -1); grid(g, base, rows, n + 1); base = g.w.length; rows = 0; row(j, 1); } else row(j, 0);
  }
  grid(g, base, rows, n + 1);
  const cap = (j: number, s: number, dome = 0) => {
    const S = secs[j], b0 = g.w.length, rings = dome && LOD < 2 ? [1, 0.7, 0.35] : [1];
    for (const k of rings) for (let i = 0; i <= n; i++) {
      const { p, nx, nz } = at(S, i, k);
      const tilt = dome ? (k * 2 * dome) / Math.min(S.x, S.z) : 0, l = Math.hypot(1, tilt);
      push(g, p.x, p.y + s * dome * (1 - k * k), p.z, (nx * tilt) / l, s / l, (nz * tilt) / l, 0);
    }
    grid(g, b0, rings.length, n + 1);
    const last = b0 + (rings.length - 1) * (n + 1), ci = push(g, S.cx ?? 0, S.y + s * dome, S.cz ?? 0, 0, s, 0);
    for (let i = 0; i < n; i++) { if (s > 0) g.i.push(ci, last + i + 1, last + i); else g.i.push(ci, last + i, last + i + 1); }
  };
  if (o.capTop !== false) cap(secs.length - 1, 1, typeof o.capTop === 'number' ? o.capTop : 0);
  if (o.capBot !== false) cap(0, -1);
  return g;
}

/** The two +X corners of a rounded rectangle in the XZ plane, front to back. */
export function cornerPath(x: number, z: number, r: number, y: number, cz: number, cx: number): V[] {
  const out: V[] = [], c = L(5, 2, 1);
  for (let k = -1; k <= 0; k++) {
    const cxk = cx + x - r, czk = cz + (k < 0 ? -1 : 1) * (z - r);
    for (let s = 0; s <= c; s++) { const a = (k + s / c) * Math.PI / 2; out.push([cxk + Math.cos(a) * r, y, czk + Math.sin(a) * r]); }
  }
  return out;
}

/** Parametric surface. p(u,v) and the outward side is decided by `hint` (a point inside). */
export function surf(nu: number, nv: number, f: (u: number, v: number, out: THREE.Vector3) => void, inside: V, decal?: (u: number, v: number) => P2): Part {
  const g = part();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3();
  const e = 0.01;
  f(0.5, 0.5, A); f(0.51, 0.5, B); f(0.5, 0.51, C);
  const flip = B.sub(A).cross(C.sub(A)).dot(D.copy(A).sub(v3(inside))) < 0 ? -1 : 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    f(u, v, A); f(u + e, v, B); f(u - e, v, C); f(u, v + e, D); f(u, v - e, E);
    const N = B.sub(C).cross(D.sub(E)).normalize().multiplyScalar(flip);
    const d = decal ? decal(u, v) : [u, v];
    push(g, A.x, A.y, A.z, N.x, N.y, N.z, 0, d[0], d[1]);
  }
  grid(g, 0, nv + 1, nu + 1);
  return g;
}

// ---------------- assembly ----------------

export interface Mat { c: number; r: number; m: number; mode?: number; wear?: number }
export interface Place {
  at?: readonly number[]; rot?: V; q?: THREE.Quaternion; s?: number | V;
  /** Decal mode and optional mapping from local position and the part's own coordinates. */
  mode?: number; decal?: (p: THREE.Vector3, d: P2) => P2;
  wear?: number;
  /** Skin blend toward a second bone by row along a tube. */
  blend?: string; aux?: number;
  /** Linear blend toward a second bone by local height over [0, reach]. */
  stretch?: [string, number];
}

export class Builder {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; srf: number[] = []; dec: number[] = []; bone: number[] = []; idx: number[] = [];
  M = new THREE.Matrix4();
  cur = 0; mirror = false;
  boneIds = new Map<string, number>();
  constructor(readonly bones: string[]) { bones.forEach((b, i) => this.boneIds.set(b, i)); }
  id(b: string) {
    const name = this.mirror ? b.replace(/R(_|$|\d)/, 'L$1') : b;
    const i = this.boneIds.get(name); if (i === undefined) throw new Error('no bone ' + name); return i;
  }
  on(b: string) { this.cur = this.id(b); return this; }
  /** Run fn inside a transformed frame. */
  in(at: readonly number[], rot: V | THREE.Quaternion | null, fn: () => void) {
    const prev = this.M;
    const q = rot instanceof THREE.Quaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0] as V)));
    this.M = prev.clone().multiply(new THREE.Matrix4().compose(v3(at), q, new THREE.Vector3(1, 1, 1)));
    fn(); this.M = prev;
  }
  /** Frame at `a` whose +Y runs toward `b` and whose +X leans toward `xHint`. Returns length through fn. */
  along(a: readonly number[], b: readonly number[], xHint: V, fn: (len: number) => void) {
    const A = v3(a), Y = v3(b).sub(A), len = Y.length(); Y.normalize();
    const Z = new THREE.Vector3().crossVectors(v3(xHint), Y).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    this.in(a, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)), () => fn(len));
  }
  add(g: Part, mat: Mat, o: Place = {}) {
    const q = o.q ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0] as V)));
    const s = typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s ?? [1, 1, 1];
    const M = this.M.clone().multiply(new THREE.Matrix4().compose(v3(o.at ?? [0, 0, 0]), q, v3(s)));
    const NM = new THREE.Matrix3().getNormalMatrix(M);
    const flip = M.determinant() < 0 !== this.mirror;
    const base = this.pos.length / 3;
    const mode = o.mode ?? mat.mode ?? 0;
    const c = [(mat.c >> 16) & 255, (mat.c >> 8) & 255, mat.c & 255];
    const b2 = o.blend ? this.id(o.blend) : o.stretch ? this.id(o.stretch[0]) : this.cur;
    const P = new THREE.Vector3(), N = new THREE.Vector3();
    const plain = mode === 0 || mode === 8 || mode === 9;
    for (let k = 0; k < g.w.length; k++) {
      P.fromArray(g.p, k * 3); N.fromArray(g.n, k * 3);
      let d: P2 = plain ? [0, 0] : [g.d[k * 2], g.d[k * 2 + 1]];
      if (o.decal) d = o.decal(P, d);
      const lin = o.stretch ? Math.max(0, Math.min(255, Math.round((P.y / o.stretch[1]) * 255))) : -1;
      P.applyMatrix4(M); N.applyMatrix3(NM).normalize();
      if (this.mirror) { P.x = -P.x; N.x = -N.x; }
      this.pos.push(P.x, P.y, P.z); this.nrm.push(N.x, N.y, N.z);
      this.col.push(c[0], c[1], c[2], 255);
      const aux = o.aux ?? Math.min(1, g.w[k] * (o.wear ?? mat.wear ?? 1)) * 255;
      this.srf.push(Math.round(mat.r * 255), Math.round(mat.m * 255), Math.round(aux), mode);
      this.dec.push(d[0], d[1]);
      const t = o.blend && g.rows ? Math.min(1, Math.floor(k / g.cols!) / (g.rows - 1)) : 0;
      this.bone.push(this.cur, b2, lin >= 0 ? lin : Math.round(t * t * (3 - 2 * t) * 255));
    }
    for (let k = 0; k < g.i.length; k += 3) {
      // drop degenerate triangles (lathe poles)
      const [a, b, c3] = [g.i[k] * 3, g.i[k + 1] * 3, g.i[k + 2] * 3], G = g.p;
      const ux = G[b] - G[a], uy = G[b + 1] - G[a + 1], uz = G[b + 2] - G[a + 2], vx = G[c3] - G[a], vy = G[c3 + 1] - G[a + 1], vz = G[c3 + 2] - G[a + 2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-10) continue;
      if (flip) this.idx.push(base + g.i[k], base + g.i[k + 2], base + g.i[k + 1]); else this.idx.push(base + g.i[k], base + g.i[k + 1], base + g.i[k + 2]);
    }
    return this;
  }
}

/** Point on a rounded-rectangle footprint at arc distance `s` from the front centre (-Z), positive toward -X. */
export function frontArc(x: number, z: number, rx: number, rz: number, s: number): P2 {
  const flat = x - rx, sg = s < 0 ? 1 : -1, a = Math.abs(s);
  if (a <= flat) return [sg * a, -z];
  const arcLen = (Math.PI / 2) * (rx + rz) / 2, u = a - flat;
  if (u >= arcLen) return [sg * x, -z + rz + (u - arcLen)];
  const t = (u / arcLen) * Math.PI / 2;
  return [sg * (flat + Math.sin(t) * rx), -z + rz - Math.cos(t) * rz];
}
