import { updateLongExp } from '../longexp';
import type { PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import { env, installSharedShaders, setSharedViewport, syncSharedUniforms } from './shared';
import type { QualityTier, RenderContext, RenderSystem } from './shared';

export interface PostPipeline {
  render(dt: number): void;
  setSize(w: number, h: number, dpr: number): void;
  setQuality(t: QualityTier): void;
  resetHistory?(): void;
  setOptions?(o: Record<string, unknown>): void;
  dispose?(): void;
}

export interface Pipeline {
  ctx: RenderContext;
  systems: RenderSystem[];
  post: PostPipeline | null;
  /** Advance systems and render one frame. */
  frame(dt: number): void;
  update(dt: number): void;
  draw(dt: number): void;
  resize(w: number, h: number, dpr: number): void;
  setQuality(t: QualityTier): void;
  setCamera(c: PerspectiveCamera): void;
  dispose(): void;
}

const camPos = new Vector3();

export async function createPipeline(ctx: RenderContext, systems: RenderSystem[], makePost?: (ctx: RenderContext) => PostPipeline): Promise<Pipeline> {
  installSharedShaders();
  for (const s of systems) await s.init(ctx);
  const post = makePost ? makePost(ctx) : null;
  ctx.camera.getWorldPosition(camPos);
  syncSharedUniforms({ position: camPos });

  const p: Pipeline = {
    ctx, systems, post,
    update(dt) {
      env.time += dt;
      ctx.camera.updateMatrixWorld();
      for (const s of systems) s.update(dt, ctx);
      syncSharedUniforms({ position: ctx.camera.getWorldPosition(camPos) });
    },
    draw(dt) {
      ctx.camera.getWorldPosition(camPos);
      updateLongExp(env.hours, env.indoor, camPos.x, camPos.z, -ctx.camera.matrixWorld.elements[8]!);
      for (const s of systems) s.preRender?.(ctx);
      if (post) post.render(dt);
      else ctx.renderer.render(ctx.scene, ctx.camera);
    },
    frame(dt) { p.update(dt); p.draw(dt); },
    resize(w, h, dpr) {
      ctx.renderer.setPixelRatio(dpr);
      ctx.renderer.setSize(w, h, false);
      setSharedViewport(Math.floor(w * dpr), Math.floor(h * dpr));
      post?.setSize(w, h, dpr);
    },
    setQuality(t) {
      env.quality = t;
      for (const s of systems) s.setQuality?.(t, ctx);
      post?.setQuality(t);
    },
    setCamera(c) { ctx.camera = c; post?.resetHistory?.(); },
    dispose() {
      post?.dispose?.();
      for (const s of systems) s.dispose?.();
    },
  };
  for (const s of systems) s.setQuality?.(env.quality, ctx);
  return p;
}
