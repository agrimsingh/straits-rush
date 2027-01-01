import type { Rect2 } from '../../../core/geo';

export const distTo = (b: Rect2, x: number, z: number) => {
  const dx = b.minX > x ? b.minX - x : x > b.maxX ? x - b.maxX : 0, dz = b.minZ > z ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
  return Math.sqrt(dx * dx + dz * dz);
};

/**
 * Pick a LOD with hysteresis. Refining happens at the boundary; coarsening waits until `d`
 * is `h` past it. Tiles beyond the last boundary are dropped (-1), as the original streamer did.
 */
export function selectLod(d: number, lods: readonly number[], scale: number, current: number, h: number, inner = scale): number {
  const n = lods.length;
  let lod = -1;
  for (let i = 0; i < n; i++) if (d <= lods[i] * (i === n - 1 ? scale : inner)) { lod = i; break; }
  if (current >= 0 && current < n && lod > current) {
    for (let i = current; i < n; i++) {
      if (i === lod) break;
      if (d <= lods[i] * (i === n - 1 ? scale : inner) * (1 + h)) return i;
    }
  }
  return lod;
}

export interface Focus { x: number; z: number; vx: number; vz: number; dirX: number; dirZ: number }

/** Smoothed planar velocity of the focus; jumps are treated as teleports. */
export class MotionTracker {
  vx = 0; vz = 0;
  private px = NaN; private pz = NaN;
  get speed() { return Math.hypot(this.vx, this.vz); }
  /** Returns true on a teleport. */
  update(x: number, z: number, dt: number) {
    if (Number.isNaN(this.px)) { this.px = x; this.pz = z; return false; }
    const dx = x - this.px, dz = z - this.pz, d = Math.hypot(dx, dz);
    const jump = d > Math.max(60, 400 * Math.max(dt, 0)) || (dt <= 0 && d > 20);
    if (jump) { this.reset(x, z); return true; }
    if (dt <= 0) return false;
    const k = 1 - Math.exp(-dt * 4);
    this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k;
    this.px = x; this.pz = z;
    return false;
  }
  reset(x = NaN, z = NaN) { this.vx = this.vz = 0; this.px = x; this.pz = z; }
}

/** Lower is sooner. Measured in effective metres. */
export function loadScore(b: Rect2, f: Focus, lookahead: number, o: { missing: boolean; refine: boolean; priority?: number }) {
  const d = distTo(b, f.x, f.z);
  const ahead = distTo(b, f.x + f.vx * lookahead, f.z + f.vz * lookahead);
  const mid = distTo(b, f.x + f.vx * lookahead * 0.5, f.z + f.vz * lookahead * 0.5);
  let s = Math.min(d, 0.35 * d + 0.65 * Math.min(ahead, mid));
  if (d > ahead + 1) s *= 0.85; else if (ahead > d + 1) s = d * 1.25 + 20;
  const cx = (b.minX + b.maxX) / 2 - f.x, cz = (b.minZ + b.maxZ) / 2 - f.z, l = Math.hypot(cx, cz);
  if (d > 0 && l > 0) {
    const facing = (cx * f.dirX + cz * f.dirZ) / l; // 1 ahead, -1 behind
    s *= 1.15 - 0.3 * facing;
  }
  if (o.missing) s *= 0.6; else if (!o.refine) s = s * 1.5 + 150;
  return s / (1 + Math.max(-0.9, (o.priority ?? 0) * 0.25));
}

/** Insertion-ordered LRU. */
export class LruCache<V extends { bytes: number }> {
  private map = new Map<string, V>();
  bytes = 0;
  evicted = 0;
  hits = 0;
  /** Share of retired entries that came back, smoothed. */
  rate = 0.25;
  constructor(private onEvict: (v: V) => void, private maxEntries = Infinity) {}
  get size() { return this.map.size; }
  put(k: string, v: V) { const old = this.take(k, false); if (old) this.onEvict(old); this.map.set(k, v); this.bytes += v.bytes; }
  take(k: string, hit = true): V | undefined {
    const v = this.map.get(k);
    if (v) { this.map.delete(k); this.bytes -= v.bytes; if (hit) { this.hits++; this.rate += (1 - this.rate) * 0.05; } }
    return v;
  }
  has(k: string) { return this.map.has(k); }
  trim(limit: number) {
    for (const [k, v] of this.map) { if (this.bytes <= limit && this.map.size <= this.maxEntries) break; this.take(k, false); this.evicted++; this.rate *= 0.95; this.onEvict(v); }
  }
  clear(match: (k: string) => boolean = () => true) {
    for (const [k, v] of [...this.map]) if (match(k)) { this.take(k, false); this.onEvict(v); }
  }
}
