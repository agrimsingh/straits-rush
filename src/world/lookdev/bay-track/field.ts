// Route-space light field for the night track: where floodlight pools sit and which side they come from.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { registeredLights } from '../../../render/lighting/shared/hooks';

const STEP = 2;
const N = 256, CELL = 1.5, REACH = 14;

export interface Shape {
  /** Metres between pools. */
  spacing: number;
  /** Half length of a pool as a share of the spacing. */
  length: number;
  /** Share of the pool left on the far side of the road. */
  across: number;
}

interface Node { x: number; y: number; z: number; hw: number; on: number; pool: number; side: number }

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class TrackField {
  readonly tex: DataTexture;
  readonly origin = { x: 0, z: 0, size: N * CELL };
  version = -1;
  private nodes: Node[] = [];
  private data = new Uint16Array(N * N * 4);
  private best = new Float32Array(N * N);
  private cx = NaN; private cz = NaN;

  constructor(private track: TrackRuntime, private shape: Shape) {
    const n = Math.max(8, Math.round(track.length / STEP));
    for (let i = 0; i < n; i++) {
      const q = track.sampleAt((i / n) * track.length);
      const off = q.traversal && q.traversal !== 'road';
      this.nodes.push({ x: q.center.x, y: q.center.y, z: q.center.z, hw: q.halfWidth, on: off ? 0 : 1, pool: 0, side: 0 });
    }
    this.tex = new DataTexture(this.data, N, N, RGBAFormat, HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = LinearFilter;
    this.tex.needsUpdate = true;
  }

  /** Lays pools along the lap, leaning on the floodlights other systems registered. */
  layout(shape: Shape) {
    this.shape = shape;
    const t = this.track, nodes = this.nodes, n = nodes.length, ds = t.length / n;
    const energy = new Float32Array(n), lean = new Float32Array(n);
    const reg = registeredLights();
    this.version = reg.version;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of nodes) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    for (const batch of reg.batches) for (const l of batch) {
      const p = l.position;
      if (p.x < minX - 30 || p.x > maxX + 30 || p.z < minZ - 30 || p.z > maxZ + 30) continue;
      if ((l.range ?? 20) < 18 || l.preset === 'neon' || l.preset === 'shop' || l.preset === 'fx' || l.preset === 'interior') continue;
      const q = t.project({ x: p.x, y: p.y - 10, z: p.z });
      const h = p.y - q.center.y, lat = Math.abs(q.lateral);
      if (h < 5 || h > 28 || lat > q.halfWidth + 10) continue;
      const i = Math.floor(q.s / ds) % n;
      // Aimed circuit floods outrank the street lamps around them.
      const w = Math.min(500, (l.intensity ?? 100) * (l.gain ?? 1)) * (l.direction ? 1 : 0.25);
      energy[i]! += w;
      if (lat > 1.5) lean[i]! += Math.sign(q.lateral) * w;
    }
    const at = (i: number) => ((i % n) + n) % n;
    const blur = (src: Float32Array, r: number) => {
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) { let a = 0; for (let k = -r; k <= r; k++) a += src[at(i + k)]!; out[i] = a; }
      return out;
    };
    const e = blur(energy, 1), side = blur(lean, 25), total = blur(energy, 25);
    // Strongest floods first, kept apart so each pool has room to fall off; gaps get pools of their own.
    const gap = Math.max(2, Math.round(shape.spacing / ds)), taken = new Uint8Array(n), centres: number[] = [];
    const take = (i: number, r: number) => { centres.push(i); for (let k = -r; k < r; k++) taken[at(i + k)] = 1; };
    const cand: number[] = [];
    for (let i = 0; i < n; i++) if (energy[i]! > 0) cand.push(i);
    cand.sort((x, y) => e[y]! - e[x]! || x - y);
    for (const i of cand) if (!taken[i]) take(i, Math.round(gap * 0.8));
    for (let i = 0; i < n; i++) if (!taken[i]) take(i, gap);
    const half = Math.max(1, gap * shape.length), pool = new Float32Array(n), reach = Math.ceil(half * 1.6);
    for (const c of centres) for (let k = -reach; k <= reach; k++) {
      const d = k / half, i = at(c + k);
      pool[i] = Math.max(pool[i]!, Math.exp(-d * d * 1.8));
    }
    for (let i = 0; i < n; i++) {
      const node = nodes[i]!;
      node.pool = pool[i]!;
      // Without a known fitting side, pools alternate gently.
      node.side = total[i]! > 0 ? Math.max(-1, Math.min(1, (side[i]! / total[i]!) * 2.5)) : 0.6 * Math.sin((i / gap) * Math.PI);
    }
    this.cx = NaN;
  }

  /** Keeps the baked window around the camera. */
  follow(x: number, y: number, z: number, s: number) {
    if (Math.abs(x - this.cx) < 40 && Math.abs(z - this.cz) < 40) return;
    this.cx = x; this.cz = z;
    const size = N * CELL, ox = Math.round((x - size / 2) / CELL) * CELL, oz = Math.round((z - size / 2) / CELL) * CELL;
    this.origin.x = ox; this.origin.z = oz;
    const far = DataUtils.toHalfFloat(60), zero = 0, hy = DataUtils.toHalfFloat(y);
    for (let i = 0; i < N * N; i++) { this.data[i * 4] = far; this.data[i * 4 + 1] = hy; this.data[i * 4 + 2] = zero; this.data[i * 4 + 3] = zero; }
    this.best.fill(1e9);
    const nodes = this.nodes, n = nodes.length, ds = this.track.length / n, c0 = Math.round(s / ds), span = Math.round(280 / ds);
    const order: number[] = [];
    for (let k = -span; k <= span; k++) {
      const i = c0 + k;
      if (this.track.loop) order.push(((i % n) + n) % n); else if (i >= 0 && i < n - 1) order.push(i);
    }
    for (const i of order) {
      const a = nodes[i]!, b = nodes[(i + 1) % n]!;
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      if (l2 < 1e-6 || l2 > 400) continue;
      const len = Math.sqrt(l2), r = Math.max(a.hw, b.hw) + REACH;
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - ox) / CELL)), i1 = Math.min(N - 1, Math.ceil((Math.max(a.x, b.x) + r - ox) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - r - oz) / CELL)), j1 = Math.min(N - 1, Math.ceil((Math.max(a.z, b.z) + r - oz) / CELL));
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const px = ox + (ii + 0.5) * CELL - a.x, pz = oz + (j + 0.5) * CELL - a.z;
        const u = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2));
        const ex = px - dx * u, ez = pz - dz * u, d = Math.sqrt(ex * ex + ez * ez);
        const hw = a.hw + (b.hw - a.hw) * u, out = d - hw, idx = j * N + ii;
        if (out > REACH || out >= this.best[idx]!) continue;
        this.best[idx] = out;
        // Left of travel in a y-up frame.
        const lat = (px * dz - pz * dx) / len;
        const side = a.side + (b.side - a.side) * u;
        const f = smooth(-1, 0.6, (lat / hw) * side);
        // Light thins across the road even between pools.
        const pool = (0.1 + 0.9 * (a.pool + (b.pool - a.pool) * u)) * (this.shape.across + (1 - this.shape.across) * f);
        const o = idx * 4;
        this.data[o] = DataUtils.toHalfFloat(out);
        this.data[o + 1] = DataUtils.toHalfFloat(a.y + (b.y - a.y) * u);
        this.data[o + 2] = DataUtils.toHalfFloat(pool);
        this.data[o + 3] = DataUtils.toHalfFloat(a.on + (b.on - a.on) * u);
      }
    }
    this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); }
}
