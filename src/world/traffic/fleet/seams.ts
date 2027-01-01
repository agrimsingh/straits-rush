/**
 * Signed distances across shut lines, for drawing them a few millimetres wide. The unsigned
 * distance in the seam channel loses its centre to filtering. Here each stroke is a signed field,
 * and strokes that meet go to different fields so neither disturbs the other. Past a stroke's end
 * the field climbs steeply, which the shader recognises and ignores.
 */
import type { V2 } from './kit';

/** Texels either side of a line held by a field. */
export const SEAM_REACH = 4;

export interface Stroke { pts: V2[]; clip: [number, number] }

/** Splits a polyline at sharp corners. */
function pieces(p: V2[]): V2[][] {
  const out: V2[][] = [];
  let cur = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3) continue;
    cur.push(b);
    const c = p[i + 1];
    if (c && cur.length > 1) {
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      if ((ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1) < 0.6) { out.push(cur); cur = [b]; }
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Writes two fields for strokes given in texels of a w by h view. */
export function seamFields(strokes: Stroke[], w: number, h: number): [Float32Array, Float32Array] {
  const R = SEAM_REACH, n = w * h;
  const val = [new Float32Array(n).fill(R), new Float32Array(n).fill(R)];
  const near = [new Float32Array(n).fill(1e9), new Float32Array(n).fill(1e9)];
  const all: Stroke[] = [];
  for (const s of strokes) for (const pts of pieces(s.pts)) all.push({ pts, clip: s.clip });
  const len = (p: V2[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; };
  all.sort((a, b) => len(b.pts) - len(a.pts));
  const idx: number[] = [];
  const mine = new Float32Array(n).fill(1e9), mv = new Float32Array(n);
  for (const { pts, clip } of all) {
    idx.length = 0;
    const last = pts.length - 2;
    for (let k = 0; k <= last; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], L = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / L, ty = (by - ay) / L;
      const i0 = Math.max(0, Math.floor(Math.max(Math.min(ax, bx) - R, clip[0]))), i1 = Math.min(w - 1, Math.ceil(Math.min(Math.max(ax, bx) + R, clip[1])));
      const j0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), j1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i + 0.5 - ax, py = j + 0.5 - ay, al = px * tx + py * ty, ac = ty * px - tx * py;
        const o = al < 0 ? -al : al > L ? al - L : 0, d = Math.sqrt(o * o + ac * ac);
        if (d >= R) continue;
        const q = j * w + i;
        if (d >= mine[q]) continue;
        if (mine[q] > 1e8) idx.push(q);
        mine[q] = d;
        const free = (al < 0 && k === 0) || (al > L && k === last);
        const m = Math.min(R, free ? Math.abs(ac) + o * 3 : d);
        mv[q] = ac < 0 ? -m : m;
      }
    }
    const clash = [0, 0];
    for (const q of idx) for (let f = 0; f < 2; f++) if (near[f][q] < R && mine[q] < 2.5) clash[f]++;
    const f = clash[1] < clash[0] ? 1 : 0, V = val[f], N = near[f];
    for (const q of idx) { if (mine[q] < N[q]) { N[q] = mine[q]; V[q] = mv[q]; } mine[q] = 1e9; }
  }
  return [val[0], val[1]];
}
