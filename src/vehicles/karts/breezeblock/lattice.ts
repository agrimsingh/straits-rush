/** Perforated triangular lattice panels and welded tube joints. */
import { Geo, cross, dot, ellipseProfile, exact, fillet, len, madd, mix3, mul, norm, sub, sweep, type Builder, type MaterialRef, type P3, type PartOpts, type V2, type V3 } from '../kit';

/** Flat quad or triangle whose winding follows `n`. */
export function face(g: Geo, pts: readonly V3[], n: V3, ao?: readonly number[], normals?: readonly V3[]) {
  const b = g.count;
  if (ao && !g.ao) g.ao = new Array<number>(b).fill(1);
  pts.forEach((p, i) => {
    g.vertex(p, normals?.[i] ?? n, p[0] + p[2], p[1] + p[2] * 0.5);
    if (g.ao) g.ao.push(ao?.[i] ?? 1);
  });
  const flip = dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), n) < 0;
  for (let i = 1; i < pts.length - 1; i++) if (flip) g.tri(b, b + i + 1, b + i); else g.tri(b, b + i, b + i + 1);
}

export interface LatticeOpts {
  /** Triangles along the bottom edge and rows up the panel. */
  cols: number; rows: number;
  /** Half-width of the web between openings. */
  web?: number;
  depth?: number;
  /** Direction the outer face looks. */
  out: V3;
  /** Also build the rear face, for panels seen from both sides. */
  back?: boolean;
  /** Skip the opening walls at LOD 1. */
  flat?: boolean;
}

export interface Lattice { skin: Geo; holes: Geo; map: (u: number, v: number, lift?: number) => P3; normal: (u: number, v: number) => P3 }

/**
 * Bilinear patch with corners a (0,0), b (1,0), c (1,1), d (0,1), filled with alternating
 * triangular openings. LOD 0 and 1 cut real openings with walls; LOD 2 paints them on.
 */
export function lattice(lod: number, [A, B, C, D]: readonly [V3, V3, V3, V3], o: LatticeOpts): Lattice {
  const at = (u: number, v: number) => mix3(mix3(A, B, u), mix3(D, C, u), v);
  const sgn = dot(cross(sub(B, A), sub(D, A)), o.out) < 0 ? -1 : 1;
  const normal = (u: number, v: number) => mul(norm(cross(sub(at(u + 0.01, v), at(u - 0.01, v)), sub(at(u, v + 0.01), at(u, v - 0.01)))), sgn);
  const map = (u: number, v: number, lift = 0) => madd(at(u, v), normal(u, v), lift);
  const skin = new Geo(), holes = new Geo();
  const W = (len(sub(B, A)) + len(sub(C, D))) / 2, H = (len(sub(D, A)) + len(sub(C, B))) / 2;
  const web = o.web ?? 0.011, depth = o.depth ?? 0.028, cw = 1 / o.cols, ch = 1 / o.rows;

  if (lod === 2) {
    face(skin, [A, B, C, D], normal(0.5, 0.5));
    if (o.back) face(skin, [A, B, C, D].map((p) => madd(p, normal(0.5, 0.5), -depth)), mul(normal(0.5, 0.5), -1));
  }
  for (let r = 0; r < o.rows; r++) for (let i = -1; i < o.cols * 2; i++) {
    const up = ((i % 2) + 2) % 2 === 0, x = i * cw / 2, y0 = r * ch, y1 = y0 + ch;
    const tri: V2[] = up ? [[x, y0], [x + cw, y0], [x + cw / 2, y1]] : [[x, y1], [x + cw / 2, y0], [x + cw, y1]];
    const half = i < 0 || i === o.cols * 2 - 1;
    const cell: V2[] = half ? tri.map(([u, v]) => [Math.min(1, Math.max(0, u)), v] as V2) : tri;
    const cu = cell.reduce((s, p) => s + p[0], 0) / 3, cv = cell.reduce((s, p) => s + p[1], 0) / 3;
    const N = normal(cu, cv), M = mul(N, -1);
    const O = cell.map(([u, v]) => map(u, v));
    if (half) {
      if (lod < 2) { face(skin, O, N); if (o.back) face(skin, O.map((p) => madd(p, N, -depth)), M); }
      continue;
    }
    // Inset each edge by the web width, measured in metres.
    const Q = cell.map(([u, v]) => [u * W, v * H]);
    const L = [0, 1, 2].map((k) => Math.hypot(Q[(k + 1) % 3][0] - Q[(k + 2) % 3][0], Q[(k + 1) % 3][1] - Q[(k + 2) % 3][1]));
    const per = L[0] + L[1] + L[2];
    const ix = (Q[0][0] * L[0] + Q[1][0] * L[1] + Q[2][0] * L[2]) / per, iy = (Q[0][1] * L[0] + Q[1][1] * L[1] + Q[2][1] * L[2]) / per;
    const area = Math.abs((Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[2][0] - Q[0][0]) * (Q[1][1] - Q[0][1]));
    const rad = area / per;
    const inset = (d: number, lift: number) => Q.map(([qx, qy]) => { const k = 1 - d / rad; return map((ix + (qx - ix) * k) / W, (iy + (qy - iy) * k) / H, lift); });
    const ctr = map(ix / W, iy / H);
    if (lod === 2) {
      face(holes, inset(web, 0.006), N);
      if (o.back) face(holes, inset(web, -depth - 0.006), M);
      continue;
    }
    const bev = lod === 0 ? 0.004 : 0;
    const F = inset(web, 0), I = bev ? inset(web + bev, -bev) : F, K = inset(web + bev, -depth);
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      const inward = norm(sub(ctr, mix3(F[k], F[j], 0.5)));
      face(skin, [O[k], O[j], F[j], F[k]], N);
      if (bev) face(skin, [F[k], F[j], I[j], I[k]], norm(madd(N, inward, 1)), [1, 1, 0.95, 0.95]);
      if (!(o.flat && lod === 1)) face(skin, [I[k], I[j], K[j], K[k]], inward, [0.9, 0.9, 0.5, 0.5]);
      if (o.back) face(skin, [madd(O[k], N, -depth), madd(O[j], N, -depth), K[j], K[k]], M);
    }
  }
  return { skin, holes, map, normal };
}

/** Round tube with a fixed side count per LOD. */
export function rod(b: Builder, pts: readonly V3[], r: number, o: { closed?: boolean; caps?: boolean; sides?: number } = {}): Geo {
  const n = o.sides ?? b.pick(r > 0.013 ? 8 : 6, r > 0.013 ? 5 : 4, 3);
  const k = n === 3 ? 1.25 : 1;
  const profile: V2[] = Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r * k, Math.sin((i / n) * Math.PI * 2) * r * k]);
  return exact(() => sweep(pts, 0, 0, { profile, closed: o.closed, caps: o.caps ?? false }));
}

/** Tube bent through corners with a mandrel radius. */
export const bent = (b: Builder, pts: readonly V3[], r: number, bend = 0.06, closed = false) =>
  rod(b, b.lo && bend < 0.1 ? pts : (exact(() => fillet(pts, bend, b.hi ? 3 : 1, closed)) as unknown as V3[]), r, { closed });

export interface FrameMats { tube: MaterialRef; weld: MaterialRef; lug: MaterialRef }

/** Collects one side's tubes and joints, then adds both sides. */
export class Frame {
  private tubes = new Geo(); private welds = new Geo(); private lugs = new Geo();
  constructor(private b: Builder, private m: FrameMats) {}

  run(pts: readonly V3[], r: number, bend = 0.06) { this.tubes.merge(bent(this.b, pts, r, bend)); return this; }

  /** Straight member welded into nodes at both ends. */
  link(p: V3, q: V3, r: number, ends: 'weld' | 'lug' | 'none' = 'weld', host = 0.018) {
    this.tubes.merge(rod(this.b, [p, q], r));
    if (ends !== 'none') for (const [a, c] of [[p, q], [q, p]]) this.joint(a, c, r, ends, host);
    return this;
  }

  /** Joint where a member leaves node `a` toward `c`. */
  joint(a: V3, c: V3, r: number, kind: 'weld' | 'lug' = 'weld', host = 0.018) {
    const d = norm(sub(c, a)), at = (s: number) => madd(a, d, s);
    if (kind === 'lug') {
      if (!this.b.hi) return this;
      // Cast socket: a tapered sleeve gripping the tube, with a raised lip.
      const L = host + Math.max(0.03, r * 2.6);
      this.lugs.merge(exact(() => sweep([at(0), at(L), at(L + 0.006)], 0, 0, { profile: ellipseProfile(r, r, 8), caps: false, scale: (t) => { const s = t < 0.1 ? 1.6 : t < 0.99 ? 1.32 : 1; return [s, s]; } })));
    } else if (this.b.hi) {
      // Weld bead where the branch meets its host tube.
      const s = host * 0.85;
      this.welds.merge(exact(() => sweep([at(s - 0.004), at(s + 0.012)], 0, 0, { profile: ellipseProfile(r, r, 8), caps: false, scale: (t) => { const k = t < 0.5 ? 1.35 : 1; return [k, k]; } })));
    }
    return this;
  }

  /** Triangular gusset plate in the corner between two members leaving `a`. */
  gusset(a: V3, p: V3, q: V3, size = 0.07, t = 0.006) {
    if (!this.b.hi) return this;
    const u = norm(sub(p, a)), v = norm(sub(q, a)), n = norm(cross(u, v));
    const P = [a, madd(a, u, size), madd(a, v, size)];
    const F = P.map((x) => madd(x, n, t / 2)), K = P.map((x) => madd(x, n, -t / 2));
    face(this.lugs, F, n); face(this.lugs, K, mul(n, -1));
    face(this.lugs, [F[1], F[2], K[2], K[1]], norm(sub(mix3(P[1], P[2], 0.5), a)));
    return this;
  }

  done(o: PartOpts = {}, mirror = true) {
    for (const [m, g, x] of [[this.m.tube, this.tubes, {}], [this.m.weld, this.welds, { noOcclude: true }], [this.m.lug, this.lugs, { noOcclude: true }]] as [MaterialRef, Geo, PartOpts][]) {
      if (!g.triangles) continue;
      if (mirror) this.b.pair(m, g, { ...o, ...x }); else this.b.add(m, g, { ...o, ...x });
    }
  }
}
