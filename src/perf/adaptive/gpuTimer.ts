/** Non-blocking per-frame GPU timing through EXT_disjoint_timer_query_webgl2. */
import { glQueries } from '../readback';

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export class GpuTimer {
  private free: WebGLQuery[] = [];
  private pending: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  private invalid = 0;
  private polls = 0;
  dead = false;

  private constructor(private gl: WebGL2RenderingContext, private ext: TimerExt) {}

  static create(gl: WebGL2RenderingContext | WebGLRenderingContext | null | undefined, queries = glQueries.on): GpuTimer | null {
    if (!queries || !gl || !('createQuery' in gl)) return null;
    try {
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
      return ext ? new GpuTimer(gl, ext) : null;
    } catch { return null; }
  }

  begin() {
    if (this.dead || this.open || this.pending.length > 6) return;
    const { gl, ext } = this;
    // Queries of one type cannot nest; back off if someone else is measuring.
    if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    const q = this.free.pop() ?? gl.createQuery();
    if (!q) { this.dead = true; return; }
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.open = q;
  }

  end() {
    if (!this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.open);
    this.open = null;
  }

  /** Latest finished measurement in ms, or null when none is ready. */
  poll(): number | null {
    if (this.dead || !this.pending.length) return null;
    const { gl, ext } = this;
    if (gl.isContextLost()) { this.dead = true; return null; }
    let out: number | null = null;
    let disjoint: boolean | null = null;
    while (this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.pending.shift()!;
      // A synchronous round trip to the GPU process; out-of-range samples are rejected below anyway.
      disjoint ??= this.polls++ % 120 === 0 && !!gl.getParameter(ext.GPU_DISJOINT_EXT);
      const ms = Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
      if (disjoint || !(ms > 0.02 && ms < 1000)) { if (++this.invalid > 120) this.disable(); }
      else { out = ms; this.invalid = Math.max(0, this.invalid - 1); }
      if (this.dead) return null;
      this.free.push(q);
    }
    return out;
  }

  disable() {
    this.dead = true;
    try { for (const q of [...this.free, ...this.pending]) this.gl.deleteQuery(q); } catch { /* context gone */ }
    this.free = []; this.pending = [];
  }
}
