import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BAY_LIT, BAY_PARS, BAY_UNIFORMS } from './baynight';
import { SL_CODE, SL_LIT, SL_PARS } from './sail-light';
import { MAT_CODE, MAT_LIT, MAT_PARS, MAT_READY, MAT_UNIFORMS } from './sail-mat';
import { SGN_CODE, SGN_PARS } from './sail-geo-night';

/** What a surface does after dusk. */
export const NIGHT = { body: 0, low: 5 } as const;

export const uber = extendUber({
  id: 'the-sail-night',
  uniforms: MAT_READY ? { ...BAY_UNIFORMS, ...MAT_UNIFORMS } : BAY_UNIFORMS,
  pars: BAY_PARS + SL_PARS + SGN_PARS + (MAT_READY ? MAT_PARS : ''),
  code: /* glsl */`
  bayK = bayOn();
  if (bayK > 0.0 && lmU0.x < 5.5) {
    int k = int(lmU0.x + 0.5);
    float high = smoothstep(18.0, 40.0, vLmWorld.y - 4.0);
    bayBody = mix(1.0, uBayB.z, high);
    bayKeep = k == 5 ? 1.6 : 1.0 - high;
  }` + SL_CODE + SGN_CODE + (MAT_READY ? MAT_CODE : ''),
  lit: BAY_LIT + SL_LIT + (MAT_READY ? MAT_LIT : ''),
});

export const nightSurface = (s: SurfaceSpec, kind: number = NIGHT.body, k = 1): Surface =>
  surface({ ...s, uber, params: [kind, k], ...(s.glow && s.glow.mode !== 'windows' ? { wearClass: false as const } : {}) });
