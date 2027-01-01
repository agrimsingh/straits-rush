import type { Camera, Mesh, Object3D } from 'three';
import { glQueries } from '../../perf/readback';

interface Hook { before: Object3D['onBeforeRender']; after: Object3D['onAfterRender'] }

/** Asks the GPU whether any water fragment survived the depth test in the main pass. */
export class WaterVisibility {
  private gl: WebGL2RenderingContext | null = null;
  private pending: { q: WebGLQuery; gen: number }[] = [];
  private free: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private hooks = new Map<Mesh, Hook>();
  private gen = 0;
  camera: Camera | null = null;
  /** Consecutive completed queries that saw nothing. */
  misses = 0;

  attach(gl: WebGL2RenderingContext | null, queries = glQueries.on): void { this.gl = queries && gl && typeof gl.createQuery === 'function' ? gl : null; }

  watch(m: Mesh): void {
    if (!this.gl || this.hooks.has(m)) return;
    const h: Hook = { before: m.onBeforeRender, after: m.onAfterRender };
    this.hooks.set(m, h);
    m.onBeforeRender = (...args) => {
      h.before.apply(m, args);
      const gl = this.gl!;
      if (args[2] !== this.camera || this.open || this.pending.length > 12) return;
      const q = this.free.pop() ?? gl.createQuery();
      if (!q) return;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q);
      this.open = q;
    };
    m.onAfterRender = (...args) => {
      if (this.open) { this.gl!.endQuery(this.gl!.ANY_SAMPLES_PASSED_CONSERVATIVE); this.pending.push({ q: this.open, gen: this.gen }); this.open = null; }
      h.after.apply(m, args);
    };
  }

  unwatch(m: Mesh): void {
    const h = this.hooks.get(m);
    if (!h) return;
    m.onBeforeRender = h.before; m.onAfterRender = h.after;
    this.hooks.delete(m);
  }

  /** Forget history, e.g. after a camera cut. */
  reset(): void { this.gen++; this.misses = 0; }

  poll(): void {
    const gl = this.gl;
    if (!gl) return;
    while (this.pending.length) {
      const { q, gen } = this.pending[0]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (gen === this.gen) this.misses = gl.getQueryParameter(q, gl.QUERY_RESULT) ? 0 : this.misses + 1;
      this.pending.shift();
      this.free.push(q);
    }
  }

  dispose(): void {
    for (const m of [...this.hooks.keys()]) this.unwatch(m);
    for (const q of [...this.free, ...this.pending.map((p) => p.q)]) this.gl?.deleteQuery(q);
    this.free = []; this.pending = [];
  }
}
