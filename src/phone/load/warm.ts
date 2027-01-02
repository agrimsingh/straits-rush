/** Gets a race's shaders onto the GPU before the player sees it. */
import * as THREE from 'three';

export const WARM = {
  compileMs: 4000,
  /** Hidden objects larger than this only get their shader compiled; their data stays off the GPU. */
  hiddenBytes: 256 * 1024,
  /** Most data of hidden objects uploaded in one warm-up. */
  hiddenTotal: 2 * 1024 * 1024,
};

/** Resolves when `p` settles or after `ms`. Never rejects. */
export function within(p: Promise<unknown> | undefined | void, ms: number): Promise<void> {
  if (!p) return Promise.resolve();
  return new Promise((res) => {
    const t = setTimeout(res, Math.max(0, ms));
    const done = () => { clearTimeout(t); res(); };
    Promise.resolve(p).then(done, done);
  });
}

type Drawable = THREE.Object3D & { material?: THREE.Material | THREE.Material[]; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isLight?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean; count?: number; geometry?: THREE.BufferGeometry; instanceMatrix?: THREE.InstancedBufferAttribute };
const drawable = (o: Drawable) => !!(o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite));
const matsOf = (o: Drawable) => (Array.isArray(o.material) ? o.material : [o.material!]);

function texturesOf(m: THREE.Material): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  for (const k in m) { const v = (m as any)[k]; if (v?.isTexture) out.push(v); }
  const u = (m as THREE.ShaderMaterial).uniforms;
  if (u) for (const k in u) { const v = u[k]?.value; if (v?.isTexture) out.push(v); }
  return out;
}
function texBytes(t: any): number {
  if (t.isRenderTargetTexture) return 0;
  const mip = t.mipmaps?.[0];
  if (mip?.data?.byteLength) return mip.data.byteLength * 1.34;
  const i = Array.isArray(t.image) ? t.image[0] : t.image;
  return (i?.width ?? 0) * (i?.height ?? 0) * (i?.depth ?? 1) * 4;
}
/** Rough GPU bytes an object's geometry and textures take. */
export function bytesOf(o: Drawable, shared?: Set<unknown>): number {
  let n = 0;
  const g = o.geometry as any;
  if (g && !shared?.has(g)) {
    const bufs = new Set<ArrayBufferView>();
    for (const k in g.attributes ?? {}) { const a = g.attributes[k], arr = a.data?.array ?? a.array; if (arr && !bufs.has(arr)) { bufs.add(arr); n += arr.byteLength; } }
    n += g.index?.array?.byteLength ?? 0;
  }
  n += o.instanceMatrix?.array.byteLength ?? 0;
  for (const m of matsOf(o)) for (const t of texturesOf(m)) if (!shared?.has(t)) n += texBytes(t);
  return n;
}
/** Objects with the same key share a program. */
const keyOf = (o: Drawable) => `${matsOf(o).map((m) => m.id).join(',')}|${o.type}|${o.isInstancedMesh ? 1 : 0}${o.isSkinnedMesh ? 1 : 0}${o.isBatchedMesh ? 1 : 0}|${Object.keys(o.geometry?.attributes ?? {}).join()}`;

/**
 * Draws one frame through `draw` in which every material in `root` is used once, including those
 * behind the camera and on small hidden objects such as boost flames. Large hidden content is left
 * alone. `userData.noWarm` opts a subtree out; `userData.warm` opts a hidden one in. State is restored.
 */
export function drawEverything(root: THREE.Object3D, draw: () => void, forced: ReadonlySet<THREE.Object3D> = new Set()): number {
  const shown: THREE.Object3D[] = [], unculled: THREE.Object3D[] = [], counted: Drawable[] = [], ranged: THREE.BufferGeometry[] = [], inst: THREE.InstancedBufferGeometry[] = [], parked: THREE.Object3D[] = [];
  const seen = new Set<string>(), shared = new Set<unknown>();
  let n = 0, budget = WARM.hiddenTotal;
  const force = (o: Drawable) => {
    n++;
    if (o.frustumCulled) { o.frustumCulled = false; unculled.push(o); }
    const cap = o.instanceMatrix?.count ?? 0;
    if (o.isInstancedMesh && o.count === 0 && cap > 0) { o.count = 1; counted.push(o); }
    const g = o.geometry;
    if (g?.drawRange && g.drawRange.count === 0) { ranged.push(g); g.drawRange.count = 3; }
    const ig = g as THREE.InstancedBufferGeometry | undefined;
    if (ig?.isInstancedBufferGeometry && ig.instanceCount === 0) { inst.push(ig); ig.instanceCount = 1; }
  };
  const hidden: { o: Drawable; path: THREE.Object3D[]; all: boolean }[] = [];
  const visit = (o: Drawable, path: THREE.Object3D[] | null, all: boolean) => {
    if (o.userData.noWarm) return;
    all ||= forced.has(o) || o.userData.warm === true;
    let here = path;
    if (!o.visible) {
      if (o.isLight) return;
      let lit = false;
      o.traverse((c) => { if ((c as Drawable).isLight) lit = true; });
      if (lit) return;
      here = [...(path ?? []), o];
    }
    if (drawable(o)) {
      if (here) hidden.push({ o, path: here, all });
      else {
        const k = keyOf(o);
        if (o.geometry) shared.add(o.geometry);
        for (const m of matsOf(o)) for (const t of texturesOf(m)) shared.add(t);
        if (!seen.has(k) || all) { seen.add(k); force(o); }
      }
    }
    for (const c of o.children) visit(c, here, all);
  };
  try {
    visit(root, null, false);
    const picked = new Set<THREE.Object3D>();
    for (const h of hidden) {
      const k = keyOf(h.o);
      if (!h.all) {
        if (seen.has(k)) continue;
        const b = bytesOf(h.o, shared);
        if (b > WARM.hiddenBytes || b > budget) continue;
        budget -= b;
      }
      seen.add(k); picked.add(h.o); force(h.o);
      for (const p of h.path) if (!p.visible) { p.visible = true; shown.push(p); }
    }
    // Siblings inside a group opened for one object stay out of the frame.
    for (const p of shown) p.traverse((c) => { if (drawable(c) && !picked.has(c) && c.visible) { c.visible = false; parked.push(c); } });
    draw();
  } finally {
    for (const o of parked) o.visible = true;
    for (const o of shown) o.visible = false;
    for (const o of unculled) o.frustumCulled = true;
    for (const o of counted) o.count = 0;
    for (const g of ranged) g.drawRange.count = 0;
    for (const g of inst) g.instanceCount = 0;
  }
  return n;
}

export interface WarmStats { ms: number; programs: number; objects: number }

/** Compile in parallel where the driver can, then draw each material once through the real pipeline. */
export async function warmScene(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, draw: () => void, target?: THREE.WebGLRenderTarget | null, forced?: ReadonlySet<THREE.Object3D>): Promise<WarmStats> {
  const t0 = performance.now();
  let objects = 0;
  try {
    // Compiling links programs only; geometry and textures wait for a draw.
    const prev = r.getRenderTarget();
    if (target) r.setRenderTarget(target);
    let job: Promise<unknown> | undefined;
    try {
      if (r.extensions?.has('KHR_parallel_shader_compile')) job = r.compileAsync(scene, camera);
      else r.compile(scene, camera);
    } finally { if (target) r.setRenderTarget(prev); }
    await within(job, WARM.compileMs);
    objects = drawEverything(scene, draw, forced);
  } catch (err) { console.warn('[load] warming failed', err); }
  return { ms: Math.round(performance.now() - t0), programs: r.info.programs?.length ?? 0, objects };
}
