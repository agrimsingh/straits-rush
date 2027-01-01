/** Dedicated colour and surface maps for the close-up level of one model. */
import * as THREE from 'three';
import { bleed, toSrgb } from './atlas';
import { PASS, type Capturer } from './capture';
import { saveUrl } from './common';
import { attr } from './mesh';

export const OWN = 1024;

function png(px: Uint8ClampedArray, n: number) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  c.getContext('2d')!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, n, n), 0, 0);
  return c.toDataURL('image/png');
}

/** Tangent frame per texel, matching the derivative frame the runtime shader builds. */
function frames(g: THREE.BufferGeometry, idx: ArrayLike<number>, uv: Float32Array, n: number, pos: Float32Array) {
  const T = new Float32Array(n * n * 3), B = new Float32Array(n * n * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]), e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
    const u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-12) continue;
    const tt = e1.map((x, k) => (x * v2 - e2[k] * v1) / det), bb = e1.map((x, k) => (e2[k] * u1 - x * u2) / det);
    const ax = uv[a * 2] * n, ay = uv[a * 2 + 1] * n, bx = uv[b * 2] * n, by = uv[b * 2 + 1] * n, cx = uv[c * 2] * n, cy = uv[c * 2 + 1] * n;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(n - 1, Math.ceil(Math.max(ay, by, cy)));
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area, w2 = 1 - w0 - w1;
      if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
      T.set(tt, (y * n + x) * 3); B.set(bb, (y * n + x) * 3);
    }
  }
  return { T, B };
}

/**
 * Bake `<name>-col` (colour) and `<name>-srf` (tangent normal x, y and roughness).
 * `pos` holds the posed vertex positions the capture saw.
 */
export async function bakeOwn(cap: Capturer, name: string, mesh: THREE.Mesh, g: THREE.BufferGeometry, idx: ArrayLike<number>, uv: Float32Array, col: Float32Array, srf: Float32Array, pos = attr(g, 'position'), n = OWN) {
  const [bump, flat] = cap.uv(mesh, g, idx, uv, n, [PASS.bump, PASS.flat]);
  const { T, B } = frames(g, idx, uv, n, pos);
  const out = new Float32Array(n * n * 4), N = new THREE.Vector3(), M = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < n * n; i++) {
    if (!bump[i * 4 + 3]) continue;
    N.fromArray(flat, i * 4).normalize(); M.fromArray(bump, i * 4).normalize();
    if (M.dot(N) < 0) M.negate();
    t.fromArray(T, i * 3); b.fromArray(B, i * 3);
    t.addScaledVector(N, -N.dot(t)); b.addScaledVector(N, -N.dot(b));
    let x = 0, y = 0;
    if (t.lengthSq() > 1e-20 && b.lengthSq() > 1e-20 && Number.isFinite(M.x)) { x = M.dot(t.normalize()); y = M.dot(b.normalize()); }
    out.set([x * 0.5 + 0.5, y * 0.5 + 0.5, srf[i * 4], 1], i * 4);
  }
  bleed(col, n, n); bleed(out, n, n);
  const c8 = new Uint8ClampedArray(n * n * 4), s8 = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < n * n * 4; i += 4) {
    for (let k = 0; k < 3; k++) { c8[i + k] = toSrgb(col[i + k]); s8[i + k] = Math.round(out[i + k] * 255); }
    c8[i + 3] = s8[i + 3] = 255;
  }
  await saveUrl(`own/${name}-col.png`, png(c8, n));
  await saveUrl(`own/${name}-srf.png`, png(s8, n));
}
