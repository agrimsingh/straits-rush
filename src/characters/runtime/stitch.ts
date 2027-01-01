/**
 * Closes hairline cracks where two open cloth borders meet without sharing vertices.
 * Each such border edge gets a short flap that reaches under the facing border. Node-safe.
 */
import { MAT, type CharMesh } from '../shared/format';

interface Edge { a: number; b: number; c: number; wa: number; wb: number }

export function stitch(m: CharMesh, reach = 0.012): CharMesh {
  const P = m.position, I = m.index, n = m.count;
  const weld = new Int32Array(n), at = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3]! * 5000)},${Math.round(P[i * 3 + 1]! * 5000)},${Math.round(P[i * 3 + 2]! * 5000)}`;
    const j = at.get(k); if (j === undefined) { at.set(k, i); weld[i] = i; } else weld[i] = j;
  }
  const edges = new Map<number, number>();
  const ek = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const e = ek(weld[I[t + k]!]!, weld[I[t + ((k + 1) % 3)]!]!); edges.set(e, (edges.get(e) ?? 0) + 1); }
  const open: Edge[] = [];
  for (let t = 0; t < I.length; t += 3) {
    if (m.info[I[t]! * 4] !== MAT.cloth) continue;
    for (let k = 0; k < 3; k++) {
      const a = I[t + k]!, b = I[t + ((k + 1) % 3)]!, wa = weld[a]!, wb = weld[b]!;
      if (wa !== wb && edges.get(ek(wa, wb)) === 1) open.push({ a, b, c: I[t + ((k + 2) % 3)]!, wa, wb });
    }
  }
  if (open.length < 2) return m;
  // Border edges that touch share a neighbourhood; a facing border lies further along the same loop or on another.
  const nb = new Map<number, number[]>();
  const link = (a: number, b: number) => { const l = nb.get(a); if (l) l.push(b); else nb.set(a, [b]); };
  for (const e of open) { link(e.wa, e.wb); link(e.wb, e.wa); }

  const mid = (e: Edge, j: number) => (P[e.a * 3 + j]! + P[e.b * 3 + j]!) / 2;
  const extra: number[] = [], src: number[] = [], tris: number[] = [];
  for (let i = 0; i < open.length; i++) {
    const e = open[i]!, mx = mid(e, 0), my = mid(e, 1), mz = mid(e, 2);
    // Outward from the triangle, across the edge.
    const ex = P[e.b * 3]! - P[e.a * 3]!, ey = P[e.b * 3 + 1]! - P[e.a * 3 + 1]!, ez = P[e.b * 3 + 2]! - P[e.a * 3 + 2]!, el = Math.hypot(ex, ey, ez) || 1;
    let ox = mx - P[e.c * 3]!, oy = my - P[e.c * 3 + 1]!, oz = mz - P[e.c * 3 + 2]!;
    const d = (ox * ex + oy * ey + oz * ez) / (el * el);
    ox -= ex * d; oy -= ey * d; oz -= ez * d;
    const ol = Math.hypot(ox, oy, oz);
    if (ol < 1e-6) continue;
    ox /= ol; oy /= ol; oz /= ol;
    let facing = false, near: Set<number> | null = null;
    for (let q = 0; q < open.length && !facing; q++) {
      const f = open[q]!;
      const ax = P[f.a * 3]!, ay = P[f.a * 3 + 1]!, az = P[f.a * 3 + 2]!;
      if (Math.abs(ay - my) > 0.15) continue;
      const dx = P[f.b * 3]! - ax, dy = P[f.b * 3 + 1]! - ay, dz = P[f.b * 3 + 2]! - az;
      const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy + (mz - az) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
      if (Math.hypot(ax + dx * t - mx, ay + dy * t - my, az + dz * t - mz) >= reach) continue;
      // The other surface must continue beyond this edge; this rules out the far side of a strap.
      if ((P[f.c * 3]! - mx) * ox + (P[f.c * 3 + 1]! - my) * oy + (P[f.c * 3 + 2]! - mz) * oz < 0.004) continue;
      if (!near) {
        near = new Set([e.wa, e.wb]);
        let ring = [e.wa, e.wb];
        for (let h = 0; h < 3; h++) { const next: number[] = []; for (const v of ring) for (const w of nb.get(v) ?? []) if (!near.has(w)) { near.add(w); next.push(w); } ring = next; }
      }
      facing = !near.has(f.wa) && !near.has(f.wb);
    }
    if (!facing) continue;
    const base = n + src.length;
    for (const v of [e.a, e.b]) {
      const s = (v === e.a ? -0.3 : 0.3) * reach / el;
      extra.push(P[v * 3]! + ox * reach + ex * s - (m.normal[v * 4]! / 127) * 0.004,
        P[v * 3 + 1]! + oy * reach + ey * s - (m.normal[v * 4 + 1]! / 127) * 0.004,
        P[v * 3 + 2]! + oz * reach + ez * s - (m.normal[v * 4 + 2]! / 127) * 0.004);
      src.push(v);
    }
    // Same winding as the owning triangle, seen from its front.
    tris.push(e.b, e.a, base, e.b, base, base + 1);
  }
  if (!src.length) return m;
  const grow = <T extends Float32Array | Int8Array | Uint8Array>(A: T, k: number, vals?: number[]) => {
    const o = new (A.constructor as new (l: number) => T)((n + src.length) * k);
    o.set(A);
    if (vals) o.set(vals, n * k); else src.forEach((v, i) => o.set(A.subarray(v * k, v * k + k), (n + i) * k));
    return o;
  };
  const index = new Uint32Array(I.length + tris.length); index.set(I); index.set(tris, I.length);
  return { count: n + src.length, position: grow(P, 3, extra), normal: grow(m.normal, 4), uv: grow(m.uv, 2), joints: grow(m.joints, 4), weights: grow(m.weights, 4), info: grow(m.info, 4), index };
}
