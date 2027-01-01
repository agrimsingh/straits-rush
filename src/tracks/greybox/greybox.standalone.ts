import type { StandaloneModule } from '../../core/world-types';
import { mountGreybox } from './stage';
import { mountTuner, type Tuner } from './tuner';

/** First-playable shell: opens on a bare `/` until a real track ships, and always on `?standalone=greybox`. */
const mod: StandaloneModule = {
  id: 'greybox',
  fallbackDefault: true,
  mount(host) {
    // The page stylesheet stretches every canvas under #app, which would also stretch HUD canvases.
    const root = document.createElement('div');
    root.id = 'greybox-root';
    root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
    host.before(root);
    // Saved tuning only applies once the tuner has been opened (G or ?tuner=1).
    let tuner: Tuner | null = null;
    const stage = mountGreybox(root, {
      onTuner: () => (tuner ? tuner.toggle() : (tuner = mountTuner(root, stage, { open: true }))),
    });
    if (new URLSearchParams(location.search).has('tuner')) tuner = mountTuner(root, stage, { open: true });
    return stage;
  },
};

export default mod;
