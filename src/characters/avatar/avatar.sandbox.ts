import type { SandboxModule } from '../../core/world-types';

/** ?sandbox=characters-avatar&demo=walk|run|turn|stairs|strafe|jump|ride|room|show&look=a|b|c&set=<set>&cam=side|front|face */
const sandbox: SandboxModule = {
  id: 'characters-avatar', name: 'Player avatar', kind: 'other', radius: 8, ground: false,
  build: async (ctx, args) => (await import('./stage')).buildStage(ctx, args),
};
export default sandbox;
