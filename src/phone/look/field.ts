import * as THREE from 'three';
import type { TrackRuntime } from '../../sim/trackTypes';
import { dataTexture, seeded } from './noise';

export interface PoolStyle {
  /** Metres between pools along the road. */
  spacing: number;
  /** Pool radius in metres. */
  radius: number;
  /** 0..1 light that fills the road between pools. */
  fill: number;
  /** Share of pools in the accent colour. */
  accent: number;
  /** Strength of the pools along the road. */
  power: number;
}

export interface Lamp { x: number; z: number; r: number; k: number; accent?: boolean }

/**
 * Top-down map of artificial light around a track.
 * r: warm lamp light, g: accent light, b: nearness to the road, a: road height.
 */
export class LightField {
  readonly texture: THREE.DataTexture;
  /** x0, z0, 1/size, 1/size */
  readonly rect = new THREE.Vector4();
  readonly yRange = new THREE.Vector2();

  constructor(track: TrackRuntime, style: PoolStyle, lamps: Lamp[] = []) {
    const pts: { x: number; y: number; z: number; hw: number; tx: number; tz: number; s: number; main: boolean; wet: boolean }[] = [];
    const walk = (route: string | undefined, a: number, b: number) => {
      for (let s = a; s <= b; s += 4) {
        const m = track.sampleAt(s, route);
        if (route && m.route !== route) continue;
        pts.push({ x: m.center.x, y: m.center.y, z: m.center.z, hw: m.halfWidth, tx: m.tangent.x, tz: m.tangent.z, s, main: !route, wet: m.traversal === 'water' || m.surface === 'water' });
      }
    };
    walk(undefined, 0, track.length);
    for (const c of track.def.shortcuts ?? []) walk(c.id, c.sStart, c.sEnd);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const pad = 80, size = Math.max(x1 - x0, z1 - z0) + pad * 2;
    x0 = (x0 + x1 - size) / 2; z0 = (z0 + z1 - size) / 2;
    const n = size > 1400 ? 1024 : 512, k = n / size;
    const R = new Float32Array(n * n), G = new Float32Array(n * n), B = new Float32Array(n * n), H = new Float32Array(n * n).fill(y0), D = new Float32Array(n * n).fill(1e9);

    const splat = (buf: Float32Array, x: number, z: number, r: number, v: number, add: boolean) => {
      const cx = (x - x0) * k, cz = (z - z0) * k, rr = r * k, inv = 1 / (rr * rr);
      const i0 = Math.max(0, Math.floor(cx - rr)), i1 = Math.min(n - 1, Math.ceil(cx + rr)), j0 = Math.max(0, Math.floor(cz - rr)), j1 = Math.min(n - 1, Math.ceil(cz + rr));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = i + 0.5 - cx, dz = j + 0.5 - cz, q = 1 - (dx * dx + dz * dz) * inv;
        if (q <= 0) continue;
        const o = j * n + i, w = q * q * v;
        buf[o] = add ? buf[o] + w : Math.max(buf[o], w);
      }
    };
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i];
      splat(B, p.x, p.z, p.hw + 45, 1.6, false);
      if (style.fill > 0 && !p.wet) splat(R, p.x, p.z, p.hw + 10, style.fill * 1.5, false);
      const cx = (p.x - x0) * k, cz = (p.z - z0) * k, rr = Math.ceil((p.hw + 30) * k);
      for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(n - 1, cz + rr); j++) for (let q = Math.max(0, Math.floor(cx - rr)); q <= Math.min(n - 1, cx + rr); q++) {
        const d = (q - cx) ** 2 + (j - cz) ** 2, o = j * n + q;
        if (d < D[o]) { D[o] = d; H[o] = p.y; }
      }
    }

    const rnd = seeded(pts.length * 31 + 7);
    let next = 0, side = 1, run = 0, tinted = false;
    for (const p of pts) {
      if (p.s < next - style.spacing * 2) next = 0;
      if (p.s < next) continue;
      next = p.s + style.spacing * (0.8 + 0.4 * rnd());
      side = -side;
      if (run-- <= 0) { run = 2 + Math.floor(rnd() * 4); tinted = rnd() < style.accent; }
      if (p.wet) continue;
      const off = side * p.hw * 0.55, v = (p.main ? 1 : 0.7) * (0.75 + 0.5 * rnd()) * style.power;
      splat(tinted ? G : R, p.x + p.tz * off, p.z - p.tx * off, style.radius * (0.85 + 0.3 * rnd()), v * 1.3, true);
    }
    for (const l of lamps) { splat(l.accent ? G : R, l.x, l.z, l.r, l.k, true); splat(B, l.x, l.z, l.r * 1.3, 1.5, false); }

    const data = new Uint8Array(n * n * 4), span = Math.max(1, y1 - y0);
    const enc = (v: number) => Math.round(255 * Math.min(1, v > 0.7 ? 0.7 + 0.3 * (1 - Math.exp((0.7 - v) * 2.5)) : v));
    for (let i = 0; i < n * n; i++) {
      data[i * 4] = enc(R[i]); data[i * 4 + 1] = enc(G[i]); data[i * 4 + 2] = Math.round(255 * Math.min(1, B[i])); data[i * 4 + 3] = Math.round(255 * ((H[i] - y0) / span));
    }
    const t = dataTexture(data, n, n, false);
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.name = 'phone-light-field';
    this.texture = t;
    this.rect.set(x0, z0, 1 / size, 1 / size);
    this.yRange.set(y0, span);
  }

  dispose() { this.texture.dispose(); }
}
