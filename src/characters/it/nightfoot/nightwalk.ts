import type { WorldContext } from '../../../core/world-types';
import type { HeightField } from '../nightwalk/floor';
import { MeasuredField } from './field';
import { measured } from './index';

/** Gives nightwalk's scene ground fields that answer from the measured ground where it is known. */
export async function nightwalkFooting(ctx: WorldContext): Promise<(scene: { use(make: () => HeightField): void }) => void> {
  const R = await measured(ctx);
  return (scene) => { if (R) scene.use(() => new MeasuredField(R)); };
}
