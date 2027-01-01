import type { StepHooks } from '../../../sim/sim';

/** Free-roam kart contact with traffic. The traffic system attaches the solver to `sim.services.traffic`. */
const hook: StepHooks = {
  id: 'traffic', slot: 'traffic', order: 40,
  enabled: (cfg, track) => cfg.mode === 'freeroam' && !!track.def.inCity,
  postStep(sim, dt) { sim.services.traffic?.step(sim, dt); },
};
export default hook;
