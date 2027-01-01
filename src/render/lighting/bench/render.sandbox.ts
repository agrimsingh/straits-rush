import type { CameraPose, SandboxModule } from '../../../core/world-types';
import { addWake, env } from '../shared';
import { buildBench, G, OX, OZ, VIEWS } from './layout';

function pose(name: string): CameraPose {
  const v = VIEWS[name] ?? VIEWS.chase;
  return { pos: { x: v.pos[0] + OX, y: v.pos[1], z: v.pos[2] + OZ }, target: { x: v.target[0] + OX, y: v.target[1], z: v.target[2] + OZ }, fov: v.fov };
}

const initial = typeof location === 'undefined' ? 'chase' : new URLSearchParams(location.search).get('bview') ?? 'chase';

/** Lighting test scene: ?scene=render-bench&bview=street. window.renderBench exposes views and timing. */
const sandbox: SandboxModule = {
  id: 'render-bench', name: 'Render bench', kind: 'other', radius: 80, ground: false,
  view: pose(initial),
  build(ctx, args) {
    const b = buildBench(
      (id, _fb, tint) => ctx.materials.get(id, tint === undefined ? {} : { color: tint }),
      (color, intensity) => ctx.materials.get('emissive', { color, emissiveIntensity: intensity, mode: 'night' }),
    );
    const wake = addWake({ x: b.boat.position.x + OX, y: 1, z: b.boat.position.z + OZ }, 3);
    let drive = args.has('drive');
    const sweep = Number(args.get('sweep') ?? 0);

    const api = {
      views: Object.keys(VIEWS), env, bench: b,
      async view(name: string, settle = 30) {
        drive = false;
        const g = (window as any).__game;
        await g.setCamera(pose(name), false);
        ctx.services.get('render')?.pipeline.post?.resetHistory?.();
        for (let i = 0; i < settle; i++) g.app.renderNow();
      },
      /** Average ms per frame over `frames` draws, including GPU completion. */
      measure(frames = 60) {
        const g = (window as any).__game;
        const gl = ctx.renderer.getContext(), px = new Uint8Array(4);
        const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        g.app.renderNow(10); sync();
        const t0 = performance.now();
        g.app.renderNow(frames); sync();
        return { ms: +((performance.now() - t0) / frames).toFixed(2), calls: ctx.renderer.info.render.calls, tris: ctx.renderer.info.render.triangles };
      },
    };
    (window as any).renderBench = api;

    return {
      object: b.group,
      update(f) {
        if (sweep) ctx.env.timeOfDay = (ctx.env.timeOfDay + f.dt * sweep) % 24;
        b.boat.position.z = 10 - ((f.time * 8) % 200);
        wake.position.z = b.boat.position.z + OZ;
        if (drive) {
          const z = 35 - ((f.time * 22) % 300);
          b.kart.position.z = z;
          ctx.camera.position.set(OX - 20, G + 2.2, OZ + z + 5);
          ctx.camera.lookAt(OX - 20, G + 1.5, OZ + z - 35);
        }
        for (const { m, k } of b.nightMats) m.emissiveIntensity = k * env.night;
      },
    };
  },
};
export default sandbox;
