/** Connects FanMotion to the r2 relief renderer. `?fanmotion=0` keeps the renderer's own motion. */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { ACT_COUNT, ACT_MOTION } from './acts';
import { FanMotion, MAX_KARTS } from './drive';
import { withMotion } from './glsl';
import { buildRigs, type RigFigure, type RigView } from './rig';

export { motionHooks } from './drive';

export function createMotion(ctx: WorldContext, people: RigFigure[], views: RigView[], src: { vert: string; fpars: string; dpars: string; fmain: string }) {
  const q = ctx.params?.raw;
  if (q?.get('fanmotion') === '0') return null;
  let glsl: ReturnType<typeof withMotion>;
  try { glsl = withMotion(src.vert, src.fpars, src.dpars, src.fmain); } catch (err) { console.warn('[characters] relief motion unavailable', err); return null; }
  const motion = new FanMotion(people);
  motion.force = Number(q?.get('fanmotionForce') ?? -1);
  const karts = Array.from({ length: MAX_KARTS }, () => new THREE.Vector4());
  const tune = new THREE.Vector4(Number(q?.get('fanmotionGain') ?? 1), 0, 0, 0);
  const acts = Array.from({ length: ACT_COUNT }, (_, i) => { const a = ACT_MOTION[i]; return a ? new THREE.Vector4(a.loose, a.lean, a.follow, a.aside) : new THREE.Vector4(1, 0, 1, 0); });
  const rigs = buildRigs(people, views);
  const flags = Uint8Array.from(rigs, (r) => r.flags), codes = Float32Array.from(rigs, (r) => r.code);
  /** `cpu` false hands the per-figure work back to the renderer, to time what it costs. */
  const api = {
    glsl, motion, flags, codes, cpu: true,
    uniforms: { mKart: { value: karts }, mTune: { value: tune }, mAct: { value: acts } },
    begin(time: number, dt: number, cam: { x: number; z: number }) {
      motion.begin(time, Math.min(dt, 0.1));
      const race = ctx.race;
      if (race?.sim?.karts) {
        const ks = race.sim.karts, F = ks[race.focus];
        const add = (i: number, focus: boolean) => {
          const k = ks[i]!, p = focus ? race.pose?.(i)?.pos ?? k.pos : k.pos;
          karts[motion.count]!.set(p.x, p.z, k.vel.x, k.vel.z);
          motion.addKart(p.x, p.y, p.z, k.vel.x, k.vel.z, focus);
        };
        if (F) add(race.focus, true);
        // The two other karts nearest the camera.
        let a = -1, b = -1, da = 150 * 150, db = da;
        for (let i = 0; i < ks.length; i++) {
          const k = ks[i]!;
          if (i === race.focus || k.kind === 'ghost') continue;
          const d = (k.pos.x - cam.x) ** 2 + (k.pos.z - cam.z) ** 2;
          if (d < da) { b = a; db = da; a = i; da = d; } else if (d < db) { b = i; db = d; }
        }
        if (a >= 0) add(a, false);
        if (b >= 0) add(b, false);
      }
      tune.y = motion.count;
    },
  };
  (globalThis as any).__fanmotion = api;
  return api;
}
