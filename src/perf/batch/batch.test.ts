import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { audit, checkBudget, DistanceCuller, InstancePool, JobQueue, LodField, mergeStatic, instanceRepeated, optimizeStatic, simplifyGeometry, Staggered } from './index';

const box = new THREE.BoxGeometry(1, 1, 1);
const scene = (n: number, mat: (i: number) => THREE.Material) => {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(box, mat(i)); m.position.set(i * 2, 0, i); if (i % 2) m.scale.x = -1; g.add(m); }
  return g;
};
const bounds = (o: THREE.Object3D) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o, true); };

describe('batching', () => {
  it('merges in place, keeps bounds, winding and custom attributes', () => {
    const mat = new THREE.MeshStandardMaterial(), g = scene(10, () => mat);
    const geo = new THREE.TetrahedronGeometry(1); geo.setAttribute('wear', new THREE.BufferAttribute(new Uint8Array(geo.attributes.position.count).fill(200), 1, true));
    g.traverse((o: any) => { if (o.isMesh) o.geometry = geo; });
    const skip = g.children[9]; skip.userData.noMerge = true;
    const b0 = bounds(g), r = mergeStatic(g);
    expect([r.before, r.after]).toEqual([9, 1]);
    expect(bounds(g).equals(b0)).toBe(true);
    const out = r.merged[0].geometry, n = geo.attributes.position.count;
    expect(out.attributes.wear.getX(5)).toBeCloseTo(200 / 255);
    expect(out.index!.getX(n + 1)).toBe(n + 2); // second piece mirrored
    r.restore(); expect(g.children.length).toBe(10);
  });
  it('bakes colours and instances repeats', () => {
    const g = scene(20, (i) => new THREE.MeshStandardMaterial({ color: new THREE.Color(i / 20, 0.5, 0.2) }));
    const r = instanceRepeated(g, { bakeColors: true });
    expect(r.merged.length).toBe(1); expect((r.merged[0] as THREE.InstancedMesh).count).toBe(10);
    r.restore();
    const m = mergeStatic(g, { bakeColors: true, chunkSize: 20 });
    expect(m.after).toBeLessThan(4);
    expect((m.merged[0].material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
  });
  it('reports combined savings', () => {
    const mat = new THREE.MeshStandardMaterial(), g = new THREE.Group(), s = new THREE.SphereGeometry();
    for (let i = 0; i < 20; i++) g.add(new THREE.Mesh(s, mat), new THREE.Mesh(new THREE.BoxGeometry(), mat));
    const r = optimizeStatic(g);
    expect(r.after).toBe(2); expect(audit(g).draws).toBe(2);
    expect(checkBudget(g, 'vehicles')).toEqual([]);
    expect(checkBudget(g, 'vehicles', 'medium', 0.01)[0]).toContain('draws');
  });
  it('pools instances', () => {
    const p = new InstancePool(box, new THREE.MeshBasicMaterial(), { capacity: 2, colors: true, attributes: { phase: 1 } });
    const hs = [0, 1, 2, 3, 4].map((i) => p.add(new THREE.Matrix4().makeTranslation(i, 0, 0)));
    p.setAttribute(hs[4], 'phase', 9); p.remove(hs[1]); p.commit();
    expect(p.mesh.count).toBe(4);
    expect(p.mesh.instanceMatrix.array[16 + 12]).toBe(4);
    expect(p.mesh.geometry.attributes.phase.getX(1)).toBe(9);
    expect(box.attributes.phase).toBeUndefined();
  });
  it('assigns LOD levels by distance', () => {
    const n = 1000, m = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) new THREE.Matrix4().makeTranslation(i, 0, 0).toArray(m, i * 16);
    const mat = new THREE.MeshBasicMaterial();
    const f = new LodField({ matrices: m, levels: [{ geometry: box, material: mat, until: 300 }, { geometry: box, material: mat, until: 600 }] });
    const cam = new THREE.PerspectiveCamera(); cam.updateMatrixWorld();
    expect(f.update(cam)).toBe(true); expect(f.update(cam)).toBe(false);
    expect(f.meshes.map((x) => x.count)).toEqual([301, 300]);
  });
  it('culls and simplifies', async () => {
    const o = new THREE.Mesh(box, new THREE.MeshBasicMaterial()); o.position.x = 100; o.castShadow = true;
    const c = new DistanceCuller(); c.add(o, 150, 50); c.update({ x: 0, y: 0, z: 0 }, true);
    expect([o.visible, o.castShadow]).toEqual([true, false]);
    c.update({ x: -100, y: 0, z: 0 }, true); expect(o.visible).toBe(false);
    const s = new THREE.SphereGeometry(1, 48, 32), l = await simplifyGeometry(s, 0.25, 0.1);
    expect(l.index!.count).toBeLessThan(s.index!.count / 2);
  });
  it('spreads work', () => {
    let t = 0, done = 0; const q = new JobQueue(3, () => t);
    q.add((function* () { for (let i = 0; i < 5; i++) { t++; done++; yield; } })());
    q.run(); expect(done).toBe(3); q.run(10); expect(done).toBe(5); expect(q.size).toBe(0);
    const s = new Staggered(4); let sum = 0;
    for (let i = 0; i < 8; i++) s.each([0], 1, (_, d) => (sum += d));
    expect(sum).toBe(8);
  });
});
