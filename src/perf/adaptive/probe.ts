/** Short offscreen GPU probe and browser device readout. */
import { isMobileDevice, isWebKit } from '../../core/browser';
import { BUDGETS } from '../budgets';
import type { DeviceInfo } from './classify';

/** Throughput of this probe measured on the calibration VM, in megapixels per millisecond. */
export const PROBE_VM_MPPMS = 3.4;
/** Same figure for the reference medium device. */
export const PROBE_REF_MPPMS = PROBE_VM_MPPMS / (BUDGETS.conversion?.vmGpu ?? 2);

export interface ProbeResult { score: number; mppms: number; tookMs: number }

const VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}';
// Mixed ALU and texture work, closer to a lit frame than a pure FMA loop.
const FS = `#version 300 es
precision highp float; uniform sampler2D t; uniform int n; uniform float k; out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy/1024.; vec4 a=texture(t,uv*3.)+vec4(uv,uv.yx), b=a.wzyx+.2, c=texture(t,uv.yx*1.7)*.5, d=b*.3;
  for(int i=0;i<n;i++){
    a=a*k+.11; b=b*k+d.yzwx*.25; c=c*k+.07; d=d*k+a.wxyz*.25;
  }
  a+=texture(t,uv*2.+a.xy);o=(a+b+c+d)*.01;
}`;

export function createProbeContext(): WebGL2RenderingContext | null {
  try {
    const attrs: WebGLContextAttributes = { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
    if (typeof OffscreenCanvas !== 'undefined') {
      let gl: WebGL2RenderingContext | null = null;
      try { gl = new OffscreenCanvas(8, 8).getContext('webgl2', attrs) as WebGL2RenderingContext | null; } catch { /* try a canvas */ }
      if (gl) return gl;
    }
    return typeof document !== 'undefined' ? document.createElement('canvas').getContext('webgl2', attrs) : null;
  } catch { return null; }
}

export function readRenderer(gl: WebGL2RenderingContext | WebGLRenderingContext): { renderer: string; vendor: string } {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  const vendor = String((ext && gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)) || gl.getParameter(gl.VENDOR) || '');
  return { renderer, vendor };
}

export const releaseContext = (gl: WebGL2RenderingContext) => { try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ignore */ } };

/** Runs on a private context and mutates its state. Stops issuing work near `budgetMs`. */
export function runGpuProbe(gl: WebGL2RenderingContext, budgetMs = 100, now: () => number = () => performance.now()): ProbeResult | null {
  const t0 = now();
  const tex: WebGLTexture[] = [];
  let prog: WebGLProgram | null = null, fb: WebGLFramebuffer | null = null, vao: WebGLVertexArrayObject | null = null;
  try {
    const hdr = !!gl.getExtension('EXT_color_buffer_float');
    prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const sh = gl.createShader(type)!; gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh); gl.deleteShader(sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'n'), 32);
    gl.uniform1f(gl.getUniformLocation(prog, 'k'), 0.6);
    gl.uniform1i(gl.getUniformLocation(prog, 't'), 0);
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);

    const noise = new Uint8Array(256 * 256 * 4);
    let x = 12345; for (let i = 0; i < noise.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; noise[i] = x >> 16; }
    const src = gl.createTexture()!; tex.push(src);
    gl.bindTexture(gl.TEXTURE_2D, src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

    const W = 1024, H = 1024, mpix = (W * H) / 1e6;
    const dst = gl.createTexture()!; tex.push(dst);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dst);
    gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, W, H);
    gl.activeTexture(gl.TEXTURE0);
    fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); // keeps tile GPUs from skipping passes
    const px8 = new Uint8Array(4), pxf = new Float32Array(4);
    const sync = () => (hdr ? gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pxf) : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px8));
    const run = (n: number) => { const s = now(); for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); sync(); return now() - s; };

    // Size the batch from a 1/16 viewport so slow GPUs stay inside the budget.
    gl.viewport(0, 0, W / 4, H / 4);
    run(1); run(1);
    const overhead = Math.min(run(0), run(0));
    const guess = Math.max(0.05, (run(8) - overhead) * 2);
    const side = guess > 6 ? W / 4 : W;
    const area = side / W;
    gl.viewport(0, 0, side, side);
    let perPass = guess * area * area;
    // Safari's clock ticks in whole milliseconds, so batches must be long enough to measure.
    const batch = (p: number) => Math.max(1, Math.min(2000, Math.round(16 / p)));
    let n = batch(perPass);
    let best = Infinity;
    const t1 = now();
    for (let i = 0; i < 10; i++) {
      // Always take a few batches, even when shader compilation used up the budget.
      if (i > 0 && (i > 2 || n * perPass > 40) && now() - t1 + n * perPass > budgetMs) break;
      const ms = run(n) - overhead;
      if (ms < 6 && n < 2000) { perPass = Math.max(0.004, Math.max(ms, 1) / n); n = Math.min(2000, Math.max(n * 2, batch(perPass))); continue; }
      if (ms > 0.2) { perPass = ms / n; best = Math.min(best, perPass); n = batch(perPass); }
    }
    if (Number.isFinite(best)) perPass = best;
    if (gl.isContextLost()) return null;
    const mppms = (mpix * area * area) / perPass;
    if (!Number.isFinite(mppms) || mppms <= 0) return null;
    return { score: mppms / PROBE_REF_MPPMS, mppms, tookMs: now() - t0 };
  } catch { return null; }
  finally {
    try { gl.deleteFramebuffer(fb); gl.deleteVertexArray(vao); gl.deleteProgram(prog); for (const t of tex) gl.deleteTexture(t); } catch { /* ignore */ }
  }
}

export function readDevice(gl: WebGL2RenderingContext | WebGLRenderingContext): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean; platform?: string } };
  return {
    ...readRenderer(gl),
    memoryGB: nav.deviceMemory, cores: nav.hardwareConcurrency || undefined,
    width: Math.max(innerWidth, (screen?.width ?? 0) * 0.9), height: Math.max(innerHeight, (screen?.height ?? 0) * 0.85), dpr: devicePixelRatio || 1,
    mobile: isMobileDevice(nav), webkit: isWebKit(nav), maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
  };
}
