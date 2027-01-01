// Geometry carried over from the desktop build with its own textures and per-vertex light.

/** Shading modes understood by src/phone/landmarks/direct.ts. */
export const MODE = { flat: 0, card: 1, wall: 2, show: 3, hall: 4, turn: 5, lamp: 6, cone: 7 };
/** Floats per vertex: pos3 nrm3 uv2 day3 night3 mode aux2. */
export const DV = 17;

export class Direct {
  constructor(origin = [0, 0, 0]) { this.o = origin; this.v = []; this.i = []; this.n = 0; }
  vert(p, n, uv, day, night, mode = 0, a = 0, b = 0) {
    this.v.push(p[0] + this.o[0], p[1] + this.o[1], p[2] + this.o[2], n[0], n[1], n[2], uv[0], uv[1], day[0], day[1], day[2], night[0], night[1], night[2], mode, a, b);
    return this.n++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  pack() {
    const v = Float32Array.from(this.v), i = Uint32Array.from(this.i);
    const out = new Uint8Array(8 + v.byteLength + i.byteLength);
    new Uint32Array(out.buffer, 0, 2).set([this.n, i.length]);
    out.set(new Uint8Array(v.buffer), 8); out.set(new Uint8Array(i.buffer), 8 + v.byteLength);
    return out;
  }
}

/** Tube along points with per-point colours. */
export function tube(D, pts, rad, sides, day, night, mode, hint, aux = [0, 0]) {
  let prev = null;
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map((x) => x / tl);
    const h = hint ? hint(p) : Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]]; const xl = Math.hypot(...x) || 1; x = x.map((q) => q / xl);
    const y = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]];
    const row = [];
    for (let s = 0; s < sides; s++) {
      const an = (s / sides) * Math.PI * 2 + 0.4, c = Math.cos(an), d = Math.sin(an);
      const n = [x[0] * c + y[0] * d, x[1] * c + y[1] * d, x[2] * c + y[2] * d];
      const sh = 0.8 + 0.25 * (0.5 - 0.5 * n[1]);
      row.push(D.vert([p[0] + n[0] * rad[k], p[1] + n[1] * rad[k], p[2] + n[2] * rad[k]], n, [0, 0], day[k], night[k].map((q) => q * sh), mode, aux[0], aux[1]));
    }
    if (prev) for (let s = 0; s < sides; s++) D.quad(prev[s], row[s], row[(s + 1) % sides], prev[(s + 1) % sides]);
    prev = row;
  }
}

export const toSrgb8 = (x) => { x = Math.min(1, Math.max(0, x)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); };
export const fromSrgb8 = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };

/** RGBA pixels of an image-backed texture. */
export function pixels(tex, w, h) {
  const img = tex.image, c = new OffscreenCanvas(w ?? img.width, h ?? img.height), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, c.width, c.height);
  return { d: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
