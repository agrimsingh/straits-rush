// Compiles every material of every landmark in the running game. Driven by preview/shaders.mjs.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { authoredMetas } from '../api';
import { bakedVariant, findUber, setUberShares, uberRecipe } from '../material';
import type { Lod, QualityTier } from '../pure';
import { LandmarkInstance, type LandmarkDef, type LandmarkEnv } from '../runtime';
import type { EngineMeta } from '../meta';
import type { ShareSource } from './merge';

export interface ShaderReport { landmarks: number; programs: number; failures: string[]; slow: [string, number][] }

export async function checkShaders(ctx: WorldContext, load: (m: EngineMeta) => Promise<LandmarkDef>, groups: Record<string, ShareSource[]> | null,
  quality: LandmarkEnv['quality'], tier: QualityTier, only?: string[]): Promise<ShaderReport> {
  const r = ctx.renderer, gl = r.getContext() as WebGL2RenderingContext;
  const out: ShaderReport = { landmarks: 0, programs: 0, failures: [], slow: [] };
  const seen = new Set<string>();
  // Hold one user of each program so disposing a level doesn't drop it.
  const keep = new THREE.Group();

  const compile = (where: string, mesh: THREE.Mesh, mat: THREE.Material) => {
    const inst = mesh as THREE.InstancedMesh;
    const key = `${mat.customProgramCacheKey()}|${mat.type}|${inst.isInstancedMesh ? 'i' : ''}|${mat.userData.uber || mat.userData.owned ? '' : mat.uuid}`;
    if (seen.has(key)) return;
    seen.add(key);
    const copy = inst.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, mat, 1) : new THREE.Mesh(mesh.geometry, mat);
    copy.receiveShadow = true;
    keep.add(copy);
    const t = performance.now();
    const name = `${where} ${mat.name || mat.type} [${mat.customProgramCacheKey().slice(0, 80)}]`;
    if (gl.isContextLost()) throw new Error(`WebGL context lost before compiling ${name}`);
    console.debug('[lmcheck] ' + name);
    r.compile(copy, ctx.camera, ctx.scene);
    const prog = (r.properties.get(mat) as { currentProgram?: { program: WebGLProgram } }).currentProgram?.program;
    if (gl.isContextLost()) throw new Error(`WebGL context lost while compiling ${name}`);
    if (!prog) { out.failures.push(`${name}: no program`); return; }
    const ok = gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (gl.isContextLost()) throw new Error(`WebGL context lost while compiling ${name}`);
    out.programs++;
    const ms = Math.round(performance.now() - t);
    if (ms > 1500) out.slow.push([name, ms]);
    if (!ok) {
      const logs = (gl.getAttachedShaders(prog) ?? []).map((s) => gl.getShaderInfoLog(s) ?? '').join('\n') + (gl.getProgramInfoLog(prog) ?? '');
      out.failures.push(`${name}: ${logs.trim().slice(0, 600)}`);
    }
  };

  for (const meta of authoredMetas()) {
    if (only && !only.includes(meta.id)) continue;
    const i = new LandmarkInstance(await load(meta), quality, tier);
    out.landmarks++;
    for (const lod of [0, 1, 2] as Lod[]) {
      const where = `${meta.id}:${lod}`;
      await i.ensure(lod);
      const l = i.levels[lod]!;
      await l.baked;
      const meshes: THREE.Mesh[] = [];
      l.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      for (const m of meshes) for (const mat of [m.material].flat()) {
        compile(where, m, mat);
        // A grouped extension must also compile alone, in case its group goes stale.
        if (!groups || !mat.customProgramCacheKey().includes(':share-')) continue;
        const base = findUber(mat.name.replace(/^landmark-/, ''));
        if (!base || !uberRecipe(base)) continue;
        setUberShares(null);
        try {
          const solo = mat === base ? base : bakedVariant(base, {});
          if (solo) compile(where, m, solo);
        } finally { setUberShares(groups); }
      }
      await new Promise((res) => setTimeout(res, 0));
    }
    i.dispose();
  }
  return out;
}
