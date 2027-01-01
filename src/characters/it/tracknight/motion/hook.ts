/**
 * Skeletal motion for the trackside crowd. `?hostLean=0` keeps people off barriers.
 */
import type * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { CrowdBuffer } from '../../../../world/crowds/shared/contract';
import { askedRail, WANT, want } from '../../../trial/r2/cast';
import { bind } from './bind';
import { CrowdPoses, faceOf } from './crowd';
import { rnd, Roster, type Seen } from './front';
import { PM_APPLY_GLSL } from './glsl';
import { MotionBank } from './index';
import { body, skinFitted, type SkeletonSpec } from './skeleton';

export interface FitMesh { pos: Float32Array; count: number; index: Uint32Array; arm?: Float32Array }
export type MotionHook = ReturnType<typeof lapMotion>;

const CAP = 3072;

export default function lapMotion(ctx: WorldContext) {
  const bank = new MotionBank(), poses = new CrowdPoses(bank, CAP);
  const roster = new Roster(ctx, bank, ctx.params?.raw?.get('hostLean') !== '0');
  const W = globalThis as { __tracknightMotion?: unknown };
  W.__tracknightMotion = { bank, poses, roster };
  const rows: Seen[] = [], mood = new Float32Array(CAP);
  let dt = 0;

  const mesh = (M: FitMesh) => ({ pos: M.pos, stride: 3, count: M.count, index: M.index, arm: M.arm });
  const follow = (p: Seen, b: CrowdBuffer, i: number) => {
    const goal = Math.max(b.energy?.[i] ?? 0, want(b, i) === WANT.hot ? 1 : 0);
    p.live = p.live < 0 ? goal : p.live + Math.max(-dt * 0.8, Math.min(dt * 1.2, goal - p.live));
    return -1 - p.live;
  };

  return {
    id: 'tracknight', bank, roster,
    glsl: PM_APPLY_GLSL + '\nvoid hostMotion(vec4 skin, float slot, vec3 at, inout vec3 p, inout vec3 n) { vec3 d = at - cameraPosition; if (dot(d, d) > 2500.0) pmApplyFar(skin, slot, p, n); else pmApply(skin, slot, p, n); }\n',
    uniforms: poses.uniforms as Record<string, THREE.IUniform>,
    fit(spec: SkeletonSpec, M: FitMesh) {
      const S = body(spec), skin = bind(skinFitted(S, mesh(M)), M.pos, S);
      return { id: bank.add(S), skin };
    },
    /** Skin for another mesh of a body already fitted. */
    reskin: (id: number, M: FitMesh) => bind(skinFitted(bank.bodies[id]!, mesh(M), false), M.pos, bank.bodies[id]!),
    commit: () => bank.commit(),
    /** Once a frame. */
    tick(t: number, c: WorldContext, force = -1) { bank.update(t, c, force); },
    /** Starts a new list of people, `step` seconds after the last. */
    begin(step: number) {
      dt = Math.max(0, Math.min(0.25, step)); rows.length = 0;
      if (++roster.frame % 150 === 0) roster.prune(450);
    },
    /** Lists the person in slot `i` of `buf`. `yaw` 0 faces -Z, as `buf.heading` does. `hold` asks for a loop that keeps a held light up. `known` is what `seen` gave last time. */
    place(id: number, buf: CrowdBuffer, i: number, x: number, y: number, z: number, yaw: number, scale: number, hold = '', known: Seen | null = null) {
      if (rows.length >= CAP) return -1;
      const key = buf.uid[i]!;
      let p = known && !known.gone ? known : roster.people.get(key);
      if (p && (p.id !== id || p.hold !== hold || Math.abs(p.x - x) + Math.abs(p.z - z) > 0.3)) { roster.drop(p); p = undefined; }
      if (p) { if (!p.stand) { p.y = y; p.face = faceOf(yaw); } }
      else p = roster.add(key, id, rnd(key, 4), rnd(key, 8), x, y, z, faceOf(yaw), scale, askedRail(buf, i) ? 1 : 0.85, hold);
      const k = rows.length;
      rows.push(p); mood[k] = follow(p, buf, i); p.seen = roster.frame;
      return k;
    },
    seen: (k: number) => rows[k]!,
    /** Ends the list. `all` decides about every new person's barrier at once. */
    settle(all: boolean) {
      if (roster.pending) roster.settle(all ? Infinity : 0.6);
      poses.clear();
      for (let i = 0; i < rows.length; i++) {
        const p = rows[i]!, s = p.stand;
        if (s) poses.set(i, s.id, p.seed, p.x, p.y, p.z, p.face, p.keen, mood[i]!, s.lift, s.sx, s.sz, s.turn);
        else poses.set(i, p.clip, p.seed, p.x, p.y, p.z, p.face, p.keen, mood[i]!);
      }
    },
    solve() { poses.solve(ctx.renderer); },
    dispose() { poses.dispose(); bank.dispose(); delete W.__tracknightMotion; },
  };
}
