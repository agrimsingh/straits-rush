/** Compiles and first-draws the relief spectator shaders before they are needed. */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { prewarm, prewarmBlock, registerPrewarm } from '../../../perf/precompile';
import type { OutputState } from '../../../perf/precompile/glBackend';

export interface WarmSample {
  mesh: THREE.Mesh;
  /** One instance record, with its position in the first three floats. */
  record: Float32Array;
}

export interface Warming {
  readonly state: string;
  dispose(): void;
}

const WAIT_MS = 4000;
let serial = 0;

/** A copy of `src`'s geometry holding a single instance. */
function single(src: THREE.BufferGeometry, record: Float32Array) {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(src.index!.clone());
  const data = record.slice(), buf = new THREE.InstancedInterleavedBuffer(data, data.length, 1);
  const touch: { needsUpdate: boolean }[] = [buf];
  for (const [k, a] of Object.entries(src.attributes)) {
    const I = a as THREE.InterleavedBufferAttribute, J = a as THREE.InstancedBufferAttribute;
    if (I.isInterleavedBufferAttribute) g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, I.itemSize, I.offset));
    else if (J.isInstancedBufferAttribute) { const c = new THREE.InstancedBufferAttribute(data, J.itemSize); g.setAttribute(k, c); touch.push(c); }
    else g.setAttribute(k, (a as THREE.BufferAttribute).clone());
  }
  g.instanceCount = 1;
  return { g, place(p: THREE.Vector3) { p.toArray(data, 0); for (const t of touch) t.needsUpdate = true; } };
}

export function warmFans(ctx: WorldContext, samples: WarmSample[], textures: THREE.Texture[]): Warming {
  const r = ctx.renderer;
  let state = 'off', gone = false, off = () => {};
  const geos: THREE.BufferGeometry[] = [];
  const self: Warming = {
    get state() { return state; },
    dispose() { gone = true; off(); for (const g of geos) g.dispose(); },
  };
  if (!(r as { isWebGLRenderer?: boolean } | undefined)?.isWebGLRenderer || !ctx.params?.raw || ctx.params.raw.get('trialWarm') === '0') return self;
  const cam = () => ctx.views?.[0]?.camera ?? ctx.camera;
  const group = new THREE.Group(), placers: ((p: THREE.Vector3) => void)[] = [], seen = new Set<THREE.Material>();
  group.name = 'trial-fans-warm';
  for (const { mesh, record } of samples) {
    const key = mesh.customDepthMaterial ?? (mesh.material as THREE.Material);
    if (seen.has(key)) continue;
    seen.add(key);
    const { g, place } = single(mesh.geometry, record);
    const m = new THREE.Mesh(g, mesh.material);
    m.name = mesh.name; m.frustumCulled = false; m.receiveShadow = mesh.receiveShadow; m.castShadow = mesh.castShadow;
    m.customDepthMaterial = mesh.customDepthMaterial;
    group.add(m); geos.push(g); placers.push(place);
  }
  const aim = () => {
    const c = cam(); c.updateMatrixWorld();
    const p = new THREE.Vector3(0, -1, -4).applyMatrix4(c.matrixWorld);
    for (const f of placers) f(p);
    return group;
  };

  const colour = group.children.filter((m) => !m.customDepthMaterial) as THREE.Mesh[];
  const depth = (group.children.filter((m) => m.customDepthMaterial) as THREE.Mesh[]).map((m) => {
    const d = new THREE.Mesh(m.geometry, m.customDepthMaterial); d.frustumCulled = false; d.name = m.name; return d;
  });

  /**
   * ANGLE builds the native pipeline on first draw. Draw each sample once into a scratch target,
   * depth programs included, which the shared warmer only compiles.
   */
  const drawOnce = (o: Partial<OutputState>) => {
    aim();
    const c = cam(), scene = ctx.scene, lights: THREE.Object3D[] = [];
    scene.traverseVisible((l) => { if ((l as THREE.Light).isLight && l.layers.test(c.layers)) lights.push(l); });
    const st = new THREE.Scene(); st.matrixWorldAutoUpdate = false;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: o.type ?? THREE.HalfFloatType, format: (o.format ?? THREE.RGBAFormat) as THREE.PixelFormat, samples: o.samples ?? 0, stencilBuffer: o.stencil ?? false });
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), sm = r.shadowMap;
    const auto = sm.autoUpdate, need = sm.needsUpdate, reset = r.info.autoReset, clear = r.autoClear, info = { ...r.info.render };
    try {
      sm.autoUpdate = false; sm.needsUpdate = false; r.info.autoReset = false; r.autoClear = true;
      r.setRenderTarget(rt);
      if (o.offscreen !== false) {
        st.environment = scene.environment; st.fog = scene.fog; st.environmentIntensity = scene.environmentIntensity; st.environmentRotation.copy(scene.environmentRotation);
        st.children = [...lights, ...colour];
        r.render(st, c);
      }
      if (depth.length && sm.enabled) {
        st.environment = null; st.fog = null;
        st.children = [...lights, ...depth];
        r.render(st, c);
      }
    } finally {
      sm.autoUpdate = auto; sm.needsUpdate = need; r.info.autoReset = reset; r.autoClear = clear;
      Object.assign(r.info.render, info);
      r.setRenderTarget(prev, face, mip); st.children = []; rt.dispose();
    }
  };

  /** Synchronous compile, for capture and when the shared warmer is off. */
  const direct = () => {
    const prev = r.getRenderTarget();
    const post = !!ctx.services?.get<{ pipeline?: { post?: unknown } }>('render')?.pipeline?.post;
    const rt = post ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
    try {
      for (const t of textures) r.initTexture(t);
      if (rt) r.setRenderTarget(rt);
      r.compile(aim(), cam(), ctx.scene);
      if (rt) { r.setRenderTarget(prev); rt.dispose(); }
      drawOnce({ offscreen: post });
      state = 'compiled';
    } catch (err) { state = 'error'; r.setRenderTarget(prev); console.warn('[characters] spectator precompile skipped', err); }
  };

  if (prewarmBlock(ctx) || ctx.sandbox) { direct(); return self; }
  state = 'pending';
  off = registerPrewarm(`trial-fans-${++serial}`, () => (gone ? null : aim()));
  void (async () => {
    for (const t of textures) r.initTexture(t);
    let res = await prewarm(aim(), { timeoutMs: WAIT_MS });
    for (let i = 0; i < 100 && res.status === 'queued' && !gone; i++) {
      await new Promise((k) => setTimeout(k, 50));
      if (!gone) res = await prewarm(aim(), { timeoutMs: WAIT_MS });
    }
    state = res.status;
    const out = (ctx.services?.get('perfPrewarm') as { gl?: { output?: OutputState } } | undefined)?.gl?.output;
    if (res.status === 'done' && out && !gone) { drawOnce(out); state = 'drawn'; }
  })().catch((err) => { state = 'error'; console.warn('[characters] spectator precompile skipped', err); });
  return self;
}
