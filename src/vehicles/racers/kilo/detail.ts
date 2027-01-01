import * as THREE from 'three';

/** Tileable wear texture: R chip field, G grime, B scratches, A micro relief. */
export function makeDetail(N = 512): THREE.DataTexture {
  let s = 4021;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const lattice = (n: number) => Float32Array.from({ length: n * n }, rnd);
  // accumulate periodic value noise into `out`
  const layer = (out: Float32Array, n: number, amp: number, m = n) => {
    const g = lattice(Math.max(n, m));
    const ix = new Int32Array(N), fx = new Float32Array(N);
    for (let i = 0; i < N; i++) { const t = (i / N) * n; ix[i] = t | 0; const f = t - ix[i]; fx[i] = f * f * (3 - 2 * f); }
    for (let y = 0; y < N; y++) {
      const t = (y / N) * m, iy = t | 0; let fy = t - iy; fy = fy * fy * (3 - 2 * fy);
      const r0 = iy * n, r1 = ((iy + 1) % m) * n;
      for (let x = 0; x < N; x++) {
        const a = ix[x], b = (a + 1) % n, f = fx[x];
        const u = g[r0 + a] + (g[r0 + b] - g[r0 + a]) * f, v = g[r1 + a] + (g[r1 + b] - g[r1 + a]) * f;
        out[y * N + x] += (u + (v - u) * fy) * amp;
      }
    }
  };
  const norm = (o: Float32Array) => {
    // equalise roughly around mean 0.5, sd 0.17
    let mu = 0, sd = 0; for (const v of o) mu += v; mu /= o.length; for (const v of o) sd += (v - mu) ** 2; sd = Math.sqrt(sd / o.length) || 1;
    for (let i = 0; i < o.length; i++) o[i] = 0.5 + ((o[i] - mu) / sd) * 0.17;
    return o;
  };
  const f = () => new Float32Array(N * N);
  const k = N / 512;
  const chip = f(), grime = f(), scr = f(), hgt = f();
  layer(chip, 24, 0.45); layer(chip, 64, 0.32); layer(chip, 128, 0.18); layer(chip, Math.round(256 * k), 0.1); norm(chip);
  layer(grime, 4, 0.5); layer(grime, 12, 0.3); layer(grime, 40, 0.15); layer(grime, 48, 0.18, 6); norm(grime);
  layer(hgt, 64, 0.5); layer(hgt, Math.round(160 * k), 0.5); norm(hgt);
  // scratches
  for (let i = 0; i < 150; i++) {
    const x = rnd() * N, y = rnd() * N, a = (rnd() < 0.7 ? 0.3 : rnd() * 3.14) + (rnd() - 0.5) * 0.7, len = (8 + rnd() * rnd() * 110) * k, str = 0.3 + rnd() * 0.7;
    for (let t = 0; t < len; t += 0.7) {
      const px = (((x + Math.cos(a) * t) | 0) + N * 4) % N, py = (((y + Math.sin(a) * t + Math.sin(t * 0.05) * 1.5) | 0) + N * 4) % N;
      scr[py * N + px] = Math.max(scr[py * N + px], str * Math.sin((t / len) * Math.PI));
    }
  }
  // small impact pits in the chip field
  for (let i = 0; i < 40; i++) {
    const gx = rnd() * N, gy = rnd() * N;
    for (let n = 0; n < 4; n++) {
      const cx = gx + (rnd() - 0.5) * 40 * k, cy = gy + (rnd() - 0.5) * 40 * k, r = (3 + rnd() * rnd() * 9) * k;
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const d = Math.hypot(x, y) / r; if (d > 1) continue;
        const j = ((((cy + y) | 0) + N) % N) * N + ((((cx + x) | 0) + N) % N);
        chip[j] += 0.3 * (1 - d * d);
      }
    }
  }
  const data = new Uint8Array(N * N * 4);
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < N * N; i++) { data[i * 4] = q(chip[i]); data[i * 4 + 1] = q(grime[i]); data[i * 4 + 2] = q(scr[i]); data[i * 4 + 3] = q(hgt[i]); }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  t.userData.shared = true;
  return t;
}
