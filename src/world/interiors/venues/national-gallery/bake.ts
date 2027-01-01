import * as THREE from 'three';
import { Rng } from '../../../../core/rng';
import type { Colliders } from './collide';
import * as L from './layout';

export const MAP = { x0: -80, z0: -32, w: 120, h: 64, nx: 480, nz: 256 };
export const LEVELS = [L.FB, L.F0, L.F1, L.F2];
/** A pool of artificial light baked into the plan map. */
export interface Pool { x: number; y: number; z: number; r: number; k: number; cool?: number }
export const levelOf = (y: number) => (y < -1 ? 0 : y < 6 ? 1 : y < L.F2 - 0.4 ? 2 : 3);

const boxD = (b: L.Box2, x: number, z: number) => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
const ROOMS: L.Box2[][] = [[{ ...L.SPINE, x0: L.SPINE.x0 - 2, x1: L.SPINE.x1 + 2 }, L.PIT], [L.CT_OUT, L.G1, L.G2], [{ ...L.CORR, x1: L.CORR.x1 + 2 }, { ...L.LINK, z0: L.LINK.z0 - 1, z1: L.LINK.z1 + 1 }, L.LOBBY, L.LSTH, { ...L.U3, x1: L.BAL3.x1 + 2 }], [{ ...L.U3, x1: L.BAL3.x1 + 2 }]];
function roomD(x: number, z: number, lv: number) {
  let d = lv === 2 ? L.LIB.r - Math.hypot(x - L.LIB.x, z - L.LIB.z) : -1;
  for (const b of ROOMS[lv]) d = Math.max(d, boxD(b, x, z));
  return d;
}
const atriumD = (x: number, z: number) => Math.max(Math.min(x - L.XL, L.XR - x, z - L.ZB, L.ZF - z), Math.min(x - L.XI, z - L.ZI0, L.ZI1 - z, L.XR - x));

/** Per level: r occlusion, g warm lamp light, b sky visibility, a cool lamp light. */
export function* bakeSteps(col: Colliders, pools: Pool[]): Generator<void, THREE.DataArrayTexture> {
  const { x0, z0, w, h, nx, nz } = MAP, N = nx * nz, out = new Uint8Array(N * 4 * 4);
  const edge = (d: number, s = 0.8) => 0.35 + 0.65 * (1 - Math.exp(-Math.max(0, d) / s));
  const cover = (x: number, z: number, b: L.Box2, s: number) => { const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1); return Math.exp(-(dx * dx + dz * dz) / (s * s)) * (0.55 + 0.45 * Math.min(1, Math.max(0, boxD(b, x, z) + 0.5) / 2)); };
  for (let lv = 0; lv < 4; lv++) {
    const ao = new Float32Array(N), warm = new Float32Array(N), sky = new Float32Array(N), cool = new Float32Array(N);
    for (let j = 0; j < nz; j++) {
      if (j % 32 === 31) yield;
      const z = z0 + ((j + 0.5) / nz) * h;
      for (let i = 0; i < nx; i++) {
        const x = x0 + ((i + 0.5) / nx) * w, k = j * nx + i, ad = lv === 0 ? boxD(L.PIT, x, z) : atriumD(x, z);
        if (ad > (lv === 0 ? 0 : -1.2)) {
          ao[k] = edge(lv === 1 ? Math.min(ad, -boxD(L.PIT, x, z) + 0.6) : ad, 1.0);
          const open = 0.45 + 0.55 * Math.min(1, Math.max(0, Math.min(z - L.SKY.z0, L.SKY.z1 - z) + 6) / 10);
          const shade = lv < 2 ? Math.max(cover(x, z, L.B1, 2.4), cover(x, z, L.B2, 3) * 0.8) : lv === 2 ? cover(x, z, L.B2, 2) : 0;
          const ends = lv === 0 ? 0 : Math.exp(-Math.max(0, Math.min(z - L.ZB, L.ZF - z)) / 6) * 0.4;
          sky[k] = Math.min(1, (open * (1 - 0.8 * shade) + ends) * (0.65 + 0.35 * Math.min(1, Math.max(0, ad) / 4)));
          if (lv < 2) warm[k] = 0.35 * cover(x, z, L.B1, 1.2);
        } else { ao[k] = edge(roomD(x, z, lv), 0.7); sky[k] = 0; }
      }
    }
    const stamp = (cx: number, cz: number, rx: number, rz: number, f: (k: number, dx: number, dz: number) => void) => {
      const i0 = Math.max(0, Math.floor(((cx - rx - x0) / w) * nx)), i1 = Math.min(nx - 1, Math.ceil(((cx + rx - x0) / w) * nx));
      const j0 = Math.max(0, Math.floor(((cz - rz - z0) / h) * nz)), j1 = Math.min(nz - 1, Math.ceil(((cz + rz - z0) / h) * nz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i, x0 + ((i + 0.5) / nx) * w - cx, z0 + ((j + 0.5) / nz) * h - cz);
    };
    for (const b of col.blobs) {
      if (levelOf(b.y) !== lv || Math.abs(b.y - LEVELS[lv]) > 0.5) continue;
      stamp(b.x, b.z, b.rx + 1, b.rz + 1, (k, dx, dz) => {
        const d = b.round ? Math.hypot(dx, dz) - b.rx : Math.hypot(Math.max(0, Math.abs(dx) - b.rx), Math.max(0, Math.abs(dz) - b.rz));
        ao[k] = Math.min(ao[k], 0.15 + 0.85 * (1 - Math.exp(-Math.max(0, d - 0.05) / 0.35)));
      });
    }
    yield;
    let n = 0;
    for (const p of pools) {
      if (levelOf(p.y) !== lv) continue;
      if (++n % 24 === 0) yield;
      const t = p.cool ? cool : warm, R = p.r * 2.2, hard = p.cool && atriumD(p.x, p.z) < 0;
      stamp(p.x, p.z, R, R, (k, dx, dz) => { const q = (dx * dx + dz * dz) / (p.r * p.r); t[k] += p.k * Math.exp(hard ? -q * q * 1.2 : -q); });
    }
    yield;
    for (let k = 0; k < N; k++) {
      const o = (lv * N + k) * 4;
      out[o] = ao[k] * 255; out[o + 1] = Math.min(255, warm[k] * 100); out[o + 2] = sky[k] * 255; out[o + 3] = Math.min(255, cool[k] * 100);
    }
  }
  const t = new THREE.DataArrayTexture(out, nx, nz, 4);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Metres covered by one tile of the filigree mask. */
export const FIL = 8;
/**
 * Filigree canopy mask, 1 = open. r: the fine screen of slots in 1 x 0.5 m panels with clear panes;
 * g: a coarse version used for the light it casts.
 */
export function* filigreeSteps(): Generator<void, THREE.DataTexture> {
  const N = 1024, d = new Uint8Array(N * N * 4), r = new Rng('gallery-filigree');
  const px = N / FIL; // 128 px per metre
  for (let row = 0; row < FIL * 2; row++) {
    for (let c = -1; c < FIL; c++) {
      const off = (row % 2) * 0.5, clear = r.chance(0.14), dens = r.range(0.45, 0.8);
      const slots: number[] = [];
      for (let s = 0; s < 32; s++) slots.push(r.chance(dens) ? r.range(0.4, 1) : 0.15);
      const ph = slots.map(() => r.next());
      for (let y = 0; y < px / 2; y++) for (let x = 0; x < px; x++) {
        const X = Math.floor((c + off) * px) + x; if (X < 0 || X >= N) continue;
        const Y = (row * px) / 2 + y, s = x >> 2, fx = x & 3;
        const frame = x < 2 || y < 2;
        const v = ((y / (px / 4)) + ph[s]) % 1;
        const open = frame ? 0 : clear ? 1 : fx > 0 && v < slots[s] * 0.95 && y > 4 && y < px / 2 - 2 ? 1 : 0;
        const o = (Y * N + X) * 4;
        d[o] = open * 255; d[o + 1] = (clear ? 1 : dens * 0.6) * 255; d[o + 2] = clear ? 255 : 0; d[o + 3] = 255;
      }
    }
    yield;
  }
  // broader dapple for cast light
  const g = new Rng('gallery-dapple'), cells = 32, val = Float32Array.from({ length: cells * cells }, () => g.next());
  for (let y = 0; y < N; y++) {
    if (y % 128 === 127) yield;
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4, u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v);
      const fu = u - i, fv = v - j, at = (a: number, b: number) => val[(b % cells) * cells + (a % cells)];
      const n = (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
      d[o + 1] = Math.max(0, Math.min(255, (d[o + 1] / 255) * 150 + (n - 0.5) * 260 + 40));
    }
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Tileable noise: r broad, g veins, b grain, a clouds. */
export function* noiseSteps(): Generator<void, THREE.DataTexture> {
  const N = 256, r = new Rng('gallery-noise'), G = Float32Array.from({ length: 4096 }, () => r.next()), out = new Uint8Array(N * N * 4);
  const vn = (x: number, y: number, n: number, s: number) => {
    const fx = x * n, fy = y * n, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const at = (a: number, b: number) => G[(((b % n) + s * 7) & 63) * 64 + (((a % n) + s * 13) & 63)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const fbm = (x: number, y: number, n: number, o: number, s: number) => { let a = 0, w = 0.5, t = 0; for (let k = 0; k < o; k++) { a += w * vn(x, y, n << k, s + k); t += w; w *= 0.5; } return a / t; };
  const c8 = (v: number) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) {
    if (y % 16 === 15) yield;
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, o = (y * N + x) * 4, A = fbm(u, v, 4, 4, 1), B = fbm(u, v, 8, 3, 9), C = fbm(u, v, 32, 2, 20);
      const w = (A - 0.5) * 1.1 + (B - 0.5) * 0.4 + (C - 0.5) * 0.06;
      const t1 = Math.abs(Math.sin((u + v * 2 + w) * Math.PI)), t2 = Math.abs(Math.sin((u * 3 - v + w * 2) * Math.PI));
      out[o] = c8((A - 0.5) * 2.2 + 0.5);
      out[o + 1] = c8(Math.pow(1 - t1, 18) * 0.8 + Math.pow(1 - t1, 5) * 0.15 + Math.pow(1 - t2, 24) * 0.5);
      out[o + 2] = c8((C - 0.5) * 2 + 0.5);
      out[o + 3] = c8((B - 0.5) * 2.4 + 0.5);
    }
  }
  const t = new THREE.DataTexture(out, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
