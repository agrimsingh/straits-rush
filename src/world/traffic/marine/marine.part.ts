import { boatRoutes } from './routes';
import type { MarinePart } from '../sim/shared';

// Geometry and shaders load only once the city needs them.
const part: MarinePart = {
  routes: boatRoutes,
  create: async (ctx, root, host) => (await import('./instance')).createMarine(ctx, root, host),
  createBoat: async (ctx, detail) => (await import('./instance')).createBoat(ctx, detail, false, false, async (...a) => (await import('./helmsman')).createHelmsman(...a)),
};
export default part;
