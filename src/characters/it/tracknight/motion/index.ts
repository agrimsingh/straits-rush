/**
 * Skeletal motion for every 3D spectator of a lap. Each body's loops are baked once;
 * a small GPU pass plays and varies them per person.
 */
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { bake, CHANNELS, CHEERS, FRAMES, lean, leanArms, LEVELS, roams, type Lean } from './clips';
import { ACROSS, BLOCK, KARTS, ROWS } from './glsl';
import { lively, type Act, type Body } from './skeleton';

export { PM_APPLY_GLSL } from './glsl';
export { bake, lean, leanArms, type Lean } from './clips';
export { ACTS, body, keepLively, legacySpec, riggedBody, skinFitted, skinRigged, type Act, type Body, type SkeletonSpec, type SkinMesh } from './skeleton';
export { CrowdPoses, faceOf } from './crowd';

const W = ACROSS * BLOCK;
/** Distances from shoulder down to ledge that barrier loops are baked for. */
const GAPS = [0.22, 0.35, 0.48], STEP = 0.13;

/** What a ledge is like. */
export type LedgeKind = 'wall' | 'rail' | 'deep';

interface Clip { C: Float32Array; variants: number; act: Act; style: number; lean?: Lean; leans?: number[]; carry?: Record<string, number> }
const raised = (a: Act) => a === 'cheer' || a === 'fist' || a === 'wave';

export class MotionBank {
  readonly uniforms = {
    pmTex: { value: null as THREE.DataTexture | null },
    pmTime: { value: new THREE.Vector4(0, 1 / W, 1, -1) },
    pmLively: { value: 0.6 },
    pmKart: { value: Array.from({ length: KARTS }, () => new THREE.Vector4(1e6, 1e6, 0, 0)) },
  };
  readonly bodies: Body[] = [];
  private clips: Clip[] = [];
  private shared = new Map<string, number[]>();
  private next = 0;

  private push(S: Body, c: Clip) { this.bodies.push(S); return this.clips.push(c) - 1; }

  /**
   * Bakes one body's loops and returns its motion id. Skin the finest mesh first. Bodies with equal skeletons may share an id.
   * `barrier` also bakes loops for resting arms on a barrier.
   */
  add(S: Body, seed = (this.next * 0.618 + 0.21) % 1, variants = S.act === 'bob' || S.act === 'film' && !roams(S) ? 1 : roams(S) ? 5 : raised(S.act) ? 3 : 2, barrier = true): number {
    const id = this.bodies.length, first = (this.next++ * 3) % CHEERS, free = roams(S);
    for (let v = 0; v < variants; v++) {
      // Wearers of one free-armed body do different things.
      let act: Act = S.act;
      if (free && v > 0) {
        const alt: Act[] = S.senior ? ['wave', 'clap', 'fist'] : S.seated ? ['cheer', 'clap', 'wave', 'fist'] : ['clap', 'wave', 'cheer', 'fist', 'clap', 'cheer'];
        act = alt[(v + first) % alt.length]!;
      }
      const style = (first + v * 3 + (v >> 2)) % CHEERS, sd = (seed + v * 0.377) % 1;
      this.push(S, { C: bake(S, sd, style, v, act !== S.act ? act : undefined), variants: v ? 1 : variants, act, style });
    }
    if (free && !S.rigged && !S.seated) {
      const carry: Record<string, number> = (this.clips[id]!.carry = {});
      for (const act of ['snap', 'stick'] as Act[]) carry[act] = this.push(S, { C: bake(S, (seed + 0.53) % 1, first + 1, 1, act), variants: 1, act, style: first });
    }
    const can = leanArms(S), same = S.rigged ? `rig${S.senior}` : '';
    if (barrier && same && this.shared.has(same)) this.clips[id]!.leans = this.shared.get(same);
    else if (barrier && (can[0] || can[1])) {
      const leans: number[] = (this.clips[id]!.leans = []);
      if (same) this.shared.set(same, leans);
      const both = can[0] && can[1];
      GAPS.forEach((gap, g) => (both ? [g === 2 ? 1 : 0, 3, 2] : [2]).forEach((kind) => {
        const sd = (seed + g * 0.29 + kind * 0.41) % 1, style = (first + g + kind) % 3;
        const act: Act = !free ? S.act : kind === 0 && (g + first) % 3 === 0 ? 'cheer' : (g + first + kind) % 3 || S.senior ? 'wave' : 'fist';
        const L = lean(S, kind, gap, sd, act);
        leans.push(this.push(S, { C: bake(S, sd, style, 0, undefined, L), variants: 1, act, style, lean: L }));
      }));
    }
    return id;
  }

  /** The loop in which body `id` holds something up in its first hand, or -1. */
  carry(id: number, act: string) { return this.clips[id]?.carry?.[act] ?? -1; }
  variants(id: number) { return this.clips[id]?.variants ?? 1; }
  /** A key shared by clips that look alike from a distance. */
  look(id: number) { const c = this.clips[id]; return !c ? 0 : c.act === 'cheer' ? c.style : 10 + ['fist', 'wave', 'clap', 'film', 'bob'].indexOf(c.act) * 3 + (c.style % 3); }
  actOf(id: number) { return this.clips[id]?.act; }

  canLean(id: number) { return !!this.clips[id]?.leans; }

  /** The barrier loop of body `id` for a ledge `h` above its feet (body space), or null. `pick` 0..1 chooses the way of leaning. */
  leanFor(id: number, h: number, pick: number, kind: LedgeKind = 'wall'): { id: number; lean: Lean; lift: number } | null {
    const S = this.bodies[id], leans = this.clips[id]?.leans;
    if (!S || !leans) return null;
    const gap = S.chest.y - h;
    if (gap < 0.14 || gap > 0.56) return null;
    const g = Math.max(0, Math.min(GAPS.length - 1, Math.round((gap - GAPS[0]!) / STEP))), n = leans.length / GAPS.length;
    // Rails are gripped, deep tops take forearms.
    const two = kind === 'rail' ? 1 : kind === 'deep' ? 0 : pick * 7 % 1 < 0.7 ? 0 : 1;
    const k = leans[g * n + (n === 1 ? 0 : pick < 0.65 ? two : 2)]!;
    const L = this.clips[k]!.lean!;
    return { id: k, lean: L, lift: h - L.h };
  }

  /** Uploads everything added. */
  commit() {
    const H = Math.max(1, Math.ceil(this.bodies.length / ACROSS)) * ROWS, data = new Uint16Array(W * H * 4);
    const half = THREE.DataUtils.toHalfFloat;
    const put = (x: number, y: number, a: ArrayLike<number>, o = 0) => { for (let k = 0; k < 4; k++) data[(y * W + x) * 4 + k] = half(a[o + k]!); };
    this.bodies.forEach((S, id) => {
      const x0 = (id % ACROSS) * BLOCK, y0 = Math.floor(id / ACROSS) * ROWS, { C, act, lean: L, variants, style } = this.clips[id]!;
      for (let r = 0; r < CHANNELS * LEVELS; r++) for (let i = 0; i <= FRAMES; i++) put(x0 + i, y0 + r, C, (r * FRAMES + (i % FRAMES)) * 4);
      const y = y0 + CHANNELS * LEVELS, v = (p: THREE.Vector3, w = 0) => [p.x, p.y, p.z, w];
      put(x0, y, v(S.pelvis, Math.min(S.knee, S.pelvis.y - 0.1)));
      // Bodies fitted mid-cheer spend more of their time cheering.
      const bias = L ? (L.kind === 2 ? 0 : -0.6) : S.rigged ? 0.2 : lively(S.pose) ? 0.4 : act === 'bob' ? -0.3 : act === 'cheer' ? -0.1 : 0.1;
      put(x0 + 1, y, [S.seated ? 1 : 0, bias, act === 'film' ? 0.3 : 1, L ? 1 : 0]);
      put(x0 + 2, y, v(S.neck));
      const vary = !raised(act) || S.joined ? 0 : (act === 'cheer' && style === 4 ? 0.2 : 1) * (S.seated ? 0.6 : 1);
      put(x0 + 7, y, [variants, L ? 0 : S.rail ? 0.25 : act === 'film' ? 0.6 : 1, vary, 0]);
      const free = roams(S);
      S.arms.forEach((A, a) => {
        const R = L?.arms[a];
        // Only arms that go up are varied.
        const up = R ? R.lifts : free ? act === 'cheer' || this.lifted(C, S, a) : A.raised;
        put(x0 + 3 + a * 2, y, v(A.sh, R ? (R.lifts ? 2 : 1) : 0)); put(x0 + 4 + a * 2, y, v(A.el, L?.kind === 1 || L?.kind === 3 ? 0.5 : 0.7));
        put(x0 + 8 + a, y, v(A.wr, up && vary > 0 ? (free ? 1 : 0.7 * A.free) : 0));
      });
    });
    this.uniforms.pmTex.value?.dispose();
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    this.uniforms.pmTex.value = t;
    this.uniforms.pmTime.value.z = 1 / H;
  }

  private lifted(C: Float32Array, S: Body, a: number) {
    const A = S.arms[a]!, q = (ch: number) => new THREE.Quaternion().fromArray(C, (((LEVELS - 1) * CHANNELS + ch) * FRAMES + 5) * 4);
    const u = q(3 + a * 2), f = u.clone().multiply(q(4 + a * 2));
    return new THREE.Vector3().subVectors(A.wr, A.el).applyQuaternion(f).add(new THREE.Vector3().subVectors(A.el, A.sh).applyQuaternion(u)).y > 0;
  }

  /** Once per frame. Pass the race context to let karts stir the crowd. `force` >= 0 pins everyone's excitement. */
  update(time: number, ctx?: WorldContext, force = this.uniforms.pmTime.value.w) {
    this.uniforms.pmTime.value.x = time % 3600; this.uniforms.pmTime.value.w = force;
    const race = ctx?.race, K = this.uniforms.pmKart.value;
    if (!race?.sim?.karts) return;
    const ks = race.sim.karts, F = ks[race.focus];
    if (!F) return;
    const fp = race.pose?.(race.focus)?.pos ?? F.pos;
    K[0]!.set(fp.x, fp.z, F.vel.x, F.vel.z);
    // Fixed companions, so a change of nearest kart never jolts the crowd.
    for (let j = 1; j < KARTS; j++) {
      const k = ks.length > j ? ks[(race.focus + j) % ks.length] : undefined;
      if (k && k.kind !== 'ghost') K[j]!.set(k.pos.x, k.pos.z, k.vel.x, k.vel.z); else K[j]!.set(1e6, 1e6, 0, 0);
    }
  }

  dispose() { this.uniforms.pmTex.value?.dispose(); }
}
