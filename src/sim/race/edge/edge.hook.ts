import type { SimApi, StepHooks } from '../../sim';
import { Edge } from './service';

const attach = (sim: SimApi): Edge => (sim.services.edge = new Edge(sim));
const of = (sim: SimApi): Edge => sim.services.edge ?? attach(sim);

const hook: StepHooks = {
  id: 'edge', order: 40,
  enabled: (c) => c.options.edge !== false && c.options.gameplay !== false,
  init: (sim) => { attach(sim); },
  onRestore: (sim) => { attach(sim); },
  preStep: (sim) => of(sim).preStep(sim),
  postStep: (sim, dt) => of(sim).postStep(sim, dt),
};
export default hook;
