/** Synthetic dense city for load testing the streamer. Only used by the stress harness. */
import { Rng } from '../../../../core/rng';
import type { MeshData, TileBuilder } from '../../../../core/world-types';

export const STRESS_BLOCK = 128;
export const STRESS_GROUND = 4;
type C3 = [number, number, number];

class Buf {
  a: Float32Array; n = 0;
  constructor(c = 3000) { this.a = new Float32Array(c); }
  p3(x: number, y: number, z: number) {
    if (this.n + 3 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z;
  }
  push(x: number, y: number, z: number) { this.p3(x, y, z); }
  get length() { return this.n; }
}
class G {
  p = new Buf(); n = new Buf(); c = new Buf(); i = new Uint32Array(1500); ni = 0;
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.i.length) { const d = new Uint32Array(this.i.length * 2); d.set(this.i); this.i = d; }
    this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c;
  }
  v(p: C3, n: C3, c: C3) { this.p.p3(p[0], p[1], p[2]); this.n.p3(n[0], n[1], n[2]); this.c.p3(c[0], c[1], c[2]); }
  quad(a: C3, b: C3, c: C3, d: C3, nrm: C3, col: C3) {
    const o = this.p.length / 3;
    this.v(a, nrm, col); this.v(b, nrm, col); this.v(c, nrm, col); this.v(d, nrm, col);
    this.tri(o, o + 1, o + 2); this.tri(o, o + 2, o + 3);
  }
  /** Wall quad on side s (0:+z 1:+x 2:-z 3:-x) of a box, u along the wall. */
  wall(cx: number, cz: number, hx: number, hz: number, s: number, u0: number, u1: number, y0: number, y1: number, off: number, col: C3) {
    const N: C3[] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]], n = N[s];
    const rx = n[2], rz = -n[0], depth = (s & 1 ? hx : hz) + off;
    const at = (u: number, y: number): C3 => [cx + rx * u + n[0] * depth, y, cz + rz * u + n[2] * depth];
    this.quad(at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1), n, col);
  }
  box(cx: number, cz: number, hx: number, hz: number, y0: number, y1: number, col: C3, sides = 4) {
    for (let s = 0; s < sides; s++) { const h = s & 1 ? hz : hx; this.wall(cx, cz, hx, hz, s, -h, h, y0, y1, 0, col); }
    this.quad([cx - hx, y1, cz + hz], [cx + hx, y1, cz + hz], [cx + hx, y1, cz - hz], [cx - hx, y1, cz - hz], [0, 1, 0], col);
  }
  blob(x: number, y: number, z: number, rx: number, ry: number, col: C3, seg = 8) {
    const o = this.p.length / 3, rings = seg - 2;
    for (let j = 0; j <= rings; j++) for (let k = 0; k <= seg; k++) {
      const t = (j / rings) * Math.PI, a = (k / seg) * Math.PI * 2, nx = Math.sin(t) * Math.cos(a), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(a);
      this.p.push(x + nx * rx, y + ny * ry, z + nz * rx); this.n.push(nx, ny, nz);
      const sh = 0.7 + 0.4 * (ny * 0.5 + 0.5); this.c.push(col[0] * sh, col[1] * sh, col[2] * sh);
      if (j < rings && k < seg) { const q = o + j * (seg + 1) + k; this.tri(q, q + 1, q + seg + 1); this.tri(q + 1, q + seg + 2, q + seg + 1); }
    }
  }
  mesh(material: string, extra: Partial<MeshData> = {}): MeshData {
    return { material, materialOpts: { color: 0xffffff }, positions: this.p.a.slice(0, this.p.n), normals: this.n.a.slice(0, this.n.n), colors: this.c.a.slice(0, this.c.n), indices: this.p.n / 3 > 65535 ? this.i.slice(0, this.ni) : Uint16Array.from(this.i.subarray(0, this.ni)), ...extra };
  }
}

const PALETTE: C3[] = [[0.62, 0.58, 0.52], [0.7, 0.68, 0.64], [0.45, 0.42, 0.4], [0.55, 0.36, 0.28], [0.66, 0.6, 0.48], [0.5, 0.52, 0.55]];
const GLASS: C3[] = [[0.22, 0.3, 0.36], [0.18, 0.26, 0.28], [0.3, 0.32, 0.34], [0.2, 0.24, 0.32]];
const mul = (c: C3, k: number): C3 => [c[0] * k, c[1] * k, c[2] * k];

export function stressHeight(x: number, z: number) {
  const d = Math.sin(x / 700) * Math.cos(z / 900) + 0.6 * Math.sin((x + z) / 430);
  return 0.5 + 0.5 * Math.tanh(d);
}

const b: TileBuilder<{ density?: number; cull?: boolean }> = {
  build({ tile, lod, params }) {
    const S = tile.size, g0 = STRESS_GROUND, meshes: MeshData[] = [], occ: number[][] = [];
    const ground = new G();
    ground.box(S / 2, S / 2, S / 2, S / 2, 0, g0, [0.12, 0.12, 0.13], lod === 0 ? 4 : 0);
    const far = new G(), farGlass = new G(), props = new G(), trees = new G();
    for (let bx = 0; bx < S; bx += STRESS_BLOCK) for (let bz = 0; bz < S; bz += STRESS_BLOCK) {
      const wx = tile.bounds.minX + bx, wz = tile.bounds.minZ + bz, R = new Rng(`st:${wx}_${wz}`);
      const B = STRESS_BLOCK / 2, inner = B - 14;
      ground.quad([bx + 12, g0 + 0.15, bz + (B * 2 - 12)], [bx + (B * 2 - 12), g0 + 0.15, bz + (B * 2 - 12)], [bx + (B * 2 - 12), g0 + 0.15, bz + 12], [bx + 12, g0 + 0.15, bz + 12], [0, 1, 0], [0.38, 0.36, 0.33]);
      const tall = stressHeight(wx, wz);
      for (let l = 0; l < 4; l++) {
        const lot = inner / 2, cx = bx + B + (l & 1 ? lot : -lot), cz = bz + B + (l & 2 ? lot : -lot);
        const hx = R.range(14, 22), hz = R.range(14, 22), glass = R.chance(0.3 + tall * 0.5);
        const h = Math.round((R.range(18, 60) + tall * R.range(0, 170)) / 3.6) * 3.6;
        const col = R.pick(PALETTE), gcol = R.pick(GLASS), y0 = g0, y1 = g0 + h;
        const crown = Math.min(h * 0.3, R.range(6, 20)), inset = R.range(2, 6);
        if (lod === 2) {
          (glass ? farGlass : far).box(cx, cz, hx, hz, y0, y1 - crown, glass ? mul(gcol, 1.1) : mul(col, 0.75));
          (glass ? farGlass : far).box(cx, cz, hx - inset, hz - inset, y1 - crown, y1, glass ? mul(gcol, 1.2) : mul(col, 0.8));
          continue;
        }
        occ.push([cx, cz, hx - 0.5, hz - 0.5, -2000, y1 - crown, 0]);
        const w = new G(), gl = new G(), top = y1 - crown;
        if (lod === 0) {
          const density = params?.density ?? 1;
          const step = 3.6, bay = (glass ? 1.5 : 2) / density;
          w.box(cx, cz, hx - 0.6, hz - 0.6, y0, y0 + 7.2, mul(col, 0.5));
          w.box(cx, cz, hx + 0.4, hz + 0.4, y0 + 6.6, y0 + 7.6, col);
          for (let s = 0; s < 4; s++) {
            const half = s & 1 ? hz : hx, nb = Math.max(2, Math.round((half * 2) / bay)), bw = (half * 2) / nb;
            gl.wall(cx, cz, hx, hz, s, -half, half, y0 + 7.2, top, -0.35, mul(gcol, 0.8 + 0.05 * s));
            for (let y = y0 + 7.2; y < top - 1; y += step) {
              w.wall(cx, cz, hx, hz, s, -half, half, y, y + (glass ? 0.7 : 1.5), 0, col);
              for (let k = 0; k < nb; k++) {
                const u = -half + k * bw, tone = R.range(0.7, 1.35);
                w.wall(cx, cz, hx, hz, s, u, u + (glass ? 0.35 : 1.2), y, y + step, 0.03, col);
                gl.wall(cx, cz, hx, hz, s, u + 0.4, u + bw - 0.1, y + 0.9, y + step - 0.2, -0.3, mul(gcol, tone));
                gl.wall(cx, cz, hx, hz, s, u + bw * 0.3, u + bw * 0.9, y + 1.6, y + 2.6, -0.26, mul(gcol, tone * 0.6));
                w.wall(cx, cz, hx, hz, s, u, u + bw, y + step - 0.25, y + step, -0.1, col);
              }
            }
          }
          gl.box(cx, cz, hx - inset, hz - inset, top, y1, gcol);
          for (let y = top + 3.6; y < y1; y += 3.6) w.box(cx, cz, hx - inset + 0.3, hz - inset + 0.3, y, y + 0.5, col);
        } else {
          for (let s = 0; s < 4; s++) {
            const half = s & 1 ? hz : hx;
            gl.wall(cx, cz, hx, hz, s, -half, half, y0, top, -0.2, gcol);
            for (let y = y0; y < top - 4; y += 10.8) w.wall(cx, cz, hx, hz, s, -half, half, y, y + (glass ? 1.6 : 4.2), 0.05, col);
          }
          gl.box(cx, cz, hx - inset, hz - inset, top, y1, gcol);
        }
        w.box(cx, cz, hx - inset - 3, hz - inset - 3, y1, y1 + 4, mul(col, 0.6));
        if (lod === 0) { meshes.push(w.mesh('concrete')); meshes.push(gl.mesh('glass', { materialOpts: { color: 0xffffff, roughness: 0.25, metalness: 0.6 } })); }
        else { append(far, w); append(farGlass, gl); }
      }
      if (lod < 2) for (let t = 0; t < B * 2 - 28; t += lod === 0 ? 16 : 32) for (let s = 0; s < 4; s++) {
        const a = 16 + t, e = 13.5;
        const [x, z] = s === 0 ? [a, e] : s === 1 ? [a, B * 2 - e] : s === 2 ? [e, a] : [B * 2 - e, a];
        if (lod === 0) {
          const tg = new G();
          tg.box(bx + x, bz + z, 0.25, 0.25, g0, g0 + 4, [0.2, 0.15, 0.1]);
          tg.blob(bx + x, g0 + 6, bz + z, 3.6, 2.8, [0.1, 0.2, 0.06], 10);
          tg.blob(bx + x + 1.8, g0 + 5.4, bz + z + 0.8, 2.4, 2, [0.12, 0.22, 0.07], 8);
          meshes.push(tg.mesh('foliage', { maxDistance: params?.cull ? 420 : undefined }));
          const pg = new G();
          pg.box(bx + x + (s < 2 ? 6 : 0), bz + z + (s < 2 ? 0 : 6), 0.12, 0.12, g0, g0 + 1, [0.1, 0.1, 0.1]);
          meshes.push(pg.mesh('metal', { castShadow: false, maxDistance: params?.cull ? 160 : undefined }));
        } else trees.blob(bx + x, g0 + 6, bz + z, 3.6, 2.8, [0.1, 0.2, 0.06], 5);
      }
      if (lod === 0) for (let t = 0; t < B * 2; t += 8) { props.box(bx + t + 2, bz + 5, 2, 0.1, g0, g0 + 0.02, [0.8, 0.8, 0.75], 0); props.box(bx + 5, bz + t + 2, 0.1, 2, g0, g0 + 0.02, [0.8, 0.8, 0.75], 0); }
    }
    meshes.push(ground.mesh('asphalt', { castShadow: false, materialOpts: { color: 0xffffff, roughness: 0.8 } }));
    if (far.ni) meshes.push(far.mesh('concrete', { castShadow: false }));
    if (farGlass.ni) meshes.push(farGlass.mesh('glass', { castShadow: false, materialOpts: { color: 0xffffff, roughness: 0.25, metalness: 0.6 } }));
    if (trees.ni) meshes.push(trees.mesh('foliage', { castShadow: false }));
    if (props.ni) meshes.push(props.mesh('marking', { castShadow: false }));
    return { meshes, occluders: occ };
  },
};
function append(a: G, b: G) {
  const o = a.p.length / 3;
  for (let i = 0; i < b.p.n; i += 3) { a.p.p3(b.p.a[i], b.p.a[i + 1], b.p.a[i + 2]); a.n.p3(b.n.a[i], b.n.a[i + 1], b.n.a[i + 2]); a.c.p3(b.c.a[i], b.c.a[i + 1], b.c.a[i + 2]); }
  for (let i = 0; i < b.ni; i += 3) a.tri(b.i[i] + o, b.i[i + 1] + o, b.i[i + 2] + o);
}
export default b;
