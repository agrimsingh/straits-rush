import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../../../core/quality';
import { racerInfo } from '../../core/catalog';
import { Drive } from '../../core/drive';
import { FIT, SKELETON } from '../../core/fit';
import { rigPose } from '../../core/ik';
import { chain, createRig } from '../../core/rig';
import { createAnimator, motionSignals } from '../../rig';
import { boxHalve } from './downscale';
import { decodeLods, parseCreature } from './format';
import { startsHalf } from './index';
import { chirpAt, createCreatureMotion } from './motion';

const PY = readFileSync('tools/vehicles/creatures/ck/rig.py', 'utf8');
const nums = (s: string) => (s.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);

describe('creature pipeline', () => {
  it('mirrors the shared fit in the offline builder', () => {
    const grab = (k: string) => nums(new RegExp(`^${k} = (.*)$`, 'm').exec(PY)![1]);
    expect(grab('WHEEL_CENTER')).toEqual([...FIT.wheelCenter]);
    expect(grab('WHEEL_AXIS')).toEqual([...FIT.wheelAxis]);
    expect(grab('GRIP_R')).toEqual([...FIT.gripR]);
    expect(grab('TAIL_PATH')).toEqual(FIT.tailPath.flat());
    expect(grab('TAIL_PORT')).toEqual([FIT.tailPort.halfWidth, FIT.tailPort.low, FIT.tailPort.high]);
    for (const b of SKELETON) {
      const side = /R$/.test(b.name);
      if (/L$/.test(b.name) || b.name === 'root') continue;
      const re = side ? new RegExp(`'${b.name.slice(0, -1)}' \\+ s, [^,]+, f\\(([^)]*)\\)`) : new RegExp(`'${b.name}', '\\w+', \\(([^)]*)\\)`);
      expect(nums(re.exec(PY)![1]), b.name).toEqual([...b.pos]);
    }
  });

  it('halves textures for rivals', () => {
    expect(startsHalf({ studio: false, quality: QUALITY_PRESETS.high }, 1)).toBe(true);
    expect(startsHalf({ studio: false, quality: QUALITY_PRESETS.high }, 0)).toBe(false);
    expect(startsHalf({ studio: false, quality: QUALITY_PRESETS.medium }, 0)).toBe(true);
    expect(startsHalf({ studio: true, quality: QUALITY_PRESETS.medium }, 0)).toBe(false);
    const px = Uint8Array.from([200, 0, 0, 0, 100, 0, 0, 0, 200, 0, 0, 0, 100, 40, 0, 0]);
    expect([...boxHalve(px, 2)]).toEqual([150, 10, 0, 0]);
  });

  it('keeps the tail over the deck and lowers raised arms', () => {
    const rig = createRig([...chain('tail', 'hips', FIT.tailPath), { name: 'jaw', parent: 'head', pos: [0, 0.95, 0.1] }]);
    const g = new THREE.Group(); g.add(rig.root);
    const style = { gestures: { win: 'armsUp' } };
    const a = createAnimator({ object: g, rig, style, setLod() {} }, racerInfo('mika')!);
    const post = createCreatureMotion(rig, style, { tailSway: 0.05, chirps: { win: { at: 0, count: 20 } } }, {});
    const d = new Drive(3), p = new THREE.Vector3();
    Object.assign(d.input, { speed: 26, steer: 1, yawRate: 1, drifting: true, driftDir: 1, driftLevel: 3 });
    for (let i = 0; i < 30; i++) { d.step(1 / 60); a.update(1 / 60, d.s); }
    Object.assign(d.input, { steer: 0, yawRate: 0, drifting: false, driftDir: 0, driftLevel: 0 });
    d.trigger('win', 10);
    let sway = 0, top = 0;
    for (let i = 0; i < 180; i++) {
      d.step(1 / 60); a.update(1 / 60, d.s); post(1 / 60, d.s, motionSignals(rig)!); g.updateMatrixWorld(true);
      const root = rigPose(rig, rig.extra.tail0, new THREE.Vector3());
      sway = Math.max(sway, Math.abs(rigPose(rig, rig.extra.tail5, p).x - root.x));
      if (i > 90) top = Math.max(top, rigPose(rig, rig.bones.handR, p).y - rigPose(rig, rig.bones.upperArmR, root).y);
    }
    expect(sway).toBeLessThan(0.06);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(0.25);
    expect(chirpAt({ at: 1, each: 0.4, amount: 1 }, 1.2)).toBeCloseTo(1);
  });

  for (const id of ['mika', 'boro']) {
    const file = `public/__cursor/assets/vehicles/racers/${id}/${id}.bin`;
    it.skipIf(!existsSync(file))(`decodes ${id} within budget`, async () => {
      const b = readFileSync(file);
      const f = parseCreature(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
      expect(f.header.boneCount).toBe(SKELETON.length + f.header.bones.length);
      const lods = await decodeLods(f);
      [24000, 5000, 1200].forEach((max, i) => expect(lods[i].index!.count / 3).toBeLessThanOrEqual(max));
      const j = lods[0].attributes.skinIndex.array as Uint8Array;
      expect(j.reduce((a, c) => Math.max(a, c), 0)).toBeLessThan(f.header.boneCount);
      expect((lods[0].attributes.aFace.array as Uint8Array).some((v) => v > 200)).toBe(true);
    });
  }
});
