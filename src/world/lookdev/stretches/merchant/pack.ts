import * as THREE from 'three';

/** BC1 for sparse masks on black: empty blocks cost one test each. */
export function encodeMask(px: Uint8Array, w: number, h: number): Uint8Array {
  const bw = w >> 2, bh = h >> 2, out = new Uint8Array(bw * bh * 8), v = new Uint32Array(px.buffer, px.byteOffset, w * h);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const s0 = by * 4 * w + bx * 4;
    let any = 0;
    for (let j = 0; j < 4; j++) { const s = s0 + j * w; any |= v[s]! | v[s + 1]! | v[s + 2]! | v[s + 3]!; }
    if (!(any & 0xffffff)) continue;
    let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const s = (s0 + j * w + i) * 4, r = px[s]!, g = px[s + 1]!, b = px[s + 2]!;
      if (r < r0) r0 = r; if (r > r1) r1 = r;
      if (g < g0) g0 = g; if (g > g1) g1 = g;
      if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    const c0 = ((r1 >> 3) << 11) | ((g1 >> 2) << 5) | (b1 >> 3), c1 = ((r0 >> 3) << 11) | ((g0 >> 2) << 5) | (b0 >> 3);
    const o = (by * bw + bx) * 8;
    out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
    if (c0 === c1) continue;
    const ar = (r0 >> 3) * 8.226, ag = (g0 >> 2) * 4.048, ab = (b0 >> 3) * 8.226;
    const dr = (r1 >> 3) * 8.226 - ar, dg = (g1 >> 2) * 4.048 - ag, db = (b1 >> 3) * 8.226 - ab;
    const k = 3 / (dr * dr + dg * dg + db * db);
    for (let j = 0; j < 4; j++) {
      let bits = 0;
      for (let i = 0; i < 4; i++) {
        const s = (s0 + j * w + i) * 4, t = Math.round(((px[s]! - ar) * dr + (px[s + 1]! - ag) * dg + (px[s + 2]! - ab) * db) * k);
        bits |= (t <= 0 ? 1 : t === 1 ? 3 : t === 2 ? 2 : 0) << (i * 2);
      }
      out[o + 4 + j] = bits;
    }
  }
  return out;
}

function halve(s: Uint8Array, w: number, h: number): Uint8Array {
  const nw = w >> 1, nh = h >> 1, d = new Uint8Array(nw * nh * 4), row = w * 4;
  for (let y = 0, o = 0; y < nh; y++) for (let x = 0, a = y * 2 * row; x < nw; x++, a += 8, o += 4) {
    const c = a + row;
    d[o] = (s[a]! + s[a + 4]! + s[c]! + s[c + 4]! + 2) >> 2;
    d[o + 1] = (s[a + 1]! + s[a + 5]! + s[c + 1]! + s[c + 5]! + 2) >> 2;
    d[o + 2] = (s[a + 2]! + s[a + 6]! + s[c + 2]! + s[c + 6]! + 2) >> 2;
  }
  return d;
}

/** Uploads a mask as BC1 where supported. Sizes must be multiples of 64. */
export function maskPacker(r: THREE.WebGLRenderer) {
  if (!r.extensions.has('WEBGL_compressed_texture_s3tc')) return null;
  return (px: Uint8Array, w: number, h: number) => {
    const mips: { data: Uint8Array; width: number; height: number }[] = [];
    let bytes = 0;
    for (let l = 0; l < 5; l++) {
      if (l) { px = halve(px, w, h); w >>= 1; h >>= 1; }
      const data = encodeMask(px, w, h); bytes += data.byteLength;
      mips.push({ data, width: w, height: h });
    }
    const tex = new THREE.CompressedTexture(mips as unknown as ImageData[], mips[0]!.width, mips[0]!.height, THREE.RGB_S3TC_DXT1_Format as THREE.CompressedPixelFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    return { tex, bytes };
  };
}
