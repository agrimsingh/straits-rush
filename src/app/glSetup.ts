import type * as THREE from 'three';
import { gpuHost } from '../core/gpuHost';
import type { GameParams } from '../core/params';
import { installQuietRepeats } from '../perf/quiet';

/** Shader diagnostics block on every program's first use, so production play skips them. */
export function wantsShaderCheck(P: Pick<GameParams, 'manual' | 'raw' | 'sandbox' | 'debug'>, dev = !!import.meta.env.DEV, automated = typeof navigator !== 'undefined' && navigator.webdriver === true) {
  const q = P.raw.get('shadercheck');
  if (q !== null) return !['0', 'false', 'off', 'no'].includes(q);
  // Test and capture scripts drive automated browsers and rely on these errors.
  return dev || automated || P.manual || P.sandbox !== undefined || P.debug.size > 0;
}

/** three asks the driver for these on first use unless it has set them itself. All default to 0. */
export function seedUnpackState(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext;
  for (const k of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_IMAGES]) r.state.pixelStorei(k, 0);
}

export function setupGl(r: THREE.WebGLRenderer, P: GameParams) {
  gpuHost.renderer = r;
  installQuietRepeats();
  r.debug.checkShaderErrors = wantsShaderCheck(P);
  seedUnpackState(r);
  r.capabilities.getMaxAnisotropy();
  const reset = r.resetState.bind(r);
  r.resetState = () => { reset(); seedUnpackState(r); };
}
