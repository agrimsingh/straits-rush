/** The patch just ahead of an eye-level camera where nobody should first appear. Node-safe. */

export class Lens {
  x = 0; y = -1e9; z = 0; fx = 0; fz = -1;
  set(x: number, y: number, z: number, fx: number, fz: number) {
    const l = Math.hypot(fx, fz) || 1;
    this.x = x; this.y = y; this.z = z; this.fx = fx / l; this.fz = fz / l;
  }
  /** How far ahead of the lens (x, z) lies. */
  ahead(x: number, z: number) { return (x - this.x) * this.fx + (z - this.z) * this.fz; }
  /** Whether someone standing on `y` at (x, z) would crowd the lens. `k` scales the patch. */
  crowds(x: number, y: number, z: number, k = 1) {
    const h = this.y - y;
    if (h < 0.3 || h > 4) return false;
    const dx = x - this.x, dz = z - this.z, al = dx * this.fx + dz * this.fz;
    if (al < 0 || al > 4.5 * k) return false;
    return Math.abs(dx * this.fz - dz * this.fx) < 0.5 + al * 0.5;
  }

  /**
   * Where to put someone walking along heading `h` who would otherwise first appear in the patch: the nearest spot
   * further into the view, on their own line or a step beside it. Writes the offset to `out`; false when there is none.
   */
  aside(x: number, y: number, z: number, h: number, ok: (x: number, z: number) => boolean, out: { x: number; z: number }) {
    let wx = -Math.sin(h), wz = -Math.cos(h);
    const toward = wx * this.fx + wz * this.fz;
    // Crossing the view, they step back from the lens.
    if (Math.abs(toward) < 0.5) { wx = this.fx; wz = this.fz; } else if (toward < 0) { wx = -wx; wz = -wz; }
    const fx = -Math.sin(h) * 2, fz = -Math.cos(h) * 2;
    for (let d = 0.75; d <= 7; d += 0.75) {
      for (let q = 0; q < 3; q++) {
        const s = q === 0 ? 0 : q === 1 ? 0.8 : -0.8, ox = wx * d - wz * s, oz = wz * d + wx * s, px = x + ox, pz = z + oz;
        // Nor where they would walk straight back into it.
        if (this.ahead(px, pz) < 2.5 || this.crowds(px, y, pz, 1.15) || this.crowds(px + fx, y, pz + fz, 1)) continue;
        if (!ok(px, pz) || !ok(x + ox / 2, z + oz / 2)) continue;
        out.x = ox; out.z = oz;
        return true;
      }
    }
    return false;
  }
}
