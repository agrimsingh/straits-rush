import type { SandboxModule } from '../../../core/world-types';

/** ?sandbox=crowds-people&layout=lineup|motion|poses|street|stress|styles|room&style=&clip=&n=&cam= */
const sandbox: SandboxModule = {
  id: 'crowds-people', name: 'Crowd people', kind: 'other', radius: 20, ground: false,
  build: async (ctx, args) => (await import('./stage')).buildStage(ctx, args),
};
export default sandbox;
