import * as THREE from 'three';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { env, setSlot, sharedSlotData, slotIndex, type RenderSystem } from '../../../../render/lighting/shared';

const S_FILL = slotIndex('lighting', 0);
const ss = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;

/** Contrast from the bounded fit: 1.2 by day, 1.0 at dusk, 1.1 at night. */
export const GRADE = { day: 1.2, late: 1.2, dusk: 1.0, night: 1.1, lateEv: 0.35, sun: 2.1, fill: 1.1, warm: 0.9, sat: 0.9, temp: -0.9 };

/**
 * Rebalances the existing sun and fill and sets the fitted contrast. No shader slots are borrowed:
 * the sun light and its own fill slot are scaled after the sun system has written them.
 */
export function attachGrade(pipe: Pipeline, near: () => number): () => void {
  const sun = pipe.systems.find((s) => s.name === 'sun') as (RenderSystem & { light: THREE.DirectionalLight }) | undefined;
  const post = pipe.post as (Pipeline['post'] & { getOptions?(): { contrast: number; exposureBias: number; saturation: number; temperature: number } }) | null;
  const was = post?.getOptions?.();
  const d = sharedSlotData();
  let lastC = -1, lastE = -1, baseI = 0, setI = -1;
  const baseC = new THREE.Color(), setC = new THREE.Color(-1, 0, 0);
  const sys: RenderSystem = {
    name: 'lookdev-stretch-meadows', init() {}, update() {},
    preRender() {
      const k = near(), y = env.sunDir.y;
      const clear = 1 - ss(Math.max(env.overcast, env.rain), 0.15, 0.75);
      const up = ss(y, 0.0, 0.08) * clear, late = up * (1 - ss(y, 0.2, 0.45));
      if (sun) {
        // preRender may run twice for one update, so scale from what the sun system last wrote.
        const L = sun.light;
        if (L.intensity !== setI) baseI = L.intensity;
        if (!L.color.equals(setC)) baseC.copy(L.color);
        L.intensity = setI = baseI * mix(1, GRADE.sun, late * k);
        L.color.copy(baseC);
        // Pull the deep orange of the low sun part way toward the paler gold in photographs.
        const c = sun.light.color, l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, w = GRADE.warm * late * k;
        c.setRGB(mix(c.r, l * 1.05, w), mix(c.g, l * 1.0, w), mix(c.b, l * 0.93, w)); setC.copy(c);
        const o = S_FILL * 4, f = mix(1, GRADE.fill, late * k);
        setSlot(S_FILL, d[o] * f, d[o + 1] * f, d[o + 2], d[o + 3]);
      }
      if (post && was) {
        const dayC = mix(GRADE.late, GRADE.day, ss(y, 0.2, 0.45));
        const darkC = mix(GRADE.dusk, GRADE.night, ss(-y, 0.1, 0.2));
        const c = Math.round(mix(was.contrast, mix(darkC, dayC, ss(y, 0.0, 0.1)), k) * 50) / 50;
        const e = Math.round((was.exposureBias + GRADE.lateEv * late * k) * 20) / 20;
        if (c !== lastC || e !== lastE) { post.setOptions?.({ contrast: c, exposureBias: e, saturation: mix(was.saturation, GRADE.sat, late * k), temperature: was.temperature + GRADE.temp * late * k }); lastC = c; lastE = e; }
      }
    },
  };
  pipe.systems.push(sys);
  return () => {
    const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1);
    if (sun && sun.light.intensity === setI) { sun.light.intensity = baseI; sun.light.color.copy(baseC); }
    if (was) post?.setOptions?.({ contrast: was.contrast, exposureBias: was.exposureBias, saturation: was.saturation, temperature: was.temperature });
  };
}
