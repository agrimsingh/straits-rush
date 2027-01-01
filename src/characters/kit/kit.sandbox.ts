import type { SandboxModule } from '../../core/world-types';

/** ?sandbox=characters-kit shows the modular kit on the crowd stage. &before=1 draws the instanced crowd instead. */
const sandbox: SandboxModule = {
  id: 'characters-kit', name: 'Character kit', kind: 'other', radius: 20, ground: false,
  build: async (ctx, args) => (await import('./preview')).buildPreview(ctx, args),
};
export default sandbox;
