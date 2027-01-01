/** Proves that the baked materials compile before they replace anything, and watches later variants. */
import * as THREE from 'three';
import { prewarm } from '../../../../perf/precompile';

interface Program { program?: WebGLProgram; diagnostics?: { runnable: boolean } }
const programOf = (r: THREE.WebGLRenderer, m: THREE.Material) => (r.properties.get(m) as { currentProgram?: Program }).currentProgram;

function linked(r: THREE.WebGLRenderer, p: Program) {
  const gl = r.getContext();
  if (gl.isContextLost()) return true;
  return p.diagnostics?.runnable !== false && gl.getProgramParameter(p.program!, gl.LINK_STATUS) === true;
}

/** Compiles one object per material. Rejects when a program does not link. */
export async function proveMaterials(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, objects: THREE.Mesh[]) {
  const group = new THREE.Group();
  for (const o of objects) group.add(o);
  try {
    // The shared warmer compiles the variant the pipeline draws.
    await prewarm(group, { timeoutMs: 6000, shadows: false }).catch(() => null);
    const missing = objects.filter((o) => !programOf(r, o.material as THREE.Material)?.program);
    if (missing.length) {
      const rest = new THREE.Group();
      for (const o of missing) rest.add(o);
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), prev = r.getRenderTarget();
      let done: Promise<unknown>;
      try { r.setRenderTarget(rt); done = r.compileAsync(rest, camera, scene); } finally { r.setRenderTarget(prev); }
      await done;
      rt.dispose();
    }
    for (const o of objects) {
      const m = o.material as THREE.Material, p = programOf(r, m);
      if (!p?.program || !linked(r, p)) throw new Error(`material ${m.name} failed to compile`);
    }
  } finally { group.clear(); }
}

/** Calls `fail` once if any variant of this object's material turns out broken. */
export function watchMaterial(o: THREE.Mesh, fail: (name: string) => void) {
  const m = o.material as THREE.Material, seen = new WeakSet<Program>();
  o.onAfterRender = (r, _s, _c, _g, mat) => {
    if (mat !== m) return;
    const p = programOf(r, m);
    if (!p?.program || seen.has(p)) return;
    seen.add(p);
    if (!linked(r, p)) queueMicrotask(() => fail(m.name));
  };
}
