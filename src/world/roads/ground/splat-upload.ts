import type * as THREE from 'three';

interface Patch { x: number; y: number; n: number }

/**
 * Keeps a CPU copy of a splat atlas and sends the patches written during one task to the GPU together.
 * Uploads go through three's cached GL state, because `copyTextureToTexture` and `addUpdateRange` both
 * read GL parameters back and can stall behind queued GPU work.
 */
export class SplatUpload {
  private todo: Patch[] = [];
  constructor(private tex: THREE.DataTexture, private renderer: THREE.WebGLRenderer | null) {}

  write(data: Uint8Array, n: number, x: number, y: number) {
    const D = this.tex.image.data as Uint8Array, W = this.tex.image.width;
    for (let j = 0; j < n; j++) D.set(data.subarray(j * n * 4, (j + 1) * n * 4), ((y + j) * W + x) * 4);
    if (!this.renderer) { this.tex.needsUpdate = true; return; }
    // A microtask runs before the browser can draw, so the atlas never lags its slot table.
    if (!this.todo.length) queueMicrotask(() => this.flush());
    this.todo.push({ x, y, n });
  }

  flush() {
    const todo = this.todo, r = this.renderer;
    if (!todo.length || !r) return;
    this.todo = [];
    const p = r.properties.get(this.tex) as { __webglTexture?: WebGLTexture; __version?: number };
    const gl = r.getContext() as WebGL2RenderingContext;
    // Without a current GPU copy, three uploads the whole CPU copy on next use.
    if (!p.__webglTexture || p.__version !== this.tex.version || gl.isContextLost()) { this.tex.needsUpdate = true; return; }
    const D = this.tex.image.data as Uint8Array, W = this.tex.image.width, st = r.state;
    st.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
    st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    st.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    st.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    st.pixelStorei(gl.UNPACK_ROW_LENGTH, W);
    for (const { x, y, n } of todo) st.texSubImage2D(gl.TEXTURE_2D, 0, x, y, n, n, gl.RGBA, gl.UNSIGNED_BYTE, D, (y * W + x) * 4);
    st.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  }
}
