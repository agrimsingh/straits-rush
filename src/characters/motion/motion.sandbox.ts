import type { SandboxModule } from '../../core/world-types';

/** ?sandbox=characters-motion&view=walk-side|walk-front|walk-quarter|gaits|transitions|idle|hip|group|street|hawker|transit|fans */
const sandbox: SandboxModule = {
  id: 'characters-motion', name: 'Character motion', kind: 'other', radius: 20, ground: false,
  build: async (ctx, args) => (await import('./stage')).buildMotionStage(ctx, args),
};
export default sandbox;
