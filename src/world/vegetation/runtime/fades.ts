/** Per-instance LOD state with short timed cross-fades, mirrored to a texture the vertex shaders read. */
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three';
import { FADE_S, STATE_W } from './glsl';

export const REST = 3;

export class LodFades {
  texture!: DataTexture;
  private data = new Float32Array(0);
  /** Instances currently holding state, and the selection that last touched each (-1: dropped but still listed). */
  private live: number[] = [];
  private seen = new Int32Array(0);
  private gen = 0;
  private dirty = false;
  clock = 0;
  /** Clock time when the last running fade ends. */
  busyUntil = -1;

  constructor() { this.ensure(1); }

  ensure(n: number) {
    if (n <= this.seen.length) return;
    const rows = Math.ceil(n / STATE_W), cap = rows * STATE_W;
    const d = new Float32Array(cap * 4), s = new Int32Array(cap);
    for (let i = 0; i < cap; i++) d[i * 4 + 1] = REST * 9;
    d.set(this.data); s.set(this.seen);
    this.data = d; this.seen = s;
    this.texture?.dispose();
    const t = (this.texture = new DataTexture(d, STATE_W, rows, RGBAFormat, FloatType));
    t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }

  /** Current target LOD, or -1 when the instance isn't tracked. State naming a LOD above `max` is dropped. */
  current(i: number, max = 7) {
    if (i >= this.seen.length || this.seen[i] <= 0) return -1;
    const k = this.data[i * 4 + 1] | 0;
    if ((k >> 3) > max || (k & 7) > max) { this.drop(i); return -1; }
    return k & 7;
  }
  private drop(i: number) {
    if (this.seen[i] > 0) this.seen[i] = -1;
    this.data[i * 4] = 0; this.data[i * 4 + 1] = REST * 9; this.data[i * 4 + 2] = 0; this.dirty = true;
  }
  /** Forget everything held for instance i, tone included. */
  forget(i: number) {
    if (i >= this.seen.length) return;
    this.drop(i); this.data[i * 4 + 3] = 0;
  }

  begin() { this.gen++; }
  /** Whether instance i still needs its baked tone. */
  untoned(i: number) { return this.data[i * 4 + 3] === 0; }
  /** Store a packed tone below 128 in the spare channel; zero there means none. */
  tone(i: number, code: number, indoor = 0) { const v = code + 128 + indoor * 256; if (this.data[i * 4 + 3] !== v) { this.data[i * 4 + 3] = v; this.dirty = true; } }
  clearTones() { for (let o = 3; o < this.data.length; o += 4) this.data[o] = 0; this.dirty = true; }

  /** Move instance i toward `lod`. Returns the LOD still fading out, or -1. Held state above `max` gives way at once. */
  set(i: number, lod: number, bias: number, snap: boolean, max = 7): number {
    const d = this.data, o = i * 4;
    let src = REST, dst = REST;
    if (this.seen[i] > 0) { const k = d[o + 1] | 0; src = k >> 3; dst = k & 7; } else if (!this.seen[i]) this.live.push(i);
    this.seen[i] = this.gen;
    let t0 = d[o];
    if (this.clock - t0 >= FADE_S) src = dst;
    if (snap || src > max || dst > max) src = dst = lod;
    else if (lod !== dst) {
      // Reversing mid-fade continues from where it is.
      if (lod === src && src !== dst) { t0 = this.clock - (FADE_S - (this.clock - t0)); src = dst; dst = lod; }
      else { src = dst; dst = lod; t0 = this.clock; }
      this.busyUntil = Math.max(this.busyUntil, t0 + FADE_S);
    }
    const k = src * 8 + dst;
    if (d[o + 1] !== k || d[o] !== t0 || d[o + 2] !== Math.fround(bias)) { d[o] = t0; d[o + 1] = k; d[o + 2] = bias; this.dirty = true; }
    return src !== dst ? src : -1;
  }

  /** Release instances not touched since begin(). */
  end() {
    let n = 0;
    for (const i of this.live) {
      if (this.seen[i] === this.gen) { this.live[n++] = i; continue; }
      this.seen[i] = 0; this.data[i * 4 + 1] = REST * 9; this.dirty = true;
    }
    this.live.length = n;
    if (this.dirty) { this.texture.needsUpdate = true; this.dirty = false; }
  }
  reset() { this.begin(); this.end(); this.busyUntil = -1; }
  dispose() { this.texture.dispose(); }
}
