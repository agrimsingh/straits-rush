import type { FxPlugin } from '../core/types';
import { DriveFx } from './driveFx';

/** Drift charge, boost, speed and manoeuvre effects for every kart. */
const plugin: FxPlugin = { id: 'drive', order: 0, create: (w) => new DriveFx(w) };
export default plugin;
