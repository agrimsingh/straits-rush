// Night frontage of the terminal on the side facing the race: one unbroken curved wall per storey under a
// shallow overhang, as on the real building. It is drawn only after dark and stays out of the bake.
import * as THREE from 'three';
import { landmarkUniforms, MeshBuilder, surface, type Surf } from '../_kit/kit';
import { fxUniforms } from './flyer-light';
import { FRONT_BOT, FRONT_DEPTH, FRONT_ROLE, FRONT_SPAN, FRONT_TOP } from './flyer-light-front';
import { LEVELS } from './layout';
import { flyerUber } from './look';
import { photoUniforms } from './photo';
import { ARC, dist, floorY, idxAt, N, O, RUNS, soffitY, type P2 } from './site';

const SKIN: Surf = surface({ color: 0xffffff, shift: FRONT_ROLE, variation: 0, grime: 0, wet: 0, realism: 0, bake: { density: 0, opacity: 0 }, uber: flyerUber });

const WALL = 0, SOFFIT = 1, FASCIA = 2, UNDER = 3, OVER = 4, SIDE = 5;
const I0 = idxAt(FRONT_SPAN[0]), I1 = idxAt(FRONT_SPAN[1]);
const C: P2 = [8, 6];

/** Outward unit vector at ring vertex i. */
const outAt = (t: number, i: number): P2 => { const p = O[t][i], l = dist(p, C); return [(p[0] - C[0]) / l, (p[1] - C[1]) / l]; };

/** One profile point: w share of the overhang depth, e extra inset (m), y height. */
type PP = [number, number, number];

function vert(b: MeshBuilder, t: number, part: number, i: number, [w, e, y]: PP, n: [number, number, number], u: number, v: number) {
  let id = 0;
  b.shade({ glow: w, phase: t * 1000 + part * 100 + e + 50 }, () => {
    b.begin(SKIN);
    id = b.vert(O[t][i][0], y, O[t][i][1], n[0], n[1], n[2], u, v);
  });
  return id;
}

/** Sweep one profile edge along the ring. Faces outward when c is above a, upward when c is further in. */
function sweep(b: MeshBuilder, t: number, part: number, a: PP, c: PP, step: number, flat = 0) {
  const y0 = floorY(t);
  let pa = -1, pc = -1;
  for (let i = I0; i <= I1; i += step) {
    const [ox, oz] = outAt(t, i);
    const n: [number, number, number] = flat ? [0, flat, 0] : [ox, 0, oz];
    const u = ARC[t].at(i);
    const va = flat ? a[0] : a[2] - y0, vc = flat ? c[0] : c[2] - y0;
    const ia = vert(b, t, part, i, a, n, u, va), ic = vert(b, t, part, i, c, n, u, vc);
    if (pa >= 0) { b.tri(pa, ia, ic); b.tri(pa, ic, pc); }
    pa = ia; pc = ic;
  }
}

/** Quad across the overhang at ring vertex i, facing along the ring (k = +1 toward higher i). */
function across(b: MeshBuilder, t: number, i: number, k: number, p: PP[]) {
  const [ox, oz] = outAt(t, i), y0 = floorY(t);
  const n: [number, number, number] = [oz * k, 0, -ox * k];
  const id = p.map((q) => vert(b, t, SIDE, i, q, n, ARC[t].at(i), q[2] - y0));
  if (k < 0) { b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]); } else { b.tri(id[0], id[2], id[1]); b.tri(id[0], id[3], id[2]); }
}

/** Shop signs on the covered stretch, as placed by terminal.ts. */
const SIGNS = RUNS.filter((r) => r.t === 0 && r.kind === 'glass' && r.path.len > 15).map((r) => {
  const s = r.path.len * 0.25, q = r.path.sample(s), p = r.path.at(s, 0.3);
  const a = (((Math.atan2(-(p[1] - C[1]), p[0] - C[0]) / (Math.PI * 2)) + 1) % 1) * N;
  const i = Math.floor(a), f = a - i;
  const R = Math.hypot(O[0][i][0] - C[0], O[0][i][1] - C[1]) * (1 - f) + Math.hypot(O[0][i + 1][0] - C[0], O[0][i + 1][1] - C[1]) * f;
  const A = O[0][i - 1], B = O[0][i + 2], l = dist(A, B);
  return { p, n: q.n, i: a, R, t: [(B[0] - A[0]) / l, (B[1] - A[1]) / l] as P2 };
}).filter((s) => s.i > I0 + 2 && s.i < I1 - 2);

function build(b: MeshBuilder, step: number) {
  for (let t = 0; t < 3; t++) {
    const y0 = floorY(t), ys = soffitY(t) - 0.03, y1 = LEVELS[t];
    const bot = y0 + FRONT_BOT[t], top = y0 + FRONT_TOP[t];
    const r = t === 2 ? 0.06 : 0.16; // recess of the lower band
    sweep(b, t, WALL, [1, -0.08, y0 - (t ? 0 : 0.5)], [1, -0.08, bot], step);
    sweep(b, t, OVER, [1, -0.08, bot], [1, r, bot], step, 1);
    sweep(b, t, WALL, [1, r, bot], [1, r, top], step);
    sweep(b, t, UNDER, [1, r, top], [1, 0, top], step, -1);
    sweep(b, t, WALL, [1, 0, top], [1, 0, ys], step);
    sweep(b, t, SOFFIT, [1, 0, ys], [0, -0.1, ys], step, -1);
    sweep(b, t, FASCIA, [0, -0.1, ys], [0, -0.1, y1], step);
    sweep(b, t, OVER, [0, -0.1, y1], [0, 0.3, y1], step, 1);
    const back = t ? 3.4 : 5.2;
    const cap: PP[] = [[1, 0, y0], [1, 0, ys], [0, back, ys], [0, back, y0]];
    across(b, t, I0, -1, cap); across(b, t, I1, 1, cap);
  }
}

/** Attach the night frontage to a near or middle level. */
export function frontSkin(host: MeshBuilder) {
  if (host.lod > 1) return;
  const b = new MeshBuilder(host.lod, 'singapore-flyer-front');
  build(b, host.lod ? 2 : 1);
  for (const c of [...b.finish().children] as THREE.Mesh[]) {
    c.name = 'front-' + c.name;
    c.userData.lmDetail = { light: 'none', shadow: false };
    c.castShadow = false;
    c.renderOrder = -0.5;
    // Vertices are stored on the slab line and moved inward when drawn.
    c.geometry.computeBoundingSphere();
    c.geometry.boundingSphere!.radius += 6;
    host.add(c);
  }
}

const moved = new WeakMap<THREE.BufferGeometry, { rest: Float32Array; at: number }>();

/** Carry the shop signs out onto the frontage after dark, and back by day. */
export function frontDrive(root: THREE.Object3D) {
  const on = fxUniforms.uFxOn.value.x > 0 && landmarkUniforms.uLmNight.value > 0.35 && photoUniforms.uFpOn.value > 0.5;
  const at = on ? FRONT_DEPTH[0] : -1;
  const m = root.children.find((c) => c.name === 'signs') as THREE.Mesh | undefined;
  if (!m) return;
  const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute | undefined;
  if (!P) return;
  let s = moved.get(g);
  if (!s) { if (at < 0) return; moved.set(g, (s = { rest: Float32Array.from(P.array as Float32Array), at: -1 })); }
  if (s.at === at) return;
  s.at = at;
  const A = P.array as Float32Array;
  A.set(s.rest);
  if (at >= 0) for (let q = 0; q + 17 < A.length; q += 18) {
    const cx = (A[q] + A[q + 6]) / 2, cy = (A[q + 1] + A[q + 7]) / 2, cz = (A[q + 2] + A[q + 8]) / 2;
    const sg = SIGNS.find((k) => Math.abs(cy - 6.68) < 0.05 && Math.hypot(k.p[0] - cx, k.p[1] - cz) < 0.2);
    if (!sg) continue;
    const l = dist(sg.p, C), k = (sg.R - at + 0.25) / l;
    const nx = C[0] + (sg.p[0] - C[0]) * k, nz = C[1] + (sg.p[1] - C[1]) * k;
    // Lay the quad along the new wall.
    const rx = sg.n[1], rz = -sg.n[0];
    for (let v = q; v < q + 18; v += 3) { const o = (A[v] - cx) * rx + (A[v + 2] - cz) * rz; A[v] = nx + sg.t[0] * o; A[v + 2] = nz + sg.t[1] * o; }
  }
  P.needsUpdate = true;
}
