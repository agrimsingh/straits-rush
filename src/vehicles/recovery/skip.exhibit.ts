import * as THREE from 'three';
import type { Exhibit } from '../preview/api';
import { REST_CLAMPS, REST_CORNERS } from './geometry';
import { SkipModel } from './index';

/** `show=skip` hovers Skip. `&rig=1` lowers the hoist; `&mood=joy|droop|wink`; `&still=1`. */
const ex: Exhibit = {
  id: 'skip',
  build(s) {
    const m = new SkipModel(s.env), root = new THREE.Group();
    const rig = s.args.get('rig') === '1', still = s.args.get('still') === '1', mood = s.args.get('mood');
    const y = rig ? 2.2 : 1.0;
    m.object.position.y = y; root.add(m.object);
    if (rig) m.rig(REST_CORNERS.map((p) => new THREE.Vector3(p[0], p[1] + y, p[2])), REST_CLAMPS.map((p) => new THREE.Vector3(p[0], p[1] + y, p[2])), new THREE.Quaternion(), 1);
    m.mood.joy = mood === 'joy' || mood === 'wink' ? 0.8 : mood === 'droop' ? 0 : 0.2;
    m.mood.droop = mood === 'droop' ? 0.8 : 0; m.mood.wink = mood === 'wink' ? 1 : 0;
    const update = (dt: number, t: number) => {
      if (!still && !rig) { m.body.position.y = Math.sin(t * 1.8) * 0.03; m.body.rotation.z = Math.sin(t * 1.1) * 0.025; }
      m.update(dt, still ? 1 : t);
    };
    m.update(0, 1);
    return { object: root, radius: rig ? 1.6 : 1.05, target: new THREE.Vector3(0, rig ? 1.4 : y, 0), update };
  },
};
export default ex;
