import * as THREE from 'three';
import { CITY_DIRECT } from '../../../render/lighting/city/glsl';
import { MOVING_BASE, MOVING_SLOTS, STRIDE } from '../../../render/lighting/city/layout';

const FETCH = `int id = int(idf) * ${STRIDE};`;
const POOL = 'if (SRC_MISC.x > 0.5) {';
const FAR = 'if (nearW < 1.0 && SRC_FAR.w > 0.0';
const BACK = 'if (NoL < -0.2) continue;';
const FRONT = 'if (NoL <= 0.0) continue;';

/** The city light loop reduced to headlights and effects, for surfaces that carry their own baked light. */
export function movingLoop(gain?: string, streaks = true): string | null {
  if (![FETCH, POOL, FAR].every((a) => CITY_DIRECT.includes(a))) return null;
  let m = CITY_DIRECT.replace(FETCH, `if (idf < ${MOVING_BASE}.0 || idf >= ${MOVING_BASE + MOVING_SLOTS}.0) continue;\n      ${FETCH}`)
    .replace(POOL, 'if (false) {').replace(FAR, 'if (false && SRC_FAR.w > 0.0');
  if (gain) m = m.replace('vec3 rad = B.rgb * att;', `vec3 rad = B.rgb * att * ${gain};`);
  return streaks ? m : m.replace('if (gloss > 0.0) {', 'if (false) {');
}

/** The full city light loop with the wide wrap foliage uses, wherever `leaf` holds. */
export function leafLoop(leaf: string) {
  return CITY_DIRECT.replace(BACK, `if (!(${leaf}) && NoL < -0.2) continue;`).replace(FRONT, `if (${leaf}) NoL = 0.35 + 0.6 * saturate(NoL * 0.6 + 0.4);\n        ${FRONT}`);
}

/** Soften the kart headlights that high tiers evaluate outside the city loop. */
export const beamGain = (src: string, gain: string) => `#define SR_BEAM_GAIN ${gain}\n${src}`;

/** `lights_fragment_begin` with its city loop swapped, or null when the loop is not installed. */
export function withLoop(loop: string | null) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  return loop && chunk.includes(CITY_DIRECT) ? chunk.replace(CITY_DIRECT, () => loop) : null;
}
