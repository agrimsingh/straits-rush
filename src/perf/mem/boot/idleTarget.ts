import type { WebGLRenderTarget, WebGLRenderer } from 'three';

/** Shrink a shared render target to a stand-in while nothing uses it. The texture object stays the same. */
export function fitTarget(t: WebGLRenderTarget, on: boolean, w: number, h: number, r?: WebGLRenderer | null) {
  const W = on ? w : 4, H = on ? h : 4;
  if (t.width === W && t.height === H) return;
  t.setSize(W, H);
  r?.initRenderTarget(t);
}
