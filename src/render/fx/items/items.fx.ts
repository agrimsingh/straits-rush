import type { FxPlugin } from '../core/types';
import { ItemFx } from './itemFx';

/** Item trails, pickups, hits by tier, and the ice and Sky Toll blasts. */
const plugin: FxPlugin = { id: 'items', order: 5, create: (w) => new ItemFx(w) };
export default plugin;
