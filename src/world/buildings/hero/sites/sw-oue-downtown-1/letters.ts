// Solid built-up lettering for the frontage signs.
import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { triangulate } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { GLYPHS } from './glyphs';
import { face } from './kit';

const ringOf = (r: number[]): Vec2[] => { const p: Vec2[] = []; for (let i = 0; i < r.length; i += 2) p.push([r[i] / 1000, r[i + 1] / 1000]); return p; };
const area = (p: Vec2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

interface Shape { rings: Vec2[][]; pts: Vec2[]; idx: number[] }
const cache = new Map<string, Shape[]>();
function shapes(key: string): Shape[] {
  let c = cache.get(key);
  if (!c) {
    c = GLYPHS[key].s.map((sh) => {
      // Outer ring counter-clockwise, holes clockwise, so the outside is always to the right of travel.
      const rings = sh.map((r, i) => { const p = ringOf(r); return (area(p) > 0) === (i === 0) ? p : p.reverse(); });
      const t = triangulate(rings[0], rings.slice(1));
      return { rings, pts: t.pts, idx: t.idx };
    });
    cache.set(key, c);
  }
  return c;
}

export const glyphWidth = (key: string, h: number, sx = 1) => GLYPHS[key].w * h * sx;

/** One glyph or word with its baseline at y and its left edge at s. `h` is the cap height. */
export function glyph(m: HeroMesh, f: HeroFrame, key: string, s: number, y: number, h: number, d: number, depth: number, front: HeroSurface, side?: HeroSurface, sx = 1) {
  const P = (p: Vec2, q: number): Vec3 => at(f, s + p[0] * h * sx, y + p[1] * h, q);
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], n: Vec3 = [f.n[0], 0, f.n[1]];
  for (const sh of shapes(key)) {
    const o = pos.length;
    for (const p of sh.pts) { pos.push(P(p, d)); nrm.push(n); uv.push([s + p[0] * h * sx, y + p[1] * h]); }
    for (let i = 0; i < sh.idx.length; i += 3) {
      const [a, b, c] = [sh.idx[i], sh.idx[i + 1], sh.idx[i + 2]], A = sh.pts[a], B = sh.pts[b], C = sh.pts[c];
      const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
      idx.push(o + a, o + (ccw ? b : c), o + (ccw ? c : b));
    }
  }
  if (idx.length) m.use(front).raw(pos, nrm, uv, idx);
  if (!side || depth <= 0) return;
  m.use(side);
  for (const sh of shapes(key)) for (const r of sh.rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], ex = (b[0] - a[0]) * sx, ey = b[1] - a[1];
    face(m, P(a, d - depth), P(b, d - depth), P(b, d), P(a, d), [f.t[0] * ey, -ex, f.t[1] * ey]);
  }
}

/** A word of single glyphs set to fill `width`. */
export function word(m: HeroMesh, f: HeroFrame, keys: string[], s: number, y: number, width: number, h: number, d: number, depth: number, front: HeroSurface, side?: HeroSurface, gap = 0.06) {
  const natural = keys.reduce((t, k) => t + GLYPHS[k].w, 0) + gap * (keys.length - 1), sx = width / (natural * h);
  let x = s;
  for (const k of keys) { glyph(m, f, k, x, y, h, d, depth, front, side, sx); x += (GLYPHS[k].w + gap) * h * sx; }
}
