/**
 * All human racers side by side: ?standalone=garage&show=humanlineup[&ids=a,b][&kart=quayside]
 * Frame with &lineup=wide&view=0:6:9.6:0.7:22 or &behind=1&view=180:12:6.4:0.8:34. `lineup=wide` widens the shadow area.
 */
import * as THREE from 'three';
import { createVehicle, racerModels, type Vehicle } from '../../core/vehicle';
import type { Exhibit } from '../../preview/api';

const FIRST = ['nadia', 'dev', 'shufen'];

const exhibit: Exhibit = {
  id: 'humanlineup',
  async build(s) {
    const rest = [...racerModels.values()].filter((m) => 'human' in m && !FIRST.includes(m.id)).map((m) => m.id);
    const ids = s.args.get('ids')?.split(',') ?? [...FIRST, ...rest];
    const list: Vehicle[] = await Promise.all(ids.map((racerId, seed) => createVehicle(s.env, { racerId, kartId: s.args.get('kart') ?? 'quayside', seed })));
    const g = new THREE.Group(), gap = 1.8, flip = s.args.get('behind') === '1' ? -1 : 1;
    list.forEach((v, i) => {
      v.setLod(0);
      v.basePos.x = ((list.length - 1) / 2 - i) * gap * flip; // first id on the left
      v.drive.input.speed = 18; v.drive.input.throttle = 1; v.drive.input.night = s.env.env.night;
      for (let k = 0; k < 30; k++) v.step(0.05);
      g.add(v.root);
    });
    return { object: g, radius: list.length * 0.7, target: { x: 0, y: 0.7, z: 0 }, update(dt) { for (const v of list) v.step(dt); } };
  },
};
export default exhibit;
