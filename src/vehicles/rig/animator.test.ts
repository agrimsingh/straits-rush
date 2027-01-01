import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RACERS, racerInfo } from '../core/catalog';
import { Drive } from '../core/drive';
import { FIT } from '../core/fit';
import { gripPoint, rigPose } from '../core/ik';
import { chain, createRig } from '../core/rig';
import type { Lod, RacerInstance, Rig } from '../core/types';
import { EMOTES, motionSignals, type RigStyle } from './animator';
import { G, GESTURES, GESTURES_BY_EMOTE, ROSTER_GESTURES } from './gestures';
import { createAnimator } from './index';
import * as P from './pose';

const AX = new THREE.Vector3(...FIT.wheelAxis);
function make(style: RigStyle = {}, extras = false, id = 'nadia') {
  const rig = createRig(extras ? [
    ...chain('tail', 'hips', FIT.tailPath), ...chain('antenna', 'head', [[0.05, 1.1, 0.2]]), ...chain('cloth', 'neck', [[0, 0.85, 0.25], [0, 0.8, 0.3]]),
    ...['jaw', 'lidL', 'lidR', 'eyeL', 'eyeR', 'earL', 'earR0', 'clawL', 'spinDrum', 'spreadThing', 'membraneL', 'stalkR', 'custom'].map((name) => ({ name, parent: 'head', pos: [0, 1, 0.1] as const })),
    { name: 'fingersR', parent: 'handR', pos: [0.2, 0.62, -0.25] as const },
    { name: 'twistR', parent: 'foreArmR', pos: [0.22, 0.57, -0.08] as const },
    { name: 'shoulderHelperR', parent: 'clavicleR', pos: [0.185, 0.77, 0.18] as const },
  ] : []);
  if (extras) rig.extra.lidR.userData.rig = { scale: [1, 4, 1] };
  const g = new THREE.Group(); g.position.set(5, 1, 3); g.rotation.y = 1;
  g.add(rig.root);
  const inst: RacerInstance = { object: g, rig, style, setLod() {} };
  const a = createAnimator(inst, racerInfo(id)!);
  const d = new Drive(3);
  const run = (sec: number, each?: () => void) => { for (let i = 0; i < Math.round(sec * 60); i++) { d.step(1 / 60); a.update(1 / 60, d.s); each?.(); } g.updateMatrixWorld(true); };
  return { rig, a, d, g, run };
}
const pos = (r: Rig, n: keyof Rig['bones']) => rigPose(r, r.bones[n], new THREE.Vector3());
const gripErr = (r: Rig, turn: number, side: 'L' | 'R') => {
  const k = side === 'L' ? -1 : 1, p = new THREE.Vector3(), q = new THREE.Quaternion();
  rigPose(r, r.bones[`hand${side}`], p, q);
  const off = new THREE.Vector3(...FIT[side === 'L' ? 'gripL' : 'gripR']).sub(r.bind[`hand${side}`]).applyQuaternion(q).add(p);
  return off.distanceTo(gripPoint(k, turn, new THREE.Vector3()));
};

describe('racer animator', () => {
  it('names only known gestures', () => {
    for (const l of Object.values(GESTURES_BY_EMOTE)) for (const n of l) expect(GESTURES[n], n).toBeDefined();
    for (const r of Object.values(ROSTER_GESTURES)) for (const n of Object.values(r)) expect(GESTURES[n!], n).toBeDefined();
  });

  it('keeps hands on the wheel and feet planted', () => {
    const worst: string[] = [];
    for (const mode of ['ground', 'air', 'glide', 'water', 'rail', 'wait'] as const) for (const steer of [-1, 0, 1]) for (const boost of [0, 1]) {
      const { rig, d, run } = make();
      Object.assign(d.input, { speed: 26, steer, yawRate: steer, drifting: mode === 'ground' && steer !== 0, driftDir: steer, driftLevel: 3, boosting: !!boost, mode: mode === 'wait' ? 'ground' : mode, airborne: mode === 'air' || mode === 'glide', waiting: mode === 'wait' });
      run(1.2);
      d.land(14); run(0.12);
      for (const s of ['L', 'R'] as const) {
        const e = gripErr(rig, d.s.wheelTurn, s);
        if (e > 0.012) worst.push(`${mode} ${steer} ${boost} ${s} ${e.toFixed(3)}`);
        expect(pos(rig, `foot${s}`).distanceTo(rig.bind[`foot${s}`])).toBeLessThan(0.005);
      }
    }
    expect(worst).toEqual([]);
  });

  it('every gesture is finite and continuous', () => {
    const g = new G(), a = new Float64Array(P.NPOSE), b = new Float64Array(P.NPOSE), bad: string[] = [];
    g.p = b;
    for (const [name, def] of Object.entries(GESTURES)) {
      for (let i = 0; i < 60 * 11; i++) {
        const t = i / 60;
        P.clearPose(b); def.fn(g, { t, dir: 1, seed: 0, wide: false });
        for (let c = 0; c < P.NPOSE; c++) if (!Number.isFinite(b[c])) throw new Error(`${name} ch ${c}`);
        if (def.len && t >= def.len) break;
        if (i) for (const o of [P.ARML, P.ARMR]) {
          const jump = Math.hypot(a[o + 1] - b[o + 1], a[o + 2] - b[o + 2], a[o + 3] - b[o + 3]);
          if (Math.abs(a[o] - b[o]) > 0.3 || (a[o] > 0.05 && b[o] > 0.05 && jump > (def.len ? 0.2 : 0.12))) { bad.push(`${name}@${t.toFixed(2)}`); i = 1e9; break; }
        }
        if (def.len && t > def.len - 0.02 && (b[P.ARML] > 0.1 || b[P.ARMR] > 0.1)) bad.push(name + ' ends raised');
        a.set(b);
      }
    }
    expect(bad).toEqual([]);
  });

  it('transitions between emotes without popping', () => {
    for (const r of RACERS) {
      const { rig, d, g, run } = make({}, false, r.id);
      let last = new THREE.Vector3(), worst = 0, first = true;
      const check = () => {
        g.updateMatrixWorld(true);
        const p = pos(rig, 'handR');
        if (!first) worst = Math.max(worst, p.distanceTo(last));
        last = p; first = false;
      };
      run(0.2, check);
      for (const e of ['cheer', 'win', 'hit', 'none', 'lose', 'select', 'cheer', 'none'] as const) { d.trigger('none'); d.trigger(e); run(0.45, check); }
      expect(worst, r.id).toBeLessThan(0.16);
      for (const e of ['throw', 'trick', 'throwBack', 'cheer', 'none'] as const) { d.trigger('none'); d.trigger(e); run(0.3, check); }
      expect(worst, r.id).toBeLessThan(0.17);
    }
  });

  it('runs all kinds, LODs and extra bones deterministically', () => {
    for (const kind of ['biped', 'rigid', 'wide'] as const) for (const lod of [0, 1, 2] as Lod[]) {
      const snap = () => {
        const { rig, d, run, a } = make({ kind, hunch: 0.1, tempo: 1.3 }, true);
        d.s.lod = lod; d.s.focus = false; rig.extra.custom.quaternion.setFromAxisAngle(AX, 0.3);
        d.input.speed = 20; d.input.steer = 0.5;
        for (const e of EMOTES) { rig.bones.spine.rotation.x += 1; rig.bones.hips.position.y += 1; d.trigger(e); run(0.1); a.update(0.1, d.s); }
        run(0.05);
        for (const b of rig.list) expect(Number.isFinite(b.matrixWorld.elements[13] + b.quaternion.w), b.name).toBe(true);
        expect(rig.extra.custom.quaternion.angleTo(new THREE.Quaternion())).toBeCloseTo(0.3, 4);
        expect(Math.abs(rig.bones.hips.position.y)).toBeLessThan(0.5);
        expect(motionSignals(rig)).toBeDefined();
        return rig.bones.head.quaternion.toArray();
      };
      expect(snap()).toEqual(snap());
    }
  });
});
