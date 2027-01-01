/** Checks that the cabin shaders compile before they replace the procedural interior. */
import * as THREE from 'three';
import { gpuHost } from '../../../../core/gpuHost';
import { prewarm } from '../../../../perf/precompile';

interface Program { program?: WebGLProgram; diagnostics?: { runnable: boolean } }
const verdicts = new WeakMap<Program, boolean>();

/** Whether the program last used by `m` linked; null when none was built yet. */
export function programOk(r: THREE.WebGLRenderer, m: THREE.Material): boolean | null {
  const p = (r.properties.get(m) as { currentProgram?: Program }).currentProgram;
  if (!p?.program) return null;
  let ok = verdicts.get(p);
  if (ok === undefined) {
    const gl = r.getContext();
    if (gl.isContextLost()) return null;
    ok = p.diagnostics?.runnable !== false && gl.getProgramParameter(p.program, gl.LINK_STATUS) === true;
    verdicts.set(p, ok);
  }
  return ok;
}

/** Compiles the materials of `meshes` for the scene holding `root`. Throws when one fails. */
export async function proveShaders(root: THREE.Object3D, meshes: THREE.Mesh[]) {
  const r = gpuHost.renderer;
  if (!r) return;
  const group = new THREE.Group();
  group.add(...meshes);
  try {
    await prewarm(group, { timeoutMs: 4000, shadows: false });
    const mats = meshes.map((m) => m.material as THREE.Material);
    let scene: THREE.Object3D = root;
    while (scene.parent) scene = scene.parent;
    if ((scene as THREE.Scene).isScene && mats.some((m) => programOk(r, m) === null)) {
      // The game draws into an offscreen target; matching that avoids building a second variant.
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), prev = r.getRenderTarget();
      r.setRenderTarget(target);
      try { r.compile(group, new THREE.PerspectiveCamera(), scene as THREE.Scene); } finally { r.setRenderTarget(prev); target.dispose(); }
    }
    if (mats.some((m) => programOk(r, m) === false)) throw new Error('cabin shader failed to compile');
  } finally { group.clear(); }
}

/** Calls `fail` once if a later variant of `mesh`'s material does not link. */
export function watchShader(mesh: THREE.Mesh, fail: () => void) {
  const own = mesh.material as THREE.Material;
  mesh.onAfterRender = (r, _s, _c, _g, m) => {
    if (m === own && programOk(r, own) === false) { mesh.onAfterRender = () => {}; queueMicrotask(fail); }
  };
}
