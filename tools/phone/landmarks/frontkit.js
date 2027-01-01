// Modelling kit for street-level frontages drawn by src/phone/landmarks/front.ts.
import { assetIO } from '../../../src/core/assets-io';
import { Direct, fromSrgb8 } from './direct.js';
import { add, cross, dot, mul, norm, sub } from './kit.js';

export const F = { flat: 0, panel: 1, clad: 2, soffit: 3, louvre: 4, pic: 5, room: 6, hotel: 7, atrium: 8, leaf: 9, artLow: 10, artUp: 11, lattice: 12, tiles: 13, rail: 14, hazard: 15, uplit: 16, courses: 17, mesh: 18, bridge: 19, wash: 20, hedge: 21, lamp: 22 };
export const ROOM = { lobby: 0, upper: 1, upperOne: 2, hall: 3, doors: 4, open: 5, shop: 6, window: 7 };
export const code = (m, par = 0) => m + 32 * par;
export const roomCode = (plate, style, seed = 0) => code(F.room, plate + 16 * style + 128 * (seed & 15));

export const hex = (h) => [fromSrgb8((h >> 16) & 255), fromSrgb8((h >> 8) & 255), fromSrgb8(h & 255)];
export const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const mulc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const addc = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const unit = (c) => sc(c, 1 / lum(c));
export const grey = (k) => [k, k, k];
export const WARM = unit([1, 0.8, 0.58]);
export const rnd = (seed) => { let s = seed * 7919 + 13; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

/** 2048 atlas: 16 plates, 32 bedrooms, an atrium cell, leaves, and free space for pictures. */
export class Atlas {
  constructor() {
    this.c = new OffscreenCanvas(2048, 2048); this.g = this.c.getContext('2d', { willReadFrequently: true });
    this.g.fillStyle = '#444'; this.g.fillRect(0, 0, 2048, 2048); this.g.imageSmoothingQuality = 'high';
    this.rects = {};
  }
  static async load(path) {
    const buf = await assetIO.tryRead(path);
    if (!buf) throw new Error('missing ' + path);
    return createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none' });
  }
  put(name, img, src, dst) {
    this.g.clearRect(...dst); this.g.drawImage(img, ...src, ...dst);
    if (name) this.rects[name] = dst;
    return dst;
  }
  plate(i, img, src) { this.put(null, img, src, [(i % 4) * 512, Math.floor(i / 4) * 288, 512, 288]); }
  leaves(img) { this.put('leaves', img, [0, 0, img.width, img.height], [384, 1536, 512, 512]); }
  draw(name, dst, fn) {
    const g = this.g; g.save(); g.translate(dst[0], dst[1]); g.beginPath(); g.rect(0, 0, dst[2], dst[3]); g.clip(); fn(g, dst[2], dst[3]); g.restore();
    this.rects[name] = dst;
  }
  /** uv of a point in a named rect, u right and v up. */
  uv(name, u, v, inset = 3) {
    const r = typeof name === 'string' ? this.rects[name] : name;
    if (!r) throw new Error('no rect ' + name);
    return [(r[0] + inset + u * (r[2] - 2 * inset)) / 2048, (r[1] + inset + (1 - v) * (r[3] - 2 * inset)) / 2048];
  }
  /** Part of the leaf sheet: 'drape' hangs from the top, 'shrub' grows from the bottom. */
  leaf(kind, u0 = 0, u1 = 1) { return kind === 'drape' ? [384 + u0 * 512, 1536, (u1 - u0) * 512, 380] : [384 + u0 * 512, 1536 + 388, (u1 - u0) * 512, 124]; }
  pixels() {
    const d = new Uint8Array(this.g.getImageData(0, 0, 2048, 2048).data.buffer);
    // Fill clear texels with leaf green so mips keep their colour.
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 40) { d[i] = 60; d[i + 1] = 90; d[i + 2] = 35; }
    return d;
  }
}

/**
 * Material: { m: mode code, c: albedo, g: night radiance or (p, n) => radiance, a: [aux0, aux1], k: night multiplier }.
 * `light(p, n)` supplies irradiance when a material gives no `g`.
 */
export class Front {
  constructor(origin = [0, 0, 0], rot = 0) {
    this.D = new Direct();
    const c = Math.cos(rot), s = Math.sin(rot);
    this.dir = (p) => [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
    this.xf = (p) => { const q = this.dir(p); return [q[0] + origin[0], q[1] + origin[1], q[2] + origin[2]]; };
    this.light = (_p, n) => grey(n[1] > 0.5 ? 0.12 : n[1] < -0.5 ? 0.06 : 0.09);
    this.ao = () => 1;
  }
  vert(M, p, n, uv) {
    const c = M.c ?? [0.5, 0.5, 0.5], ao = M.ao ?? this.ao(p, n);
    let g = typeof M.g === 'function' ? M.g(p, n) : M.g ?? mulc(c, this.light(p, n));
    if (M.k !== undefined) g = sc(g, M.k);
    const a = M.a ?? [0, 0];
    return this.D.vert(this.xf(p), this.dir(n), uv, sc(c, ao), g, M.m ?? 0, a[0], a[1]);
  }
  /** Quad a b c d (a-b along u, a-d along v) with uvs. */
  quad(M, P, n, uv, nu = 1, nv = 1) {
    if (!uv) uv = autoUv(P, n);
    const at = (A, u, v) => A[0].map((_, i) => (A[0][i] * (1 - u) + A[1][i] * u) * (1 - v) + (A[3][i] * (1 - u) + A[2][i] * u) * v);
    const ids = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) ids.push(this.vert(M, at(P, i / nu, j / nv), n, at(uv, i / nu, j / nv)));
    const flip = dot(cross(sub(P[1], P[0]), sub(P[3], P[0])), n) < 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = ids[j * (nu + 1) + i], b = a + 1, c = a + nu + 2, d = a + nu + 1;
      if (flip) this.D.quad(a, d, c, b); else this.D.quad(a, b, c, d);
    }
  }
  tri(M, P, n, uv) { const ids = P.map((p, i) => this.vert(M, p, n, uv[i])); this.D.tri(...ids); }
  /** Thin member between two points. */
  bar(M, p, q, w) {
    const t = norm(sub(q, p)), h = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(t, h)), y = cross(x, t);
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(mul(x, (i * w) / 2), y, (j * w) / 2));
    for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; this.quad(M, [add(p, a), add(p, b), add(q, b), add(q, a)], norm(add(a, b)), [[0, 0], [w, 0], [w, 1], [0, 1]]); }
  }
  cyl(M, x, z, y0, y1, r, seg = 10, r1 = r, rows = 1) {
    const base = this.D.n;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, n = [Math.cos(a), 0, Math.sin(a)], rr = r + ((r1 - r) * j) / rows, y = y0 + ((y1 - y0) * j) / rows;
      this.vert(M, [x + n[0] * rr, y, z + n[2] * rr], n, [a * r, y]);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i; this.D.quad(a, a + seg + 1, a + seg + 2, a + 1); }
  }
  disc(M, x, z, y, r, seg = 12, up = 1) {
    const n = [0, up, 0], c = this.vert(M, [x, y, z], n, [x, z]);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vert(M, [x + Math.cos(a) * r, y, z + Math.sin(a) * r], n, [x + Math.cos(a) * r, z + Math.sin(a) * r]); }
    for (let i = 0; i < seg; i++) this.D.tri(c, c + 1 + i, c + 2 + i);
  }
  /** Frame on a facade: x to the viewer's right, z outward. `o` origin, `out` outward direction. */
  frame(o, out) {
    const N = norm([out[0], 0, out[2]]), X = [N[2], 0, -N[0]];
    return new Frame(this, o, X, N);
  }
}

function autoUv(P, n) {
  if (Math.abs(n[1]) > 0.7) return P.map((p) => [p[0], p[2]]);
  const t = norm([n[2], 0, -n[0]]);
  return P.map((p) => [dot(p, t), p[1]]);
}

export class Frame {
  constructor(K, o, X, N) { this.K = K; this.o = o; this.X = X; this.N = N; this.step = 0; }
  p(x, y, z) { return [this.o[0] + this.X[0] * x + this.N[0] * z, y, this.o[2] + this.X[2] * x + this.N[2] * z]; }
  d(x, y, z) { return [this.X[0] * x + this.N[0] * z, y, this.X[2] * x + this.N[2] * z]; }
  loc(p) { const a = p[0] - this.o[0], b = p[2] - this.o[2]; return [a * this.X[0] + b * this.X[2], p[1], a * this.N[0] + b * this.N[2]]; }
  q(M, pts, n, uv) {
    const s = M.step ?? this.step, L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const nu = s ? Math.min(24, Math.max(1, Math.round(L(pts[0], pts[1]) / s))) : 1, nv = s ? Math.min(12, Math.max(1, Math.round(L(pts[0], pts[3]) / s))) : 1;
    this.K.quad(M, pts.map((p) => this.p(...p)), this.d(...n), uv, nu, nv);
  }
  /** Face in the plane z. */
  fz(M, x0, x1, y0, y1, z, sg = 1, uv) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.q(M, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, sg], uv ?? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }
  fx(M, x, z0, z1, y0, y1, sg = 1, uv) {
    if (z1 - z0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.q(M, [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], [sg, 0, 0], uv ?? [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
  }
  fy(M, x0, x1, z0, z1, y, sg = 1, uv) {
    if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3) return;
    this.q(M, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, sg, 0], uv ?? [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  }
  /** skip letters: f front, k back, s sides, t top, b bottom. */
  box(M, x0, x1, y0, y1, z0, z1, skip = 'kb', under = M) {
    if (!skip.includes('f')) this.fz(M, x0, x1, y0, y1, z1, 1);
    if (!skip.includes('k')) this.fz(M, x0, x1, y0, y1, z0, -1);
    if (!skip.includes('s')) { this.fx(M, x0, z0, z1, y0, y1, -1); this.fx(M, x1, z0, z1, y0, y1, 1); }
    if (!skip.includes('t')) this.fy(M, x0, x1, z0, z1, y1, 1);
    if (!skip.includes('b')) this.fy(under, x0, x1, z0, z1, y0, -1);
  }
  post(M, x, w, y0, y1, z0, z1, skip = 'ktb') { this.box(M, x - w / 2, x + w / 2, y0, y1, z0, z1, skip); }
  reveal(M, x0, x1, y0, y1, z, zb, floor = true) {
    this.fx(M, x0, zb, z, y0, y1, 1); this.fx(M, x1, zb, z, y0, y1, -1); this.fy(M, x0, x1, zb, z, y1, -1);
    if (floor) this.fy(M, x0, x1, zb, z, y0, 1);
  }
  /** Wall with rectangular holes [x0, x1, y0, y1]. */
  holed(M, x0, x1, y0, y1, z, holes) {
    const hs = holes.filter((h) => h[1] > x0 && h[0] < x1 && h[3] > y0 && h[2] < y1);
    const xs = [...new Set([x0, x1, ...hs.flatMap((h) => [Math.max(x0, h[0]), Math.min(x1, h[1])])])].sort((a, b) => a - b);
    let open = [];
    const flush = (keep) => { for (const o of open) if (!keep.some((k) => k === o)) this.fz(M, o[0], o[1], o[2], o[3], z); open = keep; };
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], segs = []; let y = y0;
      for (const h of hs.filter((h) => h[0] <= a && h[1] >= b).sort((p, q) => p[2] - q[2])) { if (h[2] > y) segs.push([y, h[2]]); y = Math.max(y, h[3]); }
      if (y < y1) segs.push([y, y1]);
      flush(segs.map(([lo, hi]) => { const o = open.find((o) => o[2] === lo && o[3] === hi); if (o) { o[1] = b; return o; } return [a, b, lo, hi]; }));
    }
    flush([]);
  }
  /** Glazing over a virtual room. clip = [x0, x1, y0, y1]. */
  room(plate, style, x0, x1, y0, y1, z, o = {}) {
    const [a, b, c, d] = o.clip ?? [x0, x1, y0, y1], W = x1 - x0, H = y1 - y0;
    const M = { m: roomCode(plate, style, o.seed ?? 0), a: [W, H], c: o.day ?? grey(0.45), g: o.g ?? grey(1), ao: 1, step: 0 };
    this.fz(M, a, b, c, d, z, 1, [[a - x0, c - y0], [b - x0, c - y0], [b - x0, d - y0], [a - x0, d - y0]]);
  }
  pic(A, name, x0, x1, y0, y1, z, o = {}) {
    const M = { m: o.leaf ? F.leaf : F.pic, c: o.c ?? grey(0.8), g: o.g, k: o.k, ao: o.ao, step: 0 };
    const [u0, u1] = o.flip ? [1, 0] : [0, 1];
    this.fz(M, x0, x1, y0, y1, z, 1, [A.uv(name, u0, 0), A.uv(name, u1, 0), A.uv(name, u1, 1), A.uv(name, u0, 1)]);
  }
  /** Row of shrubs or hanging creepers. */
  greenery(A, kind, x0, x1, y, z, h, o = {}) {
    const R = rnd(Math.round(x0 * 13 + y * 7 + z * 3) + 1000), w = kind === 'drape' ? h * 1.35 : h * 4.1;
    const n = Math.max(1, Math.round((x1 - x0) / w)), s = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const a = x0 + i * s, hh = h * (kind === 'drape' ? 0.6 + 0.6 * R() : 0.9 + 0.2 * R());
      if (o.share && R() > o.share) continue;
      const [y0, y1] = kind === 'drape' ? [y - hh, y] : [y, y + hh];
      this.pic(A, A.leaf(kind), a - 0.1, a + s + 0.1, y0, y1, z + (i % 2) * 0.04, { leaf: true, flip: R() < 0.5, c: o.c ?? [0.75, 0.8, 0.7], g: o.g ?? [0.16, 0.14, 0.1], ao: 1 });
    }
  }
  cyl(M, x, z, y0, y1, r, seg, r1, rows) { const p = this.p(x, 0, z); this.K.cyl(M, p[0], p[2], y0, y1, r, seg, r1, rows); }
  bar(M, a, b, w) { this.K.bar(M, this.p(...a), this.p(...b), w); }
}

