import type * as THREE from 'three';
import { growLevels, resizeTexture, rowLevels } from '../../../perf/mem/buildings/grow';
import type { AtlasCore, Rect } from './atlas';

interface Level { data: Uint8Array; width: number; height: number }
type Uploader = Pick<THREE.WebGLRenderer, 'getContext' | 'state' | 'properties'>;

/** Merge dirty rectangles into one span per row band, so an update costs a handful of calls. */
export function bands(rs: readonly Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const r of [...rs].sort((a, b) => a.y0 - b.y0)) {
    const p = out[out.length - 1];
    if (p && r.y0 < p.y1) { p.x0 = Math.min(p.x0, r.x0); p.x1 = Math.max(p.x1, r.x1); p.y1 = Math.max(p.y1, r.y1); } else out.push({ ...r });
  }
  return out;
}

/** CPU mip chain for a power-of-two single-channel texture, updated in place over touched areas. */
export class MipChain {
  readonly levels: Level[] = [];
  constructor(base: Uint8Array, size: number) {
    if (base.length < size * size) { this.levels.push(...rowLevels(base, size, base.length / size)); return; }
    this.levels.push({ data: base, width: size, height: size });
    for (let s = size >> 1; s >= 1; s >>= 1) this.levels.push({ data: new Uint8Array(s * s), width: s, height: s });
  }
  /** Refresh every level below a base rectangle and report each touched rectangle. */
  update(r: Rect, emit?: (level: number, l: Level, r: Rect) => void) {
    let q = r;
    emit?.(0, this.levels[0], q);
    for (let i = 1; i < this.levels.length; i++) {
      const src = this.levels[i - 1], dst = this.levels[i], S = src.width, D = dst.width, a = src.data, b = dst.data;
      q = { x0: q.x0 >> 1, y0: q.y0 >> 1, x1: (q.x1 + 1) >> 1, y1: (q.y1 + 1) >> 1 };
      for (let y = q.y0; y < q.y1; y++) {
        let s = y * 2 * S + q.x0 * 2, d = y * D + q.x0;
        for (let x = q.x0; x < q.x1; x++, s += 2) b[d++] = (a[s] + a[s + 1] + a[s + S] + a[s + S + 1] + 2) >> 2;
      }
      emit?.(i, dst, q);
    }
  }
}

/** Sends only the changed rows of an atlas, and their mips, to a texture the GPU already holds. */
export class AtlasUpload {
  readonly chain: MipChain;
  private gl: Uploader[] = [];
  /** bytes sent by partial uploads */
  bytes = 0;
  constructor(private core: AtlasCore, private tex: THREE.Texture) {
    this.chain = new MipChain(core.data, core.size);
    tex.generateMipmaps = false;
    tex.mipmaps = this.chain.levels as unknown as THREE.Texture['mipmaps'];
  }
  /** Learn the renderer that samples the texture as soon as a material using it compiles. */
  watch(m: THREE.Material) {
    const prev = m.onBeforeCompile, bind = (r: Uploader) => this.bind(r);
    m.onBeforeCompile = function (this: THREE.Material, s, r) { bind(r); prev.call(this, s, r); };
  }
  bind(r: Uploader | undefined) { if (r?.getContext && r.properties && r.state && !this.gl.includes(r)) this.gl.push(r); }

  flush() {
    const L = this.chain.levels;
    if (L[0].data !== this.core.data) {
      const next = growLevels(L, this.core.data, this.core.size, this.core.rows);
      L.splice(0, L.length, ...next); resizeTexture(this.tex, this.core.data, this.core.size, this.core.rows);
    }
    const rs = this.core.takeDirty();
    if (!rs.length) return;
    const live: { r: Uploader; t: WebGLTexture }[] = [];
    for (const r of this.gl) {
      const p = r.properties.get(this.tex) as { __webglTexture?: WebGLTexture; __version?: number };
      // A stale or missing copy is refreshed in full by three on its next use.
      if (p.__webglTexture && p.__version === this.tex.version && !r.getContext().isContextLost()) live.push({ r, t: p.__webglTexture });
    }
    let area = 0;
    const bs = bands(rs);
    for (const b of bs) area += (b.x1 - b.x0) * (b.y1 - b.y0);
    if (!live.length || area > this.core.size * this.core.size * 0.5) {
      for (const b of bs) this.chain.update(b);
      this.tex.needsUpdate = true;
      return;
    }
    const todo: [number, Level, Rect][] = [];
    for (const b of bs) this.chain.update(b, (i, l, q) => todo.push([i, l, q]));
    for (const { r, t } of live) {
      const gl = r.getContext() as WebGL2RenderingContext, st = r.state;
      st.bindTexture(gl.TEXTURE_2D, t);
      st.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      let stride = 0;
      for (const [i, l, q] of todo) {
        if (stride !== l.width) st.pixelStorei(gl.UNPACK_ROW_LENGTH, (stride = l.width));
        const w = q.x1 - q.x0, h = q.y1 - q.y0;
        gl.texSubImage2D(gl.TEXTURE_2D, i, q.x0, q.y0, w, h, gl.RED, gl.UNSIGNED_BYTE, l.data, q.y0 * l.width + q.x0);
        this.bytes += w * h;
      }
      st.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    }
  }
}
