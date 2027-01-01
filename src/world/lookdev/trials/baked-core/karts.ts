// The daytime camera deepens shade on the road only, which leaves karts standing in it looking sunlit.
// Inside a run, karts in shade give up part of their fill light to match. The renderer's shared
// response for objects in shade does the same everywhere, so this one stands down while that is on.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { env, extendMaterial } from '../../../../render/lighting/shared';
import { shadeFillOn } from '../../../../render/lighting/sun/shadeFill';
import { conditionWeights } from '../../../../render/lighting/step/camera/profiles';
import { cameraStep } from '../../../../render/lighting/step/camera';
import type { VehicleService } from '../../../../vehicles/core/types';

const N = 8;
const slots = Array.from({ length: N }, () => new THREE.Vector4());
const count = { value: 0 };

const PARS = /* glsl */ `
uniform vec4 bkKart[${N}]; uniform int bkN;
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0 && defined(SR_LIT)
float bkVis(vec3 wp) {
  SunLightShadow L = sunLightShadows[0];
  if (L.shadowIntensity <= 0.0) return 1.0;
  for (int i = 0; i < 3; i++) {
    vec3 p = (sunShadowMatrix[i] * vec4(wp, 1.0)).xyz;
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25));
    if (max(q.x, q.y) < 0.235 && p.z > 0.0 && p.z < 1.0) return mix(1.0, texture(sunShadowMap[0], p), L.shadowIntensity);
  }
  return 1.0;
}
#endif
`;

const BODY = /* glsl */ `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0 && defined(SR_LIT)
for (int i = 0; i < ${N}; i++) {
  if (i >= bkN) break;
  vec4 K = bkKart[i]; vec3 o = srWorld - K.xyz;
  if (dot(o.xz, o.xz) < 4.0 && o.y > -0.6 && o.y < 2.6) {
    // Look past the kart itself, over a patch wide enough that dapples don't flicker.
    vec3 c = K.xyz + vec3(0.0, 0.8, 0.0) + srLightDir * 3.0;
    vec3 a = normalize(cross(srLightDir, vec3(0.0, 1.0, 0.001))) * 1.1, b = cross(a, srLightDir);
    float v = (bkVis(c) + bkVis(c + a) + bkVis(c - a) + bkVis(c + b) + bkVis(c - b)) * 0.2;
    float k = mix(K.w, 1.0, v);
    vec3 fill = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
    #ifdef USE_CLEARCOAT
    fill += clearcoatSpecularIndirect;
    #endif
    outgoingLight = max(outgoingLight - fill * (1.0 - k), outgoingLight * 0.25);
    break;
  }
}
#endif
`;

const patched = new WeakSet<THREE.Material>();
function patch(m: THREE.Material) {
  if (patched.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.blending !== THREE.NormalBlending) return false;
  patched.add(m);
  extendMaterial(m, {
    id: 'baked-kart-shade', order: 500, uniforms: { bkKart: { value: slots }, bkN: count },
    apply(s) {
      if (!s.fragmentShader.includes('#include <opaque_fragment>') || !s.fragmentShader.includes('#include <lights_pars_begin>')) return;
      s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + PARS)
        .replace('#include <opaque_fragment>', BODY + '\n#include <opaque_fragment>');
    },
  });
  return true;
}

type Zone = { keep: number; weight(x: number, y: number, z: number): number };
const zones = new Set<Zone>();
let stamp = -1, scan = 0;

function scanKarts(svc: VehicleService) {
  for (const v of svc.views) v?.root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) patch(x);
  });
}

/** Dim karts in shade inside `weight`'s area. Returns the per-frame tick and the release. */
export function shadeKarts(ctx: WorldContext, race: RaceSession, keep: number, weight: Zone['weight']) {
  if (shadeFillOn) return { tick(_cam: THREE.Camera) {}, release() {} };
  const z: Zone = { keep, weight };
  zones.add(z);
  const svc = ctx.services.get('vehicles') as VehicleService | undefined;
  if (svc) scanKarts(svc);
  return {
    tick(cam: THREE.Camera) {
      const now = ctx.renderer.info.render.frame;
      if (now === stamp) return;
      stamp = now;
      const V = ctx.services.get('vehicles') as VehicleService | undefined;
      count.value = 0;
      if (!V || !cameraStep.enabled || !cameraStep.ground) return;
      if (++scan % 30 === 0) scanKarts(V);
      const gloom = Math.max(env.overcast ?? 0, env.rain ?? 0, ((env.cloudCover ?? 0) - 0.1) * 1.2);
      const clear = conditionWeights(env.sunDir.y, gloom).clear * Math.min(1, cameraStep.strength);
      if (clear < 0.02) return;
      const n = race.sim.karts.length;
      for (let j = 0; j < n && count.value < N; j++) {
        const v = V.views[(race.focus + j) % n];
        if (!v?.root.visible) continue;
        const p = v.root.position;
        if (p.distanceToSquared(cam.position) > 120 * 120) continue;
        let k = 1;
        for (const q of zones) k = Math.min(k, 1 - (1 - q.keep) * q.weight(p.x, p.y, p.z) * clear);
        if (k < 0.995) slots[count.value++]!.set(p.x, p.y, p.z, k);
      }
    },
    release() { zones.delete(z); if (!zones.size) count.value = 0; },
  };
}
