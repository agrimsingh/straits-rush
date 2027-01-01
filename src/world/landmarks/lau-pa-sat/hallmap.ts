// Placement of loose fixtures and a plan-view map of the hall's contact shadows, lamp pools and foot traffic.
import * as THREE from 'three';
import { rng } from '../_kit/kit';
import { ANNEXES, BEDS, CARTS, COLUMNS, CORES, KIOSK, KIOSK_X, LAMPS, LAID_RUNS, PARASOLS, PAVILION, PAVILION_R, RUNS, STALLS, TABLES, TROUGHS, annexRect, edgeDist, inRect, octDist, toFace, toPlan, type P2, type Rect, type Table } from './plan';
import { FRAME_POSTS } from './support';

export type FixtureKind = 'bin' | 'trays' | 'board' | 'crates' | 'wet';
export interface Fixture extends Rect { kind: FixtureKind; seed: number; y: number }

const SIZE: Record<FixtureKind, [number, number]> = { bin: [0.6, 0.6], trays: [1.24, 0.64], board: [0.6, 0.5], crates: [1.0, 0.6], wet: [0.35, 0.35] };

/** Distance from a point to a rect (0 inside). */
function rectDist(r: Rect, x: number, z: number) {
  const c = Math.cos(r.rot), s = Math.sin(r.rot), dx = x - r.x, dz = z - r.z;
  const a = Math.max(0, Math.abs(dx * c - dz * s) - r.w / 2), b = Math.max(0, Math.abs(dx * s + dz * c) - r.d / 2);
  return Math.hypot(a, b);
}
function polyDist(p: readonly P2[], x: number, z: number) {
  let best = 1e9, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, az] = p[j], [bx, bz] = p[i], ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if ((az > z) !== (bz > z) && x < ax + ((z - az) / ez) * ex) inside = !inside;
  }
  return inside ? 0 : best;
}
const POSTS: P2[] = [...COLUMNS.filter((c) => !c.hung).map((c): P2 => [c.x, c.z]), ...FRAME_POSTS];
const tableRect = (t: Table): Rect => ({ x: t.x, z: t.z, rot: t.rot, w: t.long ? 1.6 : 0.84, d: t.long ? 0.76 : 0.84 });
const OUTSIDE = [...ANNEXES.map(annexRect), ...BEDS, ...CARTS];

export const FIXTURES: Fixture[] = [];
function place(kind: FixtureKind, x: number, z: number, rot: number, y = 0.02) {
  const [w, d] = SIZE[kind], r = Math.hypot(w, d) / 2;
  if (edgeDist(x, z) < 1.0 + r || octDist(x, z) > 32.2 || octDist(x - KIOSK_X, z) < KIOSK + 0.8 + r) return false;
  if (POSTS.some((p) => Math.hypot(p[0] - x, p[1] - z) < r + 0.4)) return false;
  if (LAID_RUNS.some((q) => rectDist(q, x, z) < r + 0.12) || CORES.some((q) => polyDist(q, x, z) < r + 0.15)) return false;
  if (TROUGHS.some((q) => rectDist(q, x, z) < r + 0.1) || TABLES.some((t) => Math.hypot(t.x - x, t.z - z) < r + 1.05)) return false;
  if (FIXTURES.some((q) => Math.hypot(q.x - x, q.z - z) < 4)) return false;
  FIXTURES.push({ kind, x, z, rot, w, d, y, seed: FIXTURES.length });
  return true;
}
{
  const R = rng('lps-fixtures');
  const kinds: FixtureKind[] = ['board', 'bin', 'trays', 'crates', 'bin', 'wet', 'board'];
  let n = 0;
  for (const r of LAID_RUNS) for (const s of [-1, 1]) {
    const kind = kinds[n++ % kinds.length];
    // beside the end of a run, or tucked against its back
    const spots: [number, number, number][] = [[s * (r.w / 2 + 0.85), r.d / 2 - 0.5, 0], [s * (r.w / 2 + 0.85), -0.4, (s * Math.PI) / 2], [s * (r.w / 2 - 1.2), -r.d / 2 - 0.8, Math.PI]];
    spots.some(([a, b, t]) => place(kind, ...inRect(r, a, b), r.rot + t + (R() - 0.5) * 0.3));
  }
  for (const t of TABLES) {
    if (R() < 0.85) continue;
    const kind: FixtureKind = R() < 0.6 ? 'trays' : 'bin';
    [0, 1, 2, 3].some((i) => { const a = i * 1.5708; return place(kind, ...inRect(tableRect(t), Math.sin(a) * 2.0, Math.cos(a) * 2.0), t.rot + a); });
  }
}

/** Half extent of the square the map covers. */
export const MAP_HALF = 52;
const N = 512, PX = (2 * MAP_HALF) / N;

/** R openness at floor level, G pendant light, B spill from stall fronts, A foot traffic. Light is stored halved. */
function paint() {
  const occ = new Float32Array(N * N), glint = new Float32Array(N * N), lamp = new Float32Array(N * N), spill = new Float32Array(N * N), walk = new Float32Array(N * N);
  const each = (x: number, z: number, r: number, fn: (i: number, px: number, pz: number) => void) => {
    const i0 = Math.max(0, Math.floor((x - r + MAP_HALF) / PX)), i1 = Math.min(N - 1, Math.ceil((x + r + MAP_HALF) / PX));
    const j0 = Math.max(0, Math.floor((z - r + MAP_HALF) / PX)), j1 = Math.min(N - 1, Math.ceil((z + r + MAP_HALF) / PX));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * N + i, (i + 0.5) * PX - MAP_HALF, (j + 0.5) * PX - MAP_HALF);
  };
  const shade = (x: number, z: number, r: number, k: number, fall: number, dist: (px: number, pz: number) => number) =>
    each(x, z, r + fall * 4, (i, px, pz) => { const v = k * Math.exp(-Math.max(0, dist(px, pz)) / fall); occ[i] = 1 - (1 - occ[i]) * (1 - v); });
  const box = (r: Rect, k: number, fall: number) => shade(r.x, r.z, Math.hypot(r.w, r.d) / 2, k, fall, (x, z) => rectDist(r, x, z));
  const dot = (x: number, z: number, r: number, k: number, fall: number) => shade(x, z, r, k, fall, (px, pz) => Math.hypot(px - x, pz - z) - r);
  const glow = (m: Float32Array, x: number, z: number, k: number, s: number) =>
    each(x, z, s * 2.5, (i, px, pz) => { m[i] += k * Math.exp(-((px - x) ** 2 + (pz - z) ** 2) / (s * s)); });

  for (const r of RUNS) box(r, 0.75, 0.55);
  for (const c of CORES) shade(c[0][0], c[0][1], 16, 0.7, 0.5, (x, z) => polyDist(c, x, z));
  for (const r of [...TROUGHS, ...OUTSIDE]) box(r, 0.6, 0.35);
  for (const f of FIXTURES) box(f, 0.6, 0.25);
  for (const [x, z] of POSTS) dot(x, z, 0.3, 0.65, 0.3);
  for (const t of TABLES) { box(tableRect(t), 0.55, 0.4); dot(t.x, t.z, 0.7, 0.2, 0.5); }
  for (const p of PARASOLS) dot(p.x, p.z, 0.9, 0.4, 0.6);
  shade(KIOSK_X, 0, KIOSK + 0.5, 0.7, 0.55, (x, z) => octDist(x - KIOSK_X, z) - KIOSK);
  dot(PAVILION[0], PAVILION[1], PAVILION_R, 0.5, 0.5);

  LAMPS.forEach(([x, y, z], i) => {
    const k = 0.8 + 0.25 * Math.sin(i * 2.4);
    glow(lamp, x, z, k * (y > 6 ? 1.05 : 0.95), y > 6 ? 2.0 : 1.8);
    glow(glint, x, z, k, 0.9);
  });
  glow(lamp, 0, 0, 0.35, 6);
  for (const s of STALLS) for (const a of [-0.28, 0.28]) glow(spill, ...inRect(s, a * s.w, s.d / 2 + 0.5), 0.85, 1.7);
  for (let k = 0; k < 8; k++) { const [x, z] = toPlan(k, 0, KIOSK + 0.6); glow(spill, x + KIOSK_X, z, 0.6, 2.0); }
  for (const c of CARTS) glow(spill, ...inRect(c, 0, 0.6), 1.1, 1.8);
  for (const a of ANNEXES) for (const s of [-1, 1]) for (let u = -a.w / 2 + 1.5; u < a.w / 2; u += 3) glow(spill, ...toPlan(a.k, a.u + u, a.d + s * (a.len / 2 + 0.6)), 0.7, 2.2);

  // foot traffic: computed coarsely, then smoothed
  const C = 128, coarse = new Float32Array(C * C), CP = (2 * MAP_HALF) / C;
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const x = (i + 0.5) * CP - MAP_HALF, z = (j + 0.5) * CP - MAP_HALF;
    const k = Math.round(Math.atan2(x, z) / (Math.PI / 4)), [u, d] = toFace(k, x, z);
    const aisle = Math.exp(-((Math.abs(u) - (d > 17 && d < 28 ? 2.7 : 0)) ** 2) / 2.2);
    const ring = Math.exp(-((d - 11.5) ** 2) / 6) + 0.7 * Math.exp(-((d - 27.6) ** 2) / 1.5);
    const lane = Math.exp(-((edgeDist(x, z) + 4.5) ** 2) / 9);
    coarse[j * C + i] = Math.min(1, Math.max(aisle * 0.8, ring, lane));
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const fx = Math.min(C - 1.001, Math.max(0, (i + 0.5) / 4 - 0.5)), fz = Math.min(C - 1.001, Math.max(0, (j + 0.5) / 4 - 0.5));
    const a = Math.floor(fx), b = Math.floor(fz), s = fx - a, t = fz - b, q = b * C + a;
    walk[j * N + i] = (coarse[q] * (1 - s) + coarse[q + 1] * s) * (1 - t) + (coarse[q + C] * (1 - s) + coarse[q + C + 1] * s) * t;
  }
  const out = new Uint8Array(N * N * 4), out2 = new Uint8Array(N * N * 4), B = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  for (let i = 0; i < N * N; i++) { out[i * 4] = B(1 - occ[i]); out[i * 4 + 1] = B(lamp[i] / 2); out[i * 4 + 2] = B(spill[i] / 2); out[i * 4 + 3] = B(walk[i]); out2[i * 4] = B(glint[i]); out2[i * 4 + 3] = 255; }
  return [out, out2];
}

let tex: THREE.Texture[] | undefined;
function maps() {
  if (!tex) {
    const live = typeof document !== 'undefined';
    const data = live ? paint() : [new Uint8Array([255, 80, 40, 80]), new Uint8Array([0, 0, 0, 255])];
    tex = data.map((d) => {
      const t = new THREE.DataTexture(d, live ? N : 1, live ? N : 1);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    });
  }
  return tex;
}
export const hallMap = () => maps()[0];
/** Tight spots under each pendant, for reflections in the floor. */
export const glintMap = () => maps()[1];
