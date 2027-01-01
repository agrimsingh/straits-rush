// Pure plan helpers shared by the Raffles Place towers. No three.js.
import { ringCCW, toLocal2, toWorld2, type Anchor, type DeckSurface, type LandmarkPath, type Ring, type Vec2, type Vec3 } from '../_kit/pure';

export type P2 = [number, number];

/** Axis-aligned square of half-width a, rotated by rot (CCW from above). */
export const square = (a: number, rot = 0): P2[] => turn([[-a, -a], [-a, a], [a, a], [a, -a]], rot);
/** Square turned 45 degrees whose corners sit `tip` metres from the centre. */
export const diamond = (tip: number): P2[] => [[0, -tip], [-tip, 0], [0, tip], [tip, 0]];
/** Intersection of an axis square (half-width a) and a diamond (half-diagonal d), 8 vertices. */
export function octo(a: number, d: number): P2[] {
  const k = Math.min(a - 0.01, Math.max(0.01, d - a));
  return [[k, -a], [-k, -a], [-a, -k], [-a, k], [-k, a], [k, a], [a, k], [a, -k]];
}
/** Rotate points CCW seen from above (same sense as rotation.y) and move them. */
export function turn(r: Ring, rot: number, x = 0, z = 0): P2[] {
  const c = Math.cos(rot), s = Math.sin(rot);
  return r.map(([px, pz]) => [x + px * c + pz * s, z - px * s + pz * c]);
}
/** Four-fold copies of a shape. */
export const four = (r: Ring, rot = 0): P2[][] => [0, 1, 2, 3].map((i) => turn(r, rot + (i * Math.PI) / 2));
export const circle = (r: number, n = 24, x = 0, z = 0): P2[] =>
  Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 6.283185), z - r * Math.sin((i / n) * 6.283185)]);

/**
 * Outer boundary of the union of convex polygons around the origin (star-shaped result).
 * Rays through every vertex and every crossing find the outermost supporting edge.
 */
export function union(shapes: readonly Ring[]): P2[] {
  const edges: { a: Vec2; b: Vec2; s: number }[] = [];
  shapes.forEach((sh, s) => ringCCW(sh).forEach((a, i, r) => edges.push({ a, b: r[(i + 1) % r.length], s })));
  const angs: number[] = [];
  // angle increases CCW seen from above
  const ang = (x: number, z: number) => { const t = Math.atan2(-z, x); return t < 0 ? t + Math.PI * 2 : t; };
  for (const e of edges) angs.push(ang(e.a[0], e.a[1]));
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const e = edges[i], f = edges[j];
    if (e.s === f.s) continue;
    const rx = e.b[0] - e.a[0], rz = e.b[1] - e.a[1], sx = f.b[0] - f.a[0], sz = f.b[1] - f.a[1];
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) continue;
    const qx = f.a[0] - e.a[0], qz = f.a[1] - e.a[1];
    const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
    if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) angs.push(ang(e.a[0] + rx * t, e.a[1] + rz * t));
  }
  angs.sort((p, q) => p - q);
  const A: number[] = [];
  for (const t of angs) if (!A.length || t - A[A.length - 1] > 1e-5) A.push(t);
  if (A[0] + Math.PI * 2 - A[A.length - 1] < 1e-5) A.pop();
  // distance along ray from origin to segment
  const hit = (i: number, t: number, slack = 1e-6) => {
    const { a, b } = edges[i], dx = Math.cos(t), dz = -Math.sin(t);
    const sx = b[0] - a[0], sz = b[1] - a[1], den = dx * sz - dz * sx;
    if (Math.abs(den) < 1e-12) return -1;
    const r = (a[0] * sz - a[1] * sx) / den, u = (a[0] * dz - a[1] * dx) / den;
    return u > -slack && u < 1 + slack && r > 0 ? r : -1;
  };
  const best = A.map((t, i) => {
    const t1 = i + 1 < A.length ? A[i + 1] : A[0] + Math.PI * 2, m = (t + t1) / 2;
    let bi = -1, br = 0;
    for (let k = 0; k < edges.length; k++) { const r = hit(k, m); if (r > br) { br = r; bi = k; } }
    return bi;
  });
  const out: P2[] = [];
  const push = (t: number, r: number) => {
    const p: P2 = [Math.cos(t) * r, -Math.sin(t) * r], q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p);
  };
  for (let i = 0; i < A.length; i++) {
    const prev = best[(i + A.length - 1) % A.length], cur = best[i];
    if (prev === cur) continue;
    const rp = hit(prev, A[i], 1e-3), rc = hit(cur, A[i], 1e-3);
    if (Math.abs(rp - rc) > 0.1) push(A[i], rp);
    push(A[i], rc);
  }
  return simplify(out);
}

/** Drop collinear and duplicate vertices. */
export function simplify(r: Ring, tol = 0.08): P2[] {
  const pts: P2[] = r.map((p) => [p[0], p[1]]);
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 3; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      if (Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l < tol) { pts.splice(i, 1); changed = true; i--; }
    }
  }
  return pts;
}

/** Frame for a site: origin on the tower centre, local +X turned `deg` degrees clockwise from east. */
export const siteFrame = (x: number, z: number, deg: number) => ({ origin: [x, 4, z] as Vec3, rotationY: (-deg * Math.PI) / 180 });
export const fromWorld = (f: ReturnType<typeof siteFrame>, r: Ring): P2[] => r.map((p) => { const q = toLocal2(f, p); return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; });
export const toSite = (f: ReturnType<typeof siteFrame>, p: Vec2): P2 => toWorld2(f, p);
/** Heading that faces along (dx, dz). */
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/**
 * Rooftop take-off: a drivable deck strip from `from` to the lip `to`, a launch path and anchor,
 * and a glide line continuing out and down. `clear` keeps the glide level for that many metres past the lip.
 */
export function rooftopLaunch(o: { id: string; deck: Ring; y: number; from: Vec2; to: Vec2; width: number; glide?: number; drop?: number; clear?: number; note: string }) {
  const dx = o.to[0] - o.from[0], dz = o.to[1] - o.from[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
  const h = headingOf(ux, uz), G = o.glide ?? 160, D = o.drop ?? 40;
  const at = (s: number, dy = 0): Vec3 => [o.to[0] + ux * s, o.y + dy, o.to[1] + uz * s];
  const surface: DeckSurface = { id: `${o.id}-deck`, ring: o.deck, y: o.y, material: 'concrete', thickness: 2 };
  const paths: LandmarkPath[] = [
    { id: `${o.id}-run`, kind: 'launch', points: [[o.from[0], o.y, o.from[1]], at(-L / 2), at(0)], width: o.width, clearance: 8, note: o.note },
    { id: `${o.id}-glide`, kind: 'glide', points: [at(0), ...(o.clear ? [at(o.clear)] : []), at(G * 0.25, -D * 0.12), at(G * 0.6, -D * 0.5), at(G, -D)], width: Math.max(o.width, 12), clearance: 10, note: `Glide away from ${o.id}. ${o.note}` },
  ];
  const anchors: Anchor[] = [
    { id: `${o.id}-launch`, kind: 'launch', pos: at(0), heading: h, radius: o.width / 2, note: o.note },
    { id: `${o.id}-start`, kind: 'spawn', pos: [o.from[0], o.y, o.from[1]], heading: h, radius: 3, note: 'Start of the rooftop take-off run' },
  ];
  return { surface, paths, anchors };
}
