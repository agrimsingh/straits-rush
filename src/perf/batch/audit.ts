import * as THREE from 'three';
import type { QualityTier } from '../../core/quality';
import { subsystemBudget, type SubsystemBudget } from '../budgets';
import { canBatch, triCount } from './merge';

export interface Audit { draws: number; shadowDraws: number; tris: number; shadowTris: number; instances: number; materials: number; geometries: number; geoMB: number; texMB: number; mergeableDraws: number; transparentDraws: number; autoMatrix: number }

/** Counts what a subtree costs when fully visible. */
export function audit(root: THREE.Object3D): Audit {
  const a: Audit = { draws: 0, shadowDraws: 0, tris: 0, shadowTris: 0, instances: 0, materials: 0, geometries: 0, geoMB: 0, texMB: 0, mergeableDraws: 0, transparentDraws: 0, autoMatrix: 0 };
  const mats = new Set<THREE.Material>(), geos = new Set<THREE.BufferGeometry>(), seen = new Set<unknown>(), merge = new Map<THREE.Material, number>();
  const bytes = (x: any) => { const arr = x?.data?.array ?? x?.array; if (arr && !seen.has(arr)) { seen.add(arr); a.geoMB += arr.byteLength / 1048576; } };
  root.traverseVisible((o: any) => {
    if (o.matrixAutoUpdate) a.autoMatrix++;
    const g: THREE.BufferGeometry | undefined = o.geometry; if (!g || !o.material) return;
    const n = o.isInstancedMesh ? o.count : 1, draws = Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1, t = o.isMesh ? triCount(g) * n : 0;
    a.draws += draws; a.tris += t; if (o.isInstancedMesh) a.instances += n;
    if (o.castShadow) { a.shadowDraws += draws; a.shadowTris += t; }
    geos.add(g); for (const k in g.attributes) bytes(g.attributes[k]); bytes(g.index); bytes(o.instanceMatrix); bytes(o.instanceColor);
    if (canBatch(o)) merge.set(o.material, (merge.get(o.material) ?? 0) + 1);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.transparent) a.transparentDraws++;
      if (mats.has(m)) continue; mats.add(m);
      for (const v of [...Object.values(m), ...Object.values<any>(m.uniforms ?? {}).map((u) => u?.value)] as any[]) {
        if (!v?.isTexture || seen.has(v.source)) continue; seen.add(v.source);
        const im = v.image; if (im?.width) a.texMB += (im.width * im.height * (im.depth ?? 1) * (v.isCompressedTexture ? 1 : v.type === THREE.FloatType ? 16 : v.type === THREE.HalfFloatType ? 8 : 4) * 1.33) / 1048576;
      }
    }
  });
  a.materials = mats.size; a.geometries = geos.size;
  for (const n of merge.values()) a.mergeableDraws += n - 1;
  a.geoMB = +a.geoMB.toFixed(2); a.texMB = +a.texMB.toFixed(2);
  return a;
}

/** Returns one line per exceeded limit. `share` is the fraction of the subsystem budget this content may use. */
export function checkBudget(root: THREE.Object3D, id: string, tier: QualityTier = 'medium', share = 1): string[] {
  const b: SubsystemBudget | undefined = subsystemBudget(id, tier); if (!b) throw new Error(`unknown subsystem '${id}'`);
  const a = audit(root), out: string[] = [];
  const c = (k: string, v: number, max: number) => { if (v > max * share) out.push(`${id} ${k}: ${Math.round(v)} > ${Math.round(max * share)}`); };
  c('draws', a.draws, b.draws); c('triangles', a.tris, b.trisK * 1000); c('texture MB', a.texMB, b.texMB); c('GPU MB', a.texMB + a.geoMB, b.gpuMB);
  return out;
}
