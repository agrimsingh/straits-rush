import type * as THREE from 'three';
import { creatureRacer } from '../_creature';
import { KIP_GESTURES } from './gestures';
import { addIridescence } from './iridescence';
import { KipMotion } from './motion';

export default creatureRacer('kip', {
  style: { energy: 1.1, tempo: 1.1, headTurn: 1.1, gestures: KIP_GESTURES },
  portrait: { target: [0, 1.03, 0.1], distance: 1.5 },
  motion: {
    tailSway: 0.02, tailLift: 0.02, softArms: 0,
    chirps: {
      select: { at: 0.8, count: 3, each: 0.2, amount: 0.5, every: 3 },
      cheer: { at: 0.2, count: 4, each: 0.22, amount: 0.7 },
    },
  },
  onBuild(r) {
    r.rig.root.userData.kip = new KipMotion(r.rig);
    r.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) addIridescence(m.material as THREE.Material); });
  },
  animate(dt, s, rig, sig) { (rig.root.userData.kip as KipMotion).update(dt, s, sig); },
});
