/** Merges the parts of one character level into the packed vertex stream. Node-safe. */
import { HELPER, MAT, TINT, type TintName, type CharacterPart, type CharMesh, type HelperName, type TextureSet } from '../shared/format';
import { parseHex, rgbOf } from './match';
import { NBONES, PIVOTS } from './pose';
import { stitch } from './stitch';

/** 32-bit words per packed vertex. */
export const VW = 12;
export const MAX_VERTS = 1 << 17;

export const F_ORM = 1, F_CUT = 2, F_NORMAL = 4, F_STRAND = 8, F_GLOW = 16, F_PHOTO = 32;

export interface Placement {
  layer: number; u0: number; v0: number; su: number; sv: number;
  /** Per-texel lookups for channels the arrays don't keep. */
  metal?: (u: number, v: number) => number;
  mask?: (u: number, v: number) => number;
  ao?: (u: number, v: number) => number;
  slot?: [number, number, number, number];
}
export interface Piece { mesh: CharMesh; part: CharacterPart; tex: TextureSet; at: Placement; glow?: boolean }
export interface Built {
  verts: Uint32Array; count: number; index: Uint32Array; tris: number;
  /** Bit mask of helper bones in use. */
  helpers: number; pivots: Float32Array; sway: boolean;
}

const s8 = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
const u8 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);

function tangents(m: CharMesh) {
  const n = m.count, T = new Float32Array(n * 3), Bt = new Float32Array(n * 3), P = m.position, U = m.uv, I = m.index;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i]!, b = I[i + 1]!, c = I[i + 2]!;
    const x1 = P[b * 3]! - P[a * 3]!, y1 = P[b * 3 + 1]! - P[a * 3 + 1]!, z1 = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const x2 = P[c * 3]! - P[a * 3]!, y2 = P[c * 3 + 1]! - P[a * 3 + 1]!, z2 = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const s1 = U[b * 2]! - U[a * 2]!, t1 = U[b * 2 + 1]! - U[a * 2 + 1]!, s2 = U[c * 2]! - U[a * 2]!, t2 = U[c * 2 + 1]! - U[a * 2 + 1]!;
    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-12) continue;
    const r = 1 / det;
    const tx = (x1 * t2 - x2 * t1) * r, ty = (y1 * t2 - y2 * t1) * r, tz = (z1 * t2 - z2 * t1) * r;
    const bx = (x2 * s1 - x1 * s2) * r, by = (y2 * s1 - y1 * s2) * r, bz = (z2 * s1 - z1 * s2) * r;
    for (let k = 0; k < 3; k++) {
      const v = I[i + k]! * 3;
      T[v] += tx; T[v + 1] += ty; T[v + 2] += tz; Bt[v] += bx; Bt[v + 1] += by; Bt[v + 2] += bz;
    }
  }
  return { T, Bt };
}

/** Coarse occlusion of the body by itself, for assets without baked occlusion. */
function bodyOcc(x: number, y: number, z: number, nx: number, ny: number) {
  const ax = Math.abs(x), inward = Math.max(0, -nx * Math.sign(x));
  const g = (v: number, c: number, r: number) => Math.exp(-(((v - c) / r) ** 2));
  let o = 1 - 0.15 * Math.max(0, -ny);
  o -= 0.35 * g(y, 1.475, 0.04) * (1 - g(ax, 0.2, 0.08)) * (0.6 + 0.4 * Math.max(0, Math.min(1, 0.5 - z * 10))); // under the jaw
  o -= 0.3 * g(ax, 0.155, 0.04) * g(y, 1.2, 0.2) * (0.25 + 0.75 * (ax > 0.15 ? inward : Math.max(0, nx * Math.sign(x)))); // armpit and flank
  if (y < 0.95) o -= 0.25 * inward * g(y, 0.72, 0.22); // between the legs
  return Math.max(0.5, o);
}

/** How much fallback occlusion a piece needs: 1 when its map holds little or none. */
function missingOcc({ mesh: m, at }: Piece) {
  if (!at.ao) return 1;
  let sum = 0, n = 0;
  for (let i = 0, st = Math.max(1, m.count >> 9); i < m.count; i += st, n++) sum += at.ao(m.uv[i * 2]!, m.uv[i * 2 + 1]!);
  return Math.max(0, Math.min(1, ((n ? sum / n : 1) - 0.85) / 0.1));
}

/** Surface curvature 0..1 (1 is about a 1 cm radius), from the turn of normals along edges. */
function curvature(m: CharMesh) {
  const acc = new Float32Array(m.count), cnt = new Float32Array(m.count), P = m.position, N = m.normal, I = m.index;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = I[i + k]!, b = I[i + ((k + 1) % 3)]!;
    if (m.info[a * 4] !== MAT.skin) continue;
    const l = Math.hypot(P[a * 3]! - P[b * 3]!, P[a * 3 + 1]! - P[b * 3 + 1]!, P[a * 3 + 2]! - P[b * 3 + 2]!);
    if (l < 1e-5) continue;
    const c = Math.hypot(N[a * 4]! - N[b * 4]!, N[a * 4 + 1]! - N[b * 4 + 1]!, N[a * 4 + 2]! - N[b * 4 + 2]!) / 127 / l / 100;
    acc[a] += c; acc[b] += c; cnt[a]++; cnt[b]++;
  }
  for (let i = 0; i < m.count; i++) acc[i] = cnt[i] ? Math.min(1, acc[i]! / cnt[i]!) : 0.2;
  return acc;
}

/** Fit a sphere centre to eyeball vertices. */
function fitEye(m: CharMesh, bone: number): [number, number, number] | null {
  let n = 0, cx = 0, cy = 0, cz = 0, zmin = 1e9, zmax = -1e9, xmin = 1e9, xmax = -1e9;
  const pts: number[] = [];
  for (let i = 0; i < m.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (m.joints[i * 4 + k] === bone) w += m.weights[i * 4 + k]!;
    if (w < 128) continue;
    const x = m.position[i * 3]!, y = m.position[i * 3 + 1]!, z = m.position[i * 3 + 2]!;
    cx += x; cy += y; cz += z; n++; pts.push(i);
    zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
  }
  if (n < 6) return null;
  cx /= n; cy /= n; cz /= n;
  if (zmax - zmin > (xmax - xmin) * 0.8) return [cx, cy, (zmin + zmax) / 2];
  // Partial cap: least squares point nearest to all normal rays, with a fixed eyeball radius as prior.
  let ex = 0, ey = 0, ez = 0;
  for (const i of pts) {
    ex += m.position[i * 3]! - (m.normal[i * 4]! / 127) * 0.012; ey += m.position[i * 3 + 1]! - (m.normal[i * 4 + 1]! / 127) * 0.012; ez += m.position[i * 3 + 2]! - (m.normal[i * 4 + 2]! / 127) * 0.012;
  }
  return [ex / n, ey / n, ez / n];
}

export function buildLevel(pieces: Piece[]): Built {
  pieces = pieces.map((p) => (p.part.stitched || p.part.prop || p.tex.doubleSided || p.part.slot === 'hair' || p.part.slot === 'acc' ? p : { ...p, mesh: stitch(p.mesh) }));
  let cap = 0, icap = 0;
  for (const p of pieces) { const two = p.tex.doubleSided ? 2 : 1; cap += p.mesh.count * two; icap += p.mesh.index.length * two; }
  const first = new Map<number, [number, number, number]>();
  const verts = new Uint32Array(cap * VW), F = new Float32Array(verts.buffer), index = new Uint32Array(icap);
  const pivots = PIVOTS.slice();
  let count = 0, ni = 0, helpers = 0, sway = false;

  for (const piece of pieces) {
    const { mesh: m, part, tex, at, glow } = piece, occ = part.prop ? 0 : missingOcc(piece);
    const { T, Bt } = tangents(m), K = curvature(m);
    const cut = (tex.alphaTest ?? 0) > 0;
    const strand = tex.strand ?? (cut ? 'v' : 'down');
    const base = count;
    // Parts of one character share a multiplier per slot; correct for differing bases.
    const fix = new Map<number, number>();
    for (const [k, v] of Object.entries(part.tintBase ?? {})) {
      const h = parseHex(v), slot = TINT[k as TintName];
      if (h === null || !slot) continue;
      const c = rgbOf(h), f0 = first.get(slot);
      if (!f0) { first.set(slot, c); continue; }
      const q = (i: number) => u8(Math.sqrt(Math.min(4, f0[i]! / Math.max(c[i]!, 0.01)) / 4));
      fix.set(slot, q(0) | (q(1) << 8) | (q(2) << 16) | (255 << 24));
    }
    const write = (i: number) => {
      const o = count++ * VW;
      F[o] = m.position[i * 3]!; F[o + 1] = m.position[i * 3 + 1]!; F[o + 2] = m.position[i * 3 + 2]!;
      let nx = m.normal[i * 4]! / 127, ny = m.normal[i * 4 + 1]! / 127, nz = m.normal[i * 4 + 2]! / 127;
      let l = Math.hypot(nx, ny, nz); if (l < 1e-4) { nx = 0; ny = 1; nz = 0; l = 1; }
      nx /= l; ny /= l; nz /= l;
      let tx = T[i * 3]!, ty = T[i * 3 + 1]!, tz = T[i * 3 + 2]!;
      const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d;
      l = Math.hypot(tx, ty, tz);
      if (l < 1e-8) { if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 1; ty = 0; tz = 0; } l = Math.hypot(tx, ty, tz); }
      tx /= l; ty /= l; tz /= l;
      // OpenGL normal maps point +G up the image, which is decreasing v here.
      const cx = ny * tz - nz * ty, cy = nz * tx - nx * tz, cz = nx * ty - ny * tx;
      const up = cx * Bt[i * 3]! + cy * Bt[i * 3 + 1]! + cz * Bt[i * 3 + 2]! > 0 ? -1 : 1;
      const u = m.uv[i * 2]!, v = m.uv[i * 2 + 1]!;
      const mat = Math.min(7, m.info[i * 4]!), tint = Math.min(7, m.info[i * 4 + 1]!), sw = m.info[i * 4 + 2]!;
      if (sw) sway = true;
      verts[o + 3] = s8(nx) | (s8(ny) << 8) | (s8(nz) << 16) | (sw << 24);
      const qu = Math.round(Math.max(0, Math.min(1, at.u0 + u * at.su)) * 65535), qv = Math.round(Math.max(0, Math.min(1, at.v0 + v * at.sv)) * 65535);
      verts[o + 4] = qu | (qv << 16);
      let J = 0, W = 0, sum = 0;
      for (let k = 0; k < 4; k++) {
        let j = m.joints[i * 4 + k]!; const w = m.weights[i * 4 + k]!;
        if (j >= NBONES) j = 0;
        if (j >= 22 && w) helpers |= 1 << (j - 22);
        J |= j << (k * 8); W |= w << (k * 8); sum += w;
      }
      verts[o + 5] = J; verts[o + 6] = sum ? W : 255;
      const metal = at.metal ? at.metal(u, v) : mat === MAT.metal ? 1 : 0;
      verts[o + 7] = s8(tx) | (s8(ty) << 8) | (s8(tz) << 16) | (u8(metal) << 24);
      let flags = (tex.orm ? F_ORM : 0) | (cut ? F_CUT : 0) | (tex.normal ? F_NORMAL : 0) | (glow ? F_GLOW : 0) | (tex.photo ? F_PHOTO : 0);
      if (mat === MAT.hair && strand !== 'down') flags |= F_STRAND;
      verts[o + 8] = mat | (tint << 3) | ((up > 0 ? 1 : 0) << 6) | ((strand === 'u' ? 1 : 0) << 7) | (flags << 8) | (at.layer << 16);
      verts[o + 9] = u8(tex.alphaTest ?? 0) | (u8(at.mask ? at.mask(u, v) : 1) << 8) | (u8(K[i]!) << 16) | (m.info[i * 4 + 3]! << 24);
      verts[o + 11] = occ > 0 && mat !== MAT.eye ? u8(1 - occ * (1 - bodyOcc(F[o]!, F[o + 1]!, F[o + 2]!, nx, ny))) : 255;
      verts[o + 10] = fix.get(tint) ?? 0;
    };
    for (let i = 0; i < m.count; i++) write(i);
    for (let i = 0; i < m.index.length; i++) index[ni++] = base + m.index[i]!;
    if (tex.doubleSided) {
      // The batch culls back faces, so two-sided pieces carry a reversed copy.
      const I = m.index, back = count;
      let flip = false;
      for (let i = 0; i < m.count; i++) if (m.info[i * 4] !== MAT.hair) { flip = true; break; }
      if (flip) for (let i = 0; i < m.count; i++) {
        const s = (base + i) * VW, o = count++ * VW;
        verts.copyWithin(o, s, s + VW);
        if (m.info[i * 4] === MAT.hair) continue;
        const n = verts[o + 3]!, neg = (k: number) => (-((n << (24 - k)) >> 24)) & 255;
        verts[o + 3] = neg(0) | (neg(8) << 8) | (neg(16) << 16) | (n & 0xff000000);
        verts[o + 8] = verts[o + 8]! ^ 64;
      }
      const off = flip ? back : base;
      for (let i = 0; i + 2 < I.length; i += 3) { index[ni++] = off + I[i]!; index[ni++] = off + I[i + 2]!; index[ni++] = off + I[i + 1]!; }
    }
    for (let s = 0; s < 2; s++) {
      const e = fitEye(m, HELPER.eyeL + s);
      if (e) { pivots.set(e, (9 + s) * 3); pivots.set(e, (11 + s) * 3); }
    }
  }
  for (const { part } of pieces) for (const [k, v] of Object.entries(part.pivots ?? {})) {
    const b = HELPER[k as HelperName];
    if (b !== undefined && v) pivots.set(v, (b - 22) * 3);
  }
  if (count > MAX_VERTS) throw new Error('character level has too many vertices');
  return { verts, count, index: index.subarray(0, ni), tris: ni / 3, helpers, pivots, sway };
}
