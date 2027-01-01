import type { XZ } from './def';
import type { TrackData, TrackPath } from './types';

/** Ramer-Douglas-Peucker. */
export function simplify(pts: XZ[], tol: number): XZ[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = pts[a], dx = pts[b][0] - ax, dz = pts[b][1] - az, l2 = dx * dx + dz * dz;
    let bi = -1, bd = tol;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - az) * dz) / l2)) : 0;
      const d = Math.hypot(pts[i][0] - ax - dx * t, pts[i][1] - az - dz * t);
      if (d > bd) { bd = d; bi = i; }
    }
    if (bi > 0) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function pathPolyline(p: TrackPath, i0 = 0, i1 = p.closed ? p.samples.length : p.samples.length - 1, tol = 1.5): XZ[] {
  const pts: XZ[] = [];
  for (let i = i0; i <= i1; i++) { const q = p.samples[i % p.samples.length].pos; pts.push([q.x, q.z]); }
  return simplify(pts, tol);
}

export interface MinimapLine { id: string; kind: string; mode: string; closed: boolean; points: XZ[] }
export interface Minimap {
  lines: MinimapLine[];
  start: XZ;
  finish: XZ;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
}

/** Simplified polylines in world x/z. Each path is split where the traversal mode changes. */
export function exportMinimap(d: TrackData, o: { tolerance?: number; includeHidden?: boolean } = {}): Minimap {
  const tol = o.tolerance ?? 2;
  const lines: MinimapLine[] = [];
  for (const p of d.paths) {
    if (p.branch?.hidden && !o.includeHidden) continue;
    const n = p.closed ? p.samples.length : p.samples.length - 1;
    const mode = (i: number) => { const m = p.samples[i].mode; return m === 'air' || m === 'wall' ? 'road' : m; };
    for (let i = 0; i < n; ) {
      let j = i;
      while (j < n && mode(j) === mode(i)) j++;
      lines.push({ id: p.id, kind: p.branch?.kind ?? 'main', mode: mode(i), closed: p.closed && i === 0 && j === n, points: pathPolyline(p, i, j, tol) });
      i = j;
    }
  }
  const at = (s: number): XZ => { const p = d.paths[0], q = p.samples[Math.round(s / p.spacing) % p.samples.length].pos; return [q.x, q.z]; };
  const { minX, minZ, maxX, maxZ } = d.bounds;
  return { lines, start: at(d.startS), finish: at(Math.min(d.finishS, d.closed ? 0 : d.length)), bounds: { minX, minZ, maxX, maxZ } };
}

/** Map world x/z into a size x size box (north up). */
export function minimapTransform(m: Minimap, size: number, pad = 8) {
  const b = m.bounds, w = b.maxX - b.minX, h = b.maxZ - b.minZ, k = (size - 2 * pad) / Math.max(w, h);
  const ox = (size - w * k) / 2, oy = (size - h * k) / 2;
  return (x: number, z: number): XZ => [ox + (x - b.minX) * k, oy + (z - b.minZ) * k];
}
