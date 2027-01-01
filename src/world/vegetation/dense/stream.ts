/** Timeouts, shader checks and background work for dense kit parts. */
import { RGBAIntegerFormat, type DataArrayTexture, type DataTexture, type Material, type Mesh, type Object3D, type WebGLRenderer } from 'three';
import type { V3 } from './types';

export class Timeout extends Error {}

/** Reject after `ms`. A value that arrives later goes to `late`. */
export function within<T>(p: Promise<T>, ms: number, what: string, late?: (v: T) => void): Promise<T> {
  return new Promise((ok, no) => {
    let over = false;
    const t = setTimeout(() => { over = true; no(new Timeout(`${what} took over ${Math.round(ms / 1000)} s`)); }, ms);
    p.then((v) => { clearTimeout(t); if (over) late?.(v); else ok(v); }, (e) => { clearTimeout(t); if (!over) no(e); });
  });
}

interface Program { program?: WebGLProgram; isReady?(): boolean; diagnostics?: { runnable: boolean } }
const verdicts = new WeakMap<object, boolean>();

/** Materials an object draws with, now or later. */
export function materialsOf(root: Object3D, into = new Set<Material>()) {
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.material) return;
    for (const x of [m.material, m.customDepthMaterial, m.userData.prewarmMaterials].flat()) if (x?.isMaterial) into.add(x);
  });
  return into;
}

/** Name of a material whose shader failed to link, or null. Programs still compiling are skipped. */
export function brokenShader(r: WebGLRenderer, mats: Iterable<Material>): string | null {
  if (!r.properties) return null;
  for (const m of mats) {
    const props = r.properties.get(m) as { currentProgram?: Program; programs?: Map<string, Program> };
    const list = props.programs ? [...props.programs.values()] : props.currentProgram ? [props.currentProgram] : [];
    for (const p of list) {
      if (!p?.program) continue;
      let ok = verdicts.get(p);
      if (ok === undefined) {
        if (p.isReady && !p.isReady()) continue;
        const gl = r.getContext();
        if (gl.isContextLost()) return null;
        ok = p.diagnostics?.runnable !== false && gl.getProgramParameter(p.program, gl.LINK_STATUS) === true;
        if (!ok && gl.isContextLost()) return null;
        verdicts.set(p, ok);
      }
      if (!ok) return m.name || m.type;
    }
  }
  return null;
}

export const nextFrame = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, 50);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); ok(); });
});

/** Shared slice of main-thread time for background building. */
let sliceStart = 0, sliceWait: Promise<void> | null = null;
export function breathe(ms = 4): Promise<void> {
  if (sliceWait) return sliceWait;
  const now = performance.now();
  if (now - sliceStart > 100) sliceStart = now;
  if (now - sliceStart < ms) return Promise.resolve();
  return (sliceWait = nextFrame().then(() => { sliceWait = null; sliceStart = performance.now(); }));
}

interface Job { at: V3 | null; run: () => Promise<void> | void; done: () => void }

/** Background jobs, nearest the viewer first. */
export class Jobs {
  private queue: Job[] = [];
  private active = 0;
  private idle: (() => void)[] = [];
  private dead = false;
  failed = 0;
  constructor(private eye: () => { x: number; z: number }, private limit = 2) {}
  get size() { return this.queue.length + this.active; }

  add(at: V3 | null, run: Job['run']) {
    if (this.dead) return Promise.resolve();
    return new Promise<void>((done) => { this.queue.push({ at, run, done }); queueMicrotask(() => this.pump()); });
  }
  private pump() {
    while (!this.dead && this.active < this.limit && this.queue.length) {
      const e = this.eye();
      let best = 0, bd = Infinity;
      this.queue.forEach((j, i) => { const d = j.at ? (j.at[0] - e.x) ** 2 + (j.at[2] - e.z) ** 2 : -1; if (d < bd) { bd = d; best = i; } });
      const [j] = this.queue.splice(best, 1);
      this.active++;
      Promise.resolve().then(j.run).catch((err) => { this.failed++; console.warn('[vegdense] background job failed', err); }).finally(() => {
        this.active--; j.done(); this.pump();
        if (!this.size) for (const f of this.idle.splice(0)) f();
      });
    }
  }
  drain() { return this.size ? new Promise<void>((ok) => this.idle.push(ok)) : Promise.resolve(); }
  stop() {
    this.dead = true;
    for (const j of this.queue.splice(0)) j.done();
    for (const f of this.idle.splice(0)) f();
  }
}

interface Level { data: Uint8Array | Uint32Array; width: number; height: number; depth?: number }
let uploads: Promise<unknown> = Promise.resolve();

/**
 * Send a fresh data texture to the GPU over several frames, yielding once a frame's share is spent. Left to its first draw, tens of
 * megabytes stall that frame. The contents on the GPU are the same.
 */
export function uploadPaced(r: WebGLRenderer, t: DataTexture | DataArrayTexture, slice = 3 << 20): Promise<void> {
  const job = uploads.then(() => send(r, t, slice));
  uploads = job.catch(() => {});
  return job;
}

async function send(r: WebGLRenderer, t: DataTexture | DataArrayTexture, slice: number) {
  const props = () => (r.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
  if (props()) return;
  const mips = t.generateMipmaps && !t.mipmaps.length;
  t.source.dataReady = false;
  r.initTexture(t);
  t.source.dataReady = true;
  const handle = props();
  if (!handle) { t.needsUpdate = true; return; }
  const gl = r.getContext() as WebGL2RenderingContext, st = r.state, array = (t as DataArrayTexture).isDataArrayTexture === true;
  const target = array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, int = t.format === RGBAIntegerFormat;
  const format = int ? gl.RGBA_INTEGER : gl.RGBA, type = int ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE;
  const bind = () => {
    st.bindTexture(target, handle);
    st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    st.pixelStorei(gl.UNPACK_ALIGNMENT, t.unpackAlignment);
  };
  const levels = (t.mipmaps.length ? t.mipmaps : [t.image]) as unknown as Level[];
  let sent = 0, from = performance.now();
  for (let l = 0; l < levels.length; l++) {
    const { data, width: w, height: h, depth = 1 } = levels[l], row = w * 4, bytes = row * data.BYTES_PER_ELEMENT, step = Math.max(1, Math.floor(slice / bytes));
    for (let z = 0; z < depth; z++) for (let y = 0; y < h; y += step) {
      if (sent >= slice && (sent >= slice * 3 || performance.now() - from > 3)) {
        sent = 0; gl.flush(); await nextFrame();
        from = performance.now();
        // Disposed or lost meanwhile: leave it to three.
        if (props() !== handle) { t.needsUpdate = true; return; }
      }
      const n = Math.min(step, h - y), at = (z * h + y) * row;
      bind();
      if (array) gl.texSubImage3D(target, l, 0, y, z, w, n, 1, format, type, data, at);
      else gl.texSubImage2D(target, l, 0, y, w, n, format, type, data, at);
      sent += n * bytes;
    }
  }
  if (mips) { bind(); gl.generateMipmap(target); }
  gl.flush();
}
