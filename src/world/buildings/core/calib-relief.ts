// Geometry helpers for hand-fitted buildings that are modelled with real relief.
import { closeSwap, louvres, revealBox, trimBox } from './detail';
import { orient } from './geom';
import type { BuildCtx } from './kit';
import type { Opening } from './shapes';
import { F_FRONT, F_LEFT, F_RIGHT, at } from './sink';
import type { Frame, Sink, Surf } from './sink';
import type { Hex, Vec2 } from './types';

export const TV = F_FRONT | F_LEFT | F_RIGHT;

/** Plan point at (s, d) in a frame. */
export const plan2 = (f: Frame, s: number, d: number): Vec2 => { const p = at(f, s, 0, d); return [p[0], p[2]]; };
/** Oriented ring of a rectangle in a frame. */
export const ringIn = (f: Frame, s0: number, d0: number, s1: number, d1: number): Vec2[] => orient([plan2(f, s0, d0), plan2(f, s1, d0), plan2(f, s1, d1), plan2(f, s0, d1)]);

/** Stable 0..1 noise. */
export const noise = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };

/** One station of a rounded outline: position and outward normal. */
export interface Station { x: number; z: number; nx: number; nz: number; u: number }

/**
 * Open outline in frame space through [s, d] points ordered left to right seen from outside,
 * with each interior corner rounded by its radius.
 */
export function roundedPath(f: Frame, pts: [number, number, number][], seg: number): Station[] {
  const out: [number, number, number, number][] = [];
  const dir = (a: number[], b: number[]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [((b[0] - a[0]) / l), ((b[1] - a[1]) / l)]; };
  const first = dir(pts[0], pts[1]);
  out.push([pts[0][0], pts[0][1], -first[1], first[0]]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [s, d, r] = pts[i], a = dir(pts[i - 1], pts[i]), b = dir(pts[i], pts[i + 1]);
    const cx = s - a[0] * r + b[0] * r, cz = d - a[1] * r + b[1] * r;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI / 2, c = Math.cos(t), q = Math.sin(t);
      const nx = -a[1] * c - b[1] * q, nz = a[0] * c + b[0] * q;
      out.push([cx + nx * r, cz + nz * r, nx, nz]);
    }
  }
  const n = pts.length, last = dir(pts[n - 2], pts[n - 1]);
  out.push([pts[n - 1][0], pts[n - 1][1], -last[1], last[0]]);
  let u = 0;
  return out.map((q, i) => {
    if (i) u += Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]);
    const [x, z] = plan2(f, q[0], q[1]);
    return { x, z, nx: f.tx * q[2] + f.nx * q[3], nz: f.tz * q[2] + f.nz * q[3], u };
  });
}

/** Smooth wall along a path, pushed out by `o0` at the bottom and `o1` at the top. */
export function skin(g: Sink, path: Station[], y0: number, y1: number, o0 = 0, o1 = o0, ao0 = 1, ao1 = ao0) {
  const base = g.vertexCount, sl = (o0 - o1) / Math.max(1e-3, y1 - y0), k = 1 / Math.hypot(1, sl);
  path.forEach((p, i) => {
    g.vtx(p.x + p.nx * o0, y0, p.z + p.nz * o0, p.nx * k, sl * k, p.nz * k, p.u, y0 - g.groundY, ao0);
    g.vtx(p.x + p.nx * o1, y1, p.z + p.nz * o1, p.nx * k, sl * k, p.nz * k, p.u, y1 - g.groundY, ao1);
    if (i) { const q = base + i * 2 - 2; g.tri(q, q + 2, q + 3); g.tri(q, q + 3, q + 1); }
  });
}

/** Resample a path into `n` equal pieces, each split into `sub` steps. */
export function pieces(path: Station[], n: number, sub: number, gap = 0): Station[][] {
  const L = path[path.length - 1].u, w = L / n;
  const atU = (u: number): Station => {
    let i = 1; while (i < path.length - 1 && path[i].u < u) i++;
    const a = path[i - 1], b = path[i], t = Math.min(1, Math.max(0, (u - a.u) / Math.max(1e-6, b.u - a.u)));
    const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, l = Math.hypot(nx, nz) || 1;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: nx / l, nz: nz / l, u };
  };
  return Array.from({ length: n }, (_, i) => Array.from({ length: sub + 1 }, (_, k) => atU(i * w + gap / 2 + ((w - gap) * k) / sub)));
}

/** Jointed cladding whose joints and panel tones stay filtered at every distance. Panels are `w` by `h` metres. */
export const claddingSpec = (ctx: BuildCtx, wall: Hex, w: number, h: number) =>
  ctx.spec(ctx.parts[0].p, { pattern: 'blank', mat: 'paint', scan: 'paint', wall, trim: wall, bay: w, floor: h * 2, group: 1, structure: 0, mechEvery: 0, glowMode: 'none', wear: 0.25, grime: 0.8, autoRelief: false });

export interface LouvreLook { blade: Surf; flat: Surf; back: Surf; post: Surf; reveal: Surf }

/** Louvre band set `depth` behind the face at d, divided by mullions. Blades are modelled near the camera. */
export function louvreBand(ctx: BuildCtx, f: Frame, o: Opening, d: number, depth: number, L: LouvreLook, every = 1.5, pitch = 0.16) {
  const g = ctx.g, i = d - depth;
  g.surf(L.reveal); revealBox(g, f, o, depth + 0.1, { d, ao: 0.5 });
  const n = Math.max(1, Math.round((o.s1 - o.s0) / every));
  closeSwap(ctx, () => { g.surf(L.flat); g.rect(f, o.s0, o.h0, o.s1, o.h1, i, undefined, 0.95, 0.8); }, () => {
    g.surf(L.back); g.rect(f, o.s0, o.h0, o.s1, o.h1, i - 0.1, undefined, 0.6, 0.5);
    g.surf(L.blade); louvres(g, f, o, i + 0.02, pitch, 0.11, false, true);
    g.surf(L.post);
    for (let k = 1; k < n; k++) { const s = o.s0 + ((o.s1 - o.s0) * k) / n; trimBox(g, f, s - 0.05, o.h0, i - 0.1, s + 0.05, o.h1, i + 0.07, TV); }
  }, { shadow: 'keep' });
}

export const tones = (s: Surf, cols: Hex[]): Surf[] => cols.map((color) => ({ ...s, color }));
