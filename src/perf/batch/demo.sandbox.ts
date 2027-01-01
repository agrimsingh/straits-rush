import * as THREE from 'three';
import type { SandboxModule } from '../../core/world-types';
import { optimizeStatic, LodField, audit } from './index';

/** ?sandbox=perf-batch[&nobatch=1] */
const demo: SandboxModule = {
  id: 'perf-batch', kind: 'other', radius: 60, ground: false,
  view: { pos: { x: 0, y: 14, z: 62 }, target: { x: 0, y: 2, z: 0 }, fov: 60 },
  build(_ctx, args) {
    const root = new THREE.Group();
    const mats = [0xb5533c, 0xd8c7a0, 0x4f7c8a, 0x8a8f96].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    const dark = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.3, metalness: 0.6 });
    const post = new THREE.CylinderGeometry(0.25, 0.3, 4, 24, 4);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const content = new THREE.Group();
    for (let i = 0; i < 900; i++) {
      const x = (i % 30) * 4 - 58, z = Math.floor(i / 30) * 4 - 58;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28;
      const h = 1 + rnd() * 5;
      const box = new THREE.Mesh(new THREE.BoxGeometry(2, h, 2), mats[i % 4]); box.position.y = h / 2; if (i % 7 === 0) box.scale.x = -1;
      const p = new THREE.Mesh(post, dark); p.position.set(1.5, 2, 0);
      box.castShadow = p.castShadow = box.receiveShadow = p.receiveShadow = true;
      g.add(box, p); content.add(g);
    }
    const before = audit(content);
    if (!args.get('nobatch')) optimizeStatic(content, { bakeColors: true });
    root.add(content);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x777777 }));
    floor.receiveShadow = true; root.add(floor);
    const n = 4000, m = new Float32Array(n * 16), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = 100 + rnd() * 250; M.makeTranslation(Math.cos(a) * r, 3, Math.sin(a) * r).toArray(m, i * 16); }
    const foliage = new THREE.MeshStandardMaterial({ color: 0x3d6b35, roughness: 0.8 });
    const field = new LodField({ matrices: m, levels: [{ geometry: new THREE.IcosahedronGeometry(3, 4), material: foliage, until: 180 }, { geometry: new THREE.IcosahedronGeometry(3, 1), material: foliage, until: 500 }], frustumCull: true });
    root.add(field.object);
    (window as any).__batchDemo = { before, after: audit(content) };
    return { object: root, update(_f, ctx) { ctx.camera.updateMatrixWorld(); field.update(ctx.camera); } };
  },
};
export default demo;
