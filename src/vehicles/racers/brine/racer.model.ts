import * as THREE from 'three';
import { FIT, type BoneName, type V3 } from '../../core/fit';
import { gripPoint, rigPose, setRigQuat, solveTwoBone } from '../../core/ik';
import { proxyRacer } from '../../core/proxies';
import { bindSkin, createRig } from '../../core/rig';
import type { BuildOpts, RacerInstance, RacerModelDef, Rig, VehicleEnv } from '../../core/types';
import { configureBone, motionSignals, type BoneOptions, type RigStyle } from '../../rig';
import { coatFill, loadCreature, trackCreature, type CreatureAsset } from '../_creature';

export const BRINE_ASSET = 'vehicles/racers/brine/brine.bin';
export const BRINE_STYLE: RigStyle = {
  kind: 'wide', energy: 0.85, tempo: 0.85, headTurn: 0.7,
  gestures: { select: 'clawClick', win: 'rock', hit: 'retract', cheer: 'smallFistPump', lose: 'sigh', trick: 'trickSpread' },
  handForward: [-0.679, 0.08, -0.729], handThumb: [0.732, 0.143, -0.666],
};

/** Joint positions and claw axes written by tools/vehicles/brine/build.py. */
export const extraOf = (h: object) => h as { overrides: Partial<Record<BoneName, V3>>; handForward: V3; handThumb: V3 };

const AX = new THREE.Vector3(...FIT.wheelAxis);
const q = new THREE.Quaternion(), qs = new THREE.Quaternion(), qw = new THREE.Quaternion(), qc = new THREE.Quaternion(), qa = new THREE.Quaternion();
const grip = new THREE.Vector3(), cur = new THREE.Vector3(), tgt = new THREE.Vector3(), sh = new THREE.Vector3(), el = new THREE.Vector3(), pole = new THREE.Vector3(), lift = new THREE.Vector3();
const ZERO = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), E = new THREE.Euler(), look = new THREE.Euler();

/** Recovers the animator's pose on frames it skips, so offsets never pile up. */
function restorer(rig: Rig, names: string[]) {
  const list = names.map((n) => { const b = rig.extra[n]; return { b, p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone(), wrote: new THREE.Quaternion(0, 0, 0, 0) }; });
  return {
    list,
    begin() {
      for (const e of list) {
        if (e.b.quaternion.equals(e.wrote)) { e.b.position.copy(e.p); e.b.quaternion.copy(e.q); e.b.scale.copy(e.s); }
        else { e.p.copy(e.b.position); e.q.copy(e.b.quaternion); e.s.copy(e.b.scale); }
      }
    },
    end() { for (const e of list) e.wrote.copy(e.b.quaternion); },
  };
}

/** Front face of the kit's seat back, including its side bolsters. */
export function seatBackZ(x: number, y: number): number {
  const { low, high } = FIT.seatBack, k = THREE.MathUtils.clamp((y - 0.35) / 0.45, 0, 1);
  const ax = Math.abs(x) / (0.24 * (1 - 0.3 * k ** 1.6));
  if (ax > 1 || y > 0.8) return Infinity;
  return low[2] + ((high[2] - low[2]) * (y - low[1])) / (high[1] - low[1]) - 0.1 * THREE.MathUtils.smoothstep(ax, 0.55, 1) * (1 - 0.5 * k);
}

const probes = new WeakMap<THREE.BufferGeometry, THREE.Vector3[]>();
/** The rearmost shell point in each cell of a coarse grid, relative to the chest. */
export function shellProbes(g: THREE.BufferGeometry, rig: Rig): THREE.Vector3[] {
  let out = probes.get(g);
  if (out) return out;
  const P = g.attributes.position, J = g.attributes.skinIndex, chest = rig.list.indexOf(rig.bones.chest);
  const cells = new Map<number, THREE.Vector3>();
  for (let i = 0; i < P.count; i++) {
    const z = P.getZ(i);
    if (z < 0.12 || J.getX(i) !== chest) continue;
    const x = P.getX(i), y = P.getY(i), key = Math.floor(x / 0.04) * 100 + Math.floor(y / 0.04);
    if ((cells.get(key)?.z ?? -1) < z) cells.set(key, new THREE.Vector3(x, y, z));
  }
  out = [...cells.values()].map((p) => p.sub(rig.bind.chest));
  probes.set(g, out);
  return out;
}

export function makeMotion(rig: Rig, shell: THREE.Vector3[] = []): NonNullable<RacerInstance['postAnimate']> {
  const sides = [-1, 1].map((k) => {
    const s = k < 0 ? 'L' : 'R';
    const get = (n: string) => rig.bind[n + s];
    const lever = get('hand').clone().sub(gripPoint(k as 1 | -1, 0, new THREE.Vector3()));
    const axis = get('hand').clone().sub(get('upperArm')).normalize();
    const bend = get('foreArm').clone().sub(get('upperArm'));
    bend.addScaledVector(axis, -bend.dot(axis)).normalize();
    const reach = get('upperArm').distanceTo(get('foreArm')) + get('foreArm').distanceTo(get('hand'));
    return { k: k as 1 | -1, s: s as 'L' | 'R', lever, reach, bend, held: new THREE.Vector3(), heldQ: new THREE.Quaternion(), foot: new THREE.Vector3(), footQ: new THREE.Quaternion(), leg: rig.extra['legA' + s], palp: rig.extra['palp' + s] };
  });
  const own = restorer(rig, ['stalkL', 'stalkR'].filter((n) => rig.extra[n]));
  let t = 0, sag = 0, perk = 0;

  return (dt, s) => {
    t += dt;
    const sig = motionSignals(rig);
    const far = (s.lod ?? 0) === 2;
    const k = 1 - Math.exp(-dt * 6);
    sag += (Math.max(sig?.sad ?? 0, 0.25 * s.boost) - sag) * k;
    perk += ((sig?.joy ?? 0) - perk) * k;
    rig.root.updateWorldMatrix(true, true);
    rigPose(rig, rig.bones.chest, cur, qc);

    // Slide forward off the seat back whenever a twist or lean would push the shell into it.
    let push = 0;
    for (const p of shell) { tgt.copy(p).applyQuaternion(qc).add(cur); push = Math.max(push, tgt.z + 0.006 - seatBackZ(tgt.x, tgt.y)); }
    push = Math.min(push, 0.06);
    if (push > 1e-4) {
      for (const A of sides) { rigPose(rig, rig.bones[`hand${A.s}`], A.held, A.heldQ); rigPose(rig, rig.bones[`foot${A.s}`], A.foot, A.footQ); }
      rig.bones.hips.position.z -= push;
      rig.bones.hips.updateMatrixWorld(true);
      for (const A of sides) {
        const th = rig.bones[`thigh${A.s}`], sn = rig.bones[`shin${A.s}`], ft = rig.bones[`foot${A.s}`];
        rigPose(rig, th, sh); rigPose(rig, sn, el);
        solveTwoBone(rig, th, sn, ft, A.foot, pole.subVectors(el, sh));
        setRigQuat(rig, ft, A.footQ);
        const up = rig.bones[`upperArm${A.s}`], fo = rig.bones[`foreArm${A.s}`], ha = rig.bones[`hand${A.s}`];
        rigPose(rig, up, sh); rigPose(rig, fo, el);
        A.held.z -= push * ((A.k < 0 ? sig?.handL : sig?.handR) ?? 0);
        solveTwoBone(rig, up, fo, ha, A.held, pole.subVectors(el, sh));
        setRigQuat(rig, ha, A.heldQ);
      }
    }

    for (const A of sides) {
      const free = (A.k < 0 ? sig?.handL : sig?.handR) ?? 0;
      // The claws are long, so they swivel about the grip and only partly roll with the wheel.
      const up = rig.bones[`upperArm${A.s}`], fo = rig.bones[`foreArm${A.s}`], ha = rig.bones[`hand${A.s}`];
      if (free >= 1 || (free > 0 && Math.abs(s.wheelTurn) <= 1e-3)) {
        // Hold raised claws clear of the coaming.
        rigPose(rig, ha, cur, qa);
        if (cur.y < 0.7) {
          rigPose(rig, up, sh); rigPose(rig, fo, el);
          tgt.copy(cur); tgt.y += (0.7 - cur.y) * 0.8 * free;
          solveTwoBone(rig, up, fo, ha, tgt, pole.subVectors(el, sh));
          setRigQuat(rig, ha, qa);
        }
      } else if (free < 1 && Math.abs(s.wheelTurn) > 1e-3) {
        qw.setFromAxisAngle(AX, s.wheelTurn);
        gripPoint(A.k, s.wheelTurn, grip);
        rigPose(rig, ha, cur, qa);
        rigPose(rig, up, sh); rigPose(rig, fo, el);
        qs.identity().slerp(qw, 0.35);
        tgt.copy(A.lever).applyQuaternion(qs).add(grip);
        // Slide the coxa a little when the wrist comes too close or too far.
        const dist = tgt.distanceTo(sh), want = THREE.MathUtils.clamp(dist, A.reach * 0.4, A.reach * 0.97);
        if (dist !== want) {
          lift.subVectors(sh, tgt).normalize().multiplyScalar(Math.sign(want - dist) * Math.min(0.08, Math.abs(dist - want)) * (1 - free));
          up.position.add(lift.applyQuaternion(q.copy(qc).invert()));
          up.updateMatrixWorld(true);
        }
        const w = 1 - free;
        tgt.lerpVectors(cur, tgt, w);
        q.slerpQuaternions(qa, qs, w);
        // Keep the elbow out and a little high so the arm clears the coaming.
        pole.subVectors(el, sh).normalize().lerp(A.bend, 0.5).add(lift.set(0, 0.3, 0));
        solveTwoBone(rig, up, fo, ha, tgt, pole);
        setRigQuat(rig, ha, q);
      }
      if (A.leg && !far) {
        const ph = t * (2 + 4 * perk) + A.k * 1.3;
        A.leg.quaternion.setFromAxisAngle(X, 0.04 * Math.sin(ph) * (0.5 + s.idle) + 0.12 * perk * Math.sin(ph * 2));
      }
      if (A.palp && !far) {
        const chat = Math.max(sig?.jaw ?? 0, 0.25 * Math.max(0, Math.sin(t * 0.7) - 0.6) * 2.5);
        A.palp.quaternion.setFromAxisAngle(Z, A.k * (0.03 + 0.12 * chat) * (0.6 + 0.4 * Math.sin(t * 13 + A.k)));
      }
    }
    if (far) return;
    own.begin();
    // Swivelling eyestalks stand in for head turns.
    rigPose(rig, rig.bones.head, ZERO, q);
    qa.copy(qc).invert().multiply(q);
    E.setFromQuaternion(qa, 'YXZ');
    own.list.forEach((e, i) => {
      const sd = e.b.name.endsWith('L') ? -1 : 1;
      const flick = Math.sin(t * 0.9 + i * 2.1) * 0.07 + Math.sin(t * 2.3 + i) * 0.02;
      const dip = (sig?.blink ?? 0) * 0.12 + sag * 0.3 - perk * 0.12;
      // Eyestalks swing further round toward a rival or threat.
      const aw = s.aware ? s.aware.focus * (1 - (sig?.weight ?? 0)) : 0, reach = 0.4 + 0.4 * aw;
      qa.setFromEuler(look.set(THREE.MathUtils.clamp(E.x * 0.6, -0.25, 0.25) - dip, THREE.MathUtils.clamp(E.y * (0.7 + 0.6 * aw), -reach, reach) + flick, -sd * sag * 0.25, 'YXZ'));
      e.b.quaternion.premultiply(qa);
    });
    own.end();
  };
}

export async function buildBrine(env: VehicleEnv, o: BuildOpts): Promise<RacerInstance> {
  // Headless builds have no renderer and cannot decode the baked textures.
  if (!env.renderer) return proxyRacer.build(env, o);
  let a: CreatureAsset;
  try {
    a = await loadCreature(env, BRINE_ASSET, !!o.rival || o.minLod > 0, o.minLod > 0);
  } catch (e) {
    if (env.studio) throw e;
    console.warn(`brine: ${(e as Error).message}; using proxy`);
    return proxyRacer.build(env, o);
  }
  const x = extraOf(a.header), rig = createRig(a.header.bones, x.overrides);
  for (const [n, opts] of Object.entries(a.header.rig)) configureBone(rig, n, opts as BoneOptions);
  const object = new THREE.Group();
  object.name = 'creature-brine';
  object.add(rig.root);
  const mesh = bindSkin(a.lods[o.minLod], a.material, rig);
  mesh.name = 'brine';
  object.add(mesh);
  trackCreature(env, mesh, BRINE_ASSET, a);
  return {
    object, rig, style: { ...BRINE_STYLE, handForward: x.handForward, handThumb: x.handThumb },
    portrait: { target: [0, 0.76, -0.04], distance: 1.9 },
    setLod(l) {
      mesh.geometry = a.lods[l] ?? a.lods[1];
      mesh.castShadow = l === 0;
      mesh.receiveShadow = l < 2;
    },
    ...(a.header.coat ? { update: coatFill(a) } : {}),
    postAnimate: makeMotion(rig, shellProbes(a.lods[o.minLod], rig)),
    dispose() { rig.skeleton.dispose(); },
  };
}

const def: RacerModelDef = { id: 'brine', build: buildBrine };
export default def;
