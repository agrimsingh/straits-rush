import type * as THREE from 'three';

declare module '../../../core/world-types' { interface ServiceMap { manualPace: ManualPace } }

type Draw = (c: THREE.Camera, s: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D, grp: any) => void;
interface Props { currentProgram?: { id: number } }
type Kinds = THREE.Material & { isMeshStandardMaterial?: boolean; isMeshPhongMaterial?: boolean; isMeshLambertMaterial?: boolean; isMeshToonMaterial?: boolean; isShaderMaterial?: boolean; lights?: boolean };

export const MANUAL_PACE = {
  /** New programs drawn between waits at first. Later groups aim for `targetMs` of work. */
  group: 4,
  minGroup: 2,
  maxGroup: 8,
  targetMs: 700,
};

/** Lit materials carry the large programs whose first draw is slow. */
const isLit = (m: Kinds) => !!(m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial || m.isMeshToonMaterial || (m.isShaderMaterial && m.lights));

/**
 * The counterpart of `FirstDraws` for manual mode, where every draw and frame must stay as it is. After
 * every few new lit programs it blocks until the GPU has caught up, which splits one long burst of
 * pipeline building into short ones. Nothing is skipped, added or reordered.
 *
 * The driver builds another pipeline the first time a known program draws into a target with a different
 * sample count, as the water reflection does on the ultra tier, so that counts as a new program too.
 */
export class ManualPace {
  /** New lit programs seen (once per sample count), waits made, and the total and longest time spent waiting. */
  stats = { programs: 0, waits: 0, ms: 0, maxMs: 0 };
  private seen = new Set<number>();
  /** The same for multisampled targets, by sample count. */
  private sampled = new Map<number, Set<number>>();
  private group: number;
  private used = 0;
  private fb: WebGLFramebuffer | null = null;
  private rb: WebGLRenderbuffer | null = null;
  private px = new Uint8Array(4);
  private clear = new Float32Array(4);
  private restore: () => void;

  static supported(r: THREE.WebGLRenderer | undefined): r is THREE.WebGLRenderer {
    return !!(r as any)?.isWebGLRenderer && typeof (r!.getContext() as WebGL2RenderingContext).clearBufferfv === 'function';
  }

  constructor(private r: THREE.WebGLRenderer, private o = MANUAL_PACE) {
    this.group = o.group;
    const draw = r.renderBufferDirect as Draw;
    const mine: Draw = (c, s, g, m, obj, grp) => {
      draw.call(r, c, s, g, m, obj, grp);
      if (!isLit(m)) return;
      const p = (r.properties.get(m) as Props).currentProgram;
      if (!p) return;
      const n = r.getRenderTarget?.()?.samples ?? 0;
      let seen = this.seen;
      if (n > 0) {
        let at = this.sampled.get(n);
        if (!at) {
          this.sampled.set(n, (at = new Set()));
          // A whole view of known programs is likely to follow.
          this.group = Math.min(this.group, this.o.group);
        }
        seen = at;
      }
      if (seen.has(p.id)) return;
      seen.add(p.id); this.stats.programs++;
      if (++this.used >= this.group) this.wait();
    };
    r.renderBufferDirect = mine as typeof r.renderBufferDirect;
    this.restore = () => { if ((r.renderBufferDirect as Draw) === mine) r.renderBufferDirect = draw as typeof r.renderBufferDirect; };
  }

  private wait() {
    const gl = this.r.getContext() as WebGL2RenderingContext, t = performance.now();
    this.sync(gl);
    const ms = performance.now() - t, s = this.stats, o = this.o;
    s.waits++; s.ms = Math.round(s.ms + ms); s.maxMs = Math.max(s.maxMs, Math.round(ms));
    const want = Math.round((this.used * o.targetMs) / Math.max(1, ms));
    this.group = Math.max(o.minGroup, Math.min(o.maxGroup, this.group * 2, want));
    this.used = 0;
  }

  /** Blocks until submitted work has run. Uses a framebuffer of its own and puts back all state it touches. */
  private sync(gl: WebGL2RenderingContext) {
    if (gl.isContextLost()) return;
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), drawFb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    const scissor = gl.isEnabled(gl.SCISSOR_TEST), mask = gl.getParameter(gl.COLOR_WRITEMASK) as boolean[];
    try {
      if (!this.fb) {
        this.fb = gl.createFramebuffer(); this.rb = gl.createRenderbuffer();
        const prev = gl.getParameter(gl.RENDERBUFFER_BINDING);
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
        gl.bindRenderbuffer(gl.RENDERBUFFER, prev);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rb);
      } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      if (scissor) gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      // A readback alone may be answered without running the queue; a fresh write has to wait for it.
      this.clear[0] = (this.stats.waits & 1) ? 1 : 0;
      gl.clearBufferfv(gl.COLOR, 0, this.clear);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
    } finally {
      gl.colorMask(mask[0], mask[1], mask[2], mask[3]);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
      if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, drawFb);
    }
  }

  dispose() {
    this.restore();
    const gl = this.r.getContext() as WebGL2RenderingContext;
    if (this.fb) { gl.deleteFramebuffer(this.fb); gl.deleteRenderbuffer(this.rb); this.fb = this.rb = null; }
  }
}
