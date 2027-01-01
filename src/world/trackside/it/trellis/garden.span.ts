// Joins the garden path light without claiming any of the path, so its surface and lamps stay as they are.
// The structures go up once the garden edges stand.
import type { GardenSpan } from '../../../lookdev/trials/garden-a/span';
import { afterEdges } from '../garden/after';
import { SYSTEM, variantOf } from './gate';
import { install, type Live } from './install';

let cur: Live | null = null;

const span: GardenSpan = {
  spans: [],
  enabled: (raw) => variantOf(raw) !== null,
  foliage(l) { cur?.foliage(l); },
  build(api) {
    cur = null;
    const raw = api.ctx.params.raw, v = variantOf(raw);
    if (!v || api.ctx.params.without.has(SYSTEM)) return;
    let dead = false;
    const start = async () => {
      try {
        const made = await install(api, v);
        if (dead) { made.dispose(); return; }
        cur = made;
        await api.relightLeaves?.();
        return () => { if (cur === made) cur = null; made.dispose(); };
      } catch (e) { cur?.dispose(); cur = null; if (!dead) console.warn(`[${SYSTEM}] disabled:`, e); }
    };
    if (raw.get('it.garden') === '0' || api.ctx.params.without.has('it-garden')) return start();
    const off = afterEdges(start);
    return () => { dead = true; off(); cur?.dispose(); cur = null; };
  },
};
export default span;
