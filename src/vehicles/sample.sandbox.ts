import type { SandboxModule } from '../core/world-types';
import { envFromCtx } from './core/system';
import type { Lod } from './core/types';
import { createVehicle } from './core/vehicle';

/** In-engine preview under the real lighting: ?sandbox=vehicle&racer=..&kart=.. */
const make = (id: string): SandboxModule => ({
  id, kind: 'vehicle', radius: 2, view: { pos: { x: 2.9, y: 1.6, z: -4.2 }, target: { x: 0, y: 0.6, z: 0 }, fov: 32 },
  async build(ctx, args) {
    const r = args.get('racer') ?? undefined;
    const v = await createVehicle(envFromCtx(ctx), { racerId: r === 'none' ? null : r, kartId: args.get('kart') ?? 'quayside' });
    v.drive.input.night = ctx.env.night;
    v.step(1 / 60);
    return { object: v.root, update: (f) => v.step(f.dt), setLod: (l) => v.setLod(l as Lod), dispose: () => v.dispose() };
  },
});
export default [make('vehicle'), make('sample-kart')];
