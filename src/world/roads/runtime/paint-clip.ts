import type { Clearance, ClearZone } from '../kit/clearance';
import { bbox, Grid, rectsOverlap } from '../kit/geom';
import type { MeshData } from '../kit/mesh';
import type { Rect } from '../kit/types';
import { decompose } from '../surface/clip';

/** Convex polygon with positive winding, stride 2. */
interface Part { r: number[]; b: Rect; minY: number; maxY: number }
/** A point on a triangle: x, z and the barycentric weights of its second and third corners. */
type V = [number, number, number, number];

const EPS = 1e-7;

function shapes(z: ClearZone): number[][] {
  if (z.ring) return z.ring.length >= 6 ? decompose(z.ring) : [];
  const q = z.path, h = z.halfWidth ?? 0, out: number[][] = [];
  if (!q || h <= 0) return out;
  for (let i = 0; i < q.length; i += 2) {
    const d: number[] = [];
    for (let k = 0; k < 16; k++) d.push(q[i] + Math.cos((k / 8) * Math.PI) * h, q[i + 1] + Math.sin((k / 8) * Math.PI) * h);
    out.push(d);
    if (i + 3 >= q.length) break;
    const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const nx = (-dz / l) * h, nz = (dx / l) * h;
    out.push([q[i] - nx, q[i + 1] - nz, q[i + 2] - nx, q[i + 3] - nz, q[i + 2] + nx, q[i + 3] + nz, q[i] + nx, q[i + 1] + nz]);
  }
  return out;
}

/** Signed distance of v inside the edge a->b of a positively wound ring. */
const side = (v: V, ax: number, az: number, bx: number, bz: number) => (bx - ax) * (v[1] - az) - (bz - az) * (v[0] - ax);
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];

function half(poly: V[], ax: number, az: number, bx: number, bz: number, s: number): V[] {
  const out: V[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = side(a, ax, az, bx, bz) * s, db = side(b, ax, az, bx, bz) * s;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) out.push(lerp(a, b, da / (da - db)));
  }
  return out;
}

function area(p: V[]) {
  let s = 0;
  for (let i = 1; i + 1 < p.length; i++) s += side(p[i + 1], p[0][0], p[0][1], p[i][0], p[i][1]);
  return Math.abs(s) / 2;
}

/** Append the pieces of `poly` outside the convex ring to `out`. */
function subtract(poly: V[], r: number[], out: V[][]) {
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    if (poly.every((v) => side(v, r[i], r[i + 1], r[j], r[j + 1]) <= EPS)) { out.push(poly); return; }
  }
  let rest = poly;
  for (let i = 0; i < n && rest.length >= 3; i += 2) {
    const j = (i + 2) % n, o = half(rest, r[i], r[i + 1], r[j], r[j + 1], -1);
    if (o.length >= 3 && area(o) > EPS) out.push(o);
    rest = half(rest, r[i], r[i + 1], r[j], r[j + 1], 1);
  }
}

/** Cuts decal geometry out of `paint` zones along their exact outline. */
export class PaintClip {
  private grid = new Grid<Part>(32);
  readonly any: boolean;

  constructor(clear: Clearance) {
    const zones = clear.zones.filter((z) => z.kinds.includes('paint'));
    this.any = zones.length > 0;
    for (const z of zones) for (const r of shapes(z)) {
      const b = bbox(r);
      this.grid.insert(b, { r, b, minY: z.minY ?? -Infinity, maxY: z.maxY ?? Infinity });
    }
  }

  /** Layers own geometry by its midpoint, so neighbours can reach into this tile. */
  touches(r: Rect) { return this.any && this.grid.query({ minX: r.minX - 120, minZ: r.minZ - 120, maxX: r.maxX + 120, maxZ: r.maxZ + 120 }).length > 0; }

  clip(m: MeshData): MeshData {
    const P = m.position, I = m.index, index: number[] = [], extra: [number, number, number, number, number][] = [];
    const base = P.length / 3;
    let changed = false;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
      const box = { minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz) };
      const y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3;
      const near = this.grid.query(box).filter((p) => rectsOverlap(p.b, box) && y >= p.minY && y <= p.maxY);
      if (!near.length) { index.push(a, b, c); continue; }
      const tri: V[] = [[ax, az, 0, 0], [bx, bz, 1, 0], [cx, cz, 0, 1]];
      if (area(tri) <= EPS) {
        // upright slivers go whole
        const mid: V = [(ax + bx + cx) / 3, (az + bz + cz) / 3, 0, 0];
        const inside = near.some(({ r }) => { for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; if (side(mid, r[i], r[i + 1], r[j], r[j + 1]) < 0) return false; } return true; });
        if (inside) changed = true; else index.push(a, b, c);
        continue;
      }
      let pieces: V[][] = [tri];
      for (const p of near) {
        const next: V[][] = [];
        for (const q of pieces) subtract(q, p.r, next);
        pieces = next;
        if (!pieces.length) break;
      }
      if (pieces.length === 1 && pieces[0] === tri) { index.push(a, b, c); continue; }
      changed = true;
      for (const q of pieces) {
        const s = base + extra.length;
        for (const v of q) extra.push([a, b, c, v[2], v[3]]);
        for (let i = 1; i + 1 < q.length; i++) index.push(s, s + i, s + i + 1);
      }
    }
    if (!changed) return m;
    const grow = (src: Float32Array, k: number, codes = 0) => {
      const o = new Float32Array(src.length + extra.length * k);
      o.set(src);
      extra.forEach(([a, b, c, u, v], i) => {
        for (let j = 0; j < k; j++) o[src.length + i * k + j] = j < codes ? src[a * k + j] : src[a * k + j] * (1 - u - v) + src[b * k + j] * u + src[c * k + j] * v;
      });
      return o;
    };
    return { position: grow(P, 3), normal: grow(m.normal, 3), uv: grow(m.uv, 2), color: grow(m.color, 4), surf: grow(m.surf, 2, 1), index: new Uint32Array(index) };
  }
}
