import * as THREE from 'three';
import type { Lod } from '../../core/types';
import { Geo, type P3 } from './geo';
import { EMIT, PATTERN, SLOT, resolveRole, type MaterialRef, type SurfaceDef } from './roles';

export interface PartOpts {
  /** Recolour the role. */
  color?: string | number;
  /** Bone the part follows. Default 'chassis'. Built-ins: wheelFL.. (spinning), hubFL.. (steering, non-spinning), steer. */
  bone?: string;
  /** Second bone; Geo.weights() gives its share per vertex. */
  bone2?: string;
  /** Skip this part beyond this LOD. */
  maxLod?: Lod;
  /** Shader two-tone: where Geo.field() < 0 the surface takes this role's colour. */
  split?: MaterialRef;
  /** Draw a dark panel gap along the split line too. */
  gap?: boolean;
  /** Make `stripe` a colour-shift paint. */
  shift?: boolean;
  /** Chrome bead of this half-width (m) along the split line. */
  bead?: number;
  /** Pinstripe of half-width `stripe` metres around field() == 0. Colour from `stripeColor`. */
  stripe?: number; stripeColor?: MaterialRef;
  /** Panel gap of half-width `seam` metres at field() == 0. */
  seam?: number;
  /** Exclude from casting AO (thin decals, deployable parts). */
  noOcclude?: boolean;
  /** Skip AO baking for this part. */
  noAo?: boolean;
  /** Part is allowed inside FIT.clearance (seat, steering). */
  fitExempt?: boolean;
  /** Width over height of a stretched lamp lens, so its optics stay round. */
  aspect?: number;
  /** Label for breakdown reports. */
  tag?: string;
}

export interface Rec {
  geo: Geo; bone: number; bone2: number; col: [number, number, number]; alt: [number, number, number];
  srf: [number, number, number, number]; id: [number, number, number, number]; width: number; glass: boolean; o: PartOpts; detail?: number; edge?: Float32Array;
}

const _c = new THREE.Color();
/** Linear colour capped below the albedo ceiling. */
export function albedo(c: string | number | undefined, cap = 0.82): [number, number, number] {
  _c.set(c ?? '#808080');
  const m = Math.max(_c.r, _c.g, _c.b), k = m > cap ? cap / m : 1;
  return [_c.r * k, _c.g * k, _c.b * k];
}
/** Livery colour as paint albedo: pale colours are compressed so they hold detail in sunlight. */
export function paintAlbedo(c: string | number): [number, number, number] {
  const [r, g, b] = albedo(c, 1), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Soft knee above 0.14 luminance, approaching 0.54.
  const knee = 0.14, span = 0.4, t = l <= knee ? l : knee + span * (1 - Math.exp(-(l - knee) / span));
  const k = (l > 1e-4 ? t / l : 1) * 0.9, m = Math.max(r, g, b) * k, c2 = k * (m > 0.7 ? 0.7 / m : 1);
  // Restore a little chroma to creams and restrain vivid liveries, like real automotive pigment.
  const chroma = 1 - Math.min(r, g, b) / Math.max(1e-4, r, g, b);
  const boost = chroma < 0.4 ? (l > knee ? 1.5 : 1) : 1 - 0.18 * Math.min(1, (chroma - 0.4) / 0.5);
  const lt = l * c2, sat = (x: number) => Math.max(0, lt + (x * c2 - lt) * boost);
  return [sat(r), sat(g), sat(b)];
}
const tintOf = (s: SurfaceDef) => albedo(s.color ?? '#ffffff', (s.slot ?? 'fixed') === 'fixed' && !s.emit ? 0.82 : 1);

export class Builder {
  readonly recs: Rec[] = [];
  bones: string[] = [];
  private cur = 'chassis';
  private defaults: PartOpts = {};
  constructor(readonly lod: Lod, bones: string[] = ['chassis']) { this.bones = bones; }

  /** Pick a value per LOD. */
  pick<T>(a: T, b: T, c: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : c; }
  get hi() { return this.lod === 0; }
  get lo() { return this.lod === 2; }

  boneIndex(name: string): number {
    let i = this.bones.indexOf(name);
    if (i < 0) { i = this.bones.push(name) - 1; }
    return i;
  }
  /** Run `fn` with default options applied to every add inside. */
  with(o: PartOpts, fn: () => void) { const prev = this.defaults; this.defaults = { ...prev, ...o }; try { fn(); } finally { this.defaults = prev; } return this; }
  on(bone: string, fn: () => void) { const prev = this.cur; this.cur = bone; try { fn(); } finally { this.cur = prev; } return this; }

  add(mat: MaterialRef, geo: Geo, opts: PartOpts = {}): this {
    const o = { ...this.defaults, ...opts };
    if ((o.maxLod ?? 2) < this.lod || !geo.triangles) return this;
    const s: SurfaceDef = { ...resolveRole(mat) };
    if (o.color !== undefined) { s.color = o.color; s.slot = 'fixed'; }
    let pat: number = PATTERN[s.pattern ?? 'plain'];
    let glass = pat === PATTERN.glass || pat === PATTERN.blur;
    if (glass && this.lod === 2) {
      if (pat === PATTERN.blur) return this;
      glass = false; Object.assign(s, resolveRole('tint')); pat = 0;
    }
    let slot2 = 0, alt: [number, number, number] = [0, 0, 0], mode = 0, width = 0;
    const other = o.split ?? (o.stripe ? o.stripeColor ?? 'secondary' : undefined);
    if (other) { const a = resolveRole(other); slot2 = SLOT[a.slot ?? 'fixed']; alt = tintOf(a); }
    if (o.split) { mode = o.bead ? 5 : o.gap ? 4 : 1; width = o.bead ?? 0; } else if (o.stripe) { mode = o.shift ? 6 : 2; width = o.stripe; } else if (o.seam) { mode = 3; width = o.seam; }
    if (!geo.split) mode = 0;
    if (o.aspect) width = o.aspect;
    const bone = this.boneIndex(o.bone ?? this.cur);
    const decal = pat === PATTERN.roundel || pat === PATTERN.badge;
    this.recs.push({
      geo, bone, bone2: o.bone2 ? this.boneIndex(o.bone2) : bone, col: tintOf(s), alt,
      srf: [s.roughness ?? 0.5, s.metalness ?? 0, s.clearcoat ?? 0, glass ? s.opacity ?? 0.3 : Math.min(1, (s.glow ?? (s.emit ? 1 : 0)) / 4)],
      id: [SLOT[s.slot ?? 'fixed'] + slot2 * 4, pat, EMIT[s.emit ?? 'none'], mode], width, glass,
      o: { ...o, noOcclude: o.noOcclude ?? (decal || glass) },
    });
    return this;
  }
  /** Add the part and its mirror across x = 0. */
  pair(mat: MaterialRef, geo: Geo, o: PartOpts = {}): this { return this.add(mat, geo, o).add(mat, geo.mirrored(), o); }

  get triangles() { return this.recs.reduce((s, r) => s + r.geo.triangles, 0); }
}

// ---------- ambient occlusion ----------
export interface AoOpts {
  /** Voxel size in metres. */
  cell?: number;
  /** Reach in metres. */
  reach?: number;
  /** 0..1 darkening strength. */
  strength?: number;
  /** Treat y = 0 as occluding ground. */
  ground?: boolean;
  rays?: number;
}

/**
 * Bake ambient occlusion over a set of meshes by voxelising them and cone-tracing a coarse
 * density field. Returns one Float32Array per mesh (1 = open).
 */
export function bakeAO(list: { geo: Geo; occlude?: boolean }[], o: AoOpts = {}): Float32Array[] {
  const cell = o.cell ?? 0.025, reach = o.reach ?? 0.4, strength = o.strength ?? 0.9;
  const min: P3 = [1e9, 1e9, 1e9], max: P3 = [-1e9, -1e9, -1e9];
  for (const { geo, occlude } of list) {
    if (occlude === false) continue;
    const p = geo.pos;
    for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < min[k]) min[k] = p[i]; if (p[i] > max[k]) max[k] = p[i]; }
  }
  if (min[0] > max[0]) return list.map((l) => new Float32Array(l.geo.count).fill(1));
  for (let k = 0; k < 3; k++) min[k] -= cell * 2;
  const nx = Math.ceil((max[0] - min[0]) / cell) + 3, ny = Math.ceil((max[1] - min[1]) / cell) + 3, nz = Math.ceil((max[2] - min[2]) / cell) + 3;
  if (nx * ny * nz > 8e6) return bakeAO(list, { ...o, cell: cell * 2 });
  const G = new Float32Array(nx * ny * nz), inv = 1 / cell, sxy = nx * ny;
  for (const { geo, occlude } of list) {
    if (occlude === false) continue;
    const p = geo.pos, I = geo.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = (p[a] - min[0]) * inv, ay = (p[a + 1] - min[1]) * inv, az = (p[a + 2] - min[2]) * inv;
      const ux = (p[b] - p[a]) * inv, uy = (p[b + 1] - p[a + 1]) * inv, uz = (p[b + 2] - p[a + 2]) * inv;
      const vx = (p[c] - p[a]) * inv, vy = (p[c + 1] - p[a + 1]) * inv, vz = (p[c + 2] - p[a + 2]) * inv;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      const n = Math.min(200, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) * 1.5)));
      // Points on a triangular lattice.
      const cnt = ((n + 1) * (n + 2)) / 2, w = area / cnt;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const s = i / n, q = j / n;
        G[((ax + ux * s + vx * q) | 0) + ((ay + uy * s + vy * q) | 0) * nx + ((az + uz * s + vz * q) | 0) * sxy] += w;
      }
    }
  }
  // Spread density so coarse samples don't slip through thin walls.
  const D = new Float32Array(G.length);
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) {
    let i = 1 + y * nx + z * sxy;
    for (let x = 1; x < nx - 1; x++, i++) {
      const v = G[i] * 0.4 + 0.1 * (G[i - 1] + G[i + 1] + G[i - nx] + G[i + nx] + G[i - sxy] + G[i + sxy]);
      D[i] = v > 0.5 ? 1 : v * 2;
    }
  }
  // Fixed tangent-space cone directions.
  const R = o.rays ?? 10, dirs: number[] = [];
  for (let i = 0; i < R; i++) {
    const r = Math.sqrt((i + 0.5) / R) * 0.92, a = i * 2.39996;
    dirs.push(Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r));
  }
  const steps: number[] = [], wts: number[] = [];
  for (let d = cell * 1.6; d < reach; d = d * 1.45 + cell * 0.3) { steps.push(d); wts.push(1 - (d / reach) * 0.6); }
  const ground = o.ground ?? true;
  return list.map(({ geo }) => {
    const out = new Float32Array(geo.count), p = geo.pos, N = geo.nrm;
    for (let v = 0; v < geo.count; v++) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2], X = N[v * 3], Y = N[v * 3 + 1], Z = N[v * 3 + 2];
      // Orthonormal basis.
      let tx = -Y, ty = X, tz = 0;
      if (Math.abs(Z) > 0.9) { tx = 0; ty = -Z; tz = Y; }
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = Y * tz - Z * ty, by = Z * tx - X * tz, bz = X * ty - Y * tx;
      const ox = x + X * cell * 0.8, oy = y + Y * cell * 0.8, oz = z + Z * cell * 0.8;
      let occ = 0;
      for (let r = 0; r < R; r++) {
        const a = dirs[r * 3], b = dirs[r * 3 + 1], c = dirs[r * 3 + 2];
        const dx = tx * a + bx * b + X * c, dy = ty * a + by * b + Y * c, dz = tz * a + bz * b + Z * c;
        let vis = 1;
        for (let s = 0; s < steps.length; s++) {
          const d = steps[s], py = oy + dy * d;
          if (ground && py < 0) { vis *= 1 - 0.8 * wts[s]; break; }
          const gx = (ox + dx * d - min[0]) * inv, gy = (py - min[1]) * inv, gz = (oz + dz * d - min[2]) * inv;
          if (gx < 0 || gy < 0 || gz < 0 || gx >= nx || gy >= ny || gz >= nz) break;
          vis *= 1 - D[(gx | 0) + (gy | 0) * nx + (gz | 0) * sxy] * wts[s];
          if (vis < 0.05) break;
        }
        occ += 1 - vis;
      }
      // Open sky above counts a little more than the horizon.
      const sky = ground ? 0.86 + 0.14 * Math.max(-1, Math.min(1, Y + 0.3)) : 1;
      out[v] = Math.max(0.08, (1 - (occ / R) * strength) * sky);
    }
    return out;
  });
}

/** Convenience: bake AO into each Geo's `ao`. */
export function applyAO(geos: Geo[], o: AoOpts = {}) {
  const res = bakeAO(geos.map((geo) => ({ geo })), o);
  geos.forEach((g, i) => { g.ao = Array.from(res[i], (x, k) => x * (g.ao?.[k] ?? 1)); });
}

// ---------- packing ----------
export interface Packed {
  position: Float32Array; normal: Float32Array; uv: Float32Array; split: Float32Array;
  col: Uint8Array; srf: Uint8Array; id: Uint8Array; alt: Uint8Array; skinIndex: Uint8Array; skinWeight: Uint8Array;
  index: Uint32Array;
}
const q8 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

export function pack(recs: Rec[], ao: (Float32Array | null)[], boneOffset: number): Packed | null {
  if (!recs.length) return null;
  let nv = 0, ni = 0;
  for (const r of recs) { nv += r.geo.count; ni += r.geo.idx.length; }
  // Drop unreferenced vertices.
  const P: Packed = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), split: new Float32Array(nv * 3), col: new Uint8Array(nv * 4), srf: new Uint8Array(nv * 4), id: new Uint8Array(nv * 4), alt: new Uint8Array(nv * 4), skinIndex: new Uint8Array(nv * 4), skinWeight: new Uint8Array(nv * 4), index: new Uint32Array(ni) };
  let o = 0, io = 0;
  recs.forEach((r, ri) => {
    const g = r.geo, map = new Int32Array(g.count).fill(-1), A = ao[ri];
    const c = r.col.map((x) => q8(Math.sqrt(x))), a = r.alt.map((x) => q8(Math.sqrt(x))), s = r.srf.map(q8);
    for (const i of g.idx) {
      if (map[i] < 0) {
        map[i] = o;
        for (let k = 0; k < 3; k++) { P.position[o * 3 + k] = g.pos[i * 3 + k]; P.normal[o * 3 + k] = g.nrm[i * 3 + k]; }
        const l = Math.hypot(P.normal[o * 3], P.normal[o * 3 + 1], P.normal[o * 3 + 2]);
        if (!(l > 0.5)) { P.normal[o * 3] = 0; P.normal[o * 3 + 1] = 1; P.normal[o * 3 + 2] = 0; }
        P.uv[o * 2] = g.uv[i * 2]; P.uv[o * 2 + 1] = g.uv[i * 2 + 1];
        P.split[o * 3] = r.id[3] ? Math.max(-1, Math.min(1, g.split![i])) : 0; P.split[o * 3 + 1] = r.width; P.split[o * 3 + 2] = g.cut ? Math.max(-1, Math.min(1, g.cut[i])) : 1;
        P.col.set(c, o * 4); P.col[o * 4 + 3] = q8((A ? A[i] : 1) * (g.ao?.[i] ?? 1));
        P.srf.set(s, o * 4); P.id.set(r.id, o * 4); P.id[o * 4 + 3] += r.detail ?? 0; P.alt.set(a, o * 4); P.alt[o * 4 + 3] = r.edge ? q8(r.edge[i]) : 255;
        const w = Math.round((g.w2?.[i] ?? 0) * 255);
        P.skinIndex[o * 4] = r.bone + boneOffset; P.skinIndex[o * 4 + 1] = r.bone2 + boneOffset;
        P.skinWeight[o * 4] = 255 - w; P.skinWeight[o * 4 + 1] = w;
        o++;
      }
      P.index[io++] = map[i];
    }
  });
  const cut = <T extends Float32Array | Uint8Array>(a: T, k: number) => a.slice(0, o * k) as T;
  return { position: cut(P.position, 3), normal: cut(P.normal, 3), uv: cut(P.uv, 2), split: cut(P.split, 3), col: cut(P.col, 4), srf: cut(P.srf, 4), id: cut(P.id, 4), alt: cut(P.alt, 4), skinIndex: cut(P.skinIndex, 4), skinWeight: cut(P.skinWeight, 4), index: P.index };
}

export function toGeometry(p: Packed): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), A = THREE.BufferAttribute;
  g.setAttribute('position', new A(p.position, 3));
  g.setAttribute('normal', new A(p.normal, 3));
  g.setAttribute('kUv', new A(p.uv, 2));
  g.setAttribute('kSpt', new A(p.split, 3));
  g.setAttribute('kCol', new A(p.col, 4, true));
  g.setAttribute('kSrf', new A(p.srf, 4, true));
  g.setAttribute('kId', new A(p.id, 4, false));
  g.setAttribute('kAlt', new A(p.alt, 4, true));
  g.setAttribute('skinIndex', new A(p.skinIndex, 4));
  g.setAttribute('skinWeight', new A(p.skinWeight, 4, true));
  g.setIndex(new A(p.position.length / 3 > 65535 ? p.index : Uint16Array.from(p.index), 1));
  g.userData.shared = true;
  return g;
}
