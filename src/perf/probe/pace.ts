import type * as THREE from 'three';
import { ManualPace } from '../../world/engine/stream/manualPace';

type Draw = (...a: any[]) => void;

/** Resolves once the GPU has run what was submitted, or after `ms`. A canvas readback alone may return early. */
export async function gpuIdle(gl: WebGL2RenderingContext, ms = 20000): Promise<void> {
  const f = gl.isContextLost() ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!f) return;
  gl.flush();
  const end = performance.now() + ms;
  while (gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost() && performance.now() < end) await new Promise((r) => setTimeout(r, 10));
  gl.deleteSync(f);
}

/**
 * `?perf` turns off the engine's pacing of first draws, so loading queues dozens of new pipelines at once.
 * That can hold the GPU for many seconds or lose the context. This waits for the GPU after every few new
 * lit programs, as capture mode does, and stays out of measured frames.
 */
export class LoadPace {
  readonly stats: ManualPace['stats'];
  private live = true;
  private hosted = false;
  private via: Draw;
  private outer: Draw | null = null;
  private top: Draw;

  static wanted(q: URLSearchParams) { return q.get('perf') === 'bench' && q.get('ramp') !== '0'; }

  static attach(r: THREE.WebGLRenderer | undefined, q: URLSearchParams): LoadPace | null {
    return LoadPace.wanted(q) && ManualPace.supported(r) ? new LoadPace(r) : null;
  }

  constructor(private r: THREE.WebGLRenderer) {
    const draw = r.renderBufferDirect as Draw;
    this.via = draw;
    // ManualPace draws through this, so the same instance can later sit on top of other hooks.
    r.renderBufferDirect = ((c: any, s: any, g: any, m: any, o: any, grp: any) => this.via.call(r, c, s, g, m, o, grp)) as typeof r.renderBufferDirect;
    this.stats = new ManualPace(r).stats;
    const paced = r.renderBufferDirect as Draw;
    r.renderBufferDirect = ((c: any, s: any, g: any, m: any, o: any, grp: any) => (this.live && !this.hosted ? paced(c, s, g, m, o, grp) : draw.call(r, c, s, g, m, o, grp))) as typeof r.renderBufferDirect;
    this.top = (c, s, g, m, o, grp) => (this.live ? paced(c, s, g, m, o, grp) : this.outer!.call(r, c, s, g, m, o, grp));
  }

  get on() { return this.live; }

  /** Ends boot pacing. Call after the probe has installed its own draw hook. */
  host() {
    this.live = false; this.hosted = true;
    this.via = this.outer = this.r.renderBufferDirect as Draw;
  }

  /** Switches pacing after boot. Off puts back the draw hook that was there before. */
  set(on: boolean) {
    if (!this.hosted) { this.live = on; return; }
    const r = this.r, cur = r.renderBufferDirect as Draw;
    if (on && !this.live) {
      if (cur !== this.top) this.via = this.outer = cur;
      r.renderBufferDirect = this.top as typeof r.renderBufferDirect;
    } else if (!on && cur === this.top) r.renderBufferDirect = this.outer as typeof r.renderBufferDirect;
    this.live = on;
  }
}
