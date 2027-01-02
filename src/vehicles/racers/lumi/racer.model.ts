import type { RacerModelDef } from '../../core/types';
import { creatureRacer, loadCreature } from '../_creature';
import { LUMI_GESTURES } from './gestures';
import { LumiMotion, type LumiDef } from './motion';

const base = creatureRacer('lumi', {
  style: { energy: 0.9, tempo: 1, headTurn: 0.9,
    gestures: LUMI_GESTURES },
  portrait: { target: [0, 0.9, 0.1], distance: 1.45 },
  motion: { softArms: 0, tailSway: 0.03, tailLift: 0.04 },
  animate(dt, s, rig, sig) { (rig.root.userData.lumi as LumiMotion).update(dt, s, sig); },
});

const lumi: RacerModelDef = {
  id: 'lumi',
  async build(env, opts) {
    const r = await base.build(env, opts);
    if (!r.postAnimate) return r;
    // The baker stores the membrane layout in the pack header.
    const a = await loadCreature(env, 'vehicles/racers/lumi/lumi.bin', true, true);
    r.rig.root.userData.lumi = new LumiMotion(r.rig, a.header.rig.lumiWeb as unknown as LumiDef);
    return r;
  },
};
export default lumi;
