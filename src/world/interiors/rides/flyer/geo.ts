// Modelling helpers over the shared interior batch.
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { Batch, type Surf, type V3 } from '../../kit/batch';

export type P2 = [number, number];
export type { V3, Surf };

/** Patterns read by the cabin material. */
export const P = { plain: 0, paint: 1, floor: 16, stone: 17, perf: 18, metal: 19, panel: 20, lamp: 21, sign: 22, grille: 23, ext: 26, extLed: 27, screen: 28, cloth: 24, strip: 25 } as const;

const cache = new Map<string, Surf>();
export function S(c: number, r = 0.5, p: number = P.paint, m = 0, e = 0): Surf {
  const k = `${c},${r},${p},${m},${e}`;
  let s = cache.get(k);
  if (!s) cache.set(k, (s = { c, r, p, m, e }));
  return s;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Quad facing roughly along n. */
export function face(b: Batch, a: V3, c: V3, d: V3, e: V3, n: V3, uv?: [number, number, number, number], su = 1, sv = 1) {
  const k = cross(sub(d, a), sub(e, c));
  if (dot(k, n) >= 0) b.quad(a, c, d, e, uv, su, sv);
  else b.quad(c, a, e, d, uv && [uv[2], uv[1], uv[0], uv[3]], su, sv);
}

/** Smooth grid. `n` gives the outward direction, used to orient the winding. */
export function grid(b: Batch, nu: number, nv: number, f: (u: number, v: number) => V3, n: (u: number, v: number) => V3, uv: (u: number, v: number, p: V3) => P2, exact = false) {
  const base = b.count, e = 1e-3;
  const mid = cross(sub(f(0.51, 0.5), f(0.49, 0.5)), sub(f(0.5, 0.51), f(0.5, 0.49)));
  const flip = dot(mid, n(0.5, 0.5)) < 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = f(u, v);
    let q: V3;
    if (exact) q = n(u, v);
    else {
      q = cross(sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e))));
      if (flip) q = [-q[0], -q[1], -q[2]];
    }
    const t = uv(u, v, p);
    b.vert(p[0], p[1], p[2], q[0], q[1], q[2], t[0], t[1]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = base + j * (nu + 1) + i, m = k + nu + 1;
    if (!flip) { b.tri(k, k + 1, m + 1); b.tri(k, m + 1, m); } else { b.tri(k, m + 1, k + 1); b.tri(k, m, m + 1); }
  }
}

export interface Station { p: V3; a: V3; b: V3 }

/**
 * Sweep a closed or open profile [along a, along b][] through stations. Each profile edge is its own
 * strip; `round` smooths across edges. Faces point away from the profile's centroid.
 */
export function sweep(b: Batch, st: Station[], prof: P2[], o: { closed?: boolean; round?: boolean; caps?: boolean } = {}) {
  const closed = o.closed ?? true, n = prof.length, m = closed ? n : n - 1;
  let ca = 0, cb = 0;
  for (const q of prof) { ca += q[0] / n; cb += q[1] / n; }
  // signed area decides outward
  let area = 0;
  for (let i = 0; i < n; i++) { const p = prof[i], q = prof[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area >= 0 ? 1 : -1;
  const en = (i: number): P2 => { const p = prof[i % n], q = prof[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [(dy / l) * sg, (-dx / l) * sg]; };
  const at = (s: Station, q: P2): V3 => [s.p[0] + s.a[0] * q[0] + s.b[0] * q[1], s.p[1] + s.a[1] * q[0] + s.b[1] * q[1], s.p[2] + s.a[2] * q[0] + s.b[2] * q[1]];
  const len = [0];
  for (let i = 1; i < st.length; i++) len.push(len[i - 1] + Math.hypot(...sub(st[i].p, st[i - 1].p)));
  const s0 = st[0], dir = sub(st[1].p, s0.p);
  // Winding: moving along the path then along the profile.
  const flip = dot(cross(s0.a, s0.b), dir) * sg < 0;
  const put = (s: Station, q: P2, nn: P2, u: number, v: number) => {
    const p = at(s, q);
    return b.vert(p[0], p[1], p[2], s.a[0] * nn[0] + s.b[0] * nn[1], s.a[1] * nn[0] + s.b[1] * nn[1], s.a[2] * nn[0] + s.b[2] * nn[1], u, v);
  };
  const link = (k: number, stride: number) => {
    for (let i = 0; i < st.length - 1; i++) {
      const j = k + i * stride, l = j + stride;
      if (!flip) { b.tri(j, j + 1, l + 1); b.tri(j, l + 1, l); } else { b.tri(j, l + 1, j + 1); b.tri(j, l, l + 1); }
    }
  };
  if (o.round) {
    const k = b.count;
    const vn = prof.map((_, i): P2 => {
      const p = i > 0 || closed ? en((i + n - 1) % n) : en(0), q = i < m ? en(i) : en(m - 1);
      return [p[0] + q[0], p[1] + q[1]];
    });
    const per = [0];
    for (let i = 1; i <= m; i++) per.push(per[i - 1] + Math.hypot(prof[i % n][0] - prof[i - 1][0], prof[i % n][1] - prof[i - 1][1]));
    st.forEach((s, i) => { for (let e = 0; e <= m; e++) put(s, prof[e % n], vn[e % n], len[i], per[e]); });
    for (let e = 0; e < m; e++) link(k + e, m + 1);
  } else {
    let v = 0;
    for (let e = 0; e < m; e++) {
      const p = prof[e], q = prof[(e + 1) % n], w = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (w < 1e-6) continue;
      const nn = en(e), k = b.count;
      st.forEach((s, i) => { put(s, p, nn, len[i], v); put(s, q, nn, len[i], v + w); });
      link(k, 2);
      v += w;
    }
  }
  if (o.caps) for (const [i, j] of [[0, 1], [st.length - 1, st.length - 2]]) {
    const s = st[i], nn = norm(sub(s.p, st[j].p)), c = at(s, [ca, cb]);
    const k = b.vert(c[0], c[1], c[2], nn[0], nn[1], nn[2], ca, cb);
    for (const q of prof) { const p = at(s, q); b.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], q[0], q[1]); }
    const out = dot(cross(s.a, s.b), nn) * sg > 0;
    for (let e = 0; e < n; e++) { const x = k + 1 + e, y = k + 1 + ((e + 1) % n); out ? b.tri(k, x, y) : b.tri(k, y, x); }
  }
}

/** Chamfered rectangle profile centred on a, spanning b0..b1. */
export function rect(w: number, b0: number, b1: number, c = 0.008): P2[] {
  const h = w / 2;
  c = Math.min(c, h / 2, (b1 - b0) / 2);
  return [[-h + c, b0], [h - c, b0], [h, b0 + c], [h, b1 - c], [h - c, b1], [-h + c, b1], [-h, b1 - c], [-h, b0 + c]];
}
export const circle = (r: number, n = 12): P2[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);

/** Stations along a polyline with a stable frame. */
export function path(pts: V3[], up: V3 = [0, 1, 0]): Station[] {
  return pts.map((p, i) => {
    const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const u: V3 = Math.abs(dot(d, up)) > 0.95 ? [1, 0, 0] : up;
    const a = norm(cross(d, u));
    return { p, a, b: cross(a, d) };
  });
}

/** Round tube through points. */
export const tube = (b: Batch, pts: V3[], r: number, n = 10, caps = true) => sweep(b, path(pts), circle(r, n), { round: true, caps });
/** Straight member with a chamfered section. */
export const bar = (b: Batch, p: V3, q: V3, w: number, h: number, up: V3 = [0, 1, 0], c = 0.006) => sweep(b, path([p, q], up), rect(w, -h / 2, h / 2, c), { caps: true });

/** Rounded rectangle outline in plan, counter-clockwise in (x, y). */
export function rrect(hw: number, hd: number, r: number, n = 4): P2[] {
  const out: P2[] = [];
  r = Math.min(r, hw, hd);
  for (let k = 0; k < 4; k++) {
    const cx = (k === 0 || k === 3 ? 1 : -1) * (hw - r), cy = (k < 2 ? 1 : -1) * (hd - r);
    for (let i = 0; i <= n; i++) { const a = ((k + i / n) * Math.PI) / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  }
  return out;
}

/** Flat polygon with holes, mapped from 2D by `map`. */
export function sheet(b: Batch, ring: P2[], n: V3, map: (u: number, v: number) => V3, holes: P2[][] = [], uv: (u: number, v: number) => P2 = (u, v) => [u, v]) {
  const all = [ring, ...holes].flat(), vec = (r: P2[]) => r.map((p) => new Vector2(p[0], p[1]));
  const tris = ShapeUtils.triangulateShape(vec(ring), holes.map(vec));
  const pts = all.map((p) => map(p[0], p[1])), base = b.count;
  pts.forEach((p, i) => { const t = uv(all[i][0], all[i][1]); b.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); });
  for (const [i, j, k] of tris) dot(cross(sub(pts[j], pts[i]), sub(pts[k], pts[i])), n) >= 0 ? b.tri(base + i, base + j, base + k) : b.tri(base + i, base + k, base + j);
}

/**
 * Slab with rounded plan corners and softened top and bottom edges, in the current frame.
 * `puff` bulges the top.
 */
export function slab(b: Batch, cx: number, y0: number, cz: number, w: number, h: number, d: number, r = 0.03, e = 0.01, n = 3, puff = 0) {
  e = Math.min(e, h / 2.2, w / 4, d / 4);
  const lv: [number, number, number][] = [[e, 0, -0.8], [e * 0.3, e * 0.3, -0.5], [0, e, 0], [0, h - e, 0], [e * 0.3, h - e * 0.3, 0.5], [e, h, 0.8]];
  const rings = lv.map(([i]) => rrect(w / 2 - i, d / 2 - i, Math.max(0.002, r - i), n));
  const N = rings[0].length, base = b.count;
  let per = 0;
  for (let i = 0; i <= N; i++) {
    const k = i % N, q = rings[2][k];
    if (i) per += Math.hypot(q[0] - rings[2][i - 1][0], q[1] - rings[2][i - 1][1]);
    const a = (Math.floor(k / (n + 1)) + (k % (n + 1)) / n) * (Math.PI / 2), nx = Math.cos(a), nz = Math.sin(a);
    lv.forEach(([, y, t], j) => { const p = rings[j][k]; b.vert(cx + p[0], y0 + y, cz + p[1], nx * (1 - Math.abs(t) * 0.6), t, nz * (1 - Math.abs(t) * 0.6), per, y); });
  }
  const L = lv.length;
  for (let i = 0; i < N; i++) for (let j = 0; j < L - 1; j++) {
    const p = base + i * L + j, q = p + L;
    b.tri(p, p + 1, q + 1); b.tri(p, q + 1, q);
  }
  const top = rings[L - 1];
  const k0 = b.count;
  b.vert(cx, y0 + h + puff, cz, 0, 1, 0, cx, cz);
  const inner = rrect((w / 2 - e) * 0.8, (d / 2 - e) * 0.8, Math.max(0.002, r), n);
  for (const p of inner) b.vert(cx + p[0], y0 + h + puff * 0.85, cz + p[1], 0, 1, 0, cx + p[0], cz + p[1]);
  for (const p of top) b.vert(cx + p[0], y0 + h, cz + p[1], 0, 1, 0, cx + p[0], cz + p[1]);
  const k1 = b.count;
  b.vert(cx, y0, cz, 0, -1, 0, cx, cz);
  for (const p of rings[0]) b.vert(cx + p[0], y0, cz + p[1], 0, -1, 0, cx + p[0], cz + p[1]);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = k0 + 1, o = a + N;
    b.tri(k0, a + j, a + i); b.tri(a + i, a + j, o + j); b.tri(a + i, o + j, o + i);
    b.tri(k1, k1 + 1 + i, k1 + 1 + j);
  }
}

/** Run f with the frame's +Y along `dir` at p. */
export function along(b: Batch, p: V3, dir: V3, f: () => void) {
  const d = new Vector3(...dir).normalize();
  const rx = Math.atan2(d.z, d.y), rz = Math.asin(Math.max(-1, Math.min(1, -d.x)));
  b.push(p[0], p[1], p[2], 0, rx, rz); f(); b.pop();
}
