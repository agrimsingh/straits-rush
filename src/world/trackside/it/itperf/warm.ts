// Compiles shaders, builds their GPU pipelines and uploads buffers before content first shows.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { prewarm } from '../../../../perf/precompile';
import type { OutputState } from '../../../../perf/precompile/glBackend';
import { loading, type Pace } from './pace';

type Warmer = { gl?: { output?: OutputState; lights?: THREE.Light[] } };

const outputOf = (ctx: WorldContext) => (ctx.services.get('perfPrewarm') as Warmer | undefined)?.gl?.output;

let scrap: THREE.WebGLRenderTarget | null = null, scrapKey = '';
function target(out: OutputState) {
  const key = `${out.type}/${out.format}/${out.samples}/${out.stencil}`;
  if (!scrap || key !== scrapKey) {
    scrap?.dispose(); scrapKey = key;
    scrap = new THREE.WebGLRenderTarget(4, 4, { type: out.type ?? THREE.HalfFloatType, format: (out.format ?? THREE.RGBAFormat) as THREE.PixelFormat, samples: out.samples ?? 0, stencilBuffer: out.stencil ?? false });
  }
  return scrap;
}

/** Draws one triangle of each mesh into a scrap target of the scene's format, leaving frame and scene alone. */
function drawOnce(ctx: WorldContext, meshes: THREE.Mesh[], out: OutputState) {
  const r = ctx.renderer, cam = ctx.views?.[0]?.camera ?? ctx.camera, scene = ctx.scene, sm = r.shadowMap;
  if (!meshes.length || sm.needsUpdate) return;
  const lights: THREE.Object3D[] = [];
  scene.traverseVisible((o) => { if ((o as THREE.Light).isLight && o.layers.test(cam.layers)) lights.push(o); });
  const st = new THREE.Scene(); st.matrixWorldAutoUpdate = false;
  st.environment = scene.environment; st.fog = scene.fog; st.environmentIntensity = scene.environmentIntensity; st.environmentRotation.copy(scene.environmentRotation);
  const rt = target(out);
  const saved = meshes.map((m) => ({ m, visible: m.visible, culled: m.frustumCulled, mask: m.layers.mask, count: m.geometry.drawRange.count, kids: m.children }));
  for (const m of meshes) { m.visible = true; m.frustumCulled = false; m.layers.enableAll(); m.geometry.drawRange.count = Math.min(3, m.geometry.drawRange.count); m.children = []; }
  st.children = [...lights, ...meshes];
  const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const auto = sm.autoUpdate, reset = r.info.autoReset, clear = r.autoClear;
  const { calls, triangles, points, lines } = r.info.render;
  try {
    sm.autoUpdate = false; r.info.autoReset = false; r.autoClear = true;
    r.setRenderTarget(rt);
    r.render(st, cam);
  } finally {
    sm.autoUpdate = auto; r.info.autoReset = reset; r.autoClear = clear;
    Object.assign(r.info.render, { calls, triangles, points, lines });
    r.setRenderTarget(prev, face, mip); st.children = [];
    for (const s of saved) { s.m.visible = s.visible; s.m.frustumCulled = s.culled; s.m.layers.mask = s.mask; s.m.geometry.drawRange.count = s.count; s.m.children = s.kids; }
  }
}

const meshesOf = (root: THREE.Object3D) => {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) >= 3) list.push(m); });
  return list;
};

/**
 * Readies `root` for its first frame: compiles each material, draws one triangle with it and uploads the
 * buffers of the meshes `near` picks. Never rejects for a failed warm-up. Call before adding `root` to the scene.
 */
export async function warmUp(ctx: WorldContext, root: THREE.Object3D, pace?: Pace, near?: (m: THREE.Mesh) => boolean, waitMs = 3000) {
  const r = ctx.renderer;
  if (!(r as { isWebGLRenderer?: boolean } | undefined)?.isWebGLRenderer) return;
  // The loading screen draws new content itself.
  if (pace && loading(ctx)) return;
  const all = meshesOf(root), firsts = new Map<THREE.Material, THREE.Mesh>();
  for (const m of all) if (!firsts.has(m.material as THREE.Material)) firsts.set(m.material as THREE.Material, m);
  let out: OutputState | undefined;
  if (pace?.due()) await pace.rest();
  try {
    const res = await prewarm(root, { timeoutMs: waitMs, shadows: false });
    pace?.resume();
    if (res.status !== 'done') return;
    out = outputOf(ctx);
    if (!out?.offscreen) return;
    drawOnce(ctx, [...firsts.values()], out);
  } catch (e) { console.warn('[itperf] warm-up skipped', e); return; }
  if (!near || !pace?.on) return;
  const done = new Set(firsts.values());
  let batch: THREE.Mesh[] = [];
  const flush = () => { try { drawOnce(ctx, batch, out!); } catch { /* the real draw uploads them */ } batch = []; };
  for (const m of all) {
    if (done.has(m) || !near(m)) continue;
    batch.push(m);
    if (batch.length < 4) continue;
    flush();
    if (pace.due()) await pace.rest();
  }
  flush();
}
