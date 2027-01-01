/** Keeps passers-by off the edges of ledges and steps, and clear of anyone resting there. Node-safe. */

const CELL = 3;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Ledges {
  private cells = new Map<number, number[]>();
  /** How far in front of each seat passers-by keep. */
  readonly keep: Float32Array;
  private edge: Float32Array;
  readonly out = [0, 0];

  /** `S` holds x, y, z, heading, seat height and reach per seat. `bare` says where even empty ledges are kept clear of. */
  constructor(private S: number[], bare: (x: number, z: number) => boolean) {
    this.edge = Float32Array.from({ length: S.length / 6 }, (_, i) => (bare(S[i * 6]!, S[i * 6 + 2]!) ? 0.75 : -Infinity));
    this.keep = this.edge.slice();
    for (let i = 0; i < this.keep.length; i++) {
      const k = key(Math.floor(S[i * 6]! / CELL), Math.floor(S[i * 6 + 2]! / CELL)), l = this.cells.get(k);
      if (l) l.push(i); else this.cells.set(k, [i]);
    }
  }
  reset() { this.keep.set(this.edge); }
  take(i: number) { this.keep[i] = 1.35; }

  /** The offset that moves someone at (x, y, z) out in front of nearby ledges. */
  clear(x: number, y: number, z: number): number[] {
    const S = this.S, ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let px = 0, pz = 0;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const l = this.cells.get(key(i, j)); if (!l) continue;
      for (const s of l) {
        const o = s * 6, ox = x - S[o]!, oz = z - S[o + 2]!;
        if (ox * ox + oz * oz > 9 || Math.abs(y - S[o + 1]!) > 0.5) continue;
        const h = S[o + 3]!, fx = -Math.sin(h), fz = -Math.cos(h), f = ox * fx + oz * fz, k = this.keep[s]!;
        if (f >= k || f < -1.6) continue;
        const side = Math.abs(ox * fz - oz * fx);
        // Eases in along the ledge and from behind it, so nobody jumps.
        const w = (1 - smooth(0.7, 2.4, side)) * smooth(-1.6, -0.8, f), d = (k - f) * w;
        const along = px * fx + pz * fz;
        if (d > along) { px += fx * (d - along); pz += fz * (d - along); }
      }
    }
    const l = Math.hypot(px, pz), m = l > 1.6 ? 1.6 / l : 1;
    this.out[0] = px * m; this.out[1] = pz * m;
    return this.out;
  }
}
