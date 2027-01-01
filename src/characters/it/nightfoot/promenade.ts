import type { WorldContext } from '../../../core/world-types';
import type { CrowdBuffer, CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { measured } from './index';
import { Visitors, type Visitor } from './visitors';

/** Footing for the promenade layer. The ground is fetched once evening comes. */
export async function promenadeFooting(ctx: WorldContext) {
  let v: Visitors | null = null, asked = false;
  const ask = () => { asked = true; return measured(ctx).then((R) => { if (R) v = new Visitors(R); }); };
  if (ctx.env.night > 0.2) await ask();
  return {
    /** Call once this frame's visitors are settled. */
    apply(b: CrowdBuffer, taken: Int32Array, n: number, extras: CrowdBuffer, people: Map<number, Visitor>, leaving: Visitor[], f: CrowdRenderFrame) {
      if (v) v.apply(b, taken, n, extras, people, leaving, f.camera.position.x, f.camera.position.z, f.time);
      else if (!asked) void ask();
    },
    /** Call once they are drawn. */
    restore() { v?.restore(); },
  };
}
