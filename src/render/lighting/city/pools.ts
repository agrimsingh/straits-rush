import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type WebGLRenderer } from 'three';
import { axial, falloff } from './layout';
import { PROFILE } from './presets';
import type { Profile, ResolvedLight } from './presets';
import { nightFieldOn } from '../step/night-field/api';

export const POOL_N = 512;
/** Two square tiles side by side: 0 = far field (all lights), 1 = overflow left out of the grid. */
const ATLAS_W = POOL_N * 2;
/** The route light field takes a second row of tiles. */
const ATLAS_H = nightFieldOn ? POOL_N * 2 : POOL_N;
const LUT_N = 24;

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function half(v: number): number {
  f32[0] = v;
  const x = u32[0]!;
  const e = (x >> 23) & 0xff;
  if (e < 113) return v > 0 ? DataUtils.toHalfFloat(v) : 0;
  if (e > 142) return 0x7bff;
  return ((x >> 13) & 0x3ff) | ((e - 112) << 10);
}

/** Radial irradiance under a light of unit intensity and range 1. */
const luts = new Map<number, Float32Array>();
function radialLut(profile: Profile, reachN: number, scale: number): Float32Array {
  const qb = Math.round(reachN * 20), sb = Math.round(scale * 20);
  const key = (profile * 100 + qb) * 100 + sb;
  let lut = luts.get(key);
  if (lut) return lut;
  lut = new Float32Array(LUT_N + 1);
  const h = Math.max(0.05, qb / 20), sc = sb / 20;
  const at = (r: number, R: number) => {
    const d2 = r * r + h * h, c = h / Math.sqrt(d2);
    // Mostly downward reception, with a little share for walls and bounce.
    return falloff(profile, R, d2) * axial(profile, c) * (0.15 + 0.85 * c);
  };
  for (let i = 0; i <= LUT_N; i++) {
    const r = i / LUT_N;
    lut[i] = Math.max(0, at(r, 1) - (sc > 0 ? at(r, sc) : 0));
  }
  luts.set(key, lut);
  return lut;
}

/** CPU-baked irradiance field over the ground plane. */
class PoolTile {
  readonly acc = new Float32Array(POOL_N * POOL_N * 5);
  x0 = 0;
  z0 = 0;
  texel = 8;
  count = 0;

  reset(cx: number, cz: number, texel: number): void {
    this.texel = texel;
    const halfSpan = (POOL_N * texel) / 2;
    this.x0 = Math.floor((cx - halfSpan) / texel) * texel;
    this.z0 = Math.floor((cz - halfSpan) / texel) * texel;
    this.acc.fill(0);
    this.count = 0;
  }

  /** `kept` is the share of the range still lit analytically. */
  splat(l: ResolvedLight, gain: number, kept = 0): void {
    const k = l.intensity * gain;
    if (k <= 0) return;
    // Keep sub-texel lights from aliasing: widen tiny footprints and keep their energy.
    const widen = Math.max(1, (this.texel * 2.2) / l.range);
    const R = l.range * widen;
    const directed = l.profile === PROFILE.spot || l.profile === PROFILE.beam;
    const t = l.roadThrow, out = t ? t.shift + (t.front - t.back) * 0.4 : 0;
    const cx = directed ? l.x + l.dx * l.reach : l.x + (t ? t.fx * out : 0);
    const cz = directed ? l.z + l.dz * l.reach : l.z + (t ? t.fz * out : 0);
    const top = directed ? l.y + l.dy * l.reach + l.reach * 0.6 : l.y;
    const lut = radialLut(directed ? PROFILE.area : l.profile, directed ? 0.35 : Math.min(0.7, l.reach / l.range), kept);
    const e = k / (R * R);
    const inv = 1 / this.texel;
    const fx = (cx - this.x0) * inv - 0.5, fz = (cz - this.z0) * inv - 0.5, fr = R * inv;
    const i0 = Math.max(0, Math.ceil(fx - fr)), i1 = Math.min(POOL_N - 1, Math.floor(fx + fr));
    const j0 = Math.max(0, Math.ceil(fz - fr)), j1 = Math.min(POOL_N - 1, Math.floor(fz + fr));
    if (i0 > i1 || j0 > j1) return;
    this.count++;
    const a = this.acc;
    const s = LUT_N / fr;
    // Bias heights so basements stay positive in the unsigned packer.
    const hb = Math.max(0, top + 64);
    for (let j = j0; j <= j1; j++) {
      const dz = (j - fz) * s;
      for (let i = i0; i <= i1; i++) {
        const dx = (i - fx) * s;
        const t = Math.sqrt(dx * dx + dz * dz);
        if (t >= LUT_N) continue;
        const n = t | 0;
        const v = (lut[n]! + (lut[n + 1]! - lut[n]!) * (t - n)) * e;
        const o = (j * POOL_N + i) * 5;
        const w = v / e + 1e-4;
        a[o] = a[o]! + v * l.r;
        a[o + 1] = a[o + 1]! + v * l.g;
        a[o + 2] = a[o + 2]! + v * l.b;
        a[o + 3] = a[o + 3]! + w * hb;
        a[o + 4] = a[o + 4]! + w;
      }
    }
  }

  /** Writes the tile into `out` and returns the box of texels that changed, empty when x1 < x0. */
  upload(out: Uint16Array, tile: number): { x0: number; y0: number; x1: number; y1: number } {
    const a = this.acc;
    let x0 = POOL_N, y0 = POOL_N, x1 = -1, y1 = -1;
    for (let j = 0; j < POOL_N; j++) {
      let o = j * POOL_N * 5;
      let p = (j * ATLAS_W + tile * POOL_N) * 4;
      for (let i = 0; i < POOL_N; i++, o += 5, p += 4) {
        const w = a[o + 4]!;
        let r = 0, g = 0, b = 0, h = 0;
        if (w !== 0) { r = half(a[o]!); g = half(a[o + 1]!); b = half(a[o + 2]!); h = half(a[o + 3]! / w); }
        if (out[p] === r && out[p + 1] === g && out[p + 2] === b && out[p + 3] === h) continue;
        out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = h;
        if (i < x0) x0 = i;
        if (i > x1) x1 = i;
        if (j < y0) y0 = j;
        y1 = j;
      }
    }
    return { x0, y0, x1, y1 };
  }
}

export class PoolAtlas {
  readonly far = new PoolTile();
  readonly near = new PoolTile();
  readonly px = new Uint16Array(ATLAS_W * ATLAS_H * 4);
  readonly texture: DataTexture;

  constructor() {
    this.texture = new DataTexture(this.px, ATLAS_W, ATLAS_H, RGBAFormat, HalfFloatType);
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  /** Renderer whose copy of the atlas takes changed texels directly. */
  renderer: WebGLRenderer | null = null;
  private patch: Uint16Array | null = null;

  flush(tile: 0 | 1): void {
    const { x0, y0, x1, y1 } = (tile === 0 ? this.far : this.near).upload(this.px, tile);
    this.send(tile * POOL_N + x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  /** Mark a box of `px` as changed. A box of no width only advances the version. */
  send(x: number, y: number, w: number, h: number): void {
    const t = this.texture, r = this.renderer;
    const held = r?.properties && r.state ? (r.properties.get(t) as { __webglTexture?: WebGLTexture; __version?: number }) : null;
    const src = held ? (r!.properties.get(t.source) as { __version?: number }) : null;
    // The sun mask borrows this texture by day, and a stale copy is refreshed whole by three on next use.
    const live = !!held?.__webglTexture && held.__version === t.version && src!.__version === t.source.version
      && (t.image as { data: unknown }).data === this.px && !t.onUpdate && !r!.getContext().isContextLost();
    // Other readers watch the version, and any other renderer reloads the whole atlas.
    t.needsUpdate = true;
    if (!live) return;
    held!.__version = t.version; src!.__version = t.source.version;
    if (w <= 0 || h <= 0) return;
    let data: Uint16Array;
    if (w === ATLAS_W) data = this.px.subarray(y * ATLAS_W * 4, (y + h) * ATLAS_W * 4);
    else {
      const patch = (this.patch ??= new Uint16Array(POOL_N * POOL_N * 4));
      for (let j = 0; j < h; j++) { const o = ((y + j) * ATLAS_W + x) * 4; patch.set(this.px.subarray(o, o + w * 4), j * w * 4); }
      data = patch.subarray(0, w * h * 4);
    }
    const gl = r!.getContext() as WebGL2RenderingContext, st = r!.state;
    st.bindTexture(gl.TEXTURE_2D, held!.__webglTexture!);
    st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    st.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.HALF_FLOAT, data);
  }
}
