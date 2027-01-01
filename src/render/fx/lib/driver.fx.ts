import type { FxPlugin } from '../core/types';
import { releaseFx, useFx } from './kit';

// Runs after every other plugin so this frame's emission is drawn in the same frame.
const plugin: FxPlugin = {
  id: 'fx-lib', order: 1e6,
  create(w) {
    const kit = useFx(w);
    return {
      update(dt) { kit.step(dt); },
      lateUpdate() { kit.flush(); },
      dispose() { releaseFx(kit); },
    };
  },
};
export default plugin;
