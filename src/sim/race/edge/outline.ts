// Merges overlapping corridors into closed outlines for maps.

/** A tapered capsule in XZ. */
export interface Capsule { ax: number; az: number; bx: number; bz: number; ra: number; rb: number }

/** Signed area; positive when the ring runs anticlockwise in (x, z). */
export function ringArea(r: readonly number[]): number {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1];
  return a / 2;
}

export function inRing(r: readonly number[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const zi = r[i + 1], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) inside = !inside;
  }
  return inside;
}

/** Douglas-Peucker on a flat closed ring. */
function simplify(r: number[], tol: number): number[] {
  const n = r.length / 2;
  if (n < 8) return r;
  let far = 0, fd = 0;
  for (let i = 1; i < n; i++) { const d = Math.hypot(r[2 * i] - r[0], r[2 * i + 1] - r[1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = 1;
  const X = (i: number) => r[2 * (i % n)], Z = (i: number) => r[2 * (i % n) + 1];
  const stack = [0, far, far, n];
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    const ex = X(b) - X(a), ez = Z(b) - Z(a), l = Math.hypot(ex, ez) || 1;
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((X(i) - X(a)) * ez - (Z(i) - Z(a)) * ex) / l; if (d > md) { md = d; m = i; } }
    if (m > 0) { keep[m] = 1; stack.push(a, m, m, b); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(Math.round(X(i) * 10) / 10, Math.round(Z(i) * 10) / 10);
  return out;
}

/**
 * Union outline of capsules. Outer rings have positive area and holes negative,
 * so both even-odd and nonzero fills work.
 */
export function unionRings(caps: readonly Capsule[], cell = 2.5, maxCells = 600000): number[][] {
  if (!caps.length) return [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const c of caps) {
    const r = Math.max(c.ra, c.rb);
    x0 = Math.min(x0, c.ax - r, c.bx - r); x1 = Math.max(x1, c.ax + r, c.bx + r);
    z0 = Math.min(z0, c.az - r, c.bz - r); z1 = Math.max(z1, c.az + r, c.bz + r);
  }
  const h = Math.max(cell, Math.sqrt(((x1 - x0) * (z1 - z0)) / maxCells));
  x0 -= 3 * h; z0 -= 3 * h;
  const W = Math.ceil((x1 - x0) / h) + 4, H = Math.ceil((z1 - z0) / h) + 4;
  const f = new Float32Array(W * H).fill(-3 * h);
  for (const c of caps) {
    const r = Math.max(c.ra, c.rb) + 2 * h, ex = c.bx - c.ax, ez = c.bz - c.az, l2 = ex * ex + ez * ez || 1;
    const i0 = Math.max(1, Math.floor((Math.min(c.ax, c.bx) - r - x0) / h)), i1 = Math.min(W - 2, Math.ceil((Math.max(c.ax, c.bx) + r - x0) / h));
    const j0 = Math.max(1, Math.floor((Math.min(c.az, c.bz) - r - z0) / h)), j1 = Math.min(H - 2, Math.ceil((Math.max(c.az, c.bz) + r - z0) / h));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x0 + i * h - c.ax, pz = z0 + j * h - c.az;
      let t = (px * ex + pz * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - ex * t, dz = pz - ez * t, v = c.ra + (c.rb - c.ra) * t - Math.sqrt(dx * dx + dz * dz), k = j * W + i;
      if (v > f[k]) f[k] = v;
    }
  }
  // Directed marching squares. Edge ids: 2k horizontal from k, 2k+1 vertical from k.
  const next = new Map<number, number>();
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const k = j * W + i, a = f[k] > 0, b = f[k + 1] > 0, c = f[k + W + 1] > 0, d = f[k + W] > 0;
    if (a === b && b === c && c === d) continue;
    const e = [2 * k, 2 * (k + 1) + 1, 2 * (k + W), 2 * k + 1], v = [a, b, c, d];
    // Walking the cell anticlockwise, an exit (in -> out) links forward to the next entry, keeping inside on the left.
    for (let s = 0; s < 4; s++) {
      if (!(v[s] && !v[(s + 1) & 3])) continue;
      let t = (s + 1) & 3;
      while (!(!v[t] && v[(t + 1) & 3])) t = (t + 1) & 3;
      next.set(e[s], e[t]);
    }
  }
  const rings: number[][] = [];
  for (const start of next.keys()) {
    const r: number[] = [];
    let e: number | undefined = start;
    while (e !== undefined && next.has(e)) {
      const k = e >> 1, o = e & 1 ? k + W : k + 1, t = f[k] / (f[k] - f[o]);
      r.push(x0 + ((k % W) + (e & 1 ? 0 : t)) * h, z0 + (Math.floor(k / W) + (e & 1 ? t : 0)) * h);
      const n: number = next.get(e)!; next.delete(e); e = n;
    }
    if (r.length >= 6 && Math.abs(ringArea(r)) > 6 * h * h) rings.push(simplify(r, h * 0.2));
  }
  return rings.sort((a, b) => ringArea(b) - ringArea(a));
}
