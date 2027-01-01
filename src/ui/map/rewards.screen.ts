import type { ScreenDef } from '../core/types';

/** Cosmetic rewards from free roam. Params: tab=livery|paint|horn|trim, focus=<reward id>. */
export default { id: 'rewards', layer: 'screen', create: (ui, params, handle) => import('./rewards').then((m) => m.createRewards(ui, params, handle)) } satisfies ScreenDef;
