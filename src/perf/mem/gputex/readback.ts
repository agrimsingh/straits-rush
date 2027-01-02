// Reads the pixels of an uploaded RGBA8 texture back without stalling, for textures whose CPU copy is gone.
import type * as THREE from 'three';

type State = THREE.WebGLRenderer['state'] & { getBoundFramebuffer?(t: number): WebGLFramebuffer | null };
interface Pace { ready(): Promise<void>; run<T>(f: () => T): T }

const SLICE = 4 << 20, GIVE_UP_MS = 8000;
const later = () => new Promise<void>((r) => setTimeout(r, 8));

export const canReadBack = (r: THREE.WebGLRenderer) => typeof (r.state as State)?.getBoundFramebuffer === 'function';

/**
 * Levels `0..levels-1` of the texture behind `handle`, in upload order. Null when `alive` turns false,
 * the texture can't be attached or the GPU takes too long.
 */
export async function readBack(r: THREE.WebGLRenderer, handle: WebGLTexture, w: number, h: number, layers: number, array: boolean, levels: number, pace: Pace, alive: () => boolean): Promise<Uint8Array[] | null> {
  const gl = r.getContext() as WebGL2RenderingContext, st = r.state as State;
  if (!st.getBoundFramebuffer || gl.isContextLost()) return null;
  const fb = gl.createFramebuffer(), buf = gl.createBuffer();
  if (!fb || !buf) return null;
  const out: Uint8Array[] = [];
  try {
    let W = w, H = h;
    for (let l = 0; l < levels; l++, W = Math.max(1, W >> 1), H = Math.max(1, H >> 1)) {
      const row = W * 4, per = row * H, dst = new Uint8Array(per * layers), step = Math.max(1, Math.floor(SLICE / row));
      out.push(dst);
      // Several small layers share one wait.
      let z = 0, y = 0;
      while (z < layers) {
        await pace.ready();
        if (!alive() || gl.isContextLost()) return null;
        const from = z * per + y * row;
        let used = 0;
        const sync = pace.run(() => {
          const prev = st.getBoundFramebuffer!(gl.READ_FRAMEBUFFER);
          st.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
          // Fresh storage each time lets the browser keep a copy ready to read.
          gl.bufferData(gl.PIXEL_PACK_BUFFER, Math.min(Math.max(SLICE, row), per * layers - from), gl.STREAM_READ);
          try {
            while (z < layers && used + row <= SLICE) {
              if (array) gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, handle, l, z);
              else gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle, l);
              const n = Math.min(H - y, step, Math.floor((Math.max(SLICE, row) - used) / row));
              if (n <= 0) break;
              gl.readPixels(0, y, W, n, gl.RGBA, gl.UNSIGNED_BYTE, used);
              used += n * row; y += n;
              if (y >= H) { y = 0; z++; }
            }
            gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
          } finally {
            gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
            st.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
          }
          const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          return s;
        });
        if (!sync) return null;
        const end = performance.now() + GIVE_UP_MS;
        try {
          for (;;) {
            await later();
            if (!alive() || gl.isContextLost() || performance.now() > end) return null;
            const s = gl.clientWaitSync(sync, 0, 0);
            if (s === gl.WAIT_FAILED) return null;
            if (s !== gl.TIMEOUT_EXPIRED) break;
          }
        } finally { gl.deleteSync(sync); }
        await pace.ready();
        if (!alive() || gl.isContextLost()) return null;
        pace.run(() => {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, dst, from, used);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        });
      }
    }
    // An attachment the GPU refused leaves the buffer empty.
    const top = out[0];
    for (let i = 0; i < top.length; i += 4 * 61 + 3) if (top[i] || top[i + 1] || top[i + 2]) return out;
    for (let i = 0; i < top.length; i++) if (top[i]) return out;
    return null;
  } finally { gl.deleteFramebuffer(fb); gl.deleteBuffer(buf); }
}
