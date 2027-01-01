// Hero garden trees along the east garden path of supertree-loop. `?gtreesC=0` turns them off.
import { denseWanted } from '../../../vegetation/dense/gate';
import type { GardenSpan } from '../garden-a/span';

const span: GardenSpan = {
  spans: [[260, 480]],
  enabled: (raw) => raw.get('gtreesC') !== '0' && denseWanted(raw),
  async build(api) {
    try {
      // Loaded on demand: the span list is read before play and must stay small.
      const { buildHeroes } = await import('./build');
      const h = await buildHeroes(api);
      return () => h.dispose();
    } catch (e) { console.warn('[gtrees-c] unavailable', e); }
  },
};
export default span;
