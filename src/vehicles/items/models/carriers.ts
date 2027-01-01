/** Guli marble and Tingkat carriers. Drawn with the pickup material, which reads these patterns. */
import { Kit, RIG, mat, v3, TAU, type KitResult, type Mat, type V } from '../kit';

/** `s` carries a per-pattern amount: floral spray (1 rose, 2 coral), chip exposure, or spun finish. */
export const PPAT = { glass: 27, spray: 28, enamel: 29, steel: 30, grip: 31 } as const;

export function guli(k: Kit) {
  k.use(mat(0xe0a030, 0.04, 0, { p: PPAT.glass }));
  const rich = k.density > 1;
  k.sphere(0.3, k.hi ? (rich ? 56 : 32) : 16, k.hi ? (rich ? 36 : 22) : 10);
}

/** One ring of a turned profile: radius, height, occlusion, amount. */
type Ring = [number, number, number?, number?];

/**
 * Turned surface with smooth normals and explicit uvs. `uv(r, y, turn)` maps a ring point.
 * Angle 0 starts on +X and runs toward -Z, so u grows to the right seen from outside.
 */
function turned(k: Kit, prof: Ring[], seg: number, m: Mat, uv: (r: number, y: number, t: number, len: number) => [number, number], dent = 0) {
  const n = prof.length, N: [number, number][] = [], L = [0];
  for (let i = 0; i < n - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1e-6;
    N.push([dy / l, -dr / l]); L.push(L[i] + l);
  }
  const seed = k.rng.range(0, 6);
  k.use(m);
  const ring = (i: number, nr: number, ny: number) => {
    const [r, y, ao = 1, s = m.s] = prof[i], mm = s === m.s ? m : { ...m, s };
    const base = k.solid.n;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg, a = t * TAU, c = Math.cos(a), sn = -Math.sin(a);
      // Pressed sheet is never perfectly round.
      const w = dent * (Math.sin(a * 3 + seed) * 0.6 + Math.sin(a * 5 + seed * 2 + y * 9) * 0.4);
      const [u, v] = uv(r, y, t, L[i]);
      k.vert({ x: c * (r + w), y, z: sn * (r + w) }, { x: c * nr, y: ny, z: sn * nr }, u, v, { m: mm, ao });
    }
    return base;
  };
  let prev = -1;
  for (let i = 0; i < n - 1; i++) {
    const a = N[i - 1], b = N[i], c = N[i + 1];
    const A = a && a[0] * b[0] + a[1] * b[1] > 0.55 ? [a[0] + b[0], a[1] + b[1]] : b;
    const B = c && c[0] * b[0] + c[1] * b[1] > 0.55 ? [c[0] + b[0], c[1] + b[1]] : b;
    const i0 = prev >= 0 ? prev : ring(i, A[0], A[1]), i1 = ring(i + 1, B[0], B[1]);
    for (let j = 0; j < seg; j++) {
      const p = i0 + j, q = i1 + j;
      if (prof[i][0] > 1e-5) k.tri(p, p + 1, q);
      if (prof[i + 1][0] > 1e-5) k.tri(p + 1, q + 1, q);
    }
    prev = c && c[0] * b[0] + c[1] * b[1] > 0.55 ? i1 : -1;
  }
}

/** Flat strap bent along a path in the XY plane. Width lies along Z, thickness in the plane. */
function strap(k: Kit, path: [number, number][], w: number, th: number, m: Mat) {
  k.use(m);
  const hw = w / 2, ht = th / 2, b = Math.min(ht * 0.8, 0.006);
  // Section: [across thickness, across width, normal thickness, normal width].
  const sec: [number, number, number, number][] = k.hi
    ? [[ht, -hw + b, 1, -0.25], [ht, hw - b, 1, 0.25], [ht - b, hw, 0.25, 1], [-ht + b, hw, -0.25, 1], [-ht, hw - b, -1, 0.25], [-ht, -hw + b, -1, -0.25], [-ht + b, -hw, -0.25, -1], [ht - b, -hw, 0.25, -1]]
    : [[ht, -hw, 0.7, -0.7], [ht, hw, 0.7, 0.7], [-ht, hw, -0.7, 0.7], [-ht, -hw, -0.7, -0.7]];
  const S = sec.length, base = k.solid.n;
  let len = 0;
  for (let i = 0; i < path.length; i++) {
    const p0 = path[Math.max(0, i - 1)], p1 = path[Math.min(path.length - 1, i + 1)];
    let tx = p1[0] - p0[0], ty = p1[1] - p0[1]; const l = Math.hypot(tx, ty); tx /= l; ty /= l;
    const nx = ty, ny = -tx;
    if (i) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    sec.forEach(([a, c, na, nc], j) => k.vert({ x: path[i][0] + nx * a, y: path[i][1] + ny * a, z: c }, { x: nx * na, y: ny * na, z: nc }, len, (j / S) * (w + th) * 2));
  }
  for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < S; j++) {
    const a = base + i * S + j, c = base + i * S + ((j + 1) % S);
    k.tri(a, a + S, c); k.tri(c, a + S, c + S);
  }
}

/** Round the corners of a polyline. */
function bend(pts: [number, number][], r: number, n: number): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const l0 = Math.hypot(ax - bx, ay - by), l1 = Math.hypot(cx - bx, cy - by), d = Math.min(r, l0 / 2, l1 / 2);
    const x0 = bx + ((ax - bx) / l0) * d, y0 = by + ((ay - by) / l0) * d, x1 = bx + ((cx - bx) / l1) * d, y1 = by + ((cy - by) / l1) * d;
    for (let j = 0; j <= n; j++) {
      const t = j / n, u = 1 - t;
      out.push([u * u * x0 + 2 * u * t * bx + t * t * x1, u * u * y0 + 2 * u * t * by + t * t * y1]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function tingkat(k: Kit, tiers: number) {
  const big = tiers === 3, rich = k.hi && k.density > 1, hi = k.hi;
  const seg = hi ? (rich ? 56 : big ? 30 : 36) : 18;
  const R = 0.4, H = big ? 0.27 : 0.34;
  // The standard carrier is jade enamel with peonies; the double is cream enamel with coral flowers.
  const body = big ? 0xd8c9a4 : 0x2f8f86;
  const enamel = mat(body, 0.16, 0, { p: PPAT.enamel });
  const spray = mat(body, 0.16, 0, { p: PPAT.spray, s: big ? 2 : 1 });
  const rimM = mat(big ? 0x2c4460 : 0x1f625b, 0.18, 0, { p: PPAT.enamel, s: 1 });
  const inner = mat(0xd6d2c6, 0.2, 0, { p: PPAT.enamel });
  const frame = big ? mat(0xb4b7b8, 0.3, 1, { p: PPAT.steel }) : mat(0x4a4644, 0.38, 0.85, { p: PPAT.steel });
  const grip = mat(big ? 0x9c2a20 : 0xb5763c, 0.42, 0, { p: PPAT.grip, s: big ? 1 : 0 });
  const foot = 0.012, dent = rich ? 0.004 : 0;
  const plain = (off: number) => (_r: number, _y: number, t: number, len: number): [number, number] => [t * TAU * R + off, len + off * 0.37];
  const part = (i: number) => k.rig(RIG.spread, i === 0 ? 0 : (i % 2 ? 0.05 : -0.05), 0, 0, [0, i * 0.07, 0]);

  for (let i = 0; i < tiers; i++) {
    const y0 = foot + i * H, off = i * 1.7 + 0.3;
    part(i);
    k.at([0, y0, 0], [0, 0, 0], 1, () => {
      const lo = 0.05, up = H - 0.035;
      // Three sprays per tier, one centred on the face toward -Z.
      const wall = (_r: number, y: number, t: number): [number, number] => [t * 3 - 0.25, (y - lo) / (up - lo)];
      const aoLow = i === 0 ? 0.75 : 0.4;
      if (hi) {
        const bead: Ring[] = rich
          ? [[R - 0.05, -0.004, 0.4, 0], [R - 0.018, 0.002, 0.5, 0.6], [R - 0.004, 0.016, aoLow, 1], [R + 0.008, 0.03, aoLow + 0.15, 1], [R + 0.006, 0.04, 0.95, 0.5], [R, lo, 1, 0]]
          : [[R - 0.03, -0.004, 0.3, 0.5], [R + 0.008, 0.026, aoLow + 0.1, 1], [R, lo, 1, 0]];
        if (i === 0) bead.unshift([0, 0.004, 0.4, 0]);
        turned(k, bead, seg, enamel, plain(off));
        turned(k, rich ? [[R, lo, 1], [R + 0.003, (lo + up) / 2, 1], [R, up, 0.8]] : [[R, lo, 1], [R, up, 0.8]], seg, spray, wall, dent);
        turned(k, rich
          ? [[R, up, 0.7, 0], [R + 0.012, up + 0.008, 0.9, 0.8], [R + 0.016, H - 0.016, 1, 1], [R + 0.01, H - 0.004, 0.5, 1], [R - 0.004, H, 0.3, 0.4]]
          : [[R, up, 0.7, 0], [R + 0.012, H - 0.022, 0.8, 1], [R + 0.008, H - 0.008, 0.3, 0.5], [R - 0.01, H, 0.2, 0]], seg, rimM, plain(off + 0.4));
        // Neck that seats the tier above; only seen when the tiers part.
        turned(k, [[R - 0.004, H, 0.5], [R - 0.06, H - 0.005, 0.4], [R - 0.07, H - 0.09, 0.3]], rich ? 32 : 16, inner, plain(off));
      } else {
        turned(k, [[i === 0 ? 0 : R - 0.03, 0, 0.6], [R, 0.02, aoLow + 0.2]], seg, enamel, plain(off));
        turned(k, [[R, 0.02, 0.9], [R, H - 0.03, 0.85]], seg, spray, (_r, y, t) => [t * 3 - 0.25, (y - 0.02) / (H - 0.05)]);
        turned(k, [[R + 0.012, H - 0.03, 0.9], [R + 0.004, H, 0.8]], seg, rimM, plain(off));
      }
      // Lugs that hold each tier on the frame.
      if (hi) {
        k.use(enamel);
        for (const s of [-1, 1]) k.at([s * (R + 0.018), H - 0.07, 0], [0, 0, 0], 1, () => k.box(0.06, 0.04, 0.11, 0.012));
      }
    });
  }

  // Lid.
  const top = foot + tiers * H;
  k.rig(RIG.spread, 0.16, 0, 0, [0, tiers * 0.07 + 0.08, 0]);
  k.at([0, top, 0], [0, 0, 0], 1, () => {
    if (hi) {
      turned(k, [[R - 0.01, -0.004, 0.6, 0.3], [R + 0.02, 0.002, 0.9, 1], [R + 0.022, 0.018, 1, 1], [R + 0.004, 0.03, 1, 0.3]], seg, rimM, plain(5.1));
      turned(k, rich
        ? [[R + 0.004, 0.03, 0.95], [R - 0.008, 0.06], [R - 0.03, 0.085], [R - 0.07, 0.1], [R - 0.12, 0.108, 1], [R - 0.135, 0.118, 0.85], [R - 0.16, 0.124], [0.12, 0.132], [0, 0.134]]
        : [[R + 0.004, 0.03, 0.95], [R - 0.012, 0.07], [R - 0.06, 0.1], [R - 0.14, 0.12], [0, 0.134]], seg, enamel, plain(5.1));
    } else {
      turned(k, [[R + 0.02, 0, 0.9], [R, 0.03, 1]], seg, rimM, plain(5.1));
      turned(k, [[R, 0.03], [R - 0.06, 0.1], [0, 0.13]], seg, enamel, plain(5.1));
    }
  });
  k.unrig();

  // Frame: one strap under the base, up both sides and in over the lid to the grip.
  const fx = R + 0.045, gx = 0.25, gy = top + 0.3, nb = rich ? 4 : hi ? 2 : 1;
  const half: [number, number][] = [[0, 0], [fx, 0], [fx, top + 0.1], [gx, top + 0.16], [gx, gy + 0.05]];
  const right = bend(half, 0.05, nb);
  const left = right.slice(1).reverse().map(([x, y]) => [-x, y] as [number, number]);
  strap(k, [...left, ...right], 0.085, hi ? 0.02 : 0.03, frame);
  // Cross bar that clamps the lid.
  if (hi) strap(k, bend([[-gx + 0.01, top + 0.2], [-gx + 0.03, top + 0.14], [gx - 0.03, top + 0.14], [gx - 0.01, top + 0.2]], 0.03, 1), 0.07, 0.016, frame);

  // Turned grip with finger scallops.
  const gl = gx - 0.012;
  const gripProf: Ring[] = [];
  const steps = rich ? 20 : hi ? 10 : 2;
  gripProf.push([0, -gl, 0.7]);
  for (let j = 0; j <= steps; j++) {
    const t = j / steps, e = Math.abs(t * 2 - 1);
    const r = hi ? 0.046 + 0.012 * Math.cos(e * 2.2) + 0.004 * Math.cos(e * 9.0) - (e > 0.99 ? 0.014 : 0) : 0.052;
    gripProf.push([r, -gl + 2 * gl * t, e > 0.99 ? 0.8 : 1]);
  }
  gripProf.push([0, gl, 0.7]);
  k.at([0, gy, 0], [0, 0, -Math.PI / 2] as V, 1, () => turned(k, gripProf, rich ? 16 : hi ? 10 : 6, grip, (_r, y, t) => [y, t * 0.32]));
  if (hi) for (const s of [-1, 1]) {
    // Rivet heads on the outside of the frame.
    k.at([s * (gx + 0.01), gy, 0], [0, 0, -s * Math.PI / 2], 1, () => turned(k, [[0.026, 0], [0.022, 0.01], [0, 0.016]], rich ? 12 : 6, frame, plain(0)));
  }
}

export function buildCarrier(lod: 0 | 1, size: number, fn: (k: Kit) => void, rich: boolean, padRadius?: number): KitResult {
  const k = new Kit(lod);
  k.density = rich ? 2 : 1;
  fn(k);
  const g = k.finish(size, { padRadius });
  g.solid.userData.pickup = rich ? 2 : 1;
  // Body radius and height in metres, for the ground shadow.
  const sc = g.solid.attributes.iPat.getW(0);
  g.solid.userData.body = k.solid.pat[0] === PPAT.glass ? [size / 2, size] : [0.4 * sc, g.size.y - 0.22 * sc];
  return g;
}
