// Lit galleries looping out from the Cloud Forest mountain, seen through the glazing from the road.
import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';
import { geoDomes, type GeoDome } from './conservatories-geo-shape';
import { CM_FIXED } from './conservatories-mat';
import { cmAxis, cmMtnR } from './conservatories-mat-atlas';
import { cmSurface } from './foliage';
import { FALL_A } from './layout';
import { add, cross, len, norm, sub, type V3 } from './mesh';
import { mix, sstep } from './shape';

const S = { gal: cmSurface(17) };
const ch = { k: 0 };
const fixed = (b: MeshBuilder, fn: () => void) => b.shade({ glow: CM_FIXED, phase: () => ch.k, ao: 1 }, fn);
const vert = (b: MeshBuilder, p: Vec3, n: Vec3, u: number, v: number, k: number) => { ch.k = k; return b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v); };

function strip(b: MeshBuilder, s: Surface, A: Vec3[], B: Vec3[], n: (i: number) => Vec3, ka: number, kb: number) {
  b.begin(s);
  let i0 = -1, i1 = -1, along = 0;
  A.forEach((a, i) => {
    if (i) along += len(sub(a, A[i - 1]));
    const j0 = vert(b, a, n(i), along, 0, ka), j1 = vert(b, B[i], n(i), along, 1, kb);
    if (i) { b.tri(i0, i1, j1); b.tri(i0, j1, j0); }
    i0 = j0; i1 = j1;
  });
}

function tube(b: MeshBuilder, s: Surface, p: Vec3, q: Vec3, r: number, k0: number, k1 = k0) {
  const t = norm(sub(q, p)), x = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(t, x);
  b.begin(s);
  const ids: number[] = [];
  for (let i = 0; i < 3; i++) {
    const an = i * 2.0944, n = add(add([0, 0, 0], x, Math.cos(an)), y, Math.sin(an));
    ids.push(vert(b, add(p, n, r), n, 1.5, 0, k0), vert(b, add(q, n, r), n, 1.5, 1, k1));
  }
  for (let i = 0; i < 3; i++) { const A = i * 2, B = ((i + 1) % 3) * 2; b.tri(ids[A], ids[B], ids[B + 1]); b.tri(ids[A], ids[B + 1], ids[A + 1]); }
}

function gallery(b: MeshBuilder, D: GeoDome, t0: number, t1: number, y0: number, y1: number, reach: (f: number) => number) {
  const m = b.pick(60, 20);
  const th = (i: number) => FALL_A + mix(t0, t1, i / m), Y = (i: number) => mix(y0, y1, i / m);
  let R: number[] = [];
  for (let i = 0; i <= m; i++) {
    const f = i / m, [cx, cz] = cmAxis(Y(i)), base = cmMtnR(th(i), Y(i));
    let r = base + mix(-1, reach(f), sstep(0, 0.18, Math.min(f, 1 - f)));
    while (r > base && D.heightAt(cx + Math.cos(th(i)) * (r + 3), cz + Math.sin(th(i)) * (r + 3)) < Y(i) + 4) r -= 0.5;
    R.push(r);
  }
  for (let it = 0; it < (b.lod ? 4 : 14); it++) R = R.map((r, i) => (i === 0 || i === m ? r : (R[i - 1] + 2 * r + R[i + 1]) / 4));
  const C: V3[] = R.map((r, i) => { const [cx, cz] = cmAxis(Y(i)); return [cx + Math.cos(th(i)) * r, Y(i), cz + Math.sin(th(i)) * r]; });
  const out = C.map((_, i): V3 => [Math.cos(th(i)), 0, Math.sin(th(i))]);
  const side = C.map((_, i): V3 => { const t = norm(sub(C[Math.min(m, i + 1)], C[Math.max(0, i - 1)])); const s: V3 = [-t[2], 0, t[0]]; return s[0] * out[i][0] + s[2] * out[i][2] < 0 ? [-s[0], 0, -s[2]] : s; });
  const at = (o: number, dy: number) => C.map((p, i) => add(add(p, side[i], o), [0, dy, 0]));
  const n = (i: number) => side[i];
  fixed(b, () => {
    strip(b, S.gal, at(-1.3, -0.2), at(1.3, -0.2), () => [0, -1, 0], 0.08, 0.12);
    strip(b, S.gal, at(1.3, -0.2), at(1.3, 0.5), n, 0.25, 0.45);
    strip(b, S.gal, at(1.34, 0.5), at(1.34, 0.85), n, 1.3, 1.3);
    strip(b, S.gal, at(1.3, 1.6), at(1.3, 1.75), n, 0.45, 0.45);
    const step = b.lod ? 3 : 6;
    for (let i = step; i < m - step / 2; i += step) {
      const base = cmMtnR(th(i), Y(i)), ro = R[i] - base;
      if (ro < 3) continue;
      const yr = Math.max(2, Y(i) - 4 - ro * 0.6), [cx, cz] = cmAxis(yr), rr = cmMtnR(th(i), yr) - 0.5;
      const root: V3 = [cx + Math.cos(th(i)) * rr, yr, cz + Math.sin(th(i)) * rr];
      for (const d of [-1, 1]) tube(b, S.gal, add(C[Math.max(0, Math.min(m, i + d * (b.lod ? 1 : 2)))], [0, -0.25, 0]), root, 0.28, 0.35, 0.1);
    }
    if (!b.lod) for (let i = 1; i < m; i += 2) { const p = add(C[i], side[i], 1.3); tube(b, S.gal, add(p, [0, 0.8, 0]), add(p, [0, 1.65, 0]), 0.06, 0.3); }
  });
}

/** Two galleries between and below the aerial walkways, on the faces the road sees. */
export function buildClHall(b: MeshBuilder) {
  const D = geoDomes().cf;
  gallery(b, D, 0.6, 3.4, 22, 18, (f) => 7 + 9 * Math.sin(f * Math.PI) ** 1.2);
  gallery(b, D, 1.6, 3.8, 11.5, 10, (f) => 9 + 8 * Math.sin(f * Math.PI) ** 1.2);
}
