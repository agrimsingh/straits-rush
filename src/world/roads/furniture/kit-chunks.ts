import type { Quality } from '../kit/layer';
import { mergeMeshes, MeshBuilder, type MeshData } from '../kit/mesh';

// Per-chunk detail switching for the prop kit. The middle and distant levels of a tile share one
// vertex buffer. The near level travels as placements of shared models and is assembled only for
// the chunks around the camera.

/** Side of one switching chunk in metres. */
export const CHUNK = 16;
/** Where the near, middle and distant levels end at medium, after the perf allowance for repeated props. */
export const KIT_REACH = [24, 70, 260];
const SCALE: Record<Quality, number> = { low: 0.7, medium: 1, high: 1.25, ultra: 1.6 };
/** Floats per chunk: minX, minZ, maxX, maxZ, (start, count) for levels 1 and 2, (first, count) of near placements, (start, count) of casters. */
export const STRIDE = 12;
/** Floats per placement: model, x, y, z, heading, tint, stretch along X, shear. */
export const PLACE = 8;

export interface KitTile {
  mesh: MeshData;
  chunks: Float32Array;
  models: MeshData[];
  /** Stable names of `models`, so tiles can share one copy. */
  keys: string[];
  places: Float64Array;
  /** Indices of the shadow casters, after every chunk range. Only chunks within the middle reach cast. */
  shadow: [number, number];
  reach: [number, number, number];
  /** Longest selection any focus can produce. */
  capacity: number;
}

interface Part { mid: MeshBuilder; far: MeshBuilder; cast: number[]; near: number[] }

export class KitChunks {
  private parts = new Map<number, Part>();
  private ids = new Map<MeshData, number>();
  private keys: string[] = [];
  constructor(private quality: Quality) {}

  /**
   * Add one object standing at (x, z). `cast` lets its middle level throw shadows.
   * `distant` keeps tall objects drawn beyond the middle level.
   */
  add(x: number, y: number, z: number, h: number, tint: number, near: () => MeshData, mid: MeshData, cast: boolean, distant?: MeshData, stretch = 1, shear = 0, name = '') {
    const key = (Math.floor(x / CHUNK) + 1024) * 2048 + Math.floor(z / CHUNK) + 1024;
    let c = this.parts.get(key);
    if (!c) this.parts.set(key, (c = { mid: new MeshBuilder(), far: new MeshBuilder(), cast: [], near: [] }));
    // the low tier starts at the middle level
    if (this.quality !== 'low') {
      const g = near();
      let id = this.ids.get(g);
      if (id === undefined) { this.ids.set(g, (id = this.ids.size)); this.keys.push(name); }
      c.near.push(id, x, y, z, h, tint, stretch, shear);
    }
    const at = c.mid.triCount * 3;
    c.mid.use(0, tint).place(x, y, z, h).append(mid);
    if (cast && this.quality !== 'low') c.cast.push(at, mid.index.length);
    if (distant) c.far.use(0, tint).place(x, y, z, h).append(distant);
  }

  build(): KitTile | null {
    if (!this.parts.size) return null;
    const list: MeshData[] = [], chunks = new Float32Array(this.parts.size * STRIDE), casters: number[] = [], places: number[] = [];
    let at = 0, i = 0, capacity = 0, cast = 0;
    for (const c of this.parts.values()) {
      const o = i++ * STRIDE, mid = c.mid.build();
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let k = 0; k < mid.position.length; k += 3) {
        x0 = Math.min(x0, mid.position[k]); x1 = Math.max(x1, mid.position[k]);
        z0 = Math.min(z0, mid.position[k + 2]); z1 = Math.max(z1, mid.position[k + 2]);
      }
      const c0 = cast;
      for (let k = 0; k < c.cast.length; k += 2) { casters.push(at + c.cast[k], c.cast[k + 1]); cast += c.cast[k + 1]; }
      const far = c.far.triCount ? c.far.build() : null, nf = far?.index.length ?? 0;
      chunks.set([x0, z0, x1, z1, at, mid.index.length, at + mid.index.length, nf, places.length / PLACE, c.near.length / PLACE, c0, cast - c0], o);
      list.push(mid); if (far) list.push(far);
      at += mid.index.length + nf; capacity += Math.max(mid.index.length, nf);
      for (const v of c.near) places.push(v);
    }
    const mesh = mergeMeshes(list), s = SCALE[this.quality] ?? 1;
    for (let o = 10; o < chunks.length; o += STRIDE) chunks[o] += at;
    let sn = 0;
    for (let k = 1; k < casters.length; k += 2) sn += casters[k];
    const index = new Uint32Array(at + sn);
    index.set(mesh.index);
    for (let k = 0, w = at; k < casters.length; w += casters[k + 1], k += 2) index.set(mesh.index.subarray(casters[k], casters[k] + casters[k + 1]), w);
    return {
      mesh: { ...mesh, index }, chunks, models: [...this.ids.keys()], keys: this.keys, places: Float64Array.from(places), shadow: [at, sn], capacity,
      reach: [this.quality === 'low' ? 0 : KIT_REACH[0] * s, KIT_REACH[1] * s, KIT_REACH[2] * s],
    };
  }
}

/** Level of chunk `i` seen from (x, z): 0 near, 1 middle, 2 distant, 3 hidden. `was` adds 10% hysteresis. */
export function chunkLevel(t: KitTile, i: number, x: number, z: number, was = -1) {
  const c = t.chunks, o = i * STRIDE;
  const d = Math.hypot(Math.max(c[o] - x, 0, x - c[o + 2]), Math.max(c[o + 1] - z, 0, z - c[o + 3]));
  for (let l = 0; l < 3; l++) if (t.reach[l] > 0 && d < t.reach[l] * (was >= 0 && was <= l ? 1.1 : 1)) return l;
  return 3;
}

/** Write the indices of chunks at the middle and distant levels into `out` and return how many. */
export function selectChunks(t: KitTile, levels: ArrayLike<number>, out: Uint32Array) {
  let n = 0;
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] !== 1 && levels[i] !== 2) continue;
    const o = i * STRIDE + 2 + levels[i] * 2, a = t.chunks[o], len = t.chunks[o + 1];
    if (len) { out.set(t.mesh.index.subarray(a, a + len), n); n += len; }
  }
  return n;
}

/** Write the shadow casters of chunks within the middle reach into `out` from `from` and return how many. */
export function selectCasters(t: KitTile, levels: ArrayLike<number>, out: Uint32Array, from = 0) {
  let n = 0;
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] > 1) continue;
    const a = t.chunks[i * STRIDE + 10], len = t.chunks[i * STRIDE + 11];
    if (len) { out.set(t.mesh.index.subarray(a, a + len), from + n); n += len; }
  }
  return n;
}

/** Assemble the near level of every chunk whose level is 0. */
export function assembleNear(t: KitTile, levels: ArrayLike<number>): MeshData | null {
  let nv = 0, ni = 0;
  const each = (f: (g: MeshData, o: number) => void) => {
    for (let i = 0; i < levels.length; i++) {
      if (levels[i] !== 0) continue;
      const a = t.chunks[i * STRIDE + 8], n = t.chunks[i * STRIDE + 9];
      for (let j = a; j < a + n; j++) f(t.models[t.places[j * PLACE]], j * PLACE);
    }
  };
  each((g) => { nv += g.position.length / 3; ni += g.index.length; });
  if (!ni) return null;
  const out: MeshData = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), color: new Float32Array(nv * 4), surf: new Float32Array(nv * 2), index: new Uint32Array(ni) };
  let v = 0, w = 0;
  const P = t.places;
  each((g, o) => {
    const x = P[o + 1], y = P[o + 2], z = P[o + 3], c = Math.cos(P[o + 4]), s = Math.sin(P[o + 4]), k = ((P[o + 5] & 255) / 255) ** 2.2, n = g.position.length / 3, st = P[o + 6], sh = P[o + 7];
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = (v + i) * 3, lx = g.position[a] * st;
      out.position[b] = x + lx * c + g.position[a + 2] * s; out.position[b + 1] = y + g.position[a + 1] + lx * sh; out.position[b + 2] = z - lx * s + g.position[a + 2] * c;
      out.normal[b] = g.normal[a] * c + g.normal[a + 2] * s; out.normal[b + 1] = g.normal[a + 1]; out.normal[b + 2] = -g.normal[a] * s + g.normal[a + 2] * c;
      for (let j = 0; j < 3; j++) out.color[(v + i) * 4 + j] = g.color[i * 4 + j] * k;
      out.color[(v + i) * 4 + 3] = g.color[i * 4 + 3];
    }
    out.uv.set(g.uv, v * 2); out.surf.set(g.surf, v * 2);
    for (let i = 0; i < g.index.length; i++) out.index[w + i] = g.index[i] + v;
    v += n; w += g.index.length;
  });
  return out;
}
