import type { SandboxModule } from '../../core/world-types';

/** ?sandbox=characters&set=<name>[&char=<id>][&lod=hero|near|mid|far][&clip=<name>][&view=face|bust|body|side|back|lineup|mid|walk] */
const sandbox: SandboxModule = {
  id: 'characters', name: 'Characters', kind: 'other', radius: 20, ground: false,
  build: async (ctx, args) => { const i = await (await import('./stage')).buildPreview(ctx, args); sandbox.view = i.view; return i; },
};
export default sandbox;
