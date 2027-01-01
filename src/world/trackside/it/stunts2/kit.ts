// Builds stunt structures out of separate modules: bevelled sheets, slabs, blocks and members.
import { E, Frame, UP, add, cross, dot, lerp, mat, mul, norm, sub, type Geo, type Mat, type V3 } from '../../geo';
import { Pen } from '../stunts/kit';
import { codeOf, pack, type Kind, type Paint } from './shader';

export interface Surf { k: Kind; c: number | V3; r?: number; m?: number; p?: number; paint?: Paint; size?: [number, number]; ao?: number }
const ROUGH: Partial<Record<Kind, number>> = { ply: 0.8, hdpe: 0.6, concrete: 0.9, stone: 0.8, metal: 0.5, rubber: 0.9, wood: 0.75, lamp: 0.3, tread: 0.65, void: 1 };

export type At = (x: number, y: number, h: number) => V3;

export class Build extends Pen {
  constructor(g: Geo, readonly wet: boolean, fine: boolean) { super(g, 0, 0, fine); g.ext = [0, 0, 0, 0]; }

  m(s: Surf): Mat {
    const p = s.paint && s.size ? pack(s.size[0], s.size[1]) : s.p ?? 0;
    return mat(s.c, { pat: codeOf(s.k, s.paint, this.wet), rough: s.r ?? ROUGH[s.k] ?? 0.7, metal: s.m ?? 0, glow: p, mode: E.none, ao: s.ao ?? 1 });
  }
  /** Marks the following faces as one module spanning [x0, x0+w] × [y0, y0+h] in uv. */
  mod(x0 = 0, y0 = 0, w = 0, h = 0) { this.g.ext = [x0, y0, w, h]; return this; }

  /** Flat quad over [x0,x1]×[y0,y1] of a surface. */
  patch(at: At, x0: number, x1: number, y0: number, y1: number, h: number, m: Mat, out: V3, nx = 1, ny = 1, ao?: (x: number, y: number) => number) {
    this.grid(nx, ny, (a, b) => at(lerp(x0, x1, a), lerp(y0, y1, b), h), m, out, (a, b) => [lerp(x0, x1, a), lerp(y0, y1, b)], ao && ((a, b) => ao(lerp(x0, x1, a), lerp(y0, y1, b))));
  }

  /**
   * One module lying on a surface: a top inset by `gap`, chamfered edges and sides down to `-depth`.
   * `tilt` lifts one corner slightly so neighbouring modules catch the light differently.
   */
  slab(at: At, x0: number, x1: number, y0: number, y1: number, m: Mat, out: V3, o: { gap?: number; ch?: number; depth?: number; h?: number; nx?: number; ny?: number; tilt?: [number, number]; edge?: Mat; ao?: (x: number, y: number) => number } = {}) {
    const gap = (o.gap ?? 0.02) / 2, ch = Math.min(o.ch ?? 0.02, (x1 - x0) / 4, (y1 - y0) / 4), depth = o.depth ?? 0.05, h = o.h ?? 0;
    const a0 = x0 + gap, a1 = x1 - gap, b0 = y0 + gap, b1 = y1 - gap, nx = o.nx ?? 1, ny = o.ny ?? 1;
    const [tx, ty] = o.tilt ?? [0, 0], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const P = (x: number, y: number, d = 0) => at(x, y, h + d + tx * (x - cx) + ty * (y - cy));
    this.mod(a0, b0, a1 - a0, b1 - b0);
    if (!this.fine) { this.patch(at, x0, x1, y0, y1, h, m, out, 1, Math.min(ny, 2), o.ao); this.mod(); return; }
    const i0 = a0 + ch, i1 = a1 - ch, j0 = b0 + ch, j1 = b1 - ch;
    this.grid(nx, ny, (a, b) => P(lerp(i0, i1, a), lerp(j0, j1, b)), m, out, (a, b) => [lerp(i0, i1, a), lerp(j0, j1, b)], o.ao && ((a, b) => o.ao!(lerp(i0, i1, a), lerp(j0, j1, b))));
    const em = o.edge ?? m, c = P(cx, cy);
    const side = (n: number, f: (t: number) => [number, number, number, number]) => {
      for (let i = 0; i < n; i++) {
        const [ax, ay, bx, by] = f(i / n), [cx2, cy2, dx2, dy2] = f((i + 1) / n);
        const A = P(ax, ay), B = P(cx2, cy2), C = P(dx2, dy2, -ch), D = P(bx, by, -ch);
        let nrm = sub(D, c); nrm = norm(add(nrm, out, -dot(nrm, out)));
        const uv = [ax, ay, cx2, cy2, dx2, dy2, bx, by];
        if (ch > 0) this.quad(A, B, C, D, add(nrm, out), em, uv, 1, 0.9);
        if (depth > ch) this.quad(D, C, P(dx2, dy2, -depth), P(bx, by, -depth), nrm, em, uv, 0.7, 0.35);
      }
    };
    side(nx, (t) => [lerp(i0, i1, t), j0, lerp(a0, a1, t), b0]);
    side(nx, (t) => [lerp(i0, i1, t), j1, lerp(a0, a1, t), b1]);
    side(ny, (t) => [i0, lerp(j0, j1, t), a0, lerp(b0, b1, t)]);
    side(ny, (t) => [i1, lerp(j0, j1, t), a1, lerp(b0, b1, t)]);
    this.mod();
  }

  /** Member of rectangular section hanging below a path, with chamfered top corners. */
  rail(path: V3[], w: number, h: number, m: Mat, o: { side?: (i: number) => V3; ch?: number; caps?: boolean } = {}) {
    const c = this.fine ? Math.min(o.ch ?? 0.02, w / 3, h / 2) : 0, x = w / 2;
    const prof: [number, number][] = c > 0 ? [[-x, -h], [-x, -c], [-x + c, 0], [x - c, 0], [x, -c], [x, -h]] : [[-x, -h], [-x, 0], [x, 0], [x, -h]];
    this.sweep(path, prof, m, { caps: o.caps ?? true, side: o.side });
  }

  /** Round tube along a path. */
  tube(path: V3[], r: number, m: Mat, seg = 6) { this.g.sweepTube(path, r, m, this.fine ? seg : Math.max(3, seg - 3)); }

  /** Upright board in frame f facing +z. */
  board(f: Frame, x: number, y: number, z: number, w: number, h: number, m: Mat, flip = false, both = false) {
    this.mod(0, 0, w, h);
    const u0 = flip ? w : 0, u1 = flip ? 0 : w, uv = [u0, 0, u1, 0, u1, h, u0, h];
    const A = f.p(x - w / 2, y - h / 2, z), B = f.p(x + w / 2, y - h / 2, z), C = f.p(x + w / 2, y + h / 2, z), D = f.p(x - w / 2, y + h / 2, z);
    this.quad(A, B, C, D, f.z, m, uv);
    if (both) this.quad(A, B, C, D, mul(f.z, -1), m, uv, 0.8);
    this.mod();
  }

  /** Clump of strappy leaves. */
  tuft(o: V3, r: number, h: number, m: Mat, R: () => number, n = 7) {
    const k = this.fine ? n : 3, a0 = R() * 6.28;
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * 6.28 + R() * 0.6, d: V3 = [Math.cos(a), 0, Math.sin(a)], s: V3 = [-d[2], 0, d[0]];
      const L = r * (0.6 + R() * 0.5), H = h * (0.6 + R() * 0.5), w = 0.05 + r * 0.08;
      const mid = add(add(o, d, L * 0.45), UP, H), tip = add(add(o, d, L), UP, H * 0.75);
      const mm = { ...m, c: mul(m.c, 0.8 + R() * 0.4) };
      const g = this.g, nn = norm(add(UP, d, 0.5));
      for (const sg of [1, -1]) {
        const v0 = g.vert(add(o, s, -w * 0.5), nn, -1, 0, mm, 0.5); g.vert(add(o, s, w * 0.5), nn, 1, 0, mm, 0.5);
        g.vert(add(mid, s, -w), nn, -1, 0.6, mm, 0.9); g.vert(add(mid, s, w), nn, 1, 0.6, mm, 0.9); g.vert(tip, nn, 0, 1, mm);
        if (sg > 0) g.idx.push(v0, v0 + 1, v0 + 3, v0, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4); else g.idx.push(v0, v0 + 3, v0 + 1, v0, v0 + 2, v0 + 3, v0 + 2, v0 + 4, v0 + 3);
      }
    }
  }
}

/** Splits [a, b] into about `size` long pieces. */
export function cuts(a: number, b: number, size: number, shift = 0): [number, number][] {
  const n = Math.max(1, Math.round((b - a) / size)), w = (b - a) / n, out: [number, number][] = [];
  let x = a;
  if (shift > 0 && n > 1) { out.push([a, a + w * shift]); x = a + w * shift; }
  while (x < b - w * 0.75) { out.push([x, x + w]); x += w; }
  if (b - x > w * 1.3) { out.push([x, x + w]); x += w; }
  out.push([x, b]);
  return out;
}
