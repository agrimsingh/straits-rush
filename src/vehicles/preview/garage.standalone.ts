import type { StandaloneModule } from '../../core/world-types';
// load lazily: this entry is imported on every page load.
export default { id: 'garage', mount: async (host, params) => (await import('./studio')).mountStudio(host, params) } satisfies StandaloneModule;
