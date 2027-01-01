import * as THREE from 'three';
import { loadGuard } from '../../../core/loadGuard';
import { bindSkin, createRig } from '../../core/rig';
import type { Lod, RacerModelDef, VehicleEnv } from '../../core/types';
import { kiloExtras } from './layout';
import { kiloMaterial } from './material';
import { PACK, decodePack, fromBuilder, toGeometry, type KiloMesh } from './mesh';
import { BONES, SIG, buildKilo } from './model';
import { KiloMotion, dataBones } from './motion';

let pack: Promise<(KiloMesh | null)[]> | null = null;
const geos: (THREE.BufferGeometry | undefined)[] = [];

async function geometry(env: VehicleEnv, lod: number): Promise<THREE.BufferGeometry> {
  pack ??= env.renderer ? env.assets.binary(PACK).then((b) => decodePack(b, BONES.length, SIG)).catch(() => { if (loadGuard.on) pack = null; return [null, null, null]; }) : Promise.resolve([null, null, null]);
  const baked = (await pack)[lod];
  return (geos[lod] ??= toGeometry(baked ?? fromBuilder(buildKilo(lod), BONES.length), BONES.length));
}

const kilo: RacerModelDef = {
  id: 'kilo',
  async build(env, opts) {
    const rig = createRig(kiloExtras());
    const data = dataBones();
    const skeleton = new THREE.Skeleton([...rig.list, ...data], [...rig.skeleton.boneInverses, ...data.map(() => new THREE.Matrix4())]);
    const object = new THREE.Group();
    object.name = 'kilo';
    object.add(rig.root);
    const mat = kiloMaterial(env.materials);
    const meshes: (THREE.SkinnedMesh | undefined)[] = [];
    for (let l = opts.minLod; l < 3; l++) {
      const m = (meshes[l] = bindSkin(await geometry(env, l), mat, { ...rig, skeleton }));
      m.castShadow = l < 2;
      m.visible = l === opts.minLod;
      object.add(m);
    }
    const motion = new KiloMotion(rig, data);
    return {
      object, rig,
      style: { kind: 'rigid', energy: 0.9, tempo: 0.85, headTurn: 0.8, gestures: { select: 'salute', win: 'drumSpin', hit: 'daze', cheer: 'fistPump', lose: 'slump' } },
      portrait: { target: [0, 0.93, 0.14], distance: 2.3 },
      setLod(l: Lod) { const want = Math.max(l, opts.minLod); meshes.forEach((m, i) => { if (m) m.visible = i === want; }); },
      postAnimate(dt, s) { motion.update(dt, s); },
      dispose() { skeleton.dispose(); },
    };
  },
};
export default kilo;
