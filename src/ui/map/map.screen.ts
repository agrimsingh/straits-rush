import type { ScreenDef } from '../core/types';

/** Loads its body on demand. Params: select|marker|track|station, tab, mrt, diagram=1, route. */
export default { id: 'map', layer: 'screen', create: (ui, params, handle) => import('./screen').then((m) => m.createMapScreen(ui, params, handle)) } satisfies ScreenDef;
