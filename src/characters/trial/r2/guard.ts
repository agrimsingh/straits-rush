/** Shader failure detection for the relief spectators. */
import type * as THREE from 'three';

/** Calls `fail` once when a program these meshes draw with did not link. */
export function watchPrograms(meshes: THREE.Mesh[], fail: (why: string) => void) {
  const seen = new WeakSet<object>();
  for (const m of meshes) {
    m.onAfterRender = (r, _s, _c, _g, mat) => {
      if (mat !== m.material) return;
      const p = (r.properties.get(mat) as { currentProgram?: { program?: WebGLProgram; diagnostics?: { runnable: boolean } } }).currentProgram;
      if (!p?.program || seen.has(p)) return;
      const gl = r.getContext();
      if (gl.isContextLost()) return;
      seen.add(p);
      if (p.diagnostics?.runnable === false || gl.getProgramParameter(p.program, gl.LINK_STATUS) !== true) fail(`shader ${mat.name} failed`);
    };
  }
}
