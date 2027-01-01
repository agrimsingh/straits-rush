/** The helmsman of the rideable boat: one of the game's baked characters, posed at the wheel. */
import type { Object3D } from 'three';
import { DEFAULT_SET } from '../../../characters/runtime/config';
import { loadSet } from '../../../characters/runtime/loader';
import { createCharacter } from '../../../characters/runtime/single';
import type { WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { build, drift, keys, type ArmSpec, type Spec } from '../../crowds/people/motion/core';
import type { V3 } from '../../crowds/people/rig';
import { THROTTLE, WHEEL } from './cabin';

export interface Helmsman { triangles: number; update(t: number, lamps: number, dist: number): void; dispose(): void }

const LOOP = 24;
const GLANCES = [[0, 0.1], [0.2, 0.75], [0.32, 0.05], [0.55, -0.6], [0.66, 0], [0.85, 0.35]] as const;

/** Seated at the wheel, left hand on the rim and right on the throttle. Targets are relative to the floor under the hips. */
function helmPose(t: number, wheel: V3, knob: V3): Spec {
  const u = (t / LOOP) % 1, look = keys(u, GLANCES, 0.04), lag = keys(u - 0.015, GLANCES, 0.06);
  const br = Math.sin(t * 1.6), steer = 0.25 * drift(u, 3.1, 2), a = 2.5 + steer;
  const left: ArmSpec = { at: [wheel[0] + Math.cos(a) * 0.16, wheel[1] + Math.sin(a) * 0.16, wheel[2] + 0.01], pole: [0.45, -1, 0.3], aim: [[-0.3, 0.5, -1], [-1, -0.2, 0], 0.7], world: true, curl: 1 };
  const right: ArmSpec = { at: [knob[0], knob[1] + 0.02, knob[2] + 0.02], pole: [0.5, -1, 0.4], aim: [[-0.2, -0.3, -1], [-0.3, -1, 0], 0.7], world: true, curl: 1 };
  return {
    root: [0, 0.635, 0.03], pelvis: [-0.12, 0, 0],
    spine: [0.16 + 0.012 * br, 0.08 * lag, 0], chest: [0.12 - 0.015 * br, 0.14 * lag, 0],
    look: [0.08 + 0.05 * drift(u, 7.7), look, 0], neck: 0.08,
    arms: [left, right],
    feet: [{ x: -0.13, f: 0.4, yaw: 0.15, pole: [-0.25, 1, -0.6] }, { x: 0.15, f: 0.36, yaw: -0.2, pole: [0.3, 1, -0.6] }],
  };
}

/** Null when the character set is missing or switched off. */
export async function createHelmsman(ctx: WorldContext, parent: Object3D, x: number, y: number, z: number): Promise<Helmsman | null> {
  const name = ctx.params?.raw?.get('charset') ?? DEFAULT_SET;
  if (!name || name === '0' || name === 'off' || name === 'none') return null;
  const set = await loadSet(name);
  if (!set) return null;
  const men = set.set.characters.filter((c) => c.sex === 'm' && c.age !== 'child' && !c.tags?.includes('avatar'));
  const def = men.find((c) => c.id === 'casual_m') ?? men.find((c) => c.recolor) ?? men[0];
  if (!def) return null;
  const low = ctx.quality && budgetTier(ctx.quality) === 'low';
  const c = await createCharacter(ctx, { set, id: def.id, lods: low ? ['mid'] : ['near', 'mid'], tints: { top: '#e8b818', bottom: '#2a2e38' }, bank: false, contactShadow: false, textureSize: 1024 });
  if (!c) return null;
  c.object.name = 'bumboat-helmsman';
  c.setTransform(x, y, z, 0); c.setWetness(0); c.drive.curlL = 0.8; c.drive.curlR = 0.8;
  parent.add(c.object);
  const rel = (p: readonly number[]): V3 => [p[0] - x, p[1] - y, p[2] - z];
  const wheel = rel(WHEEL), knob = rel(THROTTLE), light = { indoor: 0, skyVis: 0.8, r: 0, g: 0, b: 0 };
  let last = -1, far = false;
  return {
    get triangles() { return c.triangles; },
    update(t, lamps, dist) {
      c.object.visible = dist < 120;
      if (!c.object.visible) return;
      if ((dist > 30) !== far) { far = !far; c.setLod(far || low ? 'mid' : 'near'); last = -1; }
      const dt = t - last;
      if (last >= 0 && dt >= 0 && dt < 1 / 30) return;
      light.r = 0.3 * lamps; light.g = 0.27 * lamps; light.b = 0.24 * lamps;
      c.setLight(light);
      c.setPose(build(helmPose(t, wheel, knob)));
      c.update(last < 0 || dt < 0 ? 0 : Math.min(dt, 0.1));
      last = t;
    },
    dispose() { c.dispose(); },
  };
}
