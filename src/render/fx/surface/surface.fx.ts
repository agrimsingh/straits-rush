import type { FxPlugin } from '../core/types';
import { SurfaceFx } from './surfaceFx';

/** Skids, tyre smoke, dust, water spray, wakes and contact sparks. */
const plugin: FxPlugin = { id: 'surface', order: -1, create: (w) => new SurfaceFx(w) };
export default plugin;
