/**
 * What the baked city and landmarks put around one track, fitted offline by tools/phone/track/bake-surround.ts.
 * A 2 m raster near the route: ground height and what stands on each cell.
 */
export const surroundPath = (id: string) => `phone/track/${id}.fit.bin`;

export const FIT = { land: 1, solid: 2, tree: 4, crown: 8, deck: 16, roof: 32, mark: 64 } as const;
/** Bytes per cell: flags, ground (i8, 0.1 m steps from the reference), reference height (u8). */
const B = 3;

export class Surround {
  constructor(readonly x0: number, readonly z0: number, readonly cell: number, readonly w: number, readonly h: number, readonly data: Uint8Array) {}

  static parse(buf: ArrayBuffer): Surround | null {
    const v = new DataView(buf);
    if (buf.byteLength < 24 || v.getUint32(0, true) !== 0x31544653) return null;
    return new Surround(v.getFloat32(4, true), v.getFloat32(8, true), v.getFloat32(12, true), v.getUint32(16, true), v.getUint32(20, true), new Uint8Array(buf, 24));
  }
  pack(): Uint8Array {
    const o = new Uint8Array(24 + this.data.length), v = new DataView(o.buffer);
    v.setUint32(0, 0x31544653, true); v.setFloat32(4, this.x0, true); v.setFloat32(8, this.z0, true); v.setFloat32(12, this.cell, true);
    v.setUint32(16, this.w, true); v.setUint32(20, this.h, true); o.set(this.data, 24);
    return o;
  }
  static make(x0: number, z0: number, cell: number, w: number, h: number) { return new Surround(x0, z0, cell, w, h, new Uint8Array(w * h * B)); }

  idx(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : (j * this.w + i) * B;
  }
  set(k: number, flags: number, ref: number, ground: number) {
    const r = Math.max(0, Math.min(255, Math.round(ref)));
    this.data[k] = flags; this.data[k + 2] = r;
    this.data[k + 1] = Math.max(-127, Math.min(127, Math.round((ground - r) * 10))) & 255;
  }
  flags(x: number, z: number) { const k = this.idx(x, z); return k < 0 ? 0 : this.data[k]; }
  known(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.data[k + 2] > 0; }
  /** Height of the city ground, or NaN over water and outside the raster. */
  ground(x: number, z: number) {
    const k = this.idx(x, z);
    if (k < 0 || !(this.data[k] & FIT.land)) return NaN;
    return this.data[k + 2] + ((this.data[k + 1] << 24) >> 24) / 10;
  }
  /** Whether any cell within r carries one of the flags. */
  any(x: number, z: number, r: number, mask: number) {
    const c = this.cell, n = Math.ceil(r / c);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if ((i || j) && Math.hypot(i, j) * c > r + c * 0.5) continue;
      if (this.flags(x + i * c, z + j * c) & mask) return true;
    }
    return false;
  }
}
