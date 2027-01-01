// Which rooms are lit after dark, generated once and mip-filtered so distant windows stay calm.
import * as THREE from 'three';

export const CELLS = 64;
/** Lit share baked into each channel. Every channel keeps the rooms of the one before. */
export const SHARES = [0.12, 0.2, 0.32, 0.5] as const;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Short runs of lit rooms, budgeted per 8x8 block so every stretch of facade gets its share. */
export function cellData(seed = 23): Uint8Array {
  const r = rng(seed), d = new Uint8Array(CELLS * CELLS * 4), B = 8;
  for (let by = 0; by < CELLS; by += B) for (let bx = 0; bx < CELLS; bx += B) {
    const rank = new Float32Array(B * B).fill(9), level = new Uint8Array(B * B);
    // Some floors are busier than others, so some stay dark.
    const busy = Array.from({ length: B }, () => r() ** 1.3);
    const runs: { x: number; y: number; n: number; k: number; l: number }[] = [];
    for (let y = 0; y < B; y++) for (let x = Math.floor(r() * 2); x < B;) {
      const q = r(), n = Math.min(B - x, q < 0.4 ? 1 : q < 0.88 ? 2 : 3);
      runs.push({ x, y, n, k: r() * 0.65 + busy[y] * 0.4, l: Math.round((0.5 + r() * 0.5) * 255) });
      x += n + (r() < 0.7 ? 1 : 0);
    }
    let used = 0;
    while (runs.length) {
      let best = 0;
      for (let i = 1; i < runs.length; i++) if (runs[i].k < runs[best].k) best = i;
      const [{ x, y, n, l }] = runs.splice(best, 1);
      for (let i = 0; i < n; i++) { rank[y * B + x + i] = (used + n * 0.5) / (B * B); level[y * B + x + i] = l; }
      used += n;
      // A second run on the same floor waits, so light spreads over the height.
      for (const o of runs) if (o.y === y) o.k += 0.2;
    }
    const scale = 0.85 + 0.3 * r();
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const o = ((by + y) * CELLS + bx + x) * 4, i = y * B + x;
      SHARES.forEach((s, c) => { if (rank[i] < s * scale) d[o + c] = level[i]; });
    }
  }
  return d;
}

export function cellTexture() {
  const t = new THREE.DataTexture(cellData(), CELLS, CELLS, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
