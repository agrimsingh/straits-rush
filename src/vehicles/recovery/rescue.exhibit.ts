import { tuning } from '../../sim/kart/tuning';
import { fxService } from '../../render/fx/core/types';
import type { Exhibit } from '../preview/api';
import { RescueDirector, type Carry } from './director';
import { scriptCarry } from './script';

/**
 * `show=skip-rescue` loops a scripted rescue; later loops show the repeat waggle.
 * `&view=chase` watches from the driver's view. `&instant=1` replays an instant respawn.
 */
const ex: Exhibit = {
  id: 'skip-rescue',
  vehicles: 1,
  scenario: 'idle',
  fx: true,
  build(s) {
    const v = s.vehicles[0], instant = s.args.get('instant') === '1';
    const D = tuning.recovery.duration, lead = 0.5, period = lead + (instant ? 0.6 : D) + 2;
    const dir = new RescueDirector({
      env: s.env, max: 1, range: 100, ground: () => 0,
      burst: (p, scale, kart) => fxService.burst('downwash', { x: p.x, y: p.y, z: p.z }, { scale, kart }),
    });
    if (!s.args.has('view')) s.args.set('view', '140:8:8:1.7');
    let now = 0, loop = -1, carrying = false;
    const probe: Carry = { t: 0, duration: D, cut: 0.4 };
    return {
      object: dir.root,
      update(dt) {
        now += dt;
        const n = Math.floor(now / period), t = now - n * period - lead;
        if (instant && t >= 0 && loop !== n) { loop = n; dir.respawned(v, 0, true, s.camera.position, v.basePos); }
        carrying = !instant && t >= 0 && t < D;
        v.basePos.y = carrying ? scriptCarry(t, probe) : 0;
        v.root.position.copy(v.basePos);
        v.root.updateMatrixWorld(true);
        dir.update(dt, s.camera.position, s.vehicles, 0, (_i, o) => (carrying ? Object.assign(o, probe) : null));
      },
    };
  },
};
export default ex;
